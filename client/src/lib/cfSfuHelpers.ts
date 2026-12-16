/** Pure helpers for services/cfSfuVoice.ts (Cloudflare Realtime SFU voice), kept apart so they can be tested. */

export interface CfPub { identity: string; sessionId: string; trackName: string; sid?: string }
export const trackKey = (sessionId: string, trackName: string): string => `${sessionId}/${trackName}`;

/** What is published but not yet pulled (and not mine): the next batch for `cf:pull`. */
export function planPulls(published: Iterable<CfPub>, pulled: ReadonlySet<string>, myIdentity: string, mySessionId?: string): Array<{ sessionId: string; trackName: string }> {
  const out: Array<{ sessionId: string; trackName: string }> = [];
  const seen = new Set<string>();
  for (const p of published) {
    const k = trackKey(p.sessionId, p.trackName);
    if (p.identity === myIdentity || p.sessionId === mySessionId || pulled.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push({ sessionId: p.sessionId, trackName: p.trackName });
  }
  return out;
}

/**
 * Opus for speech: mono, in-band error correction and a bitrate cap (no DTX: a muted phone keeps sending tiny silence packets, so the receiver can tell a live track from a dead one), written into the
 * `a=fmtp` line of every opus payload type. Anything it does not recognise is returned unchanged.
 */
export function tuneOpusSdp(sdp: string, kbps = 32): string {
  const pts = [...sdp.matchAll(/^a=rtpmap:(\d+) opus\/48000(?:\/2)?\s*$/gim)].map(m => m[1]!);
  if (!pts.length) return sdp;
  const want: Record<string, string> = { stereo: '0', 'sprop-stereo': '0', useinbandfec: '1', maxaveragebitrate: String(Math.round(kbps * 1000)) };
  let out = sdp;
  for (const pt of pts) {
    const re = new RegExp(`^(a=fmtp:${pt} )(.*)$`, 'im');
    const m = re.exec(out);
    if (m) {
      const params = new Map(m[2]!.split(';').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('='); return (i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]) as [string, string]; }));
      for (const [k, v] of Object.entries(want)) params.set(k, v);
      out = out.replace(re, `$1${[...params].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';')}`);
    } else {
      out = out.replace(new RegExp(`^(a=rtpmap:${pt} opus/48000(?:/2)?)(\\r?\\n)`, 'im'), `$1$2a=fmtp:${pt} ${Object.entries(want).map(([k, v]) => `${k}=${v}`).join(';')}$2`);
    }
  }
  return out;
}

/** Who is talking, from RTP audio levels (0…1): those above the threshold, loudest first, at most `max`. */
export function speakingFromLevels(levels: Array<{ identity: string; level: number }>, threshold = 0.02, max = 6): Set<string> {
  return new Set(levels.filter(l => l.level > threshold).sort((a, b) => b.level - a.level).slice(0, max).map(l => l.identity));
}

// ── self-healing: pure decisions, so they can be tested without a phone or Cloudflare ──

export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_CAP_MS = 15_000;
/** Max failed rejoin attempts in a row before the phone gives the SFU up and carries on p2p. */
export const MAX_RECOVERY_ATTEMPTS = 6;
/** Packets must keep increasing: no increase for this long while the line is up = the track is stalled. */
export const STALL_MS = 5000;
/** A pulled track that never delivered a packet is given this long. */
export const FIRST_PACKET_MS = 6000;
/** `disconnected` may heal by itself (a lift, a brief dip): only after this long is it treated as dead. */
export const DISCONNECT_GRACE_MS = 4000;

/** 1, 2, 4, 8 s, then 15 s; each with ±20% jitter so a room of phones does not come back in the same instant. `rand` is 0…1. */
export function backoffMs(attempt: number, rand: () => number = Math.random): number {
  const a = Math.max(0, Math.floor(attempt));
  const base = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.min(a, 10));
  return Math.min(BACKOFF_CAP_MS, Math.round(base * (0.8 + 0.4 * rand())));
}

/** What to do after `failures` failed rejoins in a row: the first try is at once (delayMs 0: the caller adds its own short pause), then 1, 2, 4, 8, 15 s, then the SFU is given up. */
export function recoveryPlan(failures: number, max = MAX_RECOVERY_ATTEMPTS, rand: () => number = Math.random): { action: 'retry'; delayMs: number } | { action: 'fallback' } {
  return failures >= max ? { action: 'fallback' } : { action: 'retry', delayMs: failures <= 0 ? 0 : backoffMs(failures - 1, rand) };
}

/** The first rejoin comes soon (the cause is usually already over); a socket that just came back waits a moment for the app to sign in, with jitter. */
export function firstRecoveryDelayMs(reason: string, rand: () => number = Math.random): number {
  return reason === 'socket' ? Math.round(400 + 1200 * rand()) : reason === 'rebuild' || reason === 'mic' ? Math.round(200 * rand()) : Math.round(100 + 400 * rand());
}

/** Kinds only, for `voice:report` (`cf-reconnect-<reason>`): letters, digits and dashes, short. */
export const reasonKind = (why: string): string => String(why ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 12) || 'unknown';

export interface RxSample { n: number; since: number }
/**
 * One reading of a received track's packet counter. `since` is when the counter last grew (or when watching began).
 * Stalled = no growth for STALL_MS after the first packet, or FIRST_PACKET_MS if nothing has ever arrived.
 */
export function stallStep(prev: RxSample | undefined, n: number, now: number, stallMs = STALL_MS, firstMs = FIRST_PACKET_MS): { next: RxSample; stalled: boolean; flowing: boolean } {
  const base: RxSample = prev ?? { n: 0, since: now };
  if (n > base.n) return { next: { n, since: now }, stalled: false, flowing: true };
  const next = { n: Math.max(n, base.n), since: base.since };
  return { next, stalled: now - base.since >= (next.n > 0 ? stallMs : firstMs), flowing: next.n > 0 };
}

/** A 1 s timer that ran much later than that: the page was frozen (locked phone, background tab). Judge nothing from the gap. */
export const timersFrozen = (lastTick: number, now: number, tickMs = 1000, factor = 3): boolean => lastTick > 0 && now - lastTick > tickMs * factor;

/** What a PeerConnection's state means: fine, wait (a `disconnected` still inside its grace), or rebuild it. `since` is when `disconnected` began. */
export function pcVerdict(state: string | undefined, since: number | null, now: number, graceMs = DISCONNECT_GRACE_MS): { verdict: 'ok' | 'wait' | 'recover'; since: number | null } {
  if (state === 'failed' || state === 'closed') return { verdict: 'recover', since };
  if (state === 'disconnected') {
    const s = since ?? now;
    return { verdict: now - s >= graceMs ? 'recover' : 'wait', since: s };
  }
  return { verdict: 'ok', since: null };
}

/** For a pull that stays silent: first pull the track again, then rebuild the whole pull connection, and only then rejoin the room. */
export function pullEscalation(repulls: number, resets: number, maxRepulls = 3, maxResets = 2): 'repull' | 'reset' | 'rejoin' {
  if (repulls < maxRepulls) return 'repull';
  return resets < maxResets ? 'reset' : 'rejoin';
}

/** What the voice bar shows: ok (green), reconnecting (amber), p2p (blue: the SFU was given up), failed (red + retry). */
export type VoiceLink = 'ok' | 'reconnecting' | 'p2p' | 'failed';
export type LinkEvent = 'joined' | 'trouble' | 'recovered' | 'fallback' | 'failed' | 'retry';
export function linkNext(cur: VoiceLink, ev: LinkEvent): VoiceLink {
  switch (ev) {
    case 'joined': return 'ok';
    case 'trouble': return cur === 'ok' ? 'reconnecting' : cur;      // already p2p / failed / reconnecting: no change
    case 'recovered': return cur === 'reconnecting' ? 'ok' : cur;
    case 'fallback': return 'p2p';
    case 'failed': return 'failed';
    case 'retry': return 'reconnecting';
  }
}

// ── a room's transport is the SERVER's word (server/src/voiceRoomMode.ts): what the self-healing does about it ──

/** The push connection must be `connected` this long after its answer was applied; not by then = this phone cannot reach the SFU (a UDP-blocked network): it is a failure, not "connecting" for ever. */
export const PUSH_CONNECT_MS = 12_000;

/**
 * Like recoveryPlan, but a phone that only LISTENS (a spectator, a dead player) never gives the SFU up: on its own it must not go phone-to-phone —
 * it would be alone there, in a different room from everybody — so it keeps trying, 15 s apart at most. The room may be moved meanwhile (voice:mode).
 */
export function recoveryPlanFor(failures: number, publisher: boolean, rand: () => number = Math.random): { action: 'retry'; delayMs: number } | { action: 'fallback' } {
  return recoveryPlan(failures, publisher ? MAX_RECOVERY_ATTEMPTS : Number.POSITIVE_INFINITY, rand);
}

/** A random 0…800 ms before a phone rejoins after its connection to the server came back: after a restart every phone does it at once. */
export const rejoinJitterMs = (rand: () => number = Math.random): number => Math.round(800 * rand());

/** Reasons to rebuild that say nothing about the SFU (the phone's own network, microphone or sleep): never reported as trouble, never counted as a failed recovery. */
export const isBenignRecover = (why: string): boolean => ['socket', 'mic', 'wake', 'wakepush', 'wakepull'].includes(why);

/**
 * A recovery that was followed by less than 20 s of everything healthy did NOT work; the next one counts as a failed attempt (so a line that "joins" but
 * never carries sound ends in the p2p fallback instead of an endless rejoin every few seconds).
 */
export const countsAsFailedRecovery = (previousStillUnstable: boolean, why: string): boolean => previousStillUnstable && !isBenignRecover(why);

export interface TroubleNote { kind: string; at: number }
/**
 * May this report go to the server now? One per kind per 5 s, at most 8 a minute. When it may, it is added to `history` (which is pruned).
 * The server counts reports per room (see voiceRoomMode.ts), so the phone must not shout.
 */
export function troubleGate(history: TroubleNote[], kind: string, now: number, perKindGapMs = 5000, perMinute = 8): boolean {
  while (history.length && now - history[0]!.at >= 60_000) history.shift();
  if (history.some(h => h.kind === kind && now - h.at < perKindGapMs)) return false;
  if (history.length >= perMinute) return false;
  history.push({ kind, at: now });
  return true;
}

/** Should a pulled track be judged stalled at all? Not while its publisher says the microphone is OFF (a muted track may send nothing): that is the game's lock, not a broken line. */
export const judgeable = (publisherMic: boolean | undefined): boolean => publisherMic !== false;

/**
 * Enough ICE candidates to send the offer (the HTTP API cannot trickle): as soon as a server-reflexive or relay candidate is there and nothing new came for
 * `quietMs` — instead of waiting for every STUN/TURN server, one of which may never answer. Host candidates alone are not enough (they are no use behind a NAT).
 */
export function iceGatherDone(types: readonly string[], sinceLastMs: number, quietMs = 500, wantRelay = false): boolean {
  if (!types.some(t => t === 'srflx' || t === 'relay')) return false;
  // with TURN in the list the relay candidate is what a network that blocks direct UDP needs: when none has come yet, give it three times as long
  const need = wantRelay && !types.includes('relay') ? quietMs * 3 : quietMs;
  return sinceLastMs >= need;
}

/**
 * What is worth telling the server (it moves a whole ROOM to phone-to-phone when two phones report, see server/src/voiceRoomMode.ts) is trouble that the
 * smallest repair did NOT cure — a phone's network blips all the time, and one blip must not cost everybody the SFU:
 *  - stall: the first re-pull of a track is routine; a stall after a re-pull is not. All tracks stalled at once is reported only when the pull line had
 *    already been rebuilt once (`pullResets` ≥ 1) and it happened again.
 *  - a pull-line rebuild is reported from the second one on (an expired session never);
 *  - a rejoin is reported when the previous one did not stick (or the stall escalation ran out of smaller steps); the phone's own network, microphone and sleep never.
 */
export function stallReport(repulls: number, stalled: number, tracks: number, pullResets = 0): 'stallall' | 'stall' | null {
  if (stalled >= 2 && stalled >= tracks) return pullResets >= 1 ? 'stallall' : null;
  return repulls >= 1 ? 'stall' : null;
}
export function pullTroubleKind(why: string, resetsSoFar: number): string | null {
  if (isBenignRecover(why) || why === 'session') return null;
  return resetsSoFar >= 2 ? 'pull-' + reasonKind(why) : null;
}
export function recoverTroubleKind(why: string, previousStillUnstable: boolean): string | null {
  if (isBenignRecover(why)) return null;
  return previousStillUnstable || why === 'stall' ? 'rec-' + reasonKind(why) : null;
}
