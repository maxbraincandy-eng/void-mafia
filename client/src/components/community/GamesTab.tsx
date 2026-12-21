import { useShallow } from 'zustand/react/shallow';
import { PrivateToggle } from '@/components/ui/TablePrivacy';
import { JOIN_BY_CODE } from '@/lib/tablePrivacy';
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { emitWithAck } from '@/lib/socket';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const AristocracyTest = lazy(() => import('@/components/quiz/AristocracyTest').then(m => ({ default: m.AristocracyTest })));
const DilemmasHub = lazy(() => import('@/components/dilemmas/DilemmasHub').then(m => ({ default: m.DilemmasHub })));
const PhilosophyHub = lazy(() => import('@/components/philosophy/PhilosophyHub').then(m => ({ default: m.PhilosophyHub })));
const PhiloTestExperience = lazy(() => import('@/components/philotest/PhiloTestExperience').then(m => ({ default: m.PhiloTestExperience })));
const VoidIQHub = lazy(() => import('@/components/iq/VoidIQHub').then(m => ({ default: m.VoidIQHub })));
const WatchPartyLauncher = lazy(() => import('@/components/watchparty/WatchPartyLauncher').then(m => ({ default: m.WatchPartyLauncher })));
const LogicAcademy = lazy(() => import('@/components/logic/LogicAcademy').then(m => ({ default: m.LogicAcademy })));
const MergeEvolution = lazy(() => import('@/components/merge/MergeEvolution').then(m => ({ default: m.MergeEvolution })));
const MaxPuzzleExperience = lazy(() => import('@/components/maxpuzzle/MaxPuzzleExperience').then(m => ({ default: m.MaxPuzzleExperience })));
const NoirAdventure = lazy(() => import('@/components/noir/NoirAdventure').then(m => ({ default: m.NoirAdventure })));
const SkyMap = lazy(() => import('@/components/sky/SkyMap'));
const CameraSpace = lazy(() => import('@/components/camera/CameraSpace'));
const DumbTest = lazy(() => import('@/components/dumbtest/DumbTest'));
const WordGame = lazy(() => import('@/components/word/WordGame'));
const WhoSaidGame = lazy(() => import('@/components/whosaid/WhoSaidGame'));
const TrickOrTreat = lazy(() => import('@/components/halloween/TrickOrTreat'));
import { isHalloweenSeason } from '@/components/halloween/season';
const MarsTerminal = lazy(() => import('@/components/mars/MarsTerminal').then(m => ({ default: m.MarsTerminal })));
const SkittlesGame = lazy(() => import('@/components/skittles/SkittlesGame').then(m => ({ default: m.SkittlesGame })));
import { KingOfGamesCard } from './KingOfGames';
import { IQLogo } from '@/components/iq/IQLogo';
import { LogicLogo } from '@/components/logic/LogicLogo';
import { MaxSeal } from '@/components/maxpuzzle/MaxSeal';
import { VRBustIcon } from '@/components/ui/VRBustIcon';
import { PhilosopherIcon } from '@/components/philosophy/PhilosopherIcon';
import { UnoLogo } from '@/components/ui/UnoLogo';
import { NinjaEmblem } from '@/components/ui/NinjaEmblem';
import { SageIcon } from '@/components/philotest/SageIcon';
import { SkittlesIcon } from '@/components/skittles/SkittlesArt';
import { YavelaIcon } from '@/components/yavela/YavelaIcon';
import { SenseiIcon } from '@/components/sensei/SenseiIcon';
import { TokoIcon } from '@/components/toko/TokoIcon';
import { IceIcon } from '@/components/ice/IceIcon';
import { BxIcon } from '@/components/ballistix/BxIcon';
import { GalIcon } from '@/components/gallery/galUi';
import { TelIcon } from '@/components/telephone/telUi';
import { AucIcon } from '@/components/auction/aucUi';
import { TrustIcon } from '@/components/trust/trustUi';
import { OneIcon } from '@/components/one/oneUi';
import { GspIcon } from '@/components/gsp/gspUi';
import { MFN_VISIBLE } from '@/lib/featureFlags';
import { MfnIcon } from '@/components/mfn/mfnArt';
import { S as MFN_S } from '@/components/mfn/mfnStrings';
import { BnkIcon } from '@/components/bunker/bnkUi';
import { S as BNK_S } from '@/components/bunker/bnkStrings';
import { S as ONE_S } from '@/components/one/oneStrings';
import { S as GSP_S } from '@/components/gsp/gspStrings';
import { LkIcon } from '@/components/lk/lkUi';
import { GuessIcon } from '@/components/guess/guessUi';
import { CrossedFingersIcon } from '@/components/lies/CrossedFingersIcon';
import { useT } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useCheckersStore } from '@/store/checkersStore';
import { useJokerStore } from '@/store/jokerStore';
import { useWWWStore } from '@/store/wwwStore';
import { useUnoStore } from '@/store/unoStore';
import { useBlackoutStore } from '@/store/blackoutStore';
import { useAliasStore } from '@/store/aliasStore';
import { useGameDock } from '@/store/gameDockStore';
import type { AliasListItem, AliasWatchItem } from '@/types/alias';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { VorStar } from '@/components/alias/vorUi';
import { AliasEntry } from '@/components/alias/AliasEntry';
import { TableWatchRow } from '@/components/ui/tableUi';
import { useSpyfallStore } from '@/store/spyfallStore';
import { usePokerStore } from '@/store/pokerStore';
import type { SpyfallListItem } from '@/types/spyfall';
import { useLiesStore } from '@/store/liesStore';
import type { LiesListItem } from '@/types/lies';
import { useDrawStore } from '@/store/drawStore';
import type { DrawListItem } from '@/types/draw';
import { useCodenamesStore } from '@/store/codenamesStore';
import type { CnListItem } from '@/types/codenames';
import { useSocialStore } from '@/store/socialStore';
import type { BlackoutListItem } from '@/types/blackout';
import type { CheckersMatchListItem } from '@/types/checkers';
import type { JokerMatchListItem } from '@/types/joker';
import type { WWWListItem } from '@/types/www';
import type { UnoListItem } from '@/types/uno';
import { T } from '@/design/tokens';
import { haptic } from '@/lib/haptics';

/**
 * The few fields of a game's store this screen shows (its list of open tables, whether it is busy, its actions) —
 * not the store. Following the whole store redraws this big screen on every move of a game that is being played
 * on top of it, whether it is on screen or not.
 */
function pick<S extends object, K extends keyof S>(keys: readonly K[]) {
  return (s: S): Pick<S, K> => { const o = {} as Pick<S, K>; for (const k of keys) o[k] = s[k]; return o; };
}


// ── Sections ─────────────────────────────────────────────────────────────────
// The hub used to open on nine category strips, a carousel and a chip row, and
// finding a particular game meant scrolling past all of it. It is three
// sections now, each one a header you tap to fold open, and membership is this
// list rather than a `cat` field spread across the catalogue — the order below
// IS the order on screen, so rearranging is editing one array.
type SectionId = 'fun' | 'mind' | 'spaces';

interface SectionDef {
  id: SectionId;
  title: string;
  emoji: string;
  accent: string;
  /** Two per row, in this order. */
  ids: string[];
}

const SECTIONS: SectionDef[] = [
  {
    id: 'fun', title: 'გართობა', emoji: '🎉', accent: '#ff8c26',
    ids: [
      // მაფიის ღამე is the newest: first tile of the hub, paired with ვოროვსკოი ალიასი.
      'mfn', 'vor',
      // The newest joke games go first: the top of the hub is the first thing anybody sees.
      'bnk', 'one', 'skittles', 'yavela', 'sensei', 'toko', 'ice', 'bx', 'gal', 'tel', 'auc', 'trust', 'guess', 'lk',
      // ჭორიანი სოფელი pairs with ალიასი in its own row, right after ლუდო.
      'gsp', 'alias',
      // Seasonal: only in the catalogue in October, so the slot is empty otherwise.
      'trickortreat',
      'checkers',
      'uno', 'joker',
      'draw', 'spyfall',
      'lies', 'whosaid',
      'codenames', 'poker',
      'www',
      'blackout', 'mergeevo',
      'dumbtest',
    ],
  },
  {
    id: 'mind', title: 'გონება', emoji: '🧠', accent: '#7c9cff',
    ids: [
      'word', 'voidiq',
      'logic', 'philosophy',
      'philotest', 'aristocracy',
      'noir', 'ganab',
      'maxpuzzle', 'dilemmas',
    ],
  },
  {
    id: 'spaces', title: 'სივრცეები', emoji: '🌐', accent: '#4a76c4',
    ids: [
      'space', 'watchparty',
      'backrooms', 'mars',
      'sky', 'camera',
    ],
  },
];

interface GameDef {
  id: string;
  title: string;
  sub: string;
  kind: 'match' | 'launch';
  accent: string;
  emoji?: string;
  logo?: 'iq' | 'logic' | 'ganab' | 'vspace' | 'philosophy' | 'uno' | 'codenames' | 'sage' | 'maxseal' | 'liar' | 'mafianight' | 'skittles' | 'yavela' | 'sensei' | 'toko' | 'ice' | 'bx' | 'gal' | 'tel' | 'auc' | 'trust' | 'one' | 'gsp' | 'mfn' | 'bnk' | 'guess' | 'lk' | 'vor';
  badge?: boolean;
  keywords: string;
  launch?: () => void;
}

// Recently-played (localStorage)
const RECENT_KEY = 'vm-recent-games';
function loadRecent(): string[] { try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); } catch { return []; } }
function pushRecent(id: string): string[] {
  const next = [id, ...loadRecent().filter(x => x !== id)].slice(0, 6);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

/** The hub tile of a game → the socket-room prefixes of the server's tables for it (server/src/gamesLive.ts). */
const LIVE_PREFIXES: Record<string, string[]> = {
  alias: ['alias'], vor: ['vor'], auc: ['auc'], bx: ['bx'], checkers: ['ck'], codenames: ['cn'], draw: ['draw'], gal: ['gal'], guess: ['guess'],
  ice: ['ice'], joker: ['jk'], lies: ['lies'], lk: ['lk', 'ld'], ludo: ['ld'], sensei: ['sensei'], spyfall: ['spyfall'], sxvamafia: ['xm'],
  bnk: ['bnk'], one: ['one'], gsp: ['gsp'], mfn: ['mfn'], tel: ['tel'], toko: ['toko'], trust: ['trust'], uno: ['uno'], watchparty: ['wp'], whosaid: ['whosaid'], www: ['www'], yavela: ['yavela'],
  blackout: ['blackout'], deathrun: ['deathrun'], mafia: ['mafia'],
};

interface LiveNow { loaded: boolean; people: (id: string) => number; tables: (id: string) => number }

/** How many people / open tables are at each game right now; refreshed every 10 s while the hub is on screen. */
function useGamesLive(): LiveNow {
  const [data, setData] = useState<{ people: Record<string, number>; tables: Record<string, number> }>({ people: {}, tables: {} });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      emitWithAck<undefined, { ok: boolean; data?: { people: Record<string, number>; tables?: Record<string, number> } }>('games:live')
        .then(r => { if (alive && r?.ok && r.data) setData({ people: r.data.people, tables: r.data.tables ?? {} }); })
        .catch(() => { /* the numbers are a nicety */ })
        .finally(() => { if (alive) setLoaded(true); });
    };
    load();
    const iv = window.setInterval(load, 10_000);
    return () => { alive = false; window.clearInterval(iv); };
  }, []);
  const sum = (m: Record<string, number>, id: string) => (LIVE_PREFIXES[id] ?? []).reduce((n, p) => n + (m[p] ?? 0), 0);
  return { loaded, people: id => sum(data.people, id), tables: id => sum(data.tables, id) };
}

/** Last time a finger / pointer touched the page: the live list does not re-sort under it for 1.5 s. */
const touchedAt = { t: 0 };
function useTouchClock() {
  useEffect(() => {
    const mark = () => { touchedAt.t = Date.now(); };
    const evs = ['pointerdown', 'touchstart', 'touchmove', 'wheel'] as const;
    evs.forEach(e => window.addEventListener(e, mark, { passive: true }));
    return () => evs.forEach(e => window.removeEventListener(e, mark));
  }, []);
}

/**
 * The live games in a STABLE order: re-sorted (people desc) only when the set of live games changes or a
 * count moves by 2 or more since the last sort, and never while somebody is touching the page. In between,
 * the order is kept and only the numbers update.
 */
function useStableLiveOrder(items: { id: string; n: number }[]): { id: string; n: number }[] {
  const ref = useRef<{ order: string[]; counts: Record<string, number> }>({ order: [], counts: {} });
  const cur = new Map(items.map(i => [i.id, i.n]));
  const st = ref.current;
  const setChanged = cur.size !== st.order.length || st.order.some(id => !cur.has(id));
  const bigChange = st.order.some(id => Math.abs((cur.get(id) ?? 0) - (st.counts[id] ?? 0)) >= 2);
  const touching = Date.now() - touchedAt.t < 1500;
  if (st.order.length === 0 || (!touching && (setChanged || bigChange))) {
    const sorted = [...items].sort((x, y) => y.n - x.n);
    st.order = sorted.map(i => i.id);
    st.counts = Object.fromEntries(sorted.map(i => [i.id, i.n]));
  } else if (setChanged) {
    st.order = [...st.order.filter(id => cur.has(id)), ...items.filter(i => !st.order.includes(i.id)).map(i => i.id)];
  }
  return st.order.map(id => ({ id, n: cur.get(id) ?? 0 }));
}

const SEC_KEY = 'vm-games-sections';
function loadSecs(): Record<string, boolean> { try { const v = JSON.parse(localStorage.getItem(SEC_KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }

export function GamesTab({ onOpenSpace, onOpenBackrooms }: { onOpenSpace?: () => void; onOpenBackrooms?: () => void }) {
  const t = useT();
  const profile = useAuthStore(s => s.profile);
  const playerName = profile?.username ?? 'Player';
  const [aristocracyOpen, setAristocracyOpen] = useState(false);
  const [dilemmasHubOpen, setDilemmasHubOpen] = useState(false);
  const [philoHubOpen, setPhiloHubOpen] = useState(false);
  const [philoTestOpen, setPhiloTestOpen] = useState(false);
  const [voidIqOpen, setVoidIqOpen] = useState(false);
  const [maxPuzzleOpen, setMaxPuzzleOpen] = useState(false);
  const [watchPartyOpen, setWatchPartyOpen] = useState(false);
  const [logicOpen, setLogicOpen] = useState(false);
  const [noirOpen, setNoirOpen] = useState(false);
  const [marsOpen, setMarsOpen] = useState(false);
  const [skyOpen, setSkyOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dumbOpen, setDumbOpen] = useState(false);
  const [wordOpen, setWordOpen] = useState(false);
  const [whoSaidOpen, setWhoSaidOpen] = useState(false);
  const [totOpen, setTotOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [skittlesOpen, setSkittlesOpen] = useState(false);

  // ── Checkers ────────────────────────────────────────────────────────
  const {
    matchList: ckList, isLoading: ckLoading, error: ckError,
    fetchList: ckFetch, createMatch: ckCreate, joinMatch: ckJoin, clearError: ckClear,
  } = useCheckersStore();
  const [ckJoinCode, setCkJoinCode] = useState('');

  // ── Joker ───────────────────────────────────────────────────────────
  const {
    matchList: jkList, isLoading: jkLoading, error: jkError,
    fetchList: jkFetch, createMatch: jkCreate, joinMatch: jkJoin, clearError: jkClear,
  } = useJokerStore();
  const [jkJoinCode, setJkJoinCode] = useState('');
  const [jkMode, setJkMode] = useState<'classic' | 'nines_only'>('classic');
  // The host settles ხიშტი before the first deal — tables disagree about it.
  const [jkKhishti, setJkKhishti] = useState<number>(200);

  // ── What? Where? When? ───────────────────────────────────────────────
  const {
    matchList: wwList, isLoading: wwLoading, error: wwError,
    fetchList: wwFetch, createMatch: wwCreate, joinMatch: wwJoin, clearError: wwClear,
    watchList: wwWatch, fetchWatchList: wwWatchFetch, spectateMatch: wwSpectate,
  } = useWWWStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [wwJoinCode, setWwJoinCode] = useState('');

  // ── UNO ─────────────────────────────────────────────────────────────
  const {
    matchList: unoList, isLoading: unoLoading, error: unoError,
    fetchList: unoFetch, createMatch: unoCreate, joinMatch: unoJoin,
    spectateMatch: unoSpectate, clearError: unoClear,
  } = useUnoStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'spectateMatch', 'clearError'] as const)));
  const [unoJoinCode, setUnoJoinCode] = useState('');
  const [unoMaxPlayers, setUnoMaxPlayers] = useState(4);

  // ── Blackout ────────────────────────────────────────────────────────
  const {
    matchList: boList, isLoading: boLoading, error: boError,
    fetchList: boFetch, createMatch: boCreate, joinMatch: boJoin, clearError: boClear,
  } = useBlackoutStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError'] as const)));
  const [boJoinCode, setBoJoinCode] = useState('');

  // ── Alias ───────────────────────────────────────────────────────────
  const {
    matchList: alList, isLoading: alLoading, error: alError,
    fetchList: alFetch, createMatch: alCreate, joinMatch: alJoin, clearError: alClear,
    watchList: alWatch, fetchWatchList: alWatchFetch, spectateMatch: alSpectate,
  } = useAliasStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [alJoinCode, setAlJoinCode] = useState('');

  // ── სოციალური პოკერი ────────────────────────────────────────────────
  const {
    tables: pkList, isLoading: pkLoading, error: pkError,
    fetchList: pkFetch, createTable: pkCreate, joinTable: pkJoin, clearError: pkClear,
  } = usePokerStore(useShallow(pick(['tables', 'isLoading', 'error', 'fetchList', 'createTable', 'joinTable', 'clearError'] as const)));
  const [pkJoinCode, setPkJoinCode] = useState('');
  const [pkBlind, setPkBlind] = useState(10);
  const [pkSeats, setPkSeats] = useState(6);

  // ── ჯაშუში (Spyfall) ────────────────────────────────────────────────
  const {
    matchList: spList, isLoading: spLoading, error: spError,
    fetchList: spFetch, createMatch: spCreate, joinMatch: spJoin, clearError: spClear,
    watchList: spWatch, fetchWatchList: spWatchFetch, spectateMatch: spSpectate,
  } = useSpyfallStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [spJoinCode, setSpJoinCode] = useState('');

  // ── ტყუილების ოსტატი (Master of Lies) ───────────────────────────────
  const {
    matchList: liList, isLoading: liLoading, error: liError,
    fetchList: liFetch, createMatch: liCreate, joinMatch: liJoin, clearError: liClear,
    watchList: liWatch, fetchWatchList: liWatchFetch, spectateMatch: liSpectate,
  } = useLiesStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [liJoinCode, setLiJoinCode] = useState('');

  // მაფია ჰოსტით used to live here. It is a mafia game, so it now opens from
  // the Mafia tab alongside the classic rooms — see RoomsPage.

  // ── Draw & Guess ────────────────────────────────────────────────────
  const {
    matchList: drList, isLoading: drLoading, error: drError,
    fetchList: drFetch, createMatch: drCreate, joinMatch: drJoin, clearError: drClear,
    watchList: drWatch, fetchWatchList: drWatchFetch, spectateMatch: drSpectate,
  } = useDrawStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [drJoinCode, setDrJoinCode] = useState('');

  // ── Codenames ───────────────────────────────────────────────────────
  const {
    matchList: cnList, isLoading: cnLoading, error: cnError,
    fetchList: cnFetch, createMatch: cnCreate, joinMatch: cnJoin, clearError: cnClear,
    watchList: cnWatch, fetchWatchList: cnWatchFetch, spectateMatch: cnSpectate,
  } = useCodenamesStore(useShallow(pick(['matchList', 'isLoading', 'error', 'fetchList', 'createMatch', 'joinMatch', 'clearError', 'watchList', 'fetchWatchList', 'spectateMatch'] as const)));
  const [cnJoinCode, setCnJoinCode] = useState('');

  // ── Hub UI state ─────────────────────────────────────────────────────
  const [query, setQuery] = useState('');
  // გართობა is open on arrival: a hub whose every drawer is shut shows the
  // visitor nothing but three headers.
  const [secs, setSecs] = useState<Record<string, boolean>>(() => loadSecs());
  const isOpen = (id: SectionId) => secs[id] ?? id === 'fun';
  const toggleSec = (id: SectionId) => setSecs(m => {
    const next = { ...m, [id]: !(m[id] ?? id === 'fun') };
    try { localStorage.setItem(SEC_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const reduce = !!useReducedMotion();
  useTouchClock();
  const [sheet, setSheet] = useState<string | null>(null); // open match-game launcher
  const [recent, setRecent] = useState<string[]>(() => loadRecent());
  const recordRecent = useCallback((id: string) => setRecent(pushRecent(id)), []);

  const handleRefresh = useCallback(() => {
    ckClear(); jkClear(); wwClear(); unoClear(); boClear(); alClear(); drClear(); cnClear(); spClear(); liClear();
    ckFetch(); jkFetch(); wwFetch(); unoFetch(); boFetch(); alFetch(); drFetch(); cnFetch(); spFetch(); liFetch(); pkFetch();
  }, [ckFetch, jkFetch, wwFetch, unoFetch, boFetch, alFetch, drFetch, cnFetch, spFetch, liFetch, pkFetch, ckClear, jkClear, wwClear, unoClear, boClear, alClear, drClear, cnClear, spClear, liClear]);

  useEffect(() => { ckFetch(); jkFetch(); wwFetch(); unoFetch(); boFetch(); alFetch(); drFetch(); cnFetch(); spFetch(); liFetch(); pkFetch(); }, [ckFetch, jkFetch, wwFetch, unoFetch, boFetch, alFetch, drFetch, cnFetch, spFetch, liFetch, pkFetch]);

  useEffect(() => {
    const handler = () => { if (!document.hidden) handleRefresh(); };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [handleRefresh]);

  useEffect(() => {
    const hasError = ckError || jkError || wwError || unoError;
    if (!hasError) return;
    const onAuthReady = () => handleRefresh();
    window.addEventListener('vm:auth-ready', onAuthReady);
    return () => window.removeEventListener('vm:auth-ready', onAuthReady);
  }, [ckError, jkError, wwError, unoError, handleRefresh]);

  // ── Create/join handlers (behaviour preserved) ───────────────────────
  const handleCkCreate = () => ckCreate(playerName);
  const handleCkJoin = () => { if (ckJoinCode.trim()) { ckJoin(ckJoinCode.trim().toUpperCase(), playerName); setCkJoinCode(''); } };
  const handleJkCreate = () => jkCreate(playerName, { mode: jkMode, khishtiPenalty: jkKhishti });
  const handleJkJoin = () => { if (jkJoinCode.trim()) { jkJoin(jkJoinCode.trim().toUpperCase(), playerName); setJkJoinCode(''); } };
  const handleWwCreate = () => wwCreate(playerName);
  const handleWwJoin = () => { if (wwJoinCode.trim()) { wwJoin(wwJoinCode.trim().toUpperCase(), playerName); setWwJoinCode(''); } };
  const handleUnoCreate = () => unoCreate(playerName, unoMaxPlayers);
  const handleUnoJoin = () => { if (unoJoinCode.trim()) { unoJoin(unoJoinCode.trim().toUpperCase(), playerName); setUnoJoinCode(''); } };
  const handleBoCreate = () => boCreate(playerName, 8);
  const handleBoJoin = () => { if (boJoinCode.trim()) { boJoin(boJoinCode.trim().toUpperCase(), playerName); setBoJoinCode(''); } };
  const handleAlCreate = () => alCreate(playerName);
  const handleVorCreate = () => alCreate(playerName, { pack: 'vor' });
  const handleAlJoin = () => { if (alJoinCode.trim()) { alJoin(alJoinCode.trim().toUpperCase(), playerName); setAlJoinCode(''); } };
  const handlePkCreate = () => pkCreate({
    smallBlind: pkBlind, bigBlind: pkBlind * 2, buyIn: pkBlind * 200, maxSeats: pkSeats,
  });
  const handlePkJoin = () => { if (pkJoinCode.trim()) { pkJoin(pkJoinCode.trim().toUpperCase()); setPkJoinCode(''); } };
  const handleSpCreate = () => spCreate(playerName);
  const handleSpJoin = () => { if (spJoinCode.trim()) { spJoin(spJoinCode.trim().toUpperCase(), playerName); setSpJoinCode(''); } };
  const handleLiCreate = () => liCreate(playerName);
  const handleLiJoin = () => { if (liJoinCode.trim()) { liJoin(liJoinCode.trim().toUpperCase(), playerName); setLiJoinCode(''); } };
  const handleDrCreate = () => drCreate(playerName);
  const handleDrJoin = () => { if (drJoinCode.trim()) { drJoin(drJoinCode.trim().toUpperCase(), playerName); setDrJoinCode(''); } };
  const handleCnCreate = () => cnCreate(playerName);
  const handleCnJoin = () => { if (cnJoinCode.trim()) { cnJoin(cnJoinCode.trim().toUpperCase(), playerName); setCnJoinCode(''); } };

  // ── Launcher configs for match games ─────────────────────────────────
  const MATCH: Record<string, LauncherCfg> = {
    checkers: {
      accent: '#b06cff', onCreate: handleCkCreate, loading: ckLoading, joinCode: ckJoinCode, setJoinCode: setCkJoinCode,
      onJoin: handleCkJoin, codeMax: 7, codePh: 'CK-0000', list: ckList, error: ckError, clearError: ckClear,
      renderRow: (m, done) => <CheckersRow key={m.id} match={m} onJoin={code => { recordRecent('checkers'); ckJoin(code, playerName); done(); }} />,
    },
    joker: {
      accent: '#fbbf24', onCreate: handleJkCreate, loading: jkLoading, joinCode: jkJoinCode, setJoinCode: setJkJoinCode,
      onJoin: handleJkJoin, codeMax: 7, codePh: 'JK-0000', list: jkList, error: jkError, clearError: jkClear,
      renderRow: (m, done) => <JokerRow key={m.id} match={m} onJoin={code => { recordRecent('joker'); jkJoin(code, playerName); done(); }} />,
      extra: (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2 flex-wrap">
            {(['classic', 'nines_only'] as const).map(m => (
              <button key={m} onClick={() => setJkMode(m)} className="px-3 py-1 rounded-full font-mono text-[12px] tracking-wider transition-all"
                style={{ background: jkMode === m ? 'rgba(255,165,0,0.2)' : 'rgba(255,255,255,0.03)', border: `1px solid ${jkMode === m ? 'rgba(255,165,0,0.5)' : 'rgba(255,255,255,0.08)'}`, color: jkMode === m ? '#fbbf24' : 'rgba(255,255,255,0.35)' }}>
                {m === 'classic' ? t.games.joker.modeClassic : t.games.joker.modeNines}
              </button>
            ))}
          </div>
          {/* ხიშტი: what a broken word costs. The host decides, once. */}
          <div className="flex gap-1.5 items-center flex-wrap">
            <span className="font-mono text-[11px] text-white/35">ხიშტი:</span>
            {[0, 100, 200, 500].map(v => (
              <button key={v} onClick={() => setJkKhishti(v)} className="px-2.5 py-1 rounded-full font-mono text-[11px] transition-all"
                style={{ background: jkKhishti === v ? 'rgba(255,165,0,0.2)' : 'rgba(255,255,255,0.03)', border: `1px solid ${jkKhishti === v ? 'rgba(255,165,0,0.5)' : 'rgba(255,255,255,0.08)'}`, color: jkKhishti === v ? '#fbbf24' : 'rgba(255,255,255,0.35)' }}>
                {v === 0 ? '10/ხელი' : `−${v}`}
              </button>
            ))}
          </div>
        </div>
      ),
    },
    uno: {
      accent: '#fb923c', onCreate: handleUnoCreate, loading: unoLoading, joinCode: unoJoinCode, setJoinCode: setUnoJoinCode,
      onJoin: handleUnoJoin, codeMax: 7, codePh: 'UN-0000', list: unoList, error: unoError, clearError: unoClear,
      renderRow: (m, done) => <UnoRow key={m.id} match={m} onJoin={code => { recordRecent('uno'); unoJoin(code, playerName); done(); }} onSpectate={code => { unoSpectate(code); done(); }} />,
      extra: <NumPicker label={t.games.uno.maxPlayers} accent="#fb923c" values={[2, 3, 4, 6, 8, 10]} value={unoMaxPlayers} onChange={setUnoMaxPlayers} />,
    },
    www: {
      accent: '#c084fc', onCreate: handleWwCreate, loading: wwLoading, joinCode: wwJoinCode, setJoinCode: setWwJoinCode,
      onJoin: handleWwJoin, codeMax: 6, codePh: 'XXXXXX', list: wwList, error: wwError, clearError: wwClear,
      renderRow: (m, done) => <WWWRow key={m.id} match={m} onJoin={code => { recordRecent('www'); wwJoin(code, playerName); done(); }} onWatch={code => { wwSpectate(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: wwWatch, refresh: wwWatchFetch,
        onWatch: code => wwSpectate(code, playerName),
        renderRow: (m, watch) => <TableWatchRow key={m.id} hostName={m.hostName} code={m.code} playerCount={m.playerCount} maxPlayers={m.maxPlayers} live={m.status !== 'waiting'} spectatorCount={m.spectatorCount} accent="#c084fc" onWatch={() => watch(m.code)} />,
      },
    },
    blackout: {
      accent: '#ffd34d', onCreate: handleBoCreate, loading: boLoading, joinCode: boJoinCode, setJoinCode: setBoJoinCode,
      onJoin: handleBoJoin, codeMax: 6, codePh: 'XXXXXX', list: boList, error: boError, clearError: boClear,
      renderRow: (m, done) => <BlackoutRow key={m.id} match={m} onJoin={code => { recordRecent('blackout'); boJoin(code, playerName); done(); }} />,
    },
    poker: {
      accent: '#38bdf8', onCreate: handlePkCreate, loading: pkLoading, joinCode: pkJoinCode, setJoinCode: setPkJoinCode,
      onJoin: handlePkJoin, codeMax: 6, codePh: 'XXXXXX', list: pkList, error: pkError, clearError: pkClear,
      renderRow: (m, done) => <PokerRow key={m.id} table={m} onJoin={code => { recordRecent('poker'); pkJoin(code); done(); }} />,
      extra: (
        <div className="space-y-2">
          <NumPicker label="ბლაინდი" accent="#38bdf8" values={[5, 10, 25, 50]} value={pkBlind} onChange={n => setPkBlind(n)} />
          <NumPicker label="ადგილი" accent="#38bdf8" values={[6, 9, 10, 12]} value={pkSeats} onChange={n => setPkSeats(n)} />
        </div>
      ),
    },
    spyfall: {
      accent: '#ff5d6c', onCreate: handleSpCreate, loading: spLoading, joinCode: spJoinCode, setJoinCode: setSpJoinCode,
      onJoin: handleSpJoin, codeMax: 6, codePh: 'XXXXXX', list: spList, error: spError, clearError: spClear,
      renderRow: (m, done) => <SpyfallRow key={m.id} match={m} onJoin={code => { recordRecent('spyfall'); spJoin(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: spWatch, refresh: spWatchFetch,
        onWatch: code => spSpectate(code, playerName),
        renderRow: (m, watch) => <TableWatchRow key={m.id} hostName={m.hostName} code={m.code} playerCount={m.playerCount} maxPlayers={m.maxPlayers} live={m.status !== 'waiting'} spectatorCount={m.spectatorCount} accent="#ff5d6c" onWatch={() => watch(m.code)} />,
      },
    },
    lies: {
      accent: '#a855f7', onCreate: handleLiCreate, loading: liLoading, joinCode: liJoinCode, setJoinCode: setLiJoinCode,
      onJoin: handleLiJoin, codeMax: 6, codePh: 'XXXXXX', list: liList, error: liError, clearError: liClear,
      renderRow: (m, done) => <LiesRow key={m.id} match={m} onJoin={code => { recordRecent('lies'); liJoin(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: liWatch, refresh: liWatchFetch,
        onWatch: code => liSpectate(code, playerName),
        renderRow: (m, watch) => <TableWatchRow key={m.id} hostName={m.hostName} code={m.code} playerCount={m.playerCount} maxPlayers={m.maxPlayers} live={m.status !== 'waiting'} spectatorCount={m.spectatorCount} accent="#a855f7" onWatch={() => watch(m.code)} />,
      },
    },
    alias: {
      accent: '#4d9fff', onCreate: handleAlCreate, loading: alLoading, joinCode: alJoinCode, setJoinCode: setAlJoinCode,
      onJoin: handleAlJoin, codeMax: 6, codePh: 'XXXXXX', list: alList.filter(m => m.pack !== 'vor'), error: alError, clearError: alClear,
      custom: ({ onDone, onRecord }) => <AliasEntry onDone={onDone} onRecord={onRecord} />,
      renderRow: (m, done) => <AliasRow key={m.id} match={m} onJoin={code => { recordRecent('alias'); alJoin(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: alWatch.filter(m => m.pack !== 'vor'), refresh: alWatchFetch,
        onWatch: code => alSpectate(code, playerName),
        renderRow: (m, watch) => <AliasWatchRow key={m.id} match={m} onWatch={watch} />,
      },
    },
    vor: {
      accent: '#c0272d', onCreate: handleVorCreate, loading: alLoading, joinCode: alJoinCode, setJoinCode: setAlJoinCode,
      onJoin: handleAlJoin, codeMax: 6, codePh: 'XXXXXX', list: alList.filter(m => m.pack === 'vor'), error: alError, clearError: alClear,
      renderRow: (m, done) => <AliasRow key={m.id} match={m} accent="#c0272d" onJoin={code => { recordRecent('vor'); alJoin(code, playerName); done(); }} />,
      watch: {
        list: alWatch.filter(m => m.pack === 'vor'), refresh: alWatchFetch,
        onWatch: code => alSpectate(code, playerName),
        renderRow: (m, watch) => <AliasWatchRow key={m.id} match={m} accent="#c0272d" onWatch={watch} />,
      },
    },
    draw: {
      accent: '#ff8c26', onCreate: handleDrCreate, loading: drLoading, joinCode: drJoinCode, setJoinCode: setDrJoinCode,
      onJoin: handleDrJoin, codeMax: 6, codePh: 'XXXXXX', list: drList, error: drError, clearError: drClear,
      renderRow: (m, done) => <DrawRow key={m.id} match={m} onJoin={code => { recordRecent('draw'); drJoin(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: drWatch, refresh: drWatchFetch,
        onWatch: code => drSpectate(code, playerName),
        renderRow: (m, watch) => <TableWatchRow key={m.id} hostName={m.hostName} code={m.code} playerCount={m.playerCount} maxPlayers={m.maxPlayers} live={m.status !== 'waiting'} spectatorCount={m.spectatorCount} accent="#ff8c26" onWatch={() => watch(m.code)} />,
      },
    },
    codenames: {
      accent: '#c084fc', onCreate: handleCnCreate, loading: cnLoading, joinCode: cnJoinCode, setJoinCode: setCnJoinCode,
      onJoin: handleCnJoin, codeMax: 6, codePh: 'XXXXXX', list: cnList, error: cnError, clearError: cnClear,
      renderRow: (m, done) => <CodenamesRow key={m.id} match={m} onJoin={code => { recordRecent('codenames'); cnJoin(code, playerName); done(); }} />,
      // Asked first, in the middle of the screen: play, or watch.
      watch: {
        list: cnWatch, refresh: cnWatchFetch,
        onWatch: code => cnSpectate(code, playerName),
        renderRow: (m, watch) => <TableWatchRow key={m.id} hostName={m.hostName} code={m.code} playerCount={m.playerCount} maxPlayers={m.maxPlayers} live={m.status !== 'waiting'} spectatorCount={m.spectatorCount} accent="#c084fc" onWatch={() => watch(m.code)} />,
      },
    },
  };

  // ── Catalog ──────────────────────────────────────────────────────────
  const defs: GameDef[] = [
    { id: 'voidiq', title: 'VOID IQ', sub: 'გაზომე შენი გონება · ლიდერბორდი', kind: 'launch', accent: '#4fb8ff', logo: 'iq', badge: true, keywords: 'iq ინტელექტი ტესტი leaderboard', launch: () => setVoidIqOpen(true) },
    { id: 'www', title: t.games.www.title, sub: t.games.www.subtitle, kind: 'match', accent: '#c084fc', emoji: '🧠', keywords: 'www ვიქტორინა quiz რა სად როდის' },
    { id: 'dilemmas', title: 'დილემები', sub: `მორალური არჩევანი`, kind: 'launch', accent: '#7c9cff', emoji: '⚖️', badge: true, keywords: 'dilemma მორალი ეთიკა', launch: () => setDilemmasHubOpen(true) },
    { id: 'philosophy', title: 'ფილოსოფიური ცდები', sub: `აზროვნების ექსპერიმენტები`, kind: 'launch', accent: '#a88cff', logo: 'philosophy', emoji: '🌀', badge: true, keywords: 'philosophy ფილოსოფია ცდა thought experiment ცნობიერება', launch: () => setPhiloHubOpen(true) },
    { id: 'philotest', title: 'ფილოსოფიური პიროვნების ტესტი', sub: 'ვინ ხარ, როცა ირჩევ', kind: 'launch', accent: '#8b5cff', logo: 'sage', emoji: '🎭', badge: true, keywords: 'personality პიროვნება ტესტი ფილოსოფია არქეტიპი profile', launch: () => setPhiloTestOpen(true) },
    { id: 'aristocracy', title: t.games.aristocracy.title, sub: t.games.aristocracy.subtitle, kind: 'launch', accent: '#e8cf7a', emoji: '👑', keywords: 'aristocracy ტესტი quiz', launch: () => setAristocracyOpen(true) },

    { id: 'mars', title: 'M.A.R.S.', sub: 'ატვირთე ცნობიერება · ტერმინალი', kind: 'launch', accent: '#39ff6a', emoji: '🖥', badge: true, keywords: 'mars terminal matrix cyberpunk ცნობიერება ატვირთვა სიმულაცია ტერმინალი მატრიცა', launch: () => setMarsOpen(true) },

    { id: 'maxpuzzle', title: 'ბატონი მაქსის თავსატეხი', sub: 'კითხვები სწორი პასუხების გარეშე', kind: 'launch', accent: '#d9b45a', logo: 'maxseal', badge: true, keywords: 'max puzzle თავსატეხი დილემა ფსიქოლოგია პროფილი არქეტიპი mr max', launch: () => setMaxPuzzleOpen(true) },

    { id: 'poker', title: 'სოციალური პოკერი', sub: 'ტეხასური ჰოლდემი · უფასო ჩიპები · 2-12 მოთ.', kind: 'match', accent: '#38bdf8', emoji: '♠️', badge: true, keywords: 'poker პოკერი holdem ჰოლდემი texas ტეხასი კარტი social სოციალური' },
    { id: 'spyfall', title: 'ჯაშუში', sub: 'იპოვე ჯაშუში ხმით · 3-10 მოთ.', kind: 'match', accent: '#ff5d6c', emoji: '🕵️', badge: true, keywords: 'spyfall ჯაშუში დედუქცია' },
    { id: 'codenames', title: 'Codenames', sub: '2 გუნდი · მინიშნებები · 4-16 მოთ.', kind: 'match', accent: '#25c8f2', logo: 'codenames', emoji: '🔤', badge: true, keywords: 'codenames კოდი გუნდი' },
    { id: 'blackout', title: t.games.blackout.title, sub: t.games.blackout.subtitle, kind: 'match', accent: '#ffd34d', emoji: '🔦', badge: true, keywords: 'blackout impostor დედუქცია' },

    { id: 'lies', title: 'ტყუილების ოსტატი', sub: 'მოატყუე ან იპოვე სიმართლე · 3-12 მოთ.', kind: 'match', accent: '#a855f7', logo: 'liar', emoji: '🎭', badge: true, keywords: 'lies ტყუილი fibbage ბლეფი bluff სიმართლე' },
    { id: 'alias', title: 'ალიასი', sub: 'გუნდური სიტყვების თამაში · 4-12 მოთ.', kind: 'match', accent: '#4d9fff', emoji: '🗣', badge: true, keywords: 'alias სიტყვები taboo' },
    { id: 'vor', title: 'ვოროვსკოი ალიასი', sub: 'ქურდული სიტყვების მნიშვნელობა · 4-12 მოთ.', kind: 'match', accent: '#c0272d', logo: 'vor', emoji: '✯', badge: true, keywords: 'vor ვოროვსკოი ალიასი ქურდული ჟარგონი სლენგი ციხე alias' },
    { id: 'draw', title: 'დახაზე & გამოიცანი', sub: 'ხატავ და გამოიცნობ · 2-12 მოთ.', kind: 'match', accent: '#ff8c26', emoji: '🎨', badge: true, keywords: 'draw ხატვა pictionary' },

    { id: 'checkers', title: t.games.checkers.title, sub: t.games.checkers.subtitle, kind: 'match', accent: '#b06cff', emoji: '♟', keywords: 'checkers დამკა' },
    { id: 'joker', title: t.games.joker.title, sub: t.games.joker.subtitle, kind: 'match', accent: '#fbbf24', emoji: '🃏', keywords: 'joker ჯოკერი კარტი' },
    { id: 'uno', title: t.games.uno.title, sub: t.games.uno.subtitle, kind: 'match', accent: '#e3243b', logo: 'uno', emoji: '🃠', keywords: 'uno უნო კარტი' },

    { id: 'ganab', title: t.games.ganab.title, sub: t.games.ganab.subtitle, kind: 'launch', accent: '#d9a24a', logo: 'ganab', badge: true, keywords: 'ganab განაბ roguelike', launch: () => useSocialStore.getState().requestOpenGanab() },
  ];
  if (onOpenSpace) defs.push({ id: 'space', title: 'Virtual Space', sub: t.commB.spaceSub, kind: 'launch', accent: '#4a76c4', logo: 'vspace', emoji: '🌐', keywords: 'space virtual სივრცე vr', launch: onOpenSpace });
  if (onOpenBackrooms) defs.push({ id: 'backrooms', title: 'Backrooms', sub: t.commB.backroomsSub, kind: 'launch', accent: '#f5de80', emoji: '🟨', keywords: 'backrooms horror', launch: onOpenBackrooms });
  defs.push({ id: 'mergeevo', title: 'Merge Evolution', sub: 'გაზარდე ციფრული ორგანიზმი · ყუთები · შერწყმა', kind: 'launch', accent: '#4dd4c4', emoji: '🧬', badge: true, keywords: 'merge evolution ევოლუცია შერწყმა dna დნმ ორგანიზმი ყუთი chest idle კლიკერი განვითარება', launch: () => setMergeOpen(true) });
  defs.push({ id: 'logic', title: 'ფორმალური ლოგიკის აკადემია', sub: 'სილოგიზმები · არგუმენტაცია · Logic Rating', kind: 'launch', accent: '#F9C81C', logo: 'logic', emoji: '🧠', badge: true, keywords: 'logic ლოგიკა სილოგიზმი არგუმენტი დედუქცია აკადემია რეიტინგი formal ფორმალური მსჯელობა fallacy შეცდომა', launch: () => setLogicOpen(true) });
  defs.push({ id: 'noir', title: 'ნუარი', sub: 'ინტერაქტიული თავგადასავალი · შენ წყვეტ', kind: 'launch', accent: '#ff2d55', emoji: '🌃', badge: true, keywords: 'noir ნუარი თავგადასავალი ამბავი არჩევანი ისტორია adventure story choice მაფია დეტექტივი', launch: () => setNoirOpen(true) });
  defs.push({ id: 'sky', title: 'ცის რუკა', sub: 'მიმართე ცას · პლანეტები რეალურ პოზიციაზე', kind: 'launch', accent: '#7c9cff', emoji: '🔭', badge: true, keywords: 'sky ცა ვარსკვლავი პლანეტა სატურნი ტელესკოპი ასტრონომია star planet saturn telescope astronomy ღამე', launch: () => setSkyOpen(true) });
  defs.push({ id: 'whosaid', title: 'ვინ თქვა?', sub: 'ხმის თამაში · 3-10 მოთ. · კამერის გარეშე', kind: 'launch', accent: '#a855f7', emoji: '🎙', badge: true, keywords: 'ვინ თქვა ხმა ხმის შეცვლა გამოცნობა who said voice disguise დედუქცია წვეულება party ფრაზა აბსურდი', launch: () => setWhoSaidOpen(true) });
  if (isHalloweenSeason()) defs.push({ id: 'trickortreat', title: 'ტკბილეული თუ ხრიკი', sub: 'ჰელოუინი · კანფეტი თუ მოჩვენება', kind: 'launch', accent: '#ff8a1f', emoji: '🎃', badge: true, keywords: 'ჰელოუინი halloween ტკბილეული ხრიკი trick treat კანფეტი მოჩვენება ghost გოგრა pumpkin საშინელება', launch: () => setTotOpen(true) });
  defs.push({ id: 'word', title: 'სიტყვა', sub: 'დღის სიტყვა · 6 ცდა · სერიები', kind: 'launch', accent: '#4dd48a', emoji: '🔤', badge: true, keywords: 'სიტყვა wordle ვორდლი დღის ასო ანბანი გამოცანა თავსატეხი word daily streak სერია ლიდერბორდი ქართული', launch: () => setWordOpen(true) });
  defs.push({ id: 'dumbtest', title: 'დებილების ტესტი', sub: '4 კატეგორია · 12 კითხვა · ლიდერბორდი', kind: 'launch', accent: '#c46bff', emoji: '🤪', badge: true, keywords: 'დებილი ტესტი კითხვა სულელური სასაცილო აბსურდი ვიქტორინა quiz dumb test funny absurd trivia იუმორი ხუმრობა უცხოპლანეტური ვორტექსი ჰიპერნახტომი კატეგორია alien vortex', launch: () => setDumbOpen(true) });
  defs.push({ id: 'camera', title: 'კამერა', sub: 'სენსორის სრული ხარისხი · დეტალიზაცია · ტელეფონში შენახვა', kind: 'launch', accent: '#4a76c4', emoji: '📷', badge: true, keywords: 'camera კამერა ფოტო სურათი გადაღება photo picture ხარისხი დეტალი zoom ზუმი selfie სელფი შენახვა', launch: () => setCameraOpen(true) });
  defs.push({ id: 'skittles', title: 'დაასწარი სკიტლსებს', sub: 'მოასწარი ადგილზე · რეაქციის თამაში', kind: 'launch', accent: '#ff4d5e', logo: 'skittles', emoji: '🍬', badge: true, keywords: 'სკიტლსი დაასწარი skittles რეაქცია სისწრაფე ხუმრობა მაფია ლობი ადგილი კანფეტი reaction speed funny sweets', launch: () => setSkittlesOpen(true) });
  defs.push({ id: 'yavela', title: 'ყაველას თავგადასავალი', sub: 'მედლები · თასები · ონლაინში ერთად', kind: 'launch', accent: '#3d8bff', logo: 'yavela', emoji: '🏆', badge: true, keywords: 'ყაველა yavela თავგადასავალი მედალი მედლები თასი თასები ჯილდო შეჯიბრი ონლაინ ხმა ვარსკვლავი consigliere medals cups trophy adventure', launch: () => useGameDock.getState().show('yavela') });
  defs.push({ id: 'sensei', title: 'სენსეის კუჭები', sub: 'კუჭებზე ნადირობა · მარტო ან ორნი ხმით', kind: 'launch', accent: '#ffb02e', logo: 'sensei', emoji: '🥟', badge: true, keywords: 'სენსეი კუჭი კუჭები ხინკალი ხინკლის ქუდი დიზელი ბოსი პლატფორმერი თამაში სირბილი ახტომა ორნი ერთად ონლაინ ხმა ყაველა მედლები sensei khinkali kuchebi diesel cap platformer boss run jump coop together voice', launch: () => useGameDock.getState().show('sensei') });
  defs.push({ id: 'toko', title: 'თოკო და ქაშაყუნები', sub: 'ბადის დერბი · 75 წამი · შეჯიბრი, დუელი, ლიდერბორდი', kind: 'launch', accent: '#2ea8d8', logo: 'toko', emoji: '🎣', badge: true, keywords: 'თოკო ქაშაყი ქაშაყუნა ქაშაყუნები თევზი თევზაობა ბადე დერბი შეჯიბრი დუელი გამოწვევა ლიდერბორდი რეკორდი ხევისპარკი ტბა ოქროს ქაშაყუნა ლოქო toko net derby fishing fish herring pond duel leaderboard challenge', launch: () => useGameDock.getState().show('toko') });
  defs.push({ id: 'ice', title: 'ყინულის ბიძგი', sub: 'ოთხი მხედარი · ყინულზე ბიძგი · ოთახი 4-მდე, ხმით', kind: 'launch', accent: '#4cc4ff', logo: 'ice', emoji: '🧊', badge: true, keywords: 'ყინული ყინულის ბიძგი სენსეი ყაველა მაზანა თოკო ხინკალი ვარსკვლავი ტაფა ქაშაყი თასი ბომბი რაკეტა ყუთები დუო გუნდი ქრაში პოლარ ice push polar bash crash bear floe sumo battle', launch: () => useGameDock.getState().show('ice') });
  defs.push({ id: 'bx', title: 'ბალისტიქსი', sub: 'ბურთები · გოლები · ოთახი 4-მდე, ბოტი, ტურნირი', kind: 'launch', accent: '#a58bff', logo: 'bx', emoji: '⚽', badge: true, keywords: 'ბალისტიქსი ბურთი ბურთები გოლი კარი ბამპერი სენსეი ყაველა მაზანა თოკო ხინკალი ტურნირი ბოტი დუო გუნდი ქრაში ballistix crash bash ball goal paddle air hockey pong tournament', launch: () => useGameDock.getState().show('bx') });
  defs.push({ id: 'gal', title: 'გალერეა', sub: 'ვინ ხატავს უარესად · 3–16 მოთამაშე, ხმით', kind: 'launch', accent: '#ff8a5c', logo: 'gal', emoji: '🎨', badge: true, keywords: 'გალერეა ხატვა ხატე დახატე ნახატი ვინ ხატავს უარესად ხმა კენჭისყრა სასაცილო ბევრი მოთამაშე გართობა სენსეი მაზანა gallery draw drawing paint party vote', launch: () => useGameDock.getState().show('gal') });
  defs.push({ id: 'tel', title: 'გატეხილი ტელეფონი', sub: 'ფრაზა → ნახატი → ფრაზა · 4–12 მოთამაშე, ხმით', kind: 'launch', accent: '#4cc4ff', logo: 'tel', emoji: '📞', badge: true, keywords: 'გატეხილი ტელეფონი ტელეფონი ხატვა ფრაზა გაიცინე ბმა სასაცილო ბევრი მოთამაშე გართობა telephone pictionary broken chain draw', launch: () => useGameDock.getState().show('tel') });
  defs.push({ id: 'auc', title: 'მაფიის აუქციონი', sub: 'იყიდე სამეული · 20 ქოინი · ფარული ძალა · 2–12', kind: 'launch', accent: '#ffd24a', logo: 'auc', emoji: '💰', badge: true, keywords: 'მაფიის აუქციონი აუქციონი მაფია ბიდი ქოინი ყიდვა გუნდი კაპიტანი ლოტი სამეული ძალა ლიდერბორდი auction mafia bid coins team', launch: () => useGameDock.getState().show('auc') });
  defs.push({ id: 'lk', title: 'ლუდო', sub: '🎲 კლასიკური ლუდო · ბოტები · ხმა · მაყურებლები · 2–4', kind: 'launch', accent: '#3ddc84', logo: 'lk', emoji: '🎲', badge: true, keywords: 'ludo ლუდო კამათელი ფიგურები ბოტი მაყურებელი ludo king dice', launch: () => useGameDock.getState().show('lk') });
  if (MFN_VISIBLE) defs.push({ id: 'mfn', title: MFN_S.title, sub: MFN_S.hubSub, kind: 'launch', accent: '#e8b923', logo: 'mfn', emoji: '🌙', badge: true, keywords: MFN_S.keywords, launch: () => useGameDock.getState().show('mfn') });
  defs.push({ id: 'gsp', title: GSP_S.title, sub: GSP_S.hubSub, kind: 'launch', accent: '#ff9f1c', logo: 'gsp', emoji: '🗣️', badge: true, keywords: GSP_S.keywords, launch: () => useGameDock.getState().show('gsp') });
  defs.push({ id: 'bnk', title: BNK_S.title, sub: BNK_S.hubSub, kind: 'launch', accent: '#f5b301', logo: 'bnk', emoji: '☢️', badge: true, keywords: BNK_S.keywords, launch: () => useGameDock.getState().show('bnk') });
  defs.push({ id: 'one', title: ONE_S.title, sub: ONE_S.hubSub, kind: 'launch', accent: '#a78bfa', logo: 'one', emoji: '😈', badge: true, keywords: ONE_S.keywords, launch: () => useGameDock.getState().show('one') });
  defs.push({ id: 'trust', title: 'ნდობა თუ ღალატი', sub: '🤝 გაყოფა თუ 🗡 მოპარვა? · წყვილები · ხმით · 2–12', kind: 'launch', accent: '#34e0cf', logo: 'trust', emoji: '🤝', badge: true, keywords: 'ნდობა ღალატი გაყოფა მოპარვა წყვილი ქოთანი ბლეფი დარწმუნება trust betrayal split steal', launch: () => useGameDock.getState().show('trust') });
  defs.push({ id: 'guess', title: 'გამოიცანი მოთამაშე', sub: 'ალიასივით, ქომუნითის სახელებით · ორი გუნდი · 4–12', kind: 'launch', accent: '#a58bff', logo: 'guess', emoji: '🕵️', badge: true, keywords: 'გამოიცანი მოთამაშე ვინ არის სახელი მინიშნება გუნდი ალიასი მოპარვა ქომუნითი guess who player name clue team', launch: () => useGameDock.getState().show('guess') });
  defs.push({ id: 'watchparty', title: 'კინო სივრცე', sub: 'ერთად უყურეთ ვიდეოს · სინქრონში + ხმა', kind: 'launch', accent: '#ff5d5d', emoji: '🎬', badge: true, keywords: 'watch party კინო ფილმი youtube ვიდეო together სინქრონი co-watch cinema', launch: () => setWatchPartyOpen(true) });

  const byId = (id: string) => defs.find(d => d.id === id);
  // Every game reachable from the hub, in the order the sections declare. An
  // id in SECTIONS with no matching entry here is simply skipped, so a game
  // that is conditional on a prop (Backrooms, Virtual Space) can be listed
  // unconditionally above.
  const sectionGames = (sec: SectionDef) => sec.ids.map(byId).filter(Boolean) as GameDef[];

  const q = query.trim().toLowerCase();
  const matchesQ = (d: GameDef) => !q || d.title.toLowerCase().includes(q) || d.keywords.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q);
  const liveCount = (d: GameDef) => d.kind === 'match' ? (MATCH[d.id]?.list.length ?? 0) : 0;
  const live = useGamesLive();
  const atAliasPack = useAliasStore(x => x.match?.pack ?? null), atLies = useLiesStore(x => !!x.match), atDraw = useDrawStore(x => !!x.match),
    atCn = useCodenamesStore(x => !!x.match), atSpy = useSpyfallStore(x => !!x.match), atWww = useWWWStore(x => !!x.match);
  const atAlias = atAliasPack === 'alias', atVor = atAliasPack === 'vor';
  const myTable: Record<string, boolean> = { alias: atAlias, vor: atVor, lies: atLies, draw: atDraw, codenames: atCn, spyfall: atSpy, www: atWww };

  /** The party games that can be put aside while their table is kept: back to the table, if this person is at one. */
  // @returnToTable
  const returnToTable = (id: string): boolean => {
    const stores: Record<string, { getState: () => { match: unknown; setMinimized: (minimized: boolean) => void } }> = {
      alias: useAliasStore, vor: useAliasStore, lies: useLiesStore, draw: useDrawStore, codenames: useCodenamesStore, spyfall: useSpyfallStore, www: useWWWStore,
    };
    const st = stores[id]?.getState();
    if (!st?.match) return false;
    // One table store plays both games: a ვოროვსკოი table is not an ალიასი one.
    if ((id === 'alias' || id === 'vor') && ((st.match as { pack?: string }).pack === 'vor') !== (id === 'vor')) return false;
    st.setMinimized(false);
    return true;
  };

  const openGame = (d: GameDef) => {
    recordRecent(d.id);
    if (d.kind === 'launch') d.launch?.();
    // Already at a table of this game (minimized, with the voice running): the way in is back to it,
    // not a second table — one is all a person can be at.
    else if (returnToTable(d.id)) { /* back at the table */ }
    else setSheet(d.id);
  };

  const liveItems = useStableLiveOrder(defs.map(d => ({ id: d.id, n: Math.max(live.people(d.id), myTable[d.id] ? 1 : 0) })).filter(i => i.n > 0));
  const liveDefs = liveItems.map(i => ({ d: byId(i.id)!, n: i.n })).filter(x => x.d);
  const flat = SECTIONS.flatMap(sectionGames);
  const quick = [...recent.map(byId).filter(Boolean) as GameDef[], ...flat.filter(d => NEW_GAMES.has(d.id) && !recent.includes(d.id))].slice(0, 12);
  const tileOf = (d: GameDef) => {
    const tile = <GameTile key={d.id} d={d} at={live.people(d.id)} open={liveCount(d)} isNew={NEW_GAMES.has(d.id)} onOpen={() => openGame(d)} />;
    // მაფიის ღამე is the newest: a full-width first tile, so the two-to-a-row pairing of every other game stays as it was.
    return d.id === 'mfn' ? <div key={d.id} style={{ gridColumn: '1 / -1' }}>{tile}</div> : tile;
  };
  const grid = (items: GameDef[]) => <div className="vm-gh-grid">{items.map(tileOf)}</div>;
  const iconBtn = { width: 56, height: 56, flexShrink: 0, borderRadius: 16, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.7)' } as const;

  return (
    <div className="vm-gh" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 116px)' }}>
      <style>{GH_CSS}</style>

      {/* Header row: the slim 👑 card, and search as an icon that opens an inline field. */}
      <div className="flex items-center" style={{ gap: 8 }}>
        {searchOpen ? (
          <>
            <div className="flex-1 min-w-0 flex items-center" style={{ height: 56, gap: 8, padding: '0 14px', borderRadius: 16, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(124,156,255,0.5)' }}>
              <span aria-hidden className="text-white/40" style={{ fontSize: 15 }}>🔍</span>
              <input autoFocus data-testid="games-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="მოძებნე თამაში…"
                className="flex-1 min-w-0 bg-transparent font-mono text-white placeholder-white/30 outline-none" style={{ fontSize: 14 }} />
              {query && <button onClick={() => setQuery('')} aria-label="გასუფთავება" className="text-white/50" style={{ width: 32, height: 44 }}>✕</button>}
            </div>
            <button onClick={() => { setSearchOpen(false); setQuery(''); }} aria-label="ძიების დახურვა" className="font-mono" style={{ ...iconBtn, fontSize: 12 }}>დახ.</button>
          </>
        ) : (
          <>
            <div className="flex-1 min-w-0"><KingOfGamesCard /></div>
            <button onClick={() => setSearchOpen(true)} aria-label="ძიება" data-testid="games-search-btn" className="flex items-center justify-center active:scale-95 transition-transform" style={iconBtn}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            </button>
          </>
        )}
      </div>

      {q ? (
        (() => {
          const items = defs.filter(matchesQ).sort((x, y) => live.people(y.id) - live.people(x.id));
          return items.length
            ? <div><SecLabel text={`შედეგი · ${items.length}`} />{grid(items)}</div>
            : <p className="text-center font-mono text-[12px] text-white/35" style={{ padding: '40px 0' }}>ვერაფერი მოიძებნა „{query}"</p>;
        })()
      ) : (
        <>
          {/* 1 — who is playing right now */}
          <section data-testid="games-live">
            <div className="flex items-center" style={{ gap: 8, marginBottom: 8 }}>
              <SecLabel text="ახლა ცოცხალია" dot count={liveDefs.length || undefined} accent="#ff4d6d" grow />
              <button onClick={handleRefresh} aria-label="განახლება" className="flex items-center justify-center text-white/45 active:scale-90 transition-transform" style={{ width: 44, height: 44, marginRight: -8 }}>↻</button>
            </div>
            {!live.loaded && liveDefs.length === 0 ? (
              <div className="vm-gh-live-grid">{[0, 1].map(i => <div key={i} className="vm-gh-skel" style={{ height: 84, borderRadius: 18 }} />)}</div>
            ) : liveDefs.length === 0 ? (
              <p className="font-mono text-center text-white/45" style={{ fontSize: 12.5, margin: 0, padding: '14px 12px', borderRadius: 16, border: '1px dashed rgba(255,255,255,0.12)' }}>ახლა ცოცხალი მაგიდა არ არის — იყავი პირველი 🎲</p>
            ) : (
              <div className="vm-gh-live-grid">
                {liveDefs.map(({ d, n }) => (
                  <LiveTile key={d.id} wide={liveDefs.length === 1} d={d} n={n} tables={live.tables(d.id)} mine={!!myTable[d.id]} reduce={reduce}
                    onOpen={() => openGame(d)} onReturn={() => returnToTable(d.id)} />
                ))}
              </div>
            )}
          </section>

          {/* 2 — last played + newly added, one scroller */}
          {quick.length > 0 && (
            <section>
              <SecLabel text="🕹 ბოლოს ნათამაშები · ახალი" />
              <div className="vm-gh-rail">
                {quick.map(d => (
                  <button key={d.id} onClick={() => openGame(d)} className="vm-gh-chip active:scale-95 transition-transform">
                    <span className="relative flex items-center justify-center" style={{ width: 48, height: 48, borderRadius: 14, background: `${d.accent}1f`, border: `1px solid ${d.accent}44` }}>
                      <GameArt d={d} size={34} />
                      {NEW_GAMES.has(d.id) && <span aria-label="ახალი" style={{ position: 'absolute', top: -3, right: -3, width: 9, height: 9, borderRadius: 5, background: '#a855f7', boxShadow: '0 0 0 2px #0c0a18, 0 0 8px #a855f7' }} />}
                    </span>
                    <span className="font-display font-semibold text-white/75 text-center" style={{ fontSize: 10.5, lineHeight: 1.2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', width: '100%' }}>{d.title}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* 3 — the catalogue, by category */}
          <div className="flex flex-col" style={{ gap: 12 }}>
            {SECTIONS.map(sec => {
              const items = sectionGames(sec);
              const open = isOpen(sec.id);
              const liveIn = items.filter(d => live.people(d.id) > 0).length;
              return (
                <section key={sec.id}>
                  <SectionHeader sec={sec} count={items.length} liveIn={liveIn} open={open} onToggle={() => toggleSec(sec.id)} />
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: reduce ? 0 : 0.22, ease: 'easeOut' }} style={{ overflow: 'hidden' }}>
                        <div style={{ paddingTop: 8 }}>{grid(items)}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              );
            })}
          </div>
        </>
      )}

      {/* ── Centered launcher modal for match games ───────────────────── */}
      {/* Portaled to <body>: an ancestor transform would otherwise re-anchor
          the fixed overlay to the page (forcing the user to scroll to it). */}
      {createPortal(
      <AnimatePresence>
        {sheet && MATCH[sheet] && (
          <motion.div className="fixed inset-0 z-[520] flex items-center justify-center px-4 py-6 overflow-y-auto" style={{ background: 'rgba(4,4,10,0.72)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(null)}
            onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
            <motion.div className="w-full max-w-lg rounded-3xl p-5 my-auto max-h-[calc(100vh-48px)] overflow-y-auto" onClick={e => e.stopPropagation()}
              initial={{ y: 24, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 24, scale: 0.96, opacity: 0 }}
              style={{ background: 'rgba(12,10,24,0.99)', border: `1px solid ${MATCH[sheet].accent}55`, boxShadow: `0 18px 60px rgba(0,0,0,0.6), 0 0 40px ${MATCH[sheet].accent}18` }}>
              {(() => {
                const d = byId(sheet)!; const cfg = MATCH[sheet];
                return (
                  <>
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden" style={{ background: `${cfg.accent}1f` }}>
                        {d.logo === 'mafianight' ? <img src="/mafia-night.webp" alt="" className="w-11 h-11 object-contain" /> : d.logo === 'logic' ? <LogicLogo size={42} label={false} /> : <span className="text-2xl">{d.emoji}</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold text-white text-base leading-tight">{d.title}</p>
                        <p className="font-mono text-[11px] text-white/40 truncate">{d.sub}</p>
                      </div>
                      <button onClick={() => setSheet(null)} className="w-8 h-8 rounded-full flex items-center justify-center text-white/50" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>✕</button>
                    </div>
                    <MatchLauncher cfg={cfg} privacy={['uno', 'www', 'blackout', 'spyfall', 'lies', 'alias', 'vor', 'draw', 'codenames'].includes(sheet)} onDone={() => setSheet(null)} onRecord={() => recordRecent(sheet)} />
                  </>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body)}

      {/* Overlays */}
      {voidIqOpen && <Suspense fallback={null}><VoidIQHub onClose={() => setVoidIqOpen(false)} /></Suspense>}
      {maxPuzzleOpen && <Suspense fallback={null}><MaxPuzzleExperience onClose={() => setMaxPuzzleOpen(false)} /></Suspense>}
      {dilemmasHubOpen && <Suspense fallback={null}><DilemmasHub onClose={() => setDilemmasHubOpen(false)} /></Suspense>}
      {philoHubOpen && <Suspense fallback={null}><PhilosophyHub onClose={() => setPhiloHubOpen(false)} /></Suspense>}
      {philoTestOpen && <Suspense fallback={null}><PhiloTestExperience onClose={() => setPhiloTestOpen(false)} /></Suspense>}
      {watchPartyOpen && <Suspense fallback={null}><WatchPartyLauncher onClose={() => setWatchPartyOpen(false)} /></Suspense>}
      {logicOpen && <Suspense fallback={null}><LogicAcademy onClose={() => setLogicOpen(false)} /></Suspense>}
      {noirOpen && <Suspense fallback={null}><NoirAdventure onClose={() => setNoirOpen(false)} /></Suspense>}
      {marsOpen && <Suspense fallback={null}><MarsTerminal onClose={() => setMarsOpen(false)} /></Suspense>}
      {skyOpen && <Suspense fallback={null}><SkyMap onClose={() => setSkyOpen(false)} /></Suspense>}
      {cameraOpen && <Suspense fallback={null}><CameraSpace onClose={() => setCameraOpen(false)} /></Suspense>}
      {dumbOpen && <Suspense fallback={null}><DumbTest onClose={() => setDumbOpen(false)} /></Suspense>}
      {wordOpen && <Suspense fallback={null}><WordGame onClose={() => setWordOpen(false)} /></Suspense>}
      {totOpen && <Suspense fallback={null}><TrickOrTreat onClose={() => setTotOpen(false)} /></Suspense>}
      {whoSaidOpen && <Suspense fallback={null}><WhoSaidGame onClose={() => setWhoSaidOpen(false)} myName={playerName} /></Suspense>}
      {mergeOpen && <Suspense fallback={null}><MergeEvolution onClose={() => setMergeOpen(false)} /></Suspense>}
      {skittlesOpen && <Suspense fallback={null}><SkittlesGame onClose={() => setSkittlesOpen(false)} /></Suspense>}
      {/* Yavela and Sensei have rooms with voices: the app draws them (see MainApp), so that a room outlives this page. */}
      {aristocracyOpen && <Suspense fallback={null}><AristocracyTest onClose={() => setAristocracyOpen(false)} /></Suspense>}
    </div>
  );
}

// ── Hub building blocks ──────────────────────────────────────────────────────
// Spacing scale: 8 / 12 / 16. Everything is a real <button> that contains the game's title.
const GH_CSS = `
@keyframes vmLivePulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(1.5)}}
@keyframes vmGhShimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
.vm-gh{display:flex;flex-direction:column;gap:16px;padding-left:16px;padding-right:16px}
.vm-gh-dot{display:inline-block;width:6px;height:6px;border-radius:3px;background:#ff4d6d;flex-shrink:0;animation:vmLivePulse 1.2s ease-in-out infinite}
.vm-gh-grid{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.vm-gh-live-grid{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(156px,1fr))}
.vm-gh-wide{grid-column:1/-1}
.vm-gh-skel{background:linear-gradient(100deg,rgba(255,255,255,.04) 30%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.04) 70%);background-size:200% 100%;animation:vmGhShimmer 1.4s linear infinite}
.vm-gh-rail{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x proximity;scroll-padding-left:16px;scrollbar-width:none;margin:0 -16px;padding:4px 16px 8px;-webkit-overflow-scrolling:touch}
.vm-gh-rail::-webkit-scrollbar{display:none}
.vm-gh-chip{flex:0 0 76px;min-height:44px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 4px;border-radius:16px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07)}
@media (prefers-reduced-motion:reduce){.vm-gh-skel{animation:none}.vm-gh *{animation-duration:0s!important;transition-duration:0s!important}}
@media (min-width:1024px){.vm-gh-wide{grid-column:auto}.vm-gh-rail{scroll-padding-left:0}.vm-gh-grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}.vm-gh-live-grid{grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}.vm-gh-rail{margin:0;padding-inline:0}}
`;

function SecLabel({ text, count, accent = '#9aa3ff', grow, dot }: { text: string; count?: number; accent?: string; grow?: boolean; dot?: boolean }) {
  return (
    <div className="flex items-center" style={{ gap: 8, marginBottom: grow ? 0 : 8, flex: grow ? 1 : undefined, minWidth: 0 }}>
      {dot && <span className="vm-gh-dot" />}
      <span className="font-display font-bold truncate" style={{ fontSize: 13, letterSpacing: 0.2, background: `linear-gradient(90deg, #fff, ${accent})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{text}</span>
      {count != null && <span className="font-mono font-bold" style={{ fontSize: 10.5, padding: '2px 8px', borderRadius: 999, color: accent, background: `${accent}22` }}>{count}</span>}
      <span aria-hidden className="flex-1" style={{ height: 1, background: `linear-gradient(90deg, ${accent}44, transparent)` }} />
    </div>
  );
}

/** A compact catalogue tile: 40 px icon, title, one line of subtitle; a red dot + number when people are at it. */
function GameTile({ d, at, open, isNew, onOpen }: { d: GameDef; at: number; open: number; isNew: boolean; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="relative flex items-center text-left active:scale-[0.97] transition-transform min-w-0"
      style={{ minHeight: 64, gap: 12, padding: '10px 12px', borderRadius: 16, background: at > 0 ? 'linear-gradient(135deg, rgba(70,12,28,0.7), rgba(12,10,24,0.75))' : 'rgba(12,10,24,0.72)', border: `1px solid ${at > 0 ? 'rgba(255,77,109,0.55)' : `${d.accent}33`}` }}>
      <span className="relative flex-shrink-0 flex items-center justify-center" style={{ width: 40, height: 40, borderRadius: 12, background: `${d.accent}1f` }}><GameArt d={d} size={30} />{isNew && <span aria-label="ახალი" className="absolute" style={{ top: -3, right: -3, width: 8, height: 8, borderRadius: 4, background: '#a855f7', boxShadow: '0 0 0 2px #0c0a18, 0 0 6px #a855f7' }} />}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-display font-bold text-white" style={{ fontSize: 12.5, lineHeight: 1.2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{d.title}</span>
        {at > 0
          ? <span className="flex items-center font-mono font-bold" style={{ gap: 5, fontSize: 10, marginTop: 2, color: '#ff6b85' }}><span className="vm-gh-dot" />{at} თამაშობს</span>
          : open > 0
          ? <span className="block font-mono truncate" style={{ fontSize: 10, marginTop: 2, color: '#7fe0a0' }}>● {open} ღია</span>
          : <span className="block font-mono truncate text-white/35" style={{ fontSize: 10, marginTop: 2 }}>{d.sub}</span>}
      </span>
    </button>
  );
}

/** A big tile for a game people are at right now. The wrapper is a div so the "back to my table" chip is not a button inside a button. */
function LiveTile({ d, n, tables, mine, reduce, wide, onOpen, onReturn }: { wide: boolean; d: GameDef; n: number; tables: number; mine: boolean; reduce: boolean; onOpen: () => void; onReturn: () => void }) {
  return (
    <motion.div layout={!reduce} transition={{ type: 'spring', stiffness: 380, damping: 34 }}
      className={`flex flex-col overflow-hidden${wide ? ' vm-gh-wide' : ''}`}
      style={{ borderRadius: 18, background: 'linear-gradient(150deg, rgba(76,12,30,0.9), rgba(14,10,26,0.88))', border: '1px solid rgba(255,77,109,0.7)', boxShadow: '0 0 0 1px rgba(255,77,109,0.14), 0 6px 24px rgba(255,45,85,0.18)' }}>
      <button onClick={onOpen} className="relative flex items-center text-left active:scale-[0.98] transition-transform min-w-0" style={{ minHeight: 84, gap: 12, padding: '12px 12px' }}>
        <span className="flex-shrink-0 flex items-center justify-center" style={{ width: 52, height: 52, borderRadius: 16, background: `${d.accent}26`, border: `1px solid ${d.accent}55` }}><GameArt d={d} size={38} /></span>
        <span className="flex-1 min-w-0">
          <span className="flex items-center font-mono font-bold" style={{ gap: 5, fontSize: 9, letterSpacing: 1, color: '#ff8da1', marginBottom: 3 }}>
            <span className="vm-gh-dot" />LIVE
          </span>
          <span className="block font-display font-bold text-white" style={{ fontSize: 14, lineHeight: 1.2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{d.title}</span>
          <span className="block font-mono font-bold truncate" style={{ fontSize: 11, marginTop: 3, color: '#ff8da1' }}>👥 {n}{tables > 0 ? ` · ${tables} მაგიდა` : ''}</span>
        </span>
      </button>
      {mine && (
        <button onClick={onReturn} data-testid={`return-${d.id}`} className="font-display font-bold active:scale-[0.98] transition-transform"
          style={{ minHeight: 44, margin: '0 8px 8px', borderRadius: 12, fontSize: 12.5, color: '#2a0a12', background: 'linear-gradient(90deg, #ff8da1, #ffb36b)' }}>↩ დაბრუნება მაგიდასთან</button>
      )}
    </motion.div>
  );
}

/** A category header that is also its own switch: gradient edge in the category colour, count pill, how many of its games are live. */
function SectionHeader({ sec, count, liveIn, open, onToggle }: { sec: SectionDef; count: number; liveIn: number; open: boolean; onToggle: () => void }) {
  return (
    <button onClick={() => { haptic('selection'); onToggle(); }} aria-expanded={open}
      className="w-full flex items-center active:scale-[0.99] transition-transform"
      style={{ minHeight: 48, gap: 12, padding: '0 12px', borderRadius: 16, background: `linear-gradient(100deg, ${sec.accent}${open ? '2e' : '16'}, rgba(255,255,255,0.02) 70%)`, border: `1px solid ${sec.accent}${open ? '66' : '2e'}` }}>
      <span aria-hidden className="flex-shrink-0 flex items-center justify-center" style={{ width: 32, height: 32, borderRadius: 10, fontSize: 16, background: `${sec.accent}22` }}>{sec.emoji}</span>
      <span className="flex-1 min-w-0 text-left font-display font-bold truncate" style={{ fontSize: 14, color: open ? '#fff' : 'rgba(255,255,255,0.75)' }}>{sec.title}</span>
      {liveIn > 0 && <span className="flex items-center font-mono font-bold" style={{ gap: 4, fontSize: 10.5, color: '#ff6b85' }}><span className="vm-gh-dot" />{liveIn}</span>}
      <span className="font-mono font-bold" style={{ fontSize: 10.5, padding: '2px 8px', borderRadius: 999, color: sec.accent, background: `${sec.accent}22` }}>{count}</span>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0"
        style={{ color: open ? sec.accent : 'rgba(255,255,255,0.3)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 180ms ease' }}><path d="M6 9l6 6 6-6" /></svg>
    </button>
  );
}

// ── Shared bits ──────────────────────────────────────────────────────────────
interface LauncherCfg {
  accent: string;
  onCreate: () => void;
  loading: boolean;
  joinCode: string;
  setJoinCode: (v: string) => void;
  onJoin: () => void;
  codeMax: number;
  codePh: string;
  list: any[];
  error: any;
  clearError: () => void;
  /** `done` closes the launcher — a row that takes you into a game must call it. */
  renderRow: (m: any, done: () => void) => JSX.Element;
  extra?: JSX.Element;
  /** A game with its own entry flow (opt-in): drawn instead of the generic play / watch / create screens. */
  custom?: (p: { onDone: () => void; onRecord: () => void }) => JSX.Element;
  /** A game that can be watched asks first whether you came to play or to watch. */
  watch?: {
    /** Tables that can be watched. */
    list: any[];
    refresh: () => void;
    /** Sit down to watch; resolves true when it worked. */
    onWatch: (code: string) => Promise<boolean>;
    renderRow: (m: any, watch: (code: string) => void) => JSX.Element;
  };
}

function MatchLauncher({ cfg, privacy, onDone, onRecord }: { cfg: LauncherCfg; privacy?: boolean; onDone: () => void; onRecord: () => void }) {
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>(cfg.watch ? 'choose' : 'play');
  if (cfg.custom) return cfg.custom({ onDone, onRecord });
  const create = () => { onRecord(); cfg.onCreate(); onDone(); };
  const join = () => { if (!cfg.joinCode.trim()) return; onRecord(); cfg.onJoin(); onDone(); };
  if (cfg.watch && mode === 'choose') return <PlayOrWatch accent={cfg.accent} onPlay={() => setMode('play')} onWatch={() => setMode('watch')} />;
  if (cfg.watch && mode === 'watch') return <WatchScreen cfg={cfg} watch={cfg.watch} onBack={() => setMode('choose')} onDone={onDone} onRecord={onRecord} />;
  return (
    <div className="space-y-3">
      {cfg.watch && <button onClick={() => setMode('choose')} className="font-mono text-[12px] text-white/40">‹ უკან</button>}
      {cfg.extra}
      {privacy && <PrivateToggle accent={cfg.accent} />}
      <button onClick={create} disabled={cfg.loading}
        className="w-full py-3 rounded-2xl font-display font-bold text-white text-sm disabled:opacity-50"
        style={{ background: `linear-gradient(135deg, ${cfg.accent}, #5e5ce6)` }}>
        {cfg.loading ? '…' : '＋ შექმნა'}
      </button>
      <p className="font-mono text-[11px] uppercase tracking-widest text-white/25" style={{ marginBottom: -4 }}>{JOIN_BY_CODE}</p>
      <div className="flex gap-2">
        <input value={cfg.joinCode} onChange={e => cfg.setJoinCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') join(); }}
          placeholder={cfg.codePh} maxLength={cfg.codeMax} aria-label={JOIN_BY_CODE} data-testid="join-code-input"
          className="flex-1 min-w-0 bg-transparent font-mono text-sm text-white placeholder-white/20 outline-none px-3 py-2.5 rounded-xl border border-white/15 focus:border-white/35 transition-colors tracking-widest" />
        <button onClick={join} disabled={!cfg.joinCode.trim() || cfg.loading} data-testid="join-code-go"
          className="px-5 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all active:scale-95 disabled:opacity-40"
          style={{ background: `${cfg.accent}22`, border: `1px solid ${cfg.accent}66`, color: cfg.accent }}>
          შეუერთდი
        </button>
      </div>
      {cfg.error && <p className="font-mono text-[12px] text-neon-red" onClick={cfg.clearError}>{cfg.error}</p>}
      {cfg.list.length > 0 && (
        <div className="space-y-1 max-h-56 overflow-y-auto pt-1">
          <p className="font-mono text-[11px] uppercase tracking-widest text-white/25">ღია თამაშები</p>
          {cfg.list.map((m: any) => cfg.renderRow(m, onDone))}
        </div>
      )}
    </div>
  );
}

/** The first thing a watchable game asks, in the middle of the screen: did you come to play, or to watch? */
function PlayOrWatch({ accent, onPlay, onWatch }: { accent: string; onPlay: () => void; onWatch: () => void }) {
  return (
    <div className="space-y-3 py-1">
      <button onClick={onPlay} className="w-full py-5 rounded-2xl text-center active:scale-[0.98] transition-transform"
        style={{ background: `linear-gradient(135deg, ${accent}, #5e5ce6)` }}>
        <span className="block text-3xl leading-none mb-1.5">🎮</span>
        <span className="block font-display font-bold text-white text-lg">თამაში</span>
        <span className="block font-mono text-[11px] text-white/75 mt-0.5">შექმენი ან შეუერთდი</span>
      </button>
      <button onClick={onWatch} className="w-full py-5 rounded-2xl text-center active:scale-[0.98] transition-transform"
        style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${accent}66` }}>
        <span className="flex justify-center mb-1.5"><EyeIcon size={30} color={accent} /></span>
        <span className="block font-display font-bold text-white text-lg">ყურება</span>
        <span className="block font-mono text-[11px] text-white/50 mt-0.5">უყურე და მოუსმინე</span>
      </button>
    </div>
  );
}

/** Pick a table to watch, by code or from the list. The list refreshes while this is open. */
function WatchScreen({ cfg, watch, onBack, onDone, onRecord }: {
  cfg: LauncherCfg; watch: NonNullable<LauncherCfg['watch']>; onBack: () => void; onDone: () => void; onRecord: () => void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    cfg.clearError();
    watch.refresh();
    const iv = setInterval(watch.refresh, 4000);
    return () => clearInterval(iv);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stay open when it did not work, so the reason can be read — the table may be full or gone.
  const go = async (code: string) => {
    if (busy) return;
    setBusy(true);
    const ok = await watch.onWatch(code);
    setBusy(false);
    if (ok) { onRecord(); onDone(); }
  };
  const byCode = () => { const c = cfg.joinCode.trim(); if (c) void go(c.toUpperCase()); };

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="font-mono text-[12px] text-white/40">‹ უკან</button>
      <div className="flex items-center gap-2">
        <EyeIcon size={18} color={cfg.accent} />
        <p className="font-mono text-[12px] text-white/50">უყურე და მოუსმინე — შენი ხმა არავის ესმის</p>
      </div>
      <div className="flex gap-2">
        <input value={cfg.joinCode} onChange={e => cfg.setJoinCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') byCode(); }}
          placeholder={cfg.codePh} maxLength={cfg.codeMax}
          className="flex-1 min-w-0 bg-transparent font-mono text-sm text-white placeholder-white/20 outline-none px-3 py-2.5 rounded-xl border border-white/15 focus:border-white/35 transition-colors tracking-widest" />
        <button onClick={byCode} disabled={!cfg.joinCode.trim() || busy}
          className="px-5 py-2.5 rounded-xl font-mono text-xs uppercase tracking-wider transition-all active:scale-95 disabled:opacity-40"
          style={{ background: `${cfg.accent}22`, border: `1px solid ${cfg.accent}66`, color: cfg.accent }}>
          ყურება
        </button>
      </div>
      {cfg.error && <p className="font-mono text-[12px] text-neon-red" onClick={cfg.clearError}>{cfg.error}</p>}
      <div className="space-y-1 max-h-56 overflow-y-auto pt-1">
        <p className="font-mono text-[11px] uppercase tracking-widest text-white/25">თამაშები</p>
        {watch.list.length === 0
          ? <p className="font-mono text-[12px] text-white/30 py-3 text-center">ახლა ყურებადი თამაში არ არის</p>
          : watch.list.map((m: any) => watch.renderRow(m, code => { void go(code); }))}
      </div>
    </div>
  );
}

/**
 * One game's artwork: dedicated logo component, bundled image, or emoji.
 *
 * Extracted because this exact switch was pasted twice at different sizes — the
 * grid tile and the recently-played rail — so adding a logo meant remembering
 * both. Sizes that need to run slightly larger to look optically equal (square
 * emblems next to round ones) offset from the caller's size here.
 */
function GameArt({ d, size }: { d: GameDef; size: number }) {
  switch (d.logo) {
    case 'iq':         return <IQLogo size={size} />;
    case 'logic':      return <LogicLogo size={size} label={false} />;
    case 'vspace':     return <VRBustIcon size={size + 2} />;
    case 'philosophy': return <PhilosopherIcon size={size} />;
    case 'uno':        return <UnoLogo size={size + 2} />;
    case 'codenames':  return <NinjaEmblem size={size + 2} />;
    case 'sage':       return <SageIcon size={size + 2} />;
    case 'maxseal':    return <MaxSeal size={size} />;
    case 'liar':       return <CrossedFingersIcon size={size} mask="#181026" />;
    case 'mafianight': return <img src="/mafia-night.webp" alt="" style={{ width: size, height: size, objectFit: 'contain' }} />;
    case 'skittles':   return <SkittlesIcon size={size + 2} />;
    case 'yavela':     return <YavelaIcon size={size + 2} />;
    case 'sensei':     return <SenseiIcon size={size + 2} />;
    case 'toko':       return <TokoIcon size={size + 2} />;
    case 'ice':        return <IceIcon size={size + 2} />;
    case 'bx':         return <BxIcon size={size + 2} />;
    case 'gal':        return <GalIcon size={size + 2} />;
    case 'tel':        return <TelIcon size={size + 2} />;
    case 'auc':        return <AucIcon size={size + 2} />;
    case 'trust':      return <TrustIcon size={size + 2} />;
    case 'bnk':        return <BnkIcon size={size + 2} />;
    case 'one':        return <OneIcon size={size + 2} />;
    case 'gsp':        return <GspIcon size={size + 2} />;
    case 'mfn':        return <MfnIcon size={size + 2} />;
    case 'vor':        return <VorStar size={size + 2} />;
    case 'lk':         return <LkIcon size={size + 2} />;
    case 'guess':      return <GuessIcon size={size + 2} />;
    case 'ganab':      return <img src="/ganab-star.png" alt="" style={{ width: size * 0.72, height: size * 0.72, objectFit: 'contain' }} />;
    default:           return <span style={{ fontSize: Math.round(size * 0.68), lineHeight: 1 }}>{d.emoji}</span>;
  }
}

/**
 * NEW means "added recently", not "we are proud of it". 18 of the 27 games
 * carried the badge, which is the same as none of them carrying it. Keep this
 * list short and prune it as things stop being new.
 */
const NEW_GAMES = new Set(['mfn', 'vor', 'bnk', 'one', 'skittles', 'yavela', 'sensei', 'toko', 'ice', 'bx', 'gal', 'tel', 'auc', 'trust', 'guess', 'lk', 'gsp', 'noir', 'mergeevo', 'logic', 'poker', 'trickortreat']);

function NumPicker({ label, values, value, onChange, accent }: { label: string; values: number[]; value: number; onChange: (n: number) => void; accent: string }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="font-mono text-[12px] text-white/30 uppercase tracking-wider">{label}:</span>
      {values.map(n => (
        <button key={n} onClick={() => onChange(n)} className="px-2.5 py-0.5 rounded-full font-mono text-[12px] transition-all"
          style={{ background: value === n ? `${accent}33` : 'rgba(255,255,255,0.03)', border: `1px solid ${value === n ? accent : 'rgba(255,255,255,0.08)'}`, color: value === n ? accent : 'rgba(255,255,255,0.35)' }}>
          {n}
        </button>
      ))}
    </div>
  );
}

function CheckersRow({ match, onJoin }: { match: CheckersMatchListItem; onJoin: (code: string) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white">
          {match.redName} vs {match.blackName ?? <span className="text-white/30">{t.games.checkers.waiting}</span>}
        </p>
        <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
      </div>
      {match.status === 'waiting' && (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(0,245,255,0.1)', border: '1px solid rgba(0,245,255,0.25)', color: '#00f5ff' }}>
          {t.games.checkers.join}
        </button>
      )}
      {match.status === 'active' && (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(155,0,255,0.08)', border: '1px solid rgba(155,0,255,0.2)', color: '#c084fc' }}>
          {t.games.checkers.spectate}
        </button>
      )}
    </div>
  );
}

function CodenamesRow({ match, onJoin }: { match: CnListItem; onJoin: (code: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(155,0,255,0.1)', border: '1px solid rgba(155,0,255,0.25)', color: '#c084fc' }}>
        შეუერთდი
      </button>
    </div>
  );
}

function DrawRow({ match, onJoin }: { match: DrawListItem; onJoin: (code: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(255,140,38,0.1)', border: '1px solid rgba(255,140,38,0.25)', color: '#ff8c26' }}>
        შეუერთდი
      </button>
    </div>
  );
}

/**
 * A poker table in the lobby list.
 *
 * Shows the blinds and how full it is — never a chip count and never a "prize".
 * A lobby row is where a social product either reads as social or does not.
 */
function PokerRow({ table, onJoin }: { table: any; onJoin: (code: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{table.name}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{table.code}</span>
          <span className="font-mono text-[12px] text-white/20">{table.seated}/{table.maxSeats}</span>
          <span className="font-mono text-[12px] text-white/20">{table.smallBlind}/{table.bigBlind}</span>
        </div>
      </div>
      <button onClick={() => onJoin(table.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.25)', color: '#38bdf8' }}>
        შესვლა
      </button>
    </div>
  );
}

function SpyfallRow({ match, onJoin }: { match: SpyfallListItem; onJoin: (code: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(255,45,85,0.1)', border: '1px solid rgba(255,45,85,0.25)', color: '#ff5d6c' }}>
        შეუერთდი
      </button>
    </div>
  );
}

function LiesRow({ match, onJoin }: { match: LiesListItem; onJoin: (code: string) => void }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
          {match.status !== 'waiting' && <span className="font-mono text-[12px]" style={{ color: '#7fe0a0' }}>● მიმდინარეობს</span>}
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(168,85,247,0.12)', border: '1px solid rgba(168,85,247,0.3)', color: '#c084fc' }}>
        შეუერთდი
      </button>
    </div>
  );
}

function AliasRow({ match, onJoin, accent = '#4d9fff' }: { match: AliasListItem; onJoin: (code: string) => void; accent?: string }) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
          {match.status !== 'waiting' && <span className="font-mono text-[12px]" style={{ color: '#7fe0a0' }}>● მიმდინარეობს</span>}
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: `${accent}1a`, border: `1px solid ${accent}40`, color: accent }}>
        შეუერთდი
      </button>
    </div>
  );
}

function AliasWatchRow({ match, onWatch, accent = '#4d9fff' }: { match: AliasWatchItem; onWatch: (code: string) => void; accent?: string }) {
  const live = match.status === 'play';
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
          <span className="font-mono text-[11px]" style={{ color: live ? '#7fe0a0' : 'rgba(255,255,255,0.35)' }}>{live ? '● მიმდინარეობს' : 'ლობი'}</span>
          {match.spectatorCount > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-white/40"><EyeIcon size={11} color="rgba(255,255,255,0.4)" />{match.spectatorCount}</span>
          )}
        </div>
      </div>
      <button onClick={() => onWatch(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: `${accent}1a`, border: `1px solid ${accent}40`, color: accent }}>
        ყურება
      </button>
    </div>
  );
}

function BlackoutRow({ match, onJoin }: { match: BlackoutListItem; onJoin: (code: string) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostName}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers} {t.commB.plAbbr}</span>
        </div>
      </div>
      <button onClick={() => onJoin(match.code)}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: 'rgba(255,211,77,0.1)', border: '1px solid rgba(255,211,77,0.25)', color: '#ffd34d' }}>
        {t.games.blackout.join}
      </button>
    </div>
  );
}

function WWWRow({ match, onJoin, onWatch }: { match: WWWListItem; onJoin: (code: string) => void; onWatch: (code: string) => void }) {
  const t = useT();
  const isWaiting = match.status === 'waiting';
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.hostNickname}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount} {t.commB.plAbbr}</span>
          <span className="font-mono text-[12px] text-white/20">{match.questionsCount} {t.commB.qAbbr}</span>
        </div>
      </div>
      {isWaiting ? (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(168,85,247,0.1)', border: '1px solid rgba(168,85,247,0.25)', color: '#c084fc' }}>
          {t.games.www.join}
        </button>
      ) : (
        <button onClick={() => onWatch(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(168,85,247,0.06)', border: '1px solid rgba(168,85,247,0.15)', color: 'rgba(192,132,252,0.6)' }}>
          {t.games.www.spectate}
        </button>
      )}
    </div>
  );
}

function UnoRow({ match, onJoin, onSpectate }: { match: UnoListItem; onJoin: (code: string) => void; onSpectate: (code: string) => void }) {
  const t = useT();
  const canJoin = match.status === 'waiting' && match.playerCount < match.maxPlayers;
  const isActive = match.status === 'active';
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">
          {match.playerNicknames.length > 0 ? match.playerNicknames.join(', ') : '—'}
        </p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/{match.maxPlayers}</span>
          {match.status === 'waiting' && <span className="font-mono text-[12px] text-white/20">{t.games.uno.waitingForPlayers}</span>}
        </div>
      </div>
      {canJoin && (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(255,100,0,0.12)', border: '1px solid rgba(255,100,0,0.3)', color: '#fb923c' }}>
          {t.games.uno.join}
        </button>
      )}
      {isActive && (
        <button onClick={() => onSpectate(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(155,0,255,0.08)', border: '1px solid rgba(155,0,255,0.2)', color: '#c084fc' }}>
          {t.games.uno.spectate}
        </button>
      )}
    </div>
  );
}

function JokerRow({ match, onJoin }: { match: JokerMatchListItem; onJoin: (code: string) => void }) {
  const t = useT();
  const isWaiting = match.status === 'waiting';
  const isActive = ['declaration', 'playing', 'round_end'].includes(match.status);
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{match.playerNames.join(', ') || '—'}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{match.code}</span>
          <span className="font-mono text-[12px] text-white/20">{match.playerCount}/4</span>
          <span className="font-mono text-[12px] text-white/20">{match.mode === 'classic' ? t.games.joker.modeClassic : t.games.joker.modeNines}</span>
        </div>
      </div>
      {isWaiting && match.playerCount < 4 && (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(255,165,0,0.12)', border: '1px solid rgba(255,165,0,0.3)', color: '#fbbf24' }}>
          {t.games.joker.join}
        </button>
      )}
      {isActive && (
        <button onClick={() => onJoin(match.code)}
          className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
          style={{ background: 'rgba(155,0,255,0.08)', border: '1px solid rgba(155,0,255,0.2)', color: '#c084fc' }}>
          {t.games.joker.spectate}
        </button>
      )}
    </div>
  );
}
