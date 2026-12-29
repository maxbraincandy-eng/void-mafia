import { useState } from 'react';
import { GameChat, ChatBadge, useUnread, type DrawerLine } from '@/components/chat/ChatDrawer';
import { Icon } from '@/components/ui/kit';
import { useSilenced } from '@/store/ownerStore';
import { emitWithAck } from '@/lib/socket';
import { useGameStore } from '@/store/gameStore';

/** A watcher's chat in classic mafia: its own button, the drawer with the whole history, the floating new lines. */
export function SpectatorChat({ title }: { title: string }) {
  const lines = useGameStore(s => s.room?.spectatorChat);
  const meId = useGameStore(s => s.myPlayer()?.id);
  const silent = useSilenced();
  const [open, setOpen] = useState(false);
  const chatLines: DrawerLine[] = (lines ?? []).map(m => ({ key: m.id, name: m.senderName, text: m.text, mine: m.senderId === meId }));
  const unread = useUnread(chatLines, open);
  const send = async (text: string) => {
    try {
      const r = await emitWithAck<any, any>('chat:send', { text, channel: 'spectator' });
      return r?.ok ? null : String(r?.error ?? 'ვერ გაიგზავნა');
    } catch { return 'ვერ გაიგზავნა'; }
  };
  const bottom = 'max(1.5rem, calc(env(safe-area-inset-bottom) + 0.75rem))';
  return (<>
    <button onClick={() => setOpen(true)} aria-label="ჩატი" data-testid="spec-chat-open" className="fixed right-4 z-40 w-14 h-14 rounded-full flex items-center justify-center active:scale-90 transition-transform text-white"
      style={{ bottom, background: 'rgba(30,14,58,0.96)', border: '1.5px solid rgba(168,85,247,0.6)', boxShadow: '0 4px 16px rgba(0,0,0,0.5)' }}>
      <Icon name="chat" size={22} />
      <ChatBadge n={unread} />
    </button>
    <GameChat open={open} onClose={() => setOpen(false)} lines={chatLines} onSend={send} title={title} placeholder="მაყურებლების ჩატი…" maxLength={200}
      readOnlyNote={silent ? 'მხოლოდ კითხვა შეგიძლია' : undefined} floatStyle={{ top: 'auto', right: 84, bottom }} />
  </>);
}
