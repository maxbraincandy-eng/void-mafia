import { useRef, useEffect, useState, useCallback, type CSSProperties, type ReactNode } from 'react';
import { DoorButton } from '@/components/ui/RoomDoor';
import { Icon } from '@/components/ui/kit';
import { DerbyAudio } from './derbyAudio';
import { useSettingsStore } from '@/store/settingsStore';

/** Colours and sizes shared by every screen of the game: a bright summer pond (not Yavela's night). Sizes are pixels. */
export const C = {
  bg: '#072a57', deep: '#04183a', panel: 'rgba(255,255,255,0.10)', panel2: 'rgba(255,255,255,0.16)', line: 'rgba(255,255,255,0.24)',
  ink: '#ffffff', mute: '#b4dcf8', aqua: '#34e0cf', gold: '#ffd24a', sun: '#ff9f1c', red: '#ff5d6c', green: '#3ddc84', navy: '#0a3568',
};
/** The game's own colour, for the door, the strip, the eye and the menus. */
export const ACCENT = '#2ea8d8';

export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The frame every screen sits in: a close (or back) button, a title, and the rest of the height. `back="door"` asks where you are going (see RoomDoor). */
export function Shell({ title, sub, onClose, back, right, children, footer }: {
  title: string; sub?: string; onClose: () => void; back?: boolean | 'door'; right?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-1.5 min-[360px]:gap-2.5 px-2.5 min-[360px]:px-3 flex-shrink-0 flex-wrap" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)', paddingBottom: 6 }}>
        {back === 'door'
          ? <DoorButton onClick={onClose} style={{ flexShrink: 0 }} />
          : (
            <button onClick={onClose} aria-label={back ? 'უკან' : 'დახურვა'} className="flex items-center justify-center flex-shrink-0 rounded-full active:scale-95 transition-transform"
              style={{ width: 44, height: 44, color: 'rgba(255,255,255,0.92)', background: 'rgba(255,255,255,0.12)', border: `1px solid ${C.line}` }}>
              <Icon name={back ? 'back' : 'close'} size={20} />
            </button>
          )}
        <div className="flex-1 min-w-[4.5rem] min-[360px]:min-w-[7.5rem]">
          <p className="font-display font-bold truncate" style={{ fontSize: 17, lineHeight: 1.2, color: C.ink }}>{title}</p>
          {sub && <p className="font-mono truncate" style={{ fontSize: 12, color: C.mute }}>{sub}</p>}
        </div>
        {right}
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      {footer}
    </div>
  );
}

export function BigButton({ children, onClick, tone = 'sun', disabled = false, sub, small = false }: {
  children: ReactNode; onClick: () => void; tone?: 'sun' | 'aqua' | 'ghost' | 'green' | 'red'; disabled?: boolean; sub?: string; small?: boolean;
}) {
  const look = {
    sun: { bg: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', ink: '#3a2000', border: 'rgba(255,255,255,0.4)' },
    aqua: { bg: 'linear-gradient(135deg,#34e0cf,#2ea8d8)', ink: '#022a35', border: 'rgba(255,255,255,0.35)' },
    green: { bg: 'linear-gradient(135deg,#3ddc84,#1fae8a)', ink: '#04210f', border: 'rgba(255,255,255,0.35)' },
    red: { bg: 'linear-gradient(135deg,#ff7a8a,#ff3d5e)', ink: '#fff', border: 'rgba(255,255,255,0.35)' },
    ghost: { bg: 'rgba(255,255,255,0.10)', ink: C.ink, border: C.line },
  }[tone];
  return (
    <button onClick={onClick} disabled={disabled} className="w-full font-display font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
      style={{ minHeight: small ? 46 : 54, borderRadius: 18, fontSize: small ? 14.5 : 17, whiteSpace: small ? 'normal' : 'nowrap', lineHeight: 1.25, background: look.bg, color: look.ink, border: `1px solid ${look.border}`, padding: sub ? '8px 16px' : '0 16px', boxShadow: tone === 'ghost' ? 'none' : '0 6px 18px rgba(0,0,0,0.25)' }}>
      {children}
      {sub && <span className="font-mono block" style={{ fontSize: 12, fontWeight: 500, marginTop: 1, opacity: 0.78, whiteSpace: 'normal', lineHeight: 1.3 }}>{sub}</span>}
    </button>
  );
}

export function Card({ children, style, tone }: { children: ReactNode; style?: CSSProperties; tone?: 'me' | 'gold' }) {
  return (
    <div style={{
      borderRadius: 16, padding: '10px 12px', background: tone === 'me' ? 'rgba(52,224,207,0.16)' : C.panel,
      border: `1px solid ${tone === 'me' ? 'rgba(52,224,207,0.6)' : tone === 'gold' ? 'rgba(255,210,74,0.75)' : C.line}`, ...style,
    }}>
      {children}
    </div>
  );
}

/** A small label above a block, the way the app writes them. */
export function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: 1.5, color: C.mute, margin: '4px 0 8px' }}>{children}</p>;
}

// ── Sound ───────────────────────────────────────────────────────────────────────

const LS_SOUND = 'vm_toko_sound', LS_MUSIC = 'vm_toko_music';
function readFlag(key: string, fallback: boolean): boolean { try { const v = localStorage.getItem(key); return v === null ? fallback : v === '1'; } catch { return fallback; } }
function writeFlag(key: string, on: boolean): void { try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private window */ } }

/**
 * The game's noises, one set for its whole stay: the app's own sound setting turns them off, and so does a switch in the
 * game (remembered on this phone). The tune is on unless it is switched off here.
 */
export interface DerbySound { audio: DerbyAudio; sound: boolean; music: boolean; setSound: (on: boolean) => void; setMusic: (on: boolean) => void; unlock: () => void }

export function useDerbySound(): DerbySound {
  const sfxApp = useSettingsStore(s => s.sfxEnabled);
  const volume = useSettingsStore(s => s.sfxVolume);
  const ref = useRef<DerbyAudio | null>(null);
  if (!ref.current) ref.current = new DerbyAudio();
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
export function SoundSwitches({ s }: { s: DerbySound }) {
  const btn = (on: boolean): CSSProperties => ({ width: 44, height: 44, borderRadius: 22, fontSize: 18, lineHeight: 1, background: on ? 'rgba(52,224,207,0.22)' : 'rgba(255,255,255,0.1)', border: `1px solid ${on ? 'rgba(52,224,207,0.7)' : C.line}`, opacity: on ? 1 : 0.7 });
  return (
    <div className="flex items-center flex-shrink-0" style={{ gap: 4 }}>
      <button aria-label={s.sound ? 'ხმის გამორთვა' : 'ხმის ჩართვა'} aria-pressed={s.sound} onClick={() => { s.unlock(); s.setSound(!s.sound); }} style={btn(s.sound)}>{s.sound ? '🔊' : '🔇'}</button>
      <button aria-label={s.music ? 'მუსიკის გამორთვა' : 'მუსიკის ჩართვა'} aria-pressed={s.music} onClick={() => { s.unlock(); s.setMusic(!s.music); }} style={btn(s.music)}>🎵</button>
    </div>
  );
}
