import { withoutWatchChoice } from '@/lib/watchChoice';
import { useAuthStore } from '@/store/authStore';
import { useGameStore } from '@/store/gameStore';
import { useGameDock, type DockGame } from '@/store/gameDockStore';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useTokoStore } from '@/store/tokoStore';
import { useIceStore } from '@/store/iceStore';
import { useBxStore } from '@/store/bxStore';
import { useGalStore } from '@/store/galStore';
import { useTelStore } from '@/store/telStore';
import { useAucStore } from '@/store/aucStore';
import { useTrustStore } from '@/store/trustStore';
import { useIdentityStore } from '@/store/identityStore';
import { useDecodeStore } from '@/store/decodeStore';
import { useRingStore } from '@/store/ringStore';
import { useMineStore } from '@/store/mineStore';
import { useOneStore } from '@/store/oneStore';
import { useGspStore } from '@/store/gspStore';
import { useCourtStore } from '@/store/courtStore';
import { useAgStore } from '@/store/agStore';
import { useMfnStore } from '@/store/mfnStore';
import { useBnkStore } from '@/store/bnkStore';
import { useLkStore } from '@/store/lkStore';
import { useGuessStore } from '@/store/guessStore';
import { useWWWStore } from '@/store/wwwStore';
import { useLiesStore } from '@/store/liesStore';
import { useSpyfallStore } from '@/store/spyfallStore';
import { useCodenamesStore } from '@/store/codenamesStore';
import { useAliasStore } from '@/store/aliasStore';
import { useDrawStore } from '@/store/drawStore';
import { useUnoStore } from '@/store/unoStore';
import { useJokerStore } from '@/store/jokerStore';
import { usePokerStore } from '@/store/pokerStore';
import { useSxvaMafiaStore } from '@/store/sxvaMafiaStore';

type Watch = (code: string, name: string) => Promise<unknown>;
/** A dock game is drawn by the app once it is shown. */
const dock = (game: DockGame, watch: Watch): Watch => async (code, name) => {
  const ok = await watch(code, name);
  if (ok) useGameDock.getState().show(game);
  return ok;
};
/** A store whose action resolves to nothing: in when it holds a room and no error. */
const page = (read: () => { error?: string | null }, has: () => boolean, run: Watch): Watch => async (code, name) => {
  await run(code, name);
  return has() && !read().error;
};
const match = (s: { getState(): { match?: unknown; error?: string | null; joinMatch?: unknown } }, run: Watch) => page(() => s.getState(), () => !!s.getState().match, run);

/** How each game is entered to watch, keyed by the server's game prefix (ownerRooms.ts). */
const WATCH: Record<string, Watch> = {
  mafia: page(() => useGameStore.getState() as any, () => !!useGameStore.getState().room, (c, n) => useGameStore.getState().joinRoom(c, n, true)),
  sensei: dock('sensei', (c, n) => useSenseiCoopStore.getState().spectateRoom(c, n)),
  yavela: dock('yavela', (c, n) => useYavelaStore.getState().spectateRoom(c, n)),
  toko: dock('toko', (c, n) => useTokoStore.getState().spectateMatch(c, n)),
  ice: dock('ice', (c, n) => useIceStore.getState().spectateMatch(c, n)),
  bx: dock('bx', (c, n) => useBxStore.getState().spectateMatch(c, n)),
  gal: dock('gal', (c, n) => useGalStore.getState().spectateMatch(c, n)),
  tel: dock('tel', (c, n) => useTelStore.getState().spectateMatch(c, n)),
  auc: dock('auc', (c, n) => useAucStore.getState().spectateMatch(c, n)),
  mine: dock('mine', (c, n) => useMineStore.getState().spectateMatch(c, n)),
  ring: dock('ring', (c, n) => useRingStore.getState().spectateMatch(c, n)),
  decode: dock('decode', (c, n) => useDecodeStore.getState().spectateMatch(c, n)),
  identity: dock('identity', (c, n) => useIdentityStore.getState().spectateMatch(c, n)),
  trust: dock('trust', (c, n) => useTrustStore.getState().spectateMatch(c, n)),
  one: dock('one', (c, n) => useOneStore.getState().spectateMatch(c, n)),
  gsp: dock('gsp', (c, n) => useGspStore.getState().spectateMatch(c, n)),
  court: dock('court', (c, n) => useCourtStore.getState().spectateMatch(c, n)),
  ag: dock('ag', (c, n) => useAgStore.getState().spectateMatch(c, n)),
  mfn: dock('mfn', (c, n) => useMfnStore.getState().spectateMatch(c, n)),
  bnk: dock('bnk', (c, n) => useBnkStore.getState().spectateMatch(c, n)),
  lk: dock('lk', (c, n) => useLkStore.getState().spectateMatch(c, n)),
  guess: dock('guess', (c, n) => useGuessStore.getState().spectateMatch(c, n)),
  www: match(useWWWStore, (c, n) => useWWWStore.getState().spectateMatch(c, n)),
  lies: match(useLiesStore, (c, n) => useLiesStore.getState().spectateMatch(c, n)),
  spy: match(useSpyfallStore, (c, n) => useSpyfallStore.getState().spectateMatch(c, n)),
  cn: match(useCodenamesStore, (c, n) => useCodenamesStore.getState().spectateMatch(c, n)),
  alias: match(useAliasStore, (c, n) => useAliasStore.getState().spectateMatch(c, n)),
  draw: match(useDrawStore, (c, n) => useDrawStore.getState().spectateMatch(c, n)),
  uno: match(useUnoStore, c => useUnoStore.getState().spectateMatch(c)),
  joker: match(useJokerStore, (c, n) => useJokerStore.getState().joinMatch(c, n)),
  xm: match(useSxvaMafiaStore, (c, n) => useSxvaMafiaStore.getState().joinMatch(c, n)),
  poker: page(() => usePokerStore.getState(), () => !!usePokerStore.getState().table, c => usePokerStore.getState().joinTable(c)),
};

export const canOpenAsWatcher = (game: string): boolean => !!WATCH[game];
export async function openAsWatcher(game: string, code: string): Promise<boolean> {
  const name = useAuthStore.getState().profile?.username ?? 'Owner';
  return !!(await withoutWatchChoice(async () => WATCH[game]?.(code, name)));
}
