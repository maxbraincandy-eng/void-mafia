/**
 * cfSfuVoice — voice through Cloudflare's Realtime SFU (server: server/src/cfSfuVoice.ts), behind the same functions the
 * voice layer uses for p2p (services/livekitVoice.ts), so every game's voice bar works as it did.
 *
 * Each phone sends ONE audio track up (a "push" connection, publishers only) and pulls the others' tracks down through a
 * second connection (the "pull" connection; the SFU offers, we answer). That is one encode and N-1 decodes, instead of the
 * p2p mesh's N-1 encodes. The SDP goes through our server, which holds the Cloudflare secret.
 *
 * Mute = the local track is disabled (silence, DTX makes it nearly free), never a renegotiation. The voice mask runs on the
 * microphone as in p2pVoice, and the changed sound is what is pushed. Camera is NOT carried here (it stays on the p2p mesh,
 * see livekitVoice.setLiveKitCamera). If anything fails when joining, `cfJoin` throws a CfFallbackError and the caller joins
 * the room the p2p way instead.
 */
import { socket } from '@/lib/socket';
import { voiceHeadcount } from '@/lib/voiceCount';
import { VoiceMaskProcessor, type VoiceMaskPreset } from '@/lib/voiceMask';
import { planPulls, trackKey, tuneOpusSdp, speakingFromLevels, type CfPub } from '@/lib/cfSfuHelpers';
import { whoAmI, type P2PHooks } from '@/services/p2pVoice';

export interface CfHooks extends P2PHooks {
  /** The SFU stopped working in the middle of the session: the caller should carry on the p2p way. */
  onFallback?: (why: string) => void;
}
export class CfFallbackError extends Error { constructor(public kind: string) { super(`cfsfu:${kind}`); } }

const ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const OPUS_KBPS = 28;
const RX_WAIT_MS = 6000;
/** Non-sensitive diagnostics for the console: step names, counts and status kinds only (never SDP bodies or ids' secrets). */
const dbg = (...a: unknown[]): void => { try { console.info('[cf]', ...a); } catch { /* no console */ } };

let roomName: string | null = null;
let myIdentity = '';
let mySid = '';
let hooks: CfHooks | null = null;
let wantPublish = false;
let seq = 0;
let micOn = false;
let localStream: MediaStream | null = null;
let maskProc: VoiceMaskProcessor | null = null;
let maskedTrack: MediaStreamTrack | null = null;
let wantMask: VoiceMaskPreset | null = null;
let myMaskTag = '';
let ctx: AudioContext | null = null;
let localAnalyser: AnalyserNode | null = null;
let pushPc: RTCPeerConnection | null = null;
let pushTr: RTCRtpTransceiver | null = null;
let mySessionId = '';
let pullPc: RTCPeerConnection | null = null;
let pullQ: Promise<unknown> = Promise.resolve();
let meter: ReturnType<typeof setInterval> | null = null;
let reporter: ReturnType<typeof setInterval> | null = null;
let pullTimer: ReturnType<typeof setTimeout> | null = null;
let lastSpeaking = '';
let recoveries = 0;

const peers = new Map<string, { identity: string; publish: boolean }>();
/** key (sessionId/trackName) → who publishes it */
const published = new Map<string, CfPub>();
interface Pulled { pub: CfPub; mid: string | null; el: HTMLAudioElement | null; receiver: RTCRtpReceiver | null }
const pulled = new Map<string, Pulled>();
const midToKey = new Map<string, string>();
const rxTimers = new Map<string, ReturnType<typeof setInterval>>();
/** tracks whose audio never arrived once and were pulled again */
const rxRetried = new Set<string>();
let silentTr: MediaStreamTrack | null = null;

const audioCtx = (): AudioContext | null => {
  try {
    if (!ctx) { const C = (window as any).AudioContext ?? (window as any).webkitAudioContext; if (C) ctx = new C(); }
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
};

const ask = <T = any>(ev: string, data: unknown, ms = 10000): Promise<T> => new Promise(resolve => {
  const t = setTimeout(() => resolve({ ok: false, error: 'timeout', fallback: true } as T), ms);
  socket.emit(ev as any, data, (r: T) => { clearTimeout(t); resolve(r); });
});

/** Candidates are gathered before the SDP goes out (the HTTP API has no trickle). */
function gathered(pc: RTCPeerConnection, ms = 3000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { pc.removeEventListener('icegatheringstatechange', on); clearTimeout(t); resolve(); };
    const on = () => { if (pc.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', on);
  });
}

export const cfSupported = (): boolean =>
  typeof RTCPeerConnection !== 'undefined' && typeof RTCRtpReceiver !== 'undefined' && typeof RTCRtpTransceiver !== 'undefined';

const headcount = (): number => voiceHeadcount([...peers.values()].map(() => ({})), wantPublish);
const report = () => hooks?.onState({ participants: headcount() });
const myTrack = (): MediaStreamTrack | null => maskedTrack ?? localStream?.getAudioTracks()[0] ?? null;

// ── microphone & mask (the same pipeline as p2pVoice) ───────────────────
async function getMic(): Promise<MediaStream | null> {
  if (localStream) return localStream;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const c = audioCtx();
    if (c) { try { const a = c.createAnalyser(); a.fftSize = 512; c.createMediaStreamSource(localStream).connect(a); localAnalyser = a; } catch { localAnalyser = null; } }
    const t = myTrack();
    if (t) { t.enabled = micOn; void pushTr?.sender.replaceTrack(t).catch(() => {}); }
    if (wantMask) await cfApplyMask(wantMask);
    return localStream;
  } catch { return null; }
}

async function dropMask(): Promise<void> {
  const p = maskProc; maskProc = null; maskedTrack = null;
  if (p) await p.destroy().catch(() => {});
}

export async function cfApplyMask(preset: VoiceMaskPreset | null): Promise<void> {
  wantMask = preset;
  const raw = localStream?.getAudioTracks()[0];
  if (!raw) return;
  try {
    if (!preset) await dropMask();
    else if (maskProc && maskProc.apply(preset)) { /* retuned, no gap */ }
    else {
      await dropMask();
      const c = audioCtx();
      if (!c) return;
      const proc = new VoiceMaskProcessor(preset);
      await proc.init({ track: raw, audioContext: c });
      maskProc = proc; maskedTrack = proc.processedTrack ?? null;
    }
  } catch { await dropMask(); }   // an unsupported browser costs the mask, never the voice
  const t = myTrack();
  if (!t) return;
  t.enabled = micOn;
  void pushTr?.sender.replaceTrack(t).catch(() => {});
}

export function cfSetMaskTag(tag: string | null): void {
  myMaskTag = tag ?? '';
  if (roomName) socket.emit('cf:mask' as any, { tag: myMaskTag });
}

export async function cfSetMic(on: boolean): Promise<boolean> {
  if (on && !wantPublish) return false;
  if (on && !localStream) { if (!(await getMic())) throw new Error('NotAllowed'); }
  micOn = on;
  const t = myTrack();
  if (t) t.enabled = on;
  const raw = localStream?.getAudioTracks()[0];
  if (raw) raw.enabled = on;
  return on;
}

/** A live (silent) track to push when there is no microphone (yet), so the SFU always has a real stream to forward. */
function silentTrack(): MediaStreamTrack | null {
  try {
    if (silentTr && silentTr.readyState === 'live') return silentTr;
    const c = audioCtx();
    if (!c) return null;
    const d = c.createMediaStreamDestination();
    silentTr = d.stream.getAudioTracks()[0] ?? null;
    if (silentTr) silentTr.enabled = false;
    return silentTr;
  } catch { return null; }
}

// ── push (my one track up) ──────────────────────────────────────────────
async function startPush(): Promise<void> {
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
  pushPc = pc;
  pc.onconnectionstatechange = () => { dbg('push pc', pc.connectionState, pc.iceConnectionState); if (pc.connectionState === 'failed' && pushPc === pc) void recover('push failed'); };
  const tr = pc.addTransceiver('audio', { direction: 'sendonly' });
  pushTr = tr;
  // always a live track at push time (muted = enabled:false sends silence), so later unmute needs no renegotiation
  const t = myTrack() ?? silentTrack();
  dbg('push: track', t ? (t.enabled ? 'live' : 'muted') : 'none');
  if (t) await tr.sender.replaceTrack(t);
  const offer = await pc.createOffer();
  await pc.setLocalDescription({ type: 'offer', sdp: tuneOpusSdp(offer.sdp ?? '', OPUS_KBPS) });
  await gathered(pc);
  const mid = tr.mid;
  if (!mid || !pc.localDescription) throw new CfFallbackError('push-offer');
  dbg('push: offer ready, mid', mid, 'ice', pc.iceGatheringState);
  const r = await ask('cf:push', { sdp: pc.localDescription.sdp, mid });
  dbg('push: answer', r?.ok ? 'ok' : 'failed ' + (r?.error ?? ''));
  if (!r?.ok || !r.sdp) throw new CfFallbackError('push-' + (r?.error === 'timeout' ? 'timeout' : 'api'));
  mySessionId = String(r.sessionId ?? '');
  await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
  // tell the server our media path is up before the others are told to pull us (it announces us after this, or after a timeout)
  await new Promise<void>(res => {
    if (pc.connectionState === 'connected') return res();
    const t = setTimeout(done, 5000);
    function done() { clearTimeout(t); pc.removeEventListener('connectionstatechange', on); res(); }
    function on() { if (pc.connectionState === 'connected' || pc.connectionState === 'failed') done(); }
    pc.addEventListener('connectionstatechange', on);
  });
  dbg('push: connection', pc.connectionState);
  socket.emit('cf:pushed' as any, {});
  try {
    const prm = tr.sender.getParameters();
    if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
    prm.encodings[0]!.maxBitrate = OPUS_KBPS * 1000;
    await tr.sender.setParameters(prm);
  } catch { /* the SDP already carries the cap */ }
}

// ── pull (the others' tracks down) ──────────────────────────────────────
/** Hand a received transceiver's track to the audio element of the pulled entry `key`. */
function attach(key: string, tr: RTCRtpTransceiver): void {
  const p = pulled.get(key);
  if (!p) return;
  p.receiver = tr.receiver;
  if (!p.el) {
    const el = document.createElement('audio');
    el.autoplay = true; (el as any).playsInline = true; el.style.display = 'none';
    document.body.appendChild(el);
    p.el = el;
  }
  p.el.srcObject = new MediaStream([tr.receiver.track]);
  p.el.play().then(() => { dbg('audio play ok'); hooks?.onState({ audioBlocked: false }); }).catch(() => { dbg('audio play blocked'); hooks?.onState({ audioBlocked: true }); });
}

function ensurePullPc(): RTCPeerConnection {
  if (pullPc) return pullPc;
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
  pullPc = pc;
  pc.onconnectionstatechange = () => { dbg('pull pc', pc.connectionState, pc.iceConnectionState); if (pc.connectionState === 'failed' && pullPc === pc) void recover('pull failed'); };
  pc.ontrack = e => {
    const mid = e.transceiver.mid;
    const key = mid ? midToKey.get(mid) : undefined;
    dbg('ontrack mid', mid ?? 'none', key ? 'mapped' : 'unmapped');
    if (key) attach(key, e.transceiver);
  };
  return pc;
}

/** Cloudflare's mids and the SDP's mids should agree; if a track arrived on a mid we did not expect, pair leftovers in order. */
function attachLeftovers(pc: RTCPeerConnection): void {
  const open = [...pulled.entries()].filter(([, p]) => !p.receiver);
  if (!open.length) return;
  const free = pc.getTransceivers().filter(t => t.mid && !midToKey.has(t.mid) && t.direction !== 'inactive' && t.currentDirection !== 'inactive');
  dbg('leftover pairing', open.length, 'tracks,', free.length, 'transceivers');
  open.forEach(([key, p], i) => { const tr = free[i]; if (tr?.mid) { p.mid = tr.mid; midToKey.set(tr.mid, key); attach(key, tr); } });
}

/** Run `fn` after every earlier pull step: the SFU wants each SDP exchange on the pull session finished before the next. */
function queuePull<T>(fn: () => Promise<T>): Promise<T> {
  const run = pullQ.catch(() => {}).then(fn);
  pullQ = run.catch(() => {});
  return run;
}

function schedulePull(): void {
  if (pullTimer) return;
  pullTimer = setTimeout(() => {
    pullTimer = null;
    const my = seq;
    void queuePull(() => pullNow(my)).catch(e => { dbg('pull failed:', e?.message ?? e); });
  }, 120);
}

async function pullNow(my: number, retry = true): Promise<void> {
  if (my !== seq || !roomName) return;
  const want = planPulls(published.values(), new Set(pulled.keys()), '', mySessionId);
  if (!want.length) return;
  dbg('pull: asking for', want.length, 'track(s); already pulled', pulled.size);
  const pc = ensurePullPc();
  const r = await ask('cf:pull', { tracks: want });
  if (my !== seq) return;
  const got = (r?.tracks ?? []) as Array<{ mid: string | null; sessionId: string; trackName: string; errorCode?: string }>;
  dbg('pull: answer', r?.ok ? 'ok' : 'failed ' + (r?.error ?? ''), 'sdp', r?.sdp ? 'yes' : 'no', 'mids', got.filter(t => t.mid).length, 'errors', got.filter(t => t.errorCode).map(t => t.errorCode).join(',') || 'none');
  if (!r?.ok) { if (retry) { await new Promise(s => setTimeout(s, 1500)); return pullNow(my, false); } throw new Error('pull ' + (r?.error ?? '')); }
  const fresh: string[] = [];
  for (const t of got) {
    const key = trackKey(t.sessionId, t.trackName);
    const pub = published.get(key);
    if (!pub || !t.mid || t.errorCode) continue;
    pulled.set(key, { pub, mid: t.mid, el: null, receiver: null });
    midToKey.set(t.mid, key);
    fresh.push(key);
  }
  if (r.sdp) {
    await pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await gathered(pc);
    dbg('pull: answering the SFU offer, transceivers', pc.getTransceivers().length);
    const rr = await ask('cf:renegotiate', { sdp: pc.localDescription!.sdp });
    dbg('pull: renegotiate', rr?.ok ? 'ok' : 'failed ' + (rr?.error ?? ''));
    if (!rr?.ok) throw new Error('renegotiate ' + (rr?.error ?? ''));
    attachLeftovers(pc);
  }
  fresh.forEach(k => watchRx(k, my));
  startMeter();
}

function clearRx(key: string): void { const t = rxTimers.get(key); if (t) { clearInterval(t); rxTimers.delete(key); } }

/** Does audio RTP really arrive for this pulled track? Poll twice a second for a few seconds; no packets → pull again once, then go p2p. */
function watchRx(key: string, my: number): void {
  clearRx(key);
  const t0 = Date.now();
  let busy = false;
  const id = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const p = pulled.get(key);
      if (my !== seq || !p) { clearRx(key); return; }
      let n = 0;
      if (p.receiver) { const st = await p.receiver.getStats(); st.forEach((x: any) => { if (x.type === 'inbound-rtp' && x.kind === 'audio') n = Math.max(n, x.packetsReceived ?? 0); }); }
      if (n > 0) { dbg('rx ok after', Date.now() - t0, 'ms, packets', n); clearRx(key); rxRetried.delete(key); return; }
      if (Date.now() - t0 > RX_WAIT_MS) { clearRx(key); void rxFailed(key, my); }
    } catch { /* stats unavailable: try again */ } finally { busy = false; }
  }, 500);
  rxTimers.set(key, id);
}

async function rxFailed(key: string, my: number): Promise<void> {
  if (my !== seq || !pulled.has(key)) return;
  const pc = pullPc;
  dbg('rx: no audio packets; pc', pc?.connectionState ?? 'none', 'ice', pc?.iceConnectionState ?? 'none', rxRetried.has(key) ? '(second time)' : '(retrying the pull)');
  if (!rxRetried.has(key)) {
    rxRetried.add(key);
    dropPulled(key);
    await new Promise(s => setTimeout(s, 300));
    if (my === seq) schedulePull();
    return;
  }
  hooks?.onFallback?.('cf-nopackets');   // the caller reports it (kinds only) and carries on p2p
}

function dropPulled(key: string): void {
  clearRx(key);
  const p = pulled.get(key);
  pulled.delete(key);
  if (!p) return;
  if (p.mid) midToKey.delete(p.mid);
  if (p.el) { p.el.srcObject = null; p.el.remove(); }
  socket.emit('cf:unpull' as any, { tracks: [{ sessionId: p.pub.sessionId, trackName: p.pub.trackName }] }, () => {});
}

// ── speaking: one timer, four times a second, reading RTP audio levels (no WebAudio node per stream) ──
function startMeter(): void {
  if (meter) return;
  meter = setInterval(() => {
    const levels: Array<{ identity: string; level: number }> = [];
    pulled.forEach(p => { try { const s = p.receiver?.getSynchronizationSources()[0]; if (s && typeof s.audioLevel === 'number') levels.push({ identity: p.pub.identity, level: s.audioLevel }); } catch { /* gone */ } });
    const who = speakingFromLevels(levels);
    if (micOn && localAnalyser) {
      const b = new Uint8Array(localAnalyser.fftSize); localAnalyser.getByteTimeDomainData(b);
      let sum = 0; for (let i = 0; i < b.length; i++) { const v = (b[i]! - 128) / 128; sum += v * v; }
      if (Math.sqrt(sum / b.length) > 0.04) who.add(myIdentity);
    }
    const key = [...who].sort().join('|');
    if (key !== lastSpeaking) { lastSpeaking = key; hooks?.onSpeaking(who); }
  }, 250);
}

// ── diagnostics: kinds only, in the shape voiceDiag.ts already takes ──
function sendReport(why?: string): void {
  const room = roomName;
  if (!room) return;
  const pair = (sid: string, pc: RTCPeerConnection | null) => ({ sid, state: why ?? pc?.connectionState ?? 'none', direct: pc?.connectionState === 'connected', relayIn: false, lc: null, rc: null, theyHear: null });
  socket.emit('voice:report' as any, { room, ...whoAmI(), ctx: 'cfsfu', mic: micOn, relay: { sent: 0, received: 0, lost: 0 }, pairs: [pair('sfu-push', pushPc), pair('sfu-pull', pullPc)] });
}
/** Told to the server (kinds only) when the SFU could not be used and the phone went p2p. */
export function cfReportFallback(room: string, kind: string): void {
  socket.emit('voice:report' as any, { room, ...whoAmI(), ctx: 'cfsfu', mic: false, relay: { sent: 0, received: 0, lost: 0 }, pairs: [{ sid: 'cf-fallback', state: 'cf-fallback-' + kind.replace(/[^a-z0-9-]/gi, '').slice(0, 16), direct: false, relayIn: false, lc: null, rc: null, theyHear: null }] });
}

// ── server events ───────────────────────────────────────────────────────
let bound = false;
function bind(): void {
  if (bound) return;
  bound = true;
  socket.on('cf:peer' as any, (m: { room: string; sid: string; identity?: string; publish?: boolean; joined: boolean }) => {
    if (m.room !== roomName) return;
    if (m.joined) peers.set(m.sid, { identity: m.identity ?? m.sid, publish: m.publish !== false });
    else { const p = peers.get(m.sid); peers.delete(m.sid); if (p) hooks?.onMask?.(p.identity, null); }
    report();
  });
  socket.on('cf:published' as any, (m: { room: string; sid: string; identity: string; sessionId: string; trackName: string }) => {
    if (m.room !== roomName || m.sid === mySid) return;   // by socket id: two phones may share an identity
    dbg('cf:published from', m.sid.slice(0, 4));
    // the same phone publishing again (a new connection): the old track is gone
    for (const [k, p] of published) if (p.sid === m.sid && p.sessionId !== m.sessionId) { published.delete(k); rxRetried.delete(k); dropPulled(k); }
    published.set(trackKey(m.sessionId, m.trackName), { identity: m.identity, sessionId: m.sessionId, trackName: m.trackName, sid: m.sid });
    schedulePull();
  });
  socket.on('cf:left' as any, (m: { room: string; sid: string; identity: string }) => {
    if (m.room !== roomName) return;
    for (const [k, p] of published) if (p.sid === m.sid) { published.delete(k); rxRetried.delete(k); dropPulled(k); }
    hooks?.onMask?.(m.identity, null);
  });
  socket.on('cf:mask' as any, (m: { room: string; sid?: string; identity: string; tag: string }) => {
    if (m.room === roomName && m.sid !== mySid) hooks?.onMask?.(m.identity, m.tag ? String(m.tag).slice(0, 24) : null);
  });
  // the socket came back with a new id: the voice room has forgotten us — go in again
  socket.on('connect', () => { if (roomName && hooks) void recover('socket'); });
}

/** Start over in the same room (a connection failed, or the socket came back); if that fails too, the p2p way takes over. */
async function recover(why: string): Promise<void> {
  const room = roomName, id = myIdentity, h = hooks, pub = wantPublish;
  if (!room || !h) return;
  if (recoveries >= 2) { cfReportFallback(room, 'recover'); const p = h; await cfLeave(true); p.onFallback?.(why); return; }
  recoveries++;
  await cfLeave(true);
  try { await cfJoin(id, room, pub, h, true); }
  catch (e: any) { cfReportFallback(room, e instanceof CfFallbackError ? e.kind : 'rejoin'); h.onFallback?.(why); }
}

/** Into a voice room. Throws CfFallbackError when the SFU cannot be used (the caller goes p2p), another Error when the room is closed. */
export async function cfJoin(identity: string, room: string, publish: boolean, h: CfHooks, rejoin = false): Promise<{ publish: boolean }> {
  if (!cfSupported()) throw new CfFallbackError('unsupported');
  bind();
  const my = ++seq;
  if (!rejoin) recoveries = 0;
  roomName = room; myIdentity = identity; hooks = h; wantPublish = publish;
  h.onState({ status: 'connecting', error: null });
  const res: any = await ask('cf:join', { room, identity, publish }, 12000);
  dbg('join:', res?.ok ? 'ok' : 'failed ' + (res?.error ?? ''), 'peers', res?.peers?.length ?? 0, 'published', res?.published?.length ?? 0);
  if (my !== seq) return { publish: false };
  if (!res?.ok) {
    roomName = null;
    if (res?.fallback) throw new CfFallbackError(res.error === 'timeout' ? 'join-timeout' : 'join-api');
    h.onState({ status: 'disconnected', error: res?.error ?? '' });
    throw new Error(res?.error ?? 'join failed');
  }
  mySid = res.sid; wantPublish = !!res.publish;
  peers.clear(); published.clear();
  for (const p of (res.peers ?? []) as Array<{ sid: string; identity: string; publish: boolean; mask?: string }>) { peers.set(p.sid, { identity: p.identity, publish: p.publish }); if (p.mask) h.onMask?.(p.identity, p.mask); }
  for (const p of (res.published ?? []) as CfPub[]) published.set(trackKey(p.sessionId, p.trackName), p);
  try {
    if (wantPublish) { await getMic(); await startPush(); }
    if (my !== seq) return { publish: false };
    await queuePull(() => pullNow(my, false));
  } catch (e: any) {
    if (my === seq) { dbg('join: setup failed', e?.message ?? e); const kind = e instanceof CfFallbackError ? e.kind : 'setup'; await cfLeave(true); cfReportFallback(room, kind); throw e instanceof CfFallbackError ? e : new CfFallbackError('setup'); }
    return { publish: false };
  }
  if (my !== seq) return { publish: false };
  startMeter();
  setTimeout(sendReport, 4000);
  reporter ??= setInterval(() => sendReport(), 15000);
  h.onState({ status: 'connected', participants: headcount() });
  return { publish: wantPublish };
}

export async function cfStartAudio(): Promise<boolean> {
  void audioCtx();
  let ok = true;
  for (const p of pulled.values()) if (p.el) await p.el.play().catch(() => { ok = false; });
  return ok;
}

export async function cfLeave(keepMic = false): Promise<void> {
  seq++;
  if (roomName) socket.emit('cf:leave' as any);
  const h = hooks;
  roomName = null;
  if (pullTimer) { clearTimeout(pullTimer); pullTimer = null; }
  if (meter) { clearInterval(meter); meter = null; }
  if (reporter) { clearInterval(reporter); reporter = null; }
  pulled.forEach(p => { if (p.el) { p.el.srcObject = null; p.el.remove(); } });
  rxTimers.forEach(t => clearInterval(t)); rxTimers.clear(); rxRetried.clear();
  pulled.clear(); published.clear(); midToKey.clear();
  peers.forEach(p => h?.onMask?.(p.identity, null));
  peers.clear();
  try { pushPc?.close(); } catch { /* gone */ }
  try { pullPc?.close(); } catch { /* gone */ }
  pushPc = pullPc = null; pushTr = null; mySessionId = ''; pullQ = Promise.resolve(); lastSpeaking = '';
  h?.onSpeaking(new Set());
  if (!keepMic && localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; localAnalyser = null; micOn = false; void dropMask(); }
}

export const cfActive = (): boolean => roomName !== null;
void mySid;
