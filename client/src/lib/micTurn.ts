/**
 * The microphone at a speaker's TURN — the pure rules (services/livekitVoice.ts and the three turn/day gates use them; tests: micTurn.test.ts).
 *
 * THE PROBLEM: iPhones refuse getUserMedia outside a user gesture (after a reload, after the phone slept, or when the game had the line
 * force-muted at the moment of joining). The Bunker/Azazel/Gossip gates open the speaker's microphone when HIS turn starts — by a server event,
 * not a tap — so it could fail, and the gate had also remembered "my mic was off" (it had not opened), so it never tried again: the speaker
 * talked to nobody for his whole turn and saw nothing wrong.
 *
 * THE RULES:
 *  - a microphone that SHOULD be on but could not be opened is "waiting for a tap" (`micNeedsTap`), and counts as ON for whoever restores it;
 *  - the first tap anywhere gets the microphone: opened when it should be on, or just taken and kept closed when the game has the line locked
 *    (so the unlock at the turn needs no gesture any more);
 *  - a tap that was a real gesture and still failed means the permission is refused: stop asking (no endless pulsing button).
 */
export interface MicView { micEnabled: boolean; micNeedsTap?: boolean }

/** What a gate remembers when it locks the line: the mic was on, or was meant to be on and waiting for a tap. */
export const micWasOn = (v: MicView): boolean => v.micEnabled || v.micNeedsTap === true;

export type TapAction = 'open' | 'warm' | 'none';
export interface TapCtx {
  /** I can speak in this room (not a listener-only line). */
  publishing: boolean;
  dead: boolean;
  /** The game locked my microphone (not my turn / not the day). */
  forceMuted: boolean;
  micEnabled: boolean;
  micNeedsTap: boolean;
  /** The phone has already given the page a microphone stream (open or muted). */
  hasStream: boolean;
  /** The player wants the microphone on whenever he is allowed to (false once he switched it off himself). */
  intent: boolean;
}
/**
 * What to do on a tap (a tap is the one moment the phone lets the page take the microphone):
 *  - 'open': switch the microphone on (it should be on and is not);
 *  - 'warm': take the microphone and keep it closed (locked by the game, or switched off by the player) so that nothing later needs a tap;
 *  - 'none'.
 */
export function tapAction(c: TapCtx): TapAction {
  if (!c.publishing || c.dead) return 'none';
  if (c.forceMuted) return c.hasStream ? 'none' : 'warm';
  if (c.micEnabled) return 'none';
  if (c.micNeedsTap || c.intent) return 'open';
  return c.hasStream ? 'none' : 'warm';
}

/**
 * Should lifting a lock (force-unmute) open the microphone? The gate says so with `resumeMic` (it restores what the player had), and a
 * microphone that was waiting for a tap when the lock came counts as "had" — whatever the gate remembered.
 */
export function shouldResumeMic(o: { resumeMic?: boolean; lockHadNeedTap: boolean; dead: boolean }): boolean {
  if (o.dead) return false;
  return o.resumeMic !== false || o.lockHadNeedTap;
}

/** The state to show after an automatic attempt to open the microphone failed: a visible, pulsing "tap" (turn: it is his turn now; join: just joined). */
export const needsTapState = (why: 'join' | 'turn'): { micEnabled: false; micNeedsTap: true; micTapWhy: 'join' | 'turn' } => ({ micEnabled: false, micNeedsTap: true, micTapWhy: why });
export const noTapState = { micNeedsTap: false as const, micTapWhy: null };

/** A line joined listen-only (`joinedPublish` false: a spectator's, a dead player's) must be joined again when he may speak; a line that had publish rights keeps them. */
export const needsPublishUpgrade = (joinedPublish: boolean | null, wantPublish: boolean): boolean => joinedPublish === false && wantPublish;
