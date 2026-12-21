import { useEffect, useRef, useState } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useMfnStore } from '@/store/mfnStore';
import type { MfnState, MfnRole, MfnAct, MfnLog } from '@/types/mfn';
import { S, ROLE, TEAM_COLOR, logText, secName } from './mfnStrings';
import { RoleCard, RoleArt } from './mfnArt';
import { C, Panel, Btn, Chip, Sheet, Modal, SmallLabel, TimeBar, fmtSecs, useLeft } from './mfnUi';

type P = MfnState['players'][number];
const byId = (room: MfnState, id: string | null | undefined): P | undefined => room.players.find(p => p.userId === id);
const numName = (room: MfnState, id: string | null | undefined): string => { const p = byId(room, id); return p ? `(${p.no}) ${p.nickname}` : '?'; };
const causeText = (p: P): string => (!p.out ? S.statusAlive : p.out.cause === 'vote' ? S.causeVote : p.out.cause === 'left' ? S.causeLeft : p.out.cause === 'cult' ? S.causeCult : S.causeNight);

/** One numbered person on the board. `pick` makes it a button (a vote, a nomination, a night choice). */
export function Tile({ room, p, meId, pick, selected, badge, testId }: { room: MfnState; p: P; meId: string; pick?: () => void; selected?: boolean; badge?: string; testId?: string }) {
  const speaking = room.turn?.speaker === p.userId && room.status === 'play';
  const noms = room.nominations.filter(n => n.to === p.userId).map(n => byId(room, n.from)?.no).filter(Boolean);
  const mate = room.me.mates.find(m => m.userId === p.userId);
  const claim = room.claims.find(c => c.by === p.userId);
  const votes = room.vote ? Object.values(room.vote.votes).filter(v => v === p.userId).length : 0;
  const role = p.role && p.userId !== meId ? p.role : null;
  const dead = !!p.out;
  const border = selected ? C.gold : speaking ? C.cyan : mate ? `${ROLE[mate.role].color}aa` : p.userId === meId ? `${C.gold}66` : C.line;
  const inner = (
    <>
      <span className="font-mono font-bold flex-shrink-0 flex items-center justify-center" style={{ width: 24, height: 24, borderRadius: 12, fontSize: 12.5, color: dead ? C.mute : '#2a1a00', background: dead ? 'rgba(255,255,255,.1)' : C.gold }}>{p.no}</span>
      <span style={{ filter: dead ? 'grayscale(1)' : undefined, display: 'flex', flexShrink: 0 }}><PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
      <span className="flex-1 min-w-0 text-left">
        <span className="font-display font-bold block truncate" style={{ fontSize: 13, color: dead ? C.mute : C.ink, textDecoration: dead ? 'line-through' : undefined, textDecorationColor: C.mute }}><TableName userId={p.userId} name={p.nickname} />{p.userId === meId ? '' : ''}</span>
        <span className="font-mono block truncate" style={{ fontSize: 10.5, color: dead ? C.red : speaking ? C.cyan : C.mute }}>
          {dead ? `${causeText(p)}${role ? ` · ${ROLE[role].name}` : ''}` : speaking ? `🎙 ${S.speaking}` : p.silenced ? `🤐 ${S.silencedMark}` : p.left ? S.causeLeft : !p.connected && !p.bot ? S.offline : mate ? ROLE[mate.role].name : p.userId === meId ? S.you.trim() : ' '}
          {!dead && claim ? ` · ${ROLE[claim.role].name}` : ''}{noms.length > 0 ? ` · 🎯${noms.join(',')}` : ''}
        </span>
      </span>
      {(votes > 0 || badge) && (
        <span className="flex flex-col items-end flex-shrink-0" style={{ gap: 2 }}>
          {votes > 0 && <span className="font-mono font-bold" style={{ fontSize: 12, color: C.gold }}>🗳 {votes}</span>}
          {badge && <span className="font-mono" style={{ fontSize: 10.5, color: C.cyan }}>{badge}</span>}
        </span>
      )}
    </>
  );
  const style = { gap: 6, padding: '6px 8px', minHeight: 50, borderRadius: 14, background: selected ? 'rgba(232,185,35,.16)' : C.panel, border: `1.5px solid ${border}`, opacity: dead ? 0.7 : 1, boxShadow: speaking ? `0 0 0 3px ${C.cyan}33` : undefined, color: C.ink } as const;
  return pick
    ? <button onClick={pick} data-testid={testId ?? `mfn-tile-${p.no}`} aria-pressed={!!selected} className="flex items-center active:scale-[0.97] transition-transform w-full" style={style}>{inner}</button>
    : <div data-testid={testId ?? `mfn-tile-${p.no}`} data-alive={dead ? '0' : '1'} className="flex items-center" style={style}>{inner}</div>;
}

export function Grid({ room, meId, onPick, canPick, selected }: { room: MfnState; meId: string; onPick?: (p: P) => void; canPick?: (p: P) => boolean; selected?: (p: P) => boolean }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }} data-testid="mfn-grid">
      {room.players.map(p => <Tile key={p.userId} room={room} p={p} meId={meId} selected={selected?.(p)} pick={onPick && (!canPick || canPick(p)) ? () => onPick(p) : undefined} />)}
    </div>
  );
}

/** My private card, big. */
export function RoleOverlay({ room, onClose }: { room: MfnState; onClose: () => void }) {
  const r = room.me.role;
  if (!r) return null;
  const m = ROLE[r];
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto" style={{ zIndex: 40, background: 'rgba(4,5,12,.9)', padding: 16, gap: 12 }} onClick={onClose} data-testid="mfn-card-overlay">
      <div style={{ animation: 'mfnFlip .5s both' }}><RoleCard role={r} size={196} /></div>
      <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: m.color }}>{m.name}</p>
      <p className="font-display text-center" style={{ fontSize: 13.5, maxWidth: 320, margin: 0, color: C.ink, lineHeight: 1.5 }}>{m.short}</p>
      {room.me.mates.length > 0 && (
        <div className="flex flex-wrap justify-center" style={{ gap: 6, maxWidth: 340 }}>
          {room.me.mates.map(x => { const p = byId(room, x.userId); return <Chip key={x.userId} color={ROLE[x.role].color}>({p?.no}) {p?.nickname} · {ROLE[x.role].name}</Chip>; })}
        </div>
      )}
      <Chip color={TEAM_COLOR[m.team]}>{m.team === 'citizens' ? '🟢' : m.team === 'mafia' ? '🔴' : m.team === 'cult' ? '🔵' : '🟣'} {S.myRole}</Chip>
    </div>
  );
}

/** The collapsible information under the phase: room, roles in play, who speaks first. */
export function InfoPanel({ room }: { room: MfnState }) {
  return (
    <div className="flex flex-col" style={{ gap: 8, padding: '8px 12px 10px', background: 'rgba(255,255,255,.04)', borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }} data-testid="mfn-info-panel">
      <div className="flex items-center flex-wrap" style={{ gap: 6 }}>
        <Chip color={C.gold}>{S.panelRoom}: {room.settings.name}</Chip>
        {room.firstNo !== null && <Chip color={C.cyan} testId="mfn-first-speaker">{S.firstSpeaker(room.firstNo)}</Chip>}
        <Chip>{S.alive(room.players.filter(p => p.alive).length, room.players.length)}</Chip>
      </div>
      <div className="flex overflow-x-auto" style={{ gap: 6 }}>{room.roles.map(r => <RoleCard key={r.role} role={r.role} size={42} mark={r.count > 1 ? `×${r.count}` : undefined} />)}</div>
    </div>
  );
}

/** The log of the game, by day and night, as this viewer may read it. */
export function LogSheet({ room, onClose }: { room: MfnState; onClose: () => void }) {
  const groups: Array<{ key: string; sec: 'd' | 'n'; no: number; lines: Array<{ l: MfnLog; t: string }> }> = [];
  for (const l of room.log) {
    const t = logText(l); if (!t) continue;
    const key = `${l.sec}${l.no}`;
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) { g = { key, sec: l.sec, no: l.no, lines: [] }; groups.push(g); }
    g.lines.push({ l, t });
  }
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: 1e9 }); }, []);
  return (
    <Sheet title={S.logSheet} onClose={onClose} testId="mfn-log-sheet" tall>
      <div ref={box} data-testid="mfn-log">
        {groups.length === 0 && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: 24 }}>{S.logEmpty}</p>}
        {groups.map(g => (
          <div key={g.key} style={{ marginBottom: 12 }}>
            <p className="font-display font-black" style={{ fontSize: 13, margin: '0 0 4px', color: g.sec === 'n' ? C.blue : C.gold }}>{g.sec === 'n' ? '🌙' : '☀️'} {secName(g.sec, g.no)}</p>
            {g.lines.map(({ l, t }) => (
              <p key={l.n} className="font-display" data-testid={`mfn-log-${l.k}`} style={{ fontSize: 13, lineHeight: 1.5, margin: '0 0 2px', padding: '2px 8px', borderLeft: `3px solid ${l.private ? C.cyan : l.k === 'died' || l.k === 'jailed' ? C.red : l.k === 'vote' || l.k === 'abstain' ? C.mute : C.line2}`, color: l.k === 'vote' || l.k === 'abstain' || l.k === 'decide' ? C.mute : C.ink }}>
                {l.private && <span className="font-mono" style={{ fontSize: 10, color: C.cyan }}>🔒 </span>}{t}
              </p>
            ))}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/** Everybody, numbered; the dead with their role chips and why they are out. */
export function PlayersSheet({ room, meId, onPick, onClose }: { room: MfnState; meId: string; onPick: (p: P) => void; onClose: () => void }) {
  return (
    <Sheet title={S.playersSheet} onClose={onClose} testId="mfn-people" tall>
      <div className="flex flex-col" style={{ gap: 6 }}>
        {room.players.map(p => {
          const role = p.role && (p.out || p.userId === meId) ? p.role : null;
          return (
            <button key={p.userId} onClick={() => { onClose(); if (!p.bot) onPick(p); }} data-testid={`mfn-person-${p.no}`} className="flex items-center text-left" style={{ gap: 10, padding: '6px 10px', borderRadius: 14, background: C.panel, opacity: p.connected && !p.left ? 1 : 0.55 }}>
              <span className="font-mono font-bold" style={{ width: 22, textAlign: 'center', color: p.alive ? C.gold : C.mute }}>{p.no}</span>
              <span style={{ filter: p.alive ? undefined : 'grayscale(1)', display: 'flex' }}><PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
              <span className="flex-1 min-w-0">
                <span className="font-display font-bold block truncate" style={{ fontSize: 14, color: p.alive ? C.ink : C.mute }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === meId ? S.you : ''}</span>
                <span className="font-mono block" style={{ fontSize: 11, color: p.alive ? C.green : C.red }}>{p.out ? causeText(p) : p.silenced ? `🤐 ${S.silencedMark}` : S.statusAlive}</span>
              </span>
              {role && <Chip color={ROLE[role].color}>{ROLE[role].name}</Chip>}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// ── The body of each phase ──────────────────────────────────────────────────────

const Say = ({ children, big, color }: { children: React.ReactNode; big?: boolean; color?: string }) => (
  <p className="font-display font-black text-center" style={{ fontSize: big ? 21 : 15, lineHeight: 1.4, margin: 0, color: color ?? C.ink }}>{children}</p>
);
const Sub = ({ children }: { children: React.ReactNode }) => <p className="font-mono text-center" style={{ fontSize: 12, lineHeight: 1.5, margin: '4px 0 0', color: C.mute }}>{children}</p>;

function Deal({ room }: { room: MfnState }) {
  const r = room.me.role;
  if (!room.me.playing || !r) return <Panel><Say>{S.phDeal}</Say><Sub>{S.tagline}</Sub></Panel>;
  return (
    <div className="flex flex-col items-center" style={{ gap: 10, padding: '6px 0' }} data-testid="mfn-deal">
      <Say>{S.myRole}</Say>
      <div style={{ animation: 'mfnFlip .7s both' }}><RoleCard role={r} size={170} /></div>
      <Say color={ROLE[r].color} big>{ROLE[r].name}</Say>
      <Sub>{ROLE[r].short}</Sub>
      <Mates room={room} />
    </div>
  );
}

function Mates({ room }: { room: MfnState }) {
  if (!room.me.role || (room.me.mates.length === 0 && !['mafia', 'don', 'spy'].includes(room.me.role))) return null;
  const mafia = ['mafia', 'don', 'spy'].includes(room.me.role);
  return (
    <Panel tone={mafia ? 'red' : undefined} style={{ width: '100%' }} testId="mfn-mates">
      <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: 1 }}>{room.me.role === 'cult' || room.me.role === 'cultist' ? S.cultMates : S.teamMates}</p>
      {room.me.mates.length === 0 ? <p className="font-display" style={{ fontSize: 13, margin: 0, color: C.mute }}>{S.noMates}</p> : (
        <div className="flex flex-wrap" style={{ gap: 6 }}>{room.me.mates.map(x => { const p = byId(room, x.userId); return <Chip key={x.userId} color={ROLE[x.role].color} testId={`mfn-mate-${p?.no}`}>({p?.no}) {p?.nickname} · {ROLE[x.role].name}</Chip>; })}</div>
      )}
    </Panel>
  );
}

const KIND_ICON: Record<MfnAct, string> = { kill: '🔫', check: '🔍', heal: '💉', convert: '🌀', silence: '🤫' };

/** The night picture behind the action sheet: a moon, stars, a castle on a hill, fog. Own drawing, SVG and gradients only. */
export function NightScene() {
  return (
    <svg aria-hidden preserveAspectRatio="xMidYMax slice" viewBox="0 0 390 600" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', zIndex: 0 }} data-testid="mfn-night-scene">
      <defs>
        <linearGradient id="mfnNSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a0c22" /><stop offset=".6" stopColor="#1a1d4a" /><stop offset="1" stopColor="#2b2358" /></linearGradient>
        <radialGradient id="mfnNMoon" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff6c8" stopOpacity="1" /><stop offset=".4" stopColor="#ffe9a0" stopOpacity=".35" /><stop offset="1" stopColor="#ffe9a0" stopOpacity="0" /></radialGradient>
        <linearGradient id="mfnNFog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a7fc8" stopOpacity="0" /><stop offset="1" stopColor="#9d8fd8" stopOpacity=".5" /></linearGradient>
      </defs>
      <rect width="390" height="600" fill="url(#mfnNSky)" />
      {[[30, 40], [80, 90], [140, 30], [210, 70], [300, 36], [350, 96], [260, 20], [60, 150], [370, 160], [180, 120]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} fill="#fff" opacity={0.5 + (i % 4) * 0.12} />)}
      <circle cx="292" cy="96" r="82" fill="url(#mfnNMoon)" /><circle cx="292" cy="96" r="30" fill="#fff4c2" /><circle cx="302" cy="88" r="26" fill="#0f1230" opacity=".12" />
      <path d="M0 470 Q90 430 170 458 T390 440 V600 H0 Z" fill="#0b0c1c" />
      <g fill="#07081a">
        <rect x="118" y="360" width="150" height="110" /><rect x="102" y="330" width="34" height="140" /><rect x="250" y="338" width="34" height="132" />
        <path d="M98 330 L119 290 L140 330 Z" /><path d="M246 338 L267 296 L288 338 Z" /><rect x="176" y="326" width="34" height="40" /><path d="M172 326 L193 286 L214 326 Z" />
        <rect x="150" y="352" width="10" height="14" fill="#07081a" /><rect x="228" y="352" width="10" height="14" />
      </g>
      <g fill="#ffd36b" opacity=".85"><rect x="115" y="352" width="6" height="10" rx="3" /><rect x="262" y="360" width="6" height="10" rx="3" /><rect x="189" y="340" width="6" height="10" rx="3" /></g>
      <path d="M0 480 Q100 470 190 490 T390 480 V600 H0 Z" fill="#06070f" />
      {[[30, 500], [70, 520], [330, 510], [360, 535], [12, 545]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="6" fill="#7a1230" /><circle cx={x} cy={y} r="2.6" fill="#b8284a" /><path d={`M${x} ${y + 6} v16`} stroke="#0e2a1a" strokeWidth="2" /></g>)}
      <rect y="440" width="390" height="160" fill="url(#mfnNFog)" />
    </svg>
  );
}

const youAre = (room: MfnState): string => {
  const r = room.me.role;
  return r === 'police' ? S.youArePolice : r === 'doctor' ? S.youAreDoctor : r === 'serial' ? S.youAreSerial : r === 'cult' ? S.youAreCult : r === 'lady' ? S.youAreLady : r === 'mafia' || r === 'don' ? S.youAreMafia : S.you_are(r ? ROLE[r].name : '');
};

/** The report window of a check: the result and what the check cannot see. */
function Report({ room, onClose }: { room: MfnState; onClose: () => void }) {
  const c = room.me.night?.check;
  if (!c) return null;
  const don = room.me.role === 'don';
  const bad = c.result === 'mafia' || c.result === 'police';
  const p = byId(room, c.target);
  return (
    <Modal onClose={onClose} testId="mfn-report" z={820}>
      <p className="font-display font-black text-center" style={{ fontSize: 17, margin: '0 0 10px' }}>{don ? S.reportDonTitle : S.reportTitle}</p>
      <div className="flex flex-col items-center" style={{ gap: 8 }}>
        {p && <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={56} />}
        <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }}>({p?.no}) {p?.nickname}</p>
        <p className="font-display font-black" data-testid="mfn-report-result" style={{ fontSize: 22, margin: 0, color: bad ? C.red : C.green }}>{c.result === 'mafia' ? S.resMafia : c.result === 'clean' ? S.resClean : c.result === 'police' ? S.resPolice : S.resNotPolice}</p>
        <p className="font-mono text-center" style={{ fontSize: 11.5, lineHeight: 1.55, color: C.mute, margin: 0 }}>{don ? S.reportDonNote : S.reportNote}</p>
        <Btn onClick={onClose} testId="mfn-report-ok" small>{S.gotIt}</Btn>
      </div>
    </Modal>
  );
}

function Night({ room, meId }: { room: MfnState; meId: string }) {
  const n = room.me.night;
  const st = useMfnStore.getState();
  const [reportFor, setReportFor] = useState<string | null>(null);
  const checkKey = n?.check ? `${n.check.target}:${n.check.result}` : null;
  const shown = useRef<string | null>(null);
  useEffect(() => { if (checkKey && shown.current !== checkKey) { shown.current = checkKey; setReportFor(checkKey); } if (!checkKey) shown.current = null; }, [checkKey]);
  const don = room.settings.roles.includes('don');
  const sheet: React.CSSProperties = { background: 'rgba(12,14,34,.72)', backdropFilter: 'blur(6px)', border: `1.5px solid ${C.line2}` };
  if (room.night === 0) {
    const team = room.me.role === 'mafia' || room.me.role === 'don' || room.me.role === 'spy';
    return (
      <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-night0">
        <Panel style={sheet}><Say>🌙 {don ? S.night0Don : S.act.meeting}</Say>{don && team && <Sub>{room.me.role === 'spy' ? S.night0Spy : S.night0DonPlan}</Sub>}{!team && <Sub>{S.nightSleepSub}</Sub>}</Panel>
        <Mates room={room} />
      </div>
    );
  }
  if (!room.me.playing || !room.me.alive || !n || n.kinds.length === 0) {
    return (
      <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-night-sleep">
        <Panel style={{ padding: 18, ...sheet }}><Say big>😴 {S.nightSleep}</Say><Sub>{room.me.alive && room.me.playing ? `${S.act.noAction} ${S.nightSleepSub}` : S.nightSleepSub}</Sub>
          {room.me.role === 'bulletproof' && <Sub>🦺 {room.me.alive ? S.act.vestOn : S.act.vestOff}</Sub>}</Panel>
        <Mates room={room} />
      </div>
    );
  }
  const isKiller = room.me.role === 'mafia' || room.me.role === 'don';
  const killPick = n.picks.kill ?? null;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-night-act">
      <Panel tone="gold" style={sheet}><p className="font-display font-black text-center" style={{ fontSize: 15, margin: 0, lineHeight: 1.4 }} data-testid="mfn-night-banner">{youAre(room)}</p>
        {isKiller && don && <Sub>{S.blindHint}</Sub>}
        {n.team.filter(t => t.kill).map(t => <Sub key={t.userId}>{S.teamShot(byId(room, t.userId)?.nickname ?? '', numName(room, t.kill))}</Sub>)}</Panel>
      {n.kinds.filter(kind => !(kind === 'check' && room.me.role === 'don' && !killPick)).map(kind => {
        const cur = n.picks[kind] ?? null;
        const hint = kind === 'check' && room.me.role === 'don' ? S.sheriffHint : S.act[`${kind}Hint` as 'killHint'];
        const title = kind === 'check' && room.me.role === 'don' ? S.sheriffCheck : S.act[kind];
        const res = kind === 'check' && n.check && n.check.target === cur ? n.check.result : null;
        return (
          <Panel key={kind} style={sheet} testId={`mfn-act-${kind}`}>
            <p className="font-display font-black" style={{ fontSize: 14.5, margin: 0 }}>{KIND_ICON[kind]} {title}</p>
            <p className="font-mono" style={{ fontSize: 11.5, color: C.mute, margin: '2px 0 8px' }}>{hint}</p>
            <div className="flex flex-col" style={{ gap: 6 }}>
              {(n.targets[kind] ?? []).map(id => {
                const p = byId(room, id)!;
                const mates = n.team.filter(t => t.kill === id).length + (kind === 'kill' && cur === id ? 1 : 0);
                const chosen = cur === id;
                const bad = res === 'mafia' || res === 'police';
                const color = chosen && res ? (bad ? C.red : C.green) : kind === 'kill' && mates > 0 ? C.red : chosen ? C.gold : C.line2;
                return (
                  <button key={id} onClick={() => { void st.act(kind, chosen ? null : id); }} data-testid={`mfn-target-${kind}-${p.no}`} aria-pressed={chosen} className="flex items-center text-left active:scale-[0.98] transition-transform"
                    style={{ gap: 10, minHeight: 46, padding: '6px 12px', borderRadius: 14, background: color === C.line2 ? 'rgba(255,255,255,.06)' : `${color}26`, border: `1.5px solid ${color}`, color: C.ink }}>
                    <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14 }}>({p.no}) {p.nickname}</span>
                    {kind === 'kill' && mates > 0 && !don && <span className="font-mono" style={{ fontSize: 12, color: C.red }}>{S.shots(mates)}</span>}
                    {chosen && res && <span className="font-display font-black" data-testid="mfn-row-result" style={{ fontSize: 13, color }}>{res === 'mafia' ? S.resMafia : res === 'clean' ? S.resClean : res === 'police' ? S.resPolice : S.resNotPolice}</span>}
                    {chosen && !res && <span style={{ color: C.gold }}>✓</span>}
                  </button>
                );
              })}
            </div>
            {cur && <button onClick={() => { void st.act(kind, null); }} data-testid={`mfn-cancel-${kind}`} className="font-display font-bold" style={{ marginTop: 8, minHeight: 38, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.ink, background: 'rgba(255,255,255,.08)', border: `1px solid ${C.line2}` }}>{S.cancel}</button>}
            {kind === 'heal' && n.lastHeal && <p className="font-mono" style={{ fontSize: 11, margin: '6px 0 0', color: C.mute }}>✕ ({byId(room, n.lastHeal)?.no})</p>}
          </Panel>
        );
      })}
      <button onClick={() => { for (const k of n.kinds) if (n.picks[k]) void st.act(k, null); }} data-testid="mfn-night-skip" className="font-display font-black active:scale-[0.98]"
        style={{ minHeight: 50, borderRadius: 16, fontSize: 16, color: '#fff', background: 'linear-gradient(180deg,#4a8dff,#2c63c9)', border: '1.5px solid #1d4a99' }}>{S.skip}</button>
      <Mates room={room} />
      {reportFor && <Report room={room} onClose={() => setReportFor(null)} />}
    </div>
  );
}

function Morning({ room }: { room: MfnState }) {
  const lines = room.log.filter(l => l.sec === 'n' && l.no === room.night && (l.k === 'died' || l.k === 'quiet' || l.k === 'silenced'));
  const dead = lines.filter(l => l.k === 'died');
  const sil = lines.filter(l => l.k === 'silenced').map(l => l.b!).filter(Boolean);
  return (
    <div className="flex flex-col items-center" style={{ gap: 10 }} data-testid="mfn-morning">
      <Say big>🔔 {S.morningTitle}</Say>
      {dead.length === 0 && <Panel style={{ width: '100%' }}><Say>{S.morningNobody}</Say></Panel>}
      {dead.map(l => (
        <Panel key={l.n} tone="red" style={{ width: '100%', animation: 'mfnRise .4s both' }} testId={`mfn-morning-dead-${l.a}`}>
          <div className="flex items-center" style={{ gap: 12 }}>
            {l.r ? <RoleCard role={l.r} size={58} /> : <span style={{ fontSize: 34 }}>💀</span>}
            <div className="flex-1 min-w-0"><p className="font-display font-black" style={{ fontSize: 16, margin: 0 }}>{logText(l)?.replace(/ — .*/, '')}</p>{l.r && <p className="font-mono" style={{ fontSize: 12, color: ROLE[l.r].color, margin: '2px 0 0' }}>{ROLE[l.r].name}</p>}</div>
          </div>
        </Panel>
      ))}
      {sil.length > 0 && <Panel style={{ width: '100%' }}><Say>🤐 {S.morningSilenced(sil)}</Say></Panel>}
    </div>
  );
}

/** The speaker, in a gold frame with a ring around the avatar. */
function SpeakerCard({ room, p, meId, mic, pill }: { room: MfnState; p: P | undefined; meId: string; mic: Mic; pill: string }) {
  const mine = p?.userId === meId;
  return (
    <div className="flex flex-col items-center" style={{ padding: 3, borderRadius: 24, background: 'linear-gradient(145deg,#ffe28a,#b8801a 45%,#ffd447)', boxShadow: '0 6px 22px rgba(0,0,0,.5)' }} data-testid="mfn-speaker-card">
      <div className="flex flex-col items-center w-full" style={{ gap: 8, padding: '16px 12px 14px', borderRadius: 21, background: 'linear-gradient(180deg,#171a2e,#0d0f1c)' }}>
        <div style={{ padding: 4, borderRadius: '50%', border: `3px solid ${C.cyan}`, boxShadow: `0 0 0 5px ${C.cyan}22, 0 0 24px ${C.cyan}55`, animation: 'mfnPulse 1.6s infinite' }}>
          {p && <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={92} />}
        </div>
        <p className="font-display font-black" style={{ fontSize: 17, margin: 0 }}>({p?.no}) {p?.nickname}</p>
        <span className="font-mono" style={{ padding: '3px 12px', borderRadius: 14, fontSize: 12, color: C.cyan, background: `${C.cyan}1f`, border: `1px solid ${C.cyan}66` }}>🎙 {pill}</span>
        {mine && mic && (
          <button onClick={mic.toggle} disabled={!mic.enabled} data-testid="mfn-card-mic" aria-pressed={mic.on} className="flex items-center justify-center disabled:opacity-40 active:scale-95"
            style={{ width: 52, height: 52, borderRadius: 26, fontSize: 22, background: mic.on ? '#fff' : 'rgba(255,255,255,.12)', color: '#111', border: `2px solid ${mic.on ? C.green : C.line2}` }}>{mic.on ? '🎙' : '🔇'}</button>
        )}
      </div>
    </div>
  );
}
export type Mic = { on: boolean; enabled: boolean; toggle: () => void } | null;

function Turn({ room, meId, mic }: { room: MfnState; meId: string; mic: Mic }) {
  const t = room.turn!;
  const st = useMfnStore.getState();
  const mine = t.speaker === meId && room.me.alive;
  const myDefense = t.kind === 'defend' && t.speaker === meId;
  const sp = byId(room, t.speaker);
  const [pick, setPick] = useState(false);
  const [claim, setClaim] = useState(false);
  const canNom = t.kind === 'turn' && !(room.day === 1 && room.settings.noNomDay1 && !room.settings.roles.includes('don'));
  const nominated = room.me.nominated;
  const caption = t.kind === 'last' ? S.lastWordOf(t.speakerNo, sp?.nickname ?? '') : t.kind === 'defend' ? S.defendOf(t.speakerNo, sp?.nickname ?? '')
    : t.silenced ? `${S.heard(t.speakerNo, sp?.nickname ?? '')} ${S.silencedTurn}` : `${S.heard(t.speakerNo, sp?.nickname ?? '')} ${canNom ? S.canNominate : S.mayExpress}`;
  const speakingNow = !t.silenced;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid={t.kind === 'last' ? 'mfn-last' : t.kind === 'defend' ? 'mfn-defend' : 'mfn-turn'}>
      <SpeakerCard room={room} p={sp} meId={meId} mic={mine || myDefense ? mic : null} pill={speakingNow ? S.speakingPill : S.silencedMark} />
      <p className="font-display text-center" style={{ fontSize: 14, lineHeight: 1.5, margin: '0 6px', color: C.ink }} data-testid="mfn-caption">{mine && t.kind === 'turn' ? `${S.mySpeech}. ${canNom ? S.canNominate : S.mayExpress}` : myDefense ? S.defendMe : mine && t.kind === 'last' ? S.lastWordMe : caption}</p>
      {t.kind === 'turn' && <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: 0 }}>{S.turnOf(t.idx, t.total)}</p>}
      {mine && !t.silenced && (
        <div className="flex flex-col" style={{ gap: 8 }}>
          {t.kind !== 'defend' && (
            <div className="flex" style={{ gap: 8 }}>
              {canNom && <Btn small tone={nominated ? 'ghost' : 'gold'} onClick={() => setPick(true)} testId="mfn-nominate-btn">🎯 {nominated ? S.nominated(byId(room, nominated)?.no ?? 0) : S.nominate}</Btn>}
              <Btn small tone="ghost" onClick={() => setClaim(true)} testId="mfn-claim-btn">{room.me.claimed ? `📣 ${ROLE[room.me.claimed].name}` : `📣 ${S.claimBtn}`}</Btn>
            </div>
          )}
          <button onClick={() => { void st.endTurn(); }} data-testid="mfn-end-turn" className="font-display font-black active:scale-[0.98]"
            style={{ minHeight: 54, borderRadius: 16, fontSize: 17, color: '#fff', background: 'linear-gradient(180deg,#4a8dff,#2c63c9)', border: '1.5px solid #1d4a99' }}>{t.kind === 'turn' ? S.skipBtn : S.finishBtn}</button>
        </div>
      )}
      {pick && (
        <Sheet title={S.pickNominee} onClose={() => setPick(false)} testId="mfn-nominate-sheet">
          <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {room.players.filter(p => p.alive && p.userId !== meId).map(p => <Tile key={p.userId} room={room} p={p} meId={meId} selected={nominated === p.userId} pick={() => { void st.nominate(p.userId); mfnPlayNominate(); setPick(false); }} testId={`mfn-nom-${p.no}`} />)}
          </div>
          {nominated && <div style={{ marginTop: 10 }}><Btn tone="red" small onClick={() => { void st.nominate(null); setPick(false); }} testId="mfn-withdraw">{S.withdraw}</Btn></div>}
        </Sheet>
      )}
      {claim && (
        <Sheet title={S.claimTitle} onClose={() => setClaim(false)} testId="mfn-claim-sheet">
          <div className="flex flex-wrap" style={{ gap: 10 }}>
            {room.roles.map(r => <button key={r.role} onClick={() => { void st.claim(r.role); setClaim(false); }} data-testid={`mfn-claim-${r.role}`} className="active:scale-95 transition-transform" style={{ background: 'none' }}><RoleCard role={r.role} size={74} /></button>)}
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Don mode, the close of the day: the closer puts one or two of the nominated on the ballot (the seat split is only said aloud); the others watch. */
function Split({ room, meId }: { room: MfnState; meId: string }) {
  const sp = room.split!;
  const st = useMfnStore.getState();
  const closer = byId(room, sp.closer);
  const mine = sp.closer === meId && room.me.alive;
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-split">
      <Panel tone="gold" style={{ padding: 14 }}>
        <Say>🔔 {mine ? S.closerYou : S.closerPick(closer?.no ?? 0)}</Say>
        <Sub>{mine ? S.closerSaid : S.splitWait}</Sub>
      </Panel>
      <div>
        <SmallLabel>{S.splitPickTwo}</SmallLabel>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
          {sp.tied.map(id => { const p = byId(room, id)!; const i = picked.indexOf(id); return <Tile key={id} room={room} p={p} meId={meId} selected={i >= 0} badge={i >= 0 ? '✓' : undefined} testId={`mfn-split-${p.no}`}
            pick={mine ? () => setPicked(cur => (cur.includes(id) ? cur.filter(x => x !== id) : cur.length >= 2 ? [cur[1]!, id] : [...cur, id])) : undefined} />; })}
        </div>
      </div>
      {mine && <Btn disabled={picked.length < 1} onClick={() => { void st.splitPick(picked); }} testId="mfn-split-go">{S.splitGo}</Btn>}
    </div>
  );
}
let nominateCue: () => void = () => {};
export const setNominateCue = (f: () => void): void => { nominateCue = f; };
const mfnPlayNominate = (): void => nominateCue();

function Discuss({ room }: { room: MfnState }) {
  const st = useMfnStore.getState();
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-discuss">
      <Panel style={{ padding: 14 }}><Say big>💬 {S.phDiscuss}</Say><Sub>{S.discussHint}</Sub>{room.discuss && <Sub>{S.discussSkips(room.discuss.skips, room.discuss.needed)}</Sub>}</Panel>
      {room.me.playing && room.me.alive && <Btn small tone={room.me.skipped ? 'green' : 'ghost'} onClick={() => { void st.skip(!room.me.skipped); }} testId="mfn-skip">{room.me.skipped ? `✓ ${S.skippedDiscuss}` : S.skipDiscuss}</Btn>}
    </div>
  );
}

function Vote({ room, meId }: { room: MfnState; meId: string }) {
  const v = room.vote!;
  const st = useMfnStore.getState();
  const voting = room.me.playing && room.me.alive && !((v.round === 'redo' || v.round === 'pair') && v.candidates.includes(meId));
  const counts: Record<string, number> = {};
  for (const x of Object.values(v.votes)) counts[x] = (counts[x] ?? 0) + 1;
  const decide = v.round === 'decide' || v.round === 'pair';
  const redo = v.round === 'redo';
  const pair = v.round === 'pair';
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="mfn-vote" data-round={v.round}>
      <Panel tone="gold" style={{ padding: 14 }}><Say>🗳 {pair ? (v.candidates.length > 1 ? S.pairQ : S.oneQ) : redo ? S.redoTitle : decide ? S.vote.decide : v.round === 'runoff' ? S.vote.runoff : S.vote.title}</Say>{pair && <Sub>{S.pairNeed(v.need)}</Sub>}{(pair || redo) && v.candidates.includes(meId) ? <Sub>{S.cannotPress}</Sub> : !voting && <Sub>{S.vote.waitVote}</Sub>}</Panel>
      {pair && <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>{v.candidates.map(id => { const p = byId(room, id); return p ? <Tile key={id} room={room} p={p} meId={meId} /> : null; })}</div>}
      {decide ? (
        <div className="flex" style={{ gap: 8 }}>
          <Btn tone={room.me.vote === 'yes' ? 'green' : 'ghost'} disabled={!voting} onClick={() => { void st.vote('yes'); }} testId="mfn-vote-yes" sub={`${counts.yes ?? 0}`}>{pair ? S.punish : S.vote.decideYes}</Btn>
          <Btn tone={room.me.vote === 'no' ? 'red' : 'ghost'} disabled={!voting} onClick={() => { void st.vote('no'); }} testId="mfn-vote-no" sub={`${counts.no ?? 0}`}>{pair ? S.release : S.vote.decideNo}</Btn>
        </div>
      ) : (
        <>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
            {v.candidates.map(id => { const p = byId(room, id); return p ? <Tile key={id} room={room} p={p} meId={meId} selected={room.me.vote === id} pick={voting && id !== meId ? () => { void st.vote(id); } : undefined} testId={`mfn-vote-${p.no}`} /> : null; })}
          </div>
          {voting && <Btn tone={room.me.vote === '' ? 'green' : 'ghost'} small onClick={() => { void st.vote(''); }} testId="mfn-vote-abstain">{S.vote.abstain}</Btn>}
          {voting && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.gold }} data-testid="mfn-my-vote">{room.me.vote === null ? '' : room.me.vote === '' ? S.vote.myAbstain : S.vote.myVote(byId(room, room.me.vote)?.no ?? 0)}</p>}
        </>
      )}
      <p className="font-mono text-center" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>{Object.keys(v.votes).length}/{room.players.filter(p => p.alive).length}</p>
    </div>
  );
}

function Verdict({ room }: { room: MfnState }) {
  const ids = room.verdict?.ids ?? [];
  const how = room.verdict?.how ?? 'none';
  return (
    <div className="flex flex-col items-center" style={{ gap: 10 }} data-testid="mfn-verdict">
      <Say big>⚖️ {S.phVerdict}</Say>
      {ids.length === 0 ? <Panel style={{ width: '100%' }}><Say>{how === 'stay' ? S.pairStay : S.verdictNobody}</Say><Sub>{S.verdictHow[how as keyof typeof S.verdictHow] ?? ''}</Sub></Panel>
        : ids.map(id => { const p = byId(room, id); return p ? (
          <Panel key={id} tone="red" style={{ width: '100%', animation: 'mfnRise .4s both' }}>
            <div className="flex items-center" style={{ gap: 12 }}>
              {p.role ? <RoleCard role={p.role} size={64} /> : <span style={{ fontSize: 38 }}>⛓</span>}
              <div className="flex-1 min-w-0"><p className="font-display font-black" style={{ fontSize: 16, margin: 0 }}>({p.no}) {p.nickname}</p><p className="font-mono" style={{ fontSize: 12, color: C.red, margin: '2px 0 0' }}>{S.verdictJailed}{p.role ? ` · ${S.verdictWas}: ${ROLE[p.role].name}` : ''}</p></div>
            </div>
            <Sub>{S.verdictHow[how as keyof typeof S.verdictHow] ?? ''}</Sub>
          </Panel>) : null; })}
    </div>
  );
}

/** What the middle of the screen says in each phase. */
export function PhaseBody({ room, meId, mic }: { room: MfnState; meId: string; mic: Mic }) {
  switch (room.phase) {
    case 'deal': return <Deal room={room} />;
    case 'night': return <Night room={room} meId={meId} />;
    case 'morning': return <Morning room={room} />;
    case 'discuss': return <Discuss room={room} />;
    case 'turn':
    case 'defend':
    case 'last': return room.turn ? <Turn room={room} meId={meId} mic={mic} /> : null;
    case 'split': return room.split ? <Split room={room} meId={meId} /> : null;
    case 'vote': return room.vote ? <Vote room={room} meId={meId} /> : null;
    case 'verdict': return <Verdict room={room} />;
    default: return null;
  }
}

export const phaseLabel = (room: MfnState): string => (
  room.phase === 'deal' ? S.phDeal : room.phase === 'night' ? S.nightN(room.night) : room.phase === 'morning' ? S.phMorning : room.phase === 'discuss' ? S.dayN(room.day) : room.phase === 'turn' ? S.dayN(room.day)
    : room.phase === 'vote' ? S.dayN(room.day) : room.phase === 'verdict' ? S.dayN(room.day) : room.phase === 'last' || room.phase === 'defend' || room.phase === 'split' ? (room.day === 0 ? S.nightN(room.night) : S.dayN(room.day)) : S.phResults);
export const phaseSub = (room: MfnState): string => (
  room.phase === 'discuss' ? S.phDiscuss : room.phase === 'turn' ? S.phTurn : room.phase === 'vote' ? (room.vote?.round === 'pair' ? S.pairQ : room.vote?.round === 'decide' ? S.phDecide : room.vote?.round === 'runoff' ? S.phRevote : S.phVote)
    : room.phase === 'verdict' ? S.phVerdict : room.phase === 'last' ? S.phLast : room.phase === 'split' ? S.phSplit : room.phase === 'defend' ? S.phDefend : room.phase === 'morning' ? S.nightN(room.night) : '');

/** The big clock of the phase with its bar. `total` is what the phase had when it began. */
export function Clock({ room, stateAt }: { room: MfnState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const total = useRef({ key: '', ms: 1 });
  const key = `${room.id}:${room.phase}:${room.day}:${room.night}:${room.turn?.speaker ?? ''}:${room.vote?.round ?? ''}`;
  if (total.current.key !== key) total.current = { key, ms: Math.max(room.left, 1) };
  const hot = left > 0 && left <= 5000;
  return (
    <div style={{ minWidth: 76 }} data-testid="mfn-clock">
      <p className="font-mono font-bold text-center" style={{ fontSize: 30, lineHeight: 1, margin: 0, color: hot ? C.red : C.gold, fontVariantNumeric: 'tabular-nums' }}>{fmtSecs(left)}</p>
      <div style={{ marginTop: 4 }}><TimeBar left={left} total={total.current.ms} hot={hot} /></div>
    </div>
  );
}
void RoleArt;
