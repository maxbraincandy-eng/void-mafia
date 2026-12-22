import { OwnerPrivateRooms } from '@/components/owner/OwnerPrivateRooms';
import { rememberStealth } from '@/lib/stealthPref';
import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { socket } from '@/lib/socket';
import { useVerifiedStore } from '@/store/verifiedStore';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import {
  Report, ModLog, PlayerProfilePublic, Phase,
  ModPlayerDetail, LiveRoomInfo, DashboardStats, ModNote, ModeratorLevel, WarnCategory,
  BannedPlayerEntry,
} from '@/types/index';
import type { Res } from '@/types/index';

const WARN_CATEGORIES: { value: WarnCategory; label: string }[] = [
  { value: 'offensive_language',        label: 'Offensive Language' },
  { value: 'voice_abuse',               label: 'Voice Abuse' },
  { value: 'spam',                      label: 'Spam' },
  { value: 'game_sabotage',             label: 'Game Sabotage' },
  { value: 'harassment',                label: 'Harassment' },
  { value: 'inappropriate_avatar_name', label: 'Inappropriate Avatar/Name' },
  { value: 'bug_abuse',                 label: 'Bug Abuse' },
  { value: 'other',                     label: 'Other' },
];
import { ModBadge } from '@/components/ui/ModBadge';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { useGameStore } from '@/store/gameStore';
import { useAuthStore } from '@/store/authStore';

// ── Permission helpers ────────────────────────────────────────────────
const MOD_RANK: Record<ModeratorLevel, number> = {
  moderator: 0, senior_moderator: 1, admin: 2, owner: 3,
};
function modRank(level: ModeratorLevel | null | undefined): number {
  if (!level) return -1;
  return MOD_RANK[level] ?? -1;
}

// ── Tab types ─────────────────────────────────────────────────────────
/** Report reasons, mirrored from server/src/services/marsReports.ts. */
const MARS_REASON: Record<string, string> = {
  alive: 'ეს ადამიანი ცოცხალია',
  not_authorised: 'შემქმნელს უფლება არ აქვს',
  false_info: 'მცდარი ინფორმაცია',
  offensive: 'შეურაცხმყოფელი',
  duplicate: 'დუბლიკატი',
  other: 'სხვა',
};

type Tab = 'dashboard' | 'rooms' | 'reports' | 'mars' | 'appeals' | 'verify' | 'players' | 'broadcast' | 'logs' | 'stealth' | 'terminal';
type ActionType = 'ban' | 'mute' | 'warn' | 'kick' | 'unban' | 'unmute' | 'terminate' | 'close_room' | 'freeze' | 'unfreeze' | 'rename' | 'system_msg' | 'force_phase';

// Ordered by how often a moderator actually reaches for them, which is not the
// order they happened to be built in. The first five are the daily work; what
// follows is occasional, and the last three are owner tools nobody opens twice
// a week.
const TABS: { id: Tab; label: string; minRank: number }[] = [
  { id: 'dashboard', label: 'Dashboard', minRank: 0 },
  { id: 'players',   label: 'Players',   minRank: 0 },
  { id: 'verify',    label: 'Verify',    minRank: 3 },  // owner only
  { id: 'rooms',     label: 'Rooms',     minRank: 0 },
  { id: 'reports',   label: 'Reports',   minRank: 0 },
  { id: 'broadcast', label: 'Broadcast', minRank: 1 },  // senior_mod+
  { id: 'appeals',   label: 'Appeals',   minRank: 0 },
  { id: 'mars',      label: 'M.A.R.S.',  minRank: 0 },
  { id: 'logs',      label: 'Logs',      minRank: 2 },  // admin+
  { id: 'stealth',   label: 'Stealth',   minRank: 3 },  // owner only
  { id: 'terminal',  label: 'Terminal',  minRank: 3 },  // owner only
];

const PHASE_COLORS: Record<string, string> = {
  lobby: 'text-white/40', role_reveal: 'text-neon-pink', night: 'text-neon-blue',
  morning: 'text-yellow-300', day: 'text-yellow-400', speech: 'text-neon-cyan',
  voting: 'text-neon-red', final_words: 'text-orange-400', game_over: 'text-white/25',
};

function fmtTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function fmtDuration(secs: number): string {
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h`;
  return `${Math.floor(secs / 86400)}d`;
}

// ── Action Modal ──────────────────────────────────────────────────────
interface ActionState {
  type: ActionType;
  targetId: string;
  targetName: string;
  roomId?: string;
}

export function ModPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addToast = useGameStore(s => s.addToast);
  const profile = useAuthStore(s => s.profile);
  const rank = modRank(profile?.moderatorLevel);
  // Convenience helpers
  const can = (minRank: number) => rank >= minRank;

  const [tab, setTab] = useState<Tab>('dashboard');
  const [loading, setLoading] = useState(false);

  // Tab data
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [rooms, setRooms] = useState<LiveRoomInfo[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [players, setPlayers] = useState<PlayerProfilePublic[]>([]);
  const [logs, setLogs] = useState<ModLog[]>([]);
  const [maintenance, setMaintenance] = useState(false);
  const [invisible, setInvisible] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [offline, setOffline] = useState(false);

  // UI state
  const [expandedRoom, setExpandedRoom] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');
  const [reportFilter, setReportFilter] = useState<'all' | 'open' | 'reviewing' | 'resolved' | 'rejected'>('open');
  const [appeals, setAppeals] = useState<any[]>([]);
  const [marsReports, setMarsReports] = useState<any[]>([]);
  const [verifiedList, setVerifiedList] = useState<any[]>([]);
  const [verifySearch, setVerifySearch] = useState('');
  const [appealBusy, setAppealBusy] = useState<string | null>(null);
  const [modStats, setModStats] = useState<any | null>(null);
  const [logFilter, setLogFilter] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [announceMsg, setAnnounceMsg] = useState('');
  const [systemMsg, setSystemMsg] = useState('');
  const [selectedRoomForMsg, setSelectedRoomForMsg] = useState<string>('');
  const [selectedPhaseRoom, setSelectedPhaseRoom] = useState<string>('');
  const [selectedPhase, setSelectedPhase] = useState<Phase>('night');

  // Player detail
  const [playerDetail, setPlayerDetail] = useState<ModPlayerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [newNote, setNewNote] = useState('');

  // Player filters
  const [playerFilterOnline, setPlayerFilterOnline] = useState(false);
  const [playerFilterSpectating, setPlayerFilterSpectating] = useState(false);
  const [playerFilterInRoom, setPlayerFilterInRoom] = useState(false);
  const [playerFilterBanned, setPlayerFilterBanned] = useState(false);
  const [playerFilterMod, setPlayerFilterMod] = useState(false);

  // Banned players list
  const [bannedPlayers, setBannedPlayers] = useState<BannedPlayerEntry[]>([]);
  const [bannedLoading, setBannedLoading] = useState(false);
  const [showBanned, setShowBanned] = useState(false);

  // Action modal
  const [action, setAction] = useState<ActionState | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionDuration, setActionDuration] = useState(3600);
  const [actionNewName, setActionNewName] = useState('');
  const [actionCategory, setActionCategory] = useState<WarnCategory>('other');

  // Confirm modal
  const [confirm, setConfirm] = useState<{ title: string; msg: string; onConfirm: () => void } | null>(null);

  // ── Data loaders ──────────────────────────────────────────────────
  const loadDashboard = useCallback(() => {
    setLoading(true);
    socket.emit('mod:get_dashboard' as any, (res: Res<DashboardStats>) => {
      setLoading(false);
      if (res.ok) setStats(res.data);
      else addToast(res.error, 'error');
    });
    socket.emit('mod:get_maintenance' as any, (res: Res<{ enabled: boolean }>) => {
      if (res.ok) setMaintenance(res.data.enabled);
    });
  }, [addToast]);

  const loadRooms = useCallback(() => {
    setLoading(true);
    socket.emit('mod:get_rooms_live' as any, (res: Res<LiveRoomInfo[]>) => {
      setLoading(false);
      if (res.ok) setRooms(res.data);
      else addToast(res.error, 'error');
    });
  }, [addToast]);

  const loadReports = useCallback(() => {
    setLoading(true);
    socket.emit('mod:get_reports' as any, (res: Res<Report[]>) => {
      setLoading(false);
      if (res.ok) setReports(res.data);
      else addToast(res.error, 'error');
    });
  }, [addToast]);

  const loadPlayers = useCallback(() => {
    setLoading(true);
    socket.emit('mod:get_players' as any, (res: Res<PlayerProfilePublic[]>) => {
      setLoading(false);
      if (res.ok) setPlayers(res.data);
      else addToast(res.error, 'error');
    });
  }, [addToast]);

  const loadBannedPlayers = useCallback(() => {
    setBannedLoading(true);
    socket.emit('mod:get_banned_players' as any, (res: Res<BannedPlayerEntry[]>) => {
      setBannedLoading(false);
      if (res.ok) setBannedPlayers(res.data);
      else addToast(res.error, 'error');
    });
  }, [addToast]);

  const doUnban = (entry: BannedPlayerEntry) => {
    socket.emit('mod:unban' as any, { targetProfileId: entry.profileId }, (res: Res<null>) => {
      if (res.ok) {
        addToast(`${entry.username} unbanned`, 'success');
        loadBannedPlayers();
      } else addToast(res.error, 'error');
    });
  };

  const loadMarsReports = () => {
    socket.emit('mars:reports' as any, { status: 'open' }, (res: Res<any[]>) => { if (res.ok) setMarsReports(res.data); });
  };

  const resolveMarsReport = (reportId: string, action: 'dismiss' | 'remove') => {
    socket.emit('mars:report_resolve' as any, { reportId, action }, (res: Res<any>) => {
      if (res.ok) loadMarsReports();
    });
  };

  const restoreMarsRecord = (subjectId: string) => {
    socket.emit('mars:record_restore' as any, { subjectId }, (res: Res<any>) => {
      if (res.ok) loadMarsReports();
    });
  };

  const loadAppeals = () => {
    socket.emit('appeal:list' as any, { status: 'open' }, (res: Res<any[]>) => { if (res.ok) setAppeals(res.data); });
    socket.emit('mod:stats' as any, (res: Res<any[]>) => { if (res.ok) setModStats(res.data); });
  };

  const loadVerified = () => {
    socket.emit('verify:list' as any, (res: Res<any[]>) => { if (res.ok) setVerifiedList(res.data); });
  };

  const setVerified = (targetProfileId: string, tier: 'vip' | null) => {
    socket.emit('verify:set' as any, { targetProfileId, tier }, (res: Res<any>) => {
      addToast(res.ok ? (tier ? 'ლურჯი ბეჯი მიენიჭა' : 'ბეჯი მოეხსნა') : res.error, res.ok ? 'success' : 'error');
      if (res.ok) {
        // Update the shared store too, so the badge changes everywhere in this
        // session without a reload.
        useVerifiedStore.getState().setLocal(targetProfileId, tier);
        loadVerified();
      }
    });
  };

  const decideAppeal = (id: string, grant: boolean) => {
    const decision = prompt(grant ? 'რას ეუბნები მოთამაშეს? (გადაწყვეტილება)' : 'რატომ უარყოფ?') ?? '';
    setAppealBusy(id);
    socket.emit('appeal:decide' as any, { appealId: id, grant, decision }, (res: Res<any>) => {
      setAppealBusy(null);
      addToast(res.ok ? (grant ? 'გასაჩივრება დაკმაყოფილდა' : 'გასაჩივრება უარყოფილია') : res.error, res.ok ? 'success' : 'error');
      if (res.ok) loadAppeals();
    });
  };

  const loadLogs = useCallback(() => {
    setLoading(true);
    socket.emit('mod:get_logs' as any, (res: Res<ModLog[]>) => {
      setLoading(false);
      if (res.ok) setLogs(res.data);
      else addToast(res.error, 'error');
    });
  }, [addToast]);

  const switchTab = (t: Tab) => {
    setTab(t);
    setPlayerDetail(null);
    setShowBanned(false);
    setPlayerFilterOnline(false);
    setPlayerFilterSpectating(false);
    if (t === 'dashboard') loadDashboard();
    else if (t === 'rooms') loadRooms();
    else if (t === 'reports') loadReports();
    else if (t === 'players') loadPlayers();
    else if (t === 'mars') loadMarsReports();
    else if (t === 'appeals') loadAppeals();
    // Verify needs BOTH: the badge list, and the player list its search runs
    // against. Loading only the first is why search came up empty — the tab
    // was searching an array nothing had filled.
    else if (t === 'verify') { loadVerified(); loadPlayers(); }
    else if (t === 'logs') loadLogs();
    else if (t === 'stealth') loadStealth();
    else if (t === 'terminal') loadTerminal();
  };

  const loadStealth = () => {
    socket.emit('mod:get_offline' as any, (res: Res<{ enabled: boolean }>) => { if (res.ok) setOffline(res.data.enabled); });
    socket.emit('mod:get_ghost' as any, (res: Res<{ ghost: boolean; invisible: boolean }>) => {
      if (res.ok) { setGhost(res.data.ghost); setInvisible(res.data.invisible); rememberStealth(res.data); }
    });
  };
  const toggleOffline = (newVal: boolean) => {
    socket.emit('mod:set_offline' as any, { enabled: newVal }, (res: Res<{ enabled: boolean }>) => {
      if (res.ok) { setOffline(res.data.enabled); addToast(`Offline სტატუსი ${res.data.enabled ? 'ON' : 'OFF'}`, 'success'); }
      else addToast((res as any).error ?? 'Failed', 'error');
    });
  };
  const toggleInvisible = (newVal: boolean) => {
    socket.emit('mod:set_invisible' as any, { enabled: newVal }, (res: Res<{ enabled: boolean }>) => {
      if (res.ok) { setInvisible(res.data.enabled); rememberStealth({ invisible: res.data.enabled, ghost: ghost && res.data.enabled }); addToast(`Invisible Mode ${res.data.enabled ? 'ON' : 'OFF'}`, 'success'); }
      else addToast((res as any).error ?? 'Failed', 'error');
    });
  };
  const toggleGhost = (newVal: boolean) => {
    socket.emit('mod:set_ghost' as any, { enabled: newVal }, (res: Res<{ ghost: boolean; invisible: boolean }>) => {
      if (res.ok) { setGhost(res.data.ghost); setInvisible(res.data.invisible); rememberStealth(res.data); addToast(`Ghost Mode ${res.data.ghost ? 'ON' : 'OFF'}`, 'success'); }
      else addToast((res as any).error ?? 'Failed', 'error');
    });
  };

  // ── Void Terminal (owner console) — maps to existing handlers only ──
  const [termLines, setTermLines] = useState<{ kind: 'in' | 'out' | 'err' | 'sys'; text: string }[]>([]);
  const [termInput, setTermInput] = useState('');
  const termPlayersRef = useRef<PlayerProfilePublic[]>([]);
  const termScrollRef = useRef<HTMLDivElement>(null);
  const tprint = (text: string, kind: 'out' | 'err' | 'sys' = 'out') => setTermLines(l => [...l.slice(-200), { kind, text }]);
  useEffect(() => { const el = termScrollRef.current; if (el) el.scrollTop = el.scrollHeight; }, [termLines]);

  const loadTerminal = () => {
    socket.emit('mod:get_players' as any, (res: Res<PlayerProfilePublic[]>) => { if (res.ok) termPlayersRef.current = res.data; });
    if (termLines.length === 0) {
      tprint('VOID OS // owner console', 'sys');
      tprint('type `help` for commands', 'sys');
    }
  };
  const resolveTarget = (token: string): PlayerProfilePublic | null => {
    if (!token) return null;
    const list = termPlayersRef.current;
    if (/^\d+$/.test(token)) return list.find(p => p.publicId === Number(token)) ?? null;
    const lc = token.toLowerCase();
    return list.find(p => p.username.toLowerCase() === lc) ?? null;
  };
  const runCommand = (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    setTermLines(l => [...l.slice(-200), { kind: 'in', text: `> ${line}` }]);
    const parts = line.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const emit = (ev: string, arg: any, okMsg: (d: any) => string) =>
      socket.emit(ev as any, arg, (res: Res<any>) => res.ok ? tprint(okMsg(res.data)) : tprint(res.error ?? 'error', 'err'));
    const onoff = (v: string) => v === 'on' || v === 'true' || v === '1';
    const needTarget = (tok: string): PlayerProfilePublic | null => {
      const t = resolveTarget(tok);
      if (!t) tprint(`player not found: ${tok}`, 'err');
      return t;
    };
    switch (cmd) {
      case 'help':
        tprint('commands:', 'sys');
        ['help', 'online', 'analytics', 'announce <banner|popup> <msg>', 'maintenance <on|off>',
         'invisible <on|off>', 'ghost <on|off>', 'inspect <id|name>', 'warn <id|name> <reason>',
         'kick <id|name> [reason]', 'ban <id|name> <minutes> <reason>', 'givecoins <id|name> <amount>', 'clear']
          .forEach(c => tprint('  ' + c));
        break;
      case 'clear': setTermLines([]); break;
      case 'online':
      case 'analytics':
        socket.emit('mod:get_dashboard' as any, (res: Res<DashboardStats>) => {
          if (!res.ok) { tprint(res.error ?? 'error', 'err'); return; }
          const d = res.data;
          if (cmd === 'online') tprint(`online: ${d.onlinePlayers} · peak: ${d.peakOnline ?? 0} · in-voice: ${d.voiceUsers ?? 0}`);
          else tprint(`online ${d.onlinePlayers} | peak ${d.peakOnline ?? 0} | rooms ${d.activeRooms} | spectating ${d.spectatingPlayers} | voice ${d.voiceUsers ?? 0} | new today ${d.newUsersToday ?? 0} | avg match ${d.avgMatchSeconds ? fmtDuration(d.avgMatchSeconds) : '—'} | open reports ${d.openReports} | bans24h ${d.recentBans}`);
        });
        break;
      case 'announce': {
        const style = parts[1] === 'popup' ? 'popup' : 'banner';
        const msg = parts.slice(2).join(' ');
        if (!msg) { tprint('usage: announce <banner|popup> <message>', 'err'); break; }
        emit('mod:announce', { message: msg, style }, () => `announced (${style}) to all users`);
        break;
      }
      case 'maintenance':
        emit('mod:toggle_maintenance', { enabled: onoff(parts[1]) }, (d) => `maintenance ${d.enabled ? 'ON' : 'OFF'}`);
        break;
      case 'invisible':
        emit('mod:set_invisible', { enabled: onoff(parts[1]) }, (d) => { rememberStealth({ invisible: !!d.enabled, ghost: ghost && !!d.enabled }); return `invisible ${d.enabled ? 'ON' : 'OFF'}`; });
        break;
      case 'ghost':
        emit('mod:set_ghost', { enabled: onoff(parts[1]) }, (d) => { rememberStealth({ invisible: !!d.invisible, ghost: !!d.ghost }); return `ghost ${d.ghost ? 'ON' : 'OFF'} (invisible ${d.invisible ? 'ON' : 'OFF'})`; });
        break;
      case 'inspect': {
        const t = needTarget(parts[1]); if (!t) break;
        socket.emit('mod:get_player_detail' as any, { targetProfileId: t.id }, (res: Res<ModPlayerDetail>) => {
          if (!res.ok) { tprint(res.error ?? 'error', 'err'); return; }
          const d = res.data;
          tprint(`#${d.profile.publicId} ${d.profile.username} · L${d.profile.level} · games ${d.profile.stats.gamesPlayed} W${d.profile.stats.wins} · reports ${d.reportCount} · warns ${d.warnings.length}${d.ban ? ' · BANNED' : ''}${d.mute ? ' · MUTED' : ''}${d.accountFrozen ? ' · FROZEN' : ''}`);
        });
        break;
      }
      case 'warn': {
        const t = needTarget(parts[1]); if (!t) break;
        const reason = parts.slice(2).join(' ') || 'Console warning';
        emit('mod:warn', { targetProfileId: t.id, reason, category: 'other' }, () => `warned ${t.username}`);
        break;
      }
      case 'kick': {
        const t = needTarget(parts[1]); if (!t) break;
        emit('mod:kick_player', { targetProfileId: t.id, reason: parts.slice(2).join(' ') || 'Console kick' }, () => `kicked ${t.username}`);
        break;
      }
      case 'ban': {
        const t = needTarget(parts[1]); if (!t) break;
        const mins = Number(parts[2]);
        if (!mins || mins <= 0) { tprint('usage: ban <id|name> <minutes> <reason>', 'err'); break; }
        emit('mod:ban', { targetProfileId: t.id, duration: mins * 60, reason: parts.slice(3).join(' ') || 'Console ban' }, () => `banned ${t.username} for ${mins}m`);
        break;
      }
      case 'givecoins': {
        const t = needTarget(parts[1]); if (!t) break;
        const amt = Number(parts[2]);
        if (!amt) { tprint('usage: givecoins <id|name> <amount>', 'err'); break; }
        emit('owner:coins_grant', { targetProfileId: t.id, amount: amt, description: 'Owner console grant' }, (d) => `gave ${amt} coins to ${t.username} (balance ${d.newBalance})`);
        break;
      }
      default:
        tprint(`unknown command: ${cmd} — try \`help\``, 'err');
    }
  };

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  // Owner: load stealth state on open so the indicators are accurate.
  useEffect(() => {
    if (rank >= 3) socket.emit('mod:get_ghost' as any, (res: Res<{ ghost: boolean; invisible: boolean }>) => { if (res.ok) { setGhost(res.data.ghost); setInvisible(res.data.invisible); } });
  }, [rank]);

  // Auto-refresh rooms tab
  useEffect(() => {
    if (tab !== 'rooms') return;
    const id = setInterval(loadRooms, 8000);
  return () => clearInterval(id);
  }, [tab, loadRooms]);

  // ── Actions ───────────────────────────────────────────────────────
  const openAction = (type: ActionType, targetId: string, targetName: string, roomId?: string, duration?: number) => {
    setAction({ type, targetId, targetName, roomId });
    setActionReason('');
    setActionNewName('');
    setActionCategory('other');
    if (duration !== undefined) setActionDuration(duration);
  };
  const closeAction = () => setAction(null);

  const doAction = () => {
    if (!action) return;
    const { type, targetId, targetName, roomId } = action;

    const onOk = (label: string) => (res: Res<any>) => {
      if (res.ok) {
        addToast(`${label} — ${targetName}`, 'success');
        closeAction();
        if (tab === 'players' && playerDetail) openPlayerDetail(targetId);
        if (tab === 'rooms') loadRooms();
        if (tab === 'reports') loadReports();
        if (tab === 'mars') loadMarsReports();
        if (tab === 'appeals') loadAppeals();
        if (tab === 'verify') loadVerified();
      } else {
        addToast(res.error, 'error');
      }
    };

    if (type === 'ban') {
      if (!actionReason.trim()) { addToast('Reason required', 'error'); return; }
      socket.emit('mod:ban' as any, { targetProfileId: targetId, reason: actionReason, duration: actionDuration }, onOk('Banned'));
    } else if (type === 'mute') {
      if (!actionReason.trim()) { addToast('Reason required', 'error'); return; }
      socket.emit('mod:mute' as any, { targetProfileId: targetId, reason: actionReason, duration: actionDuration }, onOk('Muted'));
    } else if (type === 'warn') {
      if (!actionReason.trim()) { addToast('Reason required', 'error'); return; }
      socket.emit('mod:warn' as any, { targetProfileId: targetId, reason: actionReason, category: actionCategory }, onOk('Warned'));
    } else if (type === 'kick') {
      if (!actionReason.trim()) { addToast('Reason required', 'error'); return; }
      if (roomId) {
        socket.emit('mod:kick_from_room' as any, { targetProfileId: targetId, roomId, reason: actionReason }, onOk('Kicked'));
      } else {
        socket.emit('mod:kick_player' as any, { targetProfileId: targetId, reason: actionReason }, onOk('Kicked'));
      }
    } else if (type === 'unban') {
      socket.emit('mod:unban' as any, { targetProfileId: targetId }, onOk('Unbanned'));
    } else if (type === 'unmute') {
      socket.emit('mod:unmute' as any, { targetProfileId: targetId }, onOk('Unmuted'));
    } else if (type === 'terminate') {
      socket.emit('mod:terminate_game' as any, { roomId: targetId, reason: actionReason || 'Rule violation' }, onOk('Terminated'));
    } else if (type === 'close_room') {
      socket.emit('mod:close_room' as any, { roomId: targetId, reason: actionReason || 'Closed by moderator' }, onOk('Room closed'));
    } else if (type === 'freeze') {
      if (!actionReason.trim()) { addToast('Reason required', 'error'); return; }
      socket.emit('mod:freeze_account' as any, { targetProfileId: targetId, reason: actionReason }, onOk('Account frozen'));
    } else if (type === 'unfreeze') {
      socket.emit('mod:unfreeze_account' as any, { targetProfileId: targetId }, onOk('Account unfrozen'));
    } else if (type === 'rename') {
      if (!actionNewName.trim()) { addToast('New name required', 'error'); return; }
      socket.emit('mod:rename_player' as any, { targetProfileId: targetId, newName: actionNewName, reason: actionReason }, onOk('Renamed'));
    } else if (type === 'system_msg') {
      if (!actionReason.trim()) { addToast('Message required', 'error'); return; }
      socket.emit('mod:system_message' as any, { roomId: targetId, message: actionReason }, onOk('Message sent'));
    } else if (type === 'force_phase') {
      socket.emit('mod:force_phase' as any, { roomId: targetId, phase: actionReason as Phase }, (res: Res<null>) => {
        if (res.ok) { addToast(`Phase set to ${actionReason}`, 'success'); closeAction(); loadRooms(); }
        else addToast(res.error, 'error');
      });
    }
  };

  // ── Player Detail ─────────────────────────────────────────────────
  const openPlayerDetail = (profileId: string) => {
    setDetailLoading(true);
    setPlayerDetail(null);
    socket.emit('mod:get_player_detail' as any, { targetProfileId: profileId }, (res: Res<ModPlayerDetail>) => {
      setDetailLoading(false);
      if (res.ok) setPlayerDetail(res.data);
      else addToast(res.error, 'error');
    });
  };

  const submitNote = (targetId: string) => {
    if (!newNote.trim()) return;
    socket.emit('mod:add_note' as any, { targetProfileId: targetId, note: newNote }, (res: Res<null>) => {
      if (res.ok) {
        addToast('Note added', 'success');
        setNewNote('');
        openPlayerDetail(targetId);
      } else addToast(res.error, 'error');
    });
  };

  // ── Report Actions ─────────────────────────────────────────────────
  const resolveReport = (reportId: string, status: 'resolved' | 'rejected') => {
    socket.emit('mod:resolve_report' as any, { reportId, status, notes: '' }, (res: Res<null>) => {
      if (res.ok) { addToast(status === 'resolved' ? 'Report resolved' : 'Report rejected', 'success'); loadReports(); }
      else addToast(res.error, 'error');
    });
  };

  const assignReport = (reportId: string) => {
    socket.emit('mod:assign_report' as any, { reportId, modId: '' }, (res: Res<null>) => {
      if (res.ok) { addToast('Assigned to you', 'success'); loadReports(); }
      else addToast(res.error, 'error');
    });
  };

  // ── Broadcast ─────────────────────────────────────────────────────
  const sendBroadcast = () => {
    if (!broadcastMsg.trim()) { addToast('Message required', 'error'); return; }
    setConfirm({
      title: 'Send Broadcast',
      msg: `Send to all active rooms: "${broadcastMsg}"?`,
      onConfirm: () => {
        setConfirm(null);
        socket.emit('mod:broadcast' as any, { message: broadcastMsg }, (res: Res<null>) => {
          if (res.ok) { addToast('Broadcast sent', 'success'); setBroadcastMsg(''); }
          else addToast(res.error, 'error');
        });
      },
    });
  };

  const sendAnnounce = (style: 'banner' | 'popup') => {
    if (!announceMsg.trim()) { addToast('Message required', 'error'); return; }
    setConfirm({
      title: `Global ${style === 'popup' ? 'Popup' : 'Banner'}`,
      msg: `Send a ${style} to EVERY connected user: "${announceMsg}"?`,
      onConfirm: () => {
        setConfirm(null);
        socket.emit('mod:announce' as any, { message: announceMsg, style }, (res: Res<null>) => {
          if (res.ok) { addToast(`${style === 'popup' ? 'Popup' : 'Banner'} sent to all users`, 'success'); setAnnounceMsg(''); }
          else addToast(res.error, 'error');
        });
      },
    });
  };

  const toggleMaintenance = (newVal: boolean) => {
    setConfirm({
      title: newVal ? 'Enable Maintenance Mode' : 'Disable Maintenance Mode',
      msg: newVal
        ? 'Non-moderators will not be able to create or join rooms.'
        : 'All players will be able to join rooms again.',
      onConfirm: () => {
        setConfirm(null);
        socket.emit('mod:toggle_maintenance' as any, { enabled: newVal }, (res: Res<{ enabled: boolean }>) => {
          if (res.ok) { setMaintenance(res.data.enabled); addToast(`Maintenance mode ${res.data.enabled ? 'enabled' : 'disabled'}`, 'success'); }
          else addToast(res.error, 'error');
        });
      },
    });
  };

  // ── Filtered data ─────────────────────────────────────────────────
  const filteredReports = reports.filter(r => reportFilter === 'all' || r.status === reportFilter);
  const filteredPlayers = players.filter(p => {
    const q = playerSearch.trim().toLowerCase().replace(/^#/, '').replace(/^vm-/i, '');
    if (q) {
      const fcNorm = (p.friendCode ?? '').toLowerCase().replace(/^vm-/i, '');
      if (!p.username.toLowerCase().includes(q) && !p.id.toLowerCase().includes(q) && !(p.publicId != null && String(p.publicId).includes(q)) && !fcNorm.includes(q)) return false;
    }
    if (playerFilterMod && !p.isModerator) return false;
    if (playerFilterOnline && !p.isOnline) return false;
    if (playerFilterSpectating && p.playerStatus !== 'spectating') return false;
    return true;
  });
  const filteredLogs = logs.filter(l => !logFilter || l.actionType.includes(logFilter) || l.targetName.toLowerCase().includes(logFilter.toLowerCase()) || l.moderatorName.toLowerCase().includes(logFilter.toLowerCase()));

  const statusColor: Record<string, string> = {
    open: 'text-neon-red', reviewing: 'text-neon-pink', resolved: 'text-neon-green', rejected: 'text-white/25',
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="mod-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[250]"
            style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(3px)' }}
            onClick={onClose}
          />
          <motion.div
            key="mod-panel"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 280, mass: 0.85 }}
            className="fixed top-0 right-0 bottom-0 z-[251] w-full max-w-sm flex flex-col"
            style={{
              background: 'rgba(4,1,14,0.88)',
              backdropFilter: 'blur(28px) saturate(1.3)',
              WebkitBackdropFilter: 'blur(28px) saturate(1.3)',
              borderLeft: '1px solid rgba(0,229,255,0.1)',
              boxShadow: '-8px 0 40px rgba(0,0,0,0.5)',
            }}
          >
            {/* Header */}
            <div
              className="flex-shrink-0 flex items-center justify-between px-4 pb-3"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', paddingTop: 'max(24px, env(safe-area-inset-top))' }}
            >
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-lg font-bold text-neon-green tracking-widest">MOD CONTROL</h1>
                  <ModBadge level={profile?.moderatorLevel ?? 'moderator'} size="sm" />
                  {ghost ? (
                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-neon-cyan/40 bg-neon-cyan/10 font-mono text-[9px] font-bold tracking-widest text-neon-cyan">
                      <span className="w-1 h-1 rounded-full bg-neon-cyan animate-pulse" />GHOST
                    </span>
                  ) : invisible && (
                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-neon-purple/40 bg-neon-purple/10 font-mono text-[9px] font-bold tracking-widest text-neon-purple">
                      <span className="w-1 h-1 rounded-full bg-neon-purple animate-pulse" />INVISIBLE
                    </span>
                  )}
                </div>
                {maintenance && (
                  <span className="text-[11px] font-mono text-orange-400 animate-pulse">⚠ Maintenance mode</span>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-white/30 hover:text-white transition-all"
                style={{ border: '1px solid rgba(255,255,255,0.08)' }}
              >
                ✕
              </button>
            </div>

            {/* Tabs */}
            <div className="flex-shrink-0 flex gap-1 px-3 pt-3 pb-2 overflow-x-auto no-scrollbar"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
              {TABS.filter(t => can(t.minRank)).map(t => (
                <button key={t.id} onClick={() => switchTab(t.id)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-xl font-mono text-xs transition-all whitespace-nowrap border ${
                    tab === t.id
                      ? 'text-neon-green border-neon-green/30'
                      : 'text-white/25 hover:text-white/50 border-transparent'
                  }`}
                  style={tab === t.id ? { background: 'rgba(0,229,100,0.08)' } : {}}>
                  {t.label}
                </button>
              ))}
            </div>

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-10 pt-4 space-y-4">
              {loading && (
                <div className="text-center py-8">
                  <div className="w-6 h-6 border-2 border-neon-green border-t-transparent rounded-full animate-spin mx-auto" />
                </div>
              )}

        {/* ── Dashboard ─────────────────────────────────────────── */}
        {!loading && tab === 'dashboard' && (
          <div className="space-y-4">
            {stats ? (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Online', value: stats.onlinePlayers, color: 'text-neon-green', onClick: () => { switchTab('players'); setPlayerFilterOnline(true); } },
                  { label: 'Spectating', value: stats.spectatingPlayers, color: 'text-yellow-400', onClick: () => { switchTab('players'); setPlayerFilterSpectating(true); } },
                  { label: 'Active Rooms', value: stats.activeRooms, color: 'text-neon-cyan' },
                  { label: 'Open Reports', value: stats.openReports, color: stats.openReports > 0 ? 'text-neon-red' : 'text-white/40' },
                  { label: 'Bans (24h)', value: stats.recentBans, color: 'text-neon-pink' },
                  { label: 'Peak Online', value: stats.peakOnline ?? 0, color: 'text-neon-green/80' },
                  { label: 'New Today', value: stats.newUsersToday ?? 0, color: 'text-neon-cyan/80' },
                  { label: 'In Voice', value: stats.voiceUsers ?? 0, color: 'text-yellow-300' },
                  { label: 'Avg Match', value: stats.avgMatchSeconds ? fmtDuration(stats.avgMatchSeconds) : '—', color: 'text-white/60' },
                ].map(s => (
                  <div key={s.label} onClick={s.onClick}
                    className={`glass-panel border border-white/5 rounded-xl p-4 text-center ${s.onClick ? 'cursor-pointer hover:border-white/15 active:bg-white/5 transition-all' : ''}`}>
                    <p className={`font-display text-3xl font-bold ${s.color}`}>{s.value}</p>
                    <p className="text-white/30 font-mono text-xs mt-1">{s.label}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-white/25 font-mono text-sm text-center py-8">Loading stats…</p>
            )}
            <div className="flex gap-2">
              <button onClick={loadDashboard} className="flex-1 py-2 border border-neon-green/20 text-neon-green/60 font-mono text-xs rounded-xl hover:text-neon-green hover:border-neon-green/40 transition-all">
                Refresh
              </button>
            </div>
          </div>
        )}

        {/* ── Rooms ─────────────────────────────────────────────── */}
        {tab === 'rooms' && !loading && (
          <div className="space-y-2">
            <div className="flex items-center justify-between mb-2">
              <p className="text-white/30 font-mono text-xs">{rooms.length} active room{rooms.length !== 1 ? 's' : ''}</p>
              <button onClick={loadRooms} className="text-neon-green/50 font-mono text-xs hover:text-neon-green transition-all">↻ Refresh</button>
            </div>
            {rooms.length === 0 && <p className="text-white/25 font-mono text-sm text-center py-8">No active rooms</p>}
            {rooms.map(r => (
              <motion.div key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="glass-panel border border-white/5 rounded-xl overflow-hidden">
                {/* Room header */}
                <div className="p-3 flex items-center gap-2" onClick={() => setExpandedRoom(expandedRoom === r.id ? null : r.id)}>
                  <div className="flex-1 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-neon-cyan text-sm font-bold">{r.code}</span>
                      {/* Which game this table is. Without it a hosted room and
                          a classic one look identical, and the controls below
                          differ. */}
                      {r.kind === 'hosted' && (
                        <span className="text-[12px] font-mono text-neon-pink border border-neon-pink/40 rounded px-1">🎬 HOST</span>
                      )}
                      {r.isPrivate && <span className="text-[12px] font-mono text-white/30 border border-white/10 rounded px-1">PVT</span>}
                      {r.isPaused && <span className="text-[12px] font-mono text-yellow-400 border border-yellow-400/30 rounded px-1">PAUSED</span>}
                      <span className={`text-xs font-mono ${PHASE_COLORS[r.phase] ?? 'text-white/40'}`}>{r.phase}</span>
                    </div>
                    <p className="text-white/25 font-mono text-xs">{r.playerCount}p · Day {r.day} · Host: {r.hostName}</p>
                  </div>
                  <span className="text-white/20 text-xs">{expandedRoom === r.id ? '▲' : '▼'}</span>
                </div>

                {/* Room actions */}
                <div className="px-3 pb-2 flex flex-wrap gap-1">
                  {r.kind === 'classic' && r.phase !== 'lobby' && r.phase !== 'game_over' && (
                    <>
                      {r.isPaused ? (
                        <button onClick={() => {
                          socket.emit('mod:resume_timer' as any, { roomId: r.id }, (res: Res<null>) => {
                            if (res.ok) { addToast('Timer resumed', 'success'); loadRooms(); } else addToast(res.error, 'error');
                          });
                        }} className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-neon-green/30 text-neon-green hover:bg-neon-green/10 transition-all">
                          ▶ Resume
                        </button>
                      ) : (
                        <button onClick={() => {
                          socket.emit('mod:pause_timer' as any, { roomId: r.id }, (res: Res<null>) => {
                            if (res.ok) { addToast('Timer paused', 'success'); loadRooms(); } else addToast(res.error, 'error');
                          });
                        }} className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10 transition-all">
                          ⏸ Pause
                        </button>
                      )}
                      {can(2) && (
                        <button onClick={() => openAction('terminate', r.id, `Room ${r.code}`)}
                          className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-neon-red/30 text-neon-red hover:bg-neon-red/10 transition-all">
                          Terminate
                        </button>
                      )}
                      <button onClick={() => openAction('system_msg', r.id, `Room ${r.code}`)}
                        className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-neon-cyan/30 text-neon-cyan hover:bg-neon-cyan/10 transition-all">
                        Msg
                      </button>
                      {can(2) && (
                        <button onClick={() => { openAction('force_phase', r.id, `Room ${r.code}`); setActionReason('night'); }}
                          className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-neon-pink/30 text-neon-pink hover:bg-neon-pink/10 transition-all">
                          Phase
                        </button>
                      )}
                      <button onClick={() => {
                        socket.emit('mod:voice_mute_room' as any, { roomId: r.id, reason: 'Muted by moderator' }, (res: Res<null>) => {
                          if (res.ok) addToast('Voice muted', 'success'); else addToast(res.error, 'error');
                        });
                      }} className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-white/10 text-white/30 hover:text-white/60 transition-all">
                        🔇 Voice
                      </button>
                    </>
                  )}
                  {/*
                    A hosted table is run by a person, not by the engine: there
                    is no timer to pause and no phase to force, because the host
                    is both. Closing it still works — it dissolves the table.
                  */}
                  {r.kind === 'hosted' && (
                    <span className="px-2 py-1 text-[12px] font-mono text-white/25">ჰოსტი მართავს</span>
                  )}
                  {can(2) && (
                    <button onClick={() => openAction('close_room', r.id, `Room ${r.code}`)}
                      className="px-2 py-1 text-[12px] font-mono uppercase rounded-lg border border-neon-red/40 text-neon-red hover:bg-neon-red/15 transition-all">
                      🗑 Close
                    </button>
                  )}
                </div>

                {/* Expanded player list */}
                <AnimatePresence>
                  {expandedRoom === r.id && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                      className="border-t border-white/5 overflow-hidden">
                      <div className="p-3 space-y-1.5 max-h-64 overflow-y-auto">
                        {r.players.length === 0 && <p className="text-white/25 font-mono text-xs text-center">No players</p>}
                        {r.players.map(p => (
                          <div key={p.id} className="flex items-center gap-2 py-0.5">
                            <span className={`text-xs font-mono flex-1 truncate ${p.isAlive ? 'text-white/70' : 'text-white/25 line-through'}`}>
                              {p.seat}. {p.name}
                            </span>
                            {!p.isConnected && <span className="text-[12px] font-mono text-white/20">off</span>}
                            {p.profileId && (
                              <>
                                <button onClick={() => openAction('warn', p.profileId!, p.name, r.id)}
                                  className="px-1.5 py-0.5 text-[12px] font-mono text-yellow-400/60 border border-yellow-400/20 rounded hover:bg-yellow-400/10 transition-all">
                                  W
                                </button>
                                <button onClick={() => openAction('kick', p.profileId!, p.name, r.id)}
                                  className="px-1.5 py-0.5 text-[12px] font-mono text-orange-400/60 border border-orange-400/20 rounded hover:bg-orange-400/10 transition-all">
                                  K
                                </button>
                                {can(1) && (
                                  <button onClick={() => openAction('ban', p.profileId!, p.name, r.id)}
                                    className="px-1.5 py-0.5 text-[12px] font-mono text-neon-red/60 border border-neon-red/20 rounded hover:bg-neon-red/10 transition-all">
                                    B
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </div>
        )}

        {/* ── Reports ───────────────────────────────────────────── */}
        {tab === 'reports' && !loading && (
          <div className="space-y-3">
            {/* Filter tabs */}
            <div className="flex gap-1 flex-wrap">
              {([
                { key: 'all',       label: 'All' },
                { key: 'open',      label: 'Open' },
                { key: 'reviewing', label: 'Reviewing' },
                { key: 'resolved',  label: 'Resolved' },
                { key: 'rejected',  label: 'Dismissed' },
              ] as const).map(f => (
                <button key={f.key} onClick={() => setReportFilter(f.key)}
                  className={`px-3 py-1 text-[12px] font-mono uppercase rounded-lg border transition-all ${
                    reportFilter === f.key ? 'border-neon-green/40 bg-neon-green/10 text-neon-green' : 'border-white/10 text-white/30 hover:text-white/60'
                  }`}>
                  {f.label}
                  {f.key !== 'all' && (
                    <span className="ml-1 opacity-60">
                      ({reports.filter(r => r.status === f.key).length})
                    </span>
                  )}
                </button>
              ))}
              <button onClick={loadReports} className="ml-auto text-neon-green/50 font-mono text-xs hover:text-neon-green transition-all">↻</button>
            </div>

            {filteredReports.length === 0 && <p className="text-white/25 font-mono text-sm text-center py-8">No reports</p>}
            {filteredReports.map(r => (
              <motion.div key={r.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="glass-panel border border-white/5 rounded-xl p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-mono truncate">
                      <span className="text-neon-red font-bold">{r.reportedName}</span>
                      <span className="text-white/25 mx-1.5">reported by</span>
                      <span className="text-neon-cyan/70">{r.reporterName}</span>
                    </p>
                    <p className="text-white/30 text-xs font-mono mt-0.5">
                      {r.reason.replace(/_/g, ' ')} · {new Date(r.createdAt).toLocaleDateString()}
                    </p>
                    {r.assignedModeratorId && <p className="text-neon-cyan/40 text-[12px] font-mono mt-0.5">● Assigned</p>}
                  </div>
                  <span className={`text-[12px] font-mono uppercase ml-2 flex-shrink-0 px-2 py-0.5 rounded-lg border ${
                    r.status === 'open' ? 'border-neon-red/30 text-neon-red bg-neon-red/8' :
                    r.status === 'reviewing' ? 'border-yellow-400/30 text-yellow-400 bg-yellow-400/8' :
                    r.status === 'resolved' ? 'border-neon-green/30 text-neon-green bg-neon-green/8' :
                    'border-white/10 text-white/25 bg-white/3'
                  }`}>
                    {r.status === 'rejected' ? 'dismissed' : r.status}
                  </span>
                </div>
                {r.details && <p className="text-white/40 text-xs font-mono mb-3 italic line-clamp-2">"{r.details}"</p>}

                {/* Raised by the filter, not a person — say so, because it
                    changes how much the report is worth on its own. */}
                {r.autoFlag && (
                  <p className="text-[11px] font-mono mb-2 px-2 py-1 rounded-lg inline-block"
                    style={{ background: 'rgba(251,191,36,0.12)', color: '#fbbf24', border: '1px solid rgba(251,191,36,0.3)' }}>
                    ⚙ ავტომატური ფილტრი · {r.autoFlag}
                  </p>
                )}

                {/* The transcript frozen when the report was filed. Without it
                    the room's chat is long gone by review time. */}
                {r.evidence && r.evidence.length > 0 && (
                  <details className="mb-3">
                    <summary className="text-[11px] font-mono text-neon-cyan/60 cursor-pointer select-none">
                      📄 ჩატი რეპორტის მომენტში ({r.evidence.length})
                    </summary>
                    <div className="mt-2 rounded-lg p-2 max-h-52 overflow-y-auto"
                      style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.08)' }}>
                      {r.evidence.map((line, i) => (
                        <p key={i} className="text-[11px] font-mono leading-relaxed"
                          style={{ color: line.isTarget ? '#ff8fa0' : 'rgba(255,255,255,0.45)' }}>
                          <span className="opacity-50">{new Date(line.at).toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' })}</span>
                          {' '}<b>{line.name}:</b> {line.text}
                        </p>
                      ))}
                    </div>
                  </details>
                )}
                <div className="flex gap-1 flex-wrap">
                  {/* Status progression actions */}
                  {r.status === 'open' && (
                    <button onClick={() => assignReport(r.id)}
                      className="px-2 py-1 text-[12px] font-mono text-yellow-400 border border-yellow-400/30 rounded-lg hover:bg-yellow-400/10">
                      Reviewing
                    </button>
                  )}
                  {(r.status === 'open' || r.status === 'reviewing') && can(1) && (
                    <>
                      <button onClick={() => resolveReport(r.id, 'resolved')}
                        className="px-2 py-1 text-[12px] font-mono text-neon-green border border-neon-green/30 rounded-lg hover:bg-neon-green/10">
                        Resolve
                      </button>
                      <button onClick={() => resolveReport(r.id, 'rejected')}
                        className="px-2 py-1 text-[12px] font-mono text-white/30 border border-white/10 rounded-lg hover:text-white/60">
                        Dismiss
                      </button>
                    </>
                  )}
                  {/* Player actions */}
                  <button onClick={() => openAction('warn', r.reportedPlayerId, r.reportedName)}
                    className="px-2 py-1 text-[12px] font-mono text-yellow-400/70 border border-yellow-400/20 rounded-lg hover:bg-yellow-400/10 ml-auto">
                    Warn
                  </button>
                  <button onClick={() => openAction('kick', r.reportedPlayerId, r.reportedName)}
                    className="px-2 py-1 text-[12px] font-mono text-orange-400/80 border border-orange-400/25 rounded-lg hover:bg-orange-400/10">
                    Kick
                  </button>
                  {can(1) && (
                    <button onClick={() => openAction('ban', r.reportedPlayerId, r.reportedName)}
                      className="px-2 py-1 text-[12px] font-mono text-neon-red/80 border border-neon-red/30 rounded-lg hover:bg-neon-red/10">
                      Ban
                    </button>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}

        {/* ── Players ───────────────────────────────────────────── */}
        {tab === 'mars' && !loading && (
          <div className="space-y-2">
            <p className="font-mono text-[11px] text-white/35 leading-relaxed">
              M.A.R.S. ჩანაწერები ქვეყნდება მაშინვე — გლოვაში მყოფი ოჯახი რიგში არ უნდა იდგეს.
              ორი დამოუკიდებელი „ეს ადამიანი ცოცხალია" ავტომატურად მალავს ჩანაწერს განხილვამდე.
              „წაშლა" არ შლის მონაცემებს — მხოლოდ მალავს, და აღდგენა ყოველთვის შესაძლებელია.
            </p>
            {marsReports.length === 0 && (
              <p className="font-mono text-[12px] text-white/30 py-8 text-center">ღია რეპორტები არ არის.</p>
            )}
            {marsReports.map(r => (
              <div key={r.id} className="rounded-xl p-3"
                style={{ border: '1px solid rgba(255,95,109,0.25)', background: 'rgba(255,95,109,0.05)' }}>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="font-mono text-[12px] text-white/85">{r.designation || '—'}</span>
                  <span className="font-mono text-[10px] text-white/35">#{r.code}</span>
                  {r.kind === 'memorial' && <span className="font-mono text-[10px]" style={{ color: '#7df9ff' }}>მემორიალი</span>}
                  {r.hidden && <span className="font-mono text-[10px] px-1.5 rounded" style={{ background: 'rgba(255,95,109,0.16)', color: '#ff8a94' }}>დაფარულია</span>}
                </div>
                <p className="font-mono text-[12px] mt-1" style={{ color: '#ff8a94' }}>
                  {MARS_REASON[r.reason] ?? r.reason}
                </p>
                {r.note && <p className="font-mono text-[11px] mt-1 text-white/55">{r.note}</p>}
                <p className="font-mono text-[10px] mt-1 text-white/30">
                  რეპორტი: {r.reporterName || r.reporterId} · ჩანაწერს უვლის {r.stewardName || '—'}
                </p>
                <div className="flex gap-2 mt-2">
                  <button onClick={() => resolveMarsReport(r.id, 'dismiss')}
                    className="flex-1 py-1.5 rounded-lg font-mono text-[11px]"
                    style={{ border: '1px solid rgba(57,255,106,0.35)', background: 'rgba(57,255,106,0.10)', color: '#39ff6a' }}>
                    უსაფუძვლოა
                  </button>
                  <button onClick={() => resolveMarsReport(r.id, 'remove')}
                    className="flex-1 py-1.5 rounded-lg font-mono text-[11px]"
                    style={{ border: '1px solid rgba(255,95,109,0.4)', background: 'rgba(255,95,109,0.12)', color: '#ff8a94' }}>
                    ჩანაწერის დამალვა
                  </button>
                  {r.hidden && (
                    <button onClick={() => restoreMarsRecord(r.subjectId)}
                      className="px-3 py-1.5 rounded-lg font-mono text-[11px]"
                      style={{ border: '1px solid rgba(255,255,255,0.16)', color: 'rgba(255,255,255,0.55)' }}>
                      აღდგენა
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'appeals' && !loading && (
          <div className="space-y-3">
            {/* Moderator accountability. `overturned` is the count of that
                moderator's bans later lifted on appeal — the only honest
                signal for whether someone is deciding too fast, and the real
                reason appeals are worth collecting. */}
            {modStats && modStats.length > 0 && (
              <details className="glass-panel border border-white/5 rounded-xl p-3">
                <summary className="text-[12px] font-mono text-white/50 cursor-pointer select-none">
                  📊 მოდერატორების სტატისტიკა
                </summary>
                <div className="mt-2 space-y-1">
                  {modStats.map((m: any) => (
                    <div key={m.moderatorId} className="flex items-center gap-2 text-[12px] font-mono">
                      <span className="flex-1 truncate text-white/70">{m.moderatorName}</span>
                      <span className="text-white/35">{m.actions} მოქმედება</span>
                      <span className="text-white/35">{m.bans} ბლოკი</span>
                      <span style={{ color: m.overturned > 0 ? '#f87171' : 'rgba(255,255,255,0.25)' }}>
                        {m.overturned} გაუქმდა
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {appeals.length === 0 && (
              <p className="text-center text-white/25 font-mono text-[12px] py-10">
                ღია გასაჩივრება არ არის.
              </p>
            )}

            {appeals.map((a: any) => (
              <div key={a.id} className="glass-panel border border-white/5 rounded-xl p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="min-w-0">
                    <p className="text-white text-sm font-mono truncate">
                      <span className="text-neon-cyan/80 font-bold">{a.playerName}</span>
                      <span className="text-white/25 mx-1.5">
                        {a.kind === 'ban' ? 'ასაჩივრებს ბლოკს' : 'ასაჩივრებს დადუმებას'}
                      </span>
                    </p>
                    <p className="text-white/30 text-[12px] font-mono mt-0.5">
                      {new Date(a.createdAt).toLocaleString('ka-GE')}
                    </p>
                  </div>
                </div>
                <p className="text-white/60 text-xs font-mono mb-3 whitespace-pre-wrap leading-relaxed">
                  {a.body}
                </p>
                <div className="flex gap-2">
                  <button onClick={() => decideAppeal(a.id, true)} disabled={appealBusy === a.id}
                    className="px-3 py-1.5 text-[12px] font-mono rounded-lg border border-neon-green/30 text-neon-green hover:bg-neon-green/10 disabled:opacity-40">
                    დააკმაყოფილე (შეზღუდვა მოიხსნება)
                  </button>
                  <button onClick={() => decideAppeal(a.id, false)} disabled={appealBusy === a.id}
                    className="px-3 py-1.5 text-[12px] font-mono rounded-lg border border-white/15 text-white/50 hover:bg-white/5 disabled:opacity-40">
                    უარყავი
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'verify' && !loading && (
          <div className="space-y-3">
            <p className="text-white/35 font-mono text-[12px] leading-relaxed">
              ლურჯი ბეჯი ენიჭება ხელით. ოქროსფერი მფლობელის როლიდან მოდის და აქ არ იმართება.
            </p>

            {/* Grant: search the already-loaded player list rather than adding a
                second search endpoint. */}
            <div className="glass-panel border border-white/5 rounded-xl p-3 space-y-2">
              <p className="text-[12px] font-mono uppercase tracking-wider text-white/40">ბეჯის მინიჭება</p>
              <input
                type="text" value={verifySearch} onChange={e => setVerifySearch(e.target.value)}
                placeholder="მოძებნე მომხმარებელი სახელით…"
                className="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-neon-cyan/40"
              />
              {verifySearch.trim().length >= 2 && (
                <div className="space-y-1 max-h-64 overflow-y-auto">
                  {players
                    .filter(p => p.username.toLowerCase().includes(verifySearch.trim().toLowerCase()))
                    .filter(p => !verifiedList.some(v => v.id === p.id))
                    .slice(0, 12)
                    .map(p => (
                      <div key={p.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white/[0.03]">
                        <span className="flex-1 truncate text-sm font-mono text-white/75">{p.username}</span>
                        <button onClick={() => setVerified(p.id, 'vip')}
                          className="px-2.5 py-1 text-[12px] font-mono rounded-lg border"
                          style={{ borderColor: 'rgba(90,176,255,0.4)', color: '#5ab0ff' }}>
                          ლურჯი ბეჯი
                        </button>
                      </div>
                    ))}
                  {players.filter(p => p.username.toLowerCase().includes(verifySearch.trim().toLowerCase())).length === 0 && (
                    <p className="text-white/25 font-mono text-[12px] py-2">
                      {players.length === 0 ? 'იტვირთება…' : 'ასეთი მომხმარებელი ვერ მოიძებნა.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Everyone currently badged. */}
            <div className="glass-panel border border-white/5 rounded-xl p-3 space-y-2">
              <p className="text-[12px] font-mono uppercase tracking-wider text-white/40">
                ვერიფიცირებულები ({verifiedList.length})
              </p>
              {verifiedList.length === 0 && (
                <p className="text-white/25 font-mono text-[12px] py-2">სია ცარიელია.</p>
              )}
              {verifiedList.map(v => (
                <div key={v.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white/[0.03]">
                  <VerifiedBadge size={14} tone={v.tier === 'owner' ? 'owner' : 'staff'} />
                  <span className="flex-1 truncate text-sm font-mono text-white/75">{v.username}</span>
                  <span className="text-[11px] font-mono" style={{ color: v.tier === 'owner' ? '#ffd45a' : '#5ab0ff' }}>
                    {v.tier === 'owner' ? 'მფლობელი' : 'VIP'}
                  </span>
                  {/* An owner's gold comes from their role, so there is nothing
                      here to take away. */}
                  {v.tier !== 'owner' && (
                    <button onClick={() => setVerified(v.id, null)}
                      className="px-2 py-1 text-[12px] font-mono rounded-lg border border-white/15 text-white/45 hover:bg-white/5">
                      მოხსნა
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'players' && !loading && (
          <div className="space-y-3">
            {/* Mode toggle: All players ↔ Banned */}
            <div className="flex rounded-xl overflow-hidden border border-white/8">
              <button onClick={() => { setShowBanned(false); }}
                className={`flex-1 py-2 font-mono text-xs transition-all ${!showBanned ? 'bg-neon-green/12 text-neon-green' : 'text-white/30 hover:text-white/60'}`}>
                All Players
              </button>
              <button onClick={() => { setShowBanned(true); loadBannedPlayers(); }}
                className={`flex-1 py-2 font-mono text-xs transition-all border-l border-white/8 ${showBanned ? 'bg-neon-red/12 text-neon-red' : 'text-white/30 hover:text-white/60'}`}>
                🚫 Banned
              </button>
            </div>

            {/* ── Banned players list ── */}
            {showBanned && (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-white/20 font-mono text-xs">{bannedPlayers.length} active ban{bannedPlayers.length !== 1 ? 's' : ''}</p>
                  <button onClick={loadBannedPlayers} className="text-neon-green/50 font-mono text-xs hover:text-neon-green">↻</button>
                </div>
                {bannedLoading && <div className="text-center py-6"><div className="w-5 h-5 border-2 border-neon-red border-t-transparent rounded-full animate-spin mx-auto" /></div>}
                {!bannedLoading && bannedPlayers.length === 0 && <p className="text-white/25 font-mono text-sm text-center py-8">No active bans</p>}
                {!bannedLoading && bannedPlayers.length > 0 && (
                  <div className="rounded-xl border border-neon-red/15 overflow-hidden divide-y divide-white/5">
                    {bannedPlayers.map(b => (
                      <div key={b.banId} className="px-3 py-3">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm text-neon-red/90 font-bold truncate">{b.username}</span>
                              {b.friendCode && <span className="font-mono text-[12px] text-neon-pink/50">{b.friendCode}</span>}
                              {b.publicId != null && <span className="font-mono text-[12px] text-white/25">#{b.publicId}</span>}
                            </div>
                            <p className="font-mono text-[12px] text-white/40 mt-0.5 line-clamp-1">"{b.reason}"</p>
                            <p className="font-mono text-[12px] text-white/20 mt-0.5">
                              by {b.issuedByName} · until {new Date(b.expiresAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1 flex-shrink-0">
                            <button
                              onClick={() => setConfirm({ title: `Unban ${b.username}?`, msg: `Remove the active ban on ${b.username}?`, onConfirm: () => { setConfirm(null); doUnban(b); } })}
                              className="px-3 py-1.5 text-[12px] font-mono font-bold uppercase rounded-lg border border-neon-green/30 text-neon-green bg-neon-green/8 hover:bg-neon-green/18 transition-all whitespace-nowrap">
                              ✓ Unban
                            </button>
                            <button
                              onClick={() => openPlayerDetail(b.profileId)}
                              className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-white/10 text-white/30 hover:text-white/60 transition-all whitespace-nowrap">
                              Detail
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ── All players list ── */}
            {!showBanned && (
              <>
            <input type="text" value={playerSearch} onChange={e => setPlayerSearch(e.target.value)}
              placeholder="Search by name, #ID, friend code…"
              className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono placeholder-white/25 focus:outline-none focus:border-neon-green/40" />
            <div className="flex items-center gap-2">
              <button onClick={() => setPlayerFilterOnline(!playerFilterOnline)}
                className={`px-2 py-1 text-[12px] font-mono uppercase rounded-lg border transition-all ${
                  playerFilterOnline ? 'border-neon-green/40 bg-neon-green/10 text-neon-green' : 'border-white/10 text-white/30 hover:text-white/60'
                }`}>
                Online
              </button>
              <button onClick={() => setPlayerFilterSpectating(!playerFilterSpectating)}
                className={`px-2 py-1 text-[12px] font-mono uppercase rounded-lg border transition-all ${
                  playerFilterSpectating ? 'border-yellow-400/40 bg-yellow-400/10 text-yellow-400' : 'border-white/10 text-white/30 hover:text-white/60'
                }`}>
                Spectating
              </button>
              <button onClick={() => setPlayerFilterMod(!playerFilterMod)}
                className={`px-2 py-1 text-[12px] font-mono uppercase rounded-lg border transition-all ${
                  playerFilterMod ? 'border-neon-green/40 bg-neon-green/10 text-neon-green' : 'border-white/10 text-white/30 hover:text-white/60'
                }`}>
                Mods
              </button>
              <p className="text-white/20 font-mono text-xs ml-auto">{filteredPlayers.length} players</p>
              <button onClick={loadPlayers} className="text-neon-green/50 font-mono text-xs hover:text-neon-green transition-all">↻</button>
            </div>
            {filteredPlayers.length === 0 && <p className="text-white/25 font-mono text-sm text-center py-8">No players found</p>}
            {filteredPlayers.length > 0 && (
              <div className="rounded-xl border border-white/5 overflow-hidden divide-y divide-white/5">
                {filteredPlayers.map(p => (
                  <div key={p.id}
                    className="flex items-center gap-2.5 px-3 py-2.5 hover:bg-white/5 active:bg-white/8 transition-colors cursor-pointer"
                    onClick={() => openPlayerDetail(p.id)}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                          p.playerStatus === 'spectating' ? 'bg-yellow-400' :
                          p.playerStatus === 'in_game' ? 'bg-neon-cyan' :
                          p.isOnline ? 'bg-neon-green' : 'bg-white/15'
                        }`} title={
                          p.playerStatus === 'spectating' ? 'Spectating' :
                          p.playerStatus === 'in_game' ? 'In Game' :
                          p.isOnline ? 'Online' : 'Offline'
                        } />
                        <span className={`font-mono text-sm truncate ${p.isModerator ? 'text-neon-green' : 'text-white/85'}`}>{p.username}</span>
                        {p.isModerator && <ModBadge level={p.moderatorLevel} size="sm" />}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {p.friendCode && <span className="font-mono text-[12px] text-neon-pink/50">{p.friendCode}</span>}
                        {p.publicId != null && <span className="font-mono text-[12px] text-neon-cyan/40">#{p.publicId}</span>}
                        <span className="font-mono text-[12px] text-white/20">Lv{p.level ?? 1} · G{p.stats.gamesPlayed}</span>
                      </div>
                    </div>
                    <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                      <button onClick={() => openAction('warn', p.id, p.username)}
                        className="w-7 h-7 flex items-center justify-center text-[12px] font-mono rounded-lg border border-yellow-400/20 text-yellow-400/60 hover:bg-yellow-400/10 hover:text-yellow-400 transition-all">
                        W
                      </button>
                      <button onClick={() => openAction('kick', p.id, p.username)}
                        className="w-7 h-7 flex items-center justify-center text-[12px] font-mono rounded-lg border border-orange-400/20 text-orange-400/60 hover:bg-orange-400/10 hover:text-orange-400 transition-all">
                        K
                      </button>
                      {can(1) && (
                        <button onClick={() => openAction('ban', p.id, p.username)}
                          className="w-7 h-7 flex items-center justify-center text-[12px] font-mono rounded-lg border border-neon-red/20 text-neon-red/60 hover:bg-neon-red/10 hover:text-neon-red transition-all">
                          B
                        </button>
                      )}
                    </div>
                    <span className="text-white/15 text-sm flex-shrink-0">›</span>
                  </div>
                ))}
              </div>
            )}
              </>
            )}
          </div>
        )}

        {/* ── Broadcast ─────────────────────────────────────────── */}
        {tab === 'broadcast' && (
          <div className="space-y-4">
            {/* Maintenance toggle */}
            <div className="glass-panel border border-white/5 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="font-mono text-sm text-white font-bold">Maintenance Mode</p>
                  <p className="text-white/30 font-mono text-xs">Block non-mods from joining rooms</p>
                </div>
                <button onClick={() => toggleMaintenance(!maintenance)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${maintenance ? 'bg-orange-500/50' : 'bg-white/10'}`}>
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-transform ${maintenance ? 'left-7 bg-orange-400' : 'left-1 bg-white/30'}`} />
                </button>
              </div>
              {maintenance && <p className="text-orange-400/70 font-mono text-xs">⚠ Server is in maintenance mode</p>}
            </div>

            {/* Broadcast message */}
            <div className="glass-panel border border-white/5 rounded-xl p-4 space-y-3">
              <p className="font-mono text-sm text-white font-bold">Broadcast to All Rooms</p>
              <textarea value={broadcastMsg} onChange={e => setBroadcastMsg(e.target.value)}
                placeholder="Message to all active rooms…"
                rows={3}
                className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono placeholder-white/25 focus:outline-none focus:border-neon-green/40 resize-none" />
              <button onClick={sendBroadcast} disabled={!broadcastMsg.trim()}
                className="w-full py-2 border border-neon-green/30 bg-neon-green/10 text-neon-green font-mono text-sm rounded-xl hover:bg-neon-green/20 disabled:opacity-40 transition-all">
                Send Broadcast
              </button>
            </div>

            {/* Global announcement to EVERY user */}
            <div className="glass-panel border border-white/5 rounded-xl p-4 space-y-3">
              <div>
                <p className="font-mono text-sm text-white font-bold">📢 Global Announcement</p>
                <p className="text-white/30 font-mono text-xs">Shown to every connected user (in any screen)</p>
              </div>
              <textarea value={announceMsg} onChange={e => setAnnounceMsg(e.target.value)}
                placeholder="Announcement to all users…"
                rows={3}
                className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono placeholder-white/25 focus:outline-none focus:border-neon-purple/40 resize-none" />
              <div className="flex gap-2">
                <button onClick={() => sendAnnounce('banner')} disabled={!announceMsg.trim()}
                  className="flex-1 py-2 border border-neon-purple/30 bg-neon-purple/10 text-neon-purple font-mono text-sm rounded-xl hover:bg-neon-purple/20 disabled:opacity-40 transition-all">
                  Banner
                </button>
                <button onClick={() => sendAnnounce('popup')} disabled={!announceMsg.trim()}
                  className="flex-1 py-2 border border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan font-mono text-sm rounded-xl hover:bg-neon-cyan/20 disabled:opacity-40 transition-all">
                  Popup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Logs ──────────────────────────────────────────────── */}
        {tab === 'logs' && !loading && (
          <div className="space-y-3">
            <div className="flex gap-2 items-center">
              <input type="text" value={logFilter} onChange={e => setLogFilter(e.target.value)}
                placeholder="Filter by action, mod, player…"
                className="flex-1 bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono placeholder-white/25 focus:outline-none focus:border-neon-green/40" />
              <button onClick={loadLogs} className="text-neon-green/50 font-mono text-xs hover:text-neon-green transition-all px-2">↻</button>
            </div>
            {filteredLogs.length === 0 && <p className="text-white/25 font-mono text-sm text-center py-8">No logs</p>}
            {filteredLogs.map(l => (
              <div key={l.id} className="glass-panel border border-white/5 rounded-xl p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-mono font-bold uppercase ${
                    l.actionType === 'ban' ? 'text-neon-red' : l.actionType === 'mute' ? 'text-neon-pink'
                    : l.actionType === 'warn' ? 'text-yellow-400' : l.actionType === 'freeze' ? 'text-orange-400'
                    : l.actionType === 'rename' ? 'text-neon-cyan' : 'text-neon-green'
                  }`}>{l.actionType.replace(/_/g, ' ')}</span>
                  <span className="text-white/20 text-[12px] font-mono">{fmtTime(l.createdAt)}</span>
                </div>
                <p className="text-white/50 text-xs font-mono">
                  <span className="text-neon-cyan">{l.moderatorName}</span> → <span className="text-white/70">{l.targetName}</span>
                  {l.duration && <span className="text-white/25 ml-1">({fmtDuration(l.duration)})</span>}
                </p>
                {l.reason && <p className="text-white/25 text-xs font-mono italic mt-0.5 line-clamp-1">"{l.reason}"</p>}
              </div>
            ))}
          </div>
        )}

        {tab === 'stealth' && (
          <div className="space-y-4">
            <div className="glass-panel border border-white/5 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="font-mono text-sm text-white font-bold">📴 Offline სტატუსი</p>
                  <p className="text-white/30 font-mono text-xs">არსად ჩანხარ ონლაინ</p>
                </div>
                <button onClick={() => toggleOffline(!offline)} data-testid="stealth-offline" aria-pressed={offline}
                  className={`relative w-12 h-6 rounded-full transition-colors ${offline ? 'bg-neon-green/50' : 'bg-white/10'}`}>
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-transform ${offline ? 'left-7 bg-neon-green' : 'left-1 bg-white/30'}`} />
                </button>
              </div>
              <p className="text-white/30 font-mono text-[11px] leading-relaxed">
                ონლაინ მთვლელი, სიები, მეგობრების სტატუსი, ბოლო ვიზიტი და მოწვევის სიები. ჩატს არ ზღუდავს. ინახება სერვერზე.
              </p>
            </div>

            <OwnerPrivateRooms onEntered={onClose} />

            <div className="glass-panel border border-white/5 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="font-mono text-sm text-white font-bold">👻 Invisible Mode</p>
                  <p className="text-white/30 font-mono text-xs">Appear offline to everyone</p>
                </div>
                <button onClick={() => toggleInvisible(!invisible)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${invisible ? 'bg-neon-purple/50' : 'bg-white/10'}`}>
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-transform ${invisible ? 'left-7 bg-neon-purple' : 'left-1 bg-white/30'}`} />
                </button>
              </div>
              <p className="text-white/30 font-mono text-[11px] leading-relaxed">
                Hidden from the online count, friends' presence, "currently playing", and friend pings.
                In every game you can sit down to watch (ალიასი, ყაველა, სენსეი, ტყუილების ოსტატი, დახაზე, Codenames, ჯაშუში,
                რა? სად? როდის?, UNO, ჯოკერი, დამკა, ლუდო, პოკერი, სხვა მაფია, მაფია), you are not in the list of
                watchers, not in the count, and nobody is told you sat down; in voice you are not shown among the participants.
                You stay fully functional — only what other users see changes. All your actions are still audit-logged.
              </p>
              {invisible && (
                <div className="mt-3 flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-neon-purple/40 bg-neon-purple/10 w-fit">
                  <span className="w-1.5 h-1.5 rounded-full bg-neon-purple animate-pulse" />
                  <span className="font-mono text-[11px] font-bold tracking-widest text-neon-purple">INVISIBLE</span>
                </div>
              )}
            </div>

            <div className="glass-panel border border-white/5 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="font-mono text-sm text-white font-bold">👻 Ghost Mode</p>
                  <p className="text-white/30 font-mono text-xs">Observe spaces without spawning</p>
                </div>
                <button onClick={() => toggleGhost(!ghost)}
                  className={`relative w-12 h-6 rounded-full transition-colors ${ghost ? 'bg-neon-cyan/50' : 'bg-white/10'}`}>
                  <div className={`absolute top-1 w-4 h-4 rounded-full transition-transform ${ghost ? 'left-7 bg-neon-cyan' : 'left-1 bg-white/30'}`} />
                </button>
              </div>
              <p className="text-white/30 font-mono text-[11px] leading-relaxed">
                Extends Invisible (auto-enabled). Open a Virtual Space to observe with no avatar, no voice
                (mic forced off), no join notification, and no effect on the player count. Game rooms are
                observed via the Rooms tab the same way. Every action stays audit-logged.
              </p>
              {ghost && (
                <div className="mt-3 flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-neon-cyan/40 bg-neon-cyan/10 w-fit">
                  <span className="w-1.5 h-1.5 rounded-full bg-neon-cyan animate-pulse" />
                  <span className="font-mono text-[11px] font-bold tracking-widest text-neon-cyan">GHOST</span>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'terminal' && (
          <div className="flex flex-col" style={{ height: 'calc(100vh - 200px)' }}>
            <div ref={termScrollRef} className="flex-1 overflow-y-auto rounded-xl p-3 font-mono text-[12px] leading-relaxed"
              style={{ background: 'rgba(0,8,4,0.9)', border: '1px solid rgba(0,255,136,0.2)' }}>
              {termLines.map((l, i) => (
                <div key={i} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', color:
                  l.kind === 'in' ? 'rgba(0,229,255,0.85)' : l.kind === 'err' ? '#ff6b81' : l.kind === 'sys' ? 'rgba(255,255,255,0.4)' : 'rgba(0,255,136,0.85)' }}>
                  {l.text}
                </div>
              ))}
            </div>
            <form onSubmit={e => { e.preventDefault(); runCommand(termInput); setTermInput(''); }} className="flex gap-2 mt-2">
              <span className="font-mono text-neon-green/70 self-center">›</span>
              <input value={termInput} onChange={e => setTermInput(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false}
                placeholder="command… (help)"
                className="flex-1 bg-void-50/80 border border-neon-green/20 rounded-xl px-3 py-2 text-sm text-neon-green/90 font-mono placeholder-white/20 focus:outline-none focus:border-neon-green/50" />
            </form>
          </div>
        )}
            </div>
          </motion.div>

          {/* ── Player Detail Overlay ────────────────────────────────── */}
      <AnimatePresence>
        {tab === 'players' && playerDetail && (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-[252] bg-black/60 backdrop-blur-sm"
              onClick={() => setPlayerDetail(null)}
            />
            <motion.div
              key="panel"
              initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 240, mass: 0.8 }}
              className="fixed top-0 right-0 bottom-0 z-[253] w-[92vw] max-w-sm overflow-y-auto overscroll-contain"
              style={{ background: 'rgba(8,8,14,0.98)', borderLeft: '1px solid rgba(255,255,255,0.07)' }}
            >
              {/* Close strip */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-4 pt-4 pb-2"
                style={{ background: 'rgba(8,8,14,0.95)', backdropFilter: 'blur(12px)' }}>
                <span className="text-white/20 font-mono text-[12px] uppercase tracking-widest">Player Detail</span>
                <button onClick={() => setPlayerDetail(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-xl border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition-all text-base">
                  ✕
                </button>
              </div>
              <div className="px-4 pb-8">
                {detailLoading ? (
                  <div className="text-center py-12">
                    <div className="w-6 h-6 border-2 border-neon-green border-t-transparent rounded-full animate-spin mx-auto" />
                  </div>
                ) : (
                  <PlayerDetailPanel
                    detail={playerDetail}
                    loading={detailLoading}
                    newNote={newNote}
                    setNewNote={setNewNote}
                    rank={rank}
                    onClose={() => setPlayerDetail(null)}
                    onSubmitNote={() => submitNote(playerDetail.profile.id)}
                    onAction={openAction}
                  />
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── Action Modal ─────────────────────────────────────────── */}
      <AnimatePresence>
        {action && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={closeAction}>
            <motion.div initial={{ y: 40, scale: 0.96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 20, opacity: 0 }}
              className="glass-panel border border-neon-green/20 rounded-2xl p-6 w-full max-w-sm"
              onClick={e => e.stopPropagation()}>
              <h3 className={`font-display font-bold tracking-widest uppercase mb-1 ${
                action.type === 'ban' || action.type === 'terminate' || action.type === 'close_room' || action.type === 'freeze' ? 'text-neon-red'
                : action.type === 'mute' ? 'text-neon-pink'
                : action.type === 'rename' ? 'text-neon-cyan'
                : action.type === 'unban' || action.type === 'unmute' || action.type === 'unfreeze' ? 'text-neon-green'
                : 'text-yellow-400'
              }`}>
                {action.type.replace('_', ' ')}
              </h3>
              <p className="text-white/40 font-mono text-xs mb-4">{action.targetName}</p>

              {(action.type === 'unban' || action.type === 'unmute' || action.type === 'unfreeze') ? (
                <p className="text-white/50 font-mono text-sm mb-4">Confirm this action on <span className="text-white font-bold">{action.targetName}</span>?</p>
              ) : action.type === 'force_phase' ? (
                <select value={actionReason} onChange={e => setActionReason(e.target.value)}
                  className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none mb-3">
                  {(['night', 'morning', 'day', 'speech', 'voting'] as Phase[]).map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              ) : action.type === 'rename' ? (
                <>
                  <input type="text" value={actionNewName} onChange={e => setActionNewName(e.target.value)}
                    placeholder="New username…"
                    className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-neon-green/40 mb-3" />
                  <input type="text" value={actionReason} onChange={e => setActionReason(e.target.value)}
                    placeholder="Reason (optional)…"
                    className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-neon-green/40 mb-3" />
                </>
              ) : (
                <>
                  {action.type === 'warn' && (
                    <select value={actionCategory} onChange={e => setActionCategory(e.target.value as WarnCategory)}
                      className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none mb-3">
                      {WARN_CATEGORIES.map(c => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                  )}
                  <input type="text" value={actionReason} onChange={e => setActionReason(e.target.value)}
                    placeholder={action.type === 'system_msg' ? 'Message…' : 'Reason…'}
                    className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-neon-green/40 mb-3" />
                  {(action.type === 'ban' || action.type === 'mute') && (
                    <select value={actionDuration} onChange={e => setActionDuration(Number(e.target.value))}
                      className="w-full bg-void-50/80 border border-white/10 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none mb-3">
                      <option value={300}>5 minutes</option>
                      <option value={900}>15 minutes</option>
                      <option value={3600}>1 hour</option>
                      <option value={21600}>6 hours</option>
                      <option value={86400}>24 hours</option>
                      <option value={604800}>7 days</option>
                      {can(3) && <option value={31536000}>Permanent (1y)</option>}
                    </select>
                  )}
                </>
              )}

              <div className="flex gap-2">
                <button onClick={closeAction} className="flex-1 py-2 border border-white/10 text-white/40 font-mono text-xs rounded-xl hover:text-white/70">Cancel</button>
                <button onClick={doAction}
                  className={`flex-1 py-2 border font-mono font-bold text-xs rounded-xl transition-all capitalize ${
                    action.type === 'ban' || action.type === 'terminate' || action.type === 'close_room' || action.type === 'freeze' ? 'bg-neon-red/15 border-neon-red/30 text-neon-red hover:bg-neon-red/25'
                    : action.type === 'mute' ? 'bg-neon-pink/15 border-neon-pink/30 text-neon-pink hover:bg-neon-pink/25'
                    : action.type === 'rename' ? 'bg-neon-cyan/15 border-neon-cyan/30 text-neon-cyan hover:bg-neon-cyan/25'
                    : 'bg-neon-green/15 border-neon-green/30 text-neon-green hover:bg-neon-green/25'
                  }`}>
                  Confirm
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Confirm Modal ─────────────────────────────────────────── */}
          <ConfirmModal
            open={!!confirm}
            title={confirm?.title ?? ''}
            message={confirm?.msg ?? ''}
            confirmLabel="Confirm"
            dangerous
            onConfirm={confirm?.onConfirm ?? (() => {})}
            onCancel={() => setConfirm(null)}
          />
        </>
      )}
    </AnimatePresence>,
    document.body
  );
}

// ── Player Detail Panel ───────────────────────────────────────────────
const MOD_LEVELS: { value: ModeratorLevel; label: string; color: string; border: string }[] = [
  { value: 'moderator',        label: 'Mod',        color: 'text-neon-blue',  border: 'border-neon-blue/30'  },
  { value: 'senior_moderator', label: 'Sr. Mod',    color: 'text-neon-cyan',  border: 'border-neon-cyan/30'  },
  { value: 'admin',            label: 'Admin',      color: 'text-neon-pink',  border: 'border-neon-pink/30'  },
  { value: 'owner',            label: 'Owner',      color: 'text-amber-400',  border: 'border-amber-400/30'  },
];

function PlayerDetailPanel({
  detail, loading, newNote, setNewNote, rank, onClose, onSubmitNote, onAction,
}: {
  detail: ModPlayerDetail;
  loading: boolean;
  newNote: string;
  setNewNote: (v: string) => void;
  rank: number;
  onClose: () => void;
  onSubmitNote: () => void;
  onAction: (type: ActionType, targetId: string, targetName: string, roomId?: string, duration?: number) => void;
}) {
  const p = detail.profile;
  const can = (minRank: number) => rank >= minRank;
  const addToast = useGameStore(s => s.addToast);
  const [mlPending, setMlPending] = useState<string | null | 'revoke' | false>(false);
  const [voiceToolBusy, setVoiceToolBusy] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<{ provider: string; email: string | null; display_name: string | null; provider_user_id: string; created_at: number }[] | null>(null);
  const [authInfoLoading, setAuthInfoLoading] = useState(false);

  const copyFriendCode = () => {
    if (!p.friendCode) return;
    navigator.clipboard.writeText(p.friendCode).then(() => addToast('Friend code copied', 'success'));
  };

  const doVoiceTool = (tool: 'clear_forced_mute' | 'force_reconnect') => {
    setVoiceToolBusy(tool);
    const event = tool === 'clear_forced_mute' ? 'mod:voice_clear_forced_mute' : 'mod:voice_force_reconnect';
    socket.emit(event as any, { targetProfileId: p.id }, (res: Res<null>) => {
      setVoiceToolBusy(null);
      if (res.ok) addToast(tool === 'clear_forced_mute' ? 'Forced mute cleared' : 'Force reconnect sent', 'success');
      else addToast(res.error, 'error');
    });
  };

  const applyModLevel = (level: ModeratorLevel | null) => {
    socket.emit('mod:set_mod_level' as any, { targetProfileId: p.id, level }, (res: Res<any>) => {
      if (res.ok) {
        addToast(`${p.username} → ${level ?? 'no mod'}`, 'success');
        setMlPending(false);
      } else {
        addToast(res.error, 'error');
        setMlPending(false);
      }
    });
  };

  return (
    <div className="space-y-3">
      {/* Header — rendered inside overlay, no back button needed */}
      <div className="mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-neon-cyan font-bold text-lg">{p.username}</span>
          {p.isModerator && <ModBadge level={p.moderatorLevel} size="sm" />}
          {detail.accountFrozen && <span className="text-[12px] font-mono text-orange-400 border border-orange-400/30 rounded px-1.5 py-0.5">FROZEN</span>}
        </div>
        {p.friendCode && (
          <button onClick={copyFriendCode}
            className="mt-1 flex items-center gap-1.5 text-neon-pink/60 hover:text-neon-pink font-mono text-xs transition-all group">
            <span>{p.friendCode}</span>
            <span className="text-[12px] opacity-0 group-hover:opacity-70 transition-opacity">⧉ copy</span>
          </button>
        )}
      </div>

      {/* Quick stats */}
      <div className="glass-panel border border-white/5 rounded-xl p-4">
        <div className="grid grid-cols-3 gap-2 text-center mb-3">
          <div><p className="font-mono text-lg font-bold text-neon-cyan">{p.stats.gamesPlayed}</p><p className="text-white/25 font-mono text-xs">Games</p></div>
          <div><p className="font-mono text-lg font-bold text-neon-green">{p.stats.wins}</p><p className="text-white/25 font-mono text-xs">Wins</p></div>
          <div><p className={`font-mono text-lg font-bold ${detail.reportCount > 2 ? 'text-neon-red' : 'text-white/50'}`}>{detail.reportCount}</p><p className="text-white/25 font-mono text-xs">Reports</p></div>
        </div>
        <p className="text-white/20 font-mono text-[12px] truncate">{p.id}</p>
        {p.publicId != null && <p className="text-white/30 font-mono text-xs">#{p.publicId} · Lv{p.level}</p>}
      </div>

      {/* Active ban/mute */}
      {detail.ban && (
        <div className="glass-panel border border-neon-red/15 rounded-xl p-3">
          <p className="text-neon-red text-xs font-mono font-bold">BANNED until {new Date(detail.ban.expiresAt).toLocaleDateString()}</p>
          <p className="text-white/40 text-xs font-mono">{detail.ban.reason}</p>
          <p className="text-white/20 text-[12px] font-mono">by {detail.ban.issuedByName}</p>
          {can(1) && (
            <button onClick={() => onAction('unban', p.id, p.username)} className="mt-2 px-3 py-1 text-[12px] font-mono text-neon-green border border-neon-green/30 rounded-lg hover:bg-neon-green/10">
              Unban
            </button>
          )}
        </div>
      )}
      {detail.mute && (
        <div className="glass-panel border border-neon-pink/15 rounded-xl p-3">
          <p className="text-neon-pink text-xs font-mono font-bold">MUTED until {new Date(detail.mute.expiresAt).toLocaleDateString()}</p>
          <p className="text-white/40 text-xs font-mono">{detail.mute.reason}</p>
          <button onClick={() => onAction('unmute', p.id, p.username)} className="mt-2 px-3 py-1 text-[12px] font-mono text-neon-green border border-neon-green/30 rounded-lg hover:bg-neon-green/10">
            Unmute
          </button>
        </div>
      )}

      {/* Warnings */}
      {detail.warnings.length > 0 && (
        <div className="glass-panel border border-yellow-400/10 rounded-xl p-3">
          <p className="text-yellow-400 text-xs font-mono font-bold mb-2">{detail.warnings.length} Warning{detail.warnings.length !== 1 ? 's' : ''}</p>
          {detail.warnings.slice(0, 3).map(w => (
            <p key={w.id} className="text-white/30 text-[12px] font-mono mb-1">· {w.reason} — <span className="text-white/20">{w.issuedByName}</span></p>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-1">
        <button onClick={() => onAction('warn', p.id, p.username)}
          className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10 transition-all">
          warn
        </button>
        <button onClick={() => onAction('mute', p.id, p.username)}
          className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-pink/30 text-neon-pink hover:bg-neon-pink/10 transition-all">
          mute
        </button>
        <button onClick={() => onAction('kick', p.id, p.username)}
          className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-blue/30 text-neon-blue hover:bg-neon-blue/10 transition-all">
          kick
        </button>
        {can(1) && (
          <>
            <button onClick={() => onAction('ban', p.id, p.username)}
              className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-red/30 text-neon-red hover:bg-neon-red/10 transition-all">
              ban
            </button>
            <button onClick={() => onAction('rename', p.id, p.username)}
              className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-cyan/30 text-neon-cyan hover:bg-neon-cyan/10 transition-all">
              rename
            </button>
            {detail.accountFrozen ? (
              <button onClick={() => onAction('unfreeze', p.id, p.username)}
                className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-green/30 text-neon-green hover:bg-neon-green/10 transition-all">
                unfreeze
              </button>
            ) : (
              <button onClick={() => onAction('freeze', p.id, p.username)}
                className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-orange-400/30 text-orange-400 hover:bg-orange-400/10 transition-all">
                freeze
              </button>
            )}
          </>
        )}
      </div>

      {/* Quick mute presets */}
      <div className="glass-panel border border-neon-pink/10 rounded-xl p-3">
        <p className="text-white/30 font-mono text-[12px] uppercase tracking-widest mb-2">Quick Mute</p>
        <div className="flex gap-1.5">
          {[{ label: '5 min', duration: 300 }, { label: '15 min', duration: 900 }, { label: '1 hr', duration: 3600 }].map(({ label, duration }) => (
            <button key={duration} onClick={() => onAction('mute', p.id, p.username, undefined, duration)}
              className="flex-1 py-1.5 text-[12px] font-mono rounded-lg border border-neon-pink/25 text-neon-pink/70 hover:bg-neon-pink/10 hover:text-neon-pink transition-all">
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Voice Tools */}
      <div className="glass-panel border border-neon-blue/10 rounded-xl p-3">
        <p className="text-white/30 font-mono text-[12px] uppercase tracking-widest mb-2">Voice Tools</p>
        <div className="flex gap-1.5">
          <button
            onClick={() => doVoiceTool('clear_forced_mute')}
            disabled={voiceToolBusy !== null}
            className="flex-1 py-1.5 text-[12px] font-mono rounded-lg border border-neon-green/25 text-neon-green/70 hover:bg-neon-green/10 hover:text-neon-green transition-all disabled:opacity-40">
            {voiceToolBusy === 'clear_forced_mute' ? '…' : '🔊 Clear Mute'}
          </button>
          <button
            onClick={() => doVoiceTool('force_reconnect')}
            disabled={voiceToolBusy !== null}
            className="flex-1 py-1.5 text-[12px] font-mono rounded-lg border border-neon-blue/25 text-neon-blue/70 hover:bg-neon-blue/10 hover:text-neon-blue transition-all disabled:opacity-40">
            {voiceToolBusy === 'force_reconnect' ? '…' : '↺ Reconnect'}
          </button>
        </div>
      </div>

      {/* Mod Level (owner only) */}
      {can(3) && (
        <div className="glass-panel border border-amber-400/10 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="font-mono text-xs text-amber-400 font-bold uppercase tracking-widest">Mod Level</p>
            <span className="text-[12px] font-mono text-white/30">
              {p.isModerator && p.moderatorLevel ? p.moderatorLevel.replace('_', ' ') : '— none —'}
            </span>
          </div>

          {mlPending === false ? (
            <div className="flex flex-wrap gap-1.5">
              {MOD_LEVELS.map(({ value, label, color, border }) => {
                const active = p.moderatorLevel === value;
                return (
                  <button
                    key={value}
                    onClick={() => setMlPending(value)}
                    className={`px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border transition-all ${
                      active
                        ? `${color} ${border} opacity-100 ring-1 ring-current/30`
                        : `text-white/30 border-white/10 hover:${border} hover:${color}`
                    }`}
                  >
                    {active ? '✓ ' : ''}{label}
                  </button>
                );
              })}
              {p.isModerator && (
                <button
                  onClick={() => setMlPending('revoke')}
                  className="px-3 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-neon-red/20 text-neon-red/60 hover:text-neon-red hover:border-neon-red/40 transition-all"
                >
                  revoke
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-white/50 font-mono text-xs">
                Set <span className="text-white font-bold">{p.username}</span> to{' '}
                <span className="text-amber-400 font-bold">
                  {mlPending === 'revoke' ? 'no mod' : (mlPending as string).replace('_', ' ')}
                </span>?
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => applyModLevel(mlPending === 'revoke' ? null : mlPending as ModeratorLevel)}
                  className="px-4 py-1.5 text-[12px] font-mono font-bold uppercase rounded-lg border border-amber-400/40 text-amber-400 bg-amber-400/10 hover:bg-amber-400/20 transition-all"
                >
                  Confirm
                </button>
                <button
                  onClick={() => setMlPending(false)}
                  className="px-4 py-1.5 text-[12px] font-mono uppercase rounded-lg border border-white/10 text-white/30 hover:text-white/60 transition-all"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Auth Info (owner only) */}
      {can(3) && (
        <div className="glass-panel border border-neon-cyan/10 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="font-mono text-xs text-neon-cyan font-bold uppercase tracking-widest">Auth Accounts</p>
            {!authInfo && (
              <button
                disabled={authInfoLoading}
                onClick={() => {
                  setAuthInfoLoading(true);
                  socket.emit('mod:get_player_auth_info' as any, { targetProfileId: p.id }, (res: Res<{ accounts: { provider: string; email: string | null; display_name: string | null; provider_user_id: string; created_at: number }[] }>) => {
                    setAuthInfoLoading(false);
                    if (res.ok) setAuthInfo(res.data.accounts);
                    else addToast(res.error, 'error');
                  });
                }}
                className="px-2.5 py-1 text-[11px] font-mono rounded-lg border border-neon-cyan/25 text-neon-cyan/60 hover:text-neon-cyan hover:bg-neon-cyan/10 transition-all disabled:opacity-40"
              >
                {authInfoLoading ? '…' : 'reveal'}
              </button>
            )}
          </div>
          {authInfo && authInfo.length === 0 && (
            <p className="text-white/25 font-mono text-xs">No linked auth accounts found.</p>
          )}
          {authInfo && authInfo.map((a, i) => (
            <div key={i} className="mb-2 last:mb-0 border border-white/5 rounded-lg p-2 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="text-neon-cyan font-mono text-xs font-bold uppercase">{a.provider}</span>
                {a.display_name && <span className="text-white/50 font-mono text-xs">{a.display_name}</span>}
              </div>
              {a.email && <p className="text-white/70 font-mono text-[12px]">{a.email}</p>}
              <p className="text-white/20 font-mono text-[10px] break-all">id: {a.provider_user_id}</p>
            </div>
          ))}
        </div>
      )}

      {/* Mod notes */}
      <div className="glass-panel border border-white/5 rounded-xl p-4 space-y-3">
        <p className="font-mono text-xs text-white/60 font-bold">Internal Notes</p>
        {detail.notes.length === 0 && <p className="text-white/20 font-mono text-xs">No notes yet</p>}
        {detail.notes.map(n => (
          <div key={n.id} className="border-l-2 border-neon-green/20 pl-2">
            <p className="text-white/60 text-xs font-mono">{n.note}</p>
            <p className="text-white/20 text-[12px] font-mono">{n.modName} · {new Date(n.createdAt).toLocaleDateString()}</p>
          </div>
        ))}
        <div className="flex gap-2 mt-2">
          <input type="text" value={newNote} onChange={e => setNewNote(e.target.value)}
            placeholder="Add note…"
            onKeyDown={e => { if (e.key === 'Enter') onSubmitNote(); }}
            className="flex-1 bg-void-50/80 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono placeholder-white/25 focus:outline-none focus:border-neon-green/40" />
          <button onClick={onSubmitNote} disabled={!newNote.trim()}
            className="px-3 py-1.5 text-xs font-mono border border-neon-green/30 text-neon-green rounded-xl hover:bg-neon-green/10 disabled:opacity-40 transition-all">
            Add
          </button>
        </div>
      </div>

      {loading && <div className="text-center py-4"><div className="w-5 h-5 border-2 border-neon-green border-t-transparent rounded-full animate-spin mx-auto" /></div>}
    </div>
  );
}
