import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useSettingsStore } from '@/store/settingsStore';
import { BxAudio } from './bxAudio';
export { BxIcon } from './BxIcon';
// The riders are the same four, drawn the same way, as in ყინულის ბიძგი.
export { Rider, C, CHAR_COLOR, CHAR_MOUNT, TEAM_COLOR, TEAM_NAME, Trophy } from '../ice/iceUi';

/** The game's own colour, for the door, the strip, the eye and the menus. */
export const ACCENT = '#a58bff';
/** The page behind the game: a deep violet night with a neon glow. */
export const PAGE_BG = 'radial-gradient(900px 520px at 80% -10%, #4a2bb8 0, transparent 60%), radial-gradient(700px 420px at 0% 110%, #0f5db0 0, transparent 60%), #0b0626';

const LS_SOUND = 'vm_bx_sound', LS_MUSIC = 'vm_bx_music';
function readFlag(key: string, fallback: boolean): boolean { try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; } catch { return fallback; } }
function writeFlag(key: string, on: boolean): void { try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private window */ } }

/**
 * The game's noises, one set for its whole stay: the app's own sound setting turns them off, and so does a switch in the
 * game (remembered on this phone). The tune is on unless it is switched off here.
 */
export interface BxSound { audio: BxAudio; sound: boolean; music: boolean; setSound: (on: boolean) => void; setMusic: (on: boolean) => void; unlock: () => void }

export function useBxSound(): BxSound {
  const sfxApp = useSettingsStore(s => s.sfxEnabled);
  const volume = useSettingsStore(s => s.sfxVolume);
  const ref = useRef<BxAudio | null>(null);
  if (!ref.current) ref.current = new BxAudio();
  const audio = ref.current;
  const [sound, setSoundState] = useState(() => readFlag(LS_SOUND, true));
  const [music, setMusicState] = useState(() => readFlag(LS_MUSIC, true));
  useEffect(() => { audio.sfxOn = sfxApp && sound; audio.setVolume(volume / 100); }, [audio, sfxApp, sound, volume]);
  useEffect(() => { audio.setMusic(music && sfxApp && sound); }, [audio, music, sfxApp, sound]);
  useEffect(() => () => audio.dispose(), [audio]);
  const unlock = useCallback(() => { audio.unlock(); if (music && sfxApp && sound) audio.setMusic(true); }, [audio, music, sfxApp, sound]);
  return {
    audio, sound, music, unlock,
    setSound: on => { writeFlag(LS_SOUND, on); setSoundState(on); },
    setMusic: on => { writeFlag(LS_MUSIC, on); setMusicState(on); },
  };
}

/** The two switches for noise and tune: small, round, for a corner. */
export function SoundSwitches({ s }: { s: BxSound }) {
  const btn = (on: boolean): CSSProperties => ({ width: 32, height: 32, borderRadius: 16, fontSize: 14, lineHeight: 1, background: on ? 'rgba(165,139,255,0.26)' : 'rgba(255,255,255,0.1)', border: `1px solid ${on ? 'rgba(165,139,255,0.8)' : 'rgba(255,255,255,0.24)'}`, opacity: on ? 1 : 0.7 });
  return (
    <div className="flex items-center flex-shrink-0" style={{ gap: 6 }}>
      <button aria-label={s.sound ? 'ხმის გამორთვა' : 'ხმის ჩართვა'} aria-pressed={s.sound} onClick={() => { s.unlock(); s.setSound(!s.sound); }} style={btn(s.sound)}>{s.sound ? '🔊' : '🔇'}</button>
      <button aria-label={s.music ? 'მუსიკის გამორთვა' : 'მუსიკის ჩართვა'} aria-pressed={s.music} onClick={() => { s.unlock(); s.setMusic(!s.music); }} style={btn(s.music)}>🎵</button>
    </div>
  );
}

/** A little round ball for a score: lit when scored. */
export function Pip({ lit, size = 10 }: { lit: boolean; size?: number }) {
  return <span aria-hidden style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: lit ? 'radial-gradient(circle at 35% 30%, #fff, #ffd24a 60%, #e08a00)' : 'rgba(255,255,255,0.14)', border: '1px solid rgba(0,0,0,.35)', boxShadow: lit ? '0 0 6px rgba(255,210,74,.7)' : undefined }} />;
}
