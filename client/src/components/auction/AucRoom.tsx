import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import { useAucStore, myId, isWatching, type EmoteEntry } from '@/store/aucStore';
import type { AucChatLine } from '@/types/auc';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { RoomGuide } from '@/components/ui/GameGuide';
import { GameResults } from '@/components/ui/GameResults';
import type { AucState, AucTeam, AucSettings } from '@/types/auc';
import { ACCENT, C, Coins, Pulse, TimeBar, fmtSecs, useLeft, useTick } from './aucUi';
import { sfx, isMuted, setMuted, onMuted } from './aucSound';
import { useRef } from 'react';

/**
 * მაფიის აუქციონი — the room: the lobby, the auction (a player from the list at a time, the bids, the passes, the teams
 * as they grow), the drum roll and the places. Everybody at the table is a captain; watchers see the same and cannot bid.
 * No strength and no sum is ever on this screen — the server does not send them.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '😱', '💰', '👑', '🤯', '🤝'] as const;
const MEDAL = ['🥇', '🥈', '🥉'];

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(10,31,22,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 44, height: 44, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
      </div>
    </div>
  );
}

/** The people at the table: who leads the lot in front (💰) and who has passed on it (✋). */
function Faces({ room, emotes, meId, onPick }: { room: AucState; emotes: EmoteEntry[]; meId: string; onPick: (p: AucState['players'][number]) => void }) {
  useTick(1000);
  const now = Date.now();
  const lot = room.lot;
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6, padding: '2px 8px 4px' }} data-testid="auc-faces">
      {room.players.filter(p => !p.left).map(p => {
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        const leads = lot?.leader === p.userId;
        const passed = !!lot?.passed.includes(p.userId);
        const sealed = !!lot?.sealedBy.includes(p.userId);
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="relative flex flex-col items-center" data-testid={`auc-face-${p.nickname}`} style={{ width: 52, opacity: p.connected ? (passed ? 0.55 : 1) : 0.4 }}>
            <span className="relative" style={{ borderRadius: '50%', boxShadow: leads ? `0 0 0 3px ${C.gold}, 0 0 16px rgba(255,210,74,.7)` : undefined }}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              {leads && <span aria-hidden className="absolute" style={{ right: -6, top: -8, fontSize: 14 }}>💰</span>}
              {passed && <span aria-hidden className="absolute" style={{ right: -6, top: -8, fontSize: 13 }}>✋</span>}
              {sealed && <span aria-hidden className="absolute" style={{ right: -6, top: -8, fontSize: 13 }}>✉️</span>}
            </span>
            <span className="font-mono truncate" style={{ fontSize: 12, maxWidth: 52, color: p.userId === meId ? C.gold : C.mute }}><TableName userId={p.userId} name={p.nickname} /></span>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'aucShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </button>
        );
      })}
      <style>{'@keyframes aucShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}@keyframes aucPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}@keyframes aucSpin{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}@keyframes aucIn{0%{transform:translateY(14px);opacity:0}100%{transform:none;opacity:1}}@keyframes aucGavel{0%{transform:rotate(-60deg) scale(1.4)}60%{transform:rotate(15deg)}100%{transform:none}}'}</style>
    </div>
  );
}

/** The teams as they grow: each captain, the coins left, and who they have bought (and for how much). */
function Teams({ teams, meId }: { teams: AucTeam[]; meId: string }) {
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="auc-teams">
      {teams.map(t => (
        <Card key={t.captain} tone={t.captain === meId ? 'me' : undefined} style={{ padding: '8px 10px', opacity: t.left ? 0.6 : 1 }}>
          <div className="flex items-center" style={{ gap: 8 }}>
            <span className="font-display font-bold truncate" style={{ fontSize: 14 }}><TableName userId={t.captain} name={t.captainName} />{t.captain === meId ? ' · შენ' : ''}{t.left ? ' · გავიდა' : ''}</span>
            <span className="flex-1" />
            <Coins n={t.coins} size={13} />
          </div>
          <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6 }}>
            {t.members.map(m => (
              <span key={m.id} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 10, background: 'rgba(255,210,74,.14)', border: '1px solid rgba(255,210,74,.35)', animation: 'aucPop .5s ease-out' }}>{m.stolen ? '🦹 ' : ''}{m.shared ? '🤝 ' : ''}{m.name} · {m.price === 0 ? '🎁' : `${m.price}₾`}</span>
            ))}
            {Array.from({ length: t.places }, (_, i) => (
              <span key={`e${i}`} className="font-mono" style={{ fontSize: 12, padding: '3px 10px', borderRadius: 10, border: `1px dashed ${C.line}`, color: C.mute }}>?</span>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

type Opt<K extends keyof AucSettings> = { v: AucSettings[K]; label: string };
const SETTING_ROWS: Array<{ key: keyof AucSettings; title: string; hint?: string; opts: Array<Opt<any>> }> = [
  { key: 'mode', title: 'რეჟიმი', opts: [{ v: 'open', label: '🔨 ღია ბიდები' }, { v: 'sealed', label: '✉️ კონვერტი' }], hint: 'კონვერტი: ყველა ერთხელ და ფარულად დებს ფასს, მერე ერთად იხსნება.' },
  { key: 'market', title: 'ბაზარი', opts: [{ v: 'all', label: '📋 მთელი სია' }, { v: 'scarce', label: '🎲 მწირი' }], hint: 'მწირი: გამოდის მხოლოდ იმდენი, რამდენიც გუნდებს სჭირდება + ზედმეტი. პასი რისკია!' },
  { key: 'extra', title: 'ზედმეტი ლოტები (მწირში)', opts: [{ v: 0, label: '0' }, { v: 2, label: '+2' }, { v: 4, label: '+4' }, { v: 6, label: '+6' }] },
  { key: 'mystery', title: 'საიდუმლო ყუთები 🎁', opts: [{ v: 'none', label: 'არა' }, { v: 'few', label: 'ცოტა' }, { v: 'many', label: 'ბევრი' }], hint: 'ზოგი ლოტი სახელის გარეშე გამოდის — ყიდვის მერე ჩანს, ვინ იყო.' },
  { key: 'coins', title: 'ქოინები', opts: [{ v: 10, label: '10' }, { v: 20, label: '20' }, { v: 30, label: '30' }] },
  { key: 'teamSize', title: 'გუნდის ზომა', opts: [{ v: 2, label: '2' }, { v: 3, label: '3' }, { v: 4, label: '4' }, { v: 5, label: '5' }] },
  { key: 'speed', title: 'ლოტის დრო', opts: [{ v: 'fast', label: '⚡ სწრაფი' }, { v: 'normal', label: 'ჩვეულებრივი' }, { v: 'slow', label: '🗣 ნელი' }] },
  { key: 'hot', title: 'ცხელი ლოტები 🔥', opts: [{ v: 'off', label: 'არა' }, { v: 'some', label: 'ზოგი' }, { v: 'many', label: 'ბევრი' }], hint: 'ცხელ ლოტზე ბიდი მინიმუმ +2-ით იზრდება და საათი ორჯერ უფრო სწრაფად გადის.' },
  { key: 'reveal', title: 'ბოლოს ჩანს', opts: [{ v: 'places', label: 'მხოლოდ ადგილები' }, { v: 'winner', label: 'გამარჯვებულის ჯამი' }, { v: 'all', label: 'ყველა ჯამი' }] },
];
const TWISTS: Array<{ key: 'steal' | 'veto' | 'leftover' | 'fate' | 'potato' | 'ally' | 'gift' | 'timeout' | 'people'; label: string; hint: string }> = [
  { key: 'steal', label: '🦹 ქურდობა', hint: 'ერთხელ: სხვისი ნაყიდი მოთამაშე წაართვი (მისი ფასი + 3 ქოინი; მას თანხა უბრუნდება).' },
  { key: 'veto', label: '🚫 ვეტო', hint: 'ერთხელ: ლოტი მოხსენი, რომ ვერავინ იყიდოს.' },
  { key: 'leftover', label: '💰 ნაშთი ითვლება', hint: 'ყოველი 5 დაუხარჯავი ქოინი = +1 ძალა.' },
  { key: 'fate', label: '🎰 ბოლო ბედი', hint: 'ფინალამდე ყოველ გუნდში ერთ შემთხვევით მოთამაშეს ძალა ±1 ეცვლება.' },
  { key: 'potato', label: '🥔 ცხელი კარტოფილი', hint: 'ბოლოსკენ ერთი დამატებითი ლოტი გამოდის — მისი ძალა საიდუმლოა: ან ოქროა (10), ან დამწვარი (1). ვინც იყიდის, ბოლოს გაიგებს.' },
  { key: 'ally', label: '🤝 ალიანსი', hint: 'ერთხელ: ორი კაპიტანი ერთ ლოტს ერთად ყიდულობს — ფასი ნახევრდება და მოთამაშე ორივე გუნდში ითვლება (მხოლოდ ღია ბიდებში).' },
  { key: 'gift', label: '🎁 საჩუქარი', hint: 'ერთხელ: სანამ ლოტზე ვინმე ბიდავს, 3 ქოინით აჩუქე სხვა კაპიტანს — ის უფასოდ მიიღებს (და ადგილი დაეკავება!).' },
  { key: 'timeout', label: '⏱ ტაიმაუტი', hint: 'ერთხელ: ლოტის საათს 10 წამი დაამატე, რომ დაფიქრდე.' },
  { key: 'people', label: '🗳 ხალხი გადაწყვეტს', hint: 'ძალები არ ითვლება — მოთამაშეები ხმას აძლევენ, რომელმა გუნდმა მოიგო.' },
];

/** The host's choices before the start: the others see them, only the host can change them. */
function SettingsPanel({ room, isHost }: { room: AucState; isHost: boolean }) {
  const { setSettings } = useAucStore.getState();
  const s = room.settings;
  const chip = (on: boolean, label: string, onClick: () => void, testid: string) => (
    <button key={testid} onClick={onClick} disabled={!isHost} data-testid={testid} aria-pressed={on}
      className="font-display font-bold active:scale-95 transition-transform" style={{ minHeight: 44, minWidth: 44, padding: '6px 12px', borderRadius: 12, fontSize: 13, color: on ? '#2a1204' : C.ink, background: on ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'rgba(255,255,255,0.06)', border: `1px solid ${on ? 'transparent' : C.line}`, opacity: !isHost && !on ? 0.55 : 1 }}>{label}</button>
  );
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="auc-settings">
        <Label><span className="inline-flex items-center" style={{ gap: 6 }}><Icon name="settings" size={14} />{isHost ? 'პარამეტრები (შენ ირჩევ)' : 'ჰოსტის პარამეტრები'}</span></Label>
        <div className="flex flex-col" style={{ gap: 10 }}>
          {SETTING_ROWS.filter(r => r.key !== 'extra' || s.market === 'scarce').map(r => (
            <div key={r.key}>
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{r.title}</p>
              <div className="flex flex-wrap" style={{ gap: 6 }}>
                {r.opts.map(o => chip(s[r.key] === o.v, o.label, () => { void setSettings({ [r.key]: o.v } as Partial<AucSettings>); }, `auc-set-${r.key}-${o.v}`))}
              </div>
              {r.hint && (s[r.key] !== r.opts[0]!.v) && <p className="font-mono" style={{ fontSize: 12, color: C.gold, margin: '4px 0 0', lineHeight: 1.4 }}>{r.hint}</p>}
            </div>
          ))}
          <div>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>ტვისტები</p>
            <div className="flex flex-wrap" style={{ gap: 6 }}>
              {TWISTS.map(t => chip(s[t.key], t.label, () => { void setSettings({ [t.key]: !s[t.key] } as Partial<AucSettings>); }, `auc-set-${t.key}`))}
            </div>
            {TWISTS.filter(t => s[t.key]).map(t => <p key={t.key} className="font-mono" style={{ fontSize: 12, color: C.gold, margin: '4px 0 0', lineHeight: 1.4 }}>{t.label}: {t.hint}</p>)}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, copied, setCopied, start, error, clearError, poolSize, onPick, onHandOver }: { room: AucState; isHost: boolean; amSpectator: boolean; copied: boolean; setCopied: (v: boolean) => void; start: () => void; error: string | null; clearError: () => void; poolSize: number | null; onPick: (p: AucState['players'][number]) => void; onHandOver: (p: AucState['players'][number]) => void }) {
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="auc-room-code" style={{ fontSize: 34, letterSpacing: 10, color: C.gold }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="auc" code={room.code} /></div>}
      <Card style={{ padding: '10px 12px' }}>
        <Label>როგორ ვთამაშობთ</Label>
        <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.55, margin: 0, color: C.ink }}>
          ყველა კაპიტანია: თითოს {room.coins} ქოინი აქვს და {room.teamSize} მოთამაშე უნდა იყიდოს. სიიდან მოთამაშეებს შემთხვევით გამოიძახებენ — ვინც მეტს გადაიხდის, იმისია. ბოლოს ნაყიდი გუნდის ფარული ძალა იკრიბება და ვისიც მეტია, ის იგებს. ძალა არავის ჩანს 🤫
        </p>
        {poolSize !== null && <p className="font-mono" style={{ fontSize: 12, margin: '6px 0 0', color: C.gold }} data-testid="auc-pool-size">📋 სიაში {poolSize} მოთამაშეა</p>}
      </Card>
      <SettingsPanel room={room} isHost={isHost && !amSpectator} />
      <div className="flex flex-col" style={{ gap: 6 }}>
        {isHost && !amSpectator && free > 0 && <div className="flex justify-center"><AddBotButton onAdd={() => useAucStore.getState().addBot()} accent={C.gold} testId="auc-add-bot" /></div>}
        {room.players.map(p => (
          <Card key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 10 }} data-testid={`auc-lobby-${p.nickname}`}>
              <button onClick={() => onPick(p)} aria-label={`${p.nickname} — მენიუ`} className="flex items-center flex-1 min-w-0 text-left active:scale-[.98] transition-transform" style={{ gap: 10 }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 12, color: C.gold }}> · შენ</span> : null}</p>
              </button>
              {isHost && !amSpectator && p.bot && <BotRemove onRemove={() => useAucStore.getState().removeBot(p.userId)} testId="auc-remove-bot" />}
              {isHost && !amSpectator && !p.bot && p.userId !== room.myUserId && p.connected && (
                <button onClick={() => onHandOver(p)} data-testid={`auc-handover-${p.nickname}`} className="font-display font-bold active:scale-95 transition-transform" style={{ fontSize: 12, padding: '5px 9px', borderRadius: 10, color: C.ink, border: `1px solid ${C.line}`, background: 'rgba(255,210,74,.12)' }}>👑 გადაცემა</button>
              )}
            </div>
          </Card>
        ))}
        <BotLine players={room.players} />
        <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · მინიმუმ 2 კაპიტანი{isHost ? ' · მოთამაშეზე დაჭერა: ჰოსტის გადაცემა / გაგდება' : ''}</p>
      </div>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="sun" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>💰 აუქციონის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
    </div>
  );
}

function Intro({ room, stateAt }: { room: AucState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  return (
    <div className="flex flex-col items-center text-center" style={{ padding: '18px 16px', gap: 10 }} data-testid="auc-intro">
      <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: C.gold }}>ყველა კაპიტანია! 👑</p>
      <p className="font-mono" style={{ fontSize: 12.5, color: C.ink, margin: 0, maxWidth: 340, lineHeight: 1.5 }}>
        თითოს {room.coins} 🪙 · ყიდულობთ {room.teamSize} მოთამაშეს · {room.settings.market === 'scarce' ? `🎲 მწირი ბაზარი: სულ ${room.poolSize} ლოტი` : `სიაში ${room.poolSize}`}{room.settings.mode === 'sealed' ? ' · ✉️ კონვერტები' : ''}. თითო ადგილზე 1 ქოინი უნდა შეინახო. ძალა ფარულია — ენდე ალღოს 😉
      </p>
      <div className="flex flex-wrap justify-center" style={{ gap: 6, maxWidth: 380 }}>
        {room.teams.map(t => <span key={t.captain} className="font-display font-bold" style={{ fontSize: 13, padding: '4px 10px', borderRadius: 12, background: 'rgba(255,210,74,.14)', border: '1px solid rgba(255,210,74,.4)' }}>👑 <TableName userId={t.captain} name={t.captainName} /></span>)}
      </div>
      <span className="font-display font-black" style={{ fontSize: 60, color: C.gold }}>{fmtSecs(left)}</span>
    </div>
  );
}

/** The bids a captain can make with one tap: a little more, a bit more, a lot more, and everything they may. */
function bidOptions(min: number, max: number): number[] {
  const out = [min, min + 1, min + 3].filter(v => v <= max);
  if (max > (out[out.length - 1] ?? 0) && max >= min) out.push(max);
  return [...new Set(out)];
}

/** 🦹 The theft sheet: who has whom, and what it would cost to take them. */
function StealSheet({ room, onClose }: { room: AucState; onClose: () => void }) {
  const { steal } = useAucStore.getState();
  const [busy, setBusy] = useState(false);
  const targets = room.me.stealTargets;
  return (
    <div className="fixed inset-0 z-[760] flex items-end justify-center" style={{ background: 'rgba(0,0,0,.55)' }} onClick={onClose}>
      <div className="w-full" style={{ maxWidth: 460, maxHeight: '75vh', overflowY: 'auto', background: '#0f2a1e', borderRadius: '20px 20px 0 0', padding: '14px 14px calc(env(safe-area-inset-bottom, 0px) + 16px)', border: `1px solid ${C.line}` }} onClick={e => e.stopPropagation()} data-testid="auc-steal-sheet">
        <p className="font-display font-black" style={{ fontSize: 18, margin: '0 0 4px', color: C.gold }}>🦹 ქურდობა</p>
        <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 10px', lineHeight: 1.45 }}>ერთხელ შეგიძლია. იხდი მოთამაშის ფასს + {room.stealFee} ქოინს. იმ კაპიტანს მისი თანხა უბრუნდება და ადგილი თავისუფლდება. მოპარულს მეორედ ვეღარავინ მოიპარავს.</p>
        {targets.length === 0 && <p className="font-mono" style={{ fontSize: 12.5, color: C.mute }}>ჯერ მოსაპარი არავინაა.</p>}
        <div className="flex flex-col" style={{ gap: 6 }}>
          {targets.map(t => (
            <button key={t.lot} disabled={!t.ok || busy} data-testid={`auc-steal-${t.name}`}
              onClick={async () => { setBusy(true); const ok = await steal(t.victim, t.lot); setBusy(false); if (ok) onClose(); }}
              className="flex items-center text-left active:scale-[.98] transition-transform disabled:opacity-40" style={{ gap: 8, padding: '10px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.07)', border: `1px solid ${C.line}` }}>
              <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 14 }}>{t.name}<span className="font-mono" style={{ fontSize: 12, color: C.mute }}> · {t.victimName}-ს</span></span>
              <span className="font-display font-black" style={{ fontSize: 15, color: C.gold }}>{t.cost}₾</span>
            </button>
          ))}
        </div>
        <button onClick={onClose} className="font-display font-bold w-full" style={{ marginTop: 12, height: 44, borderRadius: 12, color: C.ink, border: `1.5px solid ${C.line}` }}>დახურვა</button>
      </div>
    </div>
  );
}

/** A sheet to pick another captain: for an alliance offer, or a gift. */
function TargetSheet({ title, hint, targets, onPick, onClose, testid }: { title: string; hint: string; targets: Array<{ id: string; name: string }>; onPick: (id: string) => Promise<boolean>; onClose: () => void; testid: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[760] flex items-end justify-center" style={{ background: 'rgba(0,0,0,.55)' }} onClick={onClose}>
      <div className="w-full" style={{ maxWidth: 460, maxHeight: '70vh', overflowY: 'auto', background: '#0f2a1e', borderRadius: '20px 20px 0 0', padding: '14px 14px calc(env(safe-area-inset-bottom, 0px) + 16px)', border: `1px solid ${C.line}` }} onClick={e => e.stopPropagation()} data-testid={testid}>
        <p className="font-display font-black" style={{ fontSize: 18, margin: '0 0 4px', color: C.gold }}>{title}</p>
        <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 10px', lineHeight: 1.45 }}>{hint}</p>
        {targets.length === 0 && <p className="font-mono" style={{ fontSize: 12.5, color: C.mute }}>ახლა არავისზე შეიძლება.</p>}
        <div className="flex flex-col" style={{ gap: 6 }}>
          {targets.map(t => (
            <button key={t.id} disabled={busy} data-testid={`${testid}-${t.name}`} onClick={async () => { setBusy(true); const ok = await onPick(t.id); setBusy(false); if (ok) onClose(); }}
              className="font-display font-bold text-left active:scale-[.98] transition-transform disabled:opacity-40" style={{ padding: '10px 12px', borderRadius: 12, fontSize: 14.5, background: 'rgba(255,255,255,0.07)', border: `1px solid ${C.line}` }}><TableName userId={t.id} name={t.name} /></button>
          ))}
        </div>
        <button onClick={onClose} className="font-display font-bold w-full" style={{ marginTop: 12, height: 44, borderRadius: 12, color: C.ink, border: `1.5px solid ${C.line}` }}>დახურვა</button>
      </div>
    </div>
  );
}

/** 👀 Who is doing what on the lot in front: thinking, passed, leading, envelope in, or already full. */
function WhoDoes({ room }: { room: AucState }) {
  const lot = room.lot;
  if (!lot) return null;
  const sealed = room.settings.mode === 'sealed';
  const rows = room.teams.filter(t => !t.left).map(t => {
    const lead = !sealed && (lot.leader === t.captain || (!!lot.ally && lot.leader !== null && (lot.ally.a === t.captain || lot.ally.b === t.captain) && (lot.leader === lot.ally.a || lot.leader === lot.ally.b)));
    const st = t.places === 0 ? 'full' : lead ? 'lead' : lot.sealedBy.includes(t.captain) ? 'sealed' : lot.passed.includes(t.captain) ? 'pass' : 'think';
    return { t, st };
  });
  const meta: Record<string, { icon: string; color: string }> = { think: { icon: '⏳', color: C.ink }, pass: { icon: '✋', color: C.mute }, lead: { icon: '💰', color: C.gold }, sealed: { icon: '✉️', color: C.green }, full: { icon: '✅', color: C.mute } };
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 5 }} data-testid="auc-whodoes">
      {rows.map(({ t, st }) => (
        <span key={t.captain} data-status={st} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 10, color: meta[st]!.color, background: st === 'think' ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.04)', border: `1px solid ${st === 'lead' ? 'rgba(255,210,74,.6)' : C.line}`, opacity: st === 'full' || st === 'pass' ? 0.7 : 1 }}>{meta[st]!.icon} <TableName userId={t.captain} name={t.captainName} /></span>
      ))}
    </div>
  );
}

/** A banner for a theft or a veto, for a few seconds, on every screen. */
function NewsBanner({ room }: { room: AucState }) {
  const [shown, setShown] = useState<number | null>(null);
  const news = room.news;
  useEffect(() => {
    if (!news) return;
    setShown(news.id);
    const t = setTimeout(() => setShown(null), 4500);
    return () => clearTimeout(t);
  }, [news?.id]);
  if (!news || shown !== news.id) return null;
  const text = news.kind === 'steal' ? `🦹 ${news.byName}-მა ${news.victimName}-ს ${news.name} მოპარა (${news.cost}₾)!`
    : news.kind === 'gift' ? `🎁 ${news.byName}-მა ${news.victimName}-ს აჩუქა: ${news.name}! (საჩუქარი ${news.cost}₾ დაუჯდა)`
    : news.kind === 'timeout' ? `⏱ ${news.byName}-მა ტაიმაუტი აიღო: +10 წამი!`
    : news.kind === 'ally' ? `🤝 ${news.byName} და ${news.victimName} ერთად ყიდულობენ: ${news.name}`
    : news.kind === 'allyno' ? `🙅 ${news.byName}-მა უარი უთხრა ${news.victimName}-ს ალიანსზე`
    : `🚫 ${news.byName}-მა ვეტო დაადო: ${news.name}`;
  return <div role="status" data-testid="auc-news" className="font-display font-bold text-center" style={{ margin: '0 12px 6px', padding: '8px 10px', borderRadius: 12, fontSize: 13.5, background: 'linear-gradient(135deg,#ff5d6c,#ff8a5c)', color: '#fff', animation: 'aucPop .45s ease-out' }}>{text}</div>;
}

function Auction({ room, stateAt, canPlay, meId }: { room: AucState; stateAt: number; canPlay: boolean; meId: string }) {
  const left = useLeft(room.left, stateAt);
  const { bid, pass, veto, ally, allyAnswer, gift, timeout } = useAucStore.getState();
  const [busy, setBusy] = useState(false);
  const [stealOpen, setStealOpen] = useState(false);
  const [allyOpen, setAllyOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const sealedMode = room.settings.mode === 'sealed';
  const lot = room.lot;
  const me = room.me;
  const [amount, setAmount] = useState(1);
  useEffect(() => { setAmount(a => Math.min(Math.max(a, me.minBid), Math.max(me.minBid, me.maxBid))); }, [lot?.id, me.maxBid, me.minBid]);
  const options = useMemo(() => bidOptions(me.minBid, me.maxBid), [me.minBid, me.maxBid]);
  const sale = room.lastSale;
  const leading = !!lot && !sealedMode && lot.leader === meId;
  const act = async (f: () => Promise<boolean>) => { if (busy) return; setBusy(true); try { await f(); } finally { setBusy(false); } };
  const passedNames = lot ? room.players.filter(p => lot.passed.includes(p.userId)).map(p => p.nickname) : [];
  const myTeam = room.teams.find(t => t.captain === meId);
  const stealOn = room.settings.steal && me.captain && !!myTeam && !myTeam.stole;
  const deciders = room.teams.filter(t => !t.left && t.places > 0).length;
  const secs = lot ? Math.ceil(left / 1000) : 0;
  useEffect(() => { if (lot && secs > 0 && secs <= 3) sfx.tick(); }, [secs, lot?.id]);
  const going = lot && !sealedMode && lot.leader && secs > 0 && secs <= 3 ? ['', 'სამჯერ… 🔨', 'ორჯერ…', 'ერთხელ…'][secs] : null;
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '4px 12px 14px' }} data-testid="auc-auction">
      {stealOpen && <StealSheet room={room} onClose={() => setStealOpen(false)} />}
      {allyOpen && <TargetSheet testid="auc-ally-sheet" title="🤝 ალიანსი" hint="ორივე ერთად ყიდულობთ ამ ლოტს: ფასს ნახევრდებით (ვინც ბიდავს, ის იხდის ცენტს მეტს), მოთამაშე ორივე გუნდში ჩაითვლება და ერთ ადგილს დაიკავებს. ერთხელ შეგიძლია. მეორე 10 წამში უნდა დათანხმდეს." targets={me.allyTargets} onPick={id => ally(id)} onClose={() => setAllyOpen(false)} />}
      {giftOpen && <TargetSheet testid="auc-gift-sheet" title="🎁 აჩუქე ლოტი" hint={`სანამ ვინმე ბიდავს, ეს მოთამაშე უფასოდ გადაეცემა სხვა კაპიტანს — მაგრამ ის მის გუნდში ადგილს დაიკავებს. შენ ${room.giftFee} ქოინს იხდი. ერთხელ შეგიძლია. ძალა ხომ ფარულია… 😈`} targets={me.giftTargets} onPick={id => gift(id)} onClose={() => setGiftOpen(false)} />}
      {room.allyOffer && lot && (
        <Card tone="gold" style={{ padding: '10px 12px', textAlign: 'center' }}>
          <div data-testid="auc-ally-offer">
            {room.allyOffer.to === meId ? (<>
              <p className="font-display font-bold" style={{ fontSize: 14, margin: 0 }}>🤝 {room.allyOffer.fromName} გთავაზობს ამ ლოტის ერთად ყიდვას: ფასი ნახევრდება, მოთამაშე ორივეს გუნდში ჩაითვლება.</p>
              <div className="flex" style={{ gap: 8, marginTop: 8 }}>
                <button onClick={() => { void act(() => allyAnswer(true)); }} disabled={busy} data-testid="auc-ally-yes" className="font-display font-black flex-1 active:scale-95 transition-transform" style={{ height: 44, borderRadius: 12, color: '#2a1204', background: 'linear-gradient(135deg,#3ddc84,#34e0cf)' }}>✓ თანახმა ვარ</button>
                <button onClick={() => { void act(() => allyAnswer(false)); }} disabled={busy} data-testid="auc-ally-no" className="font-display font-bold flex-1 active:scale-95 transition-transform" style={{ height: 44, borderRadius: 12, color: C.ink, border: `1.5px solid ${C.line}` }}>✗ არა</button>
              </div>
            </>) : <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>🤝 {room.allyOffer.fromName} → {room.allyOffer.toName}: ალიანსის შეთავაზება… {room.allyOffer.from === meId ? 'პასუხს ელოდები' : ''}</p>}
          </div>
        </Card>
      )}
      {lot ? (
        <Card tone="gold" style={{ padding: '12px 12px', textAlign: 'center', ...(lot.hot ? { boxShadow: '0 0 0 2px rgba(255,93,108,.7), 0 0 22px rgba(255,93,108,.35)' } : {}) }}>
          <div data-testid="auc-lot" key={lot.id} style={{ animation: 'aucPop .45s ease-out' }}>
            <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>🔨 ლოტი #{lot.number} · {room.settings.market === 'scarce' ? `🎲 კიდევ ${room.lotsLeft} ლოტი` : `სიაში ${room.poolSize}`}{sealedMode ? ' · ✉️ კონვერტი' : ''}</p>
            <p className="font-display font-black" style={{ fontSize: lot.mystery ? 23 : 25, margin: '4px 0 6px', color: lot.mystery ? C.gold : '#fff', wordBreak: 'break-word' }} data-testid="auc-lot-name">{lot.name}</p>
            {lot.hot && <p className="font-display font-black" style={{ fontSize: 12.5, margin: '-2px 0 6px', color: C.red }} data-testid="auc-hot">🔥 ცხელი ლოტი — ბიდი მინიმუმ +2, საათი ორჯერ სწრაფია</p>}
            {lot.ally && <p className="font-display font-bold" style={{ fontSize: 12.5, margin: '-2px 0 6px', color: C.green }} data-testid="auc-ally-on">🤝 {lot.ally.aName} + {lot.ally.bName} ერთად ბიდავენ · ფასი შუაზე იყოფა</p>}
            {lot.potato && <p className="font-mono" style={{ fontSize: 12, margin: '-2px 0 6px', color: C.gold }} data-testid="auc-potato">🥔 ძალა საიდუმლოა: ან ოქროა, ან დამწვარი 😈 — ბოლოს გაიგებ</p>}
            {lot.mystery && <p className="font-mono" style={{ fontSize: 12, margin: '-2px 0 6px', color: C.mute }}>ვინ იქნება? ლეგენდაც შეიძლება და სუსტიც 😏</p>}
            {!lot.mystery && !lot.potato && (
              <p className="font-mono" style={{ fontSize: 12, margin: '-2px 0 6px', color: C.mute }} data-testid="auc-lot-market">
                {lot.market && lot.market.count > 0 ? `📊 საშუალოდ ${lot.market.avg}₾ · რეკორდი ${lot.market.max}₾ · ნაყიდია ${lot.market.count}-ჯერ` : '📊 ჯერ არავის უყიდია — პირველი ფასი შენ დაადე'}
              </p>
            )}
            {sealedMode ? (
              <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }} data-testid="auc-sealed-count">✉️ კონვერტები: {lot.sealedBy.length} / {deciders}</p>
            ) : (
              <div className="flex items-center justify-center" style={{ gap: 12 }}>
                <span className="font-display font-black" style={{ fontSize: 32, color: C.gold }} data-testid="auc-price">{lot.price}₾</span>
                <span className="font-mono" style={{ fontSize: 12, color: leading ? C.green : C.mute }}>{lot.leaderName ? (leading ? 'შენ იგებ!' : `${lot.leaderName} იგებს`) : 'ჯერ არავინ ბიდავს'}</span>
              </div>
            )}
            {going && <p key={going} className="font-display font-black" style={{ fontSize: 22, margin: '6px 0 0', color: C.red, animation: 'aucPop .4s ease-out' }} data-testid="auc-going">{going}</p>}
            <div style={{ marginTop: 8 }}><TimeBar left={left} total={lot.total} /></div>
            <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: left < 4000 ? C.red : C.mute }}>{fmtSecs(left)} წმ{passedNames.length ? ` · ✋ ${passedNames.join(', ')}` : ''}</p>
            {me.canVeto && canPlay && (
              <button onClick={() => { if (window.confirm('ვეტო ერთხელ შეგიძლია. მოვხსნა ეს ლოტი?')) void act(veto); }} disabled={busy} data-testid="auc-veto"
                className="font-display font-bold active:scale-95 transition-transform" style={{ marginTop: 8, padding: '6px 14px', borderRadius: 12, fontSize: 13, color: '#fff', background: 'rgba(255,93,108,.25)', border: '1px solid rgba(255,93,108,.6)' }}>🚫 ვეტო</button>
            )}
          </div>
        </Card>
      ) : sale ? (
        <Card tone="gold" style={{ padding: '14px 12px', textAlign: 'center' }}>
          <div data-testid="auc-sold" style={{ animation: 'aucPop .45s ease-out' }}>
            {sale.vetoedByName ? (<>
              <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.red }}>🚫 ვეტო!</p>
              <p className="font-display font-bold" style={{ fontSize: 15, margin: '4px 0 0' }}>{sale.vetoedByName}-მა მოხსნა: {sale.name}</p>
            </>) : sale.captainName ? (<>
              <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: C.gold }}><span style={{ display: 'inline-block', animation: 'aucGavel .5s ease-out' }}>🔨</span> გაიყიდა!</p>
              {sale.record && <p className="font-display font-black" style={{ fontSize: 15, margin: '4px 0 0', color: C.red, animation: 'aucPop .5s ease-out' }} data-testid="auc-record">🔥 ახალი რეკორდი!</p>}
              {sale.giftByName
                ? <p className="font-display font-bold" style={{ fontSize: 16, margin: '4px 0 0' }} data-testid="auc-gifted">🎁 {sale.giftByName}-მა აჩუქა: {sale.name} → {sale.captain === meId ? 'შენ' : sale.captainName}</p>
                : <p className="font-display font-bold" style={{ fontSize: 16, margin: '4px 0 0' }}>{sale.name} → {sale.captain === meId ? 'შენ' : <TableName userId={sale.captain} name={sale.captainName} />}{sale.allyName ? ` + ${sale.allyName} 🤝` : ''} · {sale.price}₾</p>}
            </>) : (<>
              <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.mute }}>🙅 არავინ იყიდა</p>
              <p className="font-display font-bold" style={{ fontSize: 15, margin: '4px 0 0' }}>{sale.name}</p>
            </>)}
            {sale.bids && sale.bids.length > 0 && (
              <div className="flex flex-wrap justify-center" style={{ gap: 6, marginTop: 8 }} data-testid="auc-envelopes">
                {sale.bids.map((b, i) => <span key={b.captainName} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 10, background: i === 0 ? 'rgba(255,210,74,.25)' : 'rgba(255,255,255,.08)' }}>✉️ {b.captainName}: {b.amount}₾</span>)}
              </div>
            )}
            <p className="font-mono" style={{ fontSize: 12, margin: '6px 0 0', color: C.mute }}>შემდეგი ლოტი…</p>
          </div>
        </Card>
      ) : <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute }}>შემდეგი ლოტი…</p>}

      {lot && <WhoDoes room={room} />}
      {me.captain ? (
        <Card style={{ padding: '10px 12px' }}>
          <div className="flex items-center" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>შენ:</span>
            <Coins n={me.coins} />
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>· ადგილი {me.places}{me.places > 0 ? ` · მაქს. ${me.maxBid}₾` : ''}</span>
          </div>
          {me.places === 0 ? <p className="font-mono" style={{ fontSize: 12.5, color: C.green, margin: '8px 0 0' }}>✅ შენი გუნდი მზადაა — ახლა უყურე, როგორ იხარჯებიან სხვები 😄</p>
            : !lot ? null
            : sealedMode ? (
              me.sealed !== null ? <p className="font-mono" style={{ fontSize: 12.5, color: C.green, margin: '8px 0 0' }} data-testid="auc-sealed-mine">✉️ ჩადებულია: {me.sealed}₾ — ელოდები, სანამ გაიხსნება…</p>
              : me.passed ? <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: '8px 0 0' }}>✋ დაპასე</p>
              : (
                <>
                  <div className="flex items-center justify-center" style={{ gap: 10, marginTop: 10 }}>
                    <button onClick={() => setAmount(a => Math.max(me.minBid, a - 1))} disabled={amount <= me.minBid} className="font-display font-black disabled:opacity-40" style={{ width: 46, height: 46, borderRadius: 23, fontSize: 22, border: `1.5px solid ${C.line}`, color: C.ink }} aria-label="ნაკლები">−</button>
                    <span className="font-display font-black" style={{ fontSize: 30, minWidth: 70, textAlign: 'center', color: C.gold }} data-testid="auc-amount">{amount}₾</span>
                    <button onClick={() => setAmount(a => Math.min(me.maxBid, a + 1))} disabled={amount >= me.maxBid} className="font-display font-black disabled:opacity-40" style={{ width: 46, height: 46, borderRadius: 23, fontSize: 22, border: `1.5px solid ${C.line}`, color: C.ink }} aria-label="მეტი">+</button>
                  </div>
                  <button onClick={() => { void act(() => bid(amount)); }} disabled={!me.canBid || !canPlay || busy} data-testid="auc-seal"
                    className="font-display font-black w-full active:scale-95 transition-transform disabled:opacity-40" style={{ marginTop: 10, height: 50, borderRadius: 14, fontSize: 16, color: '#2a1204', background: 'linear-gradient(135deg,#ffd24a,#ff9f1c)' }}>✉️ ჩადება {amount}₾</button>
                  <button onClick={() => { void act(pass); }} disabled={!me.canPass || !canPlay || busy} data-testid="auc-pass"
                    className="font-display font-bold w-full active:scale-95 transition-transform disabled:opacity-40" style={{ marginTop: 8, height: 44, borderRadius: 12, fontSize: 14, color: C.ink, background: 'transparent', border: `1.5px solid ${C.line}` }}>✋ პასი</button>
                </>
              )
            )
            : leading || (!!me.partner && lot?.leader === me.partner.id) ? <p className="font-mono" style={{ fontSize: 12.5, color: C.green, margin: '8px 0 0' }}>💰 {leading ? 'შენ ხარ' : 'თქვენ ხართ'} ყველაზე მაღალი — დაელოდე…</p>
            : (
              <>
                <div className="flex" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  {options.map((v, i) => (
                    <button key={v} onClick={() => { void act(() => bid(v)); }} disabled={!me.canBid || !canPlay || busy} data-testid={`auc-bid-${v}`}
                      className="font-display font-black active:scale-95 transition-transform disabled:opacity-40" style={{ flex: '1 1 0', minWidth: 64, height: 50, borderRadius: 14, fontSize: 16, color: '#2a1204', background: i === options.length - 1 && options.length > 1 && v === me.maxBid ? 'linear-gradient(135deg,#ff8a5c,#ff5d6c)' : 'linear-gradient(135deg,#ffd24a,#ff9f1c)' }}>
                      {i === options.length - 1 && options.length > 1 && v === me.maxBid ? `ვა-ბანკ ${v}₾` : `${v}₾`}
                    </button>
                  ))}
                </div>
                {options.length === 0 && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: '8px 0 0' }}>ამ ლოტზე ვეღარ ბიდავ — ქოინები ცარიელი ადგილებისთვის უნდა დაიტოვო.</p>}
                <button onClick={() => { void act(pass); }} disabled={!me.canPass || !canPlay || busy} data-testid="auc-pass"
                  className="font-display font-bold w-full active:scale-95 transition-transform disabled:opacity-40" style={{ marginTop: 8, height: 44, borderRadius: 12, fontSize: 14, color: C.ink, background: 'transparent', border: `1.5px solid ${C.line}` }}>
                  {me.passed ? '✋ დაპასე' : '✋ პასი'}
                </button>
              </>
            )}
          {canPlay && lot && (me.canTimeout || me.canAlly || me.canGift) && (
            <div className="flex" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {me.canTimeout && <button onClick={() => { void act(timeout); }} disabled={busy} data-testid="auc-timeout" className="font-display font-bold flex-1 active:scale-95 transition-transform" style={{ minWidth: 96, height: 44, borderRadius: 12, fontSize: 13, color: C.ink, border: `1px solid ${C.line}`, background: 'rgba(255,255,255,.06)' }}>⏱ +{room.timeoutSecs} წმ</button>}
              {me.canAlly && <button onClick={() => setAllyOpen(true)} data-testid="auc-ally-open" className="font-display font-bold flex-1 active:scale-95 transition-transform" style={{ minWidth: 96, height: 44, borderRadius: 12, fontSize: 13, color: '#fff', border: '1px solid rgba(61,220,132,.6)', background: 'rgba(61,220,132,.16)' }}>🤝 ალიანსი</button>}
              {me.canGift && <button onClick={() => setGiftOpen(true)} data-testid="auc-gift-open" className="font-display font-bold flex-1 active:scale-95 transition-transform" style={{ minWidth: 96, height: 44, borderRadius: 12, fontSize: 13, color: '#fff', border: '1px solid rgba(255,138,92,.6)', background: 'rgba(255,138,92,.16)' }}>🎁 აჩუქე</button>}
            </div>
          )}
          {me.partner && lot && <p className="font-mono" style={{ fontSize: 12, color: C.green, margin: '8px 0 0' }}>🤝 {me.partner.name}-თან ერთად ბიდავ — მაქს. {me.maxBid}₾ (ფასი შუაზე იყოფა)</p>}
          {stealOn && me.places > 0 && canPlay && (
            <button onClick={() => setStealOpen(true)} data-testid="auc-steal-open"
              className="font-display font-bold w-full active:scale-95 transition-transform" style={{ marginTop: 8, height: 44, borderRadius: 12, fontSize: 13.5, color: '#fff', background: me.canSteal ? 'rgba(165,139,255,.3)' : 'transparent', border: '1px solid rgba(165,139,255,.6)', opacity: me.canSteal ? 1 : 0.5 }}>🦹 ქურდობა {me.canSteal ? '' : '(ჯერ შეუძლებელია)'}</button>
          )}
        </Card>
      ) : (
        <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>👀 ბიდავენ კაპიტნები. შენ უყურებ.</p>
      )}
      <Label>გუნდები</Label>
      <Teams teams={room.teams} meId={meId} />
    </div>
  );
}

/** 🗳 The people decide: a card for each team, one tap to vote for it (the ballots are secret until the vote closes). */
function Vote({ room, stateAt, meId, isHost }: { room: AucState; stateAt: number; meId: string; isHost: boolean }) {
  const v = room.vote;
  const left = useLeft(room.left, stateAt);
  const [busy, setBusy] = useState(false);
  if (!v) return null;
  const pick = async (id: string) => { if (busy || !v.canVote) return; setBusy(true); try { await useAucStore.getState().vote(id); } finally { setBusy(false); } };
  const face = (id: string) => room.players.find(p => p.userId === id);
  return (
    <div className="flex flex-col" style={{ padding: '10px 12px', gap: 8 }} data-testid="auc-vote">
      <div className="text-center">
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.gold }}>{v.round === 2 ? '🔁 ფრეა! გადამწყვეტი ტური' : '🗳 ვინ მოიგო?'}</p>
        <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '3px 0 0' }}>{v.canVote ? 'აირჩიე გუნდი — შეგიძლია შეცვალო, სანამ ხმის მიცემა არ დაიხურება.' : 'შენ მაყურებელი ხარ — ხმას მოთამაშეები აძლევენ.'}</p>
        <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0' }} data-testid="auc-vote-count">{v.voted}/{v.total} გასცა ხმა · <b style={{ color: C.gold }}>{fmtSecs(left)}</b></p>
        <div style={{ marginTop: 6 }}><TimeBar left={left} total={v.round === 2 ? 20_000 : 45_000} /></div>
      </div>
      {v.candidates.map(id => {
        const t = room.teams.find(x => x.captain === id);
        if (!t) return null;
        const f = face(id);
        const mine = v.mine === id;
        return (
          <button key={id} onClick={() => { void pick(id); }} disabled={!v.canVote || busy} data-testid={`auc-vote-team-${id}`} aria-pressed={mine}
            className="text-left active:scale-[.98] transition-transform" style={{ borderRadius: 16, padding: 0, background: 'none', opacity: v.canVote ? 1 : 0.8 }}>
            <Card tone={mine ? 'gold' : t.captain === meId ? 'me' : undefined} style={{ padding: '8px 10px', border: mine ? `2px solid ${C.gold}` : undefined }}>
              <div className="flex items-center" style={{ gap: 8 }}>
                {f && <PlayerAvatar name={f.nickname} avatar={f.avatar} avatarUrl={f.avatarUrl} frame={f.frame} size={32} />}
                <span className="font-display font-bold truncate" style={{ fontSize: 14.5 }}>👑 <TableName userId={t.captain} name={t.captainName} />{t.captain === meId ? ' · შენი გუნდი' : ''}</span>
                <span className="flex-1" />
                <span className="font-display font-black" style={{ fontSize: 13, color: mine ? C.gold : C.mute }}>{mine ? '✓ შენი ხმა' : 'ხმა'}</span>
              </div>
              <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6 }}>
                {t.members.map(m => <span key={m.id} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 10, background: 'rgba(255,210,74,.14)', border: '1px solid rgba(255,210,74,.35)' }}>{m.name}</span>)}
              </div>
            </Card>
          </button>
        );
      })}
      {isHost && <BigButton tone="ghost" small onClick={() => { void useAucStore.getState().endVote(); }}>⏹ კენჭისყრის დასრულება</BigButton>}
    </div>
  );
}

function Reveal({ room, meId }: { room: AucState; meId: string }) {
  return (
    <div className="flex flex-col items-center text-center" style={{ padding: '16px 12px', gap: 12 }} data-testid="auc-reveal">
      <div style={{ fontSize: 54, animation: 'aucSpin .5s ease-in-out infinite' }}>🥁</div>
      <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: C.gold }}><Pulse>ძალა ითვლება…</Pulse></p>
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ვისი სამეული უფრო ძლიერია?</p>
      <div style={{ width: '100%' }}><Teams teams={room.teams} meId={meId} /></div>
    </div>
  );
}

/** The places, from the last up to the first, one at a time. No numbers of strength — only who came where. */
function Results({ room, meId, isHost, spectator, onRematch, onExit }: { room: AucState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onExit: () => void }) {
  const fin = room.final;
  const n = fin?.teams.length ?? 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!fin) return;
    setShown(0);
    const t = setInterval(() => setShown(s => { if (s >= n) { clearInterval(t); return s; } return s + 1; }), 650);
    return () => clearInterval(t);
  }, [room.id, n, !!fin]);
  const all = n > 0 && shown >= n;
  useEffect(() => { if (all) sfx.fanfare(); }, [all]);
  if (!fin) return null;
  const winnerNames = fin.winners.map(w => fin.teams.find(t => t.captain === w)?.captainName).filter(Boolean) as string[];
  const iWon = fin.winners.includes(meId);
  const bought = fin.teams.flatMap(t => t.members.map(m => ({ ...m, captainName: t.captainName })));
  const dearest = [...bought].sort((a, b) => b.price - a.price)[0];
  const thrifty = [...fin.teams].sort((a, b) => a.spent - b.spent)[0];
  const cards = (<>
      {/* the last place first, the winner last */}
      {[...fin.teams].reverse().slice(0, shown).reverse().map(t => (
        <Card key={t.captain} tone={t.captain === meId ? 'me' : t.place === 1 ? 'gold' : undefined} style={{ padding: '8px 10px' }}>
          <div data-testid={`auc-place-${t.place}`} style={{ animation: 'aucIn .45s ease-out' }}>
            <div className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-black" style={{ fontSize: t.place <= 3 ? 22 : 16, width: 30, textAlign: 'center', color: t.place === 1 ? C.gold : C.mute }}>{MEDAL[t.place - 1] ?? t.place}</span>
              <span className="font-display font-bold truncate" style={{ fontSize: 15 }}><TableName userId={t.captain} name={t.captainName} />{t.captain === meId ? ' · შენ' : ''}</span>
              <span className="flex-1" />
              <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>დახარჯა {t.spent}₾</span>
              {fin.rounds && <span className="font-display font-black" style={{ fontSize: 16, color: C.gold, marginLeft: 6 }} data-testid={`auc-votes-${t.captain}`}>{fin.rounds.map(r => r.counts[t.captain]).filter(x => x !== undefined).join(' → ')} 🗳</span>}
              {t.power !== null && <span className="font-display font-black" style={{ fontSize: 18, color: C.gold, marginLeft: 6 }} data-testid={`auc-power-${t.place}`}>{t.power}💪</span>}
            </div>
            {t.bonus !== null && t.bonus > 0 && <p className="font-mono" style={{ fontSize: 12, color: C.gold, margin: '2px 0 0', paddingLeft: 38 }}>💰 ნაშთი {t.left}₾ → +{t.bonus} ძალა</p>}
            <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6, paddingLeft: 38 }}>
              {t.members.map(m => <span key={m.name} data-potato={m.potato} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 10, background: m.potato === 'burnt' ? 'rgba(255,93,108,.18)' : 'rgba(255,210,74,.14)', border: `1px solid ${m.potato === 'burnt' ? C.red : m.fate === 'up' || m.potato === 'gold' ? C.green : m.fate === 'down' ? C.red : 'rgba(255,210,74,.35)'}` }}>{m.stolen ? '🦹 ' : ''}{m.shared ? '🤝 ' : ''}{m.name} · {m.price === 0 ? '🎁' : `${m.price}₾`}{m.fate ? (m.fate === 'up' ? ' 🎰⬆️' : ' 🎰⬇️') : ''}{m.potato === 'gold' ? ' 🏆 ოქრო!' : m.potato === 'burnt' ? ' 💥 დამწვარი!' : ''}</span>)}
            </div>
          </div>
        </Card>
      ))}
      {all && room.settings.fate && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>🎰 ბედმა თითო გუნდში ერთ მოთამაშეს ძალა შეუცვალა (⬆️ +1 / ⬇️ −1)</p>}
  </>);
  const highlights = [dearest && dearest.price > 0 && { icon: '💸', label: `ყველაზე ძვირი ${dearest.name} ${dearest.price}₾`, who: dearest.captainName }, thrifty && { icon: '🪙', label: 'ყველაზე მომჭირნე', who: thrifty.captainName }].filter(Boolean) as Array<{ icon: string; label: string; who: string }>;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="auc-results">
      {all && <Confetti />}
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        {all ? (
          <div data-testid="auc-winner" style={{ animation: 'aucPop .5s ease-out' }}>
            <div style={{ fontSize: 44, animation: 'aucSpin 3s ease-in-out infinite' }}>🏆</div>
            <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: C.gold }}>{fin.draw ? `🤝 ფრე! ${winnerNames.join(' & ')}` : iWon ? 'შენ მოიგე! 🎉' : `${winnerNames.join(' & ')} ${winnerNames.length > 1 ? 'იგებენ' : 'იგებს'}!`}</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{room.settings.people ? '🗳 ხალხმა გადაწყვიტა' : room.settings.reveal === 'places' ? 'ყველაზე ძლიერი გუნდი აიწყო 💪 ძალის ციფრები საიდუმლოა 🤫' : 'ყველაზე ძლიერი გუნდი აიწყო 💪'}</p>
          </div>
        ) : (
          <div><div style={{ fontSize: 40, animation: 'aucSpin .5s ease-in-out infinite' }}>🥁</div><p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: C.gold }}>ადგილები…</p></div>
        )}
      </Card>
      {all
        ? <GameResults title="მაფიის აუქციონი" accent={ACCENT} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onExit={onExit} shareTitle="აუქციონის შედეგი · voidmafia.one" highlights={highlights}
          rows={fin.teams.map(t => { const pl = room.players.find(x => x.userId === t.captain); return { userId: t.captain, name: t.captainName, avatar: pl?.avatar, avatarUrl: pl?.avatarUrl, frame: pl?.frame, place: t.place, extra: `დახარჯა ${t.spent}₾` }; })} more={cards} />
        : cards}
    </div>
  );
}

/** 🔨 The room's sounds, from what changes in the state: a bid, an envelope, a sale, a record, a veto, a theft, the drum roll. */
function useAucSounds(room: AucState | null): void {
  const prev = useRef<AucState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = room;
    if (!room || !p || p.id !== room.id) return;
    const lot = room.lot, plot = p.lot;
    if (lot && plot && lot.id === plot.id) {
      if (lot.price > plot.price) sfx.bid();
      if (lot.sealedBy.length > plot.sealedBy.length) sfx.envelope();
    }
    const sale = room.lastSale;
    if (sale && !p.lastSale) {
      if (sale.vetoedByName) sfx.veto();
      else if (sale.bids && sale.bids.length) { sfx.envelope(); window.setTimeout(() => (sale.captainName ? sfx.gavel() : sfx.unsold()), 260); }
      else if (sale.captainName) sfx.gavel(); else sfx.unsold();
      if (sale.record) window.setTimeout(() => sfx.record(), 380);
    }
    if (room.news && room.news.id !== p.news?.id && room.news.kind === 'steal') sfx.steal();
    if (room.phase === 'reveal' && p.phase !== 'reveal') sfx.drum();
  }, [room]);
}

function MuteButton() {
  const [m, setM] = useState(isMuted());
  useEffect(() => onMuted(setM), []);
  return (
    <button onClick={() => setMuted(!m)} aria-label={m ? 'ხმის ჩართვა' : 'ხმის გამორთვა'} data-testid="auc-mute"
      style={{ width: 44, height: 44, borderRadius: 18, fontSize: 17, border: `1px solid ${C.line}`, background: 'rgba(255,255,255,0.06)', flexShrink: 0 }}>{m ? '🔇' : '🔊'}</button>
  );
}

/** 🎉 Paper falling on the winner. */
function Confetti() {
  const bits = useMemo(() => Array.from({ length: 44 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.9, dur: 2.2 + Math.random() * 1.6, size: 6 + Math.random() * 6,
    color: ['#ffd24a', '#ff8a5c', '#34e0cf', '#ff5d6c', '#a58bff', '#3ddc84'][i % 6], spin: Math.random() * 720 - 360,
  })), []);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden" style={{ zIndex: 740 }} data-testid="auc-confetti">
      {bits.map((b, i) => <span key={i} style={{ position: 'absolute', top: -20, left: `${b.left}%`, width: b.size, height: b.size * 0.6, background: b.color, borderRadius: 2, animation: `aucFall ${b.dur}s ${b.delay}s ease-in forwards`, ['--spin' as any]: `${b.spin}deg` }} />)}
      <style>{'@keyframes aucFall{0%{transform:translateY(0) rotate(0)}100%{transform:translateY(110vh) rotate(var(--spin))}}'}</style>
    </div>
  );
}

/** ⛔ Ends the match that is going on — after a yes / no. */
function AbortAsk({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="fixed inset-0 z-[770] flex items-center justify-center" style={{ background: 'rgba(0,0,0,.6)', padding: 20 }} onClick={onNo}>
      <div className="w-full" style={{ maxWidth: 360, background: '#0f2a1e', borderRadius: 18, padding: 18, border: `1px solid ${C.line}` }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" data-testid="auc-abort-ask">
        <p className="font-display font-black" style={{ fontSize: 18, margin: '0 0 6px', color: C.gold }}>⛔ დავასრულოთ თამაში?</p>
        <p className="font-mono" style={{ fontSize: 12.5, margin: '0 0 14px', color: C.ink, lineHeight: 1.5 }}>ამ აუქციონს გავწყვეტთ: შედეგი არ შეინახება და ყველა ლობიში დაბრუნდება. შემდეგ ისევ შეგიძლია დაიწყო.</p>
        <div className="flex" style={{ gap: 8 }}>
          <button onClick={onYes} data-testid="auc-abort-yes" className="font-display font-black flex-1 active:scale-95 transition-transform" style={{ height: 46, borderRadius: 12, color: '#fff', background: 'linear-gradient(135deg,#ff5d6c,#ff8a5c)' }}>კი</button>
          <button onClick={onNo} data-testid="auc-abort-no" className="font-display font-bold flex-1 active:scale-95 transition-transform" style={{ height: 46, borderRadius: 12, color: C.ink, border: `1.5px solid ${C.line}` }}>არა</button>
        </div>
      </div>
    </div>
  );
}

/**
 * 💬 The room's talk: lines from players and watchers float up for a few seconds; a 💬 button opens the box to write one.
 * The host (and the staff) can silence somebody with the 🔇 beside their line.
 */
function ChatDock({ chat, canModerate, meId, hostId }: { chat: AucChatLine[]; canModerate: boolean; meId: string; hostId: string }) {
  const { say, mute } = useAucStore.getState();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  useTick(1000);
  const now = Date.now();
  const recent = chat.filter(l => now - l.at < 10000).slice(-3); // a line shows for 10 s, then it is gone
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    const bad = await say(t);
    setNote(bad);
    if (bad) window.setTimeout(() => setNote(null), 2500);
  };
  return (
    <>
      <div className="fixed pointer-events-none flex flex-col" style={{ left: 10, right: 60, bottom: `calc(env(safe-area-inset-bottom, 0px) + ${open ? 62 : 14}px)`, gap: 4, zIndex: 745, alignItems: 'flex-start' }} data-testid="auc-chat-feed">
        {recent.map(l => (
          <div key={l.n} className="flex items-center" style={{ gap: 6, maxWidth: '100%', padding: '5px 10px', borderRadius: 14, fontSize: 12.5, background: 'rgba(10,31,22,0.92)', border: `1px solid ${l.watcher ? 'rgba(165,139,255,.5)' : C.line}`, animation: 'aucIn .3s ease-out', pointerEvents: 'auto' }}>
            <span className="font-display font-bold" style={{ color: l.watcher ? '#a58bff' : C.gold, flexShrink: 0 }}>{l.watcher ? '👁 ' : ''}<TableName userId={l.u} name={l.name} />:</span>
            <span className="font-mono" style={{ color: C.ink, wordBreak: 'break-word' }} data-testid="auc-chat-line">{l.text}</span>
            {canModerate && l.u !== meId && l.u !== hostId && (
              <button onClick={() => { if (window.confirm(`გავაჩუმო ${l.name}?`)) void mute(l.u, true); }} aria-label={`გაჩუმება ${l.name}`} style={{ fontSize: 12, flexShrink: 0 }}>🔇</button>
            )}
          </div>
        ))}
      </div>
      <div className="fixed flex items-center" style={{ left: 10, right: 10, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)', gap: 6, zIndex: 746, pointerEvents: 'none', justifyContent: open ? 'stretch' : 'flex-end' }}>
        {open ? (
          <div className="flex items-center flex-1" style={{ gap: 6, pointerEvents: 'auto', maxWidth: 460, margin: '0 auto' }}>
            <input value={text} onChange={e => setText(e.target.value.slice(0, 90))} onKeyDown={e => { if (e.key === 'Enter') void send(); }} autoFocus onBlur={e => { const to = e.relatedTarget as HTMLElement | null; if (!text.trim() && !to?.closest?.('[data-testid^="auc-chat-"]')) window.setTimeout(() => setOpen(false), 150); }} placeholder={note ?? 'დაწერე ყველასთვის…'} data-testid="auc-chat-input" maxLength={90}
              style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 21, padding: '0 14px', fontSize: 14, color: '#fff', background: 'rgba(10,31,22,0.96)', border: `1.5px solid ${note ? C.red : C.line}`, outline: 'none' }} />
            <button onClick={() => { void send(); }} disabled={!text.trim()} data-testid="auc-chat-send" aria-label="გაგზავნა" className="font-display font-black" style={{ width: 44, height: 44, borderRadius: 21, color: '#2a1204', background: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', opacity: text.trim() ? 1 : 0.5 }}>➤</button>
            <button onClick={() => setOpen(false)} aria-label="ჩატის დახურვა" data-testid="auc-chat-close" style={{ height: 44, padding: '0 12px', borderRadius: 21, color: '#fff', fontSize: 12.5, whiteSpace: 'nowrap', background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.3)' }} className="font-display font-bold">▾ დახურვა</button>
          </div>
        ) : (
          <button onClick={() => setOpen(true)} data-testid="auc-chat-open" aria-label="ჩატი" style={{ pointerEvents: 'auto', width: 46, height: 46, borderRadius: 23, fontSize: 20, background: 'rgba(10,31,22,0.94)', border: `1.5px solid ${C.line}`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }}>💬</button>
        )}
      </div>
    </>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useAucStore(s => s.room);
  const stateAt = useAucStore(s => s.stateAt);
  const emotes = useAucStore(s => s.emotes);
  const chat = useAucStore(s => s.chat);
  const nudgedBy = useAucStore(s => s.nudgedBy);
  const error = useAucStore(s => s.error);
  const { leaveRoom, start, rematch, emote, clearError, nudge, kick, transferHost, poolInfo, abort } = useAucStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [abortAsk, setAbortAsk] = useState(false);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [poolSize, setPoolSize] = useState<number | null>(null);

  useAucSounds(room);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `auc_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'lobby') void poolInfo().then(n => { if (n !== null) setPoolSize(n); }); }, [status, poolInfo]);
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  // an error from a bid fades by itself
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => emote(e);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : room.lot ? `🔨 ${room.lot.name} · ${room.lot.price}₾` : '● აუქციონი მიდის');
    return (
      <RoomPill icon="💰" status={text} tone={TONE} label="აუქციონთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      <RoomGuide game="auc" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: canPlay }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {abortAsk && <AbortAsk onYes={() => { setAbortAsk(false); void abort(); }} onNo={() => setAbortAsk(false)} />}
      <ChatDock chat={chat} canModerate={room.canModerate} meId={meId} hostId={room.hostId} />
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );

  if (room.status === 'lobby') {
    return withExit(
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<><MuteButton />{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} waiting={!!room?.amWaiting} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} copied={copied} setCopied={setCopied} start={() => { void start(); }} error={error} clearError={clearError} poolSize={poolSize} onPick={pickPlayer}
            onHandOver={p => { if (window.confirm(`ჰოსტობა გადავცე ${p.nickname}-ს? 👑`)) void transferHost(p.userId); }} />
          <div style={{ height: 60 }} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub="მაფიის აუქციონი" onClose={() => setExit(true)} back="door" right={<><MuteButton />{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void rematch(); }} onExit={() => setExit(true)} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            <div style={{ height: 50 }} />
          </div>
        </div>
      </Shell>,
    );
  }

  const title = room.phase === 'intro' ? 'კაპიტნები' : room.phase === 'auction' ? 'აუქციონი' : room.phase === 'handout' ? 'ნაწილდება' : room.phase === 'vote' ? 'ხმის მიცემა' : 'ძალა ითვლება';
  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="auc-round">
      <div className="flex items-center flex-shrink-0 flex-wrap" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        {isHost && !amSpectator && (
          <button onClick={() => setAbortAsk(true)} aria-label="თამაშის დასრულება" data-testid="auc-abort" className="font-display font-black active:scale-90 transition-transform" style={{ flexShrink: 0, height: 44, padding: '0 10px', borderRadius: 18, fontSize: 12.5, color: '#fff', background: 'rgba(255,93,108,.25)', border: '1px solid rgba(255,93,108,.65)' }}>⛔ დასრულება</button>
        )}
        <div className="flex-1 min-w-[6rem] text-center">
          <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff' }} data-testid="auc-title">💰 {title}</p>
        </div>
        <MuteButton />
        {eye}
      </div>
      {voiceBar}
      <Faces room={room} emotes={emotes} meId={meId} onPick={pickPlayer} />
      <NewsBanner room={room} />
      {error && room.phase === 'auction' && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'intro' && <Intro room={room} stateAt={stateAt} />}
        {room.phase === 'auction' && <Auction room={room} stateAt={stateAt} canPlay={canPlay} meId={meId} />}
        {room.phase === 'handout' && (
          <div className="flex flex-col items-center text-center" style={{ padding: 16, gap: 10 }} data-testid="auc-handout">
            <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }}>🎁 ცარიელ ადგილებზე უფასოდ ნაწილდება</p>
            {room.handedOut.map(h => <p key={h.name} className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{h.name} → {h.captainName}</p>)}
            <div style={{ width: '100%' }}><Teams teams={room.teams} meId={meId} /></div>
          </div>
        )}
        {room.phase === 'reveal' && <Reveal room={room} meId={meId} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} meId={meId} isHost={isHost} />}
        {canPlay && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={shout} /></div>}
        <div style={{ height: 64 }} />
      </div>
    </div>,
  );
}
