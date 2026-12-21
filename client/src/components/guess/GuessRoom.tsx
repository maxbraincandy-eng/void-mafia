import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/kit';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useGuessStore, myId, isWatching, type EmoteEntry } from '@/store/guessStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { sfx } from '@/components/auction/aucSound';
import type { GuessState, GuessSettings, TeamId, NameResult } from '@/types/guess';
import { ACCENT, C, TEAM, TimeBar, fmtSecs, useLeft, useTick } from './guessUi';

/**
 * გამოიცანი მოთამაშე — the room, played as Alias is: the lobby (teams, the host's settings), the turns (the describer
 * presses start, sees the name, explains it out loud and marks it ✓ or →; the team shouts), the last name for everybody,
 * and the results. Watchers see the name and everything else, and cannot play.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '🤯', '🤦', '🕵️', '🎯', '🤡'] as const;
const KF = '@keyframes gsShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}@keyframes gsPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}';
const RESULT: Record<NameResult, string> = { guessed: '✓', skipped: '→', 'last-us': '🏁', 'last-them': '🏁', 'last-none': '🏁' };
const resultColor = (r: NameResult) => (r === 'guessed' || r === 'last-us' ? '#3ddc84' : r === 'last-them' ? C.gold : C.mute);

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(15,16,32,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 44, height: 44, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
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
                <span className="font-mono truncate" style={{ fontSize: 12, maxWidth: 46, color: p.id === meId ? ACCENT : C.mute }}><TableName userId={p.id} name={p.name} /></span>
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
      <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{room.settings.target}-მდე</span>
      <span className="font-display font-black" style={{ fontSize: 26, color: TEAM.blue.color }}>{room.score.blue} 🔵</span>
    </div>
  );
}

const ROWS: Array<{ key: keyof GuessSettings; title: string; opts: Array<{ v: unknown; label: string }> }> = [
  { key: 'target', title: 'ქულა მოგებამდე', opts: [{ v: 15, label: '15' }, { v: 20, label: '20' }, { v: 30, label: '30' }] },
  { key: 'turn', title: 'სვლის დრო', opts: [{ v: 45, label: '45 წმ' }, { v: 60, label: '60 წმ' }, { v: 90, label: '90 წმ' }] },
  { key: 'source', title: 'ვისი სახელები', opts: [{ v: 'all', label: '📋 მთელი სია' }, { v: 'famous', label: '⭐ ცნობილები' }, { v: 'room', label: '🏠 სია + ოთახი' }] },
  { key: 'lastName', title: '🏁 ბოლო სახელი ყველასთვის', opts: [{ v: true, label: 'ჩართული' }, { v: false, label: 'გამორთული' }] },
  { key: 'skipPenalty', title: 'გამოტოვება', opts: [{ v: true, label: '−1 ქულა' }, { v: false, label: 'უფასო' }] },
];

function Settings({ room, isHost }: { room: GuessState; isHost: boolean }) {
  const { setSettings } = useGuessStore.getState();
  return (
    <Card style={{ padding: '10px 12px' }}>
      <div data-testid="guess-settings">
        <Label><span className="inline-flex items-center" style={{ gap: 6 }}><Icon name="settings" size={14} />{isHost ? 'პარამეტრები (შენ ირჩევ)' : 'ჰოსტის პარამეტრები'}</span></Label>
        <div className="flex flex-col" style={{ gap: 8 }}>
          {ROWS.map(r => (
            <div key={r.key}>
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{r.title}</p>
              <div className="flex flex-wrap" style={{ gap: 6 }}>
                {r.opts.map(o => {
                  const on = room.settings[r.key] === o.v;
                  return (
                    <button key={String(o.v)} disabled={!isHost} aria-pressed={on} data-testid={`guess-set-${r.key}-${o.v}`} onClick={() => { void setSettings({ [r.key]: o.v } as Partial<GuessSettings>); }}
                      className="font-display font-bold active:scale-95 transition-transform" style={{ minHeight: 44, minWidth: 44, padding: '6px 14px', borderRadius: 12, fontSize: 13, color: on ? '#fff' : C.ink, background: on ? `linear-gradient(135deg,${ACCENT},#6d28d9)` : 'rgba(255,255,255,0.06)', border: `1px solid ${on ? 'transparent' : C.line}`, opacity: !isHost && !on ? 0.5 : 1 }}>{o.label}</button>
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
      <Label>როგორ ვთამაშობთ (როგორც ალიასში)</Label>
      <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.55, margin: 0, color: C.ink }}>
        ორი გუნდი. მთხრობელი ხედავს ქომუნითის მოთამაშის სახელს და <b>ხმით</b> უხსნის თავისიანებს — სახელის თქმა არ შეიძლება. გუნდი ყვირის, ვინ ჰგონია.<br />
        მთხრობელი აჭერს: <b style={{ color: '#3ddc84' }}>✓ სწორი</b> (+1) ან <b>→ გამოტოვება</b> (−1). დრო რომ ამოიწურება, ბოლო სახელი ყველასთვისაა — ვინც პირველი იტყვის.
      </p>
    </Card>
  );
}

function Lobby({ room, isHost, amSpectator, start, error, clearError, onPick }: { room: GuessState; isHost: boolean; amSpectator: boolean; start: () => void; error: string | null; clearError: () => void; onPick: (id: string) => void }) {
  const [copied, setCopied] = useState(false);
  const { pickTeam, act } = useGuessStore.getState();
  const free = room.maxPlayers - room.players.length;
  const mine = room.chosen[room.myUserId] ?? null;
  const undecided = room.players.filter(p => !room.chosen[p.userId]);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="guess-room-code" style={{ fontSize: 34, letterSpacing: 10, color: ACCENT }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="guess" code={room.code} /></div>}
      <Rules />
      <div className="flex" style={{ gap: 8 }}>
        {(['red', 'blue'] as const).map(t => (
          <Card key={t} style={{ flex: 1, padding: '8px 8px', border: `1.5px solid ${TEAM[t].color}` }}>
            <p className="font-display font-black text-center" style={{ fontSize: 14, margin: 0, color: TEAM[t].color }}>{TEAM[t].dot} {TEAM[t].name}</p>
            <div className="flex flex-col" style={{ gap: 3, marginTop: 6 }}>
              {room.teams[t].map(p => { const l = room.players.find(x => x.userId === p.id); return (
                <button key={p.id} onClick={() => onPick(p.id)} aria-label={`${p.name} — მენიუ`} className="flex items-center justify-center min-w-0 active:scale-95 transition-transform" style={{ gap: 6, padding: '2px 0' }}>
                  <PlayerAvatar name={p.name} avatar={l?.avatar ?? ''} avatarUrl={l?.avatarUrl ?? null} frame={l?.frame ?? null} size={26} />
                  <span className="font-mono truncate" style={{ fontSize: 12, color: p.id === room.myUserId ? ACCENT : C.ink }}><TableName userId={p.id} name={p.name} />{p.id === room.hostId ? ' 👑' : ''}</span>
                </button>); })}
            </div>
            {!amSpectator && (
              <button onClick={() => { void pickTeam(mine === t ? null : t); }} data-testid={`guess-join-${t}`} className="font-display font-bold w-full active:scale-95 transition-transform"
                style={{ marginTop: 8, height: 44, borderRadius: 10, fontSize: 12.5, color: mine === t ? '#fff' : TEAM[t].color, background: mine === t ? TEAM[t].color : 'transparent', border: `1px solid ${TEAM[t].color}` }}>{mine === t ? '✓ აქ ვარ' : 'შესვლა'}</button>
            )}
          </Card>
        ))}
      </div>
      {undecided.length > 0 && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ჯერ არ აურჩევიათ: {undecided.map((p, i) => <button key={p.userId} onClick={() => onPick(p.userId)} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', font: 'inherit' }}>{i ? ', ' : ''}<TableName userId={p.userId} name={p.nickname} /></button>)} — დაწყებისას თვითონ გადანაწილდებიან</p>}
      {isHost && !amSpectator && <BigButton tone="ghost" small onClick={() => { void act('shuffle'); }}>🔀 გუნდების არევა</BigButton>}
      <Settings room={room} isHost={isHost && !amSpectator} />
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="sun" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? `${room.players.length}/${room.maxPlayers} მოთამაშე`}>🕵️ თამაშის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები… ({room.players.length}/{room.maxPlayers})</p>}
    </div>
  );
}

/** A turn, as each sees it: the describer (the name, ✓ and →, and the last name's verdict), everybody else (who explains, how it goes). */
function Turn({ room, stateAt, canPlay }: { room: GuessState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { act } = useGuessStore.getState();
  const [busy, setBusy] = useState(false);
  const me = room.me;
  const t = room.turnTeam;
  const secs = Math.ceil(left / 1000);
  const last = room.phase === 'last';
  useEffect(() => { if (secs > 0 && secs <= 5 && !last) sfx.tick(); }, [secs, last]);
  const go = async (event: 'mark' | 'last', data: Record<string, unknown>) => { if (busy) return; setBusy(true); try { await act(event, data); } finally { setBusy(false); } };
  const mineIsUp = me.team === t;
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '4px 12px 14px' }} data-testid="guess-turn">
      <Card style={{ padding: '8px 12px', border: `1.5px solid ${last ? C.gold : TEAM[t].color}` }}>
        <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, color: last ? C.gold : TEAM[t].color }}>
          {last ? '🏁 ბოლო სახელი — ყველასთვის! ვინც პირველი იტყვის' : `${TEAM[t].dot} ${room.describerName} ხსნის`}
        </p>
        <div style={{ marginTop: 6 }}><TimeBar left={left} total={room.turnTotal} hot={last} /></div>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: '3px 0 0', color: left < 6000 ? C.red : C.mute }}>{fmtSecs(left)} წმ · ✓ {room.thisTurn.got} · → {room.thisTurn.skipped}</p>
      </Card>

      {room.name ? (
        <Card tone="gold" style={{ textAlign: 'center', padding: '16px 12px' }}>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{me.describing ? '🎙 აუხსენი ხმით — სახელი არ თქვა!' : 'სახელი (მხოლოდ შენ და მთხრობელი ხედავთ)'}</p>
          <p className="font-display font-black" style={{ fontSize: 28, margin: '6px 0 0', color: '#fff', wordBreak: 'break-word', animation: 'gsPop .35s ease-out' }} key={room.name} data-testid="guess-name">{room.name}</p>
        </Card>
      ) : (
        <Card style={{ textAlign: 'center', padding: '18px 12px' }}>
          <p className="font-display font-black" style={{ fontSize: 20, margin: 0 }} data-testid="guess-listen">{last ? '🏁 ყვირეთ!' : mineIsUp ? '🎙 უსმინე და იყვირე — ვინ არის?' : '👂 მეტოქეები ხსნიან… ჩუმად 🤫'}</p>
          {last && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '6px 0 0' }}>მთხრობელი მონიშნავს, ვინ გამოიცნო</p>}
        </Card>
      )}

      {me.describing && canPlay && room.phase === 'turn' && (
        <div className="flex" style={{ gap: 10 }}>
          <button onClick={() => { void go('mark', { got: false }); }} disabled={busy} data-testid="guess-skip"
            className="flex-1 font-display font-black active:scale-95 transition-transform disabled:opacity-50" style={{ height: 76, borderRadius: 18, fontSize: 18, color: C.ink, background: 'rgba(255,255,255,0.08)', border: `2px solid ${C.line}` }}>
            → გამოტოვება{room.settings.skipPenalty ? <span style={{ display: 'block', fontSize: 12, color: C.mute }}>−1</span> : null}
          </button>
          <button onClick={() => { void go('mark', { got: true }); }} disabled={busy} data-testid="guess-got"
            className="flex-1 font-display font-black active:scale-95 transition-transform disabled:opacity-50" style={{ height: 76, borderRadius: 18, fontSize: 20, color: '#04210f', background: 'linear-gradient(135deg,#3ddc84,#22c55e)', boxShadow: '0 0 20px rgba(61,220,132,.35)' }}>
            ✓ სწორი<span style={{ display: 'block', fontSize: 12 }}>+1</span>
          </button>
        </div>
      )}
      {me.describing && canPlay && last && (
        <div className="flex flex-col" style={{ gap: 8 }} data-testid="guess-last">
          <p className="font-mono text-center" style={{ fontSize: 12, color: C.gold, margin: 0 }}>ვინ გამოიცნო ბოლო სახელი?</p>
          <div className="flex" style={{ gap: 8 }}>
            <button onClick={() => { void go('last', { who: 'us' }); }} disabled={busy} data-testid="guess-last-us" className="flex-1 font-display font-black active:scale-95" style={{ height: 54, borderRadius: 14, fontSize: 14, color: '#fff', background: TEAM[t].color }}>{TEAM[t].dot} ჩვენებმა</button>
            <button onClick={() => { void go('last', { who: 'them' }); }} disabled={busy} data-testid="guess-last-them" className="flex-1 font-display font-black active:scale-95" style={{ height: 54, borderRadius: 14, fontSize: 14, color: '#fff', background: TEAM[t === 'red' ? 'blue' : 'red'].color }}>{TEAM[t === 'red' ? 'blue' : 'red'].dot} მეტოქეებმა</button>
          </div>
          <button onClick={() => { void go('last', { who: 'none' }); }} disabled={busy} data-testid="guess-last-none" className="font-display font-bold" style={{ height: 44, borderRadius: 12, fontSize: 13, color: C.ink, border: `1.5px solid ${C.line}` }}>ვერავინ</button>
        </div>
      )}

      {room.thisTurn.names.length > 0 && (
        <div className="flex flex-wrap" style={{ gap: 4 }} data-testid="guess-this-turn">
          {[...room.thisTurn.names].reverse().map((d, i) => <span key={i} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', color: resultColor(d.result) }}>{RESULT[d.result]} {d.name}</span>)}
        </div>
      )}
    </div>
  );
}

function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: GuessState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  useEffect(() => { if (fin) sfx.fanfare(); }, [!!fin]);
  if (!fin) return null;
  const mine = room.me.team;
  const w = fin.winner;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="guess-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: w ? TEAM[w].color : C.gold }} data-testid="guess-winner">
          {w ? `${TEAM[w].dot} ${TEAM[w].name} იგებენ!${mine === w ? ' 🎉' : ''}` : 'ფრე!'}
        </p>
        <div style={{ marginTop: 6 }}><Score room={room} /></div>
      </Card>
      <GameResults title="გამოიცანი მოთამაშე" accent={ACCENT} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} shareTitle="გამოიცანი მოთამაშე · voidmafia.one"
        rows={room.players.map(p => { const tm = (['red', 'blue'] as const).find(t => room.teams[t].some(x => x.id === p.userId)); return { userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: !w || tm === w ? 1 : 2, extra: tm ? `${TEAM[tm].dot} ${TEAM[tm].name}` : undefined }; })}
        more={<>
      <Label>ჯილდოები</Label>
      {fin.awards.describer && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🎤 საუკეთესო მთხრობელი: <span style={{ color: ACCENT }}>{fin.awards.describer.name}</span> — {fin.awards.describer.n} სახელი</p></Card>}
      {(['red', 'blue'] as const).map(tm => <p key={tm} className="font-mono" style={{ fontSize: 12, margin: 0, color: TEAM[tm].color }}>{TEAM[tm].dot} {TEAM[tm].name}: ✓ {fin.perTeam[tm].got} · → {fin.perTeam[tm].skipped}</p>)}
      <Label>ყველა სახელი</Label>
      <div className="flex flex-col" style={{ gap: 4 }} data-testid="guess-log">
        {fin.log.map((l, i) => (
          <div key={i} style={{ padding: '6px 10px', borderRadius: 10, background: `${TEAM[l.team].color}18`, borderLeft: `3px solid ${TEAM[l.team].color}` }}>
            <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0, color: resultColor(l.result) }}>{RESULT[l.result]} <span style={{ color: '#fff' }}>{l.name}</span> {l.points ? <span style={{ color: C.gold }}>{l.points > 0 ? '+' : ''}{l.points}</span> : null}</p>
            <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>🎤 {l.describerName}{l.result === 'guessed' ? ` · ${l.secs} წმ` : ''}{l.result === 'last-them' ? ' · მეტოქეებმა გამოიცნეს' : l.result === 'last-none' ? ' · ვერავინ' : ''}</p>
          </div>
        ))}
      </div>
</>} />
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
    ({ right: sfx.bid, skip: sfx.unsold, timeout: sfx.gavel, turn: sfx.envelope, last: sfx.record } as const)[e.kind]();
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
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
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
      <RoomGuide game="guess" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="guess" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} myTurn={room.describer === meId} accent={ACCENT} />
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
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} start={() => { void start(); }} error={error} clearError={clearError} onPick={pick} />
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
            <Results room={room} meId={meId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => { void rematch(); }} onLobby={() => { void toLobbyTable('guess', room.id); }} onExit={() => setExit(true)} />
            {!amSpectator && <EmoteDock onShout={e => emote(e)} />}
          </div>
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="guess-play">
      <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0, height: 44 }} />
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
            <p className="font-display font-bold" style={{ fontSize: 16, margin: 0 }}>🎤 ხსნის: {room.describer === meId ? 'შენ!' : <TableName userId={room.describer} name={room.describerName} />}</p>
            {room.describer === meId && canPlay
              ? <button onClick={() => { void useGuessStore.getState().act('go'); }} data-testid="guess-go" className="font-display font-black active:scale-95 transition-transform"
                  style={{ marginTop: 6, width: 220, height: 64, borderRadius: 18, fontSize: 20, color: '#fff', background: `linear-gradient(135deg,${ACCENT},#6d28d9)`, boxShadow: '0 0 24px rgba(165,139,255,.45)' }}>▶ დავიწყე!</button>
              : <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ელოდება, როდის დააჭერს „დავიწყე“-ს…</p>}
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>თავისით დაიწყება {fmtSecs(readyLeft)} წამში</p>
            {room.lastTurn && (
              <Card style={{ width: '100%', maxWidth: 420, padding: '8px 10px', marginTop: 8, textAlign: 'left' }}>
                <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>წინა სვლა — {TEAM[room.lastTurn.team].dot} {room.lastTurn.describerName}</p>
                <div className="flex flex-wrap" style={{ gap: 4 }} data-testid="guess-last-turn">
                  {room.lastTurn.names.map((d, i) => <span key={i} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', color: resultColor(d.result) }}>{RESULT[d.result]} {d.name}</span>)}
                </div>
              </Card>
            )}
          </div>
        )}
        {(room.phase === 'turn' || room.phase === 'last') && <Turn room={room} stateAt={stateAt} canPlay={canPlay} />}
        {!amSpectator && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={e => emote(e)} /></div>}
      </div>
    </div>,
  );
}

export type { TeamId };
