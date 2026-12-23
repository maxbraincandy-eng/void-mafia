import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { applyOpened, ceremonyOrder, withHidden } from '@/lib/giftLogic';
import type { Res, UserGift } from '@/types/index';
import type { Contact } from '@/lib/giftLogic';

/** Who a gift is being sent to. */
export interface GiftTarget { id: string; name: string; avatar?: string; avatarUrl?: string | null }
export type GiftCenterTab = 'new' | 'collection' | 'send';

interface GiftState {
  /** Sealed boxes waiting — the number on the red dot. */
  unread: number;
  inbox: UserGift[];
  collection: UserGift[];
  inboxLoaded: boolean;
  collectionLoaded: boolean;
  /** "My people": whom the viewer plays with / writes to, best first. */
  contacts: Contact[];
  contactsLoaded: boolean;
  /** Set => the gift market is open, sending to this person. */
  marketTarget: GiftTarget | null;
  centerOpen: boolean;
  centerTab: GiftCenterTab;
  /** The boxes being opened, in order (the ceremony plays them one after another). */
  ceremony: UserGift[] | null;
  /** The newest arrival, for a short on-screen toast. */
  arrival: UserGift | null;
  /** Bumped when the viewer's own display changes, so any profile showing it refetches. */
  displayVersion: number;

  openMarket: (target: GiftTarget) => void;
  closeMarket: () => void;
  openCenter: (tab?: GiftCenterTab) => void;
  closeCenter: () => void;
  refreshUnread: () => Promise<void>;
  loadInbox: () => Promise<void>;
  loadCollection: () => Promise<void>;
  loadContacts: () => Promise<void>;
  /** Open one box: the server stamps it, the ceremony plays. */
  openOne: (id: string) => Promise<boolean>;
  /** Open every box; the ceremony plays them oldest first. */
  openAll: () => Promise<boolean>;
  endCeremony: () => void;
  setHidden: (id: string, hidden: boolean) => Promise<boolean>;
  /** Favourite (shown in the profile header). Returns why not, or null when done. */
  setPinned: (id: string, pinned: boolean) => Promise<string | null>;
  dismissArrival: () => void;
}

export const useGiftStore = create<GiftState>((set, get) => ({
  unread: 0,
  inbox: [],
  collection: [],
  inboxLoaded: false,
  collectionLoaded: false,
  contacts: [],
  contactsLoaded: false,
  marketTarget: null,
  centerOpen: false,
  centerTab: 'new',
  ceremony: null,
  arrival: null,
  displayVersion: 0,

  openMarket: (target) => set({ marketTarget: target }),
  closeMarket: () => set({ marketTarget: null }),
  openCenter: (tab) => {
    set({ centerOpen: true, centerTab: tab ?? (get().unread > 0 ? 'new' : 'collection') });
    void get().loadInbox();
    void get().loadCollection();
    if (tab === 'send') void get().loadContacts();
  },
  closeCenter: () => set({ centerOpen: false }),

  refreshUnread: async () => {
    try {
      const r = await emitWithAck<undefined, Res<{ count: number }>>('gifts:unread');
      if (r.ok) set({ unread: r.data.count });
    } catch { /* the dot just stays as it was */ }
  },

  loadInbox: async () => {
    try {
      const r = await emitWithAck<undefined, Res<UserGift[]>>('gifts:inbox');
      if (r.ok) set({ inbox: r.data, inboxLoaded: true, unread: r.data.length });
    } catch { /* keep what is shown */ }
  },

  loadCollection: async () => {
    try {
      const r = await emitWithAck<undefined, Res<UserGift[]>>('gifts:collection');
      if (r.ok) set({ collection: r.data, collectionLoaded: true });
    } catch { /* keep what is shown */ }
  },

  loadContacts: async () => {
    try {
      const r = await emitWithAck<undefined, Res<Contact[]>>('gifts:suggest');
      if (r.ok) set({ contacts: r.data, contactsLoaded: true });
      else set({ contactsLoaded: true });
    } catch { set({ contactsLoaded: true }); }
  },

  openOne: async (id) => {
    try {
      const r = await emitWithAck<{ id: string }, Res<{ gift: UserGift; unread: number }>>('gifts:open', { id });
      if (!r.ok) return false;
      const next = applyOpened(get().inbox, get().collection, [r.data.gift]);
      set({ ...next, unread: r.data.unread, ceremony: [r.data.gift], displayVersion: get().displayVersion + 1 });
      return true;
    } catch { return false; }
  },

  openAll: async () => {
    try {
      const r = await emitWithAck<undefined, Res<{ gifts: UserGift[]; unread: number }>>('gifts:open_all');
      if (!r.ok || r.data.gifts.length === 0) return false;
      const next = applyOpened(get().inbox, get().collection, r.data.gifts);
      set({ ...next, unread: r.data.unread, ceremony: ceremonyOrder(r.data.gifts), displayVersion: get().displayVersion + 1 });
      return true;
    } catch { return false; }
  },

  endCeremony: () => set({ ceremony: null }),

  setPinned: async (id, pinned) => {
    try {
      const r = await emitWithAck<{ id: string; pinned: boolean }, Res<UserGift>>('gifts:set_pinned', { id, pinned });
      if (!r.ok) return r.error;
      set(st => ({ collection: st.collection.map(g => (g.id === id ? { ...g, pinned: r.data.pinned } : g)), displayVersion: st.displayVersion + 1 }));
      return null;
    } catch { return 'კავშირი გაწყდა — სცადე თავიდან.'; }
  },

  setHidden: async (id, hidden) => {
    const before = get().collection;
    set({ collection: withHidden(before, id, hidden) });
    try {
      const r = await emitWithAck<{ id: string; hidden: boolean }, Res<UserGift>>('gifts:set_hidden', { id, hidden });
      if (!r.ok) { set({ collection: before }); return false; }
      set({ displayVersion: get().displayVersion + 1 });
      return true;
    } catch { set({ collection: before }); return false; }
  },

  dismissArrival: () => set({ arrival: null }),
}));

/** A gift arrived (server push): count it, remember it for the toast, keep an open inbox in step. */
function onNew({ gift, unread }: { gift: UserGift; unread: number }): void {
  const s = useGiftStore.getState();
  useGiftStore.setState({
    unread,
    arrival: gift,
    inbox: s.inbox.some(g => g.id === gift.id) ? s.inbox : [gift, ...s.inbox],
  });
}
function onUnread({ count }: { count: number }): void {
  const s = useGiftStore.getState();
  useGiftStore.setState({ unread: count });
  // Opened on another device: reload what this one shows.
  if (s.inboxLoaded && s.inbox.length !== count) void s.loadInbox();
}

let wired = false;
/** Hook the server pushes up once; returns nothing to undo because the store lives as long as the app. */
export function wireGiftSocket(): void {
  if (wired) return;
  wired = true;
  socket.on('gifts:new' as any, onNew);
  socket.on('gifts:unread' as any, onUnread);
}
