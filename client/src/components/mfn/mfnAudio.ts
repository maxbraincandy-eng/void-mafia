import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';

/**
 * მაფიის ღამე — a few short cues from the app's own sound set (each ends by itself in under a second): the night falls, the day breaks, the vote opens,
 * a death, a card turned, the end, and the turn that is yours. NO ambient drone or hum anywhere. The game's 🔊 switch silences them all.
 */
let on = true;
const play = (f: () => void) => { if (!on) return; try { f(); } catch { /* sound is a courtesy */ } };
export const mfnAudio = {
  setOn(v: boolean): void { on = v; },
  night(): void { play(() => SFX.nightStart()); },
  day(): void { play(() => SFX.dayStart()); },
  vote(): void { play(() => SFX.voteStart()); },
  death(): void { play(() => SFX.eliminate()); },
  flip(): void { play(() => SFX.cardFlip()); },
  nominate(): void { play(() => SFX.nomination()); },
  myTurn(): void { play(() => SFX.speechNext()); haptic('heavy'); },
  tick(): void { play(() => SFX.tick(true)); },
  end(): void { play(() => SFX.gameOver()); },
  tap(): void { play(() => SFX.click()); },
};
