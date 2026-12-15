import { useEffect, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { shareResultsImage } from '@/lib/shareResults';

/**
 * The end-of-game screen every table game shares: podium for the first three, the rest as compact rows, a few
 * "most awesome moment" chips, and the same four buttons. Game-specific extras go in `rows[].extra`, `highlights`
 * or `children`. The 30 s "back to the lobby" countdown mirrors the server's sweep (tableLobby RETURN_MS).
 */
export interface ResultRow { userId: string; name: string; avatar?: string; avatarUrl?: string | null; frame?: string | null; place: number; score?: number | string | null; extra?: string }
export interface ResultHighlight { icon: string; label: string; who: string }
export interface GameResultsProps {
  title: string; accent: string; rows: ResultRow[]; highlights?: ResultHighlight[]; mine: string; isHost: boolean;
  onRematch?: () => void; onLobby?: () => void; onExit?: () => void; shareTitle: string; children?: ReactNode;
  /** Long details (logs, boards) — below the buttons. */
  more?: ReactNode;
  /** Spectators have no buttons but the share. */
  spectator?: boolean; testId?: string;
  /** Tapping a person (profile menu). */
  onPick?: (userId: string) => void;
  /** The host's "again" button, if the game calls it something of its own. */
  rematchLabel?: string;
  /** Seconds until the server brings the table back to the lobby by itself (default 30). */
  returnSecs?: number;
  /** No podium and no list of places (a game whose result is not a ranking): only the children and the buttons. */
  noPodium?: boolean;
}
const MEDAL = ['🥇', '🥈', '🥉'];
const RETURN_SECS = 30;

export function GameResults({ title, accent, rows, highlights, mine, isHost, onRematch, onLobby, onExit, shareTitle, children, more, spectator, testId = 'game-results', onPick, rematchLabel, returnSecs = RETURN_SECS, noPodium }: GameResultsProps) {
  const [left, setLeft] = useState(returnSecs);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { const t = window.setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000); return () => window.clearInterval(t); }, []);
  const sorted = [...rows].sort((a, b) => a.place - b.place);
  const top = noPodium ? [] : sorted.slice(0, 3), rest = noPodium ? [] : sorted.slice(3);
  // podium order: 2nd, 1st, 3rd
  const order = [top[1], top[0], top[2]].filter(Boolean) as ResultRow[];
  const hl = (highlights ?? []).slice(0, 3);
  const share = async () => {
    const r = await shareResultsImage({ game: title, accent, title: shareTitle, lines: hl.map(h => `${h.icon} ${h.label} · ${h.who}`), rows: sorted.map(x => ({ name: x.name, extra: x.extra, place: x.place, score: typeof x.score === 'number' ? x.score : x.score != null ? Number(x.score) || null : null, avatar: x.avatar, avatarUrl: x.avatarUrl })) });
    setNote(r === 'downloaded' ? 'სურათი ჩამოიტვირთა' : r === 'failed' ? 'ვერ მოხერხდა' : null);
    if (r !== 'shared') window.setTimeout(() => setNote(null), 2500);
  };
  const btn = (bg: string, border: string): React.CSSProperties => ({ height: 46, borderRadius: 14, background: bg, border: `1.5px solid ${border}`, color: '#fff', width: '100%' });
  return (
    <div className="flex flex-col w-full" style={{ gap: 12 }} data-testid={testId}>
      <div className="text-center">
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: '#fff' }}>🏆 {title}</p>
      </div>
      <div className="flex items-end justify-center" style={{ gap: 8, paddingTop: 6 }} data-testid="results-podium">
        {order.map(r => {
          const p = r.place, big = p === 1, h = p === 1 ? 84 : p === 2 ? 62 : 48;
          return (
            <div key={r.userId} className="flex flex-col items-center" style={{ flex: 1, minWidth: 0, maxWidth: 130, cursor: onPick ? 'pointer' : undefined }} onClick={onPick ? () => onPick(r.userId) : undefined} data-testid="results-row" data-place={p}>
              <span style={{ fontSize: big ? 26 : 20 }}>{MEDAL[p - 1] ?? p}</span>
              <PlayerAvatar name={r.name} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={r.frame} size={big ? 68 : 54} />
              <p className="font-display font-bold truncate w-full text-center" style={{ fontSize: 13, margin: '4px 0 0', color: r.userId === mine ? accent : '#fff' }}><TableName userId={r.userId} name={r.name} />{r.userId === mine ? ' · შენ' : ''}</p>
              {r.score != null && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: accent }}>{r.score}</p>}
              {r.extra && <p className="font-mono text-center" style={{ fontSize: 10.5, margin: 0, color: 'rgba(255,255,255,.55)' }}>{r.extra}</p>}
              <div style={{ width: '100%', height: h, marginTop: 4, borderRadius: '10px 10px 0 0', background: `linear-gradient(180deg, ${accent}${big ? 'cc' : '77'}, ${accent}22)` }} />
            </div>
          );
        })}
      </div>
      {rest.length > 0 && (
        <div className="flex flex-col" style={{ gap: 5 }}>
          {rest.map(r => (
            <div key={r.userId} className="flex items-center" style={{ gap: 8, padding: '6px 10px', borderRadius: 12, background: r.userId === mine ? `${accent}26` : 'rgba(255,255,255,.06)', border: `1px solid ${r.userId === mine ? accent : 'rgba(255,255,255,.1)'}`, cursor: onPick ? 'pointer' : undefined }} onClick={onPick ? () => onPick(r.userId) : undefined} data-testid="results-row" data-place={r.place}>
              <span className="font-display font-black text-center" style={{ width: 24, fontSize: 14, color: 'rgba(255,255,255,.55)' }}>{r.place}</span>
              <PlayerAvatar name={r.name} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={r.frame} size={28} />
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0, color: '#fff' }}><TableName userId={r.userId} name={r.name} />{r.userId === mine ? ' · შენ' : ''}</p>
                {r.extra && <p className="font-mono truncate" style={{ fontSize: 10.5, margin: 0, color: 'rgba(255,255,255,.55)' }}>{r.extra}</p>}
              </div>
              {r.score != null && <span className="font-mono font-bold" style={{ fontSize: 14, color: accent }}>{r.score}</span>}
            </div>
          ))}
        </div>
      )}
      {hl.length > 0 && (
        <div data-testid="results-highlights">
          <p className="font-display font-bold text-center" style={{ fontSize: 12.5, margin: '0 0 6px', color: 'rgba(255,255,255,.7)' }}>⭐ ყველაზე მაგარი მომენტი</p>
          <div className="flex flex-wrap justify-center" style={{ gap: 6 }}>
            {hl.map((h, i) => (
              <span key={i} className="font-mono" style={{ fontSize: 12, padding: '5px 10px', borderRadius: 14, color: '#fff', background: `${accent}22`, border: `1px solid ${accent}66` }}>{h.icon} {h.label} · <b>{h.who}</b></span>
            ))}
          </div>
        </div>
      )}
      {children}
      <div className="flex flex-col" style={{ gap: 8 }}>
        {!spectator && (isHost
          ? onRematch && <button onClick={onRematch} data-testid="results-rematch" className="font-display font-black active:scale-95 transition-transform" style={btn(`linear-gradient(135deg, ${accent}, ${accent}aa)`, accent)}>{rematchLabel ?? '🎲 კიდევ ერთხელ'}</button>
          : onRematch ? <p className="font-mono text-center" style={{ fontSize: 12.5, margin: 0, color: 'rgba(255,255,255,.6)' }}>ჰოსტი იწყებს…</p> : null)}
        <button onClick={() => { void share(); }} data-testid="results-share" className="font-display font-bold active:scale-95 transition-transform" style={btn('rgba(255,255,255,.1)', 'rgba(255,255,255,.3)')}>📤 გააზიარე შედეგი{note ? ` · ${note}` : ''}</button>
        {!spectator && onLobby && <button onClick={onLobby} data-testid="results-lobby" className="font-display font-bold active:scale-95 transition-transform" style={btn('rgba(255,255,255,.06)', 'rgba(255,255,255,.2)')}>↩ ლობიში დაბრუნება{left > 0 ? <span className="font-mono" style={{ fontSize: 11, opacity: 0.55 }}> · {left}წმ</span> : ''}</button>}
        {onExit && <button onClick={onExit} data-testid="results-exit" className="font-display font-bold text-white/70 active:scale-95 transition-transform" style={{ height: 38 }}>გასვლა</button>}
      </div>
      {more}
      <div style={{ height: 56 }} aria-hidden />
    </div>
  );
}
