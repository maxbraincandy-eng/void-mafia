import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Group, RowText, Screen, SwitchRow, tone } from '@/components/ui/menuKit';
import { Icon, Modal, SegmentedControl, type IconName } from '@/components/ui/kit';
import { useSettingsStore } from '@/store/settingsStore';
import { useAuthStore } from '@/store/authStore';
import { socket } from '@/lib/socket';
import { useT } from '@/store/langStore';
import { usePushNotifications } from '@/hooks/usePushNotifications';

interface Props {
  open: boolean;
  onClose: () => void;
}

type Strings = ReturnType<typeof useT>['settingsScreen'];

/** The server answers in English. What we know is said in the player's language; the rest becomes the plain "it failed". */
const ERRORS: Record<string, keyof Strings> = {
  'Not authenticated.': 'errAuth', 'Not authenticated for this account.': 'errAuth',
  'Password must be at most 72 bytes.': 'errPwLong', 'Player not found.': 'errNotFound', 'Profile not found.': 'errNotFound',
  'No password set on this account.': 'errNoPw', 'Current password is incorrect.': 'errWrongPw',
  'Invalid name.': 'errBadName', 'Name must be 2–20 characters.': 'errNameLen', 'Name contains invalid characters.': 'errNameChars',
  'Add another sign-in method before disconnecting this one.': 'errNeedOther',
  'This account is already linked to a different player.': 'errOtherPlayer',
};
const explain = (t: Strings, error: unknown, fallback: keyof Strings): string => {
  const e = typeof error === 'string' ? error : '';
  return /[\u10A0-\u10FF]/.test(e) ? e : t[ERRORS[e] ?? fallback];
};

/** A row that carries its own control under or beside the words. */
function ControlRow({ icon, color, label, sub, children }: { icon: IconName; color: string; label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="vms-control" style={tone(color)}>
      <div className="vms-control-head">
        <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
        <RowText label={label} sub={sub} />
      </div>
      {children}
    </div>
  );
}

/** A row that opens a small form in place. */
function Fold({ icon, color, label, open, onToggle, children, testId }: { icon: IconName; color: string; label: string; open: boolean; onToggle: () => void; children: ReactNode; testId: string }) {
  return (
    <div style={tone(color)}>
      <button type="button" className="vmm-row" aria-expanded={open} onClick={onToggle} data-testid={testId}>
        <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
        <RowText label={label} />
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} weight={2} className="vmm-chev" />
      </button>
      {open && children}
    </div>
  );
}

const Msg = ({ ok, err }: { ok: string; err: string }) => (
  <>
    {err && <p className="vms-msg" data-bad role="alert">{err}</p>}
    {ok && <p className="vms-msg" role="status">{ok}</p>}
  </>
);

// ── Change name ───────────────────────────────────────────────────────

function ChangeName() {
  const { profile, changeName } = useAuthStore();
  const t = useT().settingsScreen;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setErr(''); setOk('');
    const res = await changeName(name.trim());
    setBusy(false);
    if (res.ok) { setOk(t.nameSaved); setName(''); setTimeout(() => setOk(''), 3000); }
    else setErr(explain(t, res.error, 'nameFail'));
  };

  return (
    <Fold icon="edit" color="#c084fc" label={`${t.changeName}${profile?.username ? ` · ${profile.username}` : ''}`} open={open}
      onToggle={() => { setOpen(o => !o); setErr(''); setOk(''); setName(''); }} testId="settings-name">
      <form onSubmit={submit} className="vms-form">
        <input className="vms-input" type="text" placeholder={t.newName} aria-label={t.newName} value={name} onChange={e => setName(e.target.value)} maxLength={20} />
        <Msg ok={ok} err={err} />
        <div className="vms-actions">
          <button type="button" className="vms-ghost" onClick={() => { setOpen(false); setErr(''); setOk(''); setName(''); }}>{t.cancel}</button>
          <button type="submit" className="vms-primary" disabled={!name.trim() || busy}>{busy ? t.saving : t.save}</button>
        </div>
      </form>
    </Fold>
  );
}

// ── Change password ───────────────────────────────────────────────────

function ChangePassword() {
  const { uid } = useAuthStore();
  const t = useT().settingsScreen;
  const [pw, setPw] = useState(['', '', '']);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState('');
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const [current, next, again] = pw as [string, string, string];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOk('');
    if (next !== again) { setErr(t.pwMismatch); return; }
    if (next.length < 6) { setErr(t.pwShort); return; }
    setBusy(true); setErr('');
    try {
      const res = await new Promise<any>(resolve => {
        (socket as any).emit('player:change_password', { uid, currentPassword: current, newPassword: next }, resolve);
      });
      if (!res.ok) throw new Error(res.error);
      if (res.sessionToken) localStorage.setItem('void-mafia-session-token', res.sessionToken);
      setOk(t.pwDone);
      setPw(['', '', '']);
    } catch (e: any) {
      setErr(explain(t, e?.message, 'pwFail'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Fold icon="lock" color="#60a5fa" label={t.changePw} open={open} onToggle={() => { setOpen(o => !o); setErr(''); setOk(''); }} testId="settings-password">
      <form onSubmit={submit} className="vms-form">
        {[t.curPw, t.newPw, t.confirmPw].map((label, i) => (
          <input key={i} className="vms-input" type="password" placeholder={label} aria-label={label} value={pw[i]}
            autoComplete={i === 0 ? 'current-password' : 'new-password'} onChange={e => setPw(p => p.map((v, j) => (j === i ? e.target.value : v)))} />
        ))}
        <Msg ok={ok} err={err} />
        <div className="vms-actions">
          <button type="button" className="vms-ghost" onClick={() => { setOpen(false); setErr(''); setOk(''); }}>{t.cancel}</button>
          <button type="submit" className="vms-primary" disabled={!current || !next || !again || busy}>{busy ? t.saving : t.save}</button>
        </div>
      </form>
    </Fold>
  );
}

// ── Connected accounts ────────────────────────────────────────────────

interface LinkedProvider { provider: string; email: string | null; displayName: string | null; }

const ACCOUNTS: { id: 'google' | 'facebook' | 'apple'; name: string; icon: ReactNode }[] = [
  {
    id: 'google', name: 'Google',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
      </svg>
    ),
  },
  {
    id: 'facebook', name: 'Facebook',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="#1877F2" aria-hidden>
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
  {
    id: 'apple', name: 'Apple',
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden>
        <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11" />
      </svg>
    ),
  },
];

/** Coming back from Google / Facebook / Apple, the address says how it went. Read once, then cleared. */
function oauthAnswer(): { linked: string | null; error: string | null } {
  const params = new URLSearchParams(window.location.search);
  const out = { linked: params.get('oauth_linked'), error: params.get('oauth_error') };
  if (out.linked || out.error) window.history.replaceState({}, '', window.location.pathname + window.location.hash);
  return out;
}

function Accounts() {
  const { uid } = useAuthStore();
  const t = useT().settingsScreen;
  const [providers, setProviders] = useState<LinkedProvider[]>([]);
  const [ok, setOk] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const { linked, error } = oauthAnswer();
    if (linked) {
      setOk(t.oauthOk.replace('{p}', ACCOUNTS.find(a => a.id === linked)?.name ?? linked));
      setTimeout(() => setOk(''), 4000);
    }
    if (error) {
      setErr(explain(t, error === '1' ? '' : error, 'oauthFail'));
      setTimeout(() => setErr(''), 5000);
    }
  }, []);

  useEffect(() => {
    if (!uid) return;
    const token = localStorage.getItem('void-mafia-session-token');
    if (!token) return;
    fetch('/api/auth/linked', { headers: { Authorization: `Bearer ${token}` }, credentials: 'include' })
      .then(r => r.json())
      .then(data => { if (data.ok) setProviders(data.providers); })
      .catch(() => {});
  }, [uid]);

  const link = async (provider: 'google' | 'facebook' | 'apple') => {
    if (!uid) return;
    try {
      const token = localStorage.getItem('void-mafia-session-token');
      if (!token) throw new Error('no session');
      const response = await fetch('/api/auth/init-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error('not verified');
      window.location.href = `/api/auth/${provider}?link=1`;
    } catch { setErr(t.linkStartFail); }
  };

  const unlink = async (provider: string) => {
    if (!uid) return;
    setErr('');
    try {
      const token = localStorage.getItem('void-mafia-session-token');
      if (!token) { setErr(t.errAuth); return; }
      const res = await fetch(`/api/auth/unlink/${provider}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) setProviders(prev => prev.filter(p => p.provider !== provider));
      else setErr(explain(t, data.error, 'unlinkFail'));
    } catch { setErr(t.unlinkFail); }
  };

  return (
    <div className="vmm-card">
      <p className="vms-caption">{t.linked}</p>
      {(ok || err) && <div style={{ padding: '0 14px 8px' }}><Msg ok={ok} err={err} /></div>}
      {ACCOUNTS.map(acc => {
        const linked = providers.find(p => p.provider === acc.id);
        return (
          <div key={acc.id} className="vmm-row vms-account">
            <span className="vmm-ic" style={tone('#94a3b8')}>{acc.icon}</span>
            <RowText label={acc.name} sub={linked ? linked.email ?? linked.displayName ?? t.connected : undefined} />
            <button type="button" className="vms-ghost" data-bad={linked ? 'true' : undefined} onClick={() => (linked ? unlink(acc.id) : link(acc.id))}>
              {linked ? t.disconnect : t.connect}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ── The screen ────────────────────────────────────────────────────────

export function SettingsPanel({ open, onClose }: Props) {
  const s = useSettingsStore();
  const { profile } = useAuthStore();
  const t = useT().settingsScreen;
  const push = usePushNotifications();
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Screen open={open} onClose={() => { if (!asking) onClose(); }} title={t.title} testId="settings-screen">
        <Group title={t.audio} n={0}>
          <div className="vmm-card">
            <SwitchRow icon="volume" color="#34d399" label={t.sfx} on={s.sfxEnabled} onChange={v => s.update({ sfxEnabled: v })} />
            <SwitchRow icon="music" color="#f472b6" label={t.music} on={s.musicEnabled} onChange={v => s.update({ musicEnabled: v })} />
            <SwitchRow icon="bell" color="#fbbf24" label={t.notifSounds} on={s.notificationSounds} onChange={v => s.update({ notificationSounds: v })} />
            <ControlRow icon="volume" color="#38bdf8" label={t.volume} sub={`${s.sfxVolume}%`}>
              <input className="vms-range" type="range" min={0} max={100} value={s.sfxVolume} aria-label={t.volume}
                style={{ backgroundSize: `${s.sfxVolume}% 100%` }} onChange={e => s.update({ sfxVolume: Number(e.target.value) })} />
            </ControlRow>
          </div>
        </Group>

        <Group title={t.game} n={1}>
          <div className="vmm-card">
            <SwitchRow icon="check" color="#34d399" label={t.autoReady} sub={t.autoReadySub} on={s.autoReady} onChange={v => s.update({ autoReady: v })} />
            <SwitchRow icon="eye" color="#a78bfa" label={t.roleAnim} sub={t.roleAnimSub} on={s.showRoleAnimation} onChange={v => s.update({ showRoleAnimation: v })} />
            <ControlRow icon="clock" color="#f97316" label={t.timer}>
              <SegmentedControl<'bar' | 'countdown'> label={t.timer} value={s.timerStyle} onChange={v => s.update({ timerStyle: v })}
                options={[{ value: 'bar', label: t.bar }, { value: 'countdown', label: t.countdown }]} />
            </ControlRow>
            <SwitchRow icon="chat" color="#22d3ee" label={t.stamps} sub={t.stampsSub} on={s.showChatTimestamps} onChange={v => s.update({ showChatTimestamps: v })} />
            <ControlRow icon="edit" color="#e879f9" label={t.lastWill} sub={t.lastWillSub}>
              <textarea className="vms-input vms-area" value={s.defaultLastWill} onChange={e => s.update({ defaultLastWill: e.target.value })}
                maxLength={200} rows={3} placeholder={t.lastWillPh} aria-label={t.lastWill} />
              <p className="vms-count">{s.defaultLastWill.length}/200</p>
            </ControlRow>
          </div>
        </Group>

        <Group title={t.privacy} n={2}>
          <div className="vmm-card">
            <ControlRow icon="userPlus" color="#60a5fa" label={t.friendReq} sub={t.friendReqSub}>
              <SegmentedControl<'everyone' | 'nobody'> label={t.friendReq} value={s.friendRequestsFrom} onChange={v => s.update({ friendRequestsFrom: v })}
                options={[{ value: 'everyone', label: t.everyone }, { value: 'nobody', label: t.nobody }]} />
            </ControlRow>
            <ControlRow icon="chat" color="#818cf8" label={t.dms} sub={t.dmsSub}>
              <SegmentedControl<'everyone' | 'friends' | 'nobody'> label={t.dms} value={s.dmsFrom} onChange={v => s.update({ dmsFrom: v })}
                options={[{ value: 'everyone', label: t.everyone }, { value: 'friends', label: t.friends }, { value: 'nobody', label: t.nobody }]} />
            </ControlRow>
            <SwitchRow icon="globe" color="#34d399" label={t.online} sub={t.onlineSub} on={s.showOnlineStatus} onChange={v => s.update({ showOnlineStatus: v })} />
          </div>
        </Group>

        <Group title={t.notifications} n={3}>
          <div className="vmm-card">
            {push.isSupported && (
              <SwitchRow icon="bell" color="#fbbf24" label={t.push}
                sub={push.permission === 'denied' ? t.pushDenied : push.isSubscribed ? t.pushOn : t.pushOff}
                on={push.isSubscribed} onChange={v => (v ? push.subscribe() : push.unsubscribe())} testId="settings-push" />
            )}
            <SwitchRow icon="gamepad" color="#34d399" label={t.invites} on={s.notifyGameInvites} onChange={v => s.update({ notifyGameInvites: v })} />
            <SwitchRow icon="userPlus" color="#60a5fa" label={t.friendReq} on={s.notifyFriendRequests} onChange={v => s.update({ notifyFriendRequests: v })} />
            <SwitchRow icon="chat" color="#818cf8" label={t.dms} on={s.notifyDMs} onChange={v => s.update({ notifyDMs: v })} />
          </div>
        </Group>

        <Group title={t.access} n={4}>
          <div className="vmm-card">
            <SwitchRow icon="wind" color="#94a3b8" label={t.motion} sub={t.motionSub} on={s.reduceAnimations} onChange={v => s.update({ reduceAnimations: v })} />
            <SwitchRow icon="textSize" color="#22d3ee" label={t.large} sub={t.largeSub} on={s.largeText} onChange={v => s.update({ largeText: v })} />
          </div>
        </Group>

        <Group title={t.account} n={5}>
          <div className="vmm-card">
            <ChangeName />
            {!!profile && <ChangePassword />}
          </div>
          <Accounts />
        </Group>

        <button type="button" className="vms-reset" onClick={() => setAsking(true)} data-testid="settings-reset">
          <Icon name="refresh" size={17} weight={2} />{t.reset}
        </button>
      </Screen>

      <Modal open={asking} onClose={() => setAsking(false)} title={t.reset} layer={900} testId="settings-reset-ask">
        <div className="vmk vmm vms-ask">
          <p>{t.resetAsk}</p>
          <div className="vms-actions">
            <button type="button" className="vms-ghost" onClick={() => setAsking(false)}>{t.cancel}</button>
            <button type="button" className="vms-primary" data-bad="true" onClick={() => { s.reset(); setAsking(false); }} data-testid="settings-reset-yes">{t.resetYes}</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
