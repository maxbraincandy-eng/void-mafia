import { useEffect, useState, type ReactNode } from 'react';
import { getAnyVoice, setAnyVoice, hasGeorgianVoice, narrationChosen, rememberNarrationChoice, whenVoices, onVoicesChanged } from '@/lib/oneNarrate';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { useOneStore } from '@/store/oneStore';
import type { OneState, OneSettings } from '@/types/one';
import { S, ROLE } from './oneStrings';
import { C, ACCENT, BONE, GLOW, RoleGlyph, RiteButton, Panel, fl } from './oneUi';

/** One row of choices: ≥ 40 px tall, the chosen one lit. */
const optBtn = (on: boolean, disabled: boolean) => ({ minHeight: 40, padding: '0 14px', borderRadius: 12, fontSize: 13, color: on ? '#fff3ea' : C.ink, background: on ? 'linear-gradient(135deg,#c1243a,#6e0f1d)' : 'rgba(234,223,206,0.08)', border: `1px solid ${on ? GLOW : C.line}`, opacity: disabled && !on ? 0.55 : 1 });

function Pick<V extends string | number | boolean>({ title, test, opts, cur, onPick, note, disabled }: { title: ReactNode; test: string; opts: Array<{ v: V; label: string; off?: boolean }>; cur: V; onPick: (v: V) => void; note?: string; disabled: boolean }) {
  return (
    <div>
      <p className="font-display font-bold" style={{ fontSize: 13, color: BONE, margin: '0 0 6px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(o => <button key={String(o.v)} disabled={disabled || !!o.off} aria-pressed={cur === o.v} data-testid={`one-set-${test}-${o.v}`} onClick={() => onPick(o.v)} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(cur === o.v, disabled || !!o.off)}>{o.label}</button>)}
      </div>
      {note && <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '5px 0 0', lineHeight: 1.45 }}>{note}</p>}
    </div>
  );
}

/** "ეგზორცისტი: ჩართული / გამორთული" with what it does: a setting of its own, never hidden behind a fold. */
function ExorcistRow({ room, canEdit }: { room: OneState; canEdit: boolean }) {
  const on = room.settings.exorcist;
  return (
    <div data-testid="one-exorcist-setting" data-on={on ? '1' : '0'}>
      <Pick title={fl(`${S.setExorcist}:`)} test="exorcist" disabled={!canEdit} cur={on} onPick={v => { void useOneStore.getState().setSettings({ exorcist: v }); }}
        opts={[{ v: true, label: S.setExorcistOn }, { v: false, label: S.setExorcistOff }]} />
      <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '6px 0 0', lineHeight: 1.5 }}>{on ? S.exorcistWhat : S.exorcistWhatOff}{on && room.players.length <= 4 ? ` ${S.exorcistSmall}` : ''}</p>
    </div>
  );
}

/** Which roles are in this game, as three small tokens; a tap opens their descriptions. */
function RoleTokens({ room, onRoles }: { room: OneState; onRoles: () => void }) {
  const tok = (k: 'azazel' | 'exorcist' | 'citizen', badge: string, absent?: boolean) => (
    <span key={k} className="flex flex-col items-center" data-testid={`one-lobby-role-${k}`} data-absent={absent ? '1' : '0'} style={{ flex: 1, minWidth: 0, padding: '8px 4px', borderRadius: 14, opacity: absent ? 0.55 : 1, background: absent ? 'rgba(234,223,206,.04)' : `${ROLE[k].color}14`, border: `1px ${absent ? 'dashed' : 'solid'} ${absent ? C.line : `${ROLE[k].color}66`}` }}>
      <RoleGlyph emoji={ROLE[k].emoji} size={22} />
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, color: BONE, marginTop: 3 }}>{ROLE[k].name}</span>
      <span className="font-mono" style={{ fontSize: 11.5, color: absent ? C.mute : ROLE[k].color }}>{badge}</span>
    </span>
  );
  return (
    <button onClick={onRoles} data-testid="one-lobby-roles" className="flex w-full" style={{ gap: 6 }} aria-label={S.rolesInGame}>
      {tok('azazel', S.countOf(room.roles.azazel))}
      {tok('exorcist', room.roles.exorcist > 0 ? S.rolesBadgeIn : S.rolesBadgeOut, room.roles.exorcist === 0)}
      {tok('citizen', S.countOf(room.roles.citizen))}
    </button>
  );
}

/** Per phone, not per room: when this phone has no Georgian voice it may read in any (Russian, English) voice instead — or stay silent. */
function AnyVoice() {
  const [any, setAny] = useState(getAnyVoice());
  const [geo, setGeo] = useState(hasGeorgianVoice());
  useEffect(() => { void whenVoices().then(() => setGeo(hasGeorgianVoice())); return onVoicesChanged(() => setGeo(hasGeorgianVoice())); }, []);
  return (
    <div data-testid="one-anyvoice" data-geo={geo ? '1' : '0'}>
      <p className="font-display font-bold" style={{ fontSize: 13, color: BONE, margin: '0 0 6px' }}>{S.setAnyVoice}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {[true, false].map(v => <button key={String(v)} aria-pressed={any === v} data-testid={`one-set-anyvoice-${v}`} onClick={() => { setAnyVoice(v); setAny(v); }} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(any === v, false)}>{v ? S.setNarrateOn : S.setNarrateOff}</button>)}
      </div>
      <p className="font-mono" style={{ fontSize: 11, color: geo ? C.mute : C.red, margin: '5px 0 0', lineHeight: 1.45 }}>{geo ? S.setAnyVoiceNote : `${S.noGeoVoice}. ${S.setAnyVoiceNote}`}</p>
    </div>
  );
}

/** Everything but the exorcist, folded away: a one-line summary until the host (or anybody) opens it. */
function Settings({ room, isHost }: { room: OneState; isHost: boolean }) {
  const [open, setOpen] = useState(false);
  const s = room.settings;
  const set = (patch: Partial<OneSettings>) => { void useOneStore.getState().setSettings(patch); };
  const twoOk = room.players.length >= 7;
  const extra = `${s.ai ? ' · AI' : ''}${s.narrate ? ' · 🔊' : ''}`;
  return (
    <Panel style={{ padding: 0, overflow: 'hidden' }}>
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="one-settings-toggle" className="flex items-center w-full text-left" style={{ minHeight: 52, padding: '8px 12px', gap: 10 }}>
        <span style={{ fontSize: 18 }}>⚙️</span>
        <span className="flex-1 min-w-0">
          <span className="font-display font-black block" style={{ fontSize: 14, color: BONE }}>{S.setGroup} <span className="font-mono" style={{ fontSize: 11, color: C.mute, fontWeight: 500 }}>· {isHost ? S.setGroupEdit : S.setGroupView}</span></span>
          <span className="font-mono block truncate" style={{ fontSize: 11.5, color: C.mute }} data-testid="one-settings-summary">{S.setSummary(s.azazels, s.day, s.night, extra)}</span>
        </span>
        <span aria-hidden className="font-mono" style={{ fontSize: 16, color: C.mute, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }}>▾</span>
      </button>
      {open && (
        <div data-testid="one-settings" className="flex flex-col" style={{ gap: 14, padding: '4px 12px 14px', borderTop: `1px solid ${C.line}` }}>
          <div style={{ height: 0 }} />
          <Pick title={S.setAzazels} test="azazels" disabled={!isHost} cur={s.azazels} onPick={v => set({ azazels: v })} opts={[{ v: 1 as 1 | 2, label: '1' }, { v: 2 as 1 | 2, label: '2', off: !twoOk }]} note={!twoOk || s.azazels === 2 ? S.setTwoNote : undefined} />
          {room.settingsIssue && <p className="font-mono" style={{ fontSize: 11.5, color: C.red, margin: 0 }} data-testid="one-settings-issue">{room.settingsIssue}</p>}
          <Pick title={S.setDay} test="day" disabled={!isHost} cur={s.day} onPick={v => set({ day: v })} opts={[120, 180, 300, 480].map(v => ({ v, label: S.min(v / 60) }))} />
          <Pick title={S.setNight} test="night" disabled={!isHost} cur={s.night} onPick={v => set({ night: v })} opts={[6, 8, 10].map(v => ({ v, label: S.sec(v) }))} />
          <Pick title={S.setAi} test="ai" disabled={!isHost} cur={s.ai} onPick={v => set({ ai: v })} opts={[{ v: true, label: S.setAiOn }, { v: false, label: S.setAiOff }]} note={room.aiAvailable ? undefined : S.aiMissing} />
          <Pick title={S.setNarrate} test="narrate" disabled={!isHost} cur={s.narrate} onPick={v => { rememberNarrationChoice(v); set({ narrate: v }); }} opts={[{ v: true, label: S.setNarrateOn }, { v: false, label: S.setNarrateOff }]} />
          <AnyVoice />
        </div>
      )}
    </Panel>
  );
}

/** The lobby: the code, the people, the roles of this game (and the exorcist switch), the folded settings, the start. */
export function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick, onRoles }: { room: OneState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (p: OneState['players'][number]) => void; onRoles: () => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  const canEdit = isHost && !amSpectator;
  // The spoken narration is ON by default when the host's phone has a Georgian voice — until he chooses himself (his choice is remembered on this phone).
  useEffect(() => {
    if (!canEdit || narrationChosen()) return;
    let live = true;
    void whenVoices().then(() => { if (live && hasGeorgianVoice() && !narrationChosen()) { rememberNarrationChoice(true); void useOneStore.getState().setSettings({ narrate: true }); } });
    return () => { live = false; };
  }, [canEdit]);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 16px 96px', gap: 12 }}>
      <div>
        <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
          className="font-mono font-bold mx-auto block" data-testid="one-room-code" style={{ fontSize: 32, letterSpacing: 9, color: BONE, textShadow: `0 0 18px ${GLOW}66`, minHeight: 44 }}>{room.code}</button>
        <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-2px 0 0' }}>{copied ? S.copied : S.tapCopy}</p>
      </div>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="one" code={room.code} /></div>}

      <section className="flex flex-col" style={{ gap: 6 }} aria-label={S.people}>
        <div className="flex items-center" style={{ gap: 8, minHeight: 40 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 14, margin: 0, color: BONE }} data-testid="one-players-count">{S.people} <span className="font-mono" style={{ fontSize: 11.5, color: C.mute, fontWeight: 500, whiteSpace: 'nowrap' }}>· {S.playersCount(room.players.length, room.maxPlayers)}</span></p>
          {canEdit && free > 0 && <AddBotButton onAdd={() => useOneStore.getState().addBot()} accent={ACCENT} testId="one-add-bot" />}
        </div>
        {room.players.map(p => (
          <Panel key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`one-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, cursor: p.bot ? 'default' : 'pointer', minHeight: 40 }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{S.you}</span> : null}</p>
              </div>
              {canEdit && p.bot && <BotRemove onRemove={() => useOneStore.getState().removeBot(p.userId)} testId="one-remove-bot" />}
            </div>
          </Panel>
        ))}
        <BotLine players={room.players} />
      </section>

      <Panel style={{ padding: '10px 12px' }}>
        <div className="flex flex-col" style={{ gap: 10 }} data-testid="one-roles-card">
          <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: BONE }}>{S.roleBarTitle} <span className="font-mono" style={{ fontSize: 11, color: C.mute, fontWeight: 500 }}>· ℹ︎</span></p>
          <RoleTokens room={room} onRoles={onRoles} />
          <ExorcistRow room={room} canEdit={canEdit} />
        </div>
      </Panel>

      <Settings room={room} isHost={canEdit} />

      <p className="font-display text-center" style={{ fontSize: 12.5, lineHeight: 1.55, margin: 0, color: C.mute }}>{S.tagline}</p>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.hostWaits}</p>
        : isHost ? <RiteButton onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined} testId="one-start" style={{ minHeight: 54, fontSize: 17 }}>{fl(S.startBtn, 16)}</RiteButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{S.waitHost}</p>}
    </div>
  );
}
