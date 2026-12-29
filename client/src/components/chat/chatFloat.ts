import { create } from 'zustand';

/** «ამომხტარი მესიჯები»: the lines that float over a game while the chat drawer is closed. Remembered on the phone. */
const KEY = 'void_chat_float';
const read = (): boolean => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };

export const useChatFloat = create<{ on: boolean; set: (on: boolean) => void }>(set => ({
  on: read(),
  set: on => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode */ } set({ on }); },
}));
