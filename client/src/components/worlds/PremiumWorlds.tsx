import { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { lazyRetry } from '@/lib/chunk';
import { createPortal } from 'react-dom';
import { socket, connectSocket, emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useT } from '@/store/langStore';
import { useWorldVoice, applyWorldSpatial, leaveWorldVoice, resumeWorldVoiceAudio } from '@/hooks/useWorldVoice';
import { leaveSpaceVoice } from '@/hooks/useSpaceVoice';
import { WorldEngine, type WorldHud, type RemoteWorldPlayer } from './engine';
import { WorldCinema, ytVideoId, type TVState } from './cinema';
import { PREMIUM_WORLDS, getWorld } from './registry';
import { loadSpec, randomSpec, saveSpec, type CharacterSpec } from '../character/spec';
import { NoirBeatPanel } from './NoirBeatPanel';

// ── Premium Worlds — full-screen overlay (lobby → 3D world) ────────────
// Lazy-loaded from App so Three.js + world code stay out of the main bundle.
// Classic 2D Virtual Spaces are untouched; this is an entirely separate path.

const CharacterCreator = lazyRetry(() => import('../character/CharacterCreator'));

const JOY_R = 58;

function readSpec(): CharacterSpec {
  const saved = loadSpec();
  if (saved) return saved;
  const rand = randomSpec();
  saveSpec(rand);
  return rand;
}

// Downscale a captured PNG data URL to a story-sized JPEG (under the server cap).
function resizeDataUrl(dataUrl: string, maxDim: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > h) { if (w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; } }
      else { if (h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; } }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d')!.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('bad image'));
    img.src = dataUrl;
  });
}

function PlayerRow({ name, color, speaking }: { name: string; color: string; speaking: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 4px' }}>
      <div style={{ width: 22, height: 22, borderRadius: '50%', background: color, flexShrink: 0, boxShadow: speaking ? '0 0 8px #2aff8a' : 'none', border: speaking ? '1.5px solid #2aff8a' : '1.5px solid rgba(255,255,255,0.15)' }} />
      <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#e9d5ff', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      {speaking && <span style={{ fontSize: 12 }}>🎙️</span>}
    </div>
  );
}

function isTouch() { return typeof window !== 'undefined' && 'ontouchstart' in window; }
async function enterImmersive() {
  if (!isTouch()) return;
  const lockLandscape = () => { try { (screen.orientation as any)?.lock?.('landscape'); } catch { /* not allowed (no gesture / unsupported) — never unlock here, it would undo a prior lock */ } };
  try { await (document.documentElement as any).requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* iOS */ }
  lockLandscape();
  // Some Android browsers only honour the lock once fullscreen has actually
  // engaged — retry once on the next fullscreenchange.
  const onFs = () => { if (document.fullscreenElement) lockLandscape(); document.removeEventListener('fullscreenchange', onFs); };
  document.addEventListener('fullscreenchange', onFs);
}
function exitImmersive() {
  if (!isTouch()) return;
  try { (screen.orientation as any)?.unlock?.(); } catch { /* ignore */ }
  try { if (document.fullscreenElement) document.exitFullscreen?.(); } catch { /* ignore */ }
}

export default function PremiumWorlds({ onClose, initialWorldId }: { onClose: () => void; initialWorldId?: string | null }) {
  const [worldId, setWorldId] = useState<string | null>(initialWorldId ?? null);
  if (!worldId) return <Lobby onEnter={(id) => { enterImmersive(); setWorldId(id); }} onClose={onClose} />;
  return <World worldId={worldId} onExit={() => { exitImmersive(); setWorldId(null); }} onClose={() => { exitImmersive(); onClose(); }} />;
}

// ── Lobby ─────────────────────────────────────────────────────────────
function Lobby({ onEnter, onClose }: { onEnter: (id: string) => void; onClose: () => void }) {
  const t = useT();
  // Live occupancy per world so you can see who's around BEFORE entering.
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    const poll = () => {
      if (!socket.connected) connectSocket();
      emitWithAck<void, { ok: boolean; data?: { id: string; count: number }[] }>('world:list' as any)
        .then(res => {
          if (!alive || !res?.ok || !res.data) return;
          const next: Record<string, number> = {};
          for (const w of res.data) next[w.id] = w.count;
          setCounts(next);
        })
        .catch(() => {});
    };
    poll();
    const iv = setInterval(poll, 5000);
    return () => { alive = false; clearInterval(iv); };
  }, []);

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'radial-gradient(ellipse at top, #12172e 0%, #05060d 100%)', display: 'flex', flexDirection: 'column', padding: '0 18px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 'max(18px, env(safe-area-inset-top))', paddingBottom: 12 }}>
        <span style={{ fontSize: 24 }}>✨</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: '"Space Grotesk",monospace', fontWeight: 700, fontSize: 17, letterSpacing: 1, color: '#c084fc' }}>{t.nav.worlds.toUpperCase()}</div>
          <div style={{ fontFamily: 'monospace', fontSize: 10, letterSpacing: 2, color: 'rgba(192,132,252,0.45)' }}>{t.worlds.lobbySubtitle}</div>
        </div>
        <button onClick={onClose} style={{ width: 38, height: 38, borderRadius: '50%', background: 'rgba(20,16,40,0.6)', border: '1px solid rgba(192,132,252,0.3)', color: '#e9d5ff', fontSize: 17 }}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 24 }}>
        {PREMIUM_WORLDS.map(w => {
          const live = w.status === 'live';
          const here = counts[w.id] ?? 0;
          return (
            <button key={w.id} disabled={!live} onClick={() => live && onEnter(w.id)}
              style={{
                width: '100%', textAlign: 'left', marginBottom: 12, padding: 0, borderRadius: 18, overflow: 'hidden',
                border: live ? '1px solid rgba(192,132,252,0.45)' : '1px solid rgba(255,255,255,0.08)',
                background: 'linear-gradient(135deg, rgba(30,24,56,0.9), rgba(12,10,24,0.9))',
                opacity: live ? 1 : 0.5, position: 'relative',
              }}>
              <div style={{ height: 96, background: live
                ? 'linear-gradient(135deg, #1a2b4a 0%, #4a2c1a 55%, #6b3a1a 100%)'
                : 'linear-gradient(135deg, #1a1a2e, #12121e)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                <span style={{ fontSize: 46, filter: live ? 'drop-shadow(0 4px 16px rgba(255,140,60,0.6))' : 'grayscale(1)' }}>{w.icon}</span>
                {live && <span style={{ position: 'absolute', top: 10, right: 12, fontFamily: 'monospace', fontSize: 9, letterSpacing: 1, color: '#fff', background: 'rgba(124,58,237,0.9)', borderRadius: 8, padding: '3px 8px' }}>NEW</span>}
                {/* live occupancy — who's in there right now */}
                {live && (
                  <span style={{
                    position: 'absolute', bottom: 10, left: 12, display: 'flex', alignItems: 'center', gap: 5,
                    fontFamily: 'monospace', fontSize: 11, padding: '4px 9px', borderRadius: 9,
                    background: here > 0 ? 'rgba(16,185,129,0.22)' : 'rgba(0,0,0,0.4)',
                    border: `1px solid ${here > 0 ? 'rgba(52,211,153,0.55)' : 'rgba(255,255,255,0.14)'}`,
                    color: here > 0 ? '#6ee7b7' : 'rgba(255,255,255,0.45)',
                  }}>
                    {here > 0 && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399', boxShadow: '0 0 6px #34d399' }} />}
                    👥 {here}
                  </span>
                )}
              </div>
              <div style={{ padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: '"Space Grotesk",monospace', fontWeight: 700, fontSize: 14, color: '#e9d5ff' }}>{w.name}</div>
                  <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(233,213,255,0.4)', marginTop: 2 }}>{(t.worlds as unknown as Record<string, string>)[`sub_${w.id}`] ?? w.subtitle}</div>
                </div>
                <span style={{ fontFamily: 'monospace', fontSize: 11, color: live ? '#c084fc' : 'rgba(255,255,255,0.35)', border: `1px solid ${live ? 'rgba(192,132,252,0.5)' : 'rgba(255,255,255,0.15)'}`, borderRadius: 9, padding: '7px 12px', whiteSpace: 'nowrap' }}>
                  {live ? t.worlds.enter : t.worlds.soon}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

// ── World ─────────────────────────────────────────────────────────────
function World({ worldId, onExit, onClose }: { worldId: string; onExit: () => void; onClose: () => void }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  // Camera mode lives here rather than in the engine's constructor so it
  // survives a world switch and can be shown in the HUD.
  const [camMode, setCamMode] = useState<'third' | 'first'>(() => {
    try { return localStorage.getItem('vw_cam') === 'first' ? 'first' : 'third'; } catch { return 'third'; }
  });
  const cinemaBoxRef = useRef<HTMLDivElement>(null);
  const cinemaRef = useRef<WorldCinema | null>(null);
  const [hud, setHud] = useState<WorldHud>({ world: '', sitting: false, driving: false, canInteract: null, players: 1, nearScreen: false });
  const [tvPanel, setTvPanel] = useState(false);
  const [tvOn, setTvOn] = useState(false);
  const [tvPlaying, setTvPlaying] = useState(false);
  const [tvQuery, setTvQuery] = useState('');
  const [tvResults, setTvResults] = useState<{ videoId: string; title: string; author: string }[]>([]);
  const [tvBusy, setTvBusy] = useState(false);
  const [tvFocused, setTvFocused] = useState(false);
  const [invitePanel, setInvitePanel] = useState(false);
  const [friends, setFriends] = useState<{ profileId: string; username: string; avatarUrl: string | null }[] | null>(null);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [photo, setPhoto] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [photoShared, setPhotoShared] = useState<'' | 'sending' | 'done'>('');
  const [uiVisible, setUiVisible] = useState(true);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const voice = useWorldVoice();
  const [joy, setJoy] = useState({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 });
  const moveTouch = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const lookTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const keys = useRef<Record<string, boolean>>({});
  const mouseLook = useRef<{ x: number; y: number } | null>(null);
  const pointerLocked = useRef(false);
  const tapStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const players = useRef<Map<string, RemoteWorldPlayer>>(new Map());
  const mySocketId = useRef('');
  const [roster, setRoster] = useState<{ socketId: string; name: string; bodyColor: string }[]>([]);
  const [panel, setPanel] = useState<null | 'players' | 'settings'>(null);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [fadeIn, setFadeIn] = useState(true);
  const [help, setHelp] = useState(false);
  const [quality, setQuality] = useState<{ mode: 'auto' | 'high' | 'low'; shadows: boolean }>(() => {
    try { const q = JSON.parse(localStorage.getItem('vw_quality') ?? ''); if (q && q.mode) return q; } catch { /* default */ }
    return { mode: 'auto', shadows: true };
  });

  const [micDismissed, setMicDismissed] = useState(false);
  const [chat, setChat] = useState<{ id: string; socketId: string; name: string; text: string; at: number }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const chatSeq = useRef(0);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const [kbInset, setKbInset] = useState(0);
  const [characterOpen, setCharacterOpen] = useState(false);

  // Track the on-screen keyboard height so the bottom chat bar can float above
  // it (otherwise the keyboard hides what you're typing).
  useEffect(() => {
    const vv = (window as any).visualViewport as VisualViewport | undefined;
    if (!vv) return;
    const onVV = () => setKbInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener('resize', onVV); vv.addEventListener('scroll', onVV); onVV();
    return () => { vv.removeEventListener('resize', onVV); vv.removeEventListener('scroll', onVV); };
  }, []);

  const sendChat = useCallback(() => {
    const text = chatInput.replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) return;
    if (socket.connected) socket.emit('world:chat', { text });
    setChatInput('');
  }, [chatInput]);


  const poke = useCallback(() => {
    setUiVisible(true);
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => { setUiVisible(false); setEmoteOpen(false); }, 4000);
  }, []);

  // Auto-activate the mic on entry so newcomers can immediately hear + be
  // heard. If the browser needs a permission gesture this quietly no-ops and
  // the prominent prompt below invites a tap. Runs once.
  useEffect(() => {
    // Kill any lingering 2D-Space voice mesh so the two never cross-wire.
    leaveSpaceVoice();
    const t = setTimeout(() => voice.joinVoice(), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    const def = getWorld(worldId);
    if (!def || def.status !== 'live') { onExit(); return; }
    enterImmersive(); // covers the invite path that skips the lobby
    const mySpec = readSpec();
    const eng = new WorldEngine(canvasRef.current, def, mySpec);
    engineRef.current = eng;
    eng.onHud = setHud;
    eng.setQuality(quality.mode);
    eng.setCameraMode(camMode);
    eng.setShadows(quality.shadows);
    eng.resize();
    eng.start();
    poke();
    requestAnimationFrame(() => setFadeIn(false)); // smooth fade-in from black

    // ── cinema (shared YouTube on the 3D screen) ──
    const cinema = cinemaBoxRef.current ? new WorldCinema(cinemaBoxRef.current) : null;
    cinemaRef.current = cinema;
    let cinemaRaf = 0;
    const layoutLoop = () => { cinemaRaf = requestAnimationFrame(layoutLoop); if (cinema && engineRef.current) { cinema.layout(engineRef.current.getScreenRect()); cinema.setVolume(engineRef.current.screenAudibility() * 100); } };
    layoutLoop();
    const onTV = (tv: TVState | null) => { cinema?.setState(tv); setTvOn(!!tv); setTvPlaying(!!tv?.isPlaying); };
    socket.on('world:tv', onTV);
    let helpT: ReturnType<typeof setTimeout> | null = null;
    if (!localStorage.getItem('vw_seen_help')) {
      setHelp(true);
      try { localStorage.setItem('vw_seen_help', '1'); } catch { /* ignore */ }
      helpT = setTimeout(() => setHelp(false), 8000);
    }

    // ── multiplayer presence ──
    connectSocket();
    const pushRemotes = () => {
      const list = [...players.current.values()].filter(p => p.socketId !== mySocketId.current);
      eng.setRemotePlayers(list);
    };
    const syncRoster = () => setRoster([...players.current.values()].filter(p => p.socketId !== mySocketId.current).map(p => ({ socketId: p.socketId, name: p.name, bodyColor: p.bodyColor })));
    const onJoined = (p: RemoteWorldPlayer) => { players.current.set(p.socketId, p); pushRemotes(); syncRoster(); };
    const onLeft = ({ socketId }: { socketId: string }) => { players.current.delete(socketId); pushRemotes(); syncRoster(); };
    const onMoved = (p: any) => {
      const cur = players.current.get(p.socketId);
      if (cur) { cur.x = p.x; cur.z = p.z; cur.ry = p.ry; cur.seatId = p.seatId; }
      // Lightweight per-peer target update — avoids rebuilding + reconciling the
      // whole remote roster on every move packet (N players × ~12 Hz), which was
      // a stutter source when several people move at once. Full reconcile only
      // runs on join/leave (pushRemotes).
      if (p.socketId !== mySocketId.current) eng.updateRemoteTarget(p.socketId, p.x, p.z, p.ry, p.seatId ?? null);
    };
    const onWave = ({ socketId }: { socketId: string }) => eng.remoteWave(socketId);
    const onEmote = ({ socketId, kind }: { socketId: string; kind: any }) => eng.remoteEmote(socketId, kind);
    const onInteractNet = ({ id }: { id: string }) => eng.triggerInteract(id);
    const onPlayerSpec = ({ socketId, spec, bodyColor, glowColor }: { socketId: string; spec: any; bodyColor: string; glowColor: string }) => {
      const cur = players.current.get(socketId);
      if (cur) { cur.spec = spec; cur.bodyColor = bodyColor; cur.glowColor = glowColor; }
      eng.rebuildRemoteAvatar(socketId, spec);
    };
    const onChat = (m: { socketId: string; name: string; text: string; at: number }) => {
      setChat(prev => [...prev, { ...m, id: `${m.at}-${m.socketId}-${chatSeq.current++}` }].slice(-40));
      eng.showChatBubble(m.socketId === mySocketId.current ? '__me__' : m.socketId, m.text);
    };
    eng.onInteract = (id) => {
      if (id === 'avatar') { setCharacterOpen(true); return; }
      if (socket.connected) socket.emit('world:interact', { id });
      if (id === 'dj') setTvPanel(true);
    };
    socket.on('world:player-joined', onJoined);
    socket.on('world:player-left', onLeft);
    socket.on('world:player-moved', onMoved);
    socket.on('world:wave', onWave);
    socket.on('world:emote', onEmote);
    socket.on('world:interact', onInteractNet);
    socket.on('world:chat', onChat);
    socket.on('world:player-spec', onPlayerSpec);

    emitWithAck<{ worldId: string; name: string; bodyColor: string; glowColor: string; spec: CharacterSpec }, { ok: boolean; data?: { mySocketId: string; players: RemoteWorldPlayer[]; tv?: TVState | null } }>(
      'world:join', { worldId, name: useAuthStore.getState().profile?.username ?? 'Guest', bodyColor: mySpec.topColor, glowColor: mySpec.glow, spec: mySpec },
    ).then(res => {
      if (res.ok && res.data) {
        mySocketId.current = res.data.mySocketId;
        players.current = new Map(res.data.players.map(p => [p.socketId, p]));
        pushRemotes(); syncRoster();
        if (res.data.tv) { cinema?.setState(res.data.tv); setTvOn(true); setTvPlaying(!!res.data.tv.isPlaying); }
      }
    }).catch(() => {});

    // ~12Hz: broadcast our state + drive spatial voice
    const netIv = setInterval(() => {
      if (!engineRef.current) return;
      const s = engineRef.current.getNetState();
      if (socket.connected) socket.emit('world:move', s);
      const L = engineRef.current.getListener();
      const peers = [...players.current.values()].filter(p => p.socketId !== mySocketId.current)
        .map(p => ({ socketId: p.socketId, x: p.x, z: p.z, occ: 0 }));
      applyWorldSpatial(L, peers);
    }, 85);

    const doResize = () => { eng.resize(); window.scrollTo(0, 0); };
    const onResize = () => { doResize(); setTimeout(doResize, 250); setTimeout(doResize, 700); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    const vv: VisualViewport | undefined = (window as any).visualViewport;
    vv?.addEventListener('resize', onResize);

    let wake: any = null;
    const acqWake = async () => { try { wake = await (navigator as any).wakeLock?.request('screen'); } catch { /* ignore */ } };
    acqWake();
    const onVis = () => { if (document.visibilityState === 'visible') acqWake(); };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      vv?.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      socket.off('world:player-joined', onJoined);
      socket.off('world:player-left', onLeft);
      socket.off('world:player-moved', onMoved);
      socket.off('world:wave', onWave);
      socket.off('world:emote', onEmote);
      socket.off('world:interact', onInteractNet);
      socket.off('world:chat', onChat);
      socket.off('world:player-spec', onPlayerSpec);
      socket.off('world:tv', onTV);
      cancelAnimationFrame(cinemaRaf);
      cinema?.dispose();
      cinemaRef.current = null;
      clearInterval(netIv);
      leaveWorldVoice();
      socket.emit('world:leave');
      players.current.clear();
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (helpT) clearTimeout(helpT);
      try { wake?.release?.(); } catch { /* ignore */ }
      eng.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId]);

  // keyboard (desktop)
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return; // typing in chat
      // Key by physical position (e.code), not the produced character — so WASD
      // and the action keys work on ANY keyboard layout (e.g. Georgian).
      const code = e.code; keys.current[code] = true;
      if (code === 'KeyE' || code === 'KeyC') engineRef.current?.interact(); // sit / interact / stand
      if (code === 'Space') engineRef.current?.jump();
      if (code === 'KeyQ') { engineRef.current?.emote(); if (socket.connected) socket.emit('world:wave'); }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const iv = setInterval(() => {
      const eng = engineRef.current; if (!eng) return;
      if (!moveTouch.current) {
        let x = 0, y = 0; const k = keys.current;
        if (k['KeyW'] || k['ArrowUp']) y += 1;
        if (k['KeyS'] || k['ArrowDown']) y -= 1;
        if (k['KeyD'] || k['ArrowRight']) x += 1;
        if (k['KeyA'] || k['ArrowLeft']) x -= 1;
        eng.input.move.x = x; eng.input.move.y = y; eng.input.run = !!(k['ShiftLeft'] || k['ShiftRight']);
      }
    }, 33);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); clearInterval(iv); };
  }, []);

  // Desktop mouse-look via Pointer Lock — once locked, moving the mouse rotates
  // the camera naturally (no button held); Esc releases it back to the cursor.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onLockChange = () => { pointerLocked.current = document.pointerLockElement === canvas; };
    const onDocMove = (e: MouseEvent) => {
      if (!pointerLocked.current) return;
      engineRef.current?.addLook(e.movementX, e.movementY);
    };
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('mousemove', onDocMove);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('mousemove', onDocMove);
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
    };
  }, []);

  // reflect who's talking onto remote nameplates
  useEffect(() => { engineRef.current?.setSpeaking(voice.speakingIds); }, [voice.speakingIds]);

  // apply + persist quality settings
  useEffect(() => {
    engineRef.current?.setQuality(quality.mode);
    engineRef.current?.setShadows(quality.shadows);
    try { localStorage.setItem('vw_quality', JSON.stringify(quality)); } catch { /* ignore */ }
  }, [quality]);

  // keep the HUD up while a panel is open
  useEffect(() => { if (panel) { setUiVisible(true); if (idleTimer.current) clearTimeout(idleTimer.current); } else poke(); }, [panel, poke]);
  // auto-close the emote wheel if it's left open
  useEffect(() => { if (!emoteOpen) return; const t = setTimeout(() => setEmoteOpen(false), 4500); return () => clearTimeout(t); }, [emoteOpen]);
  const showUI = uiVisible || panel != null;

  const doEmote = (kind: 'wave' | 'dance' | 'clap' | 'heart' | 'laugh' | 'disco' | 'spin') => {
    engineRef.current?.localEmote(kind);
    if (socket.connected) socket.emit('world:emote', { kind });
    setEmoteOpen(false); poke();
  };
  const tvSearch = () => {
    const q = tvQuery.trim(); if (!q || tvBusy) return;
    const vid = ytVideoId(q);
    if (vid) { socket.emit('world:tv-set', { videoId: vid, title: 'YouTube' }); setTvPanel(false); setTvQuery(''); return; }
    setTvBusy(true);
    emitWithAck<{ query: string }, { ok: boolean; data?: any }>('space:yt-search', { query: q })
      .then(r => { setTvBusy(false); setTvResults(r.ok && Array.isArray(r.data) ? r.data.slice(0, 8) : []); })
      .catch(() => { setTvBusy(false); setTvResults([]); });
  };
  const pickVideo = (videoId: string, title: string) => { socket.emit('world:tv-set', { videoId, title }); setTvPanel(false); setTvResults([]); setTvQuery(''); };
  const openInvite = () => {
    setInvitePanel(v => !v); poke();
    if (!friends) emitWithAck<void, { ok: boolean; data?: any[] }>('friend:invitable_list').then(r => setFriends(r.ok && r.data ? r.data.map((p: any) => ({ profileId: p.profileId, username: p.username, avatarUrl: p.avatarUrl ?? null })) : [])).catch(() => setFriends([]));
  };
  const inviteFriend = (pid: string) => { emitWithAck('world:invite', { targetProfileId: pid }).catch(() => {}); setInvited(s => new Set(s).add(pid)); };
  const takePhoto = () => {
    const url = engineRef.current?.capturePhoto(); if (!url) return;
    setFlash(true); setTimeout(() => setFlash(false), 180);
    setPhoto(url); setPhotoShared('');
  };
  const shareToStory = () => {
    if (!photo || photoShared) return;
    setPhotoShared('sending');
    resizeDataUrl(photo, 720).then(img =>
      emitWithAck('community:story_create', { imageUrl: img, caption: '🏝️ Beach Camp 3D', tags: [] })
        .then(() => setPhotoShared('done')).catch(() => setPhotoShared(''))
    ).catch(() => setPhotoShared(''));
  };

  const isCtl = (t: EventTarget | null) => t instanceof HTMLElement && t.closest('[data-hud]') != null;

  // The stick is up whenever the player can actually move: on foot, or at the
  // wheel of a vehicle. (A passenger rides along, so theirs stays down.)
  const canMove = !hud.sitting || hud.driving;

  const onTouchStart = (e: React.TouchEvent) => {
    engineRef.current?.resumeAudio(); cinemaRef.current?.resume(); resumeWorldVoiceAudio(); poke();
    for (const t of Array.from(e.changedTouches)) {
      if (isCtl(t.target)) continue;
      const leftZone = t.clientX < window.innerWidth * 0.42;
      if (leftZone && !moveTouch.current && canMove) {
        moveTouch.current = { id: t.identifier, ox: t.clientX, oy: t.clientY };
        setJoy({ active: true, ox: t.clientX, oy: t.clientY, kx: 0, ky: 0 });
      } else if (!lookTouch.current) {
        lookTouch.current = { id: t.identifier, x: t.clientX, y: t.clientY };
        tapStart.current = { x: t.clientX, y: t.clientY, t: Date.now() };
      }
    }
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const eng = engineRef.current; if (!eng) return;
    for (const t of Array.from(e.changedTouches)) {
      if (moveTouch.current && t.identifier === moveTouch.current.id) {
        let dx = t.clientX - moveTouch.current.ox, dy = t.clientY - moveTouch.current.oy;
        const mag = Math.hypot(dx, dy);
        if (mag > JOY_R) { dx = dx / mag * JOY_R; dy = dy / mag * JOY_R; }
        setJoy(j => ({ ...j, kx: dx, ky: dy }));
        eng.input.move.x = dx / JOY_R; eng.input.move.y = -dy / JOY_R; eng.input.run = mag > JOY_R * 0.82;
      } else if (lookTouch.current && t.identifier === lookTouch.current.id) {
        eng.addLook(t.clientX - lookTouch.current.x, t.clientY - lookTouch.current.y);
        lookTouch.current.x = t.clientX; lookTouch.current.y = t.clientY;
        if (tapStart.current && Math.hypot(t.clientX - tapStart.current.x, t.clientY - tapStart.current.y) > 12) tapStart.current = null;
      }
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const eng = engineRef.current;
    for (const t of Array.from(e.changedTouches)) {
      if (moveTouch.current && t.identifier === moveTouch.current.id) {
        moveTouch.current = null; setJoy({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 });
        if (eng) { eng.input.move.x = 0; eng.input.move.y = 0; eng.input.run = false; }
      } else if (lookTouch.current && t.identifier === lookTouch.current.id) {
        // a quick tap that didn't drag = interact
        if (tapStart.current && Date.now() - tapStart.current.t < 250 && !isCtl(t.target)) eng?.interact();
        lookTouch.current = null; tapStart.current = null;
      }
    }
  };

  const onMouseDown = (e: React.MouseEvent) => {
    engineRef.current?.resumeAudio(); cinemaRef.current?.resume(); resumeWorldVoiceAudio(); poke();
    if (isCtl(e.target)) return; // clicking a HUD button
    // Desktop: click the world to engage mouse-look (pointer lock). Esc releases.
    if (pointerLocked.current) return; // already in mouse-look
    const hasMouse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches;
    if (hasMouse) { canvasRef.current?.requestPointerLock?.(); return; }
    // Touch/no-pointer-lock fallback: hold-to-drag look.
    if (e.clientX < window.innerWidth * 0.42) return;
    mouseLook.current = { x: e.clientX, y: e.clientY };
  };
  const onMouseMove = (e: React.MouseEvent) => { if (!mouseLook.current) return; engineRef.current?.addLook(e.clientX - mouseLook.current.x, e.clientY - mouseLook.current.y); mouseLook.current = { x: e.clientX, y: e.clientY }; };
  const onMouseUp = () => { mouseLook.current = null; };

  const roundBtn = (label: string, on: () => void, size = 58, active = false): React.ReactNode => (
    <button data-hud onPointerDown={(e) => { e.preventDefault(); on(); poke(); }} onContextMenu={(e) => e.preventDefault()}
      style={{ width: size, height: size, borderRadius: '50%', background: active ? 'rgba(192,132,252,0.25)' : 'rgba(16,12,32,0.55)', border: `1px solid ${active ? 'rgba(192,132,252,0.6)' : 'rgba(192,132,252,0.28)'}`, color: '#e9d5ff', fontSize: size * 0.36, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)', touchAction: 'none', userSelect: 'none' }}>
      {label}
    </button>
  );

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#05060d', overflow: 'hidden', touchAction: 'none' }}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
      onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none' }} />
      {/* Cinema video — the YouTube iframe is positioned over the 3D screen */}
      <div ref={cinemaBoxRef} style={{ position: 'absolute', left: 0, top: 0, transform: 'translate(-99999px,0)', overflow: 'hidden', borderRadius: 4, background: '#000', pointerEvents: 'none', zIndex: 5 }} />

      {/* Enter fade-in from black */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: '#05060d', opacity: fadeIn ? 1 : 0, transition: 'opacity 0.7s ease' }} />

      {/* Camera flash */}
      {flash && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: '#fff', zIndex: 40 }} />}

      {/* Photo preview */}
      {photo && (
        <div data-hud style={{ position: 'absolute', inset: 0, zIndex: 45, background: 'rgba(3,2,8,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20, gap: 14 }}>
          <img src={photo} alt="" style={{ maxWidth: '92%', maxHeight: '64%', borderRadius: 12, border: '2px solid rgba(192,132,252,0.5)', boxShadow: '0 12px 50px rgba(0,0,0,0.7)' }} />
          <div style={{ display: 'flex', gap: 12 }}>
            <a data-hud href={photo} download={`beachcamp-${Date.now()}.png`} style={{ padding: '11px 18px', borderRadius: 12, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#e9d5ff', fontFamily: 'monospace', fontSize: 13, textDecoration: 'none' }}>{t.worlds.savePhoto}</a>
            <button data-hud onPointerDown={(e) => { e.preventDefault(); shareToStory(); }} disabled={photoShared !== ''}
              style={{ padding: '11px 18px', borderRadius: 12, border: 'none', background: photoShared === 'done' ? 'rgba(46,255,140,0.25)' : 'linear-gradient(135deg,#7c3aed,#c026d3)', color: '#fff', fontFamily: 'monospace', fontSize: 13 }}>
              {photoShared === 'done' ? t.worlds.shared : photoShared === 'sending' ? '…' : t.worlds.toStory}
            </button>
            <button data-hud onPointerDown={(e) => { e.preventDefault(); setPhoto(null); }} style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#e9d5ff', fontSize: 16 }}>✕</button>
          </div>
        </div>
      )}

      {/* Character creator overlay (opened from the avatar station) */}
      {characterOpen && (
        <Suspense fallback={<div style={{ position: 'fixed', inset: 0, zIndex: 2200, background: '#08060f', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(233,213,255,0.6)', fontFamily: 'monospace', letterSpacing: 3, fontSize: 13 }}>{t.worlds.loading}</div>}>
          <CharacterCreator onClose={() => setCharacterOpen(false)} onSaved={(spec) => {
            if (engineRef.current) engineRef.current.rebuildAvatar(spec);
            if (socket.connected) socket.emit('world:update-spec', { spec, bodyColor: spec.topColor, glowColor: spec.glow });
          }} />
        </Suspense>
      )}

      {/* First-time controls hint */}
      {help && (
        <div style={{ position: 'absolute', top: '22%', left: '50%', transform: 'translateX(-50%)', zIndex: 16, pointerEvents: 'none', width: 'min(340px, 82vw)', textAlign: 'center', background: 'rgba(12,10,24,0.82)', border: '1px solid rgba(192,132,252,0.3)', borderRadius: 14, padding: '12px 16px', fontFamily: 'monospace', fontSize: 11.5, lineHeight: 1.7, color: 'rgba(233,213,255,0.9)', backdropFilter: 'blur(8px)' }}>
          {t.worlds.helpLine1}<br />
          {t.worlds.helpLine2}
          {window.innerHeight > window.innerWidth && <><br /><span style={{ color: '#c084fc' }}>{t.worlds.rotateHint}</span></>}
        </div>
      )}

      {/* Prominent mic prompt — nags until voice is active so nobody sits in
          silence thinking the space is broken. Auto-join tries first; this is
          the tap-to-enable fallback (and covers a denied permission). */}
      {!voice.joined && !micDismissed && (
        <div data-hud onPointerDown={(e) => { e.preventDefault(); setMicDismissed(false); voice.joinVoice(); poke(); }}
          style={{ position: 'absolute', top: 'max(72px, calc(env(safe-area-inset-top) + 58px))', left: '50%', transform: 'translateX(-50%)', zIndex: 40, cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 12, width: 'min(360px, 88vw)',
            background: 'linear-gradient(135deg, rgba(124,58,237,0.92), rgba(192,38,211,0.92))',
            border: '1px solid rgba(255,255,255,0.35)', borderRadius: 16, padding: '12px 16px',
            boxShadow: '0 8px 30px rgba(192,38,211,0.5)', backdropFilter: 'blur(8px)', animation: 'vwMicPulse 1.4s ease-in-out infinite' }}>
          <style>{'@keyframes vwMicPulse{0%,100%{box-shadow:0 8px 26px rgba(192,38,211,0.4)}50%{box-shadow:0 8px 40px rgba(192,38,211,0.85)}}'}</style>
          <span style={{ fontSize: 30, lineHeight: 1, flexShrink: 0 }}>🎙️</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: '"Space Grotesk",monospace', fontWeight: 700, fontSize: 14, color: '#fff', letterSpacing: 0.3 }}>
              {voice.status === 'failed' ? t.worlds.micBlocked : t.worlds.micActivate}
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(255,255,255,0.85)', marginTop: 2 }}>{t.worlds.micTapHint}</div>
          </div>
          <button data-hud onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); setMicDismissed(true); }}
            style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(0,0,0,0.28)', border: '1px solid rgba(255,255,255,0.25)', color: '#fff', fontSize: 13 }}>✕</button>
        </div>
      )}

      {/* Top bar */}
      {/* The noir world is the story told as a place; every other world
          ignores this entirely. */}
      {worldId === 'noir_city' && <NoirBeatPanel playerName={useAuthStore.getState().profile?.username ?? 'უსახელო'} />}

      <div style={{ position: 'absolute', top: 'max(12px, env(safe-area-inset-top))', left: 14, right: 14, display: 'flex', alignItems: 'center', gap: 8, opacity: showUI ? 1 : 0, transition: 'opacity .4s', pointerEvents: showUI ? 'auto' : 'none' }}>
        <button data-hud onPointerDown={(e) => { e.preventDefault(); setPanel(p => p === 'players' ? null : 'players'); }}
          style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(16,12,32,0.5)', border: '1px solid rgba(192,132,252,0.25)', borderRadius: 20, padding: '7px 14px', backdropFilter: 'blur(6px)', touchAction: 'none' }}>
          <span style={{ fontFamily: '"Space Grotesk",monospace', fontWeight: 700, fontSize: 12, letterSpacing: 1, color: '#e9d5ff' }}>{hud.world}</span>
          <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(233,213,255,0.6)' }}>👥 {hud.players}</span>
          {voice.joined && <span style={{ fontFamily: 'monospace', fontSize: 11, color: voice.muted ? 'rgba(233,213,255,0.4)' : '#8effc0' }}>{voice.muted ? '🔇' : '🎙️'}</span>}
        </button>
        <div style={{ flex: 1 }} />
        {roundBtn(voice.joined ? (voice.muted ? '🔇' : '🎙️') : '🎙️', () => { if (!voice.joined) voice.joinVoice(); else voice.toggleMute(); }, 40, voice.joined && !voice.muted)}
        {roundBtn('📷', takePhoto, 40)}
        {roundBtn('✉️', openInvite, 40, invitePanel)}
        {/* First / third person. Shown as the view you will GET when tapped,
            which is how every game labels this control. */}
        {roundBtn(camMode === 'third' ? '👁️' : '🧍', () => {
          const next = engineRef.current?.toggleCameraMode() ?? 'third';
          setCamMode(next);
          try { localStorage.setItem('vw_cam', next); } catch { /* private mode */ }
        }, 40, camMode === 'first')}
        {roundBtn('⚙️', () => setPanel(p => p === 'settings' ? null : 'settings'), 40, panel === 'settings')}
        {roundBtn('✕', onClose, 40)}
      </div>

      {/* Invite friends to this world */}
      {invitePanel && (
        <div data-hud style={{ position: 'absolute', top: 'max(62px, calc(env(safe-area-inset-top) + 50px))', right: 14, width: 'min(260px, 74vw)', maxHeight: '60vh', overflowY: 'auto', background: 'rgba(12,10,24,0.95)', border: '1px solid rgba(192,132,252,0.35)', borderRadius: 14, padding: 10, backdropFilter: 'blur(12px)', zIndex: 30 }}>
          <div style={{ display: 'flex', alignItems: 'center', margin: '2px 4px 8px' }}>
            <span style={{ fontFamily: 'monospace', fontSize: 10, letterSpacing: 2, color: 'rgba(233,213,255,0.55)', flex: 1 }}>{t.worlds.inviteFriend}</span>
            <button data-hud onPointerDown={(e) => { e.preventDefault(); setInvitePanel(false); }} style={{ width: 24, height: 24, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#e9d5ff', fontSize: 11 }}>✕</button>
          </div>
          {!friends && <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(233,213,255,0.4)', padding: 8 }}>…</div>}
          {friends && friends.length === 0 && <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(233,213,255,0.4)', padding: 8 }}>{t.worlds.noFriendsOnline}</div>}
          {friends && friends.map(f => (
            <button key={f.profileId} data-hud disabled={invited.has(f.profileId)} onPointerDown={(e) => { e.preventDefault(); inviteFriend(f.profileId); }}
              style={{ display: 'flex', alignItems: 'center', gap: 9, width: '100%', padding: '7px 8px', marginBottom: 3, borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#e9d5ff', opacity: invited.has(f.profileId) ? 0.55 : 1 }}>
              <div style={{ width: 26, height: 26, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'rgba(124,58,237,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>{f.avatarUrl ? <img src={f.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '🙂'}</div>
              <span style={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.username}</span>
              <span style={{ fontFamily: 'monospace', fontSize: 11, color: invited.has(f.profileId) ? '#8effc0' : '#c084fc' }}>{invited.has(f.profileId) ? '✓' : t.worlds.invite}</span>
            </button>
          ))}
        </div>
      )}

      {/* Cinema panel — search / paste a YouTube video for everyone.
          While the input is focused it anchors to the TOP so the on-screen
          keyboard (which covers the bottom) can't hide it. */}
      {tvPanel && (
        <div data-hud style={{ position: 'absolute', ...(tvFocused ? { top: 'max(14px, env(safe-area-inset-top))' } : { bottom: 'max(100px, calc(env(safe-area-inset-bottom) + 90px))' }), left: '50%', transform: 'translateX(-50%)', width: 'min(420px, 92vw)', background: 'rgba(12,10,24,0.97)', border: '1px solid rgba(192,132,252,0.35)', borderRadius: 16, padding: 12, backdropFilter: 'blur(12px)', zIndex: 30 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontFamily: 'monospace', fontSize: 11, letterSpacing: 1, color: 'rgba(233,213,255,0.6)', flex: 1 }}>{t.worlds.tvTitle}</span>
            <button data-hud onPointerDown={(e) => { e.preventDefault(); setTvPanel(false); setTvFocused(false); }} style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#e9d5ff', fontSize: 13 }}>✕</button>
          </div>
          {/* Playback controls for the current video — clear pause + stop */}
          {tvOn && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <button data-hud onPointerDown={(e) => { e.preventDefault(); socket.emit('world:tv-toggle'); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 10, background: 'rgba(124,58,237,0.4)', border: '1px solid rgba(192,132,252,0.4)', color: '#fff', fontFamily: 'monospace', fontSize: 13 }}>
                {tvPlaying ? t.worlds.pause : t.worlds.resume}
              </button>
              <button data-hud onPointerDown={(e) => { e.preventDefault(); socket.emit('world:tv-stop'); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 10, background: 'rgba(255,80,80,0.12)', border: '1px solid rgba(255,80,80,0.35)', color: '#ff9a9a', fontFamily: 'monospace', fontSize: 13 }}>
                {t.worlds.stopTv}
              </button>
            </div>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={tvQuery} onChange={e => setTvQuery(e.target.value)}
              onFocus={() => setTvFocused(true)} onBlur={() => setTvFocused(false)}
              onKeyDown={e => { if (e.key === 'Enter') { (e.target as HTMLInputElement).blur(); tvSearch(); } }}
              enterKeyHint="search" autoComplete="off" placeholder={t.worlds.tvPlaceholder}
              style={{ flex: 1, minWidth: 0, padding: '11px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', color: '#fff', fontFamily: 'monospace', fontSize: 16, outline: 'none' }} />
            <button data-hud onPointerDown={(e) => { e.preventDefault(); tvSearch(); }} style={{ padding: '0 14px', borderRadius: 10, background: 'rgba(124,58,237,0.5)', border: 'none', color: '#fff', fontSize: 13 }}>{tvBusy ? '…' : '🔍'}</button>
          </div>
          {tvResults.length > 0 && (
            // onClick (not onPointerDown) + pan-y so you can SCROLL the list
            // without a touch-down instantly selecting/playing a result.
            <div data-hud style={{ marginTop: 8, maxHeight: 200, overflowY: 'auto', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
              {tvResults.map(r => (
                <button key={r.videoId} data-hud onClick={() => pickVideo(r.videoId, r.title)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 10px', marginBottom: 4, borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#e9d5ff', fontFamily: 'monospace', fontSize: 11.5, touchAction: 'pan-y' }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>▶ {r.title}</div>
                  <div style={{ color: 'rgba(233,213,255,0.4)', fontSize: 10, marginTop: 2 }}>{r.author}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Player list panel */}
      {panel === 'players' && (
        <div data-hud style={{ position: 'absolute', top: 'max(62px, calc(env(safe-area-inset-top) + 50px))', left: 14, width: 'min(260px, 70vw)', maxHeight: '62vh', overflowY: 'auto', background: 'rgba(12,10,24,0.9)', border: '1px solid rgba(192,132,252,0.3)', borderRadius: 14, padding: 10, backdropFilter: 'blur(10px)' }}>
          <div style={{ fontFamily: 'monospace', fontSize: 10, letterSpacing: 2, color: 'rgba(233,213,255,0.5)', margin: '2px 4px 8px' }}>{t.worlds.playersLabel} · {hud.players}</div>
          <PlayerRow name={`${useAuthStore.getState().profile?.username ?? t.worlds.you} (${t.worlds.you})`} color={readSpec().topColor} speaking={false} />
          {roster.map(p => <PlayerRow key={p.socketId} name={p.name} color={p.bodyColor} speaking={voice.speakingIds.has(p.socketId)} />)}
        </div>
      )}

      {/* Settings panel */}
      {panel === 'settings' && (
        <div data-hud style={{ position: 'absolute', top: 'max(62px, calc(env(safe-area-inset-top) + 50px))', right: 14, width: 'min(250px, 74vw)', background: 'rgba(12,10,24,0.9)', border: '1px solid rgba(192,132,252,0.3)', borderRadius: 14, padding: 14, backdropFilter: 'blur(10px)' }}>
          <div style={{ fontFamily: 'monospace', fontSize: 10, letterSpacing: 2, color: 'rgba(233,213,255,0.5)', marginBottom: 10 }}>{t.worlds.quality}</div>
          <div style={{ fontFamily: 'monospace', fontSize: 11, color: 'rgba(233,213,255,0.7)', marginBottom: 6 }}>{t.worlds.render}</div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {(['auto', 'high', 'low'] as const).map(m => (
              <button key={m} onPointerDown={(e) => { e.preventDefault(); setQuality(q => ({ ...q, mode: m })); }}
                style={{ flex: 1, padding: '8px 0', borderRadius: 9, fontFamily: 'monospace', fontSize: 11, background: quality.mode === m ? 'rgba(192,132,252,0.3)' : 'rgba(255,255,255,0.05)', border: `1px solid ${quality.mode === m ? 'rgba(192,132,252,0.6)' : 'rgba(255,255,255,0.12)'}`, color: '#e9d5ff', touchAction: 'none' }}>
                {m === 'auto' ? t.worlds.qAuto : m === 'high' ? t.worlds.qHigh : t.worlds.qLow}
              </button>
            ))}
          </div>
          <button onPointerDown={(e) => { e.preventDefault(); setQuality(q => ({ ...q, shadows: !q.shadows })); }}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: '#e9d5ff', fontFamily: 'monospace', fontSize: 11, touchAction: 'none' }}>
            <span>{t.worlds.shadows}</span>
            <span style={{ color: quality.shadows ? '#8effc0' : 'rgba(233,213,255,0.4)' }}>{quality.shadows ? t.worlds.on : t.worlds.off}</span>
          </button>
        </div>
      )}

      {/* Left joystick (hidden while seated, but kept for the driver) */}
      {canMove && joy.active && (
        <>
          <div data-hud style={{ position: 'absolute', left: joy.ox - JOY_R, top: joy.oy - JOY_R, width: JOY_R * 2, height: JOY_R * 2, borderRadius: '50%', border: '2px solid rgba(192,132,252,0.3)', background: 'rgba(192,132,252,0.06)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', left: joy.ox + joy.kx - 26, top: joy.oy + joy.ky - 26, width: 52, height: 52, borderRadius: '50%', background: 'rgba(192,132,252,0.32)', border: '1px solid rgba(192,132,252,0.6)', pointerEvents: 'none' }} />
        </>
      )}
      {canMove && !joy.active && showUI && (
        <div style={{ position: 'absolute', left: 44, bottom: 64, width: JOY_R * 2, height: JOY_R * 2, borderRadius: '50%', border: `2px dashed rgba(192,132,252,${hud.driving ? 0.4 : 0.2})`, pointerEvents: 'none' }} />
      )}

      {/* Chat log — recent messages, bottom-left, non-blocking */}
      {chat.length > 0 && (
        <div style={{ position: 'absolute', left: 14, bottom: chatOpen ? `${kbInset + 74}px` : 'max(158px, calc(env(safe-area-inset-bottom) + 146px))', width: 'min(300px, 64vw)', display: 'flex', flexDirection: 'column', gap: 5, pointerEvents: 'none', zIndex: 20, transition: 'bottom .18s' }}>
          {chat.slice(-6).map(m => (
            <div key={m.id} style={{ alignSelf: 'flex-start', maxWidth: '100%', background: 'rgba(12,10,24,0.6)', border: '1px solid rgba(192,132,252,0.2)', borderRadius: 12, padding: '5px 10px', backdropFilter: 'blur(4px)' }}>
              <span style={{ fontFamily: '"Space Grotesk",monospace', fontWeight: 700, fontSize: 11, color: m.socketId === mySocketId.current ? '#8effc0' : '#c9a6ff' }}>{m.name}: </span>
              <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#f3e9ff', wordBreak: 'break-word' }}>{m.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Chat input bar (floats above the keyboard) */}
      {chatOpen && (
        <div data-hud style={{ position: 'absolute', left: 0, right: 0, bottom: `${kbInset + 12}px`, display: 'flex', justifyContent: 'center', padding: '0 14px', zIndex: 46, transition: 'bottom .12s' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 'min(440px, 94vw)', background: 'rgba(12,10,24,0.92)', border: '1px solid rgba(192,132,252,0.4)', borderRadius: 24, padding: 6, backdropFilter: 'blur(12px)', boxShadow: '0 6px 24px rgba(0,0,0,0.4)' }}>
            <input ref={chatInputRef} value={chatInput} onChange={e => setChatInput(e.target.value)}
              onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); sendChat(); } }}
              placeholder={t.worlds.chatPlaceholder} maxLength={300} enterKeyHint="send" autoComplete="off"
              style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', outline: 'none', color: '#f3e9ff', fontFamily: 'monospace', fontSize: 16, padding: '8px 12px' }} />
            <button data-hud onPointerDown={e => { e.preventDefault(); sendChat(); chatInputRef.current?.focus(); }}
              style={{ width: 42, height: 42, flexShrink: 0, borderRadius: '50%', border: 'none', background: 'linear-gradient(135deg,#7c3aed,#c026d3)', color: '#fff', fontSize: 16 }}>➤</button>
            <button data-hud onPointerDown={e => { e.preventDefault(); setChatOpen(false); chatInputRef.current?.blur(); }}
              style={{ width: 42, height: 42, flexShrink: 0, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#e9d5ff', fontSize: 14 }}>✕</button>
          </div>
        </div>
      )}

      {/* Right controls */}
      <div style={{ position: 'absolute', right: 24, bottom: 'max(52px, env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, opacity: showUI ? 1 : 0.25, transition: 'opacity .4s' }}>
        {/* the label's own emoji wins (🚪 get out, 🏎️ drive, 🛥️ ride) */}
        {hud.canInteract && roundBtn(/^\p{Extended_Pictographic}/u.test(hud.canInteract) ? hud.canInteract.split(' ')[0] : (hud.sitting ? '🧍' : '🪑'), () => engineRef.current?.interact(), 62, true)}
        {(hud.nearScreen || tvOn) && roundBtn(tvOn ? '📺' : '📺', () => setTvPanel(v => !v), 54, tvPanel)}
        {/* Emote wheel */}
        {emoteOpen && (
          <div data-hud style={{ position: 'absolute', right: 60, bottom: 62, display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, width: 210, background: 'rgba(12,10,24,0.75)', border: '1px solid rgba(192,132,252,0.3)', borderRadius: 22, padding: 8, backdropFilter: 'blur(8px)' }}>
            {([['👋', 'wave'], ['💃', 'dance'], ['🕺', 'disco'], ['💫', 'spin'], ['👏', 'clap'], ['❤️', 'heart'], ['😂', 'laugh']] as const).map(([e, k]) => (
              <button key={k} data-hud onPointerDown={(ev) => { ev.preventDefault(); doEmote(k); }} onContextMenu={(ev) => ev.preventDefault()}
                style={{ width: 42, height: 42, borderRadius: '50%', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(192,132,252,0.3)', fontSize: 20, touchAction: 'none' }}>{e}</button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: 12 }}>
          {roundBtn('💬', () => { setChatOpen(o => { const n = !o; if (n) setTimeout(() => chatInputRef.current?.focus(), 50); return n; }); }, 50, chatOpen)}
          {roundBtn('😀', () => setEmoteOpen(o => !o), 50, emoteOpen)}
        </div>
        {!hud.sitting && roundBtn('⤴️', () => { engineRef.current?.jump(); poke(); }, 58)}
      </div>

      {/* Interact hint */}
      {hud.canInteract && showUI && (
        <div style={{ position: 'absolute', bottom: 'max(130px, calc(env(safe-area-inset-bottom) + 118px))', right: 24, pointerEvents: 'none', fontFamily: 'monospace', fontSize: 11, letterSpacing: 1, color: 'rgba(233,213,255,0.75)', background: 'rgba(16,12,32,0.5)', borderRadius: 10, padding: '4px 10px', whiteSpace: 'nowrap' }}>
          {hud.canInteract}
        </div>
      )}

      <div style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none', fontFamily: 'monospace', fontSize: 10, color: 'rgba(233,213,255,0.22)', letterSpacing: 1, whiteSpace: 'nowrap', opacity: showUI ? 1 : 0, transition: 'opacity .4s' }}>
        {t.worlds.desktopHint}
      </div>
    </div>,
    document.body,
  );
}
