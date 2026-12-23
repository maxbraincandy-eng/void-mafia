/** Staff and clan moderation from a profile: the same socket events and rank rules as before. */
import { useState } from 'react';
import { socket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useGameStore } from '@/store/gameStore';
import type { ModeratorLevel, Res, WarnCategory } from '@/types/index';

const MOD_RANK: Record<ModeratorLevel, number> = { moderator: 0, senior_moderator: 1, admin: 2, owner: 3 };
export const modRank = (lvl: ModeratorLevel | null | undefined): number => (lvl ? (MOD_RANK[lvl] ?? -1) : -1);

const WARN_CATEGORIES: Array<[WarnCategory, string]> = [
  ['offensive_language', 'შეურაცხმყოფელი ენა'], ['voice_abuse', 'ხმის ბოროტად გამოყენება'], ['spam', 'სპამი'], ['game_sabotage', 'თამაშის ჩაშლა'],
  ['harassment', 'შევიწროება'], ['inappropriate_avatar_name', 'შეუფერებელი ფოტო/სახელი'], ['bug_abuse', 'ბაგის გამოყენება'], ['other', 'სხვა'],
];
const BAN_DURATIONS: Array<[number, string]> = [[900, '15 წუთი'], [3600, '1 საათი'], [21600, '6 საათი'], [86400, '24 საათი'], [604800, '7 დღე'], [-1, 'სამუდამოდ (მხოლოდ მფლობელი)']];

type Action = 'warn' | 'kick' | 'ban' | 'clanWarn' | 'clanKick';
const LABEL: Record<Action, string> = { warn: 'გაფრთხილება', kick: 'გაგდება', ban: 'დაბანა', clanWarn: 'კლანის გაფრთხილება', clanKick: 'კლანის ოთახიდან გაგდება' };

/** Whether this viewer moderates a clan room the player may be in. */
export function useClanPower(): boolean {
  const room = useGameStore(s => s.room);
  const myClanId = useAuthStore(s => s.myClanId);
  const role = useAuthStore(s => s.myClanRole);
  return !!(room?.clanRoom && room.clanId && room.clanId === myClanId && (role === 'owner' || role === 'admin' || role === 'moderator'));
}

export function ModTools({ playerId, targetLevel, onDone }: { playerId: string; targetLevel: ModeratorLevel | null | undefined; onDone: (removed: boolean) => void }) {
  const myRank = modRank(useAuthStore(s => s.profile?.moderatorLevel));
  const clan = useClanPower();
  const addToast = useGameStore(s => s.addToast);
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [category, setCategory] = useState<WarnCategory>('other');
  const [duration, setDuration] = useState(3600);
  const [busy, setBusy] = useState(false);
  const staff = myRank >= 0;
  const canAct = modRank(targetLevel) < myRank;
  if (!staff && !clan) return null;

  const open = (a: Action) => { setAction(a); setReason(''); setCategory('other'); setDuration(3600); };
  const send = () => {
    if (!action || !reason.trim()) { addToast('მიუთითე მიზეზი', 'error'); return; }
    if (action === 'ban' && duration === -1 && myRank < 3) { addToast('სამუდამო ბანი მხოლოდ მფლობელს შეუძლია', 'error'); return; }
    const [event, payload, done]: [string, object, string] =
      action === 'warn' ? ['mod:warn', { targetProfileId: playerId, reason, category }, 'გაფრთხილება გაიგზავნა']
      : action === 'kick' ? ['mod:kick_player', { targetProfileId: playerId, reason }, 'მოთამაშე გაგდებულია']
      : action === 'ban' ? ['mod:ban', { targetProfileId: playerId, reason, duration: duration === -1 ? 365 * 24 * 3600 : duration }, 'მოთამაშე დაბანილია']
      : action === 'clanWarn' ? ['clanRoom:warn', { targetPlayerId: playerId, reason }, 'კლანის გაფრთხილება გაიგზავნა']
      : ['clanRoom:kick', { targetPlayerId: playerId, reason }, 'მოთამაშე გაყვანილია ოთახიდან'];
    setBusy(true);
    socket.emit(event as any, payload as any, (res: Res<null>) => {
      setBusy(false);
      if (!res.ok) { addToast(res.error, 'error'); return; }
      addToast(done, 'success');
      setAction(null);
      onDone(action === 'ban' || action === 'clanKick');
    });
  };

  const buttons: Action[] = [
    ...(staff ? (['warn', 'kick', ...(myRank >= 1 ? ['ban'] : [])] as Action[]) : []),
    ...(clan ? (['clanWarn', 'clanKick'] as Action[]) : []),
  ];
  return (
    <div data-testid="pl-mod" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p className="pl-h" style={{ margin: '8px 0 2px' }}>მოდერაცია{staff && !canAct && <small>რანგით დაცული</small>}</p>
      {!action ? buttons.map(a => (
        <button key={a} type="button" className="pl-btn" data-v={a === 'ban' ? 'danger' : 'warn'} disabled={!a.startsWith('clan') && !canAct} onClick={() => open(a)}>{LABEL[a]}</button>
      )) : (
        <>
          {action === 'warn' && (
            <select className="pf-input" value={category} onChange={e => setCategory(e.target.value as WarnCategory)} aria-label="დარღვევა">
              {WARN_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
          {action === 'ban' && (
            <select className="pf-input" value={duration} onChange={e => setDuration(Number(e.target.value))} aria-label="ვადა">
              {BAN_DURATIONS.filter(([v]) => myRank >= 3 || (v !== -1 && v <= (myRank >= 2 ? 7 * 86400 : 86400))).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
          <input className="pf-input" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder="მიზეზი…" />
          {action === 'kick' && <p className="pf-s">მოთამაშე ოთახიდან და ხმიდან გავა.</p>}
          {action === 'clanWarn' && <p className="pf-s">გაფრთხილებაში გამოჩნდება კლანი და შენი როლი.</p>}
          {action === 'clanKick' && <p className="pf-s">მოთამაშე მხოლოდ ამ კლანის ოთახიდან გავა.</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="pl-btn" onClick={() => setAction(null)}>გაუქმება</button>
            <button type="button" className="pl-btn" data-v="danger" disabled={busy || !reason.trim()} onClick={send}>{busy ? '…' : LABEL[action]}</button>
          </div>
        </>
      )}
    </div>
  );
}
