import { useOwnerStore } from '@/store/ownerStore';
import { useEffect } from 'react';
import { socket } from '@/lib/socket';
import { rememberedStealth, stealthToRestore, type StealthPref } from '@/lib/stealthPref';

/**
 * Puts the owner's stealth back after the server has forgotten it (a restart): once now, and after every sign-in —
 * which is what a restart's reconnect ends in. Only ever switches something ON, and only what the owner had on.
 */
export function useStealthRestore(isOwner: boolean): void {
  useEffect(() => {
    if (!isOwner) return;
    const silenced = (d: { silenced: boolean; watchOnly?: boolean }) => useOwnerStore.setState({ silenced: !!d?.silenced, watchOnly: !!d?.watchOnly });
    (socket as any).on('owner:silenced', silenced);
    const restore = () => {
      socket.emit('owner:silenced_get' as any, (res: { ok: boolean; data?: { silenced: boolean; watchOnly?: boolean } }) => { if (res?.ok && res.data) silenced(res.data); });
      const want = rememberedStealth();
      if (!want || (!want.invisible && !want.ghost)) return;
      socket.emit('mod:get_ghost' as any, (res: { ok: boolean; data?: StealthPref }) => {
        if (!res?.ok || !res.data) return;
        const what = stealthToRestore(want, res.data);
        if (what === 'ghost') socket.emit('mod:set_ghost' as any, { enabled: true }, () => {});
        else if (what === 'invisible') socket.emit('mod:set_invisible' as any, { enabled: true }, () => {});
      });
    };
    restore();
    window.addEventListener('vm:auth-ready', restore);
    return () => { window.removeEventListener('vm:auth-ready', restore); (socket as any).off('owner:silenced', silenced); };
  }, [isOwner]);
}
