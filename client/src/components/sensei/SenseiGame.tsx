import '@/styles/kit.css';
import { soloStart, soloFinish } from '@/lib/soloRun';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useSettingsStore } from '@/store/settingsStore';
import { useAuthStore } from '@/store/authStore';
import { socket } from '@/lib/socket';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { useSenseiCoopStore, coopInbox, watchInbox, isWatching } from '@/store/senseiCoopStore';
import { useGameDock } from '@/store/gameDockStore';
import { RoomPill, SENSEI_TONE } from '@/components/ui/RoomDoor';
import * as T from './senseiText';
import { createGame, advance, takeEvents, respawn, respawnCoop, hurt, abilitiesFor, MAX_ENERGY, type Game } from './senseiEngine';
import { noInput, TS, type Input, type GameEvent, type Abilities, type BossId, type Role } from './senseiTypes';
import { buildLevel, levelAt, levelIndex, LEVEL_COUNT, TOTAL_LEVELS, WORLD_COUNT } from './senseiLevels';
import { levelMenu, continueIndex as furthestIndex, showsEnding, nextIndex, progress, type StageInfo } from './senseiMenu';
import { makeCamera, updateCamera, drawFrame, addFx, eventFx, updateFx, type Fx } from './senseiWorld';
import { LEGENDARY_ID } from './senseiBosses';
import { SenseiAudio } from './senseiAudio';
import { loadSave, storeSave, clearSave, applyResult, grant, formatTime, type Save } from './senseiSave';
import { C, Btn, Panel, Bar, Chip, Pic, speakerColor } from './senseiUi';
import { YavelaIcon } from '../yavela/YavelaIcon';
import { CoopHome, CoopLobby, CoopDone, CoopPause, RoomExit, WatchHud, type CoopResult, type WatchHudState } from './SenseiCoop';
import { encodeState, newGhost, hearState, stepGhost, collect, absorb, newCursor, tallyOf, type Cursor, type Tally } from './senseiCoop';
import { newWatchRun, createWatchGame, setFollow, hearWatch, absorbWatch, stepWatch, takeFor, progressOf, bothDone, type WatchRun } from './senseiWatch';

/**
 * სენსეის კუჭები — the whole game, as one full-screen overlay.
 *
 * A canvas that runs the world, a layer of HTML on top for the numbers and the talking, and
 * buttons under the thumbs. The rules are in senseiEngine.ts, the levels in senseiLevels.ts, the
 * pictures in senseiDraw.ts and senseiWorld.ts, and every word the player reads in senseiText.ts.
 */

type Screen = 'title' | 'worlds' | 'help' | 'achievements' | 'settings' | 'credits' | 'play' | 'coop' | 'lobby';
type Phase = 'playing' | 'dead' | 'done';
type Line = T.Line;

interface Dialogue { lines: Line[]; i: number; after: 'none' | 'ending' }
interface Result {
  index: number; kuchebi: number; total: number; gold: number; secrets: number; secretTotal: number; time: number; capKept: boolean; fresh: string[]; ending: boolean; best: number; replay: boolean;
}
interface Toast { id: number; title: string; text: string; tone: 'ach' | 'ability' | 'info' }
interface Hud {
  kuchebi: number; energy: number; hatless: boolean; abilities: Abilities; boss: { name: string; hp: number; max: number } | null; sign: string; tag: string; name: string;
  /** Who this phone is playing, and — in a level for two — the other one. */
  role: Role;
  partner: { name: string; role: Role; done: boolean; paused: boolean; gone: boolean } | null;
  /** At the door, waiting for the other. */
  waiting: boolean;
}
interface Ui { screen: Screen; phase: Phase; paused: boolean; dialogue: Dialogue | null; death: string; result: Result | null; coopDone: CoopResult | null; picker: boolean }

/** What a phone keeps about the level it is playing with somebody else. */
interface CoopRun {
  roomId: string; round: number; meId: string; role: Role; partnerRole: Role; partnerName: string; myName: string;
  cursor: Cursor; stateAt: number; syncAt: number; fullAt: number; doneAt: number; flagToastAt: number;
  myTally: Tally | null; theirTally: Tally | null; finished: boolean;
}

const pick = <A,>(list: readonly A[]): A => list[Math.floor(Math.random() * list.length)]!;
/** The first stage as the title screen shows it: close up on Sensei, without the shop front that would stand half in the picture. */
const showLevel = () => { const l = buildLevel(1, 1); return { ...l, spawns: l.spawns.filter(s => s.type !== 'shop') }; };
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyX', 'KeyZ']);
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];

const EMPTY_HUD: Hud = { kuchebi: 0, energy: MAX_ENERGY, hatless: false, abilities: abilitiesFor(0), boss: null, sign: '', tag: '', name: '', role: 'sensei', partner: null, waiting: false };

/** What counts toward the achievements while a level is running: the kuchebi eaten (medals are not kuchebi). */
const liveKuchebi = (g: Game) => (g.role === 'sensei' ? g.kuchebi : 0);

/** Is this a screen with fingers on it? */
function isTouch(): boolean {
  try { return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch { return false; }
}

/**
 * Holding a button down is not a long press on a word. A phone does not know that: with a thumb kept
 * on the jump button for a moment, iOS decides something is being selected and offers to copy it or
 * look it up. So, for as long as the game is open, nothing in the page can be selected, no menu of
 * copy-and-look-up can open, and a selection that somehow starts is cleared at once.
 */
function useNoSelect(active = true): void {
  useEffect(() => {
    if (!active) return undefined;
    const stop = (e: Event) => { e.preventDefault(); };
    const clear = () => { const sel = window.getSelection?.(); if (sel && sel.rangeCount > 0 && !sel.isCollapsed) sel.removeAllRanges(); };
    document.addEventListener('selectstart', stop);
    document.addEventListener('contextmenu', stop);
    document.addEventListener('selectionchange', clear);
    const body = document.body.style;
    const before = { select: body.getPropertyValue('user-select'), webkit: body.getPropertyValue('-webkit-user-select'), callout: body.getPropertyValue('-webkit-touch-callout') };
    body.setProperty('user-select', 'none'); body.setProperty('-webkit-user-select', 'none'); body.setProperty('-webkit-touch-callout', 'none');
    return () => {
      document.removeEventListener('selectstart', stop);
      document.removeEventListener('contextmenu', stop);
      document.removeEventListener('selectionchange', clear);
      for (const [name, v] of [['user-select', before.select], ['-webkit-user-select', before.webkit], ['-webkit-touch-callout', before.callout]] as const) {
        if (v) body.setProperty(name, v); else body.removeProperty(name);
      }
    };
  }, [active]);
}

// ── The game itself ────────────────────────────────────────────────────────────

export function SenseiGame({ onClose }: { onClose: () => void }) {
  // Put aside (see store/gameDockStore.ts): still in the room and on its voice, but the screen is the app's. The
  // game gives the page back — scrolling, swiping, selecting text — and draws nothing but the strip across the top.
  const minimized = useGameDock(s => s.minimized);
  const room = useSenseiCoopStore(s => s.room);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  useNoSelect(!hidden);
  const sfxSetting = useSettingsStore(s => s.sfxEnabled);
  const musicSetting = useSettingsStore(s => s.musicEnabled);

  const saveRef = useRef<Save>(loadSave());
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const edit = useCallback((fn: (s: Save) => void) => { fn(saveRef.current); storeSave(saveRef.current); bump(); }, []);
  const save = saveRef.current;

  const [ui, setUi] = useState<Ui>({ screen: 'title', phase: 'playing', paused: false, dialogue: null, death: '', result: null, coopDone: null, picker: false });
  const uiRef = useRef(ui);
  const patch = useCallback((p: Partial<Ui>) => { uiRef.current = { ...uiRef.current, ...p }; setUi(uiRef.current); }, []);
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  /** Something a boss is shouting across the whole screen, in big shaking letters. */
  const [shout, setShout] = useState<{ id: number; text: string } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const touch = useMemo(isTouch, []);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const audio = useRef<SenseiAudio>(null as unknown as SenseiAudio);
  if (!audio.current) audio.current = new SenseiAudio();

  /** Everything the loop needs that React does not need to see change. */
  const L = useRef({
    g: null as Game | null, show: null as Game | null, showAt: 0, index: 0, cam: makeCamera(), fx: [] as Fx[], t: 0, runTime: 0,
    keys: new Set<string>(), touch: noInput() as Input, bubble: { text: '', until: 0 }, idle: 0, hudSig: '', hudAt: 0, outroAt: -1, outroBoss: null as BossId | null,
    konami: 0, toastId: 1, snap: true, theme: 'village' as string, coop: null as CoopRun | null, watch: null as WatchRun | null, watchHudSig: '',
  }).current;
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const [exitOpen, setExitOpen] = useState(false);
  const [watchHud, setWatchHud] = useState<WatchHudState | null>(null);

  // ── Two together: the room, the voice ──
  const profile = useAuthStore(s => s.profile);
  const meId = profile?.id ?? (socket as unknown as { id?: string }).id ?? '';
  // Somebody who is only watching hears all of it and is never heard: the server gives them a token that cannot
  // publish at all (see senseiVoiceRights), and the microphone stays locked.
  const watching = isWatching(room, meId);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `sensei_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: watching });

  // ── Sound follows the app's switch until he picks one of his own ──
  const soundOn = save.sound ?? sfxSetting;
  const musicOn = save.music ?? musicSetting;
  const volume = useSettingsStore(s => s.sfxVolume);
  useEffect(() => { audio.current.sfxOn = soundOn; audio.current.setVolume(volume / 100); }, [soundOn, volume]);
  useEffect(() => {
    audio.current.musicOn = musicOn;
    if (!musicOn) audio.current.stopMusic(); else if (audio.current) audio.current.startMusic((L.theme as 'village') ?? 'village');
  }, [musicOn, L]);
  useEffect(() => () => { audio.current.dispose(); }, []);
  // The room put aside is silent: its music must not play over the app.
  useEffect(() => {
    if (hidden) audio.current.stopMusic();
    else if (audio.current.musicOn) audio.current.startMusic((L.theme as 'village') ?? 'village');
  }, [hidden, L]);
  // The room is gone while it was put aside (it closed, or this phone was dropped from it): nothing to come back to.
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);

  const toast = useCallback((title: string, text = '', tone: Toast['tone'] = 'info', ms?: number) => {
    const id = L.toastId++;
    setToasts(list => [...list.slice(-2), { id, title, text, tone }]);
    window.setTimeout(() => setToasts(list => list.filter(t => t.id !== id)), ms ?? (tone === 'info' ? 1800 : 3000));
  }, [L]);

  const say = useCallback((text: string, ms = 2200) => { L.bubble = { text, until: L.t + ms / 1000 }; }, [L]);

  /** Anything newly earned goes in the book and on the screen. */
  const award = useCallback((live = 0) => {
    const fresh = grant(saveRef.current, { kuchebi: live });
    if (fresh.length) {
      storeSave(saveRef.current);
      for (const id of fresh) { const a = T.ACHIEVEMENTS.find(x => x.id === id); if (a) toast(a.name, a.desc, 'ach'); }
      bump();
    }
    return fresh;
  }, [toast]);

  // Leaving the game for any reason leaves the room: the other player must not be left waiting for somebody who is not there.
  // (Deferred a moment: a development build pretends to unmount and mount every component once, and that is not
  // the game closing — it must not walk somebody out of a room they have just been brought into by an invitation.)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useSenseiCoopStore.getState().leaveRoom(); }, 0); };
  }, []);

  // A handle for tests in the browser, in development only: a production build does not contain it.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__sensei = { L, startLevel: (i: number) => startLevel(i), patch, save: () => saveRef.current };
    return () => { delete w.__sensei; };
  });

  // ── Size ──
  useEffect(() => {
    const el = rootRef.current;
    // A game that is put aside is not on the screen and measures as nothing: keep the size it had.
    const measure = () => { const r = el?.getBoundingClientRect(); if (r && (r.width < 10 || r.height < 10)) return; setSize({ w: Math.round(r?.width ?? window.innerWidth), h: Math.round(r?.height ?? window.innerHeight) }); };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(measure) : null;
    ro?.observe(el!);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const portrait = size.h > size.w * 1.12;
  const playing = ui.screen === 'play';
  const stageH = playing && touch && portrait ? Math.round(Math.min(size.h * 0.6, size.w * 1.1)) : size.h;

  // ── Starting, restarting, finishing ──
  const startLevel = useCallback((index: number) => {
    const { world, stage } = levelAt(index);
    const lvl = buildLevel(world, stage);
    L.g = createGame(lvl, { baseTotal: saveRef.current.total + saveRef.current.medals });
    L.coop = null;
    L.index = index; L.fx = []; L.runTime = 0; L.snap = true; L.idle = 0; L.outroAt = -1; L.outroBoss = null; L.bubble = { text: '', until: 0 };
    L.theme = lvl.boss ? 'boss' : lvl.theme;
    if (audio.current.musicOn) audio.current.startMusic(lvl.theme);
    let dialogue: Dialogue | null = null;
    const lines: Line[] = [];
    if (index === 0 && !saveRef.current.seenOpening) lines.push(...T.OPENING);
    if (stage === 1 && !saveRef.current.seenWorlds.includes(world)) lines.push(...T.ALL_WORLD_INTRO[world - 1]!);
    if (lines.length) dialogue = { lines, i: 0, after: 'none' };
    edit(s => { if (index === 0) s.seenOpening = true; if (stage === 1 && !s.seenWorlds.includes(world)) s.seenWorlds.push(world); });
    patch({ screen: 'play', phase: 'playing', paused: false, dialogue, death: '', result: null, coopDone: null, picker: false });
    setShout(null);
    setHud({ ...EMPTY_HUD, abilities: L.g.abilities, tag: `${world}-${stage}`, name: lvl.name });
    soloStart('sensei');   // XP alone: from here to the level cleared (two together is counted by the server)
  }, [L, edit, patch]);

  const finishLevel = useCallback((g: Game) => {
    const l = g.level;
    const index = levelIndex(l.world, l.stage);
    const legendary = g.taken.has(LEGENDARY_ID);
    const prev = saveRef.current.records[l.id]?.kuchebi ?? 0;
    // the story's ending is for the first time its last boss falls; played again, the door leads on
    const replay = !!saveRef.current.records[l.id];
    const ending = showsEnding(index, replay);
    edit(s => applyResult(s, index, { kuchebi: g.kuchebi, gold: g.gold, secrets: g.secrets, time: L.runTime, capKept: g.noCapLost, boss: l.boss, legendary }));
    const fresh = award(0);
    soloFinish('sensei', true);
    patch({
      phase: 'done',
      result: {
        index, kuchebi: g.kuchebi, total: l.kuchiTotal, gold: g.gold, secrets: g.secrets, secretTotal: l.secretTotal, time: L.runTime, capKept: g.noCapLost,
        fresh, ending, best: Math.max(prev, g.kuchebi), replay,
      },
    });
  }, [L, edit, award, patch]);

  const toTitle = useCallback(() => {
    if (L.g?.status === 'dead' && !L.coop && !L.watch) soloFinish('sensei', false);   // given up after trying
    L.g = null; L.theme = 'village'; L.coop = null; L.watch = null;
    setWatchHud(null); L.watchHudSig = '';
    if (audio.current.musicOn) audio.current.startMusic('village');
    patch({ screen: 'title', phase: 'playing', paused: false, dialogue: null, result: null, coopDone: null, picker: false });
  }, [L, patch]);

  // ── Two together ──

  /** A level begins, for the two in the room: each phone runs all of it, for its own player. */
  const startCoopLevel = useCallback((rm: NonNullable<typeof room>) => {
    const me = rm.players.find(p => p.userId === meId) ?? rm.players[0]!;
    const other = rm.players.find(p => p !== me) ?? null;
    const role: Role = me.role;
    const partnerRole: Role = other?.role ?? (role === 'sensei' ? 'yavela' : 'sensei');
    const { world, stage } = levelAt(rm.level);
    const lvl = buildLevel(world, stage);
    const g = createGame(lvl, { baseTotal: saveRef.current.total + saveRef.current.medals, role, coop: true });
    g.partner = newGhost(partnerRole, other?.nickname ?? '…');
    L.g = g; L.index = rm.level; L.fx = []; L.runTime = 0; L.snap = true; L.idle = 0; L.outroAt = -1; L.outroBoss = null; L.bubble = { text: '', until: 0 };
    L.coop = {
      roomId: rm.id, round: rm.round, meId, role, partnerRole, partnerName: other?.nickname ?? '…', myName: me.nickname,
      cursor: newCursor(), stateAt: 0, syncAt: 0, fullAt: 0, doneAt: 0, flagToastAt: -9, myTally: null, theirTally: null, finished: false,
    };
    coopInbox.clear();
    L.theme = lvl.boss ? 'boss' : lvl.theme;
    if (audio.current.musicOn) audio.current.startMusic(lvl.theme);
    patch({ screen: 'play', phase: 'playing', paused: false, dialogue: null, death: '', result: null, coopDone: null });
    setHud({ ...EMPTY_HUD, role, abilities: g.abilities, tag: `${world}-${stage}`, name: lvl.name, partner: { name: other?.nickname ?? '…', role: partnerRole, done: false, paused: false, gone: false } });
  }, [L, patch, meId]);

  /** Both are at the door: what each did goes in his own book, and the result of the two is shown. */
  const finishCoop = useCallback((g: Game) => {
    const co = L.coop;
    if (!co || co.finished || !co.myTally) return;
    co.finished = true;
    const l = g.level;
    const index = levelIndex(l.world, l.stage), mine = co.myTally, sensei = co.role === 'sensei';
    edit(s => applyResult(s, index, {
      kuchebi: sensei ? mine.items : 0, medals: sensei ? 0 : mine.items, gold: mine.gold, secrets: mine.secrets, time: mine.time, capKept: mine.capKept,
      boss: l.boss, legendary: mine.legendary, together: true,
    }));
    const fresh = award(0);
    patch({ phase: 'done', coopDone: { index, mine, theirs: co.theirTally, myName: co.myName, theirName: co.partnerName, last: index >= LEVEL_COUNT - 1, fresh } });
  }, [L, edit, award, patch]);

  /** He has reached the door: what he has to show for the level is written down, and the other is told. */
  const coopDoor = useCallback((g: Game) => {
    const co = L.coop;
    if (!co || co.myTally) return;
    co.myTally = tallyOf(g, L.runTime, g.taken.has(g.role === 'sensei' ? LEGENDARY_ID : LEGENDARY_ID + 1000));
    co.syncAt = 0;
  }, [L]);

  /** Each frame of a level for two: take in what the other says, say what is new, and see whether it is over. */
  const coopTick = useCallback((g: Game, dt: number, paused: boolean) => {
    const co = L.coop;
    if (!co || !g.partner) return;
    const now = L.t;
    for (const m of coopInbox.states.splice(0)) hearState(g.partner, m, now);
    for (const m of coopInbox.syncs.splice(0)) {
      const got = absorb(g, m, co.partnerRole);
      if (m.done) co.theirTally = m.done;
      if (got.flags > 0 && now - co.flagToastAt > 1.5) { co.flagToastAt = now; toast(T.COOP.flag); }
    }
    stepGhost(g.partner, dt, now);
    const st = useSenseiCoopStore.getState();
    if (now - co.stateAt >= 1 / 15) { co.stateAt = now; st.sendState(encodeState(g, paused)); }
    if (now - co.syncAt >= 0.12) {
      co.syncAt = now;
      const full = now - co.fullAt >= 4;
      const m = collect(g, co.cursor, full);
      if (m) { if (full) co.fullAt = now; st.sendSync({ ...m, done: co.myTally }); }
      else if (co.myTally && now - co.doneAt >= 1.5) { co.doneAt = now; st.sendSync({ taken: [], killed: [], broken: [], flags: [], zones: [], boss: null, done: co.myTally, full: false }); }
    }
    if (co.myTally && !co.finished) {
      const rm = st.room;
      const gone = !rm || rm.players.length < 2 || rm.players.some(p => p.userId !== co.meId && !p.connected);
      if (co.theirTally || gone) finishCoop(g);
    }
  }, [L, toast, finishCoop]);

  const leaveCoop = useCallback(async () => {
    await useSenseiCoopStore.getState().leaveRoom();
    toTitle();
  }, [toTitle]);

  // ── Watching two ──

  /** A level begins in a room somebody is watching: the level is run for nobody, and the two players are pictures in it. */
  const startWatchLevel = useCallback((rm: NonNullable<typeof room>) => {
    const sensei = rm.players.find(p => p.role === 'sensei'), yavela = rm.players.find(p => p.role === 'yavela');
    const names = { sensei: sensei?.nickname ?? T.SENSEI, yavela: yavela?.nickname ?? T.YAVELA };
    const { world, stage } = levelAt(rm.level);
    const lvl = buildLevel(world, stage);
    const run = newWatchRun(rm.id, rm.round, names, lvl);
    L.g = createWatchGame(lvl, run);
    L.watch = run; L.coop = null; L.index = rm.level; L.fx = []; L.runTime = 0; L.snap = true; L.idle = 0; L.outroAt = -1; L.outroBoss = null; L.bubble = { text: '', until: 0 };
    L.watchHudSig = '';
    L.theme = lvl.boss ? 'boss' : lvl.theme;
    if (audio.current.musicOn && !hiddenRef.current) audio.current.startMusic(lvl.theme);
    patch({ screen: 'play', phase: 'playing', paused: false, dialogue: null, death: '', result: null, coopDone: null });
    setHud({ ...EMPTY_HUD, tag: `${world}-${stage}`, name: lvl.name });
    setWatchHud(null);
  }, [L, patch]);

  /** Both are at the door: the two results, side by side — as the players see them, but nobody's own. */
  const finishWatch = useCallback((run: WatchRun) => {
    const g = L.g;
    if (!g || !run.tallies.sensei || !run.tallies.yavela) return;
    const index = levelIndex(g.level.world, g.level.stage);
    patch({ phase: 'done', coopDone: { index, mine: run.tallies.sensei, theirs: run.tallies.yavela, myName: run.names.sensei, theirName: run.names.yavela, last: index >= LEVEL_COUNT - 1, fresh: [] } });
  }, [L, patch]);

  /** Take in what the two players say, without drawing anything: the room put aside keeps up with the level. */
  const watchTake = useCallback((g: Game, run: WatchRun, now: number) => {
    for (const m of takeFor(watchInbox.states, run.round)) hearWatch(run, m.r, m.s, now);
    for (const m of takeFor(watchInbox.syncs, run.round)) absorbWatch(g, run, m.r, m.m);
  }, []);

  // The room says what happens: a level begins, or everybody is back in the lobby, or it is over.
  useEffect(() => {
    const s = uiRef.current;
    setExitOpen(false);
    if (!room) {
      if (L.coop || L.watch || s.screen === 'lobby') {
        toTitle();
        // The room closed under somebody who was watching: the place that says so is the front door of the rooms.
        if (useSenseiCoopStore.getState().notice === 'closed') patch({ screen: 'coop' });
      }
      return;
    }
    // A level begins while the room is put aside: the other player does not wait, so neither does the screen.
    if (room.status === 'playing' && !watching && useGameDock.getState().minimized) { useGameDock.getState().setMinimized(false); audio.current.click(); }
    if (room.status === 'playing') {
      if (watching) { if (!L.watch || L.watch.roomId !== room.id || L.watch.round !== room.round) startWatchLevel(room); }
      else if (!L.coop || L.coop.roomId !== room.id || L.coop.round !== room.round) startCoopLevel(room);
    } else if (L.coop || L.watch || s.screen === 'coop' || s.screen === 'title') {
      L.g = null; L.coop = null; L.watch = null; L.theme = 'village';
      setWatchHud(null); L.watchHudSig = '';
      if (audio.current.musicOn && !hiddenRef.current) audio.current.startMusic('village');
      patch({ screen: 'lobby', phase: 'playing', paused: false, dialogue: null, result: null, coopDone: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id, room?.status, room?.round, watching]);

  const goBack = useCallback(() => {
    const s = uiRef.current;
    if (s.dialogue) return;
    if (s.picker) { patch({ picker: false }); return; }
    if (s.screen === 'title') onClose();
    // somebody watching has nothing to pause: back is the door
    else if (s.screen === 'play' && L.watch) setExitOpen(o => !o);
    else if (s.screen === 'play') patch({ paused: !s.paused });
    // back, from a room, does not mean leaving it: it asks where you are going
    else if (s.screen === 'lobby') setExitOpen(o => !o);
    else patch({ screen: 'title' });
  }, [L, onClose, patch]);

  // ── What the game says happened ──
  const onEvents = useCallback((g: Game, evs: GameEvent[]) => {
    const a = audio.current;
    for (const e of evs) {
      a.play(e);
      eventFx(L.fx, e, L.cam, Math.random);
      switch (e.type) {
        case 'eat':
          if (g.role === 'yavela') {
            // a medal, or a cup: he takes it and says so, now and then
            if (e.gold) edit(s => { s.gold += 1; });
            if (Math.random() < (e.gold ? 0.6 : 0.12)) say(pick(T.COOP.takeLines));
            award(0);
            break;
          }
          if (e.gold) { edit(s => { s.gold += 1; }); say(T.EASTER.gold, 2600); toast(T.UI.goldFound); }
          else if (Math.random() < 0.11) say(pick(T.EAT_LINES));
          award(liveKuchebi(g));
          break;
        case 'capOff':
          edit(s => { s.capsLost += 1; });
          if (g.role === 'yavela') { say(pick(T.COOP.starOffLines), 1900); toast(T.COOP.starOff, T.COOP.starHint); }
          else { say(pick(T.CAP_OFF_LINES), 1900); toast(T.UI.capOff, T.UI.hitHint); }
          break;
        case 'capBack': say(pick(g.role === 'yavela' ? T.COOP.starBackLines : T.CAP_BACK_LINES), 1900); break;
        case 'steal': say(pick(g.role === 'yavela' ? T.COOP.thiefLines : T.THIEF_LINES), 2000); toast(g.role === 'yavela' ? T.COOP.thiefHint : T.UI.thiefHint); break;
        case 'recover': edit(s => { s.thiefCaught = true; }); toast(g.role === 'yavela' ? T.COOP.recovered : T.UI.recovered); award(liveKuchebi(g)); break;
        case 'secret': edit(s => { s.secrets += 1; }); say(T.EASTER.secretRoom, 2800); toast(T.UI.secretFound); award(liveKuchebi(g)); break;
        case 'checkpoint': if (g.player.hatless) edit(s => { s.hatlessFlag = true; }); toast(T.UI.checkpoint); award(liveKuchebi(g)); break;
        case 'unlock': {
          const ab = T.ABILITIES.find(x => x.id === e.ability);
          if (ab) toast(`${T.UI.newAbility} ${ab.name}`, ab.desc, 'ability');
          award(liveKuchebi(g));
          break;
        }
        case 'bossIntro': {
          const boss = g.boss!.id;
          a.startMusic('boss'); L.theme = 'boss';
          if (!L.coop) patch({ dialogue: { lines: T.BOSS_DIALOGUE[boss].intro, i: 0, after: 'none' } });
          break;
        }
        case 'bossShout': {
          // the howl has a sound of its own; what she shouts as she turns is written across the screen
          const b = g.boss;
          if (b && b.id === 'naz' && b.state === 'transform') { setShout({ id: L.toastId++, text: T.SHOUTS.naz[1]! }); L.cam.shake = 1; }
          break;
        }
        case 'bossDie':
          toast(T.UI.doorOpen, T.UI.doorOpenHint, 'ability');
          if (L.coop) award(0); else { L.outroAt = L.t + 1.8; L.outroBoss = e.boss; }
          break;
        case 'doorShut': {
          // a door that does nothing looks like a game that is broken: it says why
          say(T.DOOR_SHUT[e.boss ?? 'any'], 3600);
          if (e.boss) toast(T.UI.doorShut, T.UI.doorShutHint, 'info', 3800);
          break;
        }
        case 'die': {
          edit(s => { s.deaths += 1; });
          if (L.coop) {
            // nobody waits: a line, and he is back on his feet at the last flag
            toast(pick(g.role === 'yavela' ? T.COOP.deaths : [...(T.DEATHS[e.cause] ?? []), ...T.DEATHS.any]), T.COOP.respawn);
          } else {
            // in the bright worlds nothing is allowed to be serious
            const jokes = g.level.world > WORLD_COUNT ? T.FUN_DEATHS : T.DEATHS;
            const pool = [...(jokes[e.cause] ?? []), ...jokes.any];
            patch({ death: pick(pool) });
          }
          award(liveKuchebi(g));
          break;
        }
        case 'levelDone': if (L.coop) { coopDoor(g); award(liveKuchebi(g)); } else finishLevel(g); break;
        default: break;
      }
    }
  }, [L, edit, say, toast, award, patch, finishLevel, coopDoor]);

  // A finger that was down when the buttons went away (a pause, a talk) is not still pressing them.
  useEffect(() => { if (ui.paused || ui.dialogue || ui.phase !== 'playing' || ui.screen !== 'play') L.touch = noInput(); }, [L, ui.paused, ui.dialogue, ui.phase, ui.screen]);

  // ── Keys ──
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Put aside, the game is not there: the keys are the app's.
      if (hiddenRef.current) return;
      audio.current.unlock();
      const s = uiRef.current;
      if (e.code === 'Escape') { e.preventDefault(); if (!e.repeat) goBack(); return; }
      if (s.dialogue) { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) advanceTalk(); } return; }
      if (s.screen === 'title') {
        if (e.code === KONAMI[L.konami]) { L.konami++; if (L.konami === KONAMI.length) { L.konami = 0; hatRain(); } } else L.konami = e.code === KONAMI[0] ? 1 : 0;
        return;
      }
      if (s.screen !== 'play') return;
      if (e.code === 'KeyP') { if (!e.repeat) patch({ paused: !s.paused }); return; }
      if (GAME_KEYS.has(e.code)) { e.preventDefault(); L.keys.add(e.code); }
    };
    const up = (e: KeyboardEvent) => { L.keys.delete(e.code); };
    const blur = () => { L.keys.clear(); L.touch = noInput(); if (uiRef.current.screen === 'play' && !uiRef.current.paused && !L.watch) patch({ paused: true }); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', () => { if (document.hidden) blur(); });
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const advanceTalk = useCallback(() => {
    const d = uiRef.current.dialogue;
    if (!d) return;
    if (d.i + 1 < d.lines.length) { patch({ dialogue: { ...d, i: d.i + 1 } }); audio.current.click(); return; }
    patch({ dialogue: null });
    if (d.after === 'ending') patch({ screen: 'credits' });
  }, [patch]);

  const hatRain = useCallback(() => {
    edit(s => { s.konami = true; });
    const w = (L.cam.w || size.w) / (L.cam.scale || 1);
    for (let i = 0; i < 70; i++) addFx(L.fx, { k: 'cap', x: L.cam.x + Math.random() * w, y: L.cam.y - Math.random() * 300, vy: 60 + Math.random() * 120, vx: (Math.random() - 0.5) * 40, g: 120, life: 4, max: 4, size: 0.9 + Math.random() * 0.8, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 5 });
    say(T.EASTER.konami, 3000);
    award(0);
  }, [L, edit, say, award, size.w]);

  // ── Touching Sensei's cap on the title screen ──
  const tapTitle = (e: RPointerEvent<HTMLCanvasElement>) => {
    audio.current.unlock();
    const g = L.show;
    if (!g || uiRef.current.screen !== 'title') return;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const p = g.player;
    const hx = (p.x + p.w / 2 - L.cam.x) * L.cam.scale, hy = (p.y - 4 - L.cam.y) * L.cam.scale;
    if (Math.hypot(sx - hx, sy - hy) < 22 * L.cam.scale) {
      const n = saveRef.current.capTaps + 1;
      edit(s => { s.capTaps = n; });
      say(T.EASTER.capTap[(n - 1) % T.EASTER.capTap.length]!, 2200);
      if (!g.player.hatless) { hurt(g, 'enemy', Math.random() < 0.5 ? -1 : 1); g.player.invuln = 0.5; }
      audio.current.play({ type: 'capOff', x: 0, y: 0 });
      award(0);
    }
  };

  // ── The loop ──
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const readInput = (): Input => {
      const k = L.keys, t = L.touch;
      return {
        left: k.has('ArrowLeft') || k.has('KeyA') || t.left, right: k.has('ArrowRight') || k.has('KeyD') || t.right,
        jump: k.has('ArrowUp') || k.has('Space') || k.has('KeyW') || t.jump, down: k.has('ArrowDown') || k.has('KeyS') || t.down,
        dash: k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyX') || t.dash, spin: k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyZ') || t.spin,
      };
    };
    const font = getComputedStyle(document.body).fontFamily || 'sans-serif';

    let wasHidden = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      // The room is put aside: nothing is drawn and nothing is played, but the other player is still told that
      // this one is paused (and the level is still kept up with, for somebody watching).
      if (hiddenRef.current) {
        wasHidden = true;
        L.t += dt;
        const g = L.g, s = uiRef.current;
        if (g && s.screen === 'play') { if (L.watch) watchTake(g, L.watch, L.t); else if (L.coop) coopTick(g, dt, true); }
        return;
      }
      if (wasHidden) { wasHidden = false; L.snap = true; }
      const cv = canvasRef.current, root = rootRef.current;
      if (!cv || !root) return;
      const rect = root.getBoundingClientRect();
      const s = uiRef.current;
      const vw = Math.round(rect.width), vh = s.screen === 'play' && touch && rect.height > rect.width * 1.12 ? Math.round(Math.min(rect.height * 0.6, rect.width * 1.1)) : Math.round(rect.height);
      if (vw < 10 || vh < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(vh * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); cv.style.width = `${vw}px`; cv.style.height = `${vh}px`; }
      const c = cv.getContext('2d');
      if (!c) return;
      L.t += dt;

      if (s.screen === 'play' && L.g && L.watch) {
        // ── somebody else's level: the world goes on, the two players are pictures in it ──
        const g = L.g, w = L.watch;
        watchTake(g, w, L.t);
        advance(g, dt, noInput());
        stepWatch(g, w, dt, L.t);
        for (const e of takeEvents(g)) {
          if (e.type === 'bossIntro') { audio.current.startMusic('boss'); L.theme = 'boss'; }
          audio.current.play(e);
          eventFx(L.fx, e, L.cam, Math.random);
        }
        if (bothDone(w) && uiRef.current.phase !== 'done') finishWatch(w);
        updateCamera(L.cam, g, vw, vh, dt, L.snap); L.snap = false;
        updateFx(L.fx, dt);
        drawFrame(c, g, L.cam, L.fx, L.t, vw, vh, dpr, font);
        const bub = bubbleRef.current;
        if (bub) bub.style.display = 'none';
        // the numbers, ten times a second
        if (now - L.hudAt > 100) {
          L.hudAt = now;
          const rm = useSenseiCoopStore.getState().room;
          const prog = progressOf(g);
          const row = (role: 'sensei' | 'yavela') => ({
            name: w.names[role], items: prog[role].items, total: prog[role].total,
            atDoor: w.ghosts[role].done || !!w.tallies[role], paused: w.ghosts[role].paused,
            gone: !!rm && rm.players.some(p => p.role === role && !p.connected),
          });
          const b = g.boss && g.boss.started && g.boss.alive ? { name: g.boss.id === 'naz' && g.boss.phase >= 2 ? T.NAZ_WOLF : T.BOSSES[g.boss.id].hpLabel, hp: g.boss.hp, max: g.boss.maxHp } : null;
          const h: WatchHudState = { follow: w.follow, rows: { sensei: row('sensei'), yavela: row('yavela') }, boss: b };
          const sig = JSON.stringify(h);
          if (sig !== L.watchHudSig) { L.watchHudSig = sig; setWatchHud(h); }
        }
      } else if (s.screen === 'play' && L.g) {
        const g = L.g;
        const running = !s.paused && !s.dialogue;
        if (running) {
          if (s.phase === 'playing' || g.status === 'dead') {
            const input = readInput();
            advance(g, dt, s.phase === 'dead' ? noInput() : input);
            if (g.status === 'play') L.runTime += dt;
            // standing still for long: he talks to himself
            if (g.status === 'play' && !input.left && !input.right && !input.jump) { L.idle += dt; if (L.idle > 9) { L.idle = 0; if (g.role === 'sensei') say(pick(T.IDLE_LINES), 2600); } } else L.idle = 0;
          }
          const evs = takeEvents(g);
          if (evs.length) onEvents(g, evs);
          if (L.outroAt > 0 && L.t >= L.outroAt && L.outroBoss) {
            const boss = L.outroBoss; L.outroAt = -1; L.outroBoss = null;
            edit(sv => { if (!sv.bosses.includes(boss)) sv.bosses.push(boss); });
            award(g.kuchebi);
            patch({ dialogue: { lines: T.BOSS_DIALOGUE[boss].outro, i: 0, after: 'none' } });
          }
          if (L.coop) { if (g.status === 'dead' && g.deathT > 1.1) { respawnCoop(g); L.snap = true; } }     // nobody waits: back on his feet at the last flag
          else if (g.status === 'dead' && g.deathT > 0.9 && s.phase === 'playing') patch({ phase: 'dead' });
        }
        if (L.coop) coopTick(g, dt, s.paused);
        updateCamera(L.cam, g, vw, vh, dt, L.snap); L.snap = false;
        updateFx(L.fx, running ? dt : 0);
        drawFrame(c, g, L.cam, L.fx, L.t, vw, vh, dpr, font);
        // the talk above his head, and the number-plates
        const bub = bubbleRef.current;
        if (bub) {
          if (L.bubble.text && L.t < L.bubble.until) {
            const bx = (g.player.x + g.player.w / 2 - L.cam.x) * L.cam.scale, by = (g.player.y - 18 - L.cam.y) * L.cam.scale;
            bub.style.display = 'block'; bub.textContent = L.bubble.text;
            bub.style.transform = `translate(${Math.max(124, Math.min(vw - 124, bx))}px, ${Math.max(60, by)}px) translate(-50%, -100%)`;
          } else bub.style.display = 'none';
        }
        // the numbers, ten times a second
        if (now - L.hudAt > 100) {
          L.hudAt = now;
          const near = g.signs.find(sg => Math.abs(g.player.x + 10 - (sg.x + 16)) < 70 && Math.abs(g.player.y - sg.y) < 90);
          const b = g.boss && g.boss.started && g.boss.alive ? { name: g.boss.id === 'naz' && g.boss.phase >= 2 ? T.NAZ_WOLF : T.BOSSES[g.boss.id].hpLabel, hp: g.boss.hp, max: g.boss.maxHp } : null;
          const co = L.coop;
          const rm = useSenseiCoopStore.getState().room;
          const partner = co && g.partner
            ? { name: co.partnerName, role: co.partnerRole, done: g.partner.done, paused: g.partner.paused, gone: !rm || rm.players.length < 2 || rm.players.some(p => p.userId !== co.meId && !p.connected) }
            : null;
          const h: Hud = {
            kuchebi: g.kuchebi, energy: Math.round(g.player.energy), hatless: g.player.hatless, abilities: g.abilities, boss: b, sign: near?.text ?? '', tag: `${g.level.world}-${g.level.stage}`, name: g.level.name,
            role: g.role, partner, waiting: !!co && !!co.myTally && !co.finished,
          };
          const sig = `${h.kuchebi}|${h.energy}|${h.hatless}|${h.abilities.double}${h.abilities.glide}${h.abilities.dash}${h.abilities.spin}|${b ? b.hp : ''}|${h.sign}|${h.tag}|${h.role}|${partner ? `${partner.done}${partner.paused}${partner.gone}` : ''}|${h.waiting}`;
          if (sig !== L.hudSig) { L.hudSig = sig; setHud(h); }
        }
      } else {
        // the title: a little show, with Sensei and something to eat
        if (!L.show) { L.show = createGame(showLevel(), { baseTotal: 0 }); L.show.items = []; L.show.signs = []; L.show.checkpoints = []; L.show.enemies = []; L.show.player.x = 5 * TS; }
        if (L.show.status !== 'play') L.show = createGame(showLevel(), { baseTotal: 0 });
        const g = L.show;
        g.items = g.items.filter(i => !i.taken);
        advance(g, dt, noInput());
        if (g.t - L.showAt > 2.6) {
          L.showAt = g.t;
          const x = g.player.x + g.player.w / 2 + (Math.random() < 0.5 ? -14 : 14);
          g.items.push({ id: 5000 + Math.floor(g.t * 10), gold: Math.random() < 0.15, x, y: g.player.y + 14, taken: false, bob: 0, from: 'level' });
        }
        const evs = takeEvents(g);
        for (const e of evs) { audio.current.play(e); eventFx(L.fx, e, L.cam, Math.random); }
        if (g.bodies.length > 12) g.bodies.shift();
        const sc = Math.max(2.4, Math.min(5.2, Math.min(vw / 110, vh / 170)));
        L.cam.scale = sc; L.cam.w = vw; L.cam.h = vh;
        L.cam.x = g.player.x + g.player.w / 2 - vw / sc / 2; L.cam.y = g.player.y + g.player.h - vh * (vh > vw * 1.12 ? 0.6 : 0.8) / sc; L.cam.shake = Math.max(0, L.cam.shake - dt * 2);
        updateFx(L.fx, dt);
        drawFrame(c, g, L.cam, L.fx, L.t, vw, vh, dpr, font);
        const bub = bubbleRef.current;
        if (bub) {
          if (L.bubble.text && L.t < L.bubble.until) {
            const bx = (g.player.x + g.player.w / 2 - L.cam.x) * sc, by = (g.player.y - 30 - L.cam.y) * sc;
            bub.style.display = 'block'; bub.textContent = L.bubble.text; bub.style.transform = `translate(${Math.max(90, Math.min(vw - 90, bx))}px, ${Math.max(40, by)}px) translate(-50%, -100%)`;
          } else bub.style.display = 'none';
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touch]);

  // ── The pieces on the screen ──
  const g = L.g;
  const abilities = hud.abilities;
  const restartFromFlag = () => { if (!L.g) return; respawn(L.g); L.snap = true; patch({ phase: 'playing' }); };
  const startNext = () => {
    const r = uiRef.current.result;
    if (!r) return;
    if (r.ending) { patch({ screen: 'play', dialogue: { lines: T.ENDING, i: 0, after: 'ending' }, result: null }); return; }
    const next = nextIndex(r.index);
    // after the very last there is nothing to go on to: the menu of levels, to play any of them again
    if (next === null) { toTitle(); patch({ screen: 'worlds' }); return; }
    startLevel(next);
  };
  const hasFlag = !!g && g.snapshot.x > 0;
  const continueIndex = furthestIndex(save);
  const fresh = save.total === 0 && save.unlocked === 0 && Object.keys(save.records).length === 0;

  const root: CSSProperties = { background: `radial-gradient(900px 520px at 80% -10%, ${C.bg2} 0, transparent 60%), ${C.bg}`, color: C.ink, touchAction: 'manipulation' };

  return createPortal(
    <>
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={T.TITLE} className="sensei-root fixed inset-0 z-[730] select-none overflow-hidden" style={{ ...root, display: hidden ? 'none' : undefined }}
      onPointerDown={() => audio.current.unlock()} onPointerUp={() => audio.current.unlock()} onTouchEnd={() => audio.current.unlock()}>
      <canvas ref={canvasRef} onPointerDown={tapTitle} style={{ position: 'absolute', left: 0, top: 0, display: 'block', touchAction: 'none' }} />

      {/* what Sensei says */}
      <div ref={bubbleRef} aria-live="polite" style={{
        position: 'absolute', left: 0, top: 0, display: 'none', pointerEvents: 'none', maxWidth: 240, padding: '7px 12px', borderRadius: 14, background: '#fffaf0', color: '#3a1d0a',
        border: '2px solid #2a1a14', fontWeight: 800, fontSize: 14, lineHeight: 1.25, textAlign: 'center', boxShadow: '0 3px 0 rgba(0,0,0,0.35)', zIndex: 6,
      }} />

      {playing && g && !L.watch && (
        <HudView hud={hud} width={size.w} soundOn={soundOn}
          mic={voiceOn && room ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic, blocked: lk.audioBlocked && lk.connected, unlock: lk.unlockAudio } : null}
          onPause={() => patch({ paused: true })} onSound={() => edit(s => { s.sound = !soundOn; })} />
      )}
      {playing && g && L.watch && watchHud && room && (
        <WatchHud hud={watchHud} room={room} width={size.w} soundOn={soundOn}
          onFollow={role => { if (L.g && L.watch) { setFollow(L.g, L.watch, role); L.watchHudSig = ''; } }}
          onDoor={() => setExitOpen(true)} onSound={() => edit(s => { s.sound = !soundOn; })} />
      )}

      {/* toasts */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: playing ? 118 : 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, pointerEvents: 'none', zIndex: 8, padding: '0 12px' }}>
        {toasts.map(t => (
          <div key={t.id} style={{ maxWidth: 330, width: '100%', padding: '6px 12px', borderRadius: 14, background: t.tone === 'ach' ? 'linear-gradient(180deg,#ffe08a,#f2b43a)' : t.tone === 'ability' ? 'linear-gradient(180deg,#9be08a,#4fb04a)' : 'rgba(36,16,11,0.92)', color: t.tone === 'info' ? C.ink : '#3a1d0a', border: '2px solid #2a1a14', boxShadow: '0 4px 0 rgba(0,0,0,0.35)', textAlign: 'center', animation: 'senseiPop .25s ease-out' }}>
            <div style={{ fontWeight: 900, fontSize: 13 }}>{t.tone === 'ach' ? '★ ' : ''}{t.title}</div>
            {t.text && <div style={{ fontSize: 12, fontWeight: 600, marginTop: 1, opacity: 0.9, lineHeight: 1.25 }}>{t.text}</div>}
          </div>
        ))}
      </div>

      {playing && !L.watch && touch && !ui.paused && !ui.dialogue && ui.phase === 'playing' && (
        <TouchControls abilities={abilities} portrait={portrait} stageH={stageH} height={size.h} width={size.w} onInput={(p) => { L.touch = { ...L.touch, ...p }; }} />
      )}
      {playing && !L.watch && !touch && ui.phase === 'playing' && !ui.paused && <KeyHint />}

      {/* the screens */}
      {ui.screen === 'title' && !ui.dialogue && (
        <TitleScreen w={size.w} h={size.h} fresh={fresh} total={save.total} onPlay={() => startLevel(fresh ? 0 : continueIndex)}
          onWorlds={() => patch({ screen: 'worlds' })} onAch={() => patch({ screen: 'achievements' })} onSettings={() => patch({ screen: 'settings' })} onHelp={() => patch({ screen: 'help' })}
          onCoop={() => patch({ screen: 'coop' })} onClose={onClose} sound={soundOn} />
      )}
      {ui.screen === 'coop' && <CoopHome nickname={profile?.username ?? 'Player'} level={continueIndex} onBack={() => patch({ screen: 'title' })} />}
      {ui.screen === 'lobby' && room && <CoopLobby room={room} meId={meId} unlocked={save.unlocked} lk={lk} voiceOn={voiceOn} watching={watching} onDoor={() => setExitOpen(true)} />}
      {ui.screen === 'worlds' && <WorldsScreen save={save} w={size.w} onBack={() => patch({ screen: 'title' })} onPlay={startLevel} />}
      {ui.screen === 'help' && <HelpScreen onBack={() => patch({ screen: 'title' })} total={save.total + save.medals} />}
      {ui.screen === 'achievements' && <AchScreen save={save} onBack={() => patch({ screen: 'title' })} />}
      {ui.screen === 'settings' && (
        <SettingsScreen sound={soundOn} music={musicOn} onSound={() => edit(s => { s.sound = !soundOn; })} onMusic={() => edit(s => { s.music = !musicOn; })}
          onReset={() => { saveRef.current = clearSave(); L.g = null; bump(); }} onBack={() => patch({ screen: 'title' })} />
      )}
      {ui.screen === 'credits' && <CreditsScreen onBack={toTitle} />}

      {playing && ui.dialogue && <TalkView d={ui.dialogue} onShout={() => { audio.current.play({ type: 'bossShout', boss: 'naz', x: 0, y: 0 }); L.cam.shake = Math.max(L.cam.shake, 0.8); }} onNext={advanceTalk} onSkip={() => { patch({ dialogue: null }); if (ui.dialogue?.after === 'ending') patch({ screen: 'credits' }); }} />}
      {playing && ui.paused && !ui.dialogue && ui.phase === 'playing' && (L.coop
        ? <CoopPause sound={soundOn} music={musicOn} onSound={() => edit(s => { s.sound = !soundOn; })} onMusic={() => edit(s => { s.music = !musicOn; })}
            onResume={() => patch({ paused: false })} onDoor={() => useGameDock.getState().setMinimized(true)} onLeave={() => { void leaveCoop(); }} />
        : <PauseView sound={soundOn} music={musicOn} onSound={() => edit(s => { s.sound = !soundOn; })} onMusic={() => edit(s => { s.music = !musicOn; })}
            onResume={() => patch({ paused: false })} onRestart={() => startLevel(L.index)} onLevels={() => patch({ picker: true })} onMenu={() => { patch({ paused: false }); toTitle(); }} />)}
      {playing && ui.phase === 'dead' && !ui.dialogue && <DeadView message={ui.death} hasFlag={hasFlag} onFlag={restartFromFlag} onRestart={() => startLevel(L.index)} onLevels={() => patch({ picker: true })} onMenu={() => { toTitle(); }} />}
      {playing && ui.phase === 'done' && ui.coopDone && L.coop && (
        <CoopDone r={ui.coopDone} role={L.coop.role} partnerRole={L.coop.partnerRole} isHost={room?.hostId === meId}
          onNext={() => { void useSenseiCoopStore.getState().start(Math.min(LEVEL_COUNT - 1, ui.coopDone!.index + 1)); }}
          onLobby={() => { void useSenseiCoopStore.getState().toLobby(); }} onDoor={() => useGameDock.getState().setMinimized(true)} />
      )}
      {playing && ui.phase === 'done' && ui.coopDone && L.watch && (
        <CoopDone r={ui.coopDone} role="sensei" partnerRole="yavela" isHost={false} watching onNext={() => {}} onLobby={() => {}} onDoor={() => setExitOpen(true)} />
      )}
      {playing && ui.phase === 'done' && ui.result && !ui.dialogue && <DoneView r={ui.result} last={ui.result.index >= TOTAL_LEVELS - 1} onNext={startNext} onRetry={() => startLevel(L.index)} onLevels={() => patch({ picker: true })} onMenu={() => { toTitle(); patch({ screen: 'worlds' }); }} />}

      {/* the menu of levels, over a pause, a defeat or a victory: back goes back to it, a level starts at once */}
      {playing && ui.picker && !L.coop && !L.watch && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'rgba(18,6,4,0.98)' }}>
          <WorldsScreen save={save} w={size.w} current={L.index} onBack={() => patch({ picker: false })} onPlay={startLevel} />
        </div>
      )}
      {shout && <RageText key={shout.id} text={shout.text} height={stageH} onDone={() => setShout(null)} />}

      {exitOpen && room && <RoomExit watching={watching} onClose={() => setExitOpen(false)} onLeave={() => { setExitOpen(false); void leaveCoop(); }} />}

      <style>{'@keyframes senseiPop{from{transform:translateY(-8px) scale(.94);opacity:0}to{transform:none;opacity:1}}@keyframes senseiBlink{50%{opacity:.35}}@keyframes senseiRage{from{transform:translate(-4px,-3px) rotate(-6deg) scale(1)}to{transform:translate(4px,3px) rotate(6deg) scale(1.14)}}@keyframes senseiRageBox{from{transform:translate(-1.5px,1px)}to{transform:translate(1.5px,-1px)}}@keyframes senseiRageFade{0%{opacity:0;transform:scale(.6)}12%{opacity:1;transform:scale(1.08)}20%{transform:scale(1)}80%{opacity:1}100%{opacity:0}}.sensei-root,.sensei-root *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}'}</style>
    </div>
    {hidden && room && (
      <RoomPill icon="🥟" status={watching ? T.COOP.pillWatching : room.status === 'lobby' ? T.COOP.pillLobby : ui.phase === 'done' ? T.COOP.pillDone : T.COOP.pillPaused} tone={SENSEI_TONE} label={T.COOP.pillBack}
        mic={voiceOn && !watching ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    )}
    </>,
    document.body,
  );
}

// ── On top of the game ─────────────────────────────────────────────────────────

const ABILITY_MARK: Record<string, string> = { double: '⇧', glide: '☂', dash: '»', spin: '✺' };

function HudView({ hud, width, soundOn, mic, onPause, onSound }: {
  hud: Hud; width: number; soundOn: boolean; mic: { on: boolean; enabled: boolean; toggle: () => void; blocked: boolean; unlock: () => void } | null; onPause: () => void; onSound: () => void;
}) {
  const narrow = width < 520;
  const yav = hud.role === 'yavela';
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, padding: '10px 12px', pointerEvents: 'none', zIndex: 5 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px 5px 6px', borderRadius: 999, background: 'rgba(36,16,11,0.82)', border: `1px solid ${C.line}` }}>
            <Pic kind={yav ? 'medal' : 'kuchi'} size={32} />
            <div style={{ lineHeight: 1.1 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: C.mute }}>{yav ? T.COOP.counter : T.COUNTER}</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: C.gold }} aria-live="off">{hud.kuchebi}</div>
            </div>
          </div>
          <div style={{ width: narrow ? 138 : 170, padding: '4px 10px 6px', borderRadius: 12, background: 'rgba(36,16,11,0.72)', border: `1px solid ${C.line}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: C.mute, marginBottom: 3 }}><span>{T.UI.energy}</span><span>{hud.energy}</span></div>
            <Bar value={hud.energy} max={MAX_ENERGY} color={hud.energy > 25 ? 'linear-gradient(90deg,#7ad07a,#c8f06a)' : 'linear-gradient(90deg,#f06a5a,#ffb04a)'} h={8} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 6px', borderRadius: 999, background: hud.hatless ? 'rgba(224,72,58,0.9)' : 'rgba(36,16,11,0.72)', border: `1px solid ${hud.hatless ? '#ffb0a8' : C.line}`, animation: hud.hatless ? 'senseiBlink .6s infinite' : undefined, width: 'fit-content' }}>
            <Pic kind={yav ? 'star' : 'cap'} size={22} />
            <span style={{ fontSize: 12, fontWeight: 800, color: hud.hatless ? '#fff' : C.green }}>{hud.hatless ? (yav ? T.COOP.starOff : T.UI.capOff) : (yav ? T.COOP.starOn : T.UI.capOn)}</span>
          </div>
          {hud.partner && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 10px 2px 4px', borderRadius: 999, background: 'rgba(36,16,11,0.72)', border: `1px solid ${hud.partner.role === 'yavela' ? 'rgba(142,197,255,0.6)' : 'rgba(255,201,74,0.55)'}`, width: 'fit-content', maxWidth: narrow ? 150 : 200 }}>
              <Pic kind={hud.partner.role === 'yavela' ? 'yface' : 'face'} size={26} />
              <span style={{ fontSize: 12, fontWeight: 800, color: hud.partner.gone ? '#ff9a8a' : C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {hud.partner.name}{hud.partner.gone ? ` · ${T.COOP.gone}` : hud.partner.done ? ` · ${T.COOP.atDoor}` : hud.partner.paused ? ` · ${T.COOP.paused}` : ''}
              </span>
            </div>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          {!narrow && <Chip>{hud.tag} · {hud.name}</Chip>}
          {hud.boss && (
            <div style={narrow
              ? { position: 'absolute', left: 12, right: 12, top: 148, padding: '5px 10px 7px', borderRadius: 14, background: 'rgba(36,16,11,0.86)', border: `1px solid ${C.line}` }
              : { width: Math.min(320, width * 0.4), padding: '5px 10px 7px', borderRadius: 14, background: 'rgba(36,16,11,0.86)', border: `1px solid ${C.line}` }}>
              <div style={{ fontSize: 12, fontWeight: 900, color: C.gold, textAlign: 'center', marginBottom: 3 }}>{hud.boss.name}</div>
              <Bar value={hud.boss.hp} max={hud.boss.max} color="linear-gradient(90deg,#f06a5a,#ffb04a)" h={10} />
              <div style={{ fontSize: 11.5, fontWeight: 700, color: C.mute, textAlign: 'center', marginTop: 4, lineHeight: 1.25 }}>{T.UI.bossHint}</div>
            </div>
          )}
          {hud.waiting && (
            <div style={{ maxWidth: 320, padding: '8px 12px', borderRadius: 14, background: 'rgba(36,16,11,0.9)', color: C.gold, border: `1px solid ${C.line}`, fontWeight: 800, fontSize: 13, textAlign: 'center' }}>{T.COOP.waitingPartner}</div>
          )}
          {hud.sign && (
            <div style={{ maxWidth: 360, padding: '8px 12px', borderRadius: 14, background: '#fffaf0', color: '#3a1d0a', border: '2px solid #2a1a14', fontWeight: 700, fontSize: 13, lineHeight: 1.3, textAlign: 'center', boxShadow: '0 3px 0 rgba(0,0,0,0.35)' }}>{hud.sign}</div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, pointerEvents: 'auto' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {mic?.blocked && <RoundBtn label={T.COOP.sound} onClick={mic.unlock}>🔊</RoundBtn>}
            {mic && <RoundBtn label={T.COOP.mic} onClick={mic.enabled ? mic.toggle : () => {}}>{mic.on ? '🎙' : '🔇'}</RoundBtn>}
            <RoundBtn label={T.UI.sound} onClick={onSound}>{soundOn ? '♪' : '×'}</RoundBtn>
            <RoundBtn label={T.UI.pause} onClick={onPause}>❚❚</RoundBtn>
          </div>
          <div style={{ display: 'flex', gap: 4 }} aria-hidden>
            {T.ABILITIES.map(a => {
              const on = hud.abilities[a.id];
              return <span key={a.id} title={a.name} style={{ width: 26, height: 26, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 900, background: on ? 'linear-gradient(180deg,#9be08a,#4fb04a)' : 'rgba(36,16,11,0.6)', color: on ? '#143a0e' : 'rgba(255,255,255,0.3)', border: '1px solid rgba(0,0,0,0.4)' }}>{ABILITY_MARK[a.id]}</span>;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function RoundBtn({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      style={{ width: 44, height: 44, borderRadius: 999, border: `1px solid ${C.line}`, background: 'rgba(36,16,11,0.82)', color: C.ink, fontWeight: 900, fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' }}>
      {children}
    </button>
  );
}

function KeyHint() {
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 8, textAlign: 'center', pointerEvents: 'none', zIndex: 5 }}>
      <span style={{ display: 'inline-block', padding: '5px 14px', borderRadius: 999, background: 'rgba(36,16,11,0.72)', color: C.mute, fontSize: 12, fontWeight: 700, border: `1px solid ${C.line}` }}>
        {T.KEYS_LINE}
      </span>
    </div>
  );
}

// ── Buttons under the thumbs ───────────────────────────────────────────────────

function Hold({ label, onChange, style, children }: { label: string; onChange: (down: boolean) => void; style: CSSProperties; children: ReactNode }) {
  return (
    <div role="button" aria-label={label}
      onPointerDown={e => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* not capturable */ } onChange(true); }}
      onPointerUp={() => onChange(false)} onPointerCancel={() => onChange(false)} onLostPointerCapture={() => onChange(false)} onContextMenu={e => e.preventDefault()}
      style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }}>
      {children}
    </div>
  );
}

function TouchControls({ abilities, portrait, stageH, height, width, onInput }: { abilities: Abilities; portrait: boolean; stageH: number; height: number; width: number; onInput: (p: Partial<Input>) => void }) {
  const jump = Math.round(portrait ? Math.min(108, width * 0.29) : 88), small = Math.round(portrait ? Math.min(66, width * 0.18) : 56);
  const big = Math.round(Math.min(portrait ? 90 : 78, Math.max(58, (width - 28 - jump - small - 30) / 2)));
  const pad: CSSProperties = { position: 'absolute', borderRadius: 999, background: 'rgba(255,244,222,0.22)', border: '2px solid rgba(255,244,222,0.55)', color: '#fff4de', fontWeight: 900, fontSize: 15, boxShadow: '0 4px 14px rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' };
  const bottom = portrait ? Math.max(18, (height - stageH) * 0.5 - big / 2) : 14;
  // A finger on a button belongs to the game, whatever it does and however long it stays: no scroll, no zoom, no
  // press-and-hold. React's own touch handlers cannot say so (they are passive), so these are the page's.
  const pad$ = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pad$.current;
    if (!el) return;
    const own = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchstart', own, { passive: false });
    el.addEventListener('touchmove', own, { passive: false });
    return () => { el.removeEventListener('touchstart', own); el.removeEventListener('touchmove', own); };
  }, []);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: portrait ? stageH : undefined, bottom: 0, zIndex: 7, pointerEvents: 'none' }}>
      <div ref={pad$} style={{ pointerEvents: 'auto' }}>
        <Hold label="◀" onChange={d => onInput({ left: d })} style={{ ...pad, left: 14, bottom, width: big, height: big, fontSize: 30 }}>◀</Hold>
        <Hold label="▶" onChange={d => onInput({ right: d })} style={{ ...pad, left: 14 + big + 14, bottom, width: big, height: big, fontSize: 30 }}>▶</Hold>
        <Hold label={T.UI.touchJump} onChange={d => onInput({ jump: d })} style={{ ...pad, right: 14, bottom, width: jump, height: jump, background: 'rgba(255,201,74,0.34)', borderColor: 'rgba(255,224,138,0.8)' }}>{T.UI.touchJump}</Hold>
        {abilities.dash && <Hold label={T.UI.touchDash} onChange={d => onInput({ dash: d })} style={{ ...pad, right: 14 + jump + 10, bottom: bottom + 6, width: small, height: small, fontSize: 13 }}>{T.UI.touchDash}</Hold>}
        {abilities.spin && <Hold label={T.UI.touchSpin} onChange={d => onInput({ spin: d })} style={{ ...pad, right: 14 + (jump - small) / 2, bottom: bottom + jump + 10, width: small, height: small, fontSize: 13 }}>{T.UI.touchSpin}</Hold>}
      </div>
    </div>
  );
}

// ── Talking ────────────────────────────────────────────────────────────────────

function TalkView({ d, onNext, onSkip, onShout }: { d: Dialogue; onNext: () => void; onSkip: () => void; onShout: () => void }) {
  const line = d.lines[d.i]!;
  const loud = !!line.shout;
  useEffect(() => { if (loud) onShout(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.i, loud]);
  const last = d.i + 1 >= d.lines.length;
  return (
    <div role="dialog" aria-label={line.who} onPointerDown={onNext} style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 14, background: 'rgba(10,4,2,0.38)', cursor: 'pointer' }}>
      <div style={{ width: '100%', maxWidth: 560, marginBottom: 'max(10px, env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'inline-block', padding: '4px 14px', borderRadius: '14px 14px 0 0', background: speakerColor(line.who), color: '#2a1a14', fontWeight: 900, fontSize: 14, border: '2px solid #2a1a14', borderBottom: 'none' }}>{line.who}</div>
        <div style={{ padding: '14px 16px 12px', borderRadius: '0 18px 18px 18px', background: '#fffaf0', color: '#3a1d0a', border: '2px solid #2a1a14', boxShadow: '0 5px 0 rgba(0,0,0,0.4)', fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* when Yavela speaks, it is his face that speaks */}
            {line.who === T.YAVELA && (
              <div style={{ flexShrink: 0, width: 58, height: 58, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(180deg,#dcebff,#a9c9f5)', border: '2px solid #2a1a14', boxShadow: '0 3px 0 rgba(0,0,0,0.25)' }}>
                <YavelaIcon size={52} />
              </div>
            )}
            <div style={loud ? { flex: 1, minWidth: 0, fontSize: 21, fontWeight: 900, color: '#c4152b', textTransform: 'none', animation: 'senseiRageBox .12s linear infinite', textShadow: '0 2px 0 rgba(0,0,0,.18)' } : { flex: 1, minWidth: 0 }}>{line.text}</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
            <button type="button" onPointerDown={e => e.stopPropagation()} onClick={onSkip} style={{ background: 'none', border: 'none', color: '#8a6a4a', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', padding: '6px 4px' }}>{T.UI.skip}</button>
            <span style={{ fontSize: 13, fontWeight: 900, color: '#b4561a' }}>{last ? T.UI.close : T.UI.continueTalk}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Menus ──────────────────────────────────────────────────────────────────────

/**
 * A shout across the whole screen: every letter on its own, big, red and shaking, and gone after two seconds.
 * It does not take touches (the game goes on under it).
 */
function RageText({ text, height, onDone }: { text: string; height: number; onDone: () => void }) {
  useEffect(() => { const id = window.setTimeout(onDone, 2300); return () => window.clearTimeout(id); }, [onDone]);
  const letters = Array.from(text);
  return (
    <div role="alert" aria-label={text} style={{ position: 'absolute', left: 0, right: 0, top: 0, height, zIndex: 25, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', padding: '0 4vw', animation: 'senseiRageFade 2.3s ease-out forwards' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0 2px', maxWidth: 'min(94vw, 760px)' }}>
        {letters.map((ch, i) => (
          <span key={i} aria-hidden style={{
            display: 'inline-block', fontSize: 'clamp(30px, min(9.5vw, 15vh), 72px)', fontWeight: 900, lineHeight: 1.05, color: i % 3 === 0 ? '#ff2d4a' : i % 3 === 1 ? '#ff6a1a' : '#e0102a',
            WebkitTextStroke: '3px #1a0708', paintOrder: 'stroke fill', textShadow: '0 5px 0 #1a0708, 0 0 24px rgba(255,40,60,.7)',
            animation: `senseiRage ${0.09 + (i % 4) * 0.02}s linear infinite alternate`, animationDelay: `${(i % 5) * 0.013}s`, whiteSpace: 'pre',
          }}>{ch}</span>
        ))}
      </div>
    </div>
  );
}

function Scrim({ children, onBack, title, wide }: { children: ReactNode; onBack: () => void; title: string; wide?: boolean }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 15, background: 'rgba(24,8,5,0.86)', overflowY: 'auto', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
      <div style={{ maxWidth: wide ? 760 : 560, margin: '0 auto', padding: '14px 14px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Btn tone="quiet" onClick={onBack} label={T.UI.back}>‹ {T.UI.back}</Btn>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: C.gold }}>{title}</h2>
        </div>
        {children}
      </div>
    </div>
  );
}

function TitleScreen({ w, h, fresh, total, onPlay, onCoop, onWorlds, onAch, onSettings, onHelp, onClose, sound }: {
  w: number; h: number; fresh: boolean; total: number; onPlay: () => void; onCoop: () => void; onWorlds: () => void; onAch: () => void; onSettings: () => void; onHelp: () => void; onClose: () => void; sound: boolean;
}) {
  const wide = w > h * 1.15;
  const fs = Math.max(30, Math.min(wide ? 52 : 46, w / (wide ? 11 : 8.4)));
  const stroke: CSSProperties = { WebkitTextStroke: '3px #2a1a14', paintOrder: 'stroke fill' as CSSProperties['paintOrder'] };
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: wide ? 'space-between' : 'flex-start', padding: wide ? '0 4vw' : '3vh 14px 14px', pointerEvents: 'none' }}>
      <div style={{ textAlign: 'center', pointerEvents: 'none', flex: wide ? '0 0 36%' : undefined, marginTop: wide ? 0 : 10 }}>
        <div style={{ fontSize: fs, fontWeight: 900, lineHeight: 1.08, color: '#fff4de', textShadow: '0 4px 0 #2a1a14, 0 8px 18px rgba(0,0,0,0.45)', ...stroke }}>{T.TITLE}</div>
        <div style={{ marginTop: 8, fontSize: Math.max(13, fs * 0.36), fontWeight: 800, color: '#ffe08a', textShadow: '0 2px 0 #2a1a14, 0 0 8px rgba(0,0,0,0.5)' }}>{T.SUBTITLE}</div>
        {total > 0 && <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 12px 3px 6px', borderRadius: 999, background: 'rgba(36,16,11,0.78)', border: `1px solid ${C.line}` }}><Pic kind="kuchi" size={22} /><span style={{ fontSize: 13, fontWeight: 800, color: C.gold }}>{T.COUNTER}: {total}</span></div>}
      </div>
      <div style={{ flex: wide ? '0 0 auto' : 1 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: wide ? 300 : 'min(100%, 340px)', pointerEvents: 'auto', marginBottom: wide ? 0 : 'max(8px, env(safe-area-inset-bottom))' }}>
        <Btn big onClick={onPlay}>{fresh ? T.UI.play : T.UI.continue}</Btn>
        <Btn big tone="quiet" onClick={onCoop} style={{ borderColor: 'rgba(142,197,255,0.7)', color: '#cfe6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <Pic kind="pair" size={34} />{T.COOP.button}
        </Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Btn tone="quiet" onClick={onWorlds}>{T.UI.levelSelect}</Btn>
          <Btn tone="quiet" onClick={onAch}>{T.UI.achievements}</Btn>
          <Btn tone="quiet" onClick={onHelp}>{T.UI.help}</Btn>
          <Btn tone="quiet" onClick={onSettings}>{T.UI.settings} {sound ? '' : '·'}</Btn>
        </div>
      </div>
      <button type="button" aria-label={T.UI.close} onClick={onClose} style={{ position: 'absolute', top: 10, right: 12, width: 44, height: 44, borderRadius: 999, border: `1px solid ${C.line}`, background: 'rgba(36,16,11,0.82)', color: C.ink, fontSize: 18, fontWeight: 900, cursor: 'pointer', pointerEvents: 'auto' }}>✕</button>
    </div>
  );
}

/** The menu of levels: every world, three stages each; finished ones ticked, unreached ones locked, and any open one starts when it is touched. */
function WorldsScreen({ save, w, current, onBack, onPlay }: { save: Save; w: number; current?: number; onBack: () => void; onPlay: (index: number) => void }) {
  const menu = levelMenu(save);
  const prog = progress(save);
  const roomy = w > 560;
  return (
    <Scrim title={T.UI.levelSelect} onBack={onBack} wide>
      <div style={{ fontSize: 12.5, color: C.mute, margin: '-6px 2px 10px', lineHeight: 1.4 }}>
        {T.UI.levelSelectHint} <b style={{ color: C.green }}>✓ {prog.done} / {prog.total}</b>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {menu.map(wd => {
          const text = T.ALL_WORLDS[wd.world - 1]!;
          const sealed = wd.playable === 0;
          return (
            <Panel key={wd.world} style={{ padding: 12, opacity: sealed ? 0.62 : 1, borderColor: wd.bonus ? 'rgba(255,140,200,0.55)' : undefined }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 900, whiteSpace: 'nowrap', color: wd.bonus ? '#ff9ac8' : C.gold }}>{wd.bonus ? T.UI.bonusWorld : T.UI.world} {wd.world}</span>
                <span style={{ fontSize: 16, fontWeight: 900, minWidth: 0, flex: 1, lineHeight: 1.2 }}>{text.name}</span>
                <span style={{ fontSize: 12, fontWeight: 900, whiteSpace: 'nowrap', color: wd.done === 3 ? C.green : C.mute }}>{sealed ? '🔒' : `${wd.done === 3 ? '✓ ' : ''}${wd.done}/3`}</span>
              </div>
              <div style={{ fontSize: 12, color: C.mute, margin: '2px 0 9px', lineHeight: 1.35 }}>{sealed && wd.bonus ? T.UI.bonusLocked : text.subtitle}</div>
              <div style={{ display: 'grid', gridTemplateColumns: roomy ? 'repeat(3, 1fr)' : 'repeat(3, minmax(0, 1fr))', gap: 7 }}>
                {wd.stages.map(st => <StageTile key={st.id} st={st} name={text.stages[st.stage - 1]!.name} here={st.index === current} onPlay={onPlay} />)}
              </div>
            </Panel>
          );
        })}
      </div>
    </Scrim>
  );
}

function StageTile({ st, name, here, onPlay }: { st: StageInfo; name: string; here: boolean; onPlay: (index: number) => void }) {
  const locked = st.status === 'locked', done = st.status === 'done';
  const total = buildLevel(st.world, st.stage).kuchiTotal;
  const rec = st.record;
  return (
    <button type="button" disabled={locked} data-stage={st.id} data-status={st.status} aria-label={`${st.id} ${name}`} onClick={() => onPlay(st.index)}
      style={{
        textAlign: 'left', padding: '8px 9px', borderRadius: 13, minHeight: 92, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0,
        border: `${here ? 2 : 1}px solid ${locked ? C.line : done ? 'rgba(130,220,120,0.65)' : 'rgba(255,201,74,0.6)'}`,
        background: locked ? 'rgba(255,255,255,0.04)' : done ? 'rgba(120,200,110,0.13)' : 'rgba(255,236,200,0.11)',
        color: C.ink, cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.55 : 1,
      }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
        <span style={{ fontSize: 13, fontWeight: 900, color: st.bonus ? '#ff9ac8' : C.gold }}>{st.id}</span>
        <span style={{ fontSize: 14, fontWeight: 900, color: done ? C.green : C.mute }}>{locked ? '🔒' : done ? '✓' : '▶'}</span>
      </div>
      <div style={{ fontSize: 12.5, fontWeight: 800, lineHeight: 1.22, overflowWrap: 'anywhere' }}>{name}</div>
      {st.boss && <div style={{ fontSize: 11.5, fontWeight: 900, color: '#ff8f7a' }}>{T.UI.boss}</div>}
      <div style={{ marginTop: 'auto', fontSize: 11.5, color: C.mute, lineHeight: 1.3 }}>
        {locked ? T.UI.needPrevious : rec ? <>{rec.kuchebi}/{total} · {formatTime(rec.time)}{rec.capKept && <span style={{ color: C.green, fontWeight: 800 }}> · ✓ {T.UI.capOn}</span>}</> : ''}
      </div>
    </button>
  );
}

function HelpScreen({ onBack, total }: { onBack: () => void; total: number }) {
  return (
    <Scrim title={T.UI.help} onBack={onBack}>
      <Panel>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14.5, lineHeight: 1.45 }}>
          {T.HELP.map(l => <li key={l}>{l}</li>)}
        </ul>
      </Panel>
      <div style={{ height: 12 }} />
      <Panel>
        <div style={{ fontWeight: 900, color: C.gold, marginBottom: 8 }}>{T.UI.newAbility}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {T.ABILITIES.map(a => {
            const on = total >= a.at;
            return (
              <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', opacity: on ? 1 : 0.7 }}>
                <span style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, background: on ? 'linear-gradient(180deg,#9be08a,#4fb04a)' : 'rgba(255,255,255,0.1)', color: on ? '#143a0e' : C.mute }}>{ABILITY_MARK[a.id]}</span>
                <div><div style={{ fontWeight: 800, fontSize: 14 }}>{a.name} <span style={{ color: C.mute, fontWeight: 600, fontSize: 12 }}>· {a.at} {T.CURRENCY}</span></div><div style={{ fontSize: 12.5, color: C.mute, lineHeight: 1.35 }}>{a.desc}</div></div>
              </div>
            );
          })}
        </div>
      </Panel>
      <div style={{ height: 12 }} />
      <Panel>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13.5, color: C.mute, lineHeight: 1.4 }}>
          {T.TIPS.map(l => <li key={l}>{l}</li>)}
        </ul>
      </Panel>
    </Scrim>
  );
}

function AchScreen({ save, onBack }: { save: Save; onBack: () => void }) {
  const got = new Set(save.achievements);
  return (
    <Scrim title={`${T.UI.achievements} · ${got.size}/${T.ACHIEVEMENTS.length}`} onBack={onBack}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {T.ACHIEVEMENTS.map(a => {
          const on = got.has(a.id);
          return (
            <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 12px', borderRadius: 14, background: on ? 'rgba(255,201,74,0.14)' : 'rgba(255,255,255,0.04)', border: `1px solid ${on ? 'rgba(255,201,74,0.5)' : C.line}`, opacity: on ? 1 : 0.62 }}>
              <span style={{ fontSize: 22, width: 30, textAlign: 'center', filter: on ? 'none' : 'grayscale(1)' }}>{on ? '★' : '☆'}</span>
              <div><div style={{ fontWeight: 900, fontSize: 14.5 }}>{a.name}</div><div style={{ fontSize: 12.5, color: C.mute, lineHeight: 1.35 }}>{a.desc}</div></div>
            </div>
          );
        })}
      </div>
    </Scrim>
  );
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className="vmk-hit"
      style={{ width: 56, height: 36, borderRadius: 999, border: '2px solid #2a1a14', background: on ? 'linear-gradient(180deg,#9be08a,#4fb04a)' : 'rgba(255,255,255,0.14)', position: 'relative', cursor: 'pointer', flexShrink: 0 }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 26 : 2, width: 24, height: 24, borderRadius: 999, background: '#fff4de', border: '2px solid #2a1a14', transition: 'left 120ms' }} />
    </button>
  );
}

function SettingsScreen({ sound, music, onSound, onMusic, onReset, onBack }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onReset: () => void; onBack: () => void }) {
  const [sure, setSure] = useState(false);
  const row = (label: string, on: boolean, fn: () => void) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '6px 0' }}>
      <div><div style={{ fontWeight: 800, fontSize: 15 }}>{label}</div><div style={{ fontSize: 12, color: C.mute }}>{on ? T.UI.on : T.UI.off}</div></div>
      <Toggle on={on} onClick={fn} label={label} />
    </div>
  );
  return (
    <Scrim title={T.UI.settings} onBack={onBack}>
      <Panel>
        {row(T.UI.sound, sound, onSound)}
        <div style={{ height: 1, background: C.line, margin: '6px 0' }} />
        {row(T.UI.music, music, onMusic)}
      </Panel>
      <div style={{ height: 14 }} />
      <Panel>
        {!sure ? <Btn tone="danger" onClick={() => setSure(true)}>{T.UI.resetSave}</Btn> : (
          <div>
            <div style={{ fontSize: 14, lineHeight: 1.4, marginBottom: 10 }}>{T.UI.resetSure}</div>
            <div style={{ display: 'flex', gap: 8 }}><Btn tone="danger" onClick={() => { onReset(); setSure(false); }}>{T.UI.yes}</Btn><Btn tone="quiet" onClick={() => setSure(false)}>{T.UI.no}</Btn></div>
          </div>
        )}
      </Panel>
    </Scrim>
  );
}

function CreditsScreen({ onBack }: { onBack: () => void }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 25, background: 'rgba(14,5,3,0.94)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, textAlign: 'center' }}>
      <Pic kind="duo" size={150} />
      <div style={{ fontSize: 34, fontWeight: 900, color: '#fff4de', WebkitTextStroke: '2px #2a1a14', paintOrder: 'stroke fill' as CSSProperties['paintOrder'] }}>{T.UI.gameDone}</div>
      {T.CREDITS.map((l, i) => <div key={l} style={{ fontSize: i === 0 ? 22 : 15, fontWeight: i === 0 ? 900 : 700, color: i === 0 ? C.gold : C.mute, maxWidth: 420, lineHeight: 1.4 }}>{l}</div>)}
      <Btn big onClick={onBack}>{T.UI.menu}</Btn>
    </div>
  );
}

// ── Pause, death, victory ──────────────────────────────────────────────────────

function Veil({ children }: { children: ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, zIndex: 16, background: 'rgba(14,5,3,0.66)', display: 'flex', padding: 16, overflowY: 'auto', touchAction: 'pan-y' }}><div style={{ margin: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}>{children}</div></div>;
}

function PauseView({ sound, music, onSound, onMusic, onResume, onRestart, onLevels, onMenu }: { sound: boolean; music: boolean; onSound: () => void; onMusic: () => void; onResume: () => void; onRestart: () => void; onLevels: () => void; onMenu: () => void }) {
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 380px)', display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'center' }}>
        <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{T.UI.pause}</div>
        <Btn big onClick={onResume}>{T.UI.resume}</Btn>
        <Btn tone="quiet" onClick={onRestart}>{T.UI.restart}</Btn>
        <Btn tone="quiet" onClick={onLevels}>{T.UI.levelSelect}</Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Btn tone="quiet" onClick={onSound}>{T.UI.sound}: {sound ? T.UI.on : T.UI.off}</Btn>
          <Btn tone="quiet" onClick={onMusic}>{T.UI.music}: {music ? T.UI.on : T.UI.off}</Btn>
        </div>
        <Btn tone="quiet" onClick={onMenu}>{T.UI.menu}</Btn>
      </Panel>
    </Veil>
  );
}

function DeadView({ message, hasFlag, onFlag, onRestart, onLevels, onMenu }: { message: string; hasFlag: boolean; onFlag: () => void; onRestart: () => void; onLevels: () => void; onMenu: () => void }) {
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 400px)', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Pic kind="face" size={84} style={{ margin: '0 auto', filter: 'grayscale(0.4)' }} />
        <div style={{ fontSize: 17, fontWeight: 800, lineHeight: 1.45 }}>{message}</div>
        <Btn big onClick={onFlag}>{hasFlag ? T.UI.fromCheckpoint : T.UI.retry}</Btn>
        {hasFlag && <Btn tone="quiet" onClick={onRestart}>{T.UI.restart}</Btn>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}><Btn tone="quiet" onClick={onLevels}>{T.UI.levelSelect}</Btn><Btn tone="quiet" onClick={onMenu}>{T.UI.menu}</Btn></div>
      </Panel>
    </Veil>
  );
}

function DoneView({ r, last, onNext, onRetry, onLevels, onMenu }: { r: Result; last: boolean; onNext: () => void; onRetry: () => void; onLevels: () => void; onMenu: () => void }) {
  const { world, stage } = levelAt(r.index);
  const stat = (label: string, value: string, good = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: `1px solid ${C.line}`, fontSize: 14.5, fontWeight: 700 }}>
      <span style={{ color: C.mute }}>{label}</span><span style={{ color: good ? C.green : C.ink, fontWeight: 900 }}>{value}</span>
    </div>
  );
  return (
    <Veil>
      <Panel style={{ width: 'min(100%, 420px)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ textAlign: 'center' }}>
          <Pic kind="duo" size={92} style={{ margin: '0 auto' }} />
          <div style={{ fontSize: 24, fontWeight: 900, color: C.gold }}>{r.ending ? T.UI.worldDone : T.UI.levelDone}</div>
          <div style={{ fontSize: 13, color: C.mute }}>{world}-{stage} · {T.ALL_WORLDS[world - 1]!.stages[stage - 1]!.name}</div>
        </div>
        <div>
          {stat(T.COUNTER, `${r.kuchebi} / ${r.total}`)}
          {stat(T.UI.secrets, `${r.secrets} / ${r.secretTotal}`, r.secrets >= r.secretTotal && r.secretTotal > 0)}
          {stat(T.UI.time, formatTime(r.time))}
          {stat(T.UI.cap, r.capKept ? T.UI.capOn : T.UI.hatless, r.capKept)}
          {r.best > r.kuchebi && stat(T.UI.best, String(r.best))}
          {r.replay && <div style={{ padding: '6px 0', fontSize: 12, color: C.mute, lineHeight: 1.35 }}>{T.UI.replayNote}</div>}
        </div>
        {r.fresh.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {r.fresh.map(id => { const a = T.ACHIEVEMENTS.find(x => x.id === id); return a ? <Chip key={id}>★ {a.name}</Chip> : null; })}
          </div>
        )}
        <Btn big onClick={onNext}>{r.ending ? T.UI.next : last ? T.UI.levelSelect : T.UI.nextLevel}</Btn>
        <Btn tone="quiet" onClick={onLevels}>{T.UI.levelSelect}</Btn>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}><Btn tone="quiet" onClick={onRetry}>{T.UI.retry}</Btn><Btn tone="quiet" onClick={onMenu}>{T.UI.menu}</Btn></div>
      </Panel>
    </Veil>
  );
}

