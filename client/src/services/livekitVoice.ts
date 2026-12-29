/**
 * livekitVoice — reusable LiveKit voice client (module-level singleton).
 *
 * One LiveKit Room at a time. The session lives outside React so it survives
 * component remounts (Lobby → Game transitions), mirroring webrtcService.
 *
 * Flow:
 *   1. fetch a token from the backend (GET /livekit/token)
 *   2. connect with livekit-client using { token, url } from the response
 *   3. remote audio tracks auto-attach to hidden <audio> elements
 *
 * NAT traversal (mobile data ↔ WiFi) is handled by the LiveKit server's
 * ICE/TURN — no app-side TURN config needed.
 */
// livekit-client is ~1 MB: it is loaded the first time a voice room is joined, not with the app (see loadLk).
import type * as LK from 'livekit-client';
type Room = LK.Room; type ConnectionState = LK.ConnectionState;
type RemoteTrack = LK.RemoteTrack; type RemoteTrackPublication = LK.RemoteTrackPublication; type RemoteParticipant = LK.RemoteParticipant;
let RoomCls!: typeof LK.Room, RoomEvent!: typeof LK.RoomEvent, Track!: typeof LK.Track, ConnectionState!: typeof LK.ConnectionState, VideoQuality!: typeof LK.VideoQuality;
let roomOptionsFor!: typeof import('@/lib/livekitRoomOptions').roomOptionsFor;
let lkLoad: Promise<void> | null = null;
function loadLk(): Promise<void> {
  return lkLoad ??= Promise.all([import('livekit-client'), import('@/lib/livekitRoomOptions')]).then(([m, o]) => {
    RoomCls = m.Room; RoomEvent = m.RoomEvent; Track = m.Track; ConnectionState = m.ConnectionState; VideoQuality = m.VideoQuality;
    roomOptionsFor = o.roomOptionsFor;
  }).catch(e => { lkLoad = null; throw e; });
}
import { emitWithAck, socket } from '@/lib/socket';
import { tNow } from '@/store/langStore';
import { voiceHeadcount } from '@/lib/voiceCount';
import { backoffMs, type VoiceLink } from '@/lib/cfSfuHelpers';
import { applyVoiceMask, resetVoiceMask, type VoiceMaskPreset } from '@/lib/voiceMask';
import { prepareCapture, prepareAmbient, setCaptureLive } from '@/lib/voiceCapture';
import { setNativeVoiceActive } from '@/lib/nativeVoice';
import type { Disguise } from '@/lib/voiceDisguise';
import {
  p2pSetListenMuted, p2pSetListenOnly, p2pSetMaskTag, p2pJoin, p2pLeave, p2pSetMic, p2pStartAudio, p2pActive, p2pApplyMask, p2pSetCamera,
  p2pWarmMic, p2pHasMic, p2pPublishing, p2pTakeMic, p2pAdoptMic, P2PRedirectError, CAMERA_CONSTRAINTS, p2pPrepare, p2pWake, p2pSpeakerPackets,
} from '@/services/p2pVoice';
import {
  cfSetListenMuted, cfSetListenOnly, cfJoin, cfLeave, cfActive, cfSetMic, cfStartAudio, cfApplyMask, cfSetMaskTag, cfSupported,
  cfWarmMic, cfHasMic, cfPublishing, cfTakeMic, cfAdoptMic, CfFallbackError, cfPrepare, cfWake, cfSpeakerPackets,
} from '@/services/cfSfuVoice';
import { prefetchIceServers } from '@/services/voiceIce';
import { parseRoomModeAck, pickTransport, shouldApplyMode, ROOM_MODE_ASK_MS, DEMOTE_WAIT_MS, MAX_HOPS, kindOf, type Transport, type RoomModeAck } from '@/lib/voiceTransport';
import { tapAction, shouldResumeMic, needsTapState, noTapState } from '@/lib/micTurn';

/** Either kind of phone-side voice (p2p mesh or Cloudflare SFU) is running: the two answer to the same calls below. */
const meshOn = (): boolean => p2pActive() || cfActive();
const mSetMic = (on: boolean): Promise<boolean> => (cfActive() ? cfSetMic(on) : p2pSetMic(on));
const mStartAudio = (): Promise<boolean> => (cfActive() ? cfStartAudio() : p2pStartAudio());
const mApplyMask = (preset: VoiceMaskPreset | null): Promise<void> => (cfActive() ? cfApplyMask(preset) : p2pApplyMask(preset));
const mWarmMic = (): Promise<boolean> => (cfActive() ? cfWarmMic() : p2pWarmMic());
const mHasMic = (): boolean => (cfActive() ? cfHasMic() : p2pHasMic());
const mPublishing = (): boolean => (cfActive() ? cfPublishing() : p2pPublishing());
type LiveMic = { stream: MediaStream; micOn: boolean };
/** The live microphone, taken out of whichever line holds it, to be given to the next line (a phone may not give it again without a tap). */
const takeMic = (): LiveMic | null => cfTakeMic() ?? p2pTakeMic();
const giveMic = (to: 'cfsfu' | 'p2p', m: LiveMic | null): void => { if (to === 'p2p') p2pAdoptMic(m); else cfAdoptMic(m); };
const dropMic = (m: LiveMic | null): void => { try { m?.stream.getTracks().forEach(t => t.stop()); } catch { /* gone */ } };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const vdbg = (...a: unknown[]): void => { try { console.info('[voice]', ...a); } catch { /* no console */ } };


const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? '';

export type LiveKitStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface LiveKitVoiceState {
  status: LiveKitStatus;
  room: string | null;
  /** User wants their mic on (subject to `dead` lock below). */
  micEnabled: boolean;
  /** Server forced listen-only (dead player) — mic cannot be turned on. */
  dead: boolean;
  /** Phase rule forced the mic off (e.g. not your speaking turn). */
  forceMuted: boolean;
  /** Human-readable reason for the phase force-mute. */
  forceMuteReason: string | null;
  /** Local camera is publishing. */
  cameraOn: boolean;
  participants: number;
  /** Browser blocked remote audio autoplay (mobile) — needs a tap to unlock. */
  audioBlocked: boolean;
  /**
   * The microphone SHOULD be on (the player joined, or it is his turn) but the phone would not open it without a tap (iOS after a reload):
   * the voice bar shows a big pulsing "tap" button, and the next tap anywhere opens it.
   */
  micNeedsTap: boolean;
  /** Why it waits for a tap: his turn has begun ('turn'), or he has just joined ('join'). */
  micTapWhy: 'turn' | 'join' | null;
  /** The NEXT speaker's phone wants a finger to take the microphone BEFORE his turn (iOS): the game shows a prompt early, so his turn starts with a live line. */
  micWarmTap: boolean;
  /**
   * How the voice line is doing, for the little dot in the voice bar (only the Cloudflare/p2p paths report anything but 'ok'):
   * 'reconnecting' = it is mending itself, 'p2p' = the SFU was given up and the room goes phone to phone, 'failed' = joining did not work (retry button).
   */
  link: VoiceLink;
  /** Bumped on any video / active-speaker change so React re-reads the getters. */
  rev: number;
  error: string | null;
}

const INITIAL: LiveKitVoiceState = {
  status: 'disconnected', room: null, micEnabled: false, dead: false, forceMuted: false, forceMuteReason: null, cameraOn: false, participants: 0, audioBlocked: false, micNeedsTap: false, micTapWhy: null, micWarmTap: false, link: 'ok', rev: 0, error: null,
};

// ── Module-level singleton ─────────────────────────────────────────────
let room: Room | null = null;
// Whether OUR microphone is currently open, so the audio session is not pulled
// out from under it by a voice post being played somewhere else in the app.
let micLive = false;
let state: LiveKitVoiceState = { ...INITIAL };
let currentRoomId: string | null = null;
let joinSeq = 0; // guards against races between rapid join/leave
const listeners = new Set<(s: LiveKitVoiceState) => void>();
const audioEls = new Map<string, HTMLAudioElement>();
/** A game closed this room's voice (the Azazel game outside the day): every received sound is muted, whoever publishes — see setRoomListenMuted. */
let roomListenMuted = false;
/**
 * Mute (or unmute) EVERYTHING received in the current voice room, on every transport (LiveKit, Cloudflare SFU, phone to phone, the relay).
 * The server cannot take back a track that is already published, so this is what makes a modified client that keeps publishing unheard by
 * honest ones. Module-level: it survives a re-join, and a game must set it back to false when it ends.
 */
export function setRoomListenMuted(muted: boolean): void {
  roomListenMuted = muted;
  applyListen();
  p2pSetListenMuted(muted); cfSetListenMuted(muted);
}
/** A turn-based game (Bunker): only this identity is heard, whatever it publishes — everyone else's sound is muted on this phone (null = everybody). */
let listenOnly: ReadonlySet<string> | null = null;
const identityOfKey = (k: string): string => k.slice(0, k.lastIndexOf(':'));
function applyListen(): void {
  audioEls.forEach((el, k) => { el.muted = roomListenMuted || (listenOnly !== null && !listenOnly.has(identityOfKey(k))); });
}
export function setRoomListenOnly(identity: string | null): void { setRoomListenOnlySet(identity === null ? null : [identity]); }
/** A SET of identities that are heard (Mafia night 0: exactly the mafia team); null = everybody, an empty array = nobody. Bunker's one speaker is the set of one. */
export function setRoomListenOnlySet(identities: readonly string[] | null): void {
  const identity = identities;
  listenOnly = identity === null ? null : new Set(identity);
  applyListen();
  p2pSetListenOnly(identity); cfSetListenOnly(identity);
}
export const isRoomListenMuted = (): boolean => roomListenMuted;
// Remote camera video, keyed by participant identity (== player id).
let remoteVideo = new Map<string, MediaStream>();
let localVideoStream: MediaStream | null = null;
let speakingIdentities = new Set<string>();
/**
 * The simulcast layer we last asked each publisher for, so a reflow that
 * changes nothing costs no signalling. Cleared with the rest of the media when
 * the room changes — otherwise the next room's first layout would skip every
 * subscription it believes it has already set.
 */
const lastQuality = new Map<string, string>();

/** Remote camera streams keyed by participant identity (player id). */
export function getLiveKitRemoteVideo(): Map<string, MediaStream> { return remoteVideo; }
export function getLiveKitLocalVideo(): MediaStream | null { return localVideoStream; }
export function getLiveKitSpeaking(): Set<string> { return speakingIdentities; }
/** Who is wearing a voice mask right now (identity → preset key). Only the fact and the preset; read after `rev` changes. */
const remoteMasks = new Map<string, string>();
export function getLiveKitMasks(): Map<string, string> { return remoteMasks; }
function setRemoteMask(identity: string, tag: string | null | undefined): void {
  if ((remoteMasks.get(identity) ?? null) === (tag || null)) return;
  if (tag) remoteMasks.set(identity, tag); else remoteMasks.delete(identity);
  bumpRev();
}
/** Tell the room whether I wear a mask (a LiveKit participant attribute; phone to phone, a small message to each phone). */
function publishMaskTag(): void {
  const tag = desired() ?? '';
  if (room) { try { void room.localParticipant.setAttributes({ mask: tag }).catch(() => {}); } catch { /* the badge is a nicety */ } }
  if (p2pActive()) p2pSetMaskTag(tag);
  if (cfActive()) cfSetMaskTag(tag);
}

function patch(p: Partial<LiveKitVoiceState>) {
  state = { ...state, ...p };
  listeners.forEach(l => l(state));
}

export function getLiveKitState(): LiveKitVoiceState { return state; }

export function subscribeLiveKit(l: (s: LiveKitVoiceState) => void): () => void {
  listeners.add(l); l(state);
  return () => listeners.delete(l);
}

function mapStatus(cs: ConnectionState): LiveKitStatus {
  switch (cs) {
    case ConnectionState.Connecting:   return 'connecting';
    case ConnectionState.Connected:    return 'connected';
    case ConnectionState.Reconnecting: return 'reconnecting';
    default:                           return 'disconnected';
  }
}

function attachTrack(track: RemoteTrack, p: RemoteParticipant, sid: string) {
  if (track.kind === Track.Kind.Audio) {
    const el = track.attach() as HTMLAudioElement;
    el.autoplay = true;
    (el as any).playsInline = true;
    el.style.display = 'none';
    document.body.appendChild(el);
    el.muted = roomListenMuted || (listenOnly !== null && !listenOnly.has(p.identity));
    audioEls.set(p.identity + ':' + sid, el);
  } else if (track.kind === Track.Kind.Video) {
    // Expose remote camera as a MediaStream for the UI's <video> tiles.
    remoteVideo.set(p.identity, new MediaStream([track.mediaStreamTrack]));
    bumpRev();
  }
}

function detachTrack(track: RemoteTrack, p: RemoteParticipant, sid: string) {
  if (track.kind === Track.Kind.Audio) {
    const el = audioEls.get(p.identity + ':' + sid);
    if (el) { el.remove(); audioEls.delete(p.identity + ':' + sid); }
  } else if (track.kind === Track.Kind.Video) {
    remoteVideo.delete(p.identity);
    bumpRev();
  }
}

function clearMedia() {
  audioEls.forEach(el => el.remove());
  audioEls.clear();
  remoteVideo = new Map();
  lastQuality.clear();
  localVideoStream = null;
  speakingIdentities = new Set();
}

let _rev = 0;
function bumpRev() { patch({ rev: ++_rev }); }

/** Not LiveKit's numParticipants (it counts me even when I only listen): remote participants + me if my token may publish. */
function lkHeadcount(r: Room): number {
  const remotes = [...r.remoteParticipants.values()];
  return voiceHeadcount(remotes.map(() => ({})), r.localParticipant?.permissions?.canPublish !== false);
}

function wireRoom(r: Room) {
  r.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    attachTrack(track, p, pub.trackSid);
  });
  r.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) => {
    detachTrack(track, p, pub.trackSid);
  });
  r.on(RoomEvent.ConnectionStateChanged, (cs: ConnectionState) => {
    patch({ status: mapStatus(cs) });
  });
  const updateCount = () => patch({ participants: lkHeadcount(r) });
  r.on(RoomEvent.ParticipantConnected, updateCount);
  r.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
    remoteVideo.delete(p.identity);
    setRemoteMask(p.identity, null);
    updateCount();
  });
  r.on(RoomEvent.ParticipantPermissionsChanged, updateCount);
  r.on(RoomEvent.ParticipantAttributesChanged, (_c: Record<string, string>, p: any) => {
    if (p && !p.isLocal) setRemoteMask(p.identity, p.attributes?.mask);
  });
  r.on(RoomEvent.Disconnected, () => { /* status handled by ConnectionStateChanged */ });
  // Mobile browsers (esp. iOS) block remote-audio autoplay until a user gesture.
  r.on(RoomEvent.AudioPlaybackStatusChanged, () => {
    patch({ audioBlocked: !r.canPlaybackAudio });
  });
  // Speaking rings.
  r.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    speakingIdentities = new Set(speakers.map(s => s.identity));
    bumpRev();
  });
  // Camera off in LiveKit MUTES the publication (no unsubscribe), which would
  // leave a frozen/black <video> — drop/restore the remote stream on mute state.
  r.on(RoomEvent.TrackMuted, (pub: any, participant: any) => {
    if (pub?.kind !== Track.Kind.Video) return;
    if (participant?.isLocal) { localVideoStream = null; bumpRev(); return; }
    if (participant?.identity) { remoteVideo.delete(participant.identity); bumpRev(); }
  });
  r.on(RoomEvent.TrackUnmuted, (pub: any, participant: any) => {
    if (pub?.kind !== Track.Kind.Video) return;
    const mst = pub?.track?.mediaStreamTrack;
    if (!mst) return;
    if (participant?.isLocal) { localVideoStream = new MediaStream([mst]); bumpRev(); return; }
    if (participant?.identity) { remoteVideo.set(participant.identity, new MediaStream([mst])); bumpRev(); }
  });
  // Event-driven local self-view: the moment our camera track publishes, expose
  // it as a stream (more reliable than capturing it right after setCameraEnabled).
  r.on(RoomEvent.LocalTrackPublished, (pub: any) => {
    if (pub?.kind === Track.Kind.Video && pub?.track?.mediaStreamTrack) {
      localVideoStream = new MediaStream([pub.track.mediaStreamTrack]);
      patch({ cameraOn: true, rev: ++_rev });
    }
    // Voice Mask perk. Hooked on publish rather than on join because the mic
    // track appears at several different moments — initial join, the iOS
    // gesture retry, and every unmute that republishes — and the mask has to
    // survive all of them.
    if (pub?.kind === Track.Kind.Audio && desired()) {
      void applyVoiceMask(r, desired());
    }
  });
  r.on(RoomEvent.LocalTrackUnpublished, (pub: any) => {
    if (pub?.kind === Track.Kind.Video) { localVideoStream = null; patch({ cameraOn: false, rev: ++_rev }); }
  });
}

// ── Voice Mask / Disguise ──────────────────────────────────────────────
// The wish is kept here rather than in the component tree: the mask must be
// re-applied by LocalTrackPublished long after whatever UI set it has unmounted.
//
// TWO wishes, not one. The coin-shop pitch mask is a cosmetic; the verified
// disguise is the thing standing between a player and being recognised. If they
// shared a slot, the perk push that runs on every reconnect would quietly strip
// a disguise mid-game — so the disguise simply wins while it is on, and the
// perk comes back by itself the moment it is switched off.
let perkMask: VoiceMaskPreset | null = null;
let disguiseMask: Disguise | null = null;
/**
 * WHICH room the disguise was chosen for.
 *
 * A disguise belongs to the table you put it on, not to you. Carrying it into
 * the next room — or into a private call — was the surprise: a player picks a
 * voice for one mafia game and then rings a friend in it. So the wish is bound
 * to a room id and dropped the moment a DIFFERENT room is joined; your normal
 * voice is what every new conversation starts with.
 *
 * Null while the choice is made outside any room (the lobby strip, before the
 * game connects) — that first room adopts it rather than throwing it away.
 */
let disguiseRoom: string | null = null;
function desired(): VoiceMaskPreset | null { return disguiseMask ?? perkMask; }

/**
 * Remembered as a PAIR, never as a bare voice.
 *
 * A reload in the middle of a game must not hand the table the real voice back
 * — that is the one moment the whole disguise was for. But the voice alone,
 * remembered forever, is what made it follow players into other rooms. The
 * room it belongs to is therefore part of what is stored, and it is honoured
 * only when that same room is joined again.
 */
const DISGUISE_KEY = 'vm.incognito.voice';
function persistDisguise(): void {
  try {
    if (disguiseMask) localStorage.setItem(DISGUISE_KEY, JSON.stringify({ v: disguiseMask, r: disguiseRoom }));
    else localStorage.removeItem(DISGUISE_KEY);
  } catch { /* private mode */ }
}
(function restoreDisguise() {
  try {
    const raw = localStorage.getItem(DISGUISE_KEY);
    if (!raw) return;
    // Older builds stored the bare preset name and meant it forever. That is
    // the habit being broken, so a leftover one is dropped rather than adopted
    // by whatever room happens to be next.
    if (raw[0] !== '{') { localStorage.removeItem(DISGUISE_KEY); return; }
    const p = JSON.parse(raw);
    if (p?.v) { disguiseMask = p.v as Disguise; disguiseRoom = typeof p.r === 'string' ? p.r : null; }
  } catch { /* unreadable — no disguise is the safe default */ }
})();

// Anything showing the disguise has to hear about a drop it did not ask for.
const disguiseListeners = new Set<(d: Disguise | null) => void>();
export function onDisguiseChange(fn: (d: Disguise | null) => void): () => void {
  disguiseListeners.add(fn);
  return () => disguiseListeners.delete(fn);
}
function announceDisguise(): void { disguiseListeners.forEach(l => l(disguiseMask)); }

/** Set (or clear) the pitch mask on the local mic. Safe before the mic exists. */
export async function setLiveKitVoiceMask(preset: VoiceMaskPreset | null): Promise<void> {
  perkMask = preset;
  await applyVoiceMask(room, desired());
  if (meshOn()) await mApplyMask(desired());
  publishMaskTag();
}

/** Set (or clear) the verified voice disguise. Overrides the perk while on. */
export async function setLiveKitDisguise(preset: Disguise | null): Promise<void> {
  disguiseMask = preset;
  disguiseRoom = preset ? currentRoomId : null;
  persistDisguise();
  await applyVoiceMask(room, desired());
  if (meshOn()) await mApplyMask(desired());
  publishMaskTag();
}

export function getLiveKitDisguise(): Disguise | null { return disguiseMask; }

/** The preset currently wished for — used to re-apply after a reconnect. */
export function getLiveKitVoiceMask(): VoiceMaskPreset | null { return desired(); }

/** Unlock remote audio playback. MUST be called from a user gesture (tap). */
export async function startLiveKitAudio(): Promise<void> {
  if (meshOn()) { const ok = await mStartAudio(); patch({ audioBlocked: !ok }); return; }
  if (!room) return;
  try { await room.startAudio(); patch({ audioBlocked: !room.canPlaybackAudio }); }
  catch { /* still blocked — user can retry */ }
}

// What /livekit/status said, kept ONLY as the fallback for a join whose `voice:room_mode` got no answer (see askRoomMode) and for the "voice is on" flag
// of the UI. It is looked at again after 5 minutes (a tab that stays open for days), and a failed look is never remembered.
const MODE_TTL_MS = 5 * 60_000;
let _enabledCache: boolean | null = null;
/** How voice travels, as the server last said: through LiveKit, the Cloudflare SFU, or phone to phone (services/p2pVoice.ts). Phone to phone is what an unknown server is assumed to do: a room on the SFU redirects it. */
let _mode: Transport = 'p2p';
let _modeAt = 0;
/** Synchronous cached enabled flag (null until the first probe resolves). */
export function getLiveKitEnabledCached(): boolean | null { return _enabledCache; }
async function loadStatus(): Promise<boolean> {
  try {
    const res = await fetch(`${SERVER_URL}/livekit/status?v=2`);
    const json = await res.json();
    _enabledCache = !!json?.enabled;
    _mode = json?.mode === 'p2p' ? 'p2p' : json?.mode === 'cfsfu' ? 'cfsfu' : 'livekit';
    _modeAt = Date.now();
    return _enabledCache;
  } catch {
    // A failed look is NOT remembered: it used to cache "voice is off" for as long as the page stayed open, so a phone that opened the app in a bad
    // moment (a redeploy, a weak signal) never got voice in any game until it was reloaded. The server always says voice is on.
    return _enabledCache ?? true;
  }
}
export async function fetchLiveKitEnabled(): Promise<boolean> {
  if (_enabledCache !== null) { if (Date.now() - _modeAt >= MODE_TTL_MS) void loadStatus(); return _enabledCache; }
  return loadStatus();
}

async function fetchToken(identity: string, roomId: string, canPublish: boolean): Promise<{ token: string; url: string }> {
  // A faction's night room (`id::mafia`, `id::yakuza`) is refused by the open
  // route — anyone could name it there. The game socket issues it instead,
  // after checking this player's team, life and phase on the server.
  // A meetup's room too: what somebody may do there is their account's, which the open route cannot know.
  if (roomId.includes(':') || roomId.startsWith('evt_')) {
    const res = await emitWithAck<unknown, { ok: boolean; data?: { token: string; url: string; room: string }; error?: string }>(
      'voice:livekit_token', { room: roomId },
    );
    if (!res?.ok || !res.data?.token || !res.data.url) throw new Error(res?.error || 'Failed to get voice token.');
    if (res.data.room !== roomId) throw new Error('Voice room changed; retrying.');
    return { token: res.data.token, url: res.data.url };
  }
  const qs = new URLSearchParams({ identity, room: roomId, canPublish: canPublish ? '1' : '0' });
  const res = await fetch(`${SERVER_URL}/livekit/token?${qs.toString()}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.ok || !json.token || !json.url) {
    throw new Error(json?.error || 'Failed to get voice token.');
  }
  return { token: json.token, url: json.url };
}

export interface JoinVoiceOpts {
  /** false → join muted & listen-only (player already dead). */
  alive?: boolean;
  /** false → do not switch the microphone on after joining (a transport switch of a player who had it off, or locked by the game). Default true. */
  startMic?: boolean;
}

/**
 * Join the voice room `roomId` as `identity`. Idempotent for the same room; switching rooms leaves the previous one first.
 *
 * HOW the room travels is the SERVER's word, asked at EVERY join (`voice:room_mode`, see askRoomMode): the Cloudflare SFU, phone to phone, or LiveKit.
 * What this page cached from /livekit/status when it loaded is only the fallback for a question that got no answer. And the transport of a ROOM never
 * changes for one phone alone: when the SFU cannot be used by a speaker, the server moves the whole room and tells everybody (`voice:mode`, see
 * switchTransport) — a phone that went phone-to-phone by itself would be in another server room, deaf to the others and unheard by them.
 */
let lastJoin: { identity: string; roomId: string; opts: JoinVoiceOpts } | null = null;
/** Bumped by every NEW intent (a join, a real leave): a transport hand-over or a join that was started under an older one gives up when it sees the change. */
let intentGen = 0;
/** The single transport hand-over that is running (cf → p2p), so the server's broadcast, a rejoin's answer and a failed line do not each start one. */
let switching: Promise<void> | null = null;
/** What the server last said about the room this phone is in (the epoch makes late or repeated `voice:mode` messages harmless). */
let roomKnown: { room: string; mode: Transport; epoch: number } | null = null;
/** The player wants his microphone on whenever he may have it (false once he switched it off himself). */
let micIntent = true;
/** The line was locked (force-muted) while the microphone was wanted but not open: lifting the lock must open it, whatever the gate remembered. */
let lockOwed = false;

const rememberRoomMode = (roomId: string, mode: Transport, epoch: number): void => { if (roomId) roomKnown = { room: roomId, mode, epoch }; };

/** The red "თავიდან ცდა" button: run the last join again from scratch (keeps the dead / force-muted state). */
export async function retryLiveKitVoice(): Promise<void> {
  const j = lastJoin;
  if (!j) return;
  const { dead, forceMuted, forceMuteReason } = state;
  patch({ link: 'reconnecting', error: null });
  await leaveLiveKitVoice({ switching: true });
  patch({ link: 'reconnecting', dead });
  await joinLiveKitVoice(j.identity, j.roomId, { ...j.opts, alive: !dead });
  if (forceMuted && meshOn()) await setLiveKitForceMuted(true, forceMuteReason);
}

/** Ask the server how this room travels (cheap: no Cloudflare call). Null when there is no answer within 2 s — an older server, or a bad line. */
function askRoomMode(roomId: string): Promise<RoomModeAck | null> {
  return new Promise(resolve => {
    let done = false;
    const finish = (v: RoomModeAck | null) => { if (!done) { done = true; clearTimeout(t); socket.off('connect', go); resolve(v); } };
    const t = setTimeout(() => finish(null), ROOM_MODE_ASK_MS);
    const go = () => { try { socket.emit('voice:room_mode' as any, { room: roomId }, (r: unknown) => finish(parseRoomModeAck(r))); } catch { finish(null); } };
    if (socket.connected) go(); else socket.once('connect', go);   // right after a page load the socket may still be connecting
  });
}

/**
 * The SFU cannot be used by this phone and it speaks: ask the server to move the WHOLE room to phone-to-phone, never to go there alone.
 * 'p2p': the room is p2p (join it). 'cfsfu': the server did not move it (keep trying the SFU). 'unknown': no word at all — an older server or no
 * line — then this phone goes p2p after DEMOTE_WAIT_MS, as the old build always did.
 */
async function requestDemote(roomId: string, why: string): Promise<'p2p' | 'cfsfu' | 'unknown'> {
  const ack = await new Promise<{ ok?: boolean; mode?: string; epoch?: number } | null>(resolve => {
    const t = setTimeout(() => resolve(null), DEMOTE_WAIT_MS);
    try { socket.emit('voice:demote' as any, { room: roomId, why: kindOf(why) }, (r: any) => { clearTimeout(t); resolve(r ?? null); }); }
    catch { clearTimeout(t); resolve(null); }
  });
  if (ack?.ok && (ack.mode === 'p2p' || ack.mode === 'cfsfu')) {
    rememberRoomMode(roomId, ack.mode, Number(ack.epoch) || 0);
    return ack.mode;
  }
  // Refused (not in the room any more, rate limit) or not answered: the room's own answer is the truth, so a lost packet never sends a phone off alone
  const a = await askRoomMode(roomId);
  if (a?.mode === 'p2p' || a?.mode === 'cfsfu') { rememberRoomMode(roomId, a.mode, a.epoch); return a.mode; }
  return 'unknown';
}

export async function joinLiveKitVoice(identity: string, roomId: string, opts: JoinVoiceOpts = {}): Promise<void> {
  if (currentRoomId === roomId && room && room.state !== ConnectionState.Disconnected) {
    return; // already in this room
  }
  if (currentRoomId === roomId && meshOn()) return;
  lastJoin = { identity, roomId, opts };
  const gen = ++intentGen;
  micIntent = opts.startMic !== false; lockOwed = false;
  bindGlue();
  prefetchIceServers();   // the SFU connections want STUN + TURN: have the list ready when the join gets there
  await teardown({ switching: true });
  if (gen !== intentGen) return;
  const [, ack] = await Promise.all([fetchLiveKitEnabled(), askRoomMode(roomId)]);
  if (gen !== intentGen) return;
  const pick = pickTransport({ ack, cached: _mode, cfOk: cfSupported() });
  rememberRoomMode(roomId, pick.transport, pick.epoch);
  vdbg('join', pick.transport, 'epoch', pick.epoch, pick.source === 'server' ? '(server)' : '(cached: no answer)');
  if (pick.needsDemote) { await requestDemote(roomId, 'unsupported'); if (gen !== intentGen) return; }   // this browser cannot do the SFU: the room moves, with everybody
  if (pick.transport === 'cfsfu') return joinCf(identity, roomId, opts);
  if (pick.transport === 'p2p') return joinP2P(identity, roomId, opts);
  return joinLiveKit(identity, roomId, opts);
}

/** The LiveKit way (VOICE_MODE=livekit on the server). */
async function joinLiveKit(identity: string, roomId: string, opts: JoinVoiceOpts): Promise<void> {
  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId;

  // A disguise does not travel. Chosen with no room open, this first room
  // adopts it; chosen for some other room, it ends here — which is what makes
  // "my own voice" the state every new room and every call starts in.
  if (disguiseMask) {
    if (disguiseRoom === null) disguiseRoom = roomId;
    else if (disguiseRoom !== roomId) { disguiseMask = null; disguiseRoom = null; announceDisguise(); }
    persistDisguise();
  }
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, error: null });

  try {
    const { token, url } = await fetchToken(identity, roomId, alive);
    if (seq !== joinSeq) return; // a newer join/leave superseded us

    await loadLk();
    if (seq !== joinSeq) return;
    const r = new RoomCls(roomOptionsFor(roomId));
    wireRoom(r);
    await r.connect(url, token);
    if (seq !== joinSeq) { r.disconnect(); return; }

    room = r;
    r.remoteParticipants.forEach(p => setRemoteMask(p.identity, p.attributes?.mask));
    publishMaskTag();
    patch({ status: mapStatus(r.state), participants: lkHeadcount(r), audioBlocked: !r.canPlaybackAudio });
    // Android: keep the room running behind other apps. Started here, on
    // screen, because Android will not start it once the app is behind.
    setNativeVoiceActive(true);

    // Alive players publish their mic on by default; dead players stay muted.
    if (alive) {
      try {
        // Safari refuses capture outright while its audio session is in the
        // 'playback' category — which is where playing any voice clip leaves it.
        prepareCapture();
        await r.localParticipant.setMicrophoneEnabled(true);
        setCaptureLive(true);
        micLive = true;
        patch({ micEnabled: true });
      } catch (micErr: any) {
        // iOS blocks getUserMedia outside a user gesture. The ROOM connection
        // succeeded — stay connected in listen mode (no scary raw browser
        // error) and grab the mic automatically on the first tap.
        patch({ micEnabled: false, error: null });
        armLiveKitMicGestureRetry(r);
        void micErr;
      }
    }
  } catch (e: any) {
    if (seq === joinSeq) {
      patch({ status: 'disconnected', error: friendlyLiveKitError(e) });
      currentRoomId = null;
    }
    throw e;
  }
}

function meshHooks() {
  return {
    onState: (p: any) => patch({ ...p, ...(p.error === undefined ? {} : { error: p.error }) } as Partial<LiveKitVoiceState>),
    onSpeaking: (who: Set<string>) => { speakingIdentities = who; bumpRev(); },
    onVideo: (id: string, stream: MediaStream | null) => { if (stream) remoteVideo.set(id, stream); else remoteVideo.delete(id); bumpRev(); },
    onMask: (id: string, tag: string | null) => setRemoteMask(id, tag),
    /** After a server restart the room may be on the SFU again: a phone that was phone-to-phone goes there with the others. */
    onRedirect: (_to: 'cfsfu', epoch: number) => { if (currentRoomId) rememberRoomMode(currentRoomId, 'cfsfu', epoch); void switchTransport('cfsfu', 'redirect'); },
  };
}

let cfIdentity = '';
function cfHooks() {
  return {
    ...meshHooks(),
    /** The SFU does not work for this SPEAKER (its line kept failing): the server is asked to move the whole room — this phone never goes alone. */
    onFallback: (why: string) => { void roomToP2P(why); },
    onRoomMode: (m: { mode: Transport; epoch: number }) => { if (currentRoomId) rememberRoomMode(currentRoomId, m.mode, m.epoch); },
    onRoomMoved: () => { void switchTransport('p2p', 'room-p2p'); },
  };
}

/** Switch the microphone on after a join, for a speaker who wants it; if the phone will not open it without a tap, show the "tap" button. */
async function openMicAfterJoin(publish: boolean, alive: boolean, opts: JoinVoiceOpts): Promise<void> {
  void mApplyMask(desired());   // a mask asked for before the microphone existed is remembered by the line and put on when it opens
  if (!publish || !alive) return;
  if (opts.startMic === false) return;
  if (state.forceMuted) { lockOwed = micIntent; return; }   // the game has the line locked: the microphone is opened when the lock is lifted (or by the first tap)
  try {
    prepareCapture();
    await mSetMic(true);
    if (state.forceMuted || state.dead) { await mSetMic(false).catch(() => {}); return; }   // a lock came while it was opening
    setCaptureLive(true); micLive = true;
    patch({ micEnabled: true, ...noTapState });
  } catch { patch({ ...needsTapState('join'), error: null }); }
}

/**
 * Voice through the Cloudflare SFU (services/cfSfuVoice.ts). Anything wrong when joining (API error, a connection that does not come up) and the
 * SPEAKER asks the server to move the WHOLE room to phone-to-phone (never goes there alone); a phone that only listens keeps trying the SFU.
 * Camera is not carried by the SFU.
 */
async function joinCf(identity: string, roomId: string, opts: JoinVoiceOpts, hops = MAX_HOPS): Promise<void> {
  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId; cfIdentity = identity;
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, ...noTapState, error: null });
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await cfJoin(identity, roomId, alive, cfHooks());
      publishMaskTag();
      if (seq !== joinSeq) return;
      if (attempt > 0) patch({ link: 'ok' });   // it took retries (the bar said "reconnecting"): it is joined now
      setNativeVoiceActive(true);
      await openMicAfterJoin(r.publish, alive, opts);
      return;
    } catch (e: any) {
      if (seq !== joinSeq) return;
      if (!(e instanceof CfFallbackError)) { patch({ status: 'disconnected', error: friendlyLiveKitError(e), link: 'failed' }); currentRoomId = null; return; }
      const mic = cfTakeMic();   // the microphone the failed attempt took stays open for whatever comes next
      await cfLeave(false).catch(() => {});
      if (seq !== joinSeq) { dropMic(mic); return; }
      // 1. the server says the room is phone-to-phone (it moved, maybe because of this very failure): join it that way, with everybody else
      if (e.kind === 'room-p2p') { currentRoomId = null; giveMic('p2p', mic); return joinP2P(identity, roomId, opts, hops - 1); }
      // 2. the SFU does not work for this phone. A speaker asks for the room to be moved (and follows the answer); a listener has no say and keeps trying
      if (alive || e.kind === 'unsupported') {
        console.warn('[voice] Cloudflare SFU unusable for this phone, asking the server to move the room:', e.kind);
        const r = await requestDemote(roomId, e.kind);
        if (seq !== joinSeq) { dropMic(mic); return; }
        if (r !== 'cfsfu') { currentRoomId = null; giveMic('p2p', mic); return joinP2P(identity, roomId, opts, hops - 1); }
      }
      // 3. still the SFU (a listener, or the server did not move the room): try again, slowly; the room may be moved meanwhile
      giveMic('cfsfu', mic);
      patch({ link: 'reconnecting' });
      await sleep(backoffMs(attempt));
      if (seq !== joinSeq) return;
      const a = await askRoomMode(roomId);
      if (seq !== joinSeq) return;
      if (a?.mode === 'p2p') { rememberRoomMode(roomId, 'p2p', a.epoch); currentRoomId = null; return joinP2P(identity, roomId, opts, hops - 1); }
    }
  }
}

/** The same join, phone to phone: no token, no LiveKit room — our server only introduces the phones. */
async function joinP2P(identity: string, roomId: string, opts: JoinVoiceOpts, hops = MAX_HOPS): Promise<void> {
  const seq = ++joinSeq;
  const alive = opts.alive !== false;
  currentRoomId = roomId;
  patch({ status: 'connecting', room: roomId, dead: !alive, micEnabled: false, ...noTapState, error: null });
  try {
    const r = await p2pJoin(identity, roomId, alive, meshHooks());
    publishMaskTag();
    if (seq !== joinSeq) return;
    setNativeVoiceActive(true);
    await openMicAfterJoin(r.publish, alive, opts);
  } catch (e: any) {
    if (seq !== joinSeq) return;
    // the room is on the SFU (the server says so): it is joined THERE — a phone alone on p2p would be deaf to everybody
    if (e instanceof P2PRedirectError && hops > 0) { rememberRoomMode(roomId, 'cfsfu', e.epoch); const mic = p2pTakeMic(); currentRoomId = null; giveMic('cfsfu', mic); return joinCf(identity, roomId, opts, hops - 1); }
    patch({ status: 'disconnected', error: friendlyLiveKitError(e), link: 'failed' }); currentRoomId = null;
  }
}

/** A speaker's SFU line gave up: ask the server to move the room, then follow its word (or, without one, go p2p after a few seconds). */
async function roomToP2P(why: string): Promise<void> {
  const rid = currentRoomId;
  if (!rid) return;
  const r = await requestDemote(rid, why);
  if (rid !== currentRoomId) return;
  if (r === 'cfsfu') return;   // the server did not move it: the line keeps healing by itself
  await switchTransport('p2p', why);
}

/**
 * Carry on in the SAME room over the other transport (cf → p2p when the server moved the room; p2p → cf after a restart redirected it), keeping what the
 * player had: dead, the game's mute lock and its reason, his own microphone choice, the mask, the listen-muted state. Not a failure: nothing is reported.
 * One at a time (a second request while one runs gets the same promise), and given up when the player leaves or joins another room meanwhile.
 */
function switchTransport(to: 'p2p' | 'cfsfu', why: string): Promise<void> {
  if (switching) return switching;
  const rid = currentRoomId, j = lastJoin;
  if (!rid || !j || j.roomId !== rid) return Promise.resolve();
  const on = cfActive() ? 'cfsfu' : p2pActive() ? 'p2p' : null;
  if (on === to || (on === null && to === 'p2p')) return Promise.resolve();
  const gen = intentGen;
  const keep = { dead: state.dead, forceMuted: state.forceMuted, reason: state.forceMuteReason, micWanted: (state.micEnabled || state.micNeedsTap) && micIntent, owed: lockOwed };
  vdbg('moving this room to', to, '(' + why + ')');
  const p = (async () => {
    const mic = takeMic();   // keep the live microphone: a phone may not give a new one without a tap
    await teardown({ switching: true });
    if (gen !== intentGen) { dropMic(mic); return; }
    giveMic(to, mic);
    const o: JoinVoiceOpts = { ...j.opts, alive: !keep.dead, startMic: keep.micWanted && !keep.forceMuted };
    rememberRoomMode(rid, to, roomKnown?.room === rid ? roomKnown.epoch : 0);
    if (to === 'p2p') await joinP2P(j.identity, rid, o); else await joinCf(j.identity, rid, o);
    if (gen !== intentGen || state.status === 'disconnected') return;
    if (to === 'p2p') patch({ link: 'p2p' });   // the blue dot: this room goes phone to phone now
    // The gate may have moved while the transport was changing (nothing was active to apply it to): go by what it is NOW, not by what it was.
    if (state.forceMuted) { if (!keep.forceMuted) lockOwed = lockOwed || keep.micWanted; else lockOwed = keep.owed || keep.micWanted; await setLiveKitForceMuted(true, state.forceMuteReason ?? keep.reason); }
    else if (keep.forceMuted && keep.owed && !state.dead && micIntent) { lockOwed = true; await setLiveKitForceMuted(false); }   // the lock lifted meanwhile: its resume had nothing to open
  })().catch(e => { vdbg('switch failed:', e?.message ?? e); }).finally(() => { switching = null; });
  switching = p;
  return p;
}

// ── the server's word about a room, and the taps ────────────────────────────────────────────────
let glueBound = false;
let lastTapAt = 0;
function bindGlue(): void {
  if (glueBound) return;
  glueBound = true;
  // The server moved this room to phone-to-phone: everybody in it follows, at once (a stale or repeated message changes nothing: epochs).
  socket.on('voice:mode' as any, (m: { room?: unknown; mode?: unknown; epoch?: unknown }) => {
    const roomId = String(m?.room ?? '');
    if (!roomId || roomId !== currentRoomId) return;
    const cur = roomKnown && roomKnown.room === roomId ? { mode: roomKnown.mode, epoch: roomKnown.epoch } : null;
    if (!shouldApplyMode(cur, { mode: m?.mode, epoch: m?.epoch })) return;
    rememberRoomMode(roomId, m!.mode as Transport, Number(m!.epoch));
    if (m!.mode === 'p2p' && cfActive()) void switchTransport('p2p', 'room-mode');
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('touchend', onTap, { passive: true });
    document.addEventListener('click', onTap);
  }
}

/**
 * A tap anywhere is the one moment the phone lets the page take the microphone (an iPhone after a reload, or when the game had the line locked at
 * the join): open it when it should be on and is not; or just take it, closed, when the game has the line locked — so the unlock at the speaker's
 * turn (a server message, not a finger) needs no gesture any more. See lib/micTurn.ts.
 */
function onTap(e?: Event): void {
  if (e && e.isTrusted === false) return;   // only a real finger counts: a script's .click() is no gesture to the phone, so it would only fail (and look like a refusal)
  const now = Date.now();
  if (now - lastTapAt < 400 || !meshOn()) return;
  lastTapAt = now;
  if (state.micWarmTap) void prepareToSpeak({});   // the early prompt asked for this finger
  const act = tapAction({ publishing: mPublishing(), dead: state.dead, forceMuted: state.forceMuted, micEnabled: state.micEnabled, micNeedsTap: state.micNeedsTap, hasStream: mHasMic(), intent: micIntent });
  if (act === 'open') {
    prepareCapture();
    mSetMic(true).then(on => { tapFails = 0; if (on !== micLive) { setCaptureLive(on); micLive = on; } patch({ micEnabled: on, ...noTapState, error: null }); void mApplyMask(desired()); })
      .catch((err: any) => {
        // refused although a finger touched the screen: the permission is the problem, not the lack of a tap — say so, and stop pulsing after the second time
        tapFails++;
        patch({ micEnabled: false, error: friendlyLiveKitError(err), ...(tapFails >= 2 ? noTapState : {}) });
      });
  } else if (act === 'warm') {
    void mWarmMic().catch(() => {});
  }
}
let tapFails = 0;

/** Map raw browser/LiveKit errors to something a player can act on. */
function friendlyLiveKitError(e: any): string {
  const raw = String(e?.message ?? '');
  // getUserMedia permission denial (a real, user-actionable block).
  if (/not allowed by the user agent|denied permission|NotAllowed|Permission denied/i.test(raw)) {
    return tNow().misc.micBlockedTap;
  }
  if (/NotReadable|in use/i.test(raw)) {
    return tNow().misc.micBusy;
  }
  // Safari's session category. prepareCapture() clears this before every mic
  // grab; if it still shows up, the page has an audio route it will not give
  // back, and a reload is genuinely the fix.
  if (/AudioSession/i.test(raw)) {
    return 'ხმის სესია დაკავებულია — გადატვირთე გვერდი';
  }
  // LiveKit publish-permission / "insufficient permissions" errors are NOT
  // user-actionable and self-heal (fresh token grants publish + reconnect
  // retry). Never show them — they only confuse. Log-only.
  if (/insufficient permission|not allowed to publish|failed to publish|permissions/i.test(raw)) {
    console.warn('[livekit] suppressed publish-permission error:', raw);
    return '';
  }
  return raw || 'Voice connection failed.';
}

/** One-shot: enable the mic on the next user tap (getUserMedia needs a gesture on iOS). */
function armLiveKitMicGestureRetry(r: Room): void {
  const retry = () => {
    document.removeEventListener('touchend', retry);
    document.removeEventListener('click', retry);
    if (room !== r || state.dead || state.forceMuted || state.micEnabled) return;
    prepareCapture();
    r.localParticipant.setMicrophoneEnabled(true)
      .then(() => patch({ micEnabled: true, error: null }))
      .catch(() => { /* the 🎙 button remains as the manual path */ });
  };
  document.addEventListener('touchend', retry, { once: true, passive: true });
  document.addEventListener('click', retry, { once: true });
}

/** Toggle / set the local mic. Ignored while dead or phase-force-muted. */
export async function setLiveKitMic(enabled: boolean): Promise<void> {
  if (meshOn()) {
    if ((state.dead || state.forceMuted) && enabled) return;
    micIntent = enabled; lockOwed = false;   // what the player chose: a microphone he switched off stays off through the game's locks
    try {
      if (enabled) prepareCapture();
      const on = await mSetMic(enabled);
      if (on !== micLive) { setCaptureLive(on); micLive = on; }
      patch({ micEnabled: on, ...noTapState, error: null });
    } catch (e: any) { patch({ micEnabled: false, ...noTapState, error: enabled ? friendlyLiveKitError(e) : null }); }   // (a button press is a gesture: a refusal here is the permission)
    return;
  }
  if (!room) return;
  if ((state.dead || state.forceMuted) && enabled) return; // locked — cannot un-mute
  try {
    if (enabled) prepareCapture();
    await room.localParticipant.setMicrophoneEnabled(enabled);
    if (enabled !== micLive) { setCaptureLive(enabled); micLive = enabled; }
    patch({ micEnabled: enabled, error: null });
  } catch (e: any) {
    // "insufficient permissions" means this connection is holding a stale token
    // that was issued without publish rights (e.g. joined earlier as a
    // spectator/dead). Reconnect once to fetch a fresh (publish-granted) token,
    // then retry — so the mic self-heals instead of erroring out.
    const raw = String(e?.message ?? '');
    if (enabled && !_micPermRetry && /insufficient permission|permission|not allowed to publish/i.test(raw)) {
      _micPermRetry = true;
      const rid = currentRoomId, id = room.localParticipant.identity, wasDead = state.dead;
      try {
        await leaveLiveKitVoice({ switching: true });
        if (rid) await joinLiveKitVoice(id, rid, { alive: !wasDead });
        await new Promise(r => setTimeout(r, 250));
        if (room) { prepareCapture(); await room.localParticipant.setMicrophoneEnabled(true); patch({ micEnabled: true, error: null }); }
      } catch { patch({ micEnabled: false, error: friendlyLiveKitError(e) }); }
      finally { _micPermRetry = false; }
      return;
    }
    if (enabled) patch({ micEnabled: false, error: friendlyLiveKitError(e) });
    else patch({ micEnabled: false });
  }
}
let _micPermRetry = false;

/**
 * Apply a server phase rule: force-mute (lock mic off) or force-unmute (allow
 * speaking again). Mirrors the Mafia phase voice logic so LiveKit users are
 * only heard when it's their turn. Dead players stay listen-only regardless.
 */
/** Staff froze this room's voice (or this person's): no game rule may lift it. Unfrozen, the line is joined again (the server had let it in as a listener). */
let staffLock = false;
export async function setStaffVoiceLock(on: boolean, reason = '❄️ ხმა გათიშულია მოდერაციის მიერ'): Promise<void> {
  if (on === staffLock) return;
  staffLock = on;
  await setLiveKitForceMuted(on, reason);
  if (!on && state.room) await retryLiveKitVoice();
}

export async function setLiveKitForceMuted(muted: boolean, reason?: string | null, opts: { resumeMic?: boolean } = {}): Promise<void> {
  if (!muted && staffLock) return;
  // The moment the lock comes: was the microphone wanted but not open (it waited for a tap)? Then lifting the lock must open it — whatever the gate
  // remembered (it saw "off" and used to restore "off": the speaker then talked to nobody for his whole turn).
  if (muted && !state.forceMuted) lockOwed = state.micNeedsTap || (micIntent && !state.micEnabled);
  patch({ forceMuted: muted, forceMuteReason: muted ? (reason ?? null) : null, ...(muted ? noTapState : {}) });
  // `resumeMic: false`: the lock is lifted but the mic stays as the player left it (off) — the Azazel game restores what he had.
  const resume = shouldResumeMic({ resumeMic: opts.resumeMic, lockHadNeedTap: lockOwed && micIntent, dead: state.dead });
  if (!muted) lockOwed = false;
  if (meshOn()) {
    if (muted) { await mSetMic(false).catch(() => {}); patch({ micEnabled: false }); }
    else if (!state.dead && resume) {
      try {
        prepareCapture();
        const on = await mSetMic(true);
        if (state.forceMuted) { await mSetMic(false).catch(() => {}); return; }   // locked again while it was opening
        if (on !== micLive) { setCaptureLive(on); micLive = on; }
        patch({ micEnabled: on, ...noTapState, error: null });
        if (on) micIntent = true;
      } catch {
        // No gesture (an iPhone: this unlock came from the server, not a finger): the speaker is TOLD — a big pulsing button — and the next tap
        // anywhere opens it (onTap). It used to arm a one-shot tap handler that a tap during the lock used up, and nothing showed.
        patch({ ...needsTapState('turn') });
      }
    }
    return;
  }
  if (!room) return;
  if (muted) {
    try { await room.localParticipant.setMicrophoneEnabled(false); } catch { /* already off */ }
    patch({ micEnabled: false });
  } else if (!state.dead && resume) {
    // Turn comes around → go live automatically (matches the game's design).
    try {
      prepareCapture();
      await room.localParticipant.setMicrophoneEnabled(true);
      patch({ micEnabled: true, error: null });
    } catch {
      // No gesture available (iOS) — retry on the next tap instead of erroring.
      patch({ micEnabled: false });
      if (room) armLiveKitMicGestureRetry(room);
    }
  }
}


// ── The speaker's voice line (Bunker's one-person turns; see lib/bnkTurnVoice.ts) ──────────────────────────

export type PrepareResult = 'ready' | 'needs_tap' | 'failed' | 'skip';
let preparing: Promise<PrepareResult> | null = null;
/**
 * Make this phone's voice line ready to be HEARD: sound unlocked, a live microphone (asked again if the phone took it away while the page slept), the
 * connections really connected and bytes really leaving — and a broken line rebuilt on the spot, in the same room, without disturbing the others
 * ("force" rebuilds it whatever it looks like). `turn`: his turn is on, so the microphone is also opened when the game's lock is off.
 * 'needs_tap': the phone wants a finger (an iPhone): `micWarmTap` (before his turn) or `micNeedsTap` (his turn) shows the prompt.
 */
export function prepareToSpeak(o: { force?: boolean; turn?: boolean } = {}): Promise<PrepareResult> {
  if (preparing && !o.force) return preparing;
  const prev = preparing;
  const run: Promise<PrepareResult> = (async () => {
    if (prev) await prev.catch(() => {});
    return doPrepare(o);
  })().catch(() => 'failed' as PrepareResult).finally(() => { if (preparing === run) preparing = null; });
  preparing = run;
  return run;
}
async function doPrepare(o: { force?: boolean; turn?: boolean }): Promise<PrepareResult> {
  if (state.dead || !currentRoomId || state.status === 'disconnected') return 'skip';
  const wantOpen = () => !!o.turn && !state.forceMuted && !state.dead;
  if (meshOn()) {
    const r = cfActive() ? await cfPrepare({ force: o.force }) : await p2pPrepare({ force: o.force });
    if (r === 'needs_tap') { patch(o.turn && wantOpen() ? needsTapState('turn') : { micWarmTap: true }); return r; }
    if (r === 'failed') return r;
    patch({ micWarmTap: false });
    if (wantOpen() && !state.micEnabled && micIntent) {
      try {
        prepareCapture();
        const on = await mSetMic(true);
        if (state.forceMuted) { await mSetMic(false).catch(() => {}); return 'ready'; }
        if (on !== micLive) { setCaptureLive(on); micLive = on; }
        patch({ micEnabled: on, ...noTapState, error: null });
      } catch { patch(needsTapState('turn')); return 'needs_tap'; }
    }
    void mApplyMask(desired());   // the mask belongs to the line: put it on again after a rebuild
    return 'ready';
  }
  // LiveKit
  const r = room;
  if (!r) return 'failed';
  if (o.force || r.state !== ConnectionState.Connected) { await retryLiveKitVoice(); if (!room || room.state !== ConnectionState.Connected) return 'failed'; }
  try { await room!.startAudio(); } catch { /* needs a tap: the voice bar says so */ }
  try {
    const pub = room!.localParticipant.getTrackPublication(Track.Source.Microphone);
    const t = pub?.track?.mediaStreamTrack;
    if (t && (t.readyState === 'ended' || t.muted) && !state.forceMuted) { await room!.localParticipant.setMicrophoneEnabled(false).catch(() => {}); patch({ micEnabled: false }); }
    if (wantOpen() && (!state.micEnabled || !t || t.readyState === 'ended') && micIntent) {
      prepareCapture();
      await room!.localParticipant.setMicrophoneEnabled(true);
      patch({ micEnabled: true, error: null });
    }
  } catch { patch(wantOpen() ? needsTapState('turn') : { micWarmTap: true }); return 'needs_tap'; }
  patch({ micWarmTap: false });
  return 'ready';
}

/** The early "tap to prepare the microphone" prompt is not wanted any more (the turn came, or went). */
export function clearWarmTap(): void { if (state.micWarmTap) patch({ micWarmTap: false }); }

/** The page is back in front: unlock the sound, start what the phone paused, and look at the lines at once (not when the next timer fires). */
export function wakeVoice(): void {
  if (cfActive()) cfWake();
  else if (p2pActive()) p2pWake();
  else if (room) void room.startAudio().catch(() => {});
}

/** Packets this phone has received from `identity` so far, on whichever transport the room travels (null: nothing to measure). */
export async function speakerPackets(identity: string): Promise<number | null> {
  if (cfActive()) return cfSpeakerPackets(identity);
  if (p2pActive()) return p2pSpeakerPackets(identity);
  const r = room;
  if (!r) return null;
  let n = 0;
  const p = r.remoteParticipants.get(identity);
  if (!p) return 0;
  for (const pub of p.audioTrackPublications.values()) {
    const rx: RTCRtpReceiver | undefined = (pub.track as any)?.receiver;
    if (!rx) continue;
    try { (await rx.getStats()).forEach((x: any) => { if (x.type === 'inbound-rtp' && x.kind === 'audio') n = Math.max(n, x.packetsReceived ?? 0); }); } catch { /* gone */ }
  }
  return n;
}

export async function toggleLiveKitMic(): Promise<void> {
  await setLiveKitMic(!state.micEnabled);
}

/**
 * Enable/disable the local camera (publishes video to the room).
 *
 * `facingMode` re-acquires from the other lens, which is what a flip is: there
 * is no way to turn a published front-camera track around, so the capture is
 * replaced. Calling it while already on is how a host switches mid-broadcast.
 */
export async function setLiveKitCamera(
  enabled: boolean,
  opts?: { facingMode?: 'user' | 'environment' },
): Promise<void> {
  if (switching) await switching;   // a hand-over to phone-to-phone is running: the camera goes on after it
  let acquired: MediaStream | null = null;
  if (cfActive()) {
    if (!enabled) { localVideoStream = null; patch({ cameraOn: false, error: null, rev: ++_rev }); return; }
    // The camera travels on the phone-to-phone mesh only, and a mesh needs EVERYBODY: the server moves the whole room there and tells every phone in it
    // (voice:demote 'camera'). This phone never goes alone — that would put it in a different room from the others. The picture is taken first, inside
    // the tap (a phone may refuse the camera once the page has waited for the server).
    try { acquired = await navigator.mediaDevices.getUserMedia(CAMERA_CONSTRAINTS(opts?.facingMode)); }
    catch (e: any) { patch({ cameraOn: false, error: friendlyLiveKitError(e), rev: ++_rev }); return; }
    const rid = currentRoomId;
    const r = rid ? await requestDemote(rid, 'camera') : 'p2p';
    if (r === 'cfsfu') { acquired.getTracks().forEach(t => t.stop()); patch({ cameraOn: false, error: 'კამერა ახლა ვერ ჩაირთო — სცადე ცოტა ხანში', rev: ++_rev }); return; }
    await switchTransport('p2p', 'camera');
  }
  if (meshOn()) {
    try {
      localVideoStream = await p2pSetCamera(enabled, opts?.facingMode, acquired);
      patch({ cameraOn: enabled, error: null, rev: ++_rev });
    } catch (e: any) {
      localVideoStream = null;
      patch({ cameraOn: false, error: friendlyLiveKitError(e), rev: ++_rev });
    }
    return;
  }
  if (!room) return;
  try {
    await room.localParticipant.setCameraEnabled(
      enabled,
      opts?.facingMode ? { facingMode: opts.facingMode } : undefined,
    );
  } catch (e: any) {
    patch({ error: friendlyLiveKitError(e), rev: ++_rev });
    return;
  }
  if (enabled) {
    // Capture the published track for the local self-view. Try the direct
    // publication first, then scan all video publications (API/timing safety);
    // the LocalTrackPublished handler in wireRoom covers any remaining gap.
    const lp: any = room.localParticipant;
    const pub = lp.getTrackPublication?.(Track.Source.Camera) ?? lp.getTrack?.(Track.Source.Camera);
    let track: MediaStreamTrack | undefined = pub?.videoTrack?.mediaStreamTrack ?? pub?.track?.mediaStreamTrack;
    if (!track && lp.videoTrackPublications) {
      for (const p of lp.videoTrackPublications.values()) {
        if (p?.source === Track.Source.Camera && p?.track?.mediaStreamTrack) { track = p.track.mediaStreamTrack; break; }
      }
    }
    if (track) localVideoStream = new MediaStream([track]);
  } else {
    localVideoStream = null;
  }
  patch({ cameraOn: enabled, error: null, rev: ++_rev });
}

/**
 * Ask each publisher for the simulcast layer their tile actually needs.
 *
 * WHY THIS IS CALLED AT ALL
 * ─────────────────────────
 * Adaptive stream would normally do this, sizing each subscription from the
 * `<video>` element the track was attached to. This app never attaches — it
 * hands React a `MediaStream` built from `track.mediaStreamTrack` — so nothing
 * tells LiveKit how big anything is drawn, and a subscriber falls back to the
 * publisher's top layer. Eleven of those at a twelve-seat table is roughly
 * eighteen megabits and ten megapixels a frame, to fill tiles 89 points wide.
 *
 * So the caller, which is the only code that knows the tile size, says what it
 * needs. See videoQuality.ts for the mapping.
 *
 * Already-correct subscriptions are skipped: `setVideoQuality` is a signalling
 * round trip, and this is called from a layout effect that runs whenever the
 * table reflows.
 */
export function setLiveKitVideoQuality(want: Map<string, 'low' | 'medium' | 'high'>): void {
  const r = room;
  if (!r) return;
  const level = { low: VideoQuality.LOW, medium: VideoQuality.MEDIUM, high: VideoQuality.HIGH };
  r.remoteParticipants.forEach((p: RemoteParticipant) => {
    const q = want.get(p.identity);
    if (!q) return;
    const key = `${p.identity}:${q}`;
    if (lastQuality.get(p.identity) === key) return;
    const pub: any = (p as any).getTrackPublication?.(Track.Source.Camera)
      ?? (p as any).getTrack?.(Track.Source.Camera);
    if (!pub?.setVideoQuality) return;
    try {
      pub.setVideoQuality(level[q]);
      lastQuality.set(p.identity, key);
    } catch { /* a publication can go away mid-flight; the next reflow retries */ }
  });
}

export async function toggleLiveKitCamera(): Promise<void> {
  await setLiveKitCamera(!state.cameraOn);
}

/**
 * Mark the local player dead → force-mute and lock the mic (can still hear).
 * Pass false to revert (e.g. revive / next game).
 */
export async function setLiveKitDead(dead: boolean): Promise<void> {
  patch({ dead, ...(dead ? noTapState : {}) });
  if (dead && meshOn()) { await mSetMic(false).catch(() => {}); patch({ micEnabled: false }); return; }
  if (dead && room) {
    await room.localParticipant.setMicrophoneEnabled(false);
    patch({ micEnabled: false });
  }
}

/**
 * Leave the current room and clean up all remote audio elements.
 *
 * `switching` is set by a join moving to another room (the mafia's night
 * room and back): the background service and the audio session stay as they
 * are, because the app may be behind other apps at that moment and Android
 * would not let the service start again.
 */
export async function leaveLiveKitVoice(opts: { switching?: boolean } = {}): Promise<void> {
  intentGen++;   // a new intent: a join or a transport hand-over that was started before it gives up
  await teardown(opts);
}

/** The leave itself, without a new intent (a transport hand-over tears down and joins again under the intent it started with). */
async function teardown(opts: { switching?: boolean } = {}): Promise<void> {
  if (micLive) { setCaptureLive(false); micLive = false; }
  joinSeq++; // cancel any in-flight join
  currentRoomId = null;
  const r = room;
  room = null;
  // (also a line that is not "active" but still holds the microphone: after a redirect the phone-to-phone line keeps it for the next one)
  if (p2pActive() || p2pHasMic()) await p2pLeave().catch(() => {});
  if (cfActive() || cfHasMic()) await cfLeave().catch(() => {});
  clearMedia();
  // The processor belonged to a track that is about to go away; forget it so
  // the next join attaches a fresh one instead of retuning a dead graph.
  resetVoiceMask();
  if (remoteMasks.size) { remoteMasks.clear(); }
  if (r) { try { await r.disconnect(); } catch { /* ignore */ } }
  // Out of voice altogether: give the other apps their audio back and let
  // Android drop the background service.
  if (!opts.switching) {
    setNativeVoiceActive(false);   // ends the voice audio session first, so prepareAmbient may apply
    prepareAmbient();
  }
  patch({ ...INITIAL });
}

/** For a look from the browser's console (and the tests): what the voice layer believes, and the controls the E2E needs. */
(globalThis as any).__voiceGlue = () => ({
  state: { ...state }, room: currentRoomId, known: roomKnown, cachedMode: _mode, micIntent, lockOwed, switching: !!switching, intent: intentGen, socket: { connected: socket.connected, id: socket.id ?? null },
  onCf: cfActive(), onP2p: p2pActive(),
  /** the game's mute lock, as a server event would apply it */
  forceMute: (m: boolean, reason = 'test') => setLiveKitForceMuted(m, reason),
  /** the mic button, and the mafia game's camera button */
  setMic: (on: boolean) => setLiveKitMic(on),
  camera: (on: boolean) => setLiveKitCamera(on),
  /** join / leave any voice room by name (an open room: no game decides who may speak), as a game screen would */
  join: (identity: string, roomId: string, opts?: JoinVoiceOpts) => joinLiveKitVoice(identity, roomId, opts),
  leave: () => leaveLiveKitVoice(),
});
