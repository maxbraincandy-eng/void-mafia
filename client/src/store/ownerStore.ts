import { create } from 'zustand';

/**
 * The server says when the owner is unseen (a private room, or Invisible / Ghost): the 😊 / 💬 / mic controls are hidden,
 * and in a private room (`watchOnly`) take-a-seat too. It refuses all of them anyway.
 */
export const useOwnerStore = create<{ silenced: boolean; watchOnly: boolean }>(() => ({ silenced: false, watchOnly: false }));
export const useSilenced = (): boolean => useOwnerStore(s => s.silenced);
export const useWatchOnly = (): boolean => useOwnerStore(s => s.watchOnly);
