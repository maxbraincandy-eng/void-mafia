/** The owner's own tools: presence switches, private rooms and the console. The server refuses everybody else. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Toggle } from '@/components/ui/kit';
import { OwnerPrivateRooms } from '@/components/owner/OwnerPrivateRooms';
import { rememberStealth } from '@/lib/stealthPref';
import { useModQuickStore } from '@/store/modQuickStore';
import type { DashboardStats, ModPlayerDetail, PlayerProfilePublic } from '@/types/index';
import { call } from './modUi';
import { fmtDur } from './modShared';

export function useStealth(isOwner: boolean) {
  const [state, setState] = useState({ ghost: false, invisible: false, offline: false });
  const rev = useModQuickStore(s => s.rev);
  useEffect(() => {
    if (!isOwner) return;
    void call<{ ghost: boolean; invisible: boolean }>('mod:get_ghost').then(d => { setState(s => ({ ...s, ...d })); rememberStealth(d); }).catch(() => {});
    void call<{ enabled: boolean }>('mod:get_offline').then(d => setState(s => ({ ...s, offline: d.enabled }))).catch(() => {});
  }, [isOwner, rev]);
  const set = useCallback(async (key: 'ghost' | 'invisible' | 'offline', enabled: boolean): Promise<string> => {
    const d = await call<{ enabled?: boolean; ghost?: boolean; invisible?: boolean }>(`mod:set_${key}`, { enabled });
    setState(s => {
      const n = key === 'ghost' ? { ...s, ghost: !!d.ghost, invisible: !!d.invisible }
        : key === 'invisible' ? { ...s, invisible: !!d.enabled, ghost: s.ghost && !!d.enabled }
        : { ...s, offline: !!d.enabled };
      if (key !== 'offline') rememberStealth({ invisible: n.invisible, ghost: n.ghost });
      return n;
    });
    const name = key === 'ghost' ? 'მოჩვენების რეჟიმი' : key === 'invisible' ? 'უხილავი რეჟიმი' : 'ოფლაინ სტატუსი';
    return `${name} ${enabled ? 'ჩაირთო' : 'გამოირთო'}`;
  }, []);
  return { ...state, set };
}
export type Stealth = ReturnType<typeof useStealth>;

export function StealthPage({ stealth, onLeave }: { stealth: Stealth; onLeave: () => void }) {
  const { say } = useModQuickStore.getState();
  const flip = (key: 'ghost' | 'invisible' | 'offline') => (on: boolean) => void stealth.set(key, on).then(t => say(t)).catch(e => say(e.message, true));
  return (
    <>
      <p className="mx-note">ამ გადამრთველებს ჟურნალში აღარ ვწერთ, და სხვა მოდერატორები ონლაინ სიებსა და მაგიდებში ვერ გხედავენ.</p>
      <div className="mx-card">
        <Toggle checked={stealth.offline} onChange={flip('offline')} label="ოფლაინ სტატუსი" accent="#3ddc97" testId="stealth-offline"
          hint="არსად ჩანხარ ონლაინ: მთვლელი, სიები, მეგობრები, ბოლო ვიზიტი, მოწვევები. ჩატს არ ზღუდავს. ინახება სერვერზე." />
      </div>
      <div className="mx-card">
        <Toggle checked={stealth.invisible} onChange={flip('invisible')} label="უხილავი რეჟიმი" accent="#b48cff" testId="stealth-invisible"
          hint="ყველასთვის ოფლაინ. ნებისმიერ თამაშში შეგიძლია უყურო: მაყურებელთა სიასა და რაოდენობაში არ ჩანხარ, ხმაშიც არ ჩანხარ." />
      </div>
      <div className="mx-card">
        <Toggle checked={stealth.ghost} onChange={flip('ghost')} label="მოჩვენების რეჟიმი" accent="#6cc8ff" testId="stealth-ghost"
          hint="უხილავს აფართოებს: ვირტუალურ სივრცეში ავატარის, ხმისა და შესვლის შეტყობინების გარეშე აკვირდები." />
      </div>
      <OwnerPrivateRooms onEntered={onLeave} />
    </>
  );
}

type Line = { kind: 'in' | 'out' | 'err' | 'sys'; text: string };
const HELP = ['help', 'online', 'analytics', 'announce <banner|popup> <msg>', 'maintenance <on|off>', 'invisible <on|off>', 'ghost <on|off>',
  'inspect <id|name>', 'warn <id|name> <reason>', 'kick <id|name> [reason]', 'ban <id|name> <minutes> <reason>', 'givecoins <id|name> <amount>', 'clear'];
const COLOR = { in: '#8fd3ff', out: '#9fe8c0', err: '#ff8ca1', sys: '#a6afc6' };
let history: Line[] = [{ kind: 'sys', text: 'VOID OS // owner console\nჩაწერე help ბრძანებების სანახავად' }];

export function TerminalPage() {
  const [lines, setLines] = useState<Line[]>(history);
  const [input, setInput] = useState('');
  const players = useRef<PlayerProfilePublic[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const print = (text: string, kind: Line['kind'] = 'out') => { history = [...history.slice(-200), { kind, text }]; setLines(history); };
  useEffect(() => { void call<PlayerProfilePublic[]>('mod:get_players').then(d => { players.current = d; }).catch(() => {}); }, []);
  useEffect(() => { const el = scroll.current; if (el) el.scrollTop = el.scrollHeight; }, [lines]);

  const run = async (raw: string) => {
    const line = raw.trim();
    if (!line) return;
    print(`> ${line}`, 'in');
    const [first = '', arg = '', ...rest] = line.split(/\s+/);
    const cmd = first.toLowerCase();
    const on = ['on', 'true', '1'].includes(arg);
    const target = () => {
      const t = /^\d+$/.test(arg) ? players.current.find(p => p.publicId === Number(arg)) : players.current.find(p => p.username.toLowerCase() === arg.toLowerCase());
      if (!t) throw new Error(`player not found: ${arg}`);
      return t;
    };
    try {
      if (cmd === 'help') HELP.forEach(h => print('  ' + h, 'sys'));
      else if (cmd === 'clear') { history = []; setLines(history); }
      else if (cmd === 'online' || cmd === 'analytics') {
        const d = await call<DashboardStats>('mod:get_dashboard');
        print(cmd === 'online' ? `online: ${d.onlinePlayers} · peak: ${d.peakOnline ?? 0} · in-voice: ${d.voiceUsers ?? 0}`
          : `online ${d.onlinePlayers} | peak ${d.peakOnline ?? 0} | rooms ${d.activeRooms} | spectating ${d.spectatingPlayers} | voice ${d.voiceUsers ?? 0} | new today ${d.newUsersToday ?? 0} | avg match ${d.avgMatchSeconds ? fmtDur(d.avgMatchSeconds) : '—'} | open reports ${d.openReports} | bans24h ${d.recentBans}`);
      } else if (cmd === 'announce') {
        const style = arg === 'popup' ? 'popup' : 'banner';
        const message = rest.join(' ');
        if (!message) throw new Error('usage: announce <banner|popup> <message>');
        await call('mod:announce', { message, style }); print(`announced (${style}) to all users`);
      } else if (cmd === 'maintenance') { const d = await call<{ enabled: boolean }>('mod:toggle_maintenance', { enabled: on }); print(`maintenance ${d.enabled ? 'ON' : 'OFF'}`); }
      else if (cmd === 'invisible') { const d = await call<{ enabled: boolean }>('mod:set_invisible', { enabled: on }); rememberStealth({ invisible: d.enabled, ghost: false }); print(`invisible ${d.enabled ? 'ON' : 'OFF'}`); }
      else if (cmd === 'ghost') { const d = await call<{ ghost: boolean; invisible: boolean }>('mod:set_ghost', { enabled: on }); rememberStealth(d); print(`ghost ${d.ghost ? 'ON' : 'OFF'} (invisible ${d.invisible ? 'ON' : 'OFF'})`); }
      else if (cmd === 'inspect') {
        const t = target();
        const d = await call<ModPlayerDetail>('mod:get_player_detail', { targetProfileId: t.id });
        print(`#${d.profile.publicId} ${d.profile.username} · L${d.profile.level} · games ${d.profile.stats.gamesPlayed} W${d.profile.stats.wins} · reports ${d.reportCount} · warns ${d.warnings.length}${d.ban ? ' · BANNED' : ''}${d.mute ? ' · MUTED' : ''}${d.accountFrozen ? ' · FROZEN' : ''}`);
        useModQuickStore.getState().openCard(t.id, t.username);
      } else if (cmd === 'warn') { const t = target(); await call('mod:warn', { targetProfileId: t.id, reason: rest.join(' ') || 'Console warning', category: 'other' }); print(`warned ${t.username}`); }
      else if (cmd === 'kick') { const t = target(); await call('mod:kick_player', { targetProfileId: t.id, reason: rest.join(' ') || 'Console kick' }); print(`kicked ${t.username}`); }
      else if (cmd === 'ban') {
        const t = target(), mins = Number(rest[0]);
        if (!mins || mins <= 0) throw new Error('usage: ban <id|name> <minutes> <reason>');
        await call('mod:ban', { targetProfileId: t.id, duration: mins * 60, reason: rest.slice(1).join(' ') || 'Console ban' }); print(`banned ${t.username} for ${mins}m`);
      } else if (cmd === 'givecoins') {
        const t = target(), amount = Number(rest[0]);
        if (!amount) throw new Error('usage: givecoins <id|name> <amount>');
        const d = await call<{ newBalance: number }>('owner:coins_grant', { targetProfileId: t.id, amount, description: 'Owner console grant' });
        print(`gave ${amount} coins to ${t.username} (balance ${d.newBalance})`);
      } else throw new Error(`unknown command: ${cmd} — try help`);
    } catch (e) { print((e as Error).message, 'err'); }
  };

  return (
    <>
      <div ref={scroll} className="mx-term">{lines.map((l, i) => <div key={i} style={{ color: COLOR[l.kind] }}>{l.text}</div>)}</div>
      <form className="mx-inline" onSubmit={e => { e.preventDefault(); void run(input); setInput(''); }}>
        <input className="mx-input" value={input} placeholder="ბრძანება…" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={e => setInput(e.target.value)} />
        <Button type="submit" accent="#ff5c7a" disabled={!input.trim()}>გაშვება</Button>
      </form>
    </>
  );
}
