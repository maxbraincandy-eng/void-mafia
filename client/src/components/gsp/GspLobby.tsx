import { useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { useGspStore } from '@/store/gspStore';
import type { GspState, GspSettings } from '@/types/gsp';
import { S, ROLE } from './gspStrings';
import { C, Panel, Btn } from './gspUi';

const optBtn = (on: boolean, disabled: boolean) => ({ minHeight: 40, padding: '0 14px', borderRadius: 12, fontSize: 13, color: on ? '#3a2000' : C.ink, background: on ? 'linear-gradient(180deg,#ffd84a,#ff9f1c)' : '#fffdf3', border: `2px solid ${on ? '#c77700' : C.line}`, opacity: disabled && !on ? 0.5 : 1 });

function Pick<V extends string | number | boolean>({ title, test, opts, cur, onPick, note, disabled }: { title: ReactNode; test: string; opts: Array<{ v: V; label: string; off?: boolean }>; cur: V; onPick: (v: V) => void; note?: string; disabled: boolean }) {
  return (
    <div>
      <p className="font-display font-bold" style={{ fontSize: 13, color: C.ink, margin: '0 0 6px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(o => <button key={String(o.v)} disabled={disabled || !!o.off} aria-pressed={cur === o.v} data-testid={`gsp-set-${test}-${o.v}`} onClick={() => onPick(o.v)} className="font-display font-bold active:scale-95 transition-transform" style={optBtn(cur === o.v, disabled || !!o.off)}>{o.label}</button>)}
      </div>
      {note && <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '5px 0 0', lineHeight: 1.45 }}>{note}</p>}
    </div>
  );
}

/** The two roles of this game, as two small tokens; a tap opens their descriptions. */
function RoleTokens({ room, onRoles }: { room: GspState; onRoles: () => void }) {
  const tok = (k: 'gossiper' | 'villager', n: number) => (
    <span key={k} className="flex flex-col items-center" data-testid={`gsp-lobby-role-${k}`} style={{ flex: 1, minWidth: 0, padding: '8px 4px', borderRadius: 14, background: `${ROLE[k].color}18`, border: `1.5px solid ${ROLE[k].color}66` }}>
      <span style={{ fontSize: 22 }}>{ROLE[k].emoji}</span>
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, color: C.ink, marginTop: 3 }}>{ROLE[k].name}</span>
      <span className="font-mono" style={{ fontSize: 11.5, color: ROLE[k].color }}>{S.countOf(n)}</span>
    </span>
  );
  return (
    <button onClick={onRoles} data-testid="gsp-lobby-roles" className="flex w-full" style={{ gap: 6 }} aria-label={S.rolesInGame}>
      {tok('gossiper', room.roles.gossiper)}
      {tok('villager', room.roles.villager)}
    </button>
  );
}

/** Everything but the privacy switch, folded away: a one-line summary until the host (or anybody) opens it. */
function Settings({ room, isHost }: { room: GspState; isHost: boolean }) {
  const [open, setOpen] = useState(false);
  const s = room.settings;
  const set = (patch: Partial<GspSettings>) => { void useGspStore.getState().setSettings(patch); };
  const twoOk = room.players.length >= 7;
  const extra = s.ai ? ' · AI' : '';
  return (
    <Panel style={{ padding: 0, overflow: 'hidden' }}>
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="gsp-settings-toggle" className="flex items-center w-full text-left" style={{ minHeight: 52, padding: '8px 12px', gap: 10 }}>
        <span style={{ fontSize: 18 }}>⚙️</span>
        <span className="flex-1 min-w-0">
          <span className="font-display font-black block" style={{ fontSize: 14, color: C.ink }}>{S.setGroup} <span className="font-mono" style={{ fontSize: 11, color: C.mute, fontWeight: 500 }}>· {isHost ? S.setGroupEdit : S.setGroupView}</span></span>
          <span className="font-mono block truncate" style={{ fontSize: 11.5, color: C.mute }} data-testid="gsp-settings-summary">{S.setSummary(s.gossipers, s.day, s.night, extra)}</span>
        </span>
        <span aria-hidden className="font-mono" style={{ fontSize: 16, color: C.mute, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }}>▾</span>
      </button>
      {open && (
        <div data-testid="gsp-settings" className="flex flex-col" style={{ gap: 14, padding: '4px 12px 14px', borderTop: `1px solid ${C.line}` }}>
          <div style={{ height: 0 }} />
          <Pick title={S.setGossipers} test="gossipers" disabled={!isHost} cur={s.gossipers} onPick={v => set({ gossipers: v })} opts={[{ v: 1 as 1 | 2, label: '1' }, { v: 2 as 1 | 2, label: '2', off: !twoOk }]} note={!twoOk || s.gossipers === 2 ? S.setTwoNote : undefined} />
          {room.settingsIssue && <p className="font-mono" style={{ fontSize: 11.5, color: C.red, margin: 0 }} data-testid="gsp-settings-issue">{room.settingsIssue}</p>}
          <Pick title={S.setDay} test="day" disabled={!isHost} cur={s.day} onPick={v => set({ day: v })} opts={[120, 180, 300, 480].map(v => ({ v, label: S.min(v / 60) }))} />
          <Pick title={S.setNight} test="night" disabled={!isHost} cur={s.night} onPick={v => set({ night: v })} opts={[8, 10, 12].map(v => ({ v, label: S.sec(v) }))} />
          <Pick title={S.setAi} test="ai" disabled={!isHost} cur={s.ai} onPick={v => set({ ai: v })} opts={[{ v: true, label: S.setAiOn }, { v: false, label: S.setAiOff }]} note={room.aiAvailable ? undefined : S.aiMissing} />
        </div>
      )}
    </Panel>
  );
}

/** The lobby: the code, the people (with the 🙈 mark), my privacy switch, the roles, the folded settings, the start. */
export function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick, onRoles }: { room: GspState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (p: GspState['players'][number]) => void; onRoles: () => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  const canEdit = isHost && !amSpectator;
  const mine = room.players.find(p => p.userId === room.myUserId);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 16px 96px', gap: 12 }}>
      <div>
        <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
          className="font-mono font-bold mx-auto block" data-testid="gsp-room-code" style={{ fontSize: 32, letterSpacing: 9, color: '#fff', textShadow: '0 2px 0 rgba(0,0,0,.25)', minHeight: 44 }}>{room.code}</button>
        <p className="font-mono text-center" style={{ fontSize: 11, color: '#fff', margin: '-2px 0 0', textShadow: '0 1px 2px rgba(0,0,0,.35)' }}>{copied ? S.copied : S.tapCopy}</p>
      </div>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="gsp" code={room.code} /></div>}

      <section className="flex flex-col" style={{ gap: 6 }} aria-label={S.people}>
        <div className="flex items-center" style={{ gap: 8, minHeight: 40 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 14, margin: 0, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.35)' }} data-testid="gsp-players-count">{S.people} <span className="font-mono" style={{ fontSize: 11.5, fontWeight: 500, whiteSpace: 'nowrap' }}>· {S.playersCount(room.players.length, room.maxPlayers)}</span></p>
          {canEdit && free > 0 && <AddBotButton onAdd={() => useGspStore.getState().addBot()} accent="#ff9f1c" testId="gsp-add-bot" />}
        </div>
        {room.players.map(p => (
          <Panel key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`gsp-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, cursor: p.bot ? 'default' : 'pointer', minHeight: 40 }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{S.you}</span> : ''}</p>
                {p.noGossip && <span role="img" aria-label={S.privacyIcon} title={S.privacyIcon} data-testid={`gsp-privacy-icon-${p.nickname}`} style={{ fontSize: 17 }}>🙈</span>}
              </div>
              {canEdit && p.bot && <BotRemove onRemove={() => useGspStore.getState().removeBot(p.userId)} testId="gsp-remove-bot" />}
            </div>
          </Panel>
        ))}
        <BotLine players={room.players} />
      </section>

      {!amSpectator && mine && (
        <Panel style={{ padding: '10px 12px' }}>
          <button onClick={() => { void useGspStore.getState().setPrivacy(!mine.noGossip); }} aria-pressed={mine.noGossip} data-testid="gsp-privacy" className="flex items-center w-full text-left" style={{ gap: 12, minHeight: 48 }}>
            <span style={{ fontSize: 26 }}>🙈</span>
            <span className="flex-1 min-w-0">
              <span className="font-display font-black block" style={{ fontSize: 14, color: C.ink }}>{S.privacy}</span>
              <span className="font-mono block" style={{ fontSize: 11, color: C.mute, lineHeight: 1.4 }}>{mine.noGossip ? S.privacyOn : S.privacyOff}</span>
            </span>
            <span aria-hidden style={{ width: 46, height: 28, borderRadius: 14, background: mine.noGossip ? C.green : 'rgba(43,29,14,.2)', position: 'relative', transition: 'background .2s', flexShrink: 0 }}>
              <span style={{ position: 'absolute', top: 3, left: mine.noGossip ? 21 : 3, width: 22, height: 22, borderRadius: 11, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.3)', transition: 'left .2s' }} />
            </span>
          </button>
          <p className="font-mono" style={{ fontSize: 10.5, color: C.mute, margin: '6px 0 0', lineHeight: 1.45 }}>{S.privacyNote}</p>
        </Panel>
      )}

      <Panel style={{ padding: '10px 12px' }}>
        <div className="flex flex-col" style={{ gap: 10 }} data-testid="gsp-roles-card">
          <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: C.ink }}>{S.roleBarTitle} <span className="font-mono" style={{ fontSize: 11, color: C.mute, fontWeight: 500 }}>· ℹ︎</span></p>
          <RoleTokens room={room} onRoles={onRoles} />
        </div>
      </Panel>

      <Settings room={room} isHost={canEdit} />

      <p className="font-display text-center" style={{ fontSize: 12.5, lineHeight: 1.55, margin: 0, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.35)' }}>{S.tagline}</p>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: '#fff' }}>{S.hostWaits}</p>
        : isHost ? <Btn onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined} testId="gsp-start" style={{ minHeight: 54, fontSize: 17 }}>{S.startBtn}</Btn>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: '#fff' }}>{S.waitHost}</p>}
    </div>
  );
}
