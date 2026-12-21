import { useState } from 'react';
import type { MfnRole, MfnState } from '@/types/mfn';
import { useMfnStore } from '@/store/mfnStore';
import { S, ROLE, ROLE_INFO, ROLE_ORDER, TEAM_NAME, TEAM_COLOR } from './mfnStrings';
import { RoleCard } from './mfnArt';
import { C, Frame, Panel, Chip, Modal, Sheet } from './mfnUi';

/** The ⓘ window of a role: its card, team, goal, day, night, what is important, and from how many players it is dealt. */
export function RoleInfo({ role, onClose }: { role: MfnRole; onClose: () => void }) {
  const m = ROLE[role], i = ROLE_INFO[role];
  const rows: Array<[string, string]> = [[S.infoGoal, i.goal], [S.infoDay, i.day], [S.infoNight, i.night], [S.infoImportant, i.important], [S.infoDealing, S.infoMin(m.min)]];
  return (
    <Modal onClose={onClose} testId="mfn-role-info">
      <div className="flex items-start" style={{ gap: 12, marginBottom: 10 }}>
        <RoleCard role={role} size={112} />
        <div className="flex-1 min-w-0">
          <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.ink }} data-testid="mfn-role-info-name">{m.name}</p>
          <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '6px 0 2px' }}>{S.infoTeam}</p>
          <Chip color={TEAM_COLOR[m.team]}>{TEAM_NAME[m.team]}</Chip>
        </div>
        <button onClick={onClose} aria-label={S.close} data-testid="mfn-role-info-close" style={{ fontSize: 18, color: C.mute, width: 36, height: 36, margin: '-6px -6px 0 0' }}>✕</button>
      </div>
      <div className="flex flex-col" style={{ gap: 9 }}>
        {rows.map(([k, v]) => (
          <div key={k}>
            <p className="font-mono" style={{ fontSize: 10.5, letterSpacing: 1.1, textTransform: 'uppercase', color: k === S.infoImportant ? C.amber : C.gold, margin: '0 0 2px' }}>{k}</p>
            <p className="font-display" style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0, color: C.ink }}>{v}</p>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** The roles of the table: the full list with art, minimums and (for the host) Add / Remove. */
export function RolesScreen({ room, editable, onBack }: { room: MfnState; editable: boolean; onBack: () => void }) {
  const [info, setInfo] = useState<MfnRole | null>(null);
  const set = (roles: MfnRole[]) => { void useMfnStore.getState().setSettings({ roles }); };
  const mafiaN = room.roles.find(r => r.role === 'mafia')?.count ?? 1;
  return (
    <Frame title={S.rolesTitle} sub={editable ? S.rolesSub : S.setViewOnly} onBack={onBack}>
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="mfn-roles-screen">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 14px 28px', gap: 10 }}>
          <p className="font-mono" style={{ fontSize: 11.5, color: C.mute, margin: '0 2px', lineHeight: 1.5 }}>{S.mafiaAuto}</p>
          {ROLE_ORDER.map(r => {
            const m = ROLE[r];
            const fixed = !m.pick;
            const on = fixed || room.settings.roles.includes(r);
            const tooFew = room.players.length < m.min && !fixed;
            return (
              <Panel key={r} tone={on && !fixed ? 'gold' : undefined} style={{ padding: 10 }} testId={`mfn-role-row-${r}`}>
                <div className="flex items-center" style={{ gap: 12 }}>
                  <RoleCard role={r} size={62} dim={!on} />
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: m.color }}>{m.name}{r === 'mafia' && <span className="font-mono" style={{ fontSize: 12, color: C.mute }}> ×{mafiaN}</span>}</p>
                    <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.4, margin: '2px 0 4px', color: C.ink, opacity: 0.85 }}>{m.short}</p>
                    <div className="flex items-center flex-wrap" style={{ gap: 6 }}>
                      <Chip color={tooFew ? C.amber : C.mute}>{S.minPlayers(m.min)}</Chip>
                      {tooFew && <span className="font-mono" style={{ fontSize: 10.5, color: C.amber }}>{S.rolesTooFew(room.players.length)}</span>}
                    </div>
                  </div>
                  <div className="flex flex-col items-center" style={{ gap: 6 }}>
                    <button onClick={() => setInfo(r)} aria-label={`${S.info}: ${m.name}`} data-testid={`mfn-role-info-${r}`} className="font-display font-black" style={{ width: 32, height: 32, borderRadius: 16, fontSize: 15, color: C.gold, background: 'rgba(232,185,35,.12)', border: `1.5px solid ${C.gold}66` }}>ⓘ</button>
                    {fixed ? <span className="font-mono text-center" style={{ fontSize: 9.5, color: C.mute, maxWidth: 64, lineHeight: 1.3 }}>{S.always}</span>
                      : editable ? (
                        <button onClick={() => set(on ? room.settings.roles.filter(x => x !== r) : [...room.settings.roles, r])} data-testid={`mfn-role-toggle-${r}`} aria-pressed={on}
                          className="font-display font-black active:scale-95" style={{ minWidth: 72, height: 34, padding: '0 10px', borderRadius: 12, fontSize: 12.5, color: on ? '#fff' : '#2a1a00', background: on ? 'linear-gradient(180deg,#f0566b,#c4233a)' : 'linear-gradient(180deg,#ffd447,#e8a318)', border: `1.5px solid ${on ? '#8c1626' : '#a8760a'}` }}>{on ? S.remove : S.add}</button>
                      ) : <Chip color={on ? C.green : C.mute}>{on ? '✓' : '—'}</Chip>}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
      {info && <RoleInfo role={info} onClose={() => setInfo(null)} />}
    </Frame>
  );
}

/** In the game: the roles that are in play (counts only, never who), a tap shows the rules. */
export function RolesSheet({ room, onClose }: { room: MfnState; onClose: () => void }) {
  const [info, setInfo] = useState<MfnRole | null>(null);
  const mine = room.me.playing ? room.me.role : null;
  return (
    <Sheet title={S.rolesSheet} onClose={onClose} testId="mfn-roles-sheet">
      <p className="font-mono" style={{ fontSize: 11.5, margin: '0 0 12px', color: C.mute, lineHeight: 1.5 }}>{S.rolesHint}</p>
      <div className="flex flex-wrap" style={{ gap: 10 }}>
        {room.roles.map(({ role, count }) => (
          <button key={role} onClick={() => setInfo(role)} data-testid={`mfn-sheet-role-${role}`} className="active:scale-95 transition-transform" style={{ background: 'none' }}>
            <RoleCard role={role} size={78} mark={count > 1 ? `×${count}` : undefined} style={mine === role ? { outline: `3px solid ${C.gold}` } : undefined} />
          </button>
        ))}
      </div>
      {info && <RoleInfo role={info} onClose={() => setInfo(null)} />}
    </Sheet>
  );
}
