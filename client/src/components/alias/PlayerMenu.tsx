import { TableName } from '@/components/ui/tableUi';
import { useState } from 'react';
import { useAliasStore } from '@/store/aliasStore';
import { ReportModal } from '@/components/ui/ReportModal';
import { haptic } from '@/lib/haptics';
import { PlayerAvatar } from './PlayerAvatar';
import { CrownIcon } from './icons';
import { MenuGifts } from '@/components/gifts/ProfileGifts';

export interface MenuTarget {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  /** At the table, rather than watching it. */
  isPlayer: boolean;
  isHost: boolean;
}

/**
 * What can be done with a person at the table, from tapping them: wake them up, remove them (the
 * host and staff), hand them the table (the host), look at their profile. Each action is shown
 * only to someone who may do it — the server checks again, so this is a courtesy, not the guard.
 */
export function PlayerMenu({ target, viewer, onClose, onProfile }: {
  target: MenuTarget;
  viewer: { id: string; isHost: boolean; canModerate: boolean; isPlayer: boolean };
  onClose: () => void;
  onProfile: (userId: string) => void;
}) {
  const { nudge, kick, transferHost } = useAliasStore.getState();   // actions never change: no need to follow the store
  const [note, setNote] = useState<string | null>(null);
  const [confirmKick, setConfirmKick] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMe = target.userId === viewer.id;
  const [reporting, setReporting] = useState(false);
  const canReport = !isMe && !String(target.userId).startsWith('bot') && !String(target.userId).startsWith('lkbot');

  const canWake = viewer.isPlayer && target.isPlayer && !isMe;
  const canHand = viewer.isHost && target.isPlayer && !isMe;
  const canKick = viewer.canModerate && !isMe;

  const wake = async () => {
    setBusy(true);
    const r = await nudge(target.userId);
    setBusy(false);
    haptic('selection');
    if (r === 'ok') { setNote('გაიგზავნა ✓'); setTimeout(onClose, 700); }
    else setNote(r === 'cooldown' ? 'ახლახან გააღვიძე — ცოტა ხანს დაელოდე' : 'ვერ გაიგზავნა');
  };
  const remove = async () => {
    if (!confirmKick) { setConfirmKick(true); return; }
    setBusy(true);
    const ok = await kick(target.userId);
    setBusy(false);
    if (ok) onClose(); else setNote('ვერ მოხერხდა');
  };
  const hand = async () => {
    setBusy(true);
    const ok = await transferHost(target.userId);
    setBusy(false);
    if (ok) onClose(); else setNote('ვერ მოხერხდა');
  };

  const Row = ({ label, onClick, color = '#fff', border = 'rgba(255,255,255,0.12)', bg = 'rgba(255,255,255,0.04)' }: {
    label: string; onClick: () => void; color?: string; border?: string; bg?: string;
  }) => (
    <button onClick={onClick} disabled={busy}
      className="w-full py-3 rounded-xl font-display font-bold text-[14px] active:scale-[0.98] transition-transform disabled:opacity-50"
      style={{ color, background: bg, border: `1px solid ${border}` }}>
      {label}
    </button>
  );

  return (
    <>
    <div className="absolute inset-0 z-30 flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.8)' }} onClick={onClose}>
      <div className="w-full max-w-xs rounded-2xl p-5 overflow-y-auto" style={{ maxHeight: '100%', background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(77,159,255,0.35)' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 mb-4">
          <PlayerAvatar pid={target.userId} name={target.nickname} avatar={target.avatar} avatarUrl={target.avatarUrl} frame={target.frame} size={46} />
          <div className="flex-1 min-w-0">
            <p className="flex items-center gap-1.5 font-display font-bold text-white text-base">
              <TableName userId={target.userId} name={target.nickname} className="truncate" />
              {target.isHost && <CrownIcon size={16} />}
            </p>
            <p className="font-mono text-[12px] text-white/65">
              {isMe ? 'შენ' : target.isHost ? 'ჰოსტი' : target.isPlayer ? 'მოთამაშე' : 'მაყურებელი'}
            </p>
          </div>
          <button onClick={onClose} aria-label="დახურვა" className="w-11 h-11 rounded-full flex items-center justify-center text-white/70 text-sm" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>✕</button>
        </div>

        <div className="space-y-2">
          {canWake && <Row label="⏰ მოფხიზლება" onClick={wake} color="#8fc2ff" border="rgba(77,159,255,0.4)" bg="rgba(77,159,255,0.1)" />}
          {canHand && <Row label="👑 ჰოსტის გადაცემა" onClick={hand} color="#f5c542" border="rgba(245,197,66,0.4)" bg="rgba(245,197,66,0.08)" />}
          {canKick && (
            <Row label={confirmKick ? '🚫 დაადასტურე გაქიქვა' : '🚫 გაქიქვა'} onClick={remove} color="#ff8ca3" border="rgba(255,93,108,0.45)" bg={confirmKick ? 'rgba(255,45,85,0.22)' : 'rgba(255,93,108,0.08)'} />
          )}
          {canReport && <Row label="🚩 ჩივილი" onClick={() => setReporting(true)} color="#ffb3bd" border="rgba(255,93,108,0.35)" bg="rgba(255,93,108,0.06)" />}
          <Row label="👤 პროფილი" onClick={() => { onClose(); onProfile(target.userId); }} />
        </div>
        <MenuGifts userId={target.userId} nickname={target.nickname} avatar={target.avatar} avatarUrl={target.avatarUrl} isMe={isMe} isBot={false} onClose={onClose} />
        {note && <p className="font-mono text-[12px] text-center text-white/60 mt-3">{note}</p>}
      </div>
    </div>
    {reporting && <ReportModal targetProfileId={target.userId} targetName={target.nickname} roomId={null} onClose={() => setReporting(false)} onSuccess={m => { setReporting(false); setNote(m); }} />}
    </>
  );
}
