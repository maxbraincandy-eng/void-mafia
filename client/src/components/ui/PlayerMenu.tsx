import { TableName } from '@/components/ui/tableUi';
import { useState } from 'react';
import { ReportModal } from '@/components/ui/ReportModal';
import { haptic } from '@/lib/haptics';
import { isBotId } from '@/store/tableExtras';
import type { TableStore } from '@/store/tableExtras';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { MenuGifts } from '@/components/gifts/ProfileGifts';
import { Button, Icon, Modal, type IconName } from '@/components/ui/kit';

export interface MenuTarget {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  /** At the table, rather than watching it. */
  isPlayer: boolean;
  isHost: boolean;
  /** For a game whose rule for "who can be handed the table" is not "whoever is at it" (რა? სად? როდის?: a watcher can hold it, a team player only in the lobby). */
  canHandOver?: boolean;
}

/**
 * What can be done with a person at the table, from tapping them: wake them up, remove them (the host and
 * staff), hand them the table (the host), look at their profile. Each action is shown only to someone who may do
 * it — the server checks again, so this is a courtesy, not the guard.
 *
 * It is the same menu in every table game (ალიასი's, lifted out): the game says what its three actions do, which
 * is what its store's `nudge`, `kick` and `transferHost` are.
 */
export function PlayerMenu({ target, viewer, actions, tone = 'rgba(77,159,255,0.35)', onClose, onProfile }: {
  target: MenuTarget;
  viewer: { id: string; isHost: boolean; canModerate: boolean; isPlayer: boolean };
  actions: Pick<TableStore, 'nudge' | 'kick' | 'transferHost'>;
  /** The border of the card: the game's colour. */
  tone?: string;
  onClose: () => void;
  onProfile: (userId: string) => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [confirmKick, setConfirmKick] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMe = target.userId === viewer.id;
  const [reporting, setReporting] = useState(false);
  const isBot = isBotId(target.userId);
  const canReport = !isMe && !isBot && !String(target.userId).startsWith('bot') && !String(target.userId).startsWith('lkbot');

  const canWake = viewer.isPlayer && target.isPlayer && !isMe && !isBot;
  const canHand = viewer.isHost && (target.canHandOver ?? target.isPlayer) && !isMe && !isBot;
  const canKick = viewer.canModerate && !isMe;

  const wake = async () => {
    setBusy(true);
    const r = await actions.nudge(target.userId);
    setBusy(false);
    haptic('selection');
    if (r === 'ok') { setNote('გაიგზავნა'); setTimeout(onClose, 700); }
    else setNote(r === 'cooldown' ? 'ახლახან გააღვიძე — ცოტა ხანს დაელოდე' : 'ვერ გაიგზავნა');
  };
  const remove = async () => {
    if (!confirmKick) { setConfirmKick(true); return; }
    setBusy(true);
    const ok = await actions.kick(target.userId);
    setBusy(false);
    if (ok) onClose(); else setNote('ვერ მოხერხდა');
  };
  const hand = async () => {
    setBusy(true);
    const ok = await actions.transferHost(target.userId);
    setBusy(false);
    if (ok) onClose(); else setNote('ვერ მოხერხდა');
  };

  const row = (icon: IconName, label: string, onClick: () => void, variant: 'secondary' | 'tonal' | 'danger' = 'secondary', accent?: string) => (
    <Button key={label} block variant={variant} accent={accent} icon={icon} disabled={busy} onClick={onClick}>{label}</Button>
  );
  const role = isMe ? 'შენ' : isBot ? 'ბოტი' : target.isHost ? 'ჰოსტი' : target.isPlayer ? 'მოთამაშე' : 'მაყურებელი';

  return (
    <>
    <Modal open={!reporting} onClose={onClose} accent={tone} testId="player-menu"
      lead={<PlayerAvatar pid={target.userId} name={target.nickname} avatar={target.avatar} avatarUrl={target.avatarUrl} frame={target.frame} size={46} />}
      title={<span className="flex items-center gap-1.5"><TableName userId={target.userId} name={target.nickname} className="truncate" />{target.isHost && <CrownIcon size={16} />}</span>}
      subtitle={<span className="flex items-center gap-1">{isBot && <Icon name="bot" size={12} />}{role}</span>}>
      <div className="space-y-2">
        {canWake && row('bell', 'მოფხიზლება', wake, 'tonal', '#8fc2ff')}
        {canHand && row('crown', 'ჰოსტის გადაცემა', hand, 'tonal', '#f5c542')}
        {canKick && row('ban', confirmKick ? 'დაადასტურე გაქიქვა' : 'გაქიქვა', remove, 'danger')}
        {canReport && row('flag', 'ჩივილი', () => setReporting(true))}
        {!isBot && row('user', 'პროფილი', () => { onClose(); onProfile(target.userId); })}
      </div>
      <MenuGifts userId={target.userId} nickname={target.nickname} avatar={target.avatar} avatarUrl={target.avatarUrl} isMe={isMe} isBot={isBot} onClose={onClose} />
      {note && <p role="status" className="font-mono text-[13px] text-center text-white/70 mt-3">{note}</p>}
    </Modal>
    {reporting && <ReportModal targetProfileId={target.userId} targetName={target.nickname} roomId={null} onClose={() => setReporting(false)} onSuccess={m => { setReporting(false); setNote(m); }} />}
    </>
  );
}
