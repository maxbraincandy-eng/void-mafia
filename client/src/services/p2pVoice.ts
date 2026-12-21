/**
 * p2pVoice — voice from phone to phone, with no voice server in the middle (WebRTC mesh).
 *
 * Our own server only introduces the phones (server/src/p2pVoice.ts): who is in which voice room, and the handshake
 * messages between two of them. The audio itself goes directly from each phone to each other one, so it costs nothing.
 * It stands in for LiveKit when the server says so (`/livekit/status` → mode: 'p2p'), behind the very same functions
 * (services/livekitVoice.ts), so every game's voice bar works as it did.
 *
 * Who connects to whom: the one who arrives offers to everybody already there. Every connection carries one audio
 * line both ways from the start, so turning a microphone on later (or swapping it) needs no new handshake — only the
 * track on the line changes; muting sends silence. Speaking rings come from measuring each stream's loudness.
 *
 * Camera: every connection also carries one video line both ways (a second transceiver, empty until a camera is on), kept
 * small — 320 × 240, 15 frames a second, 140 kbit/s — because in a mesh every phone sends its picture to every other. A
 * short "cam" message tells the others that the picture is worth showing.
 *
 * Voice mask: the pitch shifters of lib/voiceMask run on the microphone here, and the changed sound is what is sent (on the
 * direct lines and through the server's route alike).
 */
import { socket } from '@/lib/socket';
import { voiceHeadcount } from '@/lib/voiceCount';
import { VoiceMaskProcessor, type VoiceMaskPreset } from '@/lib/voiceMask';
import { relayCtxState, relayStart, relaySetStream, relaySetMic, relayPlay, relaySpeaking, relayForget, relayStop, relayResume, relayStats, relayFrom } from '@/services/p2pRelay';

let ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  // A free public relay, for phones that cannot reach each other directly (some mobile networks); best effort.
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' },
];

/** The relay servers our server knows of (none, or one set in its settings); the built-in list stays as the fallback. */
async function loadIce(): Promise<void> {
  try {
    const r = await fetch(`${import.meta.env.VITE_SERVER_URL ?? ''}/livekit/ice`, { cache: 'no-store' });
    const j = await r.json();
    if (Array.isArray(j?.iceServers) && j.iceServers.length) ICE = [...j.iceServers, ...ICE.filter(s => String(Array.isArray(s.urls) ? s.urls[0] : s.urls).startsWith('turn'))];
  } catch { /* the built-in list */ }
}

/** A switch for trying the fallback: with it set, no direct line can come up, and everything goes through the server. */
const forceRelay = (): boolean => { try { return localStorage.getItem('voice.forceRelay') === '1'; } catch { return false; } };

/**
 * The server says this room travels through the Cloudflare SFU (server/src/voiceRoomMode.ts) and this phone must join it THAT way: a phone
 * that joined phone-to-phone alone would be in another server room, deaf to everybody. Thrown by p2pJoin; the voice layer follows it.
 */
export class P2PRedirectError extends Error { constructor(public to: 'cfsfu', public epoch: number) { super(`p2p:redirect:${to}`); } }

export interface P2PHooks {
  /** The server moved this room to the SFU while the phone was (re)joining phone-to-phone (after a server restart): go there. */
  onRedirect?: (to: 'cfsfu', epoch: number) => void;
  /** Something about the connection changed (status, how many are there, an error). */
  onState: (p: { status?: 'connecting' | 'connected' | 'disconnected'; participants?: number; error?: string | null; audioBlocked?: boolean }) => void;
  /** Who is talking right now (identities), measured a few times a second. */
  onSpeaking: (who: Set<string>) => void;
  /** Somebody's camera came on (their picture) or went off (null). */
  onVideo?: (identity: string, stream: MediaStream | null) => void;
  /** Somebody put a voice mask on (its name) or took it off (null) — only the fact and the preset, never who is behind it. */
  onMask?: (identity: string, tag: string | null) => void;
}

interface Peer { sid: string; identity: string; publish: boolean; hidden?: boolean; pc: RTCPeerConnection; rtp: { n: number; at: number }; theyHear: { ok: boolean; at: number } | null; sentHear: { ok: boolean; at: number } | null; audio: HTMLAudioElement | null; analyser: AnalyserNode | null; pending: RTCIceCandidateInit[]; restarts: number; video: MediaStream | null; camOn: boolean }

let roomName: string | null = null;
/** The game closed this room's voice (the Azazel vote): nothing received is played, whoever sends it. */
let listenMuted = false;
/** A turn-based game (Bunker): only this identity is heard (null = everybody). */
let listenOnly: ReadonlySet<string> | null = null;
const deaf = (identity: string): boolean => listenMuted || (listenOnly !== null && !listenOnly.has(identity));
export function p2pSetListenMuted(m: boolean): void { listenMuted = m; peers.forEach(p => { if (p.audio) p.audio.muted = deaf(p.identity) || !p.publish; }); }
export function p2pSetListenOnly(identity: string | readonly string[] | null): void { listenOnly = identity === null ? null : new Set(typeof identity === 'string' ? [identity] : identity); peers.forEach(p => { if (p.audio) p.audio.muted = deaf(p.identity) || !p.publish; }); }
let myIdentity = '';
let mySid = '';
let hooks: P2PHooks | null = null;
let localStream: MediaStream | null = null;
/** 🎭 The microphone after the voice mask (when one is on): this, not the raw microphone, is what is sent. */
let maskProc: VoiceMaskProcessor | null = null;
let maskedTrack: MediaStreamTrack | null = null;
let wantMask: VoiceMaskPreset | null = null;
/** 📷 The camera, when it is on. */
let camStream: MediaStream | null = null;
let micOn = false;
let localAnalyser: AnalyserNode | null = null;
let ctx: AudioContext | null = null;
let meter: ReturnType<typeof setInterval> | null = null;
let lastSpeaking = '';
let seq = 0;
const peers = new Map<string, Peer>();
/** Who announced themselves before their offer came (the newcomer offers; we learn their name first). */
const known = new Map<string, { identity: string; publish: boolean; hidden?: boolean }>();

const audioCtx = (): AudioContext | null => {
  try {
    if (!ctx) { const C = (window as any).AudioContext ?? (window as any).webkitAudioContext; if (C) ctx = new C(); }
    if (ctx && ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
};

function analyserFor(stream: MediaStream): AnalyserNode | null {
  const c = audioCtx();
  if (!c) return null;
  try {
    const src = c.createMediaStreamSource(stream);
    const a = c.createAnalyser();
    a.fftSize = 512;
    src.connect(a);
    return a;
  } catch { return null; }
}

const buf = new Uint8Array(512);
function loud(a: AnalyserNode | null): boolean {
  if (!a) return false;
  a.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < a.fftSize; i++) { const v = (buf[i]! - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / a.fftSize) > 0.04;
}

function startMeter(): void {
  if (meter) return;
  meter = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    const who = new Set<string>();
    if (micOn && loud(localAnalyser)) who.add(myIdentity);
    peers.forEach(p => { if (p.publish && loud(p.analyser)) who.add(p.identity); });
    for (const sid of relaySpeaking()) { const id = identityOf(sid); if (id) who.add(id); }
    const key = [...who].sort().join('|');
    if (key !== lastSpeaking) { lastSpeaking = key; hooks?.onSpeaking(who); }
  }, 200);
}

/**
 * Whether sound is really arriving from this phone on the direct line: the line is up AND its audio packets came in
 * during the last couple of seconds. "Connected" alone is not enough — on mobile networks a line can be called up while
 * nothing passes — and then the server's route has to carry it.
 */
const directOk = (sid: string): boolean => {
  const p = peers.get(sid);
  if (!p || p.pc.connectionState !== 'connected') return false;
  if (!p.publish) return true; // a phone that only listens sends nothing: the line is as good as it can be
  return Date.now() - p.rtp.at < 2500;
};

/**
 * The phones that need our sound through the server: those that have not told us (lately) that it reaches them on the
 * direct line. Each phone reports for itself, so a line that works one way and not the other is handled too.
 */
function relayTargets(): string[] {
  const now = Date.now(), out: string[] = [];
  for (const sid of new Set([...known.keys(), ...peers.keys()])) {
    const p = peers.get(sid);
    if (p?.theyHear?.ok && now - p.theyHear.at < 7000) continue;
    out.push(sid);
  }
  return out;
}

/** What kind of network, phone and browser this is — kinds only, nothing that names anybody (see server/src/voiceDiag.ts). */
export function whoAmI(): { net: string; os: string; browser: string } {
  const ua = navigator.userAgent;
  const c: any = (navigator as any).connection;
  const os = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Mac OS X/.test(ua) ? 'mac' : /Linux/.test(ua) ? 'linux' : 'other';
  const browser = /EdgA?\//.test(ua) ? 'edge' : /OPR\//.test(ua) ? 'opera' : /SamsungBrowser/.test(ua) ? 'samsung' : /Firefox|FxiOS/.test(ua) ? 'firefox' : /CriOS|Chrome/.test(ua) ? 'chrome' : /Safari/.test(ua) ? 'safari' : 'other';
  // only `type` (wifi, cellular, ethernet) says what the network IS; `effectiveType` ("4g") is only its speed, and a laptop on Wi-Fi reports it too
  const net = c?.type && c.type !== 'unknown' && c.type !== 'none' ? String(c.type) : 'unknown';
  return { net, os, browser };
}

/** The kinds of address the two ends of a line settled on ("host", "srflx", "relay"…), from the browser's own statistics. */
async function candidateKinds(pc: RTCPeerConnection): Promise<{ lc: string | null; rc: string | null }> {
  try {
    const stats = await pc.getStats();
    const byId = new Map<string, any>();
    stats.forEach((r: any) => byId.set(r.id, r));
    let pair: any = null;
    stats.forEach((r: any) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = byId.get(r.selectedCandidatePairId); });
    if (!pair) stats.forEach((r: any) => { if (r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = r; });
    return { lc: pair ? byId.get(pair.localCandidateId)?.candidateType ?? null : null, rc: pair ? byId.get(pair.remoteCandidateId)?.candidateType ?? null : null };
  } catch { return { lc: null, rc: null }; }
}

let reporter: ReturnType<typeof setInterval> | null = null;
/** A short report to the server every fifteen seconds, and soon after joining: how each line stands. */
async function sendReport(): Promise<void> {
  if (!roomName) return;
  const me = whoAmI();
  const pairs = await Promise.all([...peers.values()].map(async p => {
    const k = p.pc.connectionState === 'new' ? { lc: null, rc: null } : await candidateKinds(p.pc);
    return { sid: p.sid, state: p.pc.connectionState, direct: directOk(p.sid), relayIn: !directOk(p.sid) && relayStats.received > 0, lc: k.lc, rc: k.rc, theyHear: p.theyHear?.ok ?? null };
  }));
  socket.emit('voice:report' as any, { room: roomName, ...me, ctx: relayCtxState(), mic: micOn, relay: { ...relayStats }, pairs });
}
function startReporter(): void {
  if (reporter) return;
  setTimeout(() => { void sendReport(); }, 4000);
  reporter = setInterval(() => { void sendReport(); }, 15000);
}

/** Once a second: count the sound that arrived on each direct line, and tell each phone whether its sound reaches us. */
let checker: ReturnType<typeof setInterval> | null = null;
function startChecker(): void {
  if (checker) return;
  checker = setInterval(() => {
    peers.forEach(p => {
      if (p.pc.connectionState !== 'connected') return;
      void p.pc.getStats().then(stats => {
        let n = -1;
        stats.forEach((r: any) => { if (r.type === 'inbound-rtp' && (r.kind === 'audio' || r.mediaType === 'audio')) n = Math.max(n, r.packetsReceived ?? 0); });
        if (n > p.rtp.n) { if (p.rtp.n >= 0 || n > 0) p.rtp.at = Date.now(); p.rtp.n = n; }
        const ok = directOk(p.sid), now = Date.now();
        if (ok) relayForget(p.sid);
        if (!p.sentHear || p.sentHear.ok !== ok || now - p.sentHear.at > 3000) { p.sentHear = { ok, at: now }; send(p.sid, { t: 'hear', ok }); }
      }).catch(() => {});
    });
    // a line that is not up yet: tell the phone so, now and then, so its sound comes through the server meanwhile
    peers.forEach(p => {
      if (p.pc.connectionState === 'connected') return;
      const now = Date.now();
      if (!p.sentHear || p.sentHear.ok || now - p.sentHear.at > 3000) { p.sentHear = { ok: false, at: now }; send(p.sid, { t: 'hear', ok: false }); }
    });
  }, 1000);
}
const identityOf = (sid: string): string | null => peers.get(sid)?.identity ?? known.get(sid)?.identity ?? null;

/** Who is in the room as the others see it (lib/voiceCount.ts): not a hidden watcher, and not myself when I only listen. */
const headcount = (): number => {
  const all = new Map<string, { hidden?: boolean }>();
  known.forEach((k, sid) => all.set(sid, k));
  peers.forEach((p, sid) => all.set(sid, { hidden: p.hidden ?? known.get(sid)?.hidden }));
  return voiceHeadcount([...all.values()], wantPublish);
};
const report = () => hooks?.onState({ participants: headcount() });

/** My own mask tag ('' = none), told to every phone on the line and to each one that connects later. */
let myMaskTag = '';
export function p2pSetMaskTag(tag: string | null): void {
  myMaskTag = tag ?? '';
  peers.forEach(p => send(p.sid, { t: 'mask', v: myMaskTag }));
}

function send(to: string, data: unknown): void { socket.emit('p2p:signal' as any, { to, data }); }

function closePeer(sid: string): void {
  const p = peers.get(sid);
  if (!p) return;
  peers.delete(sid);
  try { p.pc.close(); } catch { /* gone */ }
  if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
  if (p.camOn || p.video) hooks?.onVideo?.(p.identity, null);
  hooks?.onMask?.(p.identity, null);
  report();
}

function makePeer(sid: string, identity: string, publish: boolean, hidden = false): Peer {
  closePeer(sid);
  const pc = new RTCPeerConnection({ iceServers: ICE, ...(forceRelay() ? { iceTransportPolicy: 'relay' as RTCIceTransportPolicy } : {}) });
  const peer: Peer = { sid, identity, publish, hidden, pc, audio: null, analyser: null, pending: [], restarts: 0, rtp: { n: -1, at: 0 }, theyHear: null, sentHear: null, video: null, camOn: false };
  peers.set(sid, peer);
  pc.onicecandidate = e => { if (e.candidate) send(sid, { t: 'ice', c: e.candidate.toJSON() }); };
  pc.ontrack = e => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    if (e.track.kind === 'video') {
      // a picture: shown only while that phone says its camera is on
      peer.video = stream;
      if (peer.camOn) hooks?.onVideo?.(peer.identity, stream);
      return;
    }
    if (!peer.audio) {
      const el = document.createElement('audio');
      el.autoplay = true; (el as any).playsInline = true; el.style.display = 'none';
      document.body.appendChild(el);
      peer.audio = el;
    }
    peer.audio.srcObject = stream;
    peer.audio.muted = deaf(peer.identity) || !peer.publish; // a listener's line carries nothing worth hearing
    peer.audio.play().then(() => hooks?.onState({ audioBlocked: false })).catch(() => hooks?.onState({ audioBlocked: true }));
    peer.analyser = analyserFor(stream);
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      relayForget(sid);
      if (myMaskTag) send(sid, { t: 'mask', v: myMaskTag });
      // a camera that was on before this line came up: tell the phone, and keep the picture small
      if (camStream) { send(sid, { t: 'cam', on: true }); void limitVideo(peer); }
    }
    if (pc.connectionState === 'failed' && peers.get(sid) === peer && peer.restarts < 2) {
      // the lower id tries again with a fresh offer; the other waits for it
      peer.restarts += 1;
      if (mySid < sid) void offerTo(sid, identity, publish, peer.restarts, peer.hidden);
    }
  };
  report();
  return peer;
}

const myTrack = (): MediaStreamTrack | null => maskedTrack ?? localStream?.getAudioTracks()[0] ?? null;
const camTrack = (): MediaStreamTrack | null => camStream?.getVideoTracks()[0] ?? null;
/** What the sound engine of the server's route should read: the microphone as it is sent (masked or not). */
const sendStream = (): MediaStream | null => { const t = myTrack(); return t ? new MediaStream([t]) : localStream; };

/** A small picture: 140 kbit/s, 15 frames a second (every phone in the room gets its own copy). */
async function limitVideo(peer: Peer): Promise<void> {
  try {
    const sender = peer.pc.getSenders()[1];
    if (!sender || !sender.track) return;
    const prm = sender.getParameters();
    if (!prm.encodings || prm.encodings.length === 0) prm.encodings = [{}];
    prm.encodings[0]!.maxBitrate = 140_000;
    prm.encodings[0]!.maxFramerate = 15;
    await sender.setParameters(prm);
  } catch { /* the browser's own limit applies */ }
}

async function offerTo(sid: string, identity: string, publish: boolean, restarts = 0, hidden = false): Promise<void> {
  const peer = makePeer(sid, identity, publish, hidden);
  peer.restarts = restarts;
  const tr = peer.pc.addTransceiver('audio', { direction: 'sendrecv' });
  const t = myTrack();
  if (t) await tr.sender.replaceTrack(t);
  const vt = peer.pc.addTransceiver('video', { direction: 'sendrecv' });
  const ct = camTrack();
  if (ct) { await vt.sender.replaceTrack(ct); void limitVideo(peer); }
  const offer = await peer.pc.createOffer();
  await peer.pc.setLocalDescription(offer);
  send(sid, { t: 'offer', sdp: peer.pc.localDescription });
}

async function onSignal(msg: { from: string; data: any }): Promise<void> {
  if (!roomName) return;
  const { from, data } = msg;
  if (!data) return;
  if (data.t === 'offer') {
    const k = known.get(from) ?? peers.get(from);
    const peer = makePeer(from, k?.identity ?? from, k?.publish ?? true, k?.hidden);
    await peer.pc.setRemoteDescription(data.sdp);
    const tr = peer.pc.getTransceivers()[0];
    if (tr) { tr.direction = 'sendrecv'; const t = myTrack(); if (t) await tr.sender.replaceTrack(t); }
    // a phone from before the camera offers only sound: there is no second line then
    const vt = peer.pc.getTransceivers()[1];
    if (vt) { vt.direction = 'sendrecv'; const ct = camTrack(); if (ct) { await vt.sender.replaceTrack(ct); void limitVideo(peer); } }
    const answer = await peer.pc.createAnswer();
    await peer.pc.setLocalDescription(answer);
    send(from, { t: 'answer', sdp: peer.pc.localDescription });
    for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
  } else if (data.t === 'answer') {
    const peer = peers.get(from);
    if (!peer) return;
    await peer.pc.setRemoteDescription(data.sdp).catch(() => {});
    for (const c of peer.pending.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
  } else if (data.t === 'cam') {
    const peer = peers.get(from);
    if (!peer) return;
    peer.camOn = data.on === true;
    hooks?.onVideo?.(peer.identity, peer.camOn ? peer.video : null);
  } else if (data.t === 'mask') {
    const peer = peers.get(from);
    if (peer) hooks?.onMask?.(peer.identity, typeof data.v === 'string' && data.v ? data.v.slice(0, 24) : null);
  } else if (data.t === 'hear') {
    const peer = peers.get(from);
    if (peer) peer.theyHear = { ok: data.ok === true, at: Date.now() };
  } else if (data.t === 'ice') {
    const peer = peers.get(from);
    if (!peer) return;
    if (!peer.pc.remoteDescription) peer.pending.push(data.c);
    else await peer.pc.addIceCandidate(data.c).catch(() => {});
  }
}

function onPeer(msg: { room: string; sid: string; identity?: string; publish?: boolean; hidden?: boolean; joined: boolean }): void {
  if (msg.room !== roomName) return;
  if (!msg.joined) { known.delete(msg.sid); closePeer(msg.sid); return; }
  // the newcomer will offer; remember who they are so the answer knows
  known.set(msg.sid, { identity: msg.identity ?? msg.sid, publish: msg.publish !== false, hidden: msg.hidden === true });
  const live = peers.get(msg.sid);
  if (live) {
    live.hidden = msg.hidden === true;   // a watcher who went unseen after joining
    // an offer that came BEFORE this announcement made the peer under its connection id: now it has its name, so the game's "only this one is heard" rule can see who it is
    if (msg.identity && live.identity !== msg.identity) { live.identity = msg.identity; live.publish = msg.publish !== false; if (live.audio) live.audio.muted = deaf(live.identity) || !live.publish; }
  }
  report();
}

let bound = false;
function bind(): void {
  if (bound) return;
  bound = true;
  socket.on('p2p:signal' as any, (m: { from: string; data: unknown }) => { void onSignal(m as any).catch(() => {}); });
  socket.on('p2p:peer' as any, onPeer);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') p2pWake(); });
    window.addEventListener('pageshow', () => p2pWake());
  }
  socket.on('p2p:audio' as any, (m: { from: string; d: ArrayBuffer | Uint8Array }) => {
    if (!roomName) return;
    if (directOk(m.from)) return; // the direct line carries it
    // A packet from a phone whose name this one has not learned yet (it joined or came back a moment ago, the announcement is still on its way) is
    // played unless everything is muted: the server only relays the one who may speak NOW, and treating its connection id as an identity muted the speaker.
    const who = identityOf(m.from);
    if (who === null ? !listenMuted : !deaf(who)) relayPlay(m.from, m.d);
  });
  // the socket came back with a new id: the voice room has forgotten us — go in again
  socket.on('connect', () => {
    if (!roomName || !hooks) return;
    void rejoin(roomName, myIdentity, !!localStream || wantPublish, hooks);
  });
}

/** Back in the room after the socket came back. A failed join is tried again (1, 2, 4, 8 s) — it used to be given up silently, leaving the phone without voice until it left the room. */
async function rejoin(r: string, id: string, pub: boolean, h: P2PHooks): Promise<void> {
  await p2pLeave(true);
  for (let i = 0; i < 5; i++) {
    try { await p2pJoin(id, r, pub, h); return; }
    catch (e) {
      if (e instanceof P2PRedirectError) { h.onRedirect?.(e.to, e.epoch); return; }
      if (intentRoom !== r || !socket.connected && i >= 3) return;   // the player left (or joined another room) meanwhile
      await new Promise(res => setTimeout(res, 1000 * 2 ** i));
      if (intentRoom !== r) return;
    }
  }
}

let wantPublish = false;
/** The room the player wants voice in (set by a join, forgotten by a real leave): what `rejoin` keeps trying for. */
let intentRoom: string | null = null;

/** Calls in flight share ONE request (two concurrent getUserMedia would leave one microphone open and forgotten). */
let micPending: Promise<MediaStream | null> | null = null;
/** The microphone, once (a tap may be needed on iOS); null when it cannot be had. */
function getMic(): Promise<MediaStream | null> {
  if (localStream) return Promise.resolve(localStream);
  return micPending ??= acquireMic().finally(() => { micPending = null; });
}
async function acquireMic(): Promise<MediaStream | null> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (localStream) { s.getTracks().forEach(t => t.stop()); return localStream; }   // somebody handed one over meanwhile
    localStream = s;
    localAnalyser = analyserFor(localStream);
    relaySetStream(localStream);
    s.getAudioTracks()[0]?.addEventListener('ended', () => { if (localStream === s) dropDeadMic(); });   // taken away by the phone: the next unmute asks again
    const t = myTrack();
    if (t) { t.enabled = micOn; peers.forEach(p => { const s = p.pc.getSenders()[0]; if (s) void s.replaceTrack(t).catch(() => {}); }); }
    if (wantMask) await p2pApplyMask(wantMask);   // a mask asked for before the microphone existed
    return localStream;
  } catch { return null; }
}

/** Into a voice room. `publish` false: only to listen. */
export async function p2pJoin(identity: string, room: string, publish: boolean, h: P2PHooks): Promise<{ publish: boolean }> {
  bind();
  const my = ++seq;
  intentRoom = room;
  roomName = room; myIdentity = identity; hooks = h; wantPublish = publish;
  h.onState({ status: 'connecting', error: null });
  const res: any = await new Promise(resolve => {
    const t = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 8000);
    socket.emit('p2p:join' as any, { room, identity, publish, v: 2 }, (r: unknown) => { clearTimeout(t); resolve(r); });   // v:2 = "I follow a redirect to the SFU"
  });
  if (my !== seq) return { publish: false };
  if (res?.redirect === 'cfsfu') { roomName = null; throw new P2PRedirectError('cfsfu', Number(res.epoch) || 0); }   // the room is on the SFU: not joined here, and not an error
  if (!res?.ok) { roomName = null; h.onState({ status: 'disconnected', error: res?.error === 'timeout' ? 'ხმოვანთან კავშირი ვერ დამყარდა' : (res?.error ?? '') }); throw new Error(res?.error ?? 'join failed'); }
  mySid = res.sid;
  wantPublish = !!res.publish;
  await loadIce();
  void relayStart({ send: (to, packet) => socket.volatile.emit('p2p:audio' as any, { to, d: packet }), targets: relayTargets });
  if (wantPublish) await getMic();
  if (localStream) { relaySetStream(sendStream()); relaySetMic(micOn); }
  if (my !== seq) return { publish: false };
  for (const p of res.peers as Array<{ sid: string; identity: string; publish: boolean; hidden?: boolean }>) known.set(p.sid, { identity: p.identity, publish: p.publish !== false, hidden: p.hidden === true }); // the relay asks who a sid is even when its direct line is down
  for (const p of res.peers as Array<{ sid: string; identity: string; publish: boolean; hidden?: boolean }>) void offerTo(p.sid, p.identity, p.publish, 0, p.hidden === true).catch(() => {});
  startMeter();
  startChecker();
  startReporter();
  h.onState({ status: 'connected', participants: headcount() });
  return { publish: wantPublish };
}

/** The microphone on or off (off sends silence). Returns whether it is on. */
export async function p2pSetMic(on: boolean): Promise<boolean> {
  if (on && !wantPublish) return false;
  if (on && deadMicStream()) dropDeadMic();   // its track ended while the page slept: it would only send silence
  if (on && !localStream) { if (!(await getMic())) throw new Error('NotAllowed'); }
  micOn = on;
  relaySetMic(on);
  const t = myTrack();
  if (t) t.enabled = on;
  const raw = localStream?.getAudioTracks()[0];
  if (raw) raw.enabled = on;
  return on;
}

/** The microphone stream is held but its track has ended. */
const deadMicStream = (): boolean => !!localStream && localStream.getAudioTracks().every(t => t.readyState === 'ended');
function dropDeadMic(): void {
  try { localStream?.getTracks().forEach(t => t.stop()); } catch { /* gone */ }
  localStream = null; localAnalyser = null; relaySetStream(null); void dropMask();
}

/** Take the microphone now and keep it closed (a tap is when the phone allows it), so a later unmute needs no gesture. */
export async function p2pWarmMic(): Promise<boolean> {
  if (!wantPublish) return false;
  return !!(await getMic());
}
export const p2pHasMic = (): boolean => !!localStream;
/** Can this phone speak in the room it is in (false: it only listens)? */
export const p2pPublishing = (): boolean => roomName !== null && wantPublish;

/**
 * Hand the live microphone over to the other kind of voice (cf ↔ p2p) when the room moves: a phone may not give the page a microphone again
 * without a tap (an iPhone after a reload), and the move is made by a server message, not by a finger. Tracks stay open; the voice mask
 * belongs to the old line and is built again by the new one.
 */
export function p2pTakeMic(): { stream: MediaStream; micOn: boolean } | null {
  if (!localStream) return null;
  const out = { stream: localStream, micOn };
  localStream = null; localAnalyser = null; micOn = false;
  void dropMask();
  relaySetStream(null);
  return out;
}
export function p2pAdoptMic(m: { stream: MediaStream; micOn: boolean } | null): void {
  if (!m || localStream) return;
  if (m.stream.getAudioTracks().every(t => t.readyState === 'ended')) return;   // a stale one: the join asks the phone for a new microphone
  localStream = m.stream;
  localAnalyser = analyserFor(m.stream);
  const raw = m.stream.getAudioTracks()[0];
  if (raw) raw.enabled = micOn;   // closed until the voice layer opens it
}

/** 🎭 Puts the voice mask on the microphone (or takes it off). Before the microphone exists it only remembers. */
export async function p2pApplyMask(preset: VoiceMaskPreset | null): Promise<void> {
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
  peers.forEach(p => { const s = p.pc.getSenders()[0]; if (s) void s.replaceTrack(t).catch(() => {}); });
  relaySetStream(sendStream());
}

async function dropMask(): Promise<void> {
  const p = maskProc;
  maskProc = null; maskedTrack = null;
  if (p) await p.destroy().catch(() => {});
}

/** What the camera is asked for (small: in a mesh every phone sends its picture to every other). */
export const CAMERA_CONSTRAINTS = (facing?: 'user' | 'environment'): MediaStreamConstraints => ({
  video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 }, facingMode: facing ?? 'user' },
});

/** 📷 The camera on or off. Returns the picture to show in one's own tile (null when it is off). `acquired`: a camera stream the caller already took (inside the tap). */
export async function p2pSetCamera(on: boolean, facing?: 'user' | 'environment', acquired?: MediaStream | null): Promise<MediaStream | null> {
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  if (!on) {
    peers.forEach(p => { void p.pc.getSenders()[1]?.replaceTrack(null).catch(() => {}); send(p.sid, { t: 'cam', on: false }); });
    return null;
  }
  camStream = acquired ?? await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS(facing));
  const t = camTrack();
  peers.forEach(p => {
    const sender = p.pc.getSenders()[1];
    if (sender && t) void sender.replaceTrack(t).then(() => limitVideo(p)).catch(() => {});
    send(p.sid, { t: 'cam', on: true });
  });
  return camStream;
}

/** A tap that lets the phone play the others (mobile browsers hold sound back until one). */

/** Sound that came on again (a call ended, the page returned): the audio engines, the paused speakers, the microphone that the phone took, the lines that fell. */
export function p2pWake(): void {
  if (!roomName) return;
  void audioCtx(); relayResume();
  peers.forEach(p => { if (p.audio && p.audio.paused && p.audio.srcObject && !deaf(p.identity)) void p.audio.play().catch(() => {}); });
  if (deadMicStream()) dropDeadMic();
  if (wantPublish && micOn && !localStream) void getMic();
  if (!socket.connected) return;
  peers.forEach(p => { if (!p.hidden && (p.pc.connectionState === 'failed' || p.pc.connectionState === 'closed') && peers.get(p.sid) === p && p.restarts < 3) { p.restarts++; void offerTo(p.sid, p.identity, p.publish, p.restarts, p.hidden).catch(() => {}); } });
}

/** How many packets this phone has received from `identity`: direct (its connection's counter) plus through the server. Null when not in a room. */
export async function p2pSpeakerPackets(identity: string): Promise<number | null> {
  if (!roomName) return null;
  let n = 0;
  peers.forEach((p, sid) => { if (p.identity === identity) n = Math.max(n, Math.max(0, p.rtp.n) + (relayFrom.get(sid) ?? 0)); });
  return n;
}

/**
 * Make this phone's line ready for the speaker's turn: sound unlocked, a live microphone (asked again if the phone took it), the server still holding
 * the room, the relay running, and the direct lines to the others looked at (a fallen one is offered again; the relay carries the sound meanwhile).
 * `force` makes the whole line again (leave + join in the same room). 'needs_tap': the phone wants a finger for the microphone.
 */
export async function p2pPrepare(o: { force?: boolean } = {}): Promise<'ready' | 'needs_tap' | 'failed'> {
  if (!roomName || !wantPublish || !hooks) return 'failed';
  const room = roomName;
  void audioCtx(); relayResume();
  peers.forEach(p => { if (p.audio && p.audio.paused && p.audio.srcObject && !deaf(p.identity)) void p.audio.play().catch(() => {}); });
  if (deadMicStream()) dropDeadMic();
  if (!localStream && !(await getMic())) return 'needs_tap';
  const raw = localStream?.getAudioTracks()[0];
  if (raw?.muted) {
    await new Promise(r => setTimeout(r, 500));
    if (raw.muted || raw.readyState === 'ended') { dropDeadMic(); if (!(await getMic())) return 'needs_tap'; }
  }
  if (!socket.connected) return 'failed';
  const down = () => [...peers.values()].filter(p => !p.hidden && p.pc.connectionState !== 'connected');
  if (o.force) {
    await rejoin(room, myIdentity, wantPublish, hooks);
    if (roomName !== room) return 'failed';
  } else if (down().length) {
    down().forEach(p => { if (p.pc.connectionState === 'failed' || p.pc.connectionState === 'closed' || p.pc.connectionState === 'disconnected') void offerTo(p.sid, p.identity, p.publish, p.restarts, p.hidden).catch(() => {}); });
    for (let i = 0; i < 12 && down().length; i++) await new Promise(r => setTimeout(r, 250));   // (a line that does not come up is carried by the server's relay)
  }
  if (localStream) { relaySetStream(sendStream()); relaySetMic(micOn); const t = myTrack(); if (t) t.enabled = micOn; }
  if (wantMask) await p2pApplyMask(wantMask).catch(() => {});
  return roomName === room ? 'ready' : 'failed';
}

export async function p2pStartAudio(): Promise<boolean> {
  void audioCtx();
  relayResume();
  let ok = true;
  for (const p of peers.values()) if (p.audio) await p.audio.play().catch(() => { ok = false; });
  return ok;
}

export async function p2pLeave(keepMic = false): Promise<void> {
  seq++;
  if (!keepMic) intentRoom = null;
  if (roomName) socket.emit('p2p:leave' as any);
  roomName = null;
  [...peers.keys()].forEach(closePeer);
  known.clear();
  if (meter) { clearInterval(meter); meter = null; }
  if (checker) { clearInterval(checker); checker = null; }
  if (reporter) { clearInterval(reporter); reporter = null; }
  relayStop();
  hooks?.onSpeaking(new Set());
  if (!keepMic && localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; localAnalyser = null; micOn = false; void dropMask(); }
  if (!keepMic && camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
}

export const p2pActive = (): boolean => roomName !== null;

/** Loudness of the microphone right now, 0…1 (so a person can SEE that the microphone hears them). */
function micLevel(): number {
  const a = localAnalyser;
  if (!a || !micOn) return 0;
  a.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < a.fftSize; i++) { const v = (buf[i]! - 128) / 128; sum += v * v; }
  return Math.min(1, Math.sqrt(sum / a.fftSize) * 6);
}

export interface VoiceSnapshot {
  mic: boolean; hasMic: boolean; level: number; ctx: string; relay: { sent: number; received: number; lost: number };
  peers: Array<{ n: number; listener: boolean; state: string; direct: boolean; theyHear: boolean | null; packets: number }>;
}
/** What the voice is doing, for the small 🔧 panel in the voice bar. */
export function p2pSnapshot(): VoiceSnapshot | null {
  if (!roomName) return null;
  return {
    mic: micOn, hasMic: !!localStream, level: micLevel(), ctx: relayCtxState(), relay: { ...relayStats },
    peers: [...peers.values()].map((p, i) => ({ n: i + 1, listener: !p.publish, state: p.pc.connectionState, direct: directOk(p.sid), theyHear: p.theyHear?.ok ?? null, packets: Math.max(0, p.rtp.n) })),
  };
}

/** For a look from the browser's console (and the tests): who is connected, and how. */
(globalThis as any).__voiceP2P = () => ({
  room: roomName, me: myIdentity, mic: micOn, hasMic: !!localStream, relay: { ...relayStats },
  peers: [...peers.values()].map(p => ({ identity: p.identity, publish: p.publish, state: p.pc.connectionState, audio: !!p.audio?.srcObject, direct: directOk(p.sid), theyHear: p.theyHear?.ok ?? null, rtp: p.rtp.n, cam: p.camOn, picture: p.video?.getVideoTracks()[0] ? { state: p.video.getVideoTracks()[0]!.readyState, muted: p.video.getVideoTracks()[0]!.muted } : null })),
  camera: !!camStream, masked: !!maskedTrack, wantMask,
  /** For tests: the camera and the mask, as the voice bar's buttons would turn them on. */
  setCamera: (on: boolean) => p2pSetCamera(on),
  applyMask: (preset: VoiceMaskPreset | null) => p2pApplyMask(preset),
  /** For tests: stop sending on the direct line to one phone, as a line that is "up" but carries nothing. */
  breakDirect: (identity: string) => { peers.forEach(p => { if (p.identity === identity) void p.pc.getSenders()[0]?.replaceTrack(null); }); },
});
