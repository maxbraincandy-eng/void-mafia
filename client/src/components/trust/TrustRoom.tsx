import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/kit';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useTrustStore, myId, isWatching, type EmoteEntry } from '@/store/trustStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName, AddBotButton, BotRemove, BotLine } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { sfx } from '@/components/auction/aucSound';
import type { TrustState, Choice, TrustSettings } from '@/types/trust';
import { ACCENT, RED, C, TimeBar, fmtSecs, useLeft, useTick } from './trustUi';

/**
 * ნდობა თუ ღალატი — the room: the lobby with the host's settings, the rounds (a partner, the talk, the secret choice),
 * the envelopes opened together, the scores, and the results with their awards. Watchers see the same and cannot choose.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '🤝', '🗡', '😇', '😈', '💔', '🤡'] as const;
const MEDAL = ['🥇', '🥈', '🥉'];
const KF = '@keyframes trShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}@keyframes trPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}@keyframes trFlip{0%{transform:rotateY(90deg)}100%{transform:rotateY(0)}}@keyframes trShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}';

const trustLabel = (t: number | null) => (t === null ? '—' : `${t}%`);
const CHOICE = { split: { icon: '🤝', word: 'გაყოფა', color: ACCENT }, steal: { icon: '🗡', word: 'მოპარვა', color: RED } } as const;

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(16,19,31,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 44, height: 44, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
      </div>
    </div>
  );
}

function Faces({ room, emotes, meId, onPick }: { room: TrustState; emotes: EmoteEntry[]; meId: string; onPick: (p: TrustState['players'][number]) => void }) {
  useTick(1000);
  const now = Date.now();
  const done = new Set(room.pairs.flatMap(p => [p.aDone ? p.a : '', p.bDone ? p.b : '']).filter(Boolean));
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6, padding: '2px 8px 4px' }} data-testid="trust-faces">
      {room.players.filter(p => !p.left).map(p => {
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="relative flex flex-col items-center" style={{ width: 52, opacity: p.connected ? 1 : 0.4 }}>
            <span className="relative">
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              {done.has(p.userId) && room.phase !== 'reveal' && <span aria-hidden className="absolute" style={{ right: -6, top: -8, fontSize: 13 }}>✉️</span>}
              {room.rest === p.userId && <span aria-hidden className="absolute" style={{ right: -6, top: -8, fontSize: 13 }}>😴</span>}
            </span>
            <span className="font-mono truncate" style={{ fontSize: 12, maxWidth: 52, color: p.userId === meId ? ACCENT : C.mute }}><TableName userId={p.userId} name={p.nickname} /></span>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'trShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </button>
        );
      })}
      <style>{KF}</style>
    </div>
  );
}

/** The scores, and (if the host allowed it) how often each has trusted. */
function Table({ room, meId }: { room: TrustState; meId: string }) {
  return (
    <div className="flex flex-col" style={{ gap: 4 }} data-testid="trust-table">
      {room.table.map((r, i) => (
        <div key={r.id} className="flex items-center" style={{ gap: 8, padding: '6px 10px', borderRadius: 12, background: r.id === meId ? 'rgba(52,224,207,0.14)' : 'rgba(255,255,255,0.06)', opacity: r.left ? 0.5 : 1 }}>
          <span className="font-display font-black" style={{ width: 20, textAlign: 'center', fontSize: 13, color: C.mute }}>{i + 1}</span>
          <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 13.5 }}><TableName userId={r.id} name={r.name} />{r.id === meId ? ' · შენ' : ''}</span>
          {room.settings.reputation && <span className="font-mono" style={{ fontSize: 12, color: r.trust === null ? C.mute : r.trust >= 60 ? ACCENT : r.trust <= 40 ? RED : C.gold }}>🤝 {trustLabel(r.trust)}</span>}
          <span className="font-display font-black" style={{ fontSize: 16, color: C.gold, minWidth: 34, textAlign: 'right' }}>{r.points}</span>
        </div>
      ))}
    </div>
  );
}

const ROWS: Array<{ key: keyof TrustSettings; title: string; opts: Array<{ v: any; label: string }> }> = [
  { key: 'rounds', title: 'რაუნდები', opts: [{ v: 5, label: '5' }, { v: 7, label: '7' }, { v: 10, label: '10' }] },
  { key: 'talk', title: 'საუბრის დრო', opts: [{ v: 20, label: '20 წმ' }, { v: 30, label: '30 წმ' }, { v: 45, label: '45 წმ' }] },
  { key: 'reputation', title: 'ნდობის % თამაშისას', opts: [{ v: true, label: '👁 ჩანს' }, { v: false, label: '🙈 დამალულია' }] },
];

function Settings({ room, isHost }: { room: TrustState; isHost: boolean }) {
  const { setSettings } = useTrustStore.getState();
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="trust-settings">
        <Label><span className="inline-flex items-center" style={{ gap: 6 }}><Icon name="settings" size={14} />{isHost ? 'პარამეტრები (შენ ირჩევ)' : 'ჰოსტის პარამეტრები'}</span></Label>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {ROWS.map(r => (
            <div key={r.key}>
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{r.title}</p>
              <div className="flex flex-wrap" style={{ gap: 6 }}>
                {r.opts.map(o => {
                  const on = room.settings[r.key] === o.v;
                  return (
                    <button key={String(o.v)} disabled={!isHost} aria-pressed={on} data-testid={`trust-set-${r.key}-${o.v}`} onClick={() => { void setSettings({ [r.key]: o.v } as Partial<TrustSettings>); }}
                      className="font-display font-bold active:scale-95 transition-transform" style={{ minHeight: 44, minWidth: 44, padding: '6px 14px', borderRadius: 12, fontSize: 13, color: on ? '#04201d' : C.ink, background: on ? `linear-gradient(135deg,${ACCENT},#22c55e)` : 'rgba(255,255,255,0.06)', border: `1px solid ${on ? 'transparent' : C.line}`, opacity: !isHost && !on ? 0.5 : 1 }}>{o.label}</button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

function Rules() {
  return (
    <Card style={{ padding: '10px 12px' }}>
      <Label>როგორ ვთამაშობთ</Label>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.55, margin: 0, color: C.ink }}>
        ყოველ რაუნდში წყვილდებით და გაქვთ ქოთანი. ჯერ ილაპარაკეთ, მერე ფარულად აირჩიე: <b style={{ color: ACCENT }}>🤝 გაყოფა</b> ან <b style={{ color: RED }}>🗡 მოპარვა</b>.<br />
        🤝+🤝 — ნახევარ-ნახევარი · 🗡+🤝 — ყველაფერი მპარავს · 🗡+🗡 — არავის არაფერი.<br />
        ქოთანი ყოველ რაუნდში იზრდება, ბოლო რაუნდი ორმაგია. ვისაც მეტი აქვს ბოლოს — იგებს.
      </p>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError }: { room: TrustState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void }) {
  const [copied, setCopied] = useState(false);
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="trust-room-code" style={{ fontSize: 34, letterSpacing: 10, color: ACCENT }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="trust" code={room.code} /></div>}
      <Rules />
      <Settings room={room} isHost={isHost && !amSpectator} />
      <div className="flex flex-col" style={{ gap: 6 }}>
        {isHost && !amSpectator && free > 0 && <div className="flex justify-center"><AddBotButton onAdd={() => useTrustStore.getState().addBot()} accent={ACCENT} testId="trust-add-bot" /></div>}
        {room.players.map(p => (
          <Card key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 12, color: ACCENT }}> · შენ</span> : null}</p>
              {isHost && p.bot && !amSpectator && <BotRemove onRemove={() => useTrustStore.getState().removeBot(p.userId)} testId="trust-remove-bot" />}
            </div>
          </Card>
        ))}
        <BotLine players={room.players} />
        <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · მინიმუმ 2 · კენტზე ერთი რიგრიგობით ისვენებს</p>
      </div>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="aqua" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>🤝 თამაშის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
    </div>
  );
}

/** A round: my partner, the talk, the secret choice (changeable until it is opened), and the other pairs. */
function Round({ room, stateAt, canPlay, meId }: { room: TrustState; stateAt: number; canPlay: boolean; meId: string }) {
  const left = useLeft(room.left, stateAt);
  const { choose } = useTrustStore.getState();
  const me = room.me;
  const partnerRow = room.table.find(r => r.id === me.partner);
  const total = room.phase === 'talk' ? room.settings.talk * 1000 : 10_000;
  const secs = Math.ceil(left / 1000);
  useEffect(() => { if (room.phase === 'choose' && secs > 0 && secs <= 3) sfx.tick(); }, [secs, room.phase]);
  const pick = (c: Choice) => { if (canPlay) { void choose(c); sfx.envelope(); } };
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '4px 12px 14px' }} data-testid="trust-round">
      <Card tone="gold" style={{ textAlign: 'center', padding: '10px 12px' }}>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>რაუნდი {room.round} / {room.rounds}{room.round === room.rounds ? ' · ⚡ ორმაგი!' : ''}</p>
        <p className="font-display font-black" style={{ fontSize: 30, margin: '2px 0', color: C.gold }} data-testid="trust-pot">💰 {room.pot}</p>
        <p className="font-display font-bold" style={{ fontSize: 14, margin: 0, color: room.phase === 'choose' ? RED : ACCENT }}>{room.pairs.length > 0 && room.pairs.every(p => p.aDone && p.bDone) ? '✉️ ყველამ აირჩია — კონვერტები იხსნება…' : room.phase === 'talk' ? '🎙 ილაპარაკეთ — დაარწმუნეთ ერთმანეთი!' : '⏳ ბოლო წამები — აირჩიე!'}</p>
        <div style={{ marginTop: 8 }}><TimeBar left={left} total={total} hot={room.phase === 'choose'} /></div>
        <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: C.mute }}>{fmtSecs(left)} წმ</p>
      </Card>

      {me.resting ? (
        <Card style={{ textAlign: 'center', padding: '14px 12px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 15 }} data-testid="trust-resting">😴 ამ რაუნდში ისვენებ — უყურე და ჩაერიე საუბარში</p></Card>
      ) : me.partner ? (
        <Card style={{ padding: '12px 12px' }}>
          <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>შენი წყვილი</p>
          <p className="font-display font-black text-center" style={{ fontSize: 22, margin: '2px 0 0' }} data-testid="trust-partner"><TableName userId={me.partner} name={me.partnerName} /></p>
          <p className="font-mono text-center" style={{ fontSize: 12, margin: '2px 0 0', color: C.mute }}>
            {room.settings.reputation && partnerRow ? `ნდობა ${trustLabel(partnerRow.trust)} · ` : ''}{me.partnerDone ? '✉️ უკვე აირჩია' : '🤔 ჯერ ფიქრობს…'}
          </p>
          {canPlay && (
            <div className="flex" style={{ gap: 10, marginTop: 12 }}>
              {(['split', 'steal'] as const).map(c => {
                const on = me.choice === c;
                return (
                  <button key={c} onClick={() => pick(c)} data-testid={`trust-${c}`} aria-pressed={on}
                    className="flex-1 flex flex-col items-center justify-center font-display font-black active:scale-95 transition-transform"
                    style={{ height: 110, borderRadius: 18, fontSize: 16, color: on ? '#0b0e16' : '#fff', background: on ? CHOICE[c].color : 'rgba(255,255,255,0.06)', border: `2px solid ${CHOICE[c].color}`, boxShadow: on ? `0 0 24px ${CHOICE[c].color}88` : 'none' }}>
                    <span style={{ fontSize: 40 }}>{CHOICE[c].icon}</span>{CHOICE[c].word}
                  </button>
                );
              })}
            </div>
          )}
          {canPlay && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '8px 0 0' }} data-testid="trust-mine">{me.choice ? `შენი არჩევანი: ${CHOICE[me.choice].icon} — შეგიძლია შეცვალო, სანამ გაიხსნება` : 'არავინ ხედავს, რას აირჩევ. თუ არ აირჩევ — გაყოფა ჩაითვლება.'}</p>}
        </Card>
      ) : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>👀 უყურებ.</p>}

      <Label>წყვილები</Label>
      <div className="flex flex-col" style={{ gap: 4 }}>
        {room.pairs.map(p => (
          <div key={p.a} className="flex items-center justify-center font-mono" style={{ gap: 8, fontSize: 12, padding: '6px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.05)' }}>
            <span>{p.aDone ? '✉️' : '🤔'} <TableName userId={p.a} name={p.aName} /></span><span style={{ color: C.mute }}>⚔️</span><span><TableName userId={p.b} name={p.bName} /> {p.bDone ? '✉️' : '🤔'}</span>
          </div>
        ))}
        {room.restName && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>😴 ისვენებს: <TableName userId={room.rest} name={room.restName} /></p>}
      </div>
      <Label>ქულები</Label>
      <Table room={room} meId={meId} />
    </div>
  );
}

/** The envelopes, opened: every pair, with what they chose and took. */
function Reveal({ room, meId }: { room: TrustState; meId: string }) {
  const last = room.last;
  if (!last) return null;
  const mine = last.pairs.find(p => p.a === meId || p.b === meId);
  const verdict = (p: NonNullable<typeof last>['pairs'][number]) =>
    p.ca === 'split' && p.cb === 'split' ? '🤝 ორივემ ენდო!' : p.ca === 'steal' && p.cb === 'steal' ? '💥 ორივემ მოიპარა — არავის არაფერი!' : `🗡 ${p.ca === 'steal' ? p.aName : p.bName}-მა უღალატა ${p.ca === 'steal' ? p.bName : p.aName}-ს!`;
  return (
    <div className="flex flex-col" style={{ gap: 8, padding: '6px 12px 14px' }} data-testid="trust-reveal">
      <p className="font-display font-black text-center" style={{ fontSize: 18, margin: 0, color: C.gold }}>✉️ კონვერტები იხსნება… 💰 {last.pot}</p>
      {[...(mine ? [mine] : []), ...last.pairs.filter(p => p !== mine)].map((p, i) => {
        const betrayal = p.ca !== p.cb;
        return (
          <Card key={p.a} tone={p === mine ? 'me' : undefined} style={{ padding: '10px 10px' }}>
            <div style={{ animation: `trPop .5s ${i * 0.25}s both` }}>
              <div className="flex items-center justify-center" style={{ gap: 10 }}>
                {([[p.aName, p.ca, p.pa], [p.bName, p.cb, p.pb]] as const).map(([name, c, pts], k) => (
                  <div key={k} className="flex flex-col items-center flex-1" style={{ animation: `trFlip .5s ${i * 0.25 + 0.15}s both` }}>
                    <span style={{ fontSize: 34 }}>{CHOICE[c].icon}</span>
                    <span className="font-display font-bold truncate" style={{ fontSize: 13, maxWidth: 130 }}><TableName userId={k === 0 ? p.a : p.b} name={name} /></span>
                    <span className="font-display font-black" style={{ fontSize: 15, color: pts ? C.gold : C.mute }}>+{pts}</span>
                  </div>
                ))}
              </div>
              <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: '6px 0 0', color: betrayal ? RED : p.ca === 'split' ? ACCENT : C.mute, animation: betrayal ? 'trShake .4s .6s 2' : undefined }} data-testid={p === mine ? 'trust-verdict' : undefined}>{verdict(p)}</p>
            </div>
          </Card>
        );
      })}
      <Label>ქულები</Label>
      <Table room={room} meId={meId} />
    </div>
  );
}

function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: TrustState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  useEffect(() => { if (fin) sfx.fanfare(); }, [!!fin]);
  if (!fin) return null;
  const P = fin.places;
  const iWon = fin.winners.includes(meId);
  const names = P.filter(p => p.place === 1).map(p => p.name);
  const best = (f: (r: typeof P[number]) => number) => [...P].sort((a, b) => f(b) - f(a))[0];
  const saint = best(r => (r.trust ?? -1) * 100 + r.splits);
  const judas = best(r => r.betrayals);
  const fooled = best(r => r.betrayed);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="trust-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: C.gold }} data-testid="trust-winner">{iWon ? 'შენ მოიგე! 🎉' : `${names.join(' & ')} ${names.length > 1 ? 'იგებენ' : 'იგებს'}!`}</p>
      </Card>
      <GameResults title="ნდობა თუ ღალატი" accent={ACCENT} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} shareTitle="ნდობა თუ ღალატი · voidmafia.one"
        rows={P.map(r => { const pl = room.players.find(x => x.userId === r.id); return { userId: r.id, name: r.name, avatar: pl?.avatar, avatarUrl: pl?.avatarUrl, frame: pl?.frame, place: r.place, score: r.points, extra: `🤝 ${trustLabel(r.trust)} · 🗡 ${r.betrayals} · 💔 ${r.betrayed}` }; })}
        more={<>
      <Label>ჯილდოები</Label>
      {saint && saint.trust !== null && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>😇 ყველაზე სანდო: <span style={{ color: ACCENT }}>{saint.name}</span> — {saint.trust}%</p></Card>}
      {judas && judas.betrayals > 0 && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🐍 იუდა: <span style={{ color: RED }}>{judas.name}</span> — {judas.betrayals} ღალატი</p></Card>}
      {fooled && fooled.betrayed > 0 && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>💔 ყველაზე მოტყუებული: <span style={{ color: C.gold }}>{fooled.name}</span> — {fooled.betrayed}-ჯერ</p></Card>}
</>} />
    </div>
  );
}

/** The sounds of a round: the envelopes opening, and what happened to me. */
function useTrustSounds(room: TrustState | null, meId: string): void {
  const prev = useRef<TrustState | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = room;
    if (!room || !p || p.id !== room.id) return;
    if (room.phase === 'reveal' && p.phase !== 'reveal' && room.last) {
      sfx.envelope();
      const mine = room.last.pairs.find(x => x.a === meId || x.b === meId);
      window.setTimeout(() => {
        if (!mine) return sfx.gavel();
        const [my, their] = mine.a === meId ? [mine.ca, mine.cb] : [mine.cb, mine.ca];
        if (my === 'split' && their === 'steal') sfx.veto();
        else if (my === 'steal' && their === 'split') sfx.steal();
        else if (my === 'split') sfx.record();
        else sfx.unsold();
      }, 500);
    }
    if (room.phase === 'talk' && p.phase !== 'talk') sfx.bid();
  }, [room, meId]);
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useTrustStore(s => s.room);
  const stateAt = useTrustStore(s => s.stateAt);
  const emotes = useTrustStore(s => s.emotes);
  const nudgedBy = useTrustStore(s => s.nudgedBy);
  const error = useTrustStore(s => s.error);
  const { leaveRoom, start, rematch, emote, clearError, nudge, kick, transferHost } = useTrustStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  useTrustSounds(room, meId);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `trust_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator && room.me.playing;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : `● რაუნდი ${room.round}/${room.rounds}`);
    return (
      <RoomPill icon="🤝" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <RoomGuide game="trust" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="trust" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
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
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} waiting={!!room?.amWaiting} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} start={() => { void start(); }} error={error} clearError={clearError} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub="ნდობა თუ ღალატი" onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void rematch(); }} onLobby={() => { void toLobbyTable('trust', room.id); }} onExit={() => setExit(true)} />
            {!amSpectator && <EmoteDock onShout={e => emote(e)} />}
          </div>
        </div>
      </Shell>,
    );
  }

  const title = room.phase === 'intro' ? 'მზადება' : room.phase === 'reveal' ? 'გახსნა' : `რაუნდი ${room.round}`;
  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="trust-play">
      <div className="flex items-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
        <div className="flex-1 min-w-[6rem] text-center"><p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff' }}>🤝 {title} 🗡</p></div>
        {eye}
      </div>
      {voiceBar}
      <Faces room={room} emotes={emotes} meId={meId} onPick={pickPlayer} />
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'intro' && (
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '10px 16px', gap: 10 }} data-testid="trust-intro">
            <p className="font-display font-black text-center" style={{ fontSize: 22, margin: 0, color: ACCENT }}>ენდობი? 🤝 თუ უღალატებ? 🗡</p>
            <Rules />
          </div>
        )}
        {(room.phase === 'talk' || room.phase === 'choose') && <Round room={room} stateAt={stateAt} canPlay={canPlay} meId={meId} />}
        {room.phase === 'reveal' && <Reveal room={room} meId={meId} />}
        {!amSpectator && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={e => emote(e)} /></div>}
      </div>
    </div>,
  );
}
