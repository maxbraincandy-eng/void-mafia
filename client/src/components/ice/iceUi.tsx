import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useSettingsStore } from '@/store/settingsStore';
import { IceAudio } from './iceAudio';
import { riderSprite, drawCrate } from './iceArt';
import { CHAR_NAMES, type CharId, type CrateKind } from './iceCore';
export { IceIcon } from './IceIcon';

/** The game's colours: a cold, bright night. Sizes are pixels. */
export const C = {
  bg: '#07224d', deep: '#04142f', panel: 'rgba(255,255,255,0.10)', panel2: 'rgba(255,255,255,0.16)', line: 'rgba(255,255,255,0.24)',
  ink: '#ffffff', mute: '#b4dcf8', aqua: '#34e0cf', gold: '#ffd24a', sun: '#ff9f1c', red: '#ff5d6c', green: '#3ddc84', ice: '#9fe4ff',
};
/** The game's own colour, for the door, the strip, the eye and the menus. */
export const ACCENT = '#4cc4ff';

/** The colour each rider is known by: its name's, in a list. */
export const CHAR_COLOR: Record<CharId, string> = { sensei: '#7fc4ff', yavela: '#ffd24a', mazana: '#ff8a7a', toko: '#6fe3c7' };
/** What each is sitting on, for the picker. */
export const CHAR_MOUNT: Record<CharId, string> = { sensei: 'მერსედესზე · Se-001-ns', yavela: 'ლურჯ ვარსკვლავზე', mazana: 'ტაფაზე', toko: 'ქაშაყზე' };
export const TEAM_COLOR = ['#4aa3ff', '#ff6a5a', '#ffd24a', '#5fd16b'];
export const TEAM_NAME = ['ლურჯი გუნდი', 'წითელი გუნდი'];

/** A rider's picture as a data URL (the sprite, cropped to what is in it), made once. */
const urls = new Map<CharId, string>();
export function riderUrl(char: CharId): string {
  const cached = urls.get(char);
  if (cached) return cached;
  const s = riderSprite(char, 1.5);
  const k = 1.5;
  const crop = document.createElement('canvas');
  const x = 6, y = 14, w = 208, h = 182;
  crop.width = Math.round(w * k); crop.height = Math.round(h * k);
  crop.getContext('2d')!.drawImage(s.canvas, x * k, y * k, w * k, h * k, 0, 0, crop.width, crop.height);
  const url = crop.toDataURL('image/png');
  urls.set(char, url);
  return url;
}

/** A rider, as a small picture (the same one the game draws). */
export function Rider({ char, size = 56, dim = false, flip = false, style }: { char: CharId; size?: number; dim?: boolean; flip?: boolean; style?: CSSProperties }) {
  const url = useMemo(() => riderUrl(char), [char]);
  return <img src={url} alt={CHAR_NAMES[char]} draggable={false} width={size} height={Math.round(size * 182 / 208)}
    style={{ display: 'block', objectFit: 'contain', opacity: dim ? 0.38 : 1, filter: dim ? 'grayscale(0.7)' : undefined, transform: flip ? 'scaleX(-1)' : undefined, pointerEvents: 'none', ...style }} />;
}

// ── Sound ───────────────────────────────────────────────────────────────────────

const LS_SOUND = 'vm_ice_sound', LS_MUSIC = 'vm_ice_music';
function readFlag(key: string, fallback: boolean): boolean { try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; } catch { return fallback; } }
function writeFlag(key: string, on: boolean): void { try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private window */ } }

/**
 * The game's noises, one set for its whole stay: the app's own sound setting turns them off, and so does a switch in the
 * game (remembered on this phone). The tune is on unless it is switched off here.
 */
export interface IceSound { audio: IceAudio; sound: boolean; music: boolean; setSound: (on: boolean) => void; setMusic: (on: boolean) => void; unlock: () => void }

export function useIceSound(): IceSound {
  const sfxApp = useSettingsStore(s => s.sfxEnabled);
  const volume = useSettingsStore(s => s.sfxVolume);
  const ref = useRef<IceAudio | null>(null);
  if (!ref.current) ref.current = new IceAudio();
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
export function SoundSwitches({ s }: { s: IceSound }) {
  const btn = (on: boolean): CSSProperties => ({ width: 32, height: 32, borderRadius: 16, fontSize: 14, lineHeight: 1, background: on ? 'rgba(52,224,207,0.22)' : 'rgba(255,255,255,0.1)', border: `1px solid ${on ? 'rgba(52,224,207,0.7)' : C.line}`, opacity: on ? 1 : 0.7 });
  return (
    <div className="flex items-center flex-shrink-0" style={{ gap: 6 }}>
      <button aria-label={s.sound ? 'ხმის გამორთვა' : 'ხმის ჩართვა'} aria-pressed={s.sound} onClick={() => { s.unlock(); s.setSound(!s.sound); }} style={btn(s.sound)}>{s.sound ? '🔊' : '🔇'}</button>
      <button aria-label={s.music ? 'მუსიკის გამორთვა' : 'მუსიკის ჩართვა'} aria-pressed={s.music} onClick={() => { s.unlock(); s.setMusic(!s.music); }} style={btn(s.music)}>🎵</button>
    </div>
  );
}

/** A tiny trophy, for the places where wins are counted. */
export function Trophy({ size = 16, lit = true }: { size?: number; lit?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden style={{ display: 'block', opacity: lit ? 1 : 0.3, filter: lit ? undefined : 'grayscale(1)' }}>
      <path d="M6 3h12v5c0 3.3-2.7 6-6 6s-6-2.7-6-6V3z" fill="#ffd24a" stroke="#2a1a14" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M6 5H3c0 3 1.4 5 3.4 5.4M18 5h3c0 3-1.4 5-3.4 5.4" fill="none" stroke="#2a1a14" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10 14h4v3h-4z" fill="#e0a100" stroke="#2a1a14" strokeWidth="1.4" />
      <path d="M7.5 21h9v-2.4a1 1 0 0 0-1-1h-7a1 1 0 0 0-1 1V21z" fill="#b97a00" stroke="#2a1a14" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M8.6 4.8v3.6c0 1.2.4 2.2 1 3" fill="none" stroke="#fff6c0" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

/** A crate, as a small picture drawn by the game's own art. */
export function CrateIcon({ kind, size = 44 }: { kind: CrateKind; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const c = cv?.getContext('2d');
    if (!cv || !c) return;
    const k = 2;
    cv.width = size * k; cv.height = size * k;
    c.scale(k, k);
    drawCrate(c, kind, size / 2, size * 0.82, size * 0.78, 0);
  }, [kind, size]);
  return <canvas ref={ref} width={size * 2} height={size * 2} aria-hidden style={{ width: size, height: size, display: 'block' }} />;
}
