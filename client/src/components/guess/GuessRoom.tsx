import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useGuessStore, myId, isWatching, type EmoteEntry } from '@/store/guessStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { sfx } from '@/components/auction/aucSound';
import type { GuessState, GuessSettings, TeamId, NameResult } from '@/types/guess';
import { ACCENT, C, TEAM, TimeBar, fmtSecs, letters, useLeft, useTick } from './guessUi';

/**
 * გამოიცანი მოთამაშე — the room: the lobby (teams, the host's settings), the turns (the describer sees the name and gives
 * clues or talks; the team guesses from the list; the other team watches the clues, may call a foul, and may steal a
 * name given up on), and the results. Watchers see the name and everything else, and cannot play.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '🤯', '🤦', '🕵️', '🎯', '🤡'] as const;
const KF = '@keyframes gsShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}@keyframes gsPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}';
const RESULT: Record<NameResult, string> = { guessed: '🎯', stolen: '🕵️', skipped: '⏭', foul: '🚨', timeout: '⏰' };
const MODE_HINT: Record<GuessSettings['mode'], string> = {
  words2: 'მაქსიმუმ 2 სიტყვა · სახელი არ შეიძლება', words1: 'მხოლოდ 1 სიტყვა · სახელი არ შეიძლება', emoji: 'მხოლოდ ემოჯი 😀🐢👑', voice: '🎙 ხმით აუხსენი — სახელი არ თქვა!',
};

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(15,16,32,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 34, height: 34, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
      </div>
    </div>
  );
}

/** Both teams as faces, the describer marked; the team whose turn it is is lit. */
function Teams({ room, emotes, meId, onPick }: { room: GuessState; emotes: EmoteEntry[]; meId: string; onPick: (id: string) => void }) {
  useTick(1000);
  const now = Date.now();
  const look = new Map(room.players.map(p => [p.userId, p]));
  return (
    <div className="flex" style={{ gap: 6, padding: '2px 10px 4px' }} data-testid="guess-teams">
      {(['red', 'blue'] as const).map(t => (
        <div key={t} className="flex-1 flex flex-wrap justify-center" style={{ gap: 4, padding: '4px 2px', borderRadius: 12, background: room.status === 'play' && room.turnTeam === t ? `${TEAM[t].color}22` : 'transparent', border: `1px solid ${room.status === 'play' && room.turnTeam === t ? TEAM[t].color : 'transparent'}` }}>
          {room.teams[t].map(p => {
            const l = look.get(p.id);
            const shout = emotes.filter(e => e.u === p.id && now - e.at < 2800).slice(-1)[0];
            return (
              <button key={p.id} onClick={() => onPick(p.id)} className="relative flex flex-col items-center" style={{ width: 46, opacity: p.left ? 0.3 : p.connected ? 1 : 0.5 }}>
                <span className="relative" style={{ borderRadius: '50%', boxShadow: `0 0 0 2px ${TEAM[t].color}` }}>
                  <PlayerAvatar name={p.name} avatar={l?.avatar ?? ''} avatarUrl={l?.avatarUrl ?? null} frame={l?.frame ?? null} size={28} />
                  {room.describer === p.id && room.status === 'play' && <span aria-hidden className="absolute" style={{ right: -7, top: -9, fontSize: 13 }}>🎤</span>}
                </span>
                <span className="font-mono truncate" style={{ fontSize: 9, maxWidth: 46, color: p.id === meId ? ACCENT : C.mute }}>{p.name}</span>
                {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'gsShout 2.6s ease-out forwards' }}>{shout.e}</span>}
              </button>
            );
          })}
        </div>
      ))}
      <style>{KF}</style>
    </div>
  );
}

function Score({ room }: { room: GuessState }) {
  return (
    <div className="flex items-center justify-center" style={{ gap: 14 }} data-testid="guess-score">
      <span className="font-display font-black" style={{ fontSize: 26, color: TEAM.red.color }}>🔴 {room.score.red}</span>
      <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{room.settings.target}-მდე</span>
      <span className="font-display font-black" style={{ fontSize: 26, color: TEAM.blue.color }}>{room.score.blue} 🔵</span>
    </div>
  );
}

const ROWS: Array<{ key: keyof GuessSettings; title: string; opts: Array<{ v: unknown; label: string }> }> = [
  { key: 'mode', title: 'რეჟიმი', opts: [{ v: 'words2', label: '✍️ 2 სიტყვა' }, { v: 'voice', label: '🎙 ხმით' }, { v: 'words1', label: '🤐 1 სიტყვა' }, { v: 'emoji', label: '😀 ემოჯი' }] },
  { key: 'target', title: 'ქულა მოგებამდე', opts: [{ v: 15, label: '15' }, { v: 20, label: '20' }, { v: 30, label: '30' }] },
  { key: 'turn', title: 'სვლის დრო', opts: [{ v: 45, label: '45 წმ' }, { v: 60, label: '60 წმ' }, { v: 90, label: '90 წმ' }] },
  { key: 'source', title: 'ვისი სახელები', opts: [{ v: 'all', label: '📋 მთელი სია' }, { v: 'famous', label: '⭐ ცნობილები' }, { v: 'room', label: '🏠 სია + ოთახი' }] },
  { key: 'steal', title: '🕵️ მოპარვა', opts: [{ v: true, label: 'ჩართული' }, { v: false, label: 'გამორთული' }] },
  { key: 'skipPenalty', title: 'გამოტოვება', opts: [{ v: false, label: 'უფასო' }, { v: true, label: '−1 ქულა' }] },
];

function Settings({ room, isHost }: { room: GuessState; isHost: boolean }) {
  const { setSettings } = useGuessStore.getState();
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="guess-settings">
        <Label>{isHost ? '⚙️ პარამეტრები (შენ ირჩევ)' : '⚙️ ჰოსტის პარამეტრები'}</Label>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {ROWS.map(r => (
            <div key={r.key}>
              <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '0 0 4px' }}>{r.title}</p>
              <div className="flex flex-wrap" style={{ gap: 6 }}>
                {r.opts.map(o => {
                  const on = room.settings[r.key] === o.v;
                  return (
                    <button key={String(o.v)} disabled={!isHost} aria-pressed={on} data-testid={`guess-set-${r.key}-${o.v}`} onClick={() => { void setSettings({ [r.key]: o.v } as Partial<GuessSettings>); }}
                      className="font-display font-bold active:scale-95 transition-transform" style={{ padding: '6px 11px', borderRadius: 12, fontSize: 12.5, color: on ? '#fff' : C.ink, background: on ? `linear-gradient(135deg,${ACCENT},#6d28d9)` : 'rgba(255,255,255,0.06)', border: `1px solid ${on ? 'transparent' : C.line}`, opacity: !isHost && !on ? 0.5 : 1 }}>{o.label}</button>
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

function Rules({ mode }: { mode: GuessSettings['mode'] }) {
  return (
    <Card style={{ padding: '10px 12px' }}>
      <Label>როგორ ვთამაშობთ</Label>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.55, margin: 0, color: C.ink }}>
        ორი გუნდი. მთხრობელი ხედავს ქომუნითის მოთამაშის სახელს და {mode === 'voice' ? 'ხმით უხსნის თავისიანებს (სახელის თქმა — 🚨 −1)' : 'მინიშნებას წერს'}. გუნდი წერს, ვინ ჰგონია — სიიდან ჩამოიშლება.<br />
        {mode === 'voice' ? 'თითო გამოცნობილი = 1 ქულა.' : '1-ლი მინიშნებით 3 ქულა, მე-2-ით 2, მე-3-ით 1.'} თუ გამოტოვებენ, მეორე გუნდს შეუძლია 🕵️ მოპაროს.
      </p>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError }: { room: GuessState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void }) {
  const [copied, setCopied] = useState(false);
  const { pickTeam, act } = useGuessStore.getState();
  const free = room.maxPlayers - room.players.length;
  const mine = room.chosen[room.myUserId] ?? null;
  const undecided = room.players.filter(p => !room.chosen[p.userId]);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="guess-room-code" style={{ fontSize: 34, letterSpacing: 10, color: ACCENT }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="guess" code={room.code} /></div>}
      <Rules mode={room.settings.mode} />
      <div className="flex" style={{ gap: 8 }}>
        {(['red', 'blue'] as const).map(t => (
          <Card key={t} style={{ flex: 1, padding: '8px 8px', border: `1.5px solid ${TEAM[t].color}` }}>
            <p className="font-display font-black text-center" style={{ fontSize: 14, margin: 0, color: TEAM[t].color }}>{TEAM[t].dot} {TEAM[t].name}</p>
            <div className="flex flex-col" style={{ gap: 3, marginTop: 6 }}>
              {room.teams[t].map(p => <span key={p.id} className="font-mono truncate text-center" style={{ fontSize: 12, color: p.id === room.myUserId ? ACCENT : C.ink }}>{p.name}{p.id === room.hostId ? ' 👑' : ''}</span>)}
            </div>
            {!amSpectator && (
              <button onClick={() => { void pickTeam(mine === t ? null : t); }} data-testid={`guess-join-${t}`} className="font-display font-bold w-full active:scale-95 transition-transform"
                style={{ marginTop: 8, height: 34, borderRadius: 10, fontSize: 12.5, color: mine === t ? '#fff' : TEAM[t].color, background: mine === t ? TEAM[t].color : 'transparent', border: `1px solid ${TEAM[t].color}` }}>{mine === t ? '✓ აქ ვარ' : 'შესვლა'}</button>
            )}
          </Card>
        ))}
      </div>
      {undecided.length > 0 && <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: 0 }}>ჯერ არ აურჩევიათ: {undecided.map(p => p.nickname).join(', ')} — დაწყებისას თვითონ გადანაწილდებიან</p>}
      {isHost && !amSpectator && <BigButton tone="ghost" small onClick={() => { void act('shuffle'); }}>🔀 გუნდების არევა</BigButton>}
      <Settings room={room} isHost={isHost && !amSpectator} />
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="sun" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? `${room.players.length}/${room.maxPlayers} მოთამაშე`}>🕵️ თამაშის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები… ({room.players.length}/{room.maxPlayers})</p>}
    </div>
  );
}

/** The guess box: type a few letters, the list offers the names; a tap (or Enter) sends it. */
function GuessBox({ room, label }: { room: GuessState; label: string }) {
  const { act } = useGuessStore.getState();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = useMemo(() => {
    const k = letters(q), low = q.trim().toLowerCase();
    if (!low) return [];
    return room.names.filter(n => (k && letters(n).includes(k)) || n.toLowerCase().includes(low)).slice(0, 6);
  }, [q, room.names]);
  const send = async (text: string) => { if (!text.trim() || busy) return; setBusy(true); await act('guess', { text }); setBusy(false); setQ(''); };
  return (
    <div data-testid="guess-box">
      <p className="font-mono" style={{ fontSize: 11.5, color: C.mute, margin: '0 0 4px' }}>{label}</p>
      <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send(matches.length === 1 ? matches[0]! : q); }}
        placeholder="🔎 დაწერე სახელის ნაწილი…" data-testid="guess-input" autoComplete="off"
        style={{ width: '100%', fontSize: 16, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${ACCENT}`, borderRadius: 12, padding: '10px 12px', outline: 'none' }} />
      {matches.length > 0 && (
        <div className="flex flex-col" style={{ gap: 4, marginTop: 6 }}>
          {matches.map(n => (
            <button key={n} onClick={() => { void send(n); }} disabled={busy} data-testid="guess-option" className="text-left font-display font-bold active:scale-[.98] transition-transform"
              style={{ padding: '9px 12px', borderRadius: 10, fontSize: 14.5, background: 'rgba(165,139,255,0.16)', border: '1px solid rgba(165,139,255,0.45)' }}>{n}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A turn, as each sees it: the describer (the name, the clue box, skip), the team (the clues, the guess box), the others (the clues, a foul, the steal). */
function Turn({ room, stateAt, canPlay }: { room: GuessState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { act } = useGuessStore.getState();
  const [clue, setClue] = useState('');
  const me = room.me;
  const t = room.turnTeam;
  const secs = Math.ceil(left / 1000);
  useEffect(() => { if (secs > 0 && secs <= 5) sfx.tick(); }, [secs]);
  useEffect(() => { setClue(''); }, [room.name]);
  const steal = room.phase === 'steal';
  const voice = room.settings.mode === 'voice';
  const nextPts = voice ? 1 : Math.max(1, 3 - Math.max(0, room.clues.length - 1));
  const sendClue = async () => { if (await act('clue', { text: clue })) setClue(''); };
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '4px 12px 14px' }} data-testid="guess-turn">
      <Card style={{ padding: '8px 12px', border: `1.5px solid ${steal ? TEAM[t === 'red' ? 'blue' : 'red'].color : TEAM[t].color}` }}>
        <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, color: steal ? C.gold : TEAM[t].color }}>
          {steal ? `🕵️ ${TEAM[t === 'red' ? 'blue' : 'red'].name} იპარავენ! თითო ცდა` : `${TEAM[t].dot} ${room.describerName} ხსნის`}
        </p>
        <div style={{ marginTop: 6 }}><TimeBar left={left} total={room.turnTotal} hot={steal} /></div>
        <p className="font-mono text-center" style={{ fontSize: 11, margin: '3px 0 0', color: left < 6000 ? C.red : C.mute }}>{fmtSecs(left)} წმ</p>
      </Card>

      {room.name && (
        <Card tone="gold" style={{ textAlign: 'center', padding: '12px 12px' }}>
          <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{me.describing ? 'აუხსენი:' : 'სახელი (მხოლოდ შენ და მთხრობელი ხედავთ)'}</p>
          <p className="font-display font-black" style={{ fontSize: 26, margin: '4px 0 0', color: '#fff', wordBreak: 'break-word', animation: 'gsPop .4s ease-out' }} key={room.name} data-testid="guess-name">{room.name}</p>
        </Card>
      )}

      {!voice && (
        <Card style={{ padding: '10px 12px' }}>
          <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: 0 }}>მინიშნებები {room.clues.length}/{room.maxClues}{!steal && room.clues.length < room.maxClues ? ` · ახლა ${nextPts} ქულა` : ''}</p>
          <div className="flex flex-col" style={{ gap: 4, marginTop: 6 }} data-testid="guess-clues">
            {room.clues.length === 0 && <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>{me.describing ? 'დაწერე პირველი მინიშნება ↓' : '🤔 მთხრობელი ფიქრობს…'}</p>}
            {room.clues.map((c, i) => <p key={i} className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT, animation: 'gsPop .4s ease-out' }}>{i + 1}. {c}</p>)}
          </div>
        </Card>
      )}
      {voice && !me.describing && room.phase === 'turn' && <Card style={{ padding: '10px 12px', textAlign: 'center' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 14 }}>🎙 უსმინე მთხრობელს!</p></Card>}

      {me.describing && room.phase === 'turn' && canPlay && (
        <Card style={{ padding: '10px 12px' }}>
          <p className="font-mono" style={{ fontSize: 11, color: C.gold, margin: '0 0 6px' }}>{MODE_HINT[room.settings.mode]}</p>
          {!voice && (
            <div className="flex" style={{ gap: 6 }}>
              <input value={clue} onChange={e => setClue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void sendClue(); }} disabled={!me.canClue} maxLength={40}
                placeholder={me.canClue ? 'მინიშნება…' : 'მინიშნებები ამოიწურა'} data-testid="guess-clue-input" autoComplete="off"
                className="flex-1 min-w-0" style={{ fontSize: 16, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 12, padding: '10px 12px', outline: 'none' }} />
              <button onClick={() => { void sendClue(); }} disabled={!me.canClue || !clue.trim()} data-testid="guess-clue-send" className="font-display font-bold disabled:opacity-40"
                style={{ padding: '0 14px', borderRadius: 12, fontSize: 14, color: '#fff', background: ACCENT }}>➤</button>
            </div>
          )}
          <button onClick={() => { void act('skip'); }} data-testid="guess-skip" className="font-display font-bold w-full active:scale-95 transition-transform"
            style={{ marginTop: 8, height: 40, borderRadius: 12, fontSize: 13.5, color: C.ink, border: `1.5px solid ${C.line}` }}>⏭ გამოტოვება{room.settings.skipPenalty ? ' (−1)' : ''}</button>
        </Card>
      )}

      {me.canGuess && canPlay && <Card style={{ padding: '10px 12px' }}><GuessBox room={room} label={steal ? '🕵️ ერთი ცდა გაქვს — ვინ არის?' : 'ვინ არის? 🤔'} /></Card>}
      {steal && me.stole && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>შენი ცდა გამოიყენე — ელოდები სხვებს…</p>}
      {me.canFoul && canPlay && (
        <button onClick={() => { if (window.confirm('ნამდვილად თქვა სახელი? ფოლი −1 ქულაა მათთვის.')) void act('foul'); }} data-testid="guess-foul"
          className="font-display font-black active:scale-95 transition-transform" style={{ height: 44, borderRadius: 12, fontSize: 15, color: '#fff', background: 'rgba(255,93,108,.3)', border: '1.5px solid #ff5d6c' }}>🚨 სახელი თქვა!</button>
      )}

      {room.feed.length > 0 && (
        <div className="flex flex-col" style={{ gap: 3 }} data-testid="guess-feed">
          {[...room.feed].reverse().map((f, i) => (
            <p key={i} className="font-mono" style={{ fontSize: 12, margin: 0, color: f.right ? '#3ddc84' : C.mute }}>{f.steal ? '🕵️ ' : ''}{f.byName}: {f.text} {f.right ? '✅' : '❌'}</p>
          ))}
        </div>
      )}
      {room.done.length > 0 && (
        <div className="flex flex-wrap" style={{ gap: 4 }}>
          {room.done.map((d, i) => <span key={i} className="font-mono" style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 8, background: `${TEAM[d.team].color}22`, color: C.ink }}>{RESULT[d.result]} {d.name}{d.points ? ` ${d.points > 0 ? '+' : ''}${d.points}` : ''}</span>)}
        </div>
      )}
    </div>
  );
}

function Results({ room, meId }: { room: GuessState; meId: string }) {
  const fin = room.final;
  useEffect(() => { if (fin) sfx.fanfare(); }, [!!fin]);
  if (!fin) return null;
  const mine = room.me.team;
  const w = fin.winner;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="guess-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <div style={{ fontSize: 44 }}>🏆</div>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: w ? TEAM[w].color : C.gold }} data-testid="guess-winner">
          {w ? `${TEAM[w].dot} ${TEAM[w].name} იგებენ!${mine === w ? ' 🎉' : ''}` : 'ფრე!'}
        </p>
        <div style={{ marginTop: 6 }}><Score room={room} /></div>
      </Card>
      <Label>ჯილდოები</Label>
      {fin.awards.describer && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🎤 საუკეთესო მთხრობელი: <span style={{ color: ACCENT }}>{fin.awards.describer.name}</span> — {fin.awards.describer.n} სახელი</p></Card>}
      {fin.awards.guesser && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🎯 საუკეთესო გამომცნობი: <span style={{ color: ACCENT }}>{fin.awards.guesser.name}</span> — {fin.awards.guesser.n}</p></Card>}
      {fin.awards.thief && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🕵️ მთავარი ქურდი: <span style={{ color: C.gold }}>{fin.awards.thief.name}</span> — {fin.awards.thief.n}</p></Card>}
      <Label>ყველა სახელი</Label>
      <div className="flex flex-col" style={{ gap: 4 }} data-testid="guess-log">
        {fin.log.map((l, i) => (
          <div key={i} style={{ padding: '6px 10px', borderRadius: 10, background: `${TEAM[l.team].color}18`, borderLeft: `3px solid ${TEAM[l.team].color}` }}>
            <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0 }}>{RESULT[l.result]} {l.name} {l.points ? <span style={{ color: C.gold }}>{l.points > 0 ? '+' : ''}{l.points}</span> : null}</p>
            <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>🎤 {l.describerName}{l.clues.length ? ` · „${l.clues.join('“ → „')}“` : ''}{l.byName ? ` · ${l.byName}` : ''}{l.result === 'guessed' || l.result === 'stolen' ? ` · ${l.secs} წმ` : ''}</p>
          </div>
        ))}
      </div>
      {meId && null}
    </div>
  );
}

/** A word and a sound for what just happened (a right guess, a steal, a foul…), on every screen. */
function useGuessEvents(room: GuessState | null): string | null {
  const [text, setText] = useState<string | null>(null);
  const last = useRef<number>(0);
  useEffect(() => {
    const e = room?.event;
    if (!e || e.id === last.current) return;
    const first = last.current === 0;
    last.current = e.id;
    if (first && room?.status !== 'play') return;
    setText(e.text);
    ({ right: sfx.bid, skip: sfx.unsold, stolen: sfx.steal, 'steal-miss': sfx.unsold, foul: sfx.veto, timeout: sfx.gavel, turn: sfx.envelope } as const)[e.kind]();
    const t = setTimeout(() => setText(null), 2600);
    return () => clearTimeout(t);
  }, [room?.event?.id]);
  return text;
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useGuessStore(s => s.room);
  const stateAt = useGuessStore(s => s.stateAt);
  const emotes = useGuessStore(s => s.emotes);
  const nudgedBy = useGuessStore(s => s.nudgedBy);
  const error = useGuessStore(s => s.error);
  const { leaveRoom, start, rematch, emote, clearError, nudge, kick, transferHost } = useGuessStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const toast = useGuessEvents(room);
  const readyLeft = useLeft(room?.left ?? 0, stateAt);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `guess_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status !== 'play') return; const t = setTimeout(clearError, 2500); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator;
  const eye = <WatchBadge count={room.spectators.length} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pick = (id: string) => {
    const p = room.players.find(x => x.userId === id);
    if (p) setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  };
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : `🔴 ${room.score.red} : ${room.score.blue} 🔵`);
    return (
      <RoomPill icon="🕵️" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: canPlay }} />}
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
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'აირჩიე გუნდი'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} start={() => { void start(); }} error={error} clearError={clearError} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub="გამოიცანი მოთამაშე" onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} />
            {!amSpectator && <EmoteDock onShout={e => emote(e)} />}
            {amSpectator || !isHost ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ თამაშს…</p> : <BigButton tone="sun" onClick={() => { void rematch(); }}>🕵️ ახალი თამაში</BigButton>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="guess-play">
      <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <div className="flex-1 min-w-0"><Score room={room} /></div>
        {eye}
      </div>
      {voiceBar}
      <Teams room={room} emotes={emotes} meId={meId} onPick={pick} />
      {toast && <div role="status" data-testid="guess-toast" className="font-display font-bold text-center" style={{ margin: '0 12px 6px', padding: '8px 10px', borderRadius: 12, fontSize: 14, background: 'rgba(165,139,255,.25)', border: `1px solid ${ACCENT}`, animation: 'gsPop .4s ease-out' }}>{toast}</div>}
      {error && <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.red, margin: '0 12px 4px' }} role="alert" onClick={clearError}>{error}</p>}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'ready' && (
          <div className="flex flex-col items-center text-center" style={{ padding: '24px 16px', gap: 8 }} data-testid="guess-ready">
            <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: TEAM[room.turnTeam].color }}>{TEAM[room.turnTeam].dot} {TEAM[room.turnTeam].name}ს სვლა</p>
            <p className="font-display font-bold" style={{ fontSize: 16, margin: 0 }}>🎤 ხსნის: {room.describer === meId ? 'შენ!' : room.describerName}</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{MODE_HINT[room.settings.mode]}</p>
            <span className="font-display font-black" style={{ fontSize: 56, color: ACCENT }}>{fmtSecs(readyLeft)}</span>
          </div>
        )}
        {(room.phase === 'turn' || room.phase === 'steal') && <Turn room={room} stateAt={stateAt} canPlay={canPlay} />}
        {!amSpectator && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={e => emote(e)} /></div>}
      </div>
    </div>,
  );
}

export type { TeamId };
