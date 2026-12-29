/** Types, words and rules shared by the two moderator panels. Pure: tested in modShared.test.ts. */
import type { IconName } from '../ui/kit/icons';

export type ModLevel = 'moderator' | 'senior_moderator' | 'admin' | 'owner';
export type Res<T> = { ok: true; data: T } | { ok: false; error: string };

// ── protocol (server/src/modQuick.ts, modConsole.ts) ─────────────────
export interface Person {
  id: string; username: string; publicId: number | null; avatar: string; avatarUrl: string | null; level: number;
  modLevel: string | null; online: boolean; muted: boolean; frozen: boolean; banned: boolean;
  openReports24h: number; totalReports: number; warnMute7d: number; notes?: number; actable: boolean;
  score?: number; joinedAt?: number; reportsDistinct24h?: number; tag?: string | null;
}
export interface QReport {
  id: string; reporterName: string; targetId: string; targetName: string; reason: string; details: string;
  createdAt: number; status: string; assignedToId: string | null; assignedToName: string | null;
  inRoom: boolean; autoFlag: string | null; targetOnline: boolean; targetActable: boolean;
  targetModLevel: string | null; targetMuted: boolean; targetBanned: boolean;
}
export interface QLog { id: string; action: string; by: string; targetId: string; targetName: string; reason: string; duration: number | null; at: number }
export interface Restriction { kind: 'mute' | 'ban' | 'freeze'; id: string; targetId: string; targetName: string; by: string; reason: string; issuedAt: number; expiresAt: number | null; canLift: boolean }
export interface BoardPerson { profileId: string | null; name: string; seat: number | null; watching: boolean; connected: boolean }
export interface BoardTable {
  key: string; kind: 'classic' | 'hosted' | 'table'; game: string; title: string; emoji: string;
  roomId: string | null; code: string | null; phase: string | null; paused: boolean; private: boolean; count: number; people: BoardPerson[];
  host?: string | null; day?: number | null;
}
export interface Board {
  online: Array<{ id: string; username: string; publicId: number | null; level: number; avatarUrl: string | null; modLevel: string | null; where: string | null }>;
  onlineTotal: number; tables: BoardTable[];
}

// ── levels ───────────────────────────────────────────────────────────
export const rankOf = (level: string | null | undefined): number => ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(level ?? '');
export const LEVEL_NAME: Record<string, string> = { moderator: 'მოდერატორი', senior_moderator: 'უფროსი მოდერატორი', admin: 'ადმინი', owner: 'მფლობელი' };
export const LEVEL_SHORT: Record<string, string> = { moderator: 'მოდ.', senior_moderator: 'უფრ. მოდ.', admin: 'ადმინი', owner: 'მფლობელი' };

// ── sanctions ────────────────────────────────────────────────────────
export type SanctionAction = 'warn' | 'mute' | 'kick' | 'ban';
export const ACTION_WORD: Record<SanctionAction, { title: string; confirm: string; done: string; icon: IconName }> = {
  warn: { title: 'გაფრთხილება', confirm: 'გააფრთხილე', done: 'გაფრთხილება გაიგზავნა', icon: 'alert' },
  mute: { title: 'მუტი', confirm: 'დაამუტე', done: 'დამუტულია', icon: 'micOff' },
  kick: { title: 'გაგდება ოთახიდან', confirm: 'გააგდე', done: 'გაგდებულია', icon: 'logout' },
  ban: { title: 'ბანი', confirm: 'დაბანე', done: 'დაბანილია', icon: 'ban' },
};
const DURATIONS = [
  { mins: 5, label: '5 წთ' }, { mins: 15, label: '15 წთ' }, { mins: 60, label: '1 სთ' }, { mins: 360, label: '6 სთ' },
  { mins: 1440, label: '24 სთ' }, { mins: 10080, label: '7 დღე' }, { mins: 43200, label: '30 დღე' }, { mins: 525600, label: '1 წელი' },
];
/** The longest this rank may give, in minutes: the same numbers the server enforces (services/modQuickCore.ts). */
export const maxMinutes = (action: 'mute' | 'ban', rank: number): number =>
  action === 'mute' ? (rank >= 1 ? 10080 : rank >= 0 ? 1440 : 0) : rank >= 3 ? 525600 : rank >= 2 ? 10080 : rank >= 1 ? 1440 : 0;
export const durationsFor = (action: 'mute' | 'ban', rank: number) =>
  DURATIONS.filter(d => d.mins <= maxMinutes(action, rank) && (action === 'mute' ? d.mins <= 10080 : d.mins >= 60));
/** Ready-made reasons; `category` is what a warning is filed under. */
export const REASON_TEMPLATES: Array<{ text: string; category: string }> = [
  { text: 'შეურაცხყოფა', category: 'offensive_language' }, { text: 'სიძულვილის ენა', category: 'offensive_language' },
  { text: 'შევიწროება', category: 'harassment' }, { text: 'სპამი', category: 'spam' }, { text: 'თამაშის ჩაშლა', category: 'game_sabotage' },
  { text: 'ხმით შეწუხება', category: 'voice_abuse' }, { text: 'შეუფერებელი სახელი ან ფოტო', category: 'inappropriate_avatar_name' },
  { text: 'ბაგით სარგებლობა', category: 'bug_abuse' }, { text: 'თაღლითობა / ჩიტი', category: 'other' },
];
export const actionsFor = (rank: number): SanctionAction[] => (rank >= 1 ? ['warn', 'mute', 'kick', 'ban'] : ['warn', 'mute', 'kick']);

export const REPORT_REASON: Record<string, string> = {
  cheating: 'თაღლითობა', offensive_language: 'შეურაცხყოფა', voice_abuse: 'ხმით შეურაცხყოფა', spamming: 'სპამი', spam: 'სპამი',
  inappropriate_nickname: 'შეუფერებელი სახელი', inappropriate_avatar_name: 'შეუფერებელი სახელი / ფოტო', harassment: 'შევიწროება',
  game_sabotage: 'თამაშის ჩაშლა', bug_abuse: 'ბაგით სარგებლობა', other: 'სხვა', hate_speech: 'სიძულვილის ენა',
  inappropriate_chat: 'შეუფერებელი ჩატი', toxic_behavior: 'ტოქსიკურობა',
};
export const REPORT_STATUS: Record<string, string> = { open: 'ახალი', reviewing: 'განიხილება', resolved: 'მოგვარებული', rejected: 'უარყოფილი' };
export const PHASE_NAME: Record<string, string> = {
  lobby: 'ლობი', role_reveal: 'როლები', night: 'ღამე', morning: 'დილა', day: 'დღე', speech: 'სიტყვა', voting: 'კენჭისყრა', final_words: 'ბოლო სიტყვა', game_over: 'დასრულდა',
};

/** The server answers some refusals in English; staff read them in Georgian. */
const SERVER_ERRORS: Array<[RegExp, string]> = [
  [/insufficient permissions|owners? only|moderators only|admins only/i, 'ამისთვის შენი დონე არ კმარა.'],
  [/equal or higher/i, 'თანაბარი ან უფრო მაღალი დონის მოდერატორზე ვერ იმოქმედებ.'],
  [/not currently in any room/i, 'მოთამაშე ახლა კლასიკურ ოთახში არ არის.'],
  [/room not found/i, 'ოთახი ვეღარ მოიძებნა.'],
  [/no active game/i, 'ამ ოთახში თამაში არ მიმდინარეობს.'],
  [/player not found/i, 'მოთამაშე ვერ მოიძებნა.'],
  [/username already taken/i, 'ეს სახელი დაკავებულია.'],
  [/too many requests|rate/i, 'ძალიან სწრაფად — სცადე ცოტა ხანში.'],
  [/timeout|timed out|network/i, 'სერვერი არ პასუხობს — შეამოწმე კავშირი.'],
];
export const geError = (e: unknown): string => {
  const s = String((e as { message?: string })?.message ?? e ?? '');
  return SERVER_ERRORS.find(([re]) => re.test(s))?.[1] ?? (s || 'რაღაც არ გამოვიდა.');
};

// ── time ─────────────────────────────────────────────────────────────
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 45) return 'ახლახან';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} წთ წინ`;
  if (s < 86400) return `${Math.round(s / 3600)} სთ წინ`;
  return `${Math.round(s / 86400)} დღის წინ`;
}
export const fmtDur = (sec: number | null | undefined): string =>
  !sec ? '' : sec < 3600 ? `${Math.round(sec / 60)} წთ` : sec < 86400 ? `${Math.round(sec / 3600)} სთ` : `${Math.round(sec / 86400)} დღე`;
export function timeLeft(exp: number | null, now = Date.now()): string {
  if (exp == null) return 'უვადოდ';
  const s = Math.max(0, Math.floor((exp - now) / 1000));
  if (s < 60) return 'დარჩა <1 წთ';
  if (s < 3600) return `დარჩა ${Math.round(s / 60)} წთ`;
  if (s < 86400) return `დარჩა ${Math.round(s / 3600)} სთ`;
  return `დარჩა ${Math.round(s / 86400)} დღე`;
}
export const fmtDate = (ms: number): string => {
  const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// ── the activity log in words ────────────────────────────────────────
export type LogGroup = 'sanction' | 'lift' | 'report' | 'table' | 'account' | 'announce';
export const LOG_GROUPS: Array<{ id: LogGroup; label: string }> = [
  { id: 'sanction', label: 'სანქციები' }, { id: 'lift', label: 'მოხსნა' }, { id: 'report', label: 'ჩივილები' },
  { id: 'table', label: 'ოთახები' }, { id: 'account', label: 'ანგარიშები' }, { id: 'announce', label: 'განცხადებები' },
];
export interface LogText { group: LogGroup; icon: IconName; tone: 'danger' | 'warn' | 'good' | 'info'; verb: string; target: string; note: string }

/** The service stores "[category] reason" and English reasons for automatic rows. */
export const niceReason = (r: string): string => {
  const t = r.replace(/^\[[a-z_]+\]\s*/, '');
  return /^(Manual (unmute|unban)|Account unfrozen|Mod (pause|resume))$/.test(t) || t === 'No reason given' ? '' : t;
};

export function describeLog(l: { action: string; targetName: string; reason: string }): LogText {
  const r = l.reason ?? '';
  const out = (group: LogGroup, icon: IconName, tone: LogText['tone'], verb: string, note = niceReason(r), target = l.targetName): LogText =>
    ({ group, icon, tone, verb, note, target: ['all', 'system'].includes(target) ? '' : target });
  const after = (p: string) => niceReason(r.slice(p.length).trim());
  switch (l.action) {
    case 'warn': return out('sanction', 'alert', 'warn', 'გააფრთხილა');
    case 'mute': return out('sanction', 'micOff', 'warn', 'დაამუტა');
    case 'ban': return out('sanction', 'ban', 'danger', 'დაბანა');
    case 'freeze': return out('sanction', 'lock', 'danger', 'გაყინა ანგარიში');
    case 'unwarn': return out('lift', 'check', 'good', 'გაფრთხილება გააუქმა');
    case 'room_freeze': return out('table', 'lock', 'info', 'ოთახის ჩატი / ხმა შეცვალა:');
    case 'room_mute': return out('table', 'micOff', 'warn', 'ოთახში შეზღუდა');
    case 'room_spectate': return out('table', 'eye', 'info', 'მაყურებლებში გადაიყვანა');
    case 'room_chat_view': return out('table', 'chat', 'info', 'წაიკითხა ოთახის ჩატი:', '');
    case 'unmute': return out('lift', 'mic', 'good', 'მუტი მოხსნა');
    case 'unban': return out('lift', 'check', 'good', 'ბანი მოხსნა');
    case 'unfreeze': return out('lift', 'check', 'good', 'გაყინვა მოხსნა');
    case 'kick':
      if (r.startsWith('Closed hosted table:')) return out('table', 'trash', 'danger', 'დახურა ჰოსტის მაგიდა', after('Closed hosted table:'));
      if (r.startsWith('Closed room:')) return out('table', 'trash', 'danger', 'დახურა ოთახი', after('Closed room:'));
      if (r.startsWith('Terminated game:')) return out('table', 'stop', 'danger', 'შეწყვიტა თამაში ოთახში', after('Terminated game:'));
      if (r.startsWith('Voice mute:')) return out('table', 'micOff', 'warn', 'ოთახის ხმა გათიშა', after('Voice mute:'));
      if (r === 'Voice: cleared forced mute') return out('lift', 'mic', 'good', 'ხმა ჩაურთო', '');
      if (r === 'Voice: force reconnect') return out('account', 'refresh', 'info', 'ხმა თავიდან დაუკავშირა', '');
      return out('sanction', 'logout', 'warn', 'გააგდო');
    case 'report_resolve': case 'report_reject': {
      const ok = l.action === 'report_resolve';
      if (r.startsWith('M.A.R.S.')) return out('report', 'flag', ok ? 'good' : 'info', r.endsWith('restored') ? 'აღადგინა M.A.R.S. ჩანაწერი' : ok ? 'დამალა M.A.R.S. ჩანაწერი' : 'უარყო M.A.R.S. ჩივილი', '', '');
      return out('report', ok ? 'check' : 'close', ok ? 'good' : 'info', ok ? 'მოაგვარა ჩივილი:' : 'უარყო ჩივილი:');
    }
    case 'appeal_granted': return out('report', 'check', 'good', 'დააკმაყოფილა გასაჩივრება:');
    case 'appeal_denied': return out('report', 'close', 'info', 'უარყო გასაჩივრება:');
    case 'note_add': return out('account', 'chat', 'info', 'ჩანაწერი დაუტოვა');
    case 'rename': { const m = /^Renamed to "(.*?)": ?(.*)$/.exec(r); return out('account', 'user', 'warn', 'სახელი შეუცვალა', m ? `ახალი სახელი: ${m[1]}${m[2] ? ` · ${m[2]}` : ''}` : r); }
    case 'role_change': {
      const to = r.split('->')[1]?.trim() ?? '';
      return out('account', 'crown', 'info', to === 'none' ? 'როლი ჩამოართვა' : `როლი მიანიჭა (${LEVEL_NAME[to] ?? to}):`, '');
    }
    case 'verify_grant': return out('account', 'star', 'info', 'ვერიფიკაცია მიანიჭა', '');
    case 'verify_revoke': return out('account', 'star', 'warn', 'ვერიფიკაცია მოხსნა', '');
    case 'pause_timer': return out('table', 'clock', 'info', 'შეაჩერა ტაიმერი ოთახში');
    case 'resume_timer': return out('table', 'play', 'info', 'განაახლა ტაიმერი ოთახში');
    case 'force_phase': { const p = r.replace('Force phase: ', ''); return out('table', 'refresh', 'warn', 'ფაზა შეცვალა ოთახში', PHASE_NAME[p] ?? p); }
    case 'system_message': return out('table', 'chat', 'info', 'შეტყობინება გაუგზავნა ოთახს');
    case 'broadcast': {
      let m: RegExpExecArray | null;
      if (r.startsWith('Entered a private room to watch')) return out('table', 'eye', 'info', 'პირად ოთახში შევიდა საყურებლად (მხოლოდ შენ ხედავ)', '', '');
      if ((m = /^Maintenance mode: (true|false)$/.exec(r))) return out('announce', 'settings', 'warn', m[1] === 'true' ? 'ჩართო ტექნიკური რეჟიმი' : 'გამორთო ტექნიკური რეჟიმი', '', '');
      if ((m = /^update_start: (\d+) min$/.exec(r))) return out('announce', 'clock', 'warn', 'დაიწყო განახლების ათვლა', `${m[1]} წთ`, '');
      if (r.startsWith('update_cancel')) return out('announce', 'close', 'info', 'გააუქმა განახლების ათვლა', '', '');
      if (r.startsWith('account_recovery')) return out('account', 'lock', 'warn', 'ანგარიშის აღდგენის კოდი გასცა', '');
      if (r.startsWith('account_signout_all')) return out('account', 'logout', 'warn', 'ყველა მოწყობილობიდან გამოაგდო', '');
      if ((m = /^Announce \((banner|popup)\): ([\s\S]*)$/.exec(r))) return out('announce', 'bell', 'info', m[1] === 'popup' ? 'გამოაქვეყნა ფანჯარა ყველასთვის' : 'გამოაქვეყნა ბანერი ყველასთვის', m[2]!, '');
      if ((m = /^broadcast: \[[^\]]*\] ([\s\S]*)$/.exec(r))) return out('announce', 'bell', 'info', 'გაგზავნა განცხადება', m[1]!, '');
      return out('announce', 'bell', 'info', 'შეტყობინება გაუგზავნა ოთახებს', niceReason(r), '');
    }
    default: return out('account', 'info', 'info', l.action.replace(/_/g, ' '));
  }
}

/** The body of the warning screen: one sentence, the same in the moderator's preview and on the player's phone. */
export const warningText = (reason: string): string => `მოდერაციისგან გაფრთხილება მიიღე. მიზეზი: ${niceReason(reason) || 'წესების დარღვევა'}. გამეორების შემთხვევაში ანგარიში შეიზღუდება.`;

export interface TimelineItem { id: string; kind: 'warn' | 'mute' | 'ban' | 'kick' | 'report' | 'note'; at: number; by: string; text: string; seconds: number | null; active: boolean; status: string | null }
export const TIMELINE_WORD: Record<TimelineItem['kind'], string> = { warn: 'გაფრთხილება', mute: 'მუტი', ban: 'ბანი', kick: 'გაგდება', report: 'ჩივილი', note: 'ჩანაწერი' };
