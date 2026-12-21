/**
 * p2pRelay — voice through our own server, for the pairs of phones that cannot reach each other directly.
 *
 * WHY: some networks (most mobile carriers) hand a phone an address nobody can connect to, so the direct line
 * (services/p2pVoice.ts) never comes up between it and another phone, and no free relay can be relied on. But both
 * phones are already connected to OUR server for the game itself — so the sound can ride the same connection, for just
 * those pairs. It is slightly slower than a direct line (the server is in between) and costs a little of the server's
 * traffic (a few kilobytes a second for each person speaking, nothing for silence), which is why it is only the
 * fallback: a pair uses it until its direct line is up, and drops it the moment it is.
 *
 * HOW: the microphone is read at 16 kHz in an audio worklet, cut in 40 ms chunks, compressed (lib/adpcm.ts, 4 bits a
 * sample) and sent only while somebody is actually speaking. What arrives is decoded into a small queue per speaker and
 * played by a second worklet (a 80 ms cushion against uneven arrival, never more than 400 ms behind).
 */
import { SAMPLE_RATE, CHUNK, encodeChunk, decodeChunk, newState } from '@/lib/adpcm';

// The phone's own sample rate is used (some phones ignore a requested 16 kHz and run at 48 kHz): the capture worklet
// resamples what it hears down to 16 kHz, and what is played is resampled up to the phone's rate before it is queued.
const CAPTURE = `class C extends AudioWorkletProcessor {
  constructor(){ super(); this.step=sampleRate/16000; this.t=0; this.prev=0; }
  process(i){ const c=i[0]&&i[0][0]; if(!c) return true; const n=c.length, out=[]; let t=this.t;
    while(t<n-1){ let a,b,f; if(t<0){ a=this.prev; b=c[0]; f=t+1; } else { const k=Math.floor(t); a=c[k]; b=c[k+1]; f=t-k; } out.push(a+(b-a)*f); t+=this.step; }
    this.t=t-n; this.prev=c[n-1]; if(out.length) this.port.postMessage(Float32Array.from(out)); return true; } }
registerProcessor('relay-cap', C);`;
const PLAYER = `class P extends AudioWorkletProcessor {
  constructor(){ super(); this.s=new Map(); this.start=0.08*sampleRate; this.cap=0.4*sampleRate;
    this.port.onmessage=e=>{ const m=e.data; if(m.drop){ if(m.id==='*') this.s.clear(); else this.s.delete(m.id); return; }
      let s=this.s.get(m.id); if(!s){ s={q:[],off:0,avail:0,on:false}; this.s.set(m.id,s); }
      s.q.push(m.pcm); s.avail+=m.pcm.length; while(s.avail>this.cap){ const d=s.q.shift(); s.avail-=d.length-s.off; s.off=0; } }; }
  process(_i,o){ const out=o[0][0]; out.fill(0);
    for(const s of this.s.values()){ if(!s.on){ if(s.avail<this.start) continue; s.on=true; } let n=0;
      while(n<out.length&&s.q.length){ const b=s.q[0]; const take=Math.min(out.length-n,b.length-s.off); for(let k=0;k<take;k++) out[n+k]+=b[s.off+k]; n+=take; s.off+=take; s.avail-=take; if(s.off>=b.length){ s.q.shift(); s.off=0; } }
      if(!s.q.length) s.on=false; }
    for(let k=0;k<out.length;k++){ const v=out[k]; out[k]=v>1?1:v<-1?-1:v; } return true; } }
registerProcessor('relay-play', P);`;

/** Louder than this (RMS) is somebody speaking. */
const VOICE = 0.012;
/** After speech stops, keep sending for this many chunks (320 ms) so word endings are not cut. */
const HANGOVER = 8;

export interface RelayHooks {
  /** Send one packet to these phones, through the server. */
  send: (to: string[], packet: Uint8Array) => void;
  /** Which phones the packets should go to right now (those whose direct line is not up). Empty: send nothing. */
  targets: () => string[];
}

let ctx: AudioContext | null = null;
let ready: Promise<void> | null = null;
let capNode: AudioWorkletNode | null = null;
let playNode: AudioWorkletNode | null = null;
let src: MediaStreamAudioSourceNode | null = null;
let hooks: RelayHooks | null = null;
let tapBound = false;
let micOn = false;
const enc = newState();
let acc = new Float32Array(CHUNK);
let accN = 0;
let hang = 0;
const heard = new Map<string, number>();
export const relayStats = { sent: 0, received: 0, lost: 0 };
/** Packets received through the server, per sending phone (connection id): a listener's proof that a speaker's sound is arriving. */
export const relayFrom = new Map<string, number>();

const workletUrl = (code: string): string => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));

function context(): AudioContext | null {
  if (ctx) return ctx;
  try {
    const C = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    if (!C || !('audioWorklet' in C.prototype)) return null;
    ctx = new C({ latencyHint: 'interactive' }) as AudioContext;
    return ctx;
  } catch { return null; }
}

/** Starts the sound engine (once). False where the phone's browser cannot do it. */
export function relayStart(h: RelayHooks): Promise<boolean> {
  hooks = h;
  const c = context();
  if (!c) return Promise.resolve(false);
  if (c.state === 'suspended') void c.resume().catch(() => {});
  if (!tapBound) { tapBound = true; document.addEventListener('pointerdown', relayResume, { passive: true }); document.addEventListener('touchend', relayResume, { passive: true }); }
  if (!ready) {
    ready = (async () => {
      await c.audioWorklet.addModule(workletUrl(CAPTURE));
      await c.audioWorklet.addModule(workletUrl(PLAYER));
      playNode = new AudioWorkletNode(c, 'relay-play', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
      playNode.connect(c.destination);
      capNode = new AudioWorkletNode(c, 'relay-cap', { numberOfInputs: 1, numberOfOutputs: 0 });
      capNode.port.onmessage = e => onBlock(e.data as Float32Array);
      if (src) src.connect(capNode);
    })().catch(() => { ready = null; });
  }
  return ready.then(() => !!playNode);
}

/** For the diagnostics: whether the sound engine is running. */
export const relayCtxState = (): string => ctx?.state ?? 'none';

/** A tap that lets the phone make sound (mobile browsers hold it back until one). */
export function relayResume(): void { if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {}); }

/** The microphone to send from (or null). */
export function relaySetStream(stream: MediaStream | null): void {
  try { src?.disconnect(); } catch { /* gone */ }
  src = null;
  const c = ctx;
  if (!stream || !c) return;
  try {
    src = c.createMediaStreamSource(stream);
    if (capNode) src.connect(capNode);
  } catch { src = null; }
}

export function relaySetMic(on: boolean): void { micOn = on; if (!on) { hang = 0; accN = 0; } }

function onBlock(block: Float32Array): void {
  if (!micOn || !hooks) return;
  let i = 0;
  while (i < block.length) {
    const n = Math.min(block.length - i, CHUNK - accN);
    acc.set(block.subarray(i, i + n), accN);
    accN += n; i += n;
    if (accN < CHUNK) continue;
    accN = 0;
    let sum = 0;
    for (let k = 0; k < CHUNK; k++) sum += acc[k]! * acc[k]!;
    const loud = Math.sqrt(sum / CHUNK) > VOICE;
    if (loud) hang = HANGOVER; else if (hang > 0) hang--;
    // the encoder follows the sound even through the silence it does not send, so the next packet starts true
    const pkt = encodeChunk(acc, enc);
    if (hang === 0 && !loud) continue;
    const to = hooks.targets();
    if (to.length === 0) continue;
    relayStats.sent++;
    hooks.send(to, pkt);
  }
}

/** A packet from a phone that sent it through the server. */
export function relayPlay(from: string, bytes: ArrayBuffer | Uint8Array): void {
  const pkt = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const pcm = decodeChunk(pkt);
  if (!pcm || !playNode) { relayStats.lost++; return; }
  relayStats.received++;
  relayFrom.set(from, (relayFrom.get(from) ?? 0) + 1);
  let sum = 0;
  for (let k = 0; k < pcm.length; k++) sum += pcm[k]! * pcm[k]!;
  if (Math.sqrt(sum / pcm.length) > VOICE) heard.set(from, Date.now());
  const rate = ctx?.sampleRate ?? SAMPLE_RATE;
  const out = rate === SAMPLE_RATE ? pcm : upsample(pcm, rate);
  playNode.port.postMessage({ id: from, pcm: out }, [out.buffer]);
}

/** 16 kHz → the phone's own rate, by straight lines between the samples. */
function upsample(x: Float32Array, rate: number): Float32Array {
  const n = Math.round((x.length * rate) / SAMPLE_RATE), out = new Float32Array(n), r = SAMPLE_RATE / rate;
  for (let i = 0; i < n; i++) {
    const t = i * r, k = Math.min(x.length - 1, Math.floor(t)), f = t - k, b = x[Math.min(x.length - 1, k + 1)]!;
    out[i] = x[k]! + (b - x[k]!) * f;
  }
  return out;
}

/** Phones (by connection id) heard through the server in the last moment — for the speaking rings. */
export function relaySpeaking(): string[] {
  const now = Date.now();
  const out: string[] = [];
  heard.forEach((t, id) => { if (now - t < 500) out.push(id); });
  return out;
}

/** A phone is gone, or its direct line came up: forget what was queued for it. */
export function relayForget(from: string): void { heard.delete(from); playNode?.port.postMessage({ id: from, drop: true }); }

export function relayStop(): void {
  micOn = false; hang = 0; accN = 0; hooks = null;
  heard.clear();
  try { src?.disconnect(); } catch { /* gone */ }
  src = null;
  try { playNode?.port.postMessage({ id: '*', drop: true }); } catch { /* gone */ }
}
