/**
 * cfSfuVoice — voice through Cloudflare's Realtime SFU (server: server/src/cfSfuVoice.ts), behind the same functions the
 * voice layer uses for p2p (services/livekitVoice.ts), so every game's voice bar works as it did.
 *
 * Each phone sends ONE audio track up (a "push" connection, publishers only) and pulls the others' tracks down through a
 * second connection (the "pull" connection; the SFU offers, we answer). That is one encode and N-1 decodes, instead of the
 * p2p mesh's N-1 encodes. The SDP goes through our server, which holds the Cloudflare secret.
 *
 * Mute = the local track is disabled (silence), never a renegotiation. The voice mask runs on the microphone as in p2pVoice,
 * and the changed sound is what is pushed. Camera is NOT carried here (it stays on the p2p mesh, see
 * livekitVoice.setLiveKitCamera). If anything fails when joining, `cfJoin` throws a CfFallbackError and the caller joins the
 * room the p2p way instead.
 *
 * SELF-HEALING (docs/voice-cfsfu.md): a 1 s health tick watches both connections and every pulled track. From small to big:
 *   1. a pulled track stops growing (packetsReceived flat for 5 s while its publisher's mic is on) → pull that track again;
 *   2. that keeps failing, or the pull connection is down → throw the pull connection and its Cloudflare session away and
 *      pull everything again (`cf:resetpull`);
 *   3. the push connection is down, the socket came back, the phone woke up to dead connections, the microphone ended, or the
 *      server asks (`cf:rebuild`) → leave and join again (`recover`), with backoff 1, 2, 4, 8, 15 s;
 *   4. after MAX_RECOVERY_ATTEMPTS failed rejoins in a row (a rejoin that is not followed by 20 s of healthy lines counts as failed too) → onFallback: a PUBLISHER
 *      asks the server to move the whole room to p2p; a phone that only listens keeps trying.
 * The state shown in the voice bar (`link`) follows linkNext() in lib/cfSfuHelpers.ts.
 *
 * THE TRANSPORT BELONGS TO THE ROOM (server/src/voiceRoomMode.ts): this file never takes a phone to p2p on its own. When the SFU cannot be used by a
 * PUBLISHER the caller asks the server to move the whole room (`onFallback` → voice:demote); a phone that only LISTENS keeps trying the SFU (a lone
 * p2p phone would be in another room, deaf to everybody). The server's reply to cf:join may say the room is p2p (`room-p2p`): CfFallbackError('room-p2p').
 * What this file tells the server: `cf:trouble {kind}` (stalled track, rebuilt line…), rate limited, counted per room. The SFU connections use the ICE
 * servers of GET /livekit/ice (STUN + TURN over udp / tcp / tls) with `iceTransportPolicy: 'all'`, so a UDP-blocked network reaches the SFU through the relay.
 */
import { socket } from '@/lib/socket';
import { voiceHeadcount } from '@/lib/voiceCount';
import { VoiceMaskProcessor, type VoiceMaskPreset } from '@/lib/voiceMask';
import {
  planPulls, trackKey, tuneOpusSdp, speakingFromLevels, backoffMs, recoveryPlanFor, firstRecoveryDelayMs, reasonKind, stallStep, timersFrozen,
  pcVerdict, pullEscalation, linkNext, rejoinJitterMs, countsAsFailedRecovery, isBenignRecover, troubleGate, judgeable, iceGatherDone, stallReport, pullTroubleKind, recoverTroubleKind, PUSH_CONNECT_MS,
  type CfPub, type RxSample, type VoiceLink, type LinkEvent, type TroubleNote,
} from '@/lib/cfSfuHelpers';
import { whoAmI, type P2PHooks } from '@/services/p2pVoice';
import { getSfuIceServers } from '@/services/voiceIce';
import { STUN_FALLBACK, kindOf } from '@/lib/voiceTransport';

export interface CfHooks extends Omit<P2PHooks, 'onState'> {
  onState: (p: Parameters<P2PHooks['onState']>[0] & { link?: VoiceLink }) => void;
  /** The SFU could not be used by this PUBLISHER (rejoining kept failing): the caller asks the server to move the whole ROOM to p2p. Never called for a phone that only listens. */
  onFallback?: (why: string) => void;
  /** The server's word on the room's transport, from a cf:join / cf:push answer: only to be remembered (the caller of a first join acts on the error itself). */
  onRoomMode?: (m: { mode: 'cfsfu' | 'p2p' | 'livekit'; epoch: number }) => void;
  /** A REJOIN was answered "this room is phone-to-phone now" (it moved while the line was down): follow it with everybody else. */
  onRoomMoved?: () => void;
}
export class CfFallbackError extends Error { constructor(public kind: string) { super(`cfsfu:${kind}`); } }

/** The ICE servers the SFU connections use (STUN + TURN); set before a connection is made (see voiceIce.ts). */
let iceNow: RTCIceServer[] = STUN_FALLBACK as RTCIceServer[];
/** `voice.forceRelay` = '1' in localStorage (the same switch phone-to-phone voice has): only the relay is used — a way to try the TURN servers from one phone. */
const forceRelay = (): boolean => { try { return localStorage.getItem('voice.forceRelay') === '1'; } catch { return false; } };
const rtcConfig = (): RTCConfiguration => ({ iceServers: iceNow, bundlePolicy: 'max-bundle', iceTransportPolicy: forceRelay() ? 'relay' : 'all' });
const OPUS_KBPS = 32;
/** Non-sensitive diagnostics for the console: step names, counts and status kinds only (never SDP bodies or ids' secrets). */
const dbg = (...a: unknown[]): void => { try { console.info('[cf]', ...a); } catch { /* no console */ } };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** One id per page load: a join with the same id replaces this page's older membership on the server (a ghost after a network change). */
const CID = (() => { try { return crypto.randomUUID(); } catch { return 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36); } })();

let roomName: string | null = null;
/** The game closed this room's voice (the Azazel vote): the pulled audio is muted whoever publishes. */
let listenMuted = false;
let listenOnly: ReadonlySet<string> | null = null;
const deaf = (identity: string): boolean => listenMuted || (listenOnly !== null && !listenOnly.has(identity));
/** Muted by the game (deaf): the element is muted, paused and its track disabled so nothing is decoded/played; restored on unmute. */
function applyDeaf(p: Pulled): void {
  const d = deaf(p.pub.identity);
  if (p.el) p.el.muted = d;
  try { if (p.receiver) p.receiver.track.enabled = !d; } catch { /* gone */ }
  // (a muted element is NOT paused: a phone refuses to start a paused element again without a tap, and the speaker of the next turn would be silent)
  if (!d) {
    p.rx = { n: p.rx?.n ?? 0, since: Date.now() };   // judge the track afresh from now
    if (p.el && p.el.srcObject && p.el.paused) void playEl(p.el);
  }
}
export function cfSetListenMuted(m: boolean): void { listenMuted = m; pulled.forEach(applyDeaf); }
/** A turn-based game (Bunker): only this identity is heard (null = everybody). */
export function cfSetListenOnly(identity: string | readonly string[] | null): void { listenOnly = identity === null ? null : new Set(typeof identity === 'string' ? [identity] : identity); pulled.forEach(applyDeaf); }
let myIdentity = '';
let mySid = '';
let hooks: CfHooks | null = null;
let wantPublish = false;
let seq = 0;
let micOn = false;
let localStream: MediaStream | null = null;
let micPending: Promise<MediaStream | null> | null = null;
/** bumped by a real leave: a microphone that arrives after it is let go at once */
let leaveGen = 0;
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
/** bumped whenever the pull connection is thrown away: answers meant for the old one are dropped */
let pullEpoch = 0;
let meter: ReturnType<typeof setInterval> | null = null;
let reporter: ReturnType<typeof setInterval> | null = null;
let health: ReturnType<typeof setInterval> | null = null;
let pullTimer: ReturnType<typeof setTimeout> | null = null;
let lastSpeaking = '';

// self-healing state
let link: VoiceLink = 'ok';
let recovering = false;
let recGen = 0;
/** failed rejoins in a row; cleared after 20 s of everything healthy */
let recAttempt = 0;
let repairing = false;
let repulls = 0;
let pullResets = 0;
let pullFailStreak = 0;
let okSince = 0;
/** a recovery happened and 20 s of everything healthy have not followed yet: the NEXT recovery then counts as a failed attempt */
let unstable = false;
const troubleLog: TroubleNote[] = [];
let lastTick = 0;
let ticking = false;
let down: { push: number | null; pull: number | null } = { push: null, pull: null };
let audioBlocked = false;
let healing = false;

const peers = new Map<string, { identity: string; publish: boolean }>();
/** sid → the publisher's microphone is on (unknown = on): a muted track may send nothing, so it is not judged silent */
const peerMic = new Map<string, boolean>();
/** key (sessionId/trackName) → who publishes it */
const published = new Map<string, CfPub>();
interface Pulled { pub: CfPub; mid: string | null; el: HTMLAudioElement | null; receiver: RTCRtpReceiver | null; t0: number; rx?: RxSample; flowing: boolean; flowSince: number }
const pulled = new Map<string, Pulled>();
const midToKey = new Map<string, string>();
let silentTr: MediaStreamTrack | null = null;

const audioCtx = (): AudioContext | null => {
  try {
    if (!ctx) { const C = (window as any).AudioContext ?? (window as any).webkitAudioContext; if (C) ctx = new C(); }
    if (ctx && (ctx.state as string) !== 'running' && (ctx.state as string) !== 'closed') void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
};

const ask = <T = any>(ev: string, data: unknown, ms = 10000): Promise<T> => new Promise(resolve => {
  const t = setTimeout(() => resolve({ ok: false, error: 'timeout', fallback: true } as T), ms);
  socket.emit(ev as any, data, (r: T) => { clearTimeout(t); resolve(r); });
});

/**
 * Candidates are gathered before the SDP goes out (the HTTP API has no trickle): until gathering completes, or — with TURN in the list, where one
 * of the servers may never answer — until a server-reflexive / relay candidate is there and nothing new came for half a second, or 4 s at the most.
 */
function gathered(pc: RTCPeerConnection, ms = 4000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const types: string[] = [];
    let last = Date.now();
    const done = () => { pc.removeEventListener('icegatheringstatechange', on); pc.removeEventListener('icecandidate', onCand); clearTimeout(t); clearInterval(q); resolve(); };
    const on = () => { if (pc.iceGatheringState === 'complete') done(); };
    const onCand = (e: Event) => { const c = (e as RTCPeerConnectionIceEvent).candidate; if (c) { types.push(c.type ?? (/ typ (\w+)/.exec(c.candidate)?.[1] ?? 'host')); last = Date.now(); } };
    const t = setTimeout(done, ms);
    const wantRelay = iceNow.some(i => [i.urls].flat().some(u => /^turns?:/i.test(String(u))));
    const q = setInterval(() => { if (iceGatherDone(types, Date.now() - last, 500, wantRelay)) done(); }, 100);
    pc.addEventListener('icegatheringstatechange', on);
    pc.addEventListener('icecandidate', onCand);
  });
}

export const cfSupported = (): boolean =>
  typeof RTCPeerConnection !== 'undefined' && typeof RTCRtpReceiver !== 'undefined' && typeof RTCRtpTransceiver !== 'undefined';

const headcount = (): number => voiceHeadcount([...peers.values()].map(() => ({})), wantPublish);
const report = () => hooks?.onState({ participants: headcount() });
const myTrack = (): MediaStreamTrack | null => maskedTrack ?? localStream?.getAudioTracks()[0] ?? null;

function setLink(ev: LinkEvent): void {
  const n = linkNext(link, ev);
  if (n !== link) { link = n; hooks?.onState({ link: n }); }
}
function setBlocked(b: boolean): void {
  if (audioBlocked !== b) { audioBlocked = b; hooks?.onState({ audioBlocked: b }); }
}

// ── microphone & mask (the same pipeline as p2pVoice) ───────────────────
/** What we ask the phone for: speech-tuned processing, mono. Nothing pinned (no sampleRate: some phones refuse the whole request); the last rung asks for nothing. */
const MIC_LADDER: MediaStreamConstraints[] = [
  { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } },
  { audio: true },
];

/** The ONE place the microphone is opened (the mask reads this same track; calls in flight share one request). */
function getMic(): Promise<MediaStream | null> {
  if (localStream) return Promise.resolve(localStream);
  return micPending ??= acquireMic().finally(() => { micPending = null; });
}

async function acquireMic(): Promise<MediaStream | null> {
  const gen = leaveGen;
  let s: MediaStream | null = null;
  for (const c of MIC_LADDER) {
    try { s = await navigator.mediaDevices.getUserMedia(c); break; }
    catch (e: any) { if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') break; }   // a refusal is final; anything else: the next rung
  }
  if (!s) return null;
  if (gen !== leaveGen) { s.getTracks().forEach(t => t.stop()); return null; }   // left the room while the phone was asking
  localStream = s;
  const raw = s.getAudioTracks()[0];
  raw?.addEventListener('ended', () => onMicEnded(raw));
  const c = audioCtx();
  if (c) { try { const a = c.createAnalyser(); a.fftSize = 512; c.createMediaStreamSource(s).connect(a); localAnalyser = a; } catch { localAnalyser = null; } }
  const t = myTrack();
  if (t) { t.enabled = micOn; void pushTr?.sender.replaceTrack(t).catch(() => {}); }
  if (wantMask) await cfApplyMask(wantMask);
  return s;
}

/** The phone took the microphone away (a call, another app, Bluetooth switched, iOS interruption): open it again, with backoff. */
function onMicEnded(raw: MediaStreamTrack): void {
  if (localStream?.getAudioTracks()[0] !== raw) return;   // a stale track
  dbg('mic track ended');
  localStream = null; localAnalyser = null; void dropMask();
  if (roomName && wantPublish && micOn) void healMic();
}
async function healMic(): Promise<void> {
  if (healing) return;
  healing = true;
  const room = roomName;
  try {
    for (let i = 0; i < 5; i++) {
      if (roomName !== room || !wantPublish || localStream) return;
      if (await getMic()) { reportRecover('mic'); return; }
      await sleep(backoffMs(i));
    }
    dbg('mic: could not be reopened; waiting for a tap');   // iOS may want a tap: onGesture() tries again
  } finally { healing = false; }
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
  if (on && deadMicStream()) dropDeadMic();   // the phone took it away while the page slept: ask again (the track would only send silence)
  if (on && !localStream) { if (!(await getMic())) throw new Error('NotAllowed'); }
  micOn = on;
  const t = myTrack();
  if (t) t.enabled = on;
  const raw = localStream?.getAudioTracks()[0];
  if (raw) raw.enabled = on;
  if (roomName) socket.emit('cf:mic' as any, { on });   // listeners judge a track silent only while its mic is on
  return on;
}

/** The microphone stream is held but its track has ended (a call, another app, the page slept): it sends nothing for ever. */
const deadMicStream = (): boolean => !!localStream && localStream.getAudioTracks().every(t => t.readyState === 'ended');
function dropDeadMic(): void { try { localStream?.getTracks().forEach(t => t.stop()); } catch { /* gone */ } localStream = null; localAnalyser = null; void dropMask(); }

/** Take the microphone now and keep it closed (a tap is when a phone allows it), so a later unmute — a server event, not a finger — needs no gesture. */
export async function cfWarmMic(): Promise<boolean> {
  if (!wantPublish) return false;
  return !!(await getMic());
}
export const cfHasMic = (): boolean => !!localStream;
/** Can this phone speak in the room it is in (false: it only listens)? */
export const cfPublishing = (): boolean => roomName !== null && wantPublish;

/**
 * Hand the live microphone over to the other kind of voice (cf ↔ p2p) when the room moves: an iPhone may not give the page a microphone again
 * without a tap, and the move is made by a server message. The tracks stay open; the voice mask belonged to this line and is built again by the next.
 */
export function cfTakeMic(): { stream: MediaStream; micOn: boolean } | null {
  if (!localStream) return null;
  const out = { stream: localStream, micOn };
  localStream = null; localAnalyser = null; micOn = false;
  void dropMask();
  return out;
}
export function cfAdoptMic(m: { stream: MediaStream; micOn: boolean } | null): void {
  if (!m || localStream) return;
  const raw = m.stream.getAudioTracks()[0];
  if (!raw || raw.readyState === 'ended') return;   // a stale one: the join asks the phone for a new microphone
  localStream = m.stream;
  raw.addEventListener('ended', () => onMicEnded(raw));
  const c = audioCtx();
  if (c) { try { const a = c.createAnalyser(); a.fftSize = 512; c.createMediaStreamSource(m.stream).connect(a); localAnalyser = a; } catch { localAnalyser = null; } }
  raw.enabled = micOn;   // closed until the voice layer opens it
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
  const pc = new RTCPeerConnection(rtcConfig());
  pushPc = pc;
  pc.onconnectionstatechange = () => { dbg('push pc', pc.connectionState, pc.iceConnectionState); if (pc.connectionState === 'failed' && pushPc === pc) void recover('push'); };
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
  const r = await ask('cf:push', { sdp: pc.localDescription.sdp, mid }, 20000);
  dbg('push: answer', r?.ok ? 'ok' : 'failed ' + (r?.error ?? ''));
  if (!r?.ok || !r.sdp) {
    if (r?.error === 'room-p2p' || (r?.mode && r.mode !== 'cfsfu')) { if (typeof r.epoch === 'number') hooks?.onRoomMode?.({ mode: r.mode, epoch: r.epoch }); throw new CfFallbackError('room-p2p'); }   // the failure moved the whole room: follow it
    throw new CfFallbackError('push-' + (r?.error === 'timeout' ? 'timeout' : 'api'));
  }
  mySessionId = String(r.sessionId ?? '');
  // the ANSWER's fmtp is what the encoder follows: say in-band FEC, mono and the bitrate there too (the offer alone is not enough)
  await pc.setRemoteDescription({ type: 'answer', sdp: tuneOpusSdp(r.sdp, OPUS_KBPS) });
  // The media path must come up: not "connecting" for ever (a UDP-blocked network with no relay used to sit here, showing "connected", heard by nobody).
  const up = await new Promise<boolean>(res => {
    if (pc.connectionState === 'connected') return res(true);
    const t = setTimeout(() => finish(false), PUSH_CONNECT_MS);
    function finish(v: boolean) { clearTimeout(t); pc.removeEventListener('connectionstatechange', on); res(v); }
    function on() { if (pc.connectionState === 'connected') finish(true); else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') finish(false); }
    pc.addEventListener('connectionstatechange', on);
  });
  dbg('push: connection', pc.connectionState);
  if (!up) throw new CfFallbackError('push-ice');
  // tell the server our media path is up before the others are told to pull us (it announces us after this, or after a timeout)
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
    // loud-speaker routing on phones: an inline, unmuted element at full volume (muting/`controls` would route to the earpiece or stop it)
    const el = document.createElement('audio');
    el.autoplay = true; el.muted = deaf(p.pub.identity); el.volume = 1;
    (el as any).playsInline = true; el.setAttribute('playsinline', ''); el.setAttribute('webkit-playsinline', '');
    el.style.display = 'none';
    document.body.appendChild(el);
    p.el = el;
  }
  p.el.srcObject = new MediaStream([tr.receiver.track]);
  try { tr.receiver.track.enabled = !deaf(p.pub.identity); } catch { /* gone */ }
  if (!deaf(p.pub.identity)) void playEl(p.el);
}

function playEl(el: HTMLAudioElement): Promise<boolean> {
  return el.play().then(() => { dbg('audio play ok'); if (![...pulled.values()].some(p => p.el?.paused && !deaf(p.pub.identity))) setBlocked(false); return true; })
    .catch(() => { dbg('audio play blocked'); setBlocked(true); return false; });
}

function ensurePullPc(): RTCPeerConnection {
  if (pullPc) return pullPc;
  const pc = new RTCPeerConnection(rtcConfig());
  pullPc = pc;
  pc.onconnectionstatechange = () => { dbg('pull pc', pc.connectionState, pc.iceConnectionState); if (pc.connectionState === 'failed' && pullPc === pc) void repairPull('pcfailed'); };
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

/** Pull whatever is published and not yet pulled. A failure is retried with backoff (a late publisher must never be lost), and escalates to a new pull session. */
function schedulePull(): void {
  if (pullTimer) return;
  pullTimer = setTimeout(() => {
    pullTimer = null;
    const my = seq, ep = pullEpoch;
    void queuePull(() => pullNow(my, ep)).then(() => { pullFailStreak = 0; }).catch((e: any) => {
      if (my !== seq || ep !== pullEpoch) return;
      pullFailStreak++;
      dbg('pull failed:', e?.message ?? e, 'streak', pullFailStreak);
      if (e?.reset || pullFailStreak >= 3) { pullFailStreak = 0; void repairPull(e?.reset ? 'session' : 'pullfail'); }
      else setTimeout(() => { if (my === seq && ep === pullEpoch) schedulePull(); }, backoffMs(pullFailStreak - 1));
    });
  }, 120);
}
const resetError = (what: string) => Object.assign(new Error('session gone ' + what), { reset: true });

async function pullNow(my: number, ep: number, retry = true): Promise<void> {
  const stale = () => my !== seq || ep !== pullEpoch || !roomName;
  if (stale()) return;
  const want = planPulls(published.values(), new Set(pulled.keys()), '', mySessionId);
  if (!want.length) return;
  dbg('pull: asking for', want.length, 'track(s); already pulled', pulled.size);
  const pc = ensurePullPc();
  const r = await ask('cf:pull', { tracks: want }, 15000);
  if (stale()) return;
  const got = (r?.tracks ?? []) as Array<{ mid: string | null; sessionId: string; trackName: string; errorCode?: string }>;
  dbg('pull: answer', r?.ok ? 'ok' : 'failed ' + (r?.error ?? ''), 'sdp', r?.sdp ? 'yes' : 'no', 'mids', got.filter(t => t.mid).length, 'errors', got.filter(t => t.errorCode).map(t => t.errorCode).join(',') || 'none');
  if (!r?.ok) {
    if (r?.reset) throw resetError('pull');
    if (retry) { await sleep(1500); return pullNow(my, ep, false); }
    throw new Error('pull ' + (r?.error ?? ''));
  }
  const fresh: string[] = [];
  const now = Date.now();
  for (const t of got) {
    const key = trackKey(t.sessionId, t.trackName);
    const pub = published.get(key);
    if (!pub || !t.mid || t.errorCode) continue;
    pulled.set(key, { pub, mid: t.mid, el: null, receiver: null, t0: now, flowing: false, flowSince: 0 });
    midToKey.set(t.mid, key);
    fresh.push(key);
  }
  try {
    if (r.sdp) {
      await pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await gathered(pc);
      dbg('pull: answering the SFU offer, transceivers', pc.getTransceivers().length);
      const rr = await ask('cf:renegotiate', { sdp: pc.localDescription!.sdp }, 12000);
      dbg('pull: renegotiate', rr?.ok ? 'ok' : 'failed ' + (rr?.error ?? ''));
      if (!rr?.ok) throw rr?.reset ? resetError('renegotiate') : new Error('renegotiate ' + (rr?.error ?? ''));
      attachLeftovers(pc);
    }
  } catch (e) {
    // a half-done exchange must not leave tracks that look pulled (planPulls would skip them for ever): undo, the caller retries
    if (!stale()) fresh.forEach(k => dropPulled(k));
    throw e;
  }
  if (stale()) return;
  startMeter();
}

function dropPulled(key: string): void {
  const p = pulled.get(key);
  pulled.delete(key);
  if (!p) return;
  if (p.mid) midToKey.delete(p.mid);
  if (p.el) { p.el.srcObject = null; p.el.remove(); }
  socket.emit('cf:unpull' as any, { tracks: [{ sessionId: p.pub.sessionId, trackName: p.pub.trackName }] }, () => {});
}

/** Throw the pull connection away (the server is told separately with cf:resetpull). */
function closePull(): void {
  pullEpoch++;
  if (pullTimer) { clearTimeout(pullTimer); pullTimer = null; }
  pulled.forEach(p => { if (p.el) { p.el.srcObject = null; p.el.remove(); } });
  pulled.clear(); midToKey.clear();
  const pc = pullPc; pullPc = null;
  if (pc) { pc.onconnectionstatechange = null; pc.ontrack = null; try { pc.close(); } catch { /* gone */ } }
  pullQ = Promise.resolve(); down.pull = null; pullFailStreak = 0;
}

/** The pull connection is dead or silent: a new Cloudflare pull session and a new connection, then pull everything again. */
async function repairPull(why: string): Promise<void> {
  if (repairing || recovering || !roomName) return;
  repairing = true; pullResets++;
  const my = seq;
  dbg('repair pull:', why);
  reportRecover('pull' + why); setLink('trouble'); okSince = 0;
  { const k = pullTroubleKind(why, pullResets); if (k) reportTrouble(k); }   // (the first rebuild of the pull line, and an expired session, are routine self-healing)
  closePull();
  const r = await ask('cf:resetpull', { why: reasonKind(why) }, 12000);
  repairing = false;
  if (my !== seq || !roomName) return;
  if (!r?.ok) { void recover('pullreset'); return; }
  schedulePull();
}

// ── speaking: one timer, four times a second, reading RTP audio levels (no WebAudio node per stream) ──
function startMeter(): void {
  if (meter) return;
  meter = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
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

// ── health: every 2 s (getStats per pulled track is not free), skipped while the page is hidden ──
const HEALTH_MS = 2000;
function startHealth(): void {
  if (health) return;
  lastTick = Date.now();
  health = setInterval(() => { void healthTick(); }, HEALTH_MS);
}

const packetsOf = async (rx: RTCRtpReceiver): Promise<number> => {
  let n = 0;
  (await rx.getStats()).forEach((x: any) => { if (x.type === 'inbound-rtp' && x.kind === 'audio') n = Math.max(n, x.packetsReceived ?? 0); });
  return n;
};

async function healthTick(): Promise<void> {
  const now = Date.now();
  const frozen = timersFrozen(lastTick, now, HEALTH_MS);   // the page slept (locked phone): the gap says nothing about the line
  lastTick = now;
  if (!roomName || recovering || repairing || ticking) return;
  ticking = true;
  try {
    keepAudioAlive();
    if (frozen) { down = { push: null, pull: null }; okSince = 0; pulled.forEach(p => { if (p.rx) p.rx = { n: p.rx.n, since: now }; }); }
    const pushV = wantPublish && pushPc ? pcVerdict(pushPc.connectionState, down.push, now) : { verdict: 'ok' as const, since: null };
    const pullV = pullPc ? pcVerdict(pullPc.connectionState, down.pull, now) : { verdict: 'ok' as const, since: null };
    down = { push: pushV.since, pull: pullV.since };
    if (pushV.verdict === 'recover') { void recover('push'); return; }
    if (pullV.verdict === 'recover') { void repairPull('pcdown'); return; }
    // hidden page: nobody can act on it and timers are throttled; judge afresh when it is back
    if (typeof document !== 'undefined' && document.hidden) { pulled.forEach(p => { p.rx = { n: p.rx?.n ?? 0, since: now }; }); return; }
    const stalled: string[] = [];
    await Promise.all([...pulled.entries()].map(async ([key, p]) => {
      let n = 0;
      if (p.receiver) { try { n = await packetsOf(p.receiver); } catch { return; } }
      if (pulled.get(key) !== p) return;
      // A publisher whose microphone is OFF (the game locked it: Bunker's other speakers, Azazel/Gossip outside the day) may send nothing: never judged,
      // not even a track that has not delivered a first packet — that case used to re-pull, rebuild the pull line and rejoin, over and over, in every turn.
      if (deaf(p.pub.identity) || !judgeable(peerMic.get(p.pub.sid ?? ''))) { p.rx = { n: Math.max(n, p.rx?.n ?? 0), since: now }; return; }
      const r = stallStep(p.rx ?? { n: 0, since: p.t0 }, n, now);
      p.rx = r.next;
      if (r.flowing && !p.flowing) { p.flowing = true; p.flowSince = now; repulls = 0; dbg('rx ok after', now - p.t0, 'ms, packets', n); }
      if (r.stalled) stalled.push(key);
    }));
    if (!roomName || recovering || repairing) return;
    if (stalled.length) { okSince = 0; handleStalled(stalled); return; }
    const linesUp = (!wantPublish || !pushPc || pushPc.connectionState === 'connected') && (!pullPc || pullPc.connectionState === 'connected' || pullPc.connectionState === 'new');
    if (!linesUp) { okSince = 0; return; }
    okSince ||= now;
    if (now - okSince > 2000) setLink('recovered');
    if (now - okSince > 20_000) { recAttempt = 0; repulls = 0; pullResets = 0; unstable = false; }   // stable: forgive the earlier trouble
  } finally { ticking = false; }
}

/** Tracks that stopped (or never started). Smallest repair first: pull the track again; if that keeps failing, a new pull connection; then rejoin. */
function handleStalled(keys: string[]): void {
  const withReceiver = [...pulled.values()].filter(p => p.receiver).length;
  dbg('stalled', keys.length, 'of', withReceiver, 'tracks');
  const rep = stallReport(repulls, keys.length, withReceiver, pullResets);   // (only what the smaller repairs did not cure is told to the server)
  if (rep) reportTrouble(rep);
  if (keys.length >= 2 && keys.length >= withReceiver) { void repairPull('stallall'); return; }   // everything at once: it is my pull line, not them
  const act = pullEscalation(repulls, pullResets);
  if (act === 'reset') { void repairPull('stall'); return; }
  if (act === 'rejoin') { void recover('stall'); return; }
  repulls++;
  reportRecover('repull'); setLink('trouble');
  keys.forEach(k => dropPulled(k));
  setTimeout(() => { if (roomName && !recovering) schedulePull(); }, 300);
}

/** Phones pause an <audio> when a call comes in or the page goes to the background: start it again; suspended WebAudio (it carries the voice mask) too. */
function keepAudioAlive(force = false): void {
  if (ctx && (ctx.state as string) !== 'running' && (ctx.state as string) !== 'closed') void ctx.resume().catch(() => {});
  if (audioBlocked && !force) return;   // already known to need a tap: onGesture() does it, no point in trying (and logging) every second
  pulled.forEach(p => { if (p.el && p.el.paused && p.el.srcObject && !deaf(p.pub.identity)) void playEl(p.el); });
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
/**
 * Tell the server this phone has trouble with the SFU (a stalled track, a line it had to rebuild): kinds only, rate limited (one per kind per 5 s, 8 a minute).
 * The server counts them per room — two phones, or a publisher's fatal kind, move the whole room to phone-to-phone (server/src/voiceRoomMode.ts).
 */
function reportTrouble(kind: string): void {
  if (!roomName || !socket.connected) return;
  const k = kindOf(kind);
  if (!troubleGate(troubleLog, k, Date.now())) return;
  socket.emit('cf:trouble' as any, { kind: k });
}
/** A recovery happened (`cf-reconnect-<reason>`, kinds only). */
function reportRecover(why: string): void {
  const room = roomName;
  if (!room) return;
  dbg('recover:', reasonKind(why));
  socket.emit('voice:report' as any, { room, ...whoAmI(), ctx: 'cfsfu', mic: micOn, relay: { sent: 0, received: 0, lost: 0 }, pairs: [{ sid: 'cf-recover', state: 'cf-reconnect-' + reasonKind(why), direct: false, relayIn: false, lc: null, rc: null, theyHear: null }] });
}

// ── server events, and the phone's own (screen on, network back, a tap) ──
let bound = false;
function bind(): void {
  if (bound) return;
  bound = true;
  socket.on('cf:peer' as any, (m: { room: string; sid: string; identity?: string; publish?: boolean; joined: boolean; mic?: boolean }) => {
    if (m.room !== roomName) return;
    if (m.joined) { peers.set(m.sid, { identity: m.identity ?? m.sid, publish: m.publish !== false }); if (typeof m.mic === 'boolean') peerMic.set(m.sid, m.mic); }
    else { const p = peers.get(m.sid); peers.delete(m.sid); peerMic.delete(m.sid); if (p) hooks?.onMask?.(p.identity, null); }
    report();
  });
  socket.on('cf:published' as any, (m: { room: string; sid: string; identity: string; sessionId: string; trackName: string }) => {
    if (m.room !== roomName || m.sid === mySid) return;   // by socket id: two phones may share an identity
    dbg('cf:published from', m.sid.slice(0, 4));
    // the same phone publishing again (a new connection): the old track is gone
    for (const [k, p] of published) if (p.sid === m.sid && p.sessionId !== m.sessionId) { published.delete(k); dropPulled(k); }
    published.set(trackKey(m.sessionId, m.trackName), { identity: m.identity, sessionId: m.sessionId, trackName: m.trackName, sid: m.sid });
    schedulePull();   // queued behind a pull in progress (queuePull), and retried if that fails
  });
  socket.on('cf:left' as any, (m: { room: string; sid: string; identity: string }) => {
    if (m.room !== roomName) return;
    for (const [k, p] of published) if (p.sid === m.sid) { published.delete(k); dropPulled(k); }
    peerMic.delete(m.sid);
    hooks?.onMask?.(m.identity, null);
  });
  socket.on('cf:mask' as any, (m: { room: string; sid?: string; identity: string; tag: string }) => {
    if (m.room === roomName && m.sid !== mySid) hooks?.onMask?.(m.identity, m.tag ? String(m.tag).slice(0, 24) : null);
  });
  socket.on('cf:mic' as any, (m: { room: string; sid: string; on: boolean }) => {
    if (m.room !== roomName) return;
    peerMic.set(m.sid, m.on === true);
    // unmuted: judge its track afresh from now (a silent pulled track after a mic toggle is re-pulled if no packets follow)
    if (m.on) { const now = Date.now(); pulled.forEach(p => { if (p.pub.sid === m.sid && p.rx) p.rx = { n: p.rx.n, since: now }; }); }
  });
  // somebody could not pull my track although I published it a while ago: my push is dead at Cloudflare
  socket.on('cf:rebuild' as any, (m: { room: string }) => { if (m.room === roomName && wantPublish && !recovering) void recover('rebuild'); });
  // the socket was lost: the voice room forgot us when it went (the server drops a member on disconnect) — on its return, go in again
  socket.on('disconnect', () => { if (roomName) { setLink('trouble'); okSince = 0; } });
  socket.on('connect', () => { if (roomName && hooks) void recover('socket'); });

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
    window.addEventListener('pageshow', () => wake());
    window.addEventListener('online', () => wake());
    window.addEventListener('offline', () => { if (roomName) { setLink('trouble'); okSince = 0; } });
    document.addEventListener('touchend', onGesture, { passive: true });
    document.addEventListener('click', onGesture);
    try { (navigator as any).mediaDevices?.addEventListener?.('devicechange', () => { if (micDead()) void healMic(); }); } catch { /* not everywhere */ }
  }
}

const micDead = (): boolean => !!roomName && wantPublish && micOn && (!localStream || localStream.getAudioTracks()[0]?.readyState === 'ended');

/** The screen is on again / the network is back: forget what the sleeping timers saw, start what the phone stopped, and look at the lines now. */
function wake(): void {
  if (!roomName) return;
  lastTick = 0; okSince = 0;
  pulled.forEach(p => { if (p.rx) p.rx = { n: p.rx.n, since: Date.now() }; });
  void audioCtx(); keepAudioAlive(true);
  if (micDead()) { if (localStream) onMicEnded(localStream.getAudioTracks()[0]!); else void healMic(); }
  if (recovering || !socket.connected) return;   // a closed socket comes back with its own 'connect' → recover
  const bad = (pc: RTCPeerConnection | null) => !!pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed');
  if (wantPublish && bad(pushPc)) void recover('wakepush');
  else if (bad(pullPc)) void repairPull('wakepull');
}


/** The page came back (the Bunker game calls this on every return to the foreground, whoever's turn it is): the same as the module's own wake-up. */
export function cfWake(): void { wake(); }

/** How many packets this phone has received from `identity` on the SFU (0 when no track of his is attached yet; null when not in an SFU room). */
export async function cfSpeakerPackets(identity: string): Promise<number | null> {
  if (!roomName) return null;
  let n = 0;
  for (const p of pulled.values()) if (p.pub.identity === identity && p.receiver) { try { n = Math.max(n, await packetsOf(p.receiver)); } catch { /* gone */ } }
  return n;
}

const sentBytes = async (pc: RTCPeerConnection): Promise<number> => {
  let n = 0;
  (await pc.getStats()).forEach((x: any) => { if (x.type === 'outbound-rtp' && x.kind === 'audio') n = Math.max(n, x.bytesSent ?? 0); });
  return n;
};
/** Wait for a running recovery to end (at most `ms`). */
async function settled(ms: number): Promise<void> { const t0 = Date.now(); while ((recovering || repairing) && Date.now() - t0 < ms) await sleep(150); }

/**
 * Make this phone's line ready for the speaker's turn: sound unlocked, a live microphone (opened again if the phone took it away), both connections really
 * connected and — when the microphone is open — bytes really leaving. A broken line is REBUILT here (rejoin in the same room: the others are not disturbed,
 * and it is a "benign" recovery: it says nothing about the SFU, so it never moves the room). 'needs_tap': the phone wants a finger for the microphone.
 */
export async function cfPrepare(o: { force?: boolean } = {}): Promise<'ready' | 'needs_tap' | 'failed'> {
  if (!roomName || !wantPublish) return 'failed';
  const room = roomName;
  void audioCtx(); keepAudioAlive(true);
  if (deadMicStream()) dropDeadMic();
  if (!localStream && !(await getMic())) return 'needs_tap';
  const raw = localStream?.getAudioTracks()[0];
  if (raw?.muted) {   // an interruption (a call, Siri): it may come back by itself
    await sleep(500);
    if (raw.muted || raw.readyState === 'ended') { dropDeadMic(); if (!(await getMic())) return 'needs_tap'; }
  }
  await settled(8000);
  if (roomName !== room) return 'failed';
  const bad = (pc: RTCPeerConnection | null) => !pc || pc.connectionState !== 'connected';
  let rebuild = !!o.force || bad(pushPc);
  if (!rebuild && micOn && pushPc) {   // the microphone is open: its bytes must be growing
    try { const a = await sentBytes(pushPc); await sleep(600); rebuild = (await sentBytes(pushPc)) <= a; } catch { rebuild = true; }
  }
  if (rebuild) {
    dbg('prepare: rebuilding the line');
    void recover('wakepush');
    await sleep(50);
    await settled(15000);
    if (roomName !== room || bad(pushPc)) return 'failed';
  } else if (bad(pullPc) && pullPc && pullPc.connectionState !== 'new') {
    void repairPull('wakepull'); await sleep(50); await settled(10000);
  }
  if (micDead()) return 'needs_tap';
  if (wantMask) await cfApplyMask(wantMask).catch(() => {});
  if (localStream) { const t = myTrack(); if (t) t.enabled = micOn; }
  return 'ready';
}

/** A tap is the moment phones allow sound and the microphone again: blocked <audio>, suspended WebAudio, an ended microphone. */
function onGesture(): void {
  if (!roomName) return;
  if (audioBlocked || (ctx && (ctx.state as string) !== 'running')) void cfStartAudio().then(ok => setBlocked(!ok));
  if (micDead()) void healMic();
}

/**
 * Start over in the same room (a connection died, the socket came back, the microphone changed…). Many tries, 1, 2, 4, 8, 15 s apart (with
 * jitter); the room name is kept the whole time, so the rest of the app still sees voice as on.
 * Out of tries: a PUBLISHER asks (onFallback) for the whole ROOM to be moved to p2p; a phone that only LISTENS never gives up (alone on p2p it would hear nobody).
 * A rejoin the server answers with "the room is p2p now" is not a failure: the room moved, the caller follows it (onRoomMoved).
 */
async function recover(why: string): Promise<void> {
  if (!roomName || !hooks || recovering) return;
  const room = roomName, id = myIdentity, h = hooks, pub = wantPublish;
  recovering = true; okSince = 0;
  const gen = ++recGen;
  // a recovery that was not followed by 20 s of healthy lines did not work: this one is another failed attempt (so a line that "joins" but never carries sound ends in the fallback)
  if (countsAsFailedRecovery(unstable, why)) recAttempt++;
  const tk = recoverTroubleKind(why, unstable);
  unstable = true;
  setLink('trouble');
  reportRecover(why);
  if (tk) reportTrouble(tk);   // (the first rejoin after a quiet spell is routine; one that did not stick is trouble)
  dbg('recover start:', reasonKind(why));
  let told = false;
  try {
    while (gen === recGen && roomName === room) {
      const plan = recoveryPlanFor(recAttempt, pub);
      if (plan.action === 'fallback') {
        dbg('recover: the SFU does not work for this speaker: asking for the room to be moved');
        cfReportFallback(room, 'recover');
        reportTrouble('recover-exhausted');
        recovering = false;
        h.onFallback?.('recover-exhausted');
        return;
      }
      if (!pub && !told && recAttempt >= 6) { told = true; reportTrouble('recover-exhausted'); }   // a listener cannot move the room alone, but the server counts it
      // (after a server restart every phone is here at once: 0…800 ms of its own keeps them from arriving together)
      await sleep((plan.delayMs || firstRecoveryDelayMs(why)) + (why === 'socket' ? rejoinJitterMs() : 0));
      if (gen !== recGen) return;
      if (!socket.connected) {
        if ((socket as any).active === false) socket.connect();
        const t0 = Date.now();
        while (!socket.connected && gen === recGen && Date.now() - t0 < 30_000) await sleep(400);
        if (gen !== recGen) return;
        if (!socket.connected) continue;   // still offline: wait again, this costs no attempt
      }
      try {
        resetMedia();
        await cfJoin(id, room, pub, h, true);
        if (gen !== recGen || roomName !== room) return;
        recovering = false;
        dbg('recover: joined again, attempt', recAttempt + 1);
        return;   // the health tick marks the link 'recovered' once the lines have been up for a moment
      } catch (e: any) {
        if (gen !== recGen) return;
        if (e instanceof CfFallbackError && e.kind === 'room-p2p') { recovering = false; dbg('recover: the room is p2p now: following it'); h.onRoomMoved?.(); return; }
        recAttempt++;
        dbg('recover: attempt failed:', e?.message ?? e);
      }
    }
  } finally { if (gen === recGen) recovering = false; }
}

/** Into a voice room. Throws CfFallbackError when the SFU cannot be used (the caller goes p2p), another Error when the room is closed. */
export async function cfJoin(identity: string, room: string, publish: boolean, h: CfHooks, rejoin = false): Promise<{ publish: boolean }> {
  if (!cfSupported()) throw new CfFallbackError('unsupported');
  bind();
  const my = ++seq;
  roomName = room; myIdentity = identity; hooks = h; wantPublish = publish;
  if (!rejoin) { recAttempt = 0; recovering = false; link = 'ok'; repulls = 0; pullResets = 0; unstable = false; troubleLog.length = 0; }
  if (!rejoin) h.onState({ status: 'connecting', error: null });
  // (the ICE servers are fetched alongside: STUN + TURN for both connections, see voiceIce.ts; `v: 2` = "I understand voice:mode")
  const [res, ice]: [any, RTCIceServer[]] = await Promise.all([ask('cf:join', { room, identity, publish, cid: CID, v: 2 }, 15000), getSfuIceServers().catch(() => iceNow)]);
  iceNow = ice;
  dbg('join:', res?.ok ? 'ok' : 'failed ' + (res?.error ?? ''), 'peers', res?.peers?.length ?? 0, 'published', res?.published?.length ?? 0, 'ice relay', ice.some(i => [i.urls].flat().some(u => /^turns?:/i.test(String(u)))));
  if (my !== seq) return { publish: false };
  if (res && typeof res.epoch === 'number' && (res.mode === 'cfsfu' || res.mode === 'p2p' || res.mode === 'livekit')) h.onRoomMode?.({ mode: res.mode, epoch: res.epoch });
  if (!res?.ok) {
    // the SERVER decides how a room travels: "p2p" means the room is (now) phone-to-phone and this phone joins it that way — with everybody else
    const roomP2p = res?.error === 'room-p2p' || (typeof res?.mode === 'string' && res.mode !== 'cfsfu');
    if (rejoin) throw roomP2p ? new CfFallbackError('room-p2p') : res?.fallback ? new CfFallbackError(res.error === 'timeout' ? 'join-timeout' : 'join-api') : new Error(res?.error ?? 'join failed');   // the room stays ours: recover() tries again
    roomName = null;
    if (roomP2p) throw new CfFallbackError('room-p2p');
    if (res?.fallback) throw new CfFallbackError(res.error === 'timeout' ? 'join-timeout' : 'join-api');
    h.onState({ status: 'disconnected', error: res?.error ?? '' });
    throw new Error(res?.error ?? 'join failed');
  }
  mySid = res.sid; wantPublish = !!res.publish;
  peers.clear(); peerMic.clear(); published.clear();
  for (const p of (res.peers ?? []) as Array<{ sid: string; identity: string; publish: boolean; mask?: string; mic?: boolean }>) {
    peers.set(p.sid, { identity: p.identity, publish: p.publish });
    if (typeof p.mic === 'boolean') peerMic.set(p.sid, p.mic);
    if (p.mask) h.onMask?.(p.identity, p.mask);
  }
  for (const p of (res.published ?? []) as CfPub[]) published.set(trackKey(p.sessionId, p.trackName), p);
  try {
    if (wantPublish) { await getMic(); await startPush(); }
    if (my !== seq) return { publish: false };
    await queuePull(() => pullNow(my, pullEpoch, false));
  } catch (e: any) {
    if (my === seq) {
      dbg('join: setup failed', e?.message ?? e);
      const kind = e instanceof CfFallbackError ? e.kind : 'setup';
      if (!rejoin) { await cfLeave(true); if (kind !== 'room-p2p') cfReportFallback(room, kind); }
      throw e instanceof CfFallbackError ? e : new CfFallbackError('setup');
    }
    return { publish: false };
  }
  if (my !== seq) return { publish: false };
  startMeter(); startHealth();
  setTimeout(sendReport, 4000);
  reporter ??= setInterval(() => sendReport(), 15000);
  if (rejoin) { if (myMaskTag) socket.emit('cf:mask' as any, { tag: myMaskTag }); }
  socket.emit('cf:mic' as any, { on: micOn });
  if (!rejoin) setLink('joined');
  h.onState({ status: 'connected', participants: headcount() });
  return { publish: wantPublish };
}

export async function cfStartAudio(): Promise<boolean> {
  void audioCtx();
  let ok = true;
  for (const p of pulled.values()) if (p.el && !deaf(p.pub.identity)) { if (!(await playEl(p.el))) ok = false; }
  if (ok) setBlocked(false);
  return ok;
}

/** Everything of the current session except the room itself: connections, pulled tracks, timers of the session. */
function resetMedia(): void {
  seq++;
  closePull();
  published.clear(); peerMic.clear();
  try { pushPc?.close(); } catch { /* gone */ }
  if (pushPc) pushPc.onconnectionstatechange = null;
  pushPc = null; pushTr = null; mySessionId = ''; lastSpeaking = '';
  down = { push: null, pull: null }; repairing = false; okSince = 0;
}

export async function cfLeave(keepMic = false): Promise<void> {
  recGen++; recovering = false;
  if (roomName) socket.emit('cf:leave' as any);
  const h = hooks;
  roomName = null;
  if (meter) { clearInterval(meter); meter = null; }
  if (reporter) { clearInterval(reporter); reporter = null; }
  if (health) { clearInterval(health); health = null; }
  resetMedia();
  peers.forEach(p => h?.onMask?.(p.identity, null));
  peers.clear();
  link = 'ok'; audioBlocked = false; recAttempt = 0; unstable = false;
  h?.onSpeaking(new Set());
  if (!keepMic) {
    leaveGen++;
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; localAnalyser = null; micOn = false; void dropMask(); }
  }
}

export const cfActive = (): boolean => roomName !== null;
void mySid;

/** For a look from the browser's console (and the tests): the SFU lines, what is pulled, and what the self-healing has been doing. */
(globalThis as any).__voiceCf = () => ({
  room: roomName, me: myIdentity, session: mySessionId, link, publishing: wantPublish, mic: micOn, hasMic: !!localStream,
  push: pushPc ? { state: pushPc.connectionState, ice: pushPc.iceConnectionState } : null,
  pull: pullPc ? { state: pullPc.connectionState, ice: pullPc.iceConnectionState } : null,
  relayInIce: iceNow.some(i => [i.urls].flat().some(u => /^turns?:/i.test(String(u)))),
  peers: peers.size, published: published.size,
  pulled: [...pulled.values()].map(p => ({ identity: p.pub.identity, flowing: p.flowing, packets: p.rx?.n ?? 0, publisherMic: peerMic.get(p.pub.sid ?? '') ?? null, muted: p.el?.muted ?? null })),
  recAttempt, unstable, recovering, repulls, pullResets,
});
