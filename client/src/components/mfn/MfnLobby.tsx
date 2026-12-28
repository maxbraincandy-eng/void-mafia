import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName, AddBotButton, BotRemove } from '@/components/ui/tableUi';
import { InvitePeoplePicker, type InviteDelivery, type InvitePerson } from '@/components/social/InvitePeoplePicker';
import { socket } from '@/lib/socket';
import { useMfnStore } from '@/store/mfnStore';
import { useTableChat, bindTableChat, loadTableChat, sayAtTable } from '@/store/tableChat';
import type { MfnState, MfnSettings, MfnTie, MfnRole, MfnBotLevel } from '@/types/mfn';
import { S, ROLE, WIN_COLOR } from './mfnStrings';
import { RoleCard, MfnIcon } from './mfnArt';
import { PrivateWarning } from '@/components/ui/TablePrivacy';
import { PRIVATE_ROOMS_ENABLED } from '@/lib/tablePrivacy';
import { RolesScreen, RoleInfo } from './MfnRoles';
import { C, Frame, Panel, Btn, Chip, Sheet, Toggle, Stepper, Seg, SmallLabel } from './mfnUi';

type Player = MfnState['players'][number];

export function InviteSheet({ code, onClose }: { code: string; onClose: () => void }) {
  const invite = (p: InvitePerson) => new Promise<InviteDelivery>((resolve, reject) => {
    (socket as any).emit('game:invite', { targetProfileId: p.profileId, game: 'mfn', code }, (res: any) => {
      if (res?.ok) resolve(res.data?.delivered === 'push' ? 'push' : 'live'); else reject(new Error(res?.error ?? 'ვერ გაიგზავნა'));
    });
  });
  return (
    <Sheet title={S.invite} onClose={onClose} testId="mfn-invite-sheet" tall>
      <p className="font-mono" style={{ fontSize: 11.5, color: C.mute, margin: '0 0 8px' }}>{S.code}: {code}</p>
      <InvitePeoplePicker invite={invite} />
    </Sheet>
  );
}

/** A setting: its title, a ⓘ that opens a line of help, and the control. */
function Row({ title, help, children, testId, stack }: { title: string; help?: string; children: ReactNode; testId?: string; stack?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid={testId} style={{ padding: '10px 0', borderTop: `1px solid ${C.line}` }}>
      <div className={stack ? 'flex flex-col' : 'flex items-center'} style={{ gap: 10 }}>
        <div className="flex items-center flex-1 min-w-0" style={{ gap: 6 }}>
          <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, color: C.ink }}>{title}</p>
          {help && <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`${S.info}: ${title}`} data-testid={`${testId}-help`} className="font-display font-black flex-shrink-0" style={{ width: 24, height: 24, borderRadius: 12, fontSize: 12, color: C.gold, background: 'rgba(232,185,35,.12)', border: `1px solid ${C.gold}66` }}>ⓘ</button>}
        </div>
        {children}
      </div>
      {open && help && <p className="font-mono" style={{ fontSize: 11.5, lineHeight: 1.55, color: C.mute, margin: '7px 0 0' }}>{help}</p>}
    </div>
  );
}

/** The host's settings (everybody else sees them, locked). */
function SettingsScreen({ room, editable, onBack, onRoles }: { room: MfnState; editable: boolean; onBack: () => void; onRoles: () => void }) {
  const s = room.settings;
  const set = (patch: Partial<MfnSettings>) => { void useMfnStore.getState().setSettings(patch); };
  const [name, setName] = useState(s.name);
  useEffect(() => { setName(s.name); }, [s.name]);
  const bots = room.players.filter(p => p.bot);
  const setBots = async (n: number) => {
    const st = useMfnStore.getState();
    const cur = room.players.filter(p => p.bot);
    if (n > cur.length) { for (let i = cur.length; i < n; i++) if (!(await st.addBot())) break; }
    else for (const b of cur.slice(n)) await st.removeBot(b.userId);
  };
  const don = s.roles.includes('don');
  const t = (v: boolean, key: keyof MfnSettings, label: string, help?: string, id?: string) => {
    const locked = don && (key === 'consensus' || key === 'noNomDay1');
    return <Row title={locked ? `🔒 ${label}` : label} help={locked ? `${S.donLocked} ${help ?? ''}` : help} testId={`mfn-set-${id ?? key}`}><Toggle on={v} onChange={x => set({ [key]: x } as Partial<MfnSettings>)} disabled={!editable || locked} label={label} testId={`mfn-toggle-${id ?? key}`} /></Row>;
  };
  return (
    <Frame title={S.setTitle} sub={editable ? undefined : S.setViewOnly} onBack={onBack}>
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="mfn-settings">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 14px 30px', gap: 12 }}>
          <Panel>
            <SmallLabel>{S.setRoles}</SmallLabel>
            <button onClick={onRoles} className="flex w-full overflow-x-auto" style={{ gap: 8, padding: '2px 0 8px' }} data-testid="mfn-settings-roles" aria-label={S.setPickRoles}>
              {room.roles.map(r => <RoleCard key={r.role} role={r.role} size={54} mark={r.count > 1 ? `×${r.count}` : undefined} />)}
            </button>
            <Btn tone="ghost" small onClick={onRoles} testId="mfn-pick-roles">{S.setPickRoles} ›</Btn>
          </Panel>
          <Panel style={{ paddingTop: 6 }}>
            <SmallLabel style={{ marginTop: 6 }}>{S.setGame}</SmallLabel>
            <Row title={S.setName} testId="mfn-set-name" stack>
              <input value={name} onChange={e => setName(e.target.value)} onBlur={() => { if (editable && name.trim() && name !== s.name) set({ name }); }} maxLength={28} disabled={!editable} data-testid="mfn-name-input"
                className="outline-none font-display w-full" style={{ height: 42, borderRadius: 12, padding: '0 12px', fontSize: 15, color: C.ink, background: C.bg2, border: `1.5px solid ${C.line2}` }} />
            </Row>
            <Row title={S.setMax} testId="mfn-set-max"><Stepper value={s.maxPlayers} onChange={v => set({ maxPlayers: v })} min={4} max={16} disabled={!editable} testId="mfn-max" /></Row>
            <Row title={S.setMaxMafia} help={S.help.maxMafia} testId="mfn-set-maxmafia"><Stepper value={s.maxMafia} onChange={v => set({ maxMafia: v })} min={0} max={5} disabled={!editable} testId="mfn-maxmafia" format={v => (v === 0 ? S.setMaxMafiaAuto : String(v))} /></Row>
            <Row title={`🤖 ${S.setBots}`} testId="mfn-set-bots"><Stepper value={bots.length} onChange={v => { void setBots(v); }} min={0} max={Math.min(15, s.maxPlayers - 1)} disabled={!editable} testId="mfn-bots" /></Row>
            <Row title={`🤖 ${S.setBotLevel}`} help={S.helpBotLevel} testId="mfn-set-botlevel" stack>
              <Seg<MfnBotLevel> disabled={!editable} cur={s.botLevel} onPick={v => set({ botLevel: v })} testId="mfn-botlevel" opts={[{ v: 'easy', label: S.botEasy }, { v: 'normal', label: S.botNormal }, { v: 'strong', label: S.botStrong }]} />
            </Row>
            {t(s.revealRoles, 'revealRoles', S.setReveal, S.help.reveal)}
            {t(s.noNomDay1, 'noNomDay1', S.setNoNom, S.help.noNom)}
            {t(s.consensus, 'consensus', S.setConsensus, S.help.consensus)}
            {t(s.rotate, 'rotate', S.setRotate, S.help.rotate)}
            {PRIVATE_ROOMS_ENABLED && t(s.isPrivate, 'isPrivate', S.setPrivate, S.help.private, 'private')}
            {s.isPrivate && <PrivateWarning />}
            <Row title={S.setDiscussion} help={S.help.discussion} testId="mfn-set-discussion" stack>
              <Seg disabled={!editable} cur={s.discussion} onPick={v => set({ discussion: v })} testId="mfn-discussion" opts={[0, 30, 60, 90, 120].map(v => ({ v, label: v === 0 ? S.off : S.sec(v) }))} />
            </Row>
            {t(s.spectators, 'spectators', S.setSpectators, S.help.spectators)}
            {t(s.lastWordKilled, 'lastWordKilled', S.setLastKilled, S.help.lastKilled)}
            {t(s.lastWordJailed, 'lastWordJailed', S.setLastJailed, S.help.lastJailed)}
            <Row title={S.setTie} help={S.help.tie} testId="mfn-set-tie" stack>
              <Seg<MfnTie> disabled={!editable} cur={s.tie} onPick={v => set({ tie: v })} testId="mfn-tie" opts={[{ v: 'people', label: S.tiePeople }, { v: 'none', label: S.tieNone }, { v: 'random', label: S.tieRandom }]} />
            </Row>
            <Row title={S.setTurn} help={S.help.turn} testId="mfn-set-turn" stack>
              <Seg disabled={!editable} cur={s.turnSecs} onPick={v => set({ turnSecs: v })} testId="mfn-turn" opts={[30, 45, 60, 90].map(v => ({ v, label: S.sec(v) }))} />
            </Row>
            <Row title={S.setNight} help={S.help.night} testId="mfn-set-night" stack>
              <Seg disabled={!editable} cur={s.nightSecs} onPick={v => set({ nightSecs: v })} testId="mfn-night" opts={[30, 45, 60].map(v => ({ v, label: S.sec(v) }))} />
            </Row>
          </Panel>
          <Panel style={{ paddingTop: 6 }} tone={don ? 'red' : undefined} testId="mfn-don-section">
            <SmallLabel style={{ marginTop: 6 }}>🎩 {S.donSection}</SmallLabel>
            <p className="font-mono" style={{ fontSize: 11.5, lineHeight: 1.55, color: don ? C.ink : C.mute, margin: '0 0 4px' }}>{don ? S.donOn : S.help2.donRules}</p>
            <Row title={S.setDonDefend} help={S.help2.donDefend} testId="mfn-set-dondefend" stack><Seg disabled={!editable} cur={s.donDefendSecs} onPick={v => set({ donDefendSecs: v })} testId="mfn-dondefend" opts={[15, 30, 45, 60].map(v => ({ v, label: S.sec(v) }))} /></Row>
            <Row title={S.setDonLast} help={S.help2.donLast} testId="mfn-set-donlast" stack><Seg disabled={!editable} cur={s.donLastSecs} onPick={v => set({ donLastSecs: v })} testId="mfn-donlast" opts={[30, 60, 90].map(v => ({ v, label: S.sec(v) }))} /></Row>
            <Row title={S.setDonThreshold} help={S.help2.donThreshold} testId="mfn-set-donthreshold"><Stepper value={s.donThreshold} onChange={v => set({ donThreshold: v })} min={0} max={16} disabled={!editable} testId="mfn-donthreshold" format={v => (v === 0 ? S.thresholdAuto : String(v))} /></Row>
          </Panel>
        </div>
      </div>
    </Frame>
  );
}

function PastTab({ room }: { room: MfnState }) {
  const [open, setOpen] = useState<number | null>(null);
  if (room.past.length === 0) return <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '28px 12px' }} data-testid="mfn-past-empty">{S.noPast}</p>;
  return (
    <div className="flex flex-col" style={{ gap: 8 }} data-testid="mfn-past">
      {room.past.map(p => (
        <Panel key={p.no} style={{ padding: 0, overflow: 'hidden' }}>
          <button onClick={() => setOpen(open === p.no ? null : p.no)} aria-expanded={open === p.no} data-testid={`mfn-past-${p.no}`} className="flex items-center w-full text-left" style={{ gap: 10, padding: '10px 12px', minHeight: 56 }}>
            <span className="flex-1 min-w-0">
              <span className="font-display font-black block" style={{ fontSize: 14 }}>{S.pastOf(p.no)}</span>
              <span className="font-mono block" style={{ fontSize: 11, color: C.mute }}>{new Date(p.at).toLocaleString('ka-GE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {S.pastDays(p.days)}</span>
            </span>
            <Chip color={WIN_COLOR[p.winner]}>🏆 {S.winnerOf(p.winner)}</Chip>
          </button>
          {open === p.no && (
            <div className="flex flex-wrap" style={{ gap: 6, padding: '2px 12px 12px' }}>
              {p.players.map(x => <span key={x.no} className="font-mono inline-flex items-center" style={{ gap: 5, fontSize: 11.5, padding: '3px 8px', borderRadius: 10, color: ROLE[x.role].color, background: `${ROLE[x.role].color}1a`, border: `1px solid ${ROLE[x.role].color}55`, opacity: x.alive ? 1 : 0.65 }}>
                <b style={{ color: C.ink }}>{x.no}</b> {x.nickname} · {ROLE[x.role].name}</span>)}
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}

function ChatTab({ room, meId }: { room: MfnState; meId: string }) {
  const key = `mfn:${room.id}`;
  const lines = useTableChat(s => s.lines[key]) ?? [];
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { bindTableChat('mfn'); void loadTableChat('mfn', room.id); }, [room.id]);
  useEffect(() => { box.current?.scrollTo({ top: 1e9 }); }, [lines.length]);
  const send = async () => {
    const t = text.trim(); if (!t) return;
    setText('');
    const bad = await sayAtTable('mfn', room.id, t);
    setNote(bad); if (bad) setTimeout(() => setNote(null), 2200);
  };
  return (
    <div className="flex flex-col" data-testid="mfn-chat-tab" style={{ gap: 8 }}>
      <div ref={box} className="flex flex-col overflow-y-auto" style={{ gap: 5, minHeight: 160, maxHeight: 'calc(100dvh - 430px)' }}>
        {lines.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '24px 0' }}>{S.chatEmpty}</p>}
        {lines.map(l => (
          <div key={l.n} className="flex" style={{ justifyContent: l.u === meId ? 'flex-end' : 'flex-start' }}>
            <div style={{ maxWidth: '82%', padding: '6px 11px', borderRadius: 14, background: l.u === meId ? 'rgba(232,185,35,.18)' : C.panel2, border: `1px solid ${l.u === meId ? `${C.gold}55` : C.line}` }}>
              <p className="font-display font-bold" style={{ fontSize: 11, margin: 0, color: l.u === meId ? C.gold : C.mute }}>{l.watcher ? '👁 ' : ''}<TableName userId={l.u} name={l.name} /></p>
              <p className="font-display" style={{ fontSize: 13.5, margin: 0, wordBreak: 'break-word' }} data-testid="mfn-chat-line">{l.text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex" style={{ gap: 6 }}>
        <input value={text} onChange={e => setText(e.target.value.slice(0, 200))} onKeyDown={e => { if (e.key === 'Enter') void send(); }} placeholder={S.chatPh} data-testid="mfn-chat-input" className="flex-1 min-w-0 outline-none font-display"
          style={{ height: 44, borderRadius: 22, padding: '0 16px', fontSize: 14, color: C.ink, background: C.panel, border: `1.5px solid ${note ? C.red : C.line2}` }} />
        <button onClick={() => { void send(); }} disabled={!text.trim()} aria-label={S.send} data-testid="mfn-chat-send" className="font-display font-black disabled:opacity-40" style={{ width: 44, height: 44, borderRadius: 22, color: '#2a1a00', background: 'linear-gradient(180deg,#ffd447,#e8a318)' }}>➤</button>
      </div>
      {note && <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.red, margin: 0 }}>{note}</p>}
    </div>
  );
}

type Tab = 'players' | 'chat' | 'past';
const TABS: Array<{ id: Tab; label: string; icon: string }> = [{ id: 'players', label: S.tabPlayers, icon: '👥' }, { id: 'chat', label: S.tabChat, icon: '💬' }, { id: 'past', label: S.tabPast, icon: '🗂' }];

/** The lobby: the room's header card, the roles in play, the three tabs (players / chat / past games) and the start. */
export function Lobby({ room, meId, isHost, amSpectator, onPick, onExit, right, voiceBar, mic, error, clearError, start }: {
  room: MfnState; meId: string; isHost: boolean; amSpectator: boolean; onPick: (p: Player) => void; onExit: () => void; right: ReactNode; voiceBar: ReactNode;
  mic: { on: boolean; enabled: boolean; toggle: () => void } | null; error: string | null; clearError: () => void; start: () => void;
}) {
  const [view, setView] = useState<'main' | 'settings' | 'roles'>('main');
  const [tab, setTab] = useState<Tab>('players');
  const [inv, setInv] = useState(false);
  const [info, setInfo] = useState<MfnRole | null>(null);
  const [copied, setCopied] = useState(false);
  const canEdit = isHost && !amSpectator;
  const bots = room.players.filter(p => p.bot).length;
  const free = room.maxPlayers - room.players.length;
  if (view === 'roles') return <RolesScreen room={room} editable={canEdit} onBack={() => setView('settings')} />;
  if (view === 'settings') return <SettingsScreen room={room} editable={canEdit} onBack={() => setView('main')} onRoles={() => setView('roles')} />;
  const s = room.settings;
  return (
    <Frame title={S.room} sub={amSpectator ? S.spectating : room.code} onBack={onExit} door right={right}
      footer={(
        <nav className="flex justify-center flex-shrink-0" style={{ padding: '6px 12px calc(env(safe-area-inset-bottom, 0px) + 10px)' }} data-testid="mfn-tabs">
          <div className="flex w-full" style={{ maxWidth: 380, padding: 4, borderRadius: 26, background: C.panel, border: `1.5px solid ${C.line2}`, gap: 2 }}>
            {TABS.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={tab === t.id} data-testid={`mfn-tab-${t.id}`} className="flex-1 flex items-center justify-center font-display font-bold active:scale-95 transition-transform"
                style={{ height: 44, borderRadius: 22, gap: 5, fontSize: 11.5, lineHeight: 1.1, textAlign: 'center', color: tab === t.id ? '#2a1a00' : C.mute, background: tab === t.id ? 'linear-gradient(180deg,#ffd447,#e8a318)' : 'transparent', minWidth: 0, padding: '0 6px' }}>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}>
      {voiceBar}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 14px 14px', gap: 12 }}>
          <Panel tone="gold" style={{ padding: 12 }} testId="mfn-header-card">
            <div className="flex items-center" style={{ gap: 12 }}>
              <MfnIcon size={46} />
              <div className="flex-1 min-w-0">
                <p className="font-display font-black truncate" style={{ fontSize: 17, margin: 0 }} data-testid="mfn-room-name">{s.name}</p>
                <div className="flex flex-wrap" style={{ gap: 6, marginTop: 6 }}>
                  {s.isPrivate && <Chip color={C.amber} testId="mfn-chip-private">🔒 {S.setPrivate}</Chip>}
                  <Chip>{S.lobbyMaxChip(room.maxPlayers)}</Chip>
                  {bots > 0 && <Chip>🤖 {bots}</Chip>}
                </div>
              </div>
            </div>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }} data-testid="mfn-room-code"
              className="font-mono font-bold w-full" style={{ fontSize: 22, letterSpacing: 7, color: C.gold, marginTop: 10, minHeight: 36 }}>{room.code}<span className="font-mono block" style={{ fontSize: 10.5, letterSpacing: 0, fontWeight: 400, color: C.mute }}>{copied ? S.copied : S.tapCopy}</span></button>
            <div className="flex" style={{ gap: 8, marginTop: 10 }}>
              {!amSpectator && <Btn tone="ghost" small onClick={() => setInv(true)} testId="mfn-invite">➕ {S.invite}</Btn>}
              <Btn tone="ghost" small onClick={() => setView('settings')} testId="mfn-settings-btn">⚙️ {S.settings}</Btn>
            </div>
          </Panel>

          <div data-testid="mfn-roles-strip">
            <SmallLabel>{S.rolesInPlay}</SmallLabel>
            <div className="flex overflow-x-auto" style={{ gap: 8, padding: '2px 2px 8px' }}>
              {room.roles.map(r => (
                <button key={r.role} onClick={() => setInfo(r.role)} className="active:scale-95 transition-transform flex-shrink-0" aria-label={ROLE[r.role].name} style={{ background: 'none' }}>
                  <RoleCard role={r.role} size={58} mark={r.count > 1 ? `×${r.count}` : undefined} />
                </button>
              ))}
            </div>
          </div>

          {tab === 'players' && (
            <section className="flex flex-col" style={{ gap: 6 }} aria-label={S.tabPlayers} data-testid="mfn-players">
              <div className="flex items-center" style={{ gap: 8, minHeight: 36 }}>
                <p className="font-display font-black flex-1" style={{ fontSize: 14, margin: 0 }} data-testid="mfn-players-count">{S.playersCount(room.players.length, room.maxPlayers)}</p>
                {canEdit && free > 0 && <AddBotButton onAdd={() => useMfnStore.getState().addBot()} accent={C.gold} testId="mfn-add-bot" />}
              </div>
              {room.players.map(p => (
                <Panel key={p.userId} tone={p.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.55 }}>
                  <div className="flex items-center" style={{ gap: 10 }}>
                    <span className="font-mono font-bold" style={{ width: 22, textAlign: 'center', fontSize: 14, color: C.gold }}>{p.no}</span>
                    <div role="button" onClick={() => { if (!p.bot) onPick(p); }} data-testid={`mfn-seat-${p.nickname}`} className="flex items-center flex-1 min-w-0" style={{ gap: 10, cursor: p.bot ? 'default' : 'pointer', minHeight: 42 }}>
                      <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === meId ? <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{S.you}</span> : ''}</p>
                        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: p.bot ? C.mute : p.connected ? C.green : C.amber }}>{p.bot ? `🤖 ${S.readyBot}` : `● ${p.userId === meId ? S.youConnected : p.connected ? S.connected : S.offline}`}{p.lastRole && <span data-testid={`mfn-lastrole-${p.no}`} style={{ marginLeft: 8, padding: '1px 7px', borderRadius: 9, color: ROLE[p.lastRole].color, background: `${ROLE[p.lastRole].color}22`, border: `1px solid ${ROLE[p.lastRole].color}55` }}>{S.lastRoleChip(ROLE[p.lastRole].name)}</span>}</p>
                      </div>
                    </div>
                    {p.userId === meId && mic ? (
                      <button onClick={mic.toggle} disabled={!mic.enabled} aria-label={S.mic} aria-pressed={mic.on} data-testid="mfn-mic" className="flex items-center justify-center disabled:opacity-40"
                        style={{ width: 38, height: 38, borderRadius: 19, fontSize: 16, background: mic.on ? 'rgba(63,191,111,.35)' : 'rgba(255,255,255,.07)', border: `1px solid ${mic.on ? C.green : C.line2}` }}>{mic.on ? '🎙' : '🔇'}</button>
                    ) : !p.bot ? <span aria-hidden style={{ width: 38, textAlign: 'center', fontSize: 15, opacity: p.connected ? 0.7 : 0.25 }}>🎙</span> : canEdit ? <BotRemove onRemove={() => useMfnStore.getState().removeBot(p.userId)} testId="mfn-remove-bot" /> : <span style={{ width: 38 }} />}
                  </div>
                </Panel>
              ))}
            </section>
          )}
          {tab === 'chat' && <ChatTab room={room} meId={meId} />}
          {tab === 'past' && <PastTab room={room} />}
          {error && <p className="font-mono text-center" role="alert" onClick={clearError} style={{ fontSize: 12, color: '#fff', margin: 0, padding: '6px 10px', borderRadius: 10, background: C.red }}>{error}</p>}
        </div>
      </div>
      <div style={{ padding: '4px 14px 4px' }} className="mx-auto w-full flex-shrink-0">
        {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute, margin: '4px 0' }}>{S.hostWaits}</p>
          : isHost ? <Btn onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined} testId="mfn-start" style={{ maxWidth: 440, margin: '0 auto' }}>{S.start}</Btn>
          : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute, margin: '4px 0' }}>{S.waitHost}</p>}
      </div>
      {inv && <InviteSheet code={room.code} onClose={() => setInv(false)} />}
      {info && <RoleInfo role={info} onClose={() => setInfo(null)} />}
    </Frame>
  );
}
