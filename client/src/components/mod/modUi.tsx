/** Small pieces shared by the quick panel and the full panel. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import '@/components/ui/kit/shared';
import './mod.css';
import { Avatar, EmptyState, ErrorState, Icon, SkeletonRow, type IconName } from '@/components/ui/kit';
import { emitWithAck } from '@/lib/socket';
import { useModQuickStore } from '@/store/modQuickStore';
import { useAuthStore } from '@/store/authStore';
import { LEVEL_SHORT, ago, describeLog, fmtDur, geError, rankOf, type QLog, type Res } from './modShared';

export const useRank = () => useAuthStore(s => (s.profile?.isModerator ? rankOf(s.profile.moderatorLevel) : -1));

/** One request to the server: the data, or a thrown Georgian sentence. */
export async function call<T = unknown>(event: string, payload?: unknown): Promise<T> {
  let r: Res<T>;
  try { r = await emitWithAck<unknown, Res<T>>(event, payload); } catch (e) { throw new Error(geError(e)); }
  if (!r?.ok) throw new Error(geError(r?.error));
  return r.data;
}

/** Runs a one-tap action: says how it went and makes open lists load again. */
export function useDo() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (event: string, payload: unknown, done: string) => {
    const { say, bump } = useModQuickStore.getState();
    setBusy(true);
    try { const data = await call(event, payload); say(done); bump(); return data ?? true; }
    catch (e) { say((e as Error).message, true); return null; }
    finally { setBusy(false); }
  }, []);
  return { busy, run };
}

/**
 * Data of one screen: loads when shown, again after any action (rev) and every `every` ms while the page is visible.
 * A refresh that fails keeps what was already there.
 */
export function useLoad<T>(load: (() => Promise<T>) | null, key: string, every?: number) {
  const rev = useModQuickStore(s => s.rev);
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null; loading: boolean }>({ key, data: null, error: null, loading: true });
  const fn = useRef(load);
  fn.current = load;
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!fn.current) return;
    const n = ++latest.current;
    setState(s => ({ ...s, loading: true }));
    try { const data = await fn.current(); if (n === latest.current) setState({ key, data, error: null, loading: false }); }
    catch (e) { if (n === latest.current) setState(s => ({ key, data: s.key === key ? s.data : null, error: (e as Error).message, loading: false })); }
  }, [key]);
  useEffect(() => { void reload(); }, [reload, rev]);
  useEffect(() => {
    if (!every) return;
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, every);
    return () => window.clearInterval(t);
  }, [reload, every]);
  useEffect(() => () => { latest.current++; }, []);
  const mine = state.key === key;
  return { data: mine ? state.data : null, error: mine ? state.error : null, loading: state.loading, reload };
}

/** Loading, error and empty in one place; the children get data that is there and not empty. */
export function Loaded<T>({ data, error, retry, empty, emptyIcon = 'inbox', isEmpty, children }: {
  data: T | null; error: string | null; retry: () => void; empty?: string; emptyIcon?: IconName; isEmpty?: (d: T) => boolean; children: (d: T) => ReactNode;
}) {
  if (data == null) return error ? <ErrorState text={error} onRetry={retry} /> : <div className="mx-list" data-testid="mx-loading"><SkeletonRow count={4} /></div>;
  if (isEmpty?.(data)) return <EmptyState icon={emptyIcon} title={empty} />;
  return <>{children(data)}</>;
}

export type Tone = 'danger' | 'warn' | 'good' | 'info' | 'muted';
export const Tag = ({ tone = 'muted', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) =>
  <span className="mx-tag" data-tone={tone}>{icon && <Icon name={icon} size={12} weight={2} />}{children}</span>;
export const LevelTag = ({ level }: { level: string | null | undefined }) =>
  level ? <Tag tone={level === 'owner' ? 'warn' : 'info'} icon="crown">{LEVEL_SHORT[level] ?? level}</Tag> : null;

export const Head = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) =>
  <div className="mx-head"><h3>{children}</h3>{aside}</div>;

/** A person in a list: the whole row opens their card. */
export function PersonRow({ pid, name, src, presence, sub, tags, onClick, trail, testId }: {
  pid?: string | null; name: string; src?: string | null; presence?: 'online' | 'offline'; sub?: ReactNode; tags?: ReactNode; onClick?: () => void; trail?: ReactNode; testId?: string;
}) {
  const body = (
    <>
      <Avatar pid={pid} name={name} src={src} size={40} presence={presence} />
      <span className="mx-grow">
        <b className="mx-name">{name}</b>
        {sub && <span className="mx-sub">{sub}</span>}
        {tags && <span className="mx-tags">{tags}</span>}
      </span>
      {trail ?? (onClick && <Icon name="chevronRight" size={16} style={{ opacity: .45, flexShrink: 0 }} />)}
    </>
  );
  return onClick ? <button type="button" className="mx-row" onClick={onClick} data-testid={testId}>{body}</button> : <div className="mx-row" data-testid={testId}>{body}</div>;
}

export function LogRow({ log, showDate }: { log: QLog; showDate?: string }) {
  const openCard = useModQuickStore(s => s.openCard);
  const t = describeLog(log);
  // Rows about a person open their card; rows about a room, or about everybody, do not.
  const person = t.target && ['sanction', 'lift', 'report', 'account'].includes(t.group) && !/^M\.A\.R\.S\./.test(log.reason);
  return (
    <div className="mx-log" data-testid="mx-log" data-action={log.action}>
      <span className="mx-ico" data-tone={t.tone}><Icon name={t.icon} size={18} /></span>
      <div className="mx-grow">
        <div className="mx-logline">
          <b>{log.by}</b> <span>{t.verb}</span>{' '}
          {t.target && (person ? <button type="button" className="mx-link" onClick={() => openCard(log.targetId, log.targetName)}>{t.target}</button> : <b>{t.target}</b>)}
          {log.duration ? <span> · {fmtDur(log.duration)}</span> : null}
        </div>
        {t.note && <div className="mx-sub mx-wrap">{t.note}</div>}
        <div className="mx-time">{showDate ?? ago(log.at)}</div>
      </div>
    </div>
  );
}

/** The result line over the panels. */
export function Flash() {
  const flash = useModQuickStore(s => s.flash);
  const [shown, setShown] = useState<typeof flash>(null);
  useEffect(() => {
    if (!flash) return;
    setShown(flash);
    const t = window.setTimeout(() => setShown(null), 2800);
    return () => window.clearTimeout(t);
  }, [flash]);
  if (!shown) return null;
  return (
    <div className="mx-flash" data-bad={shown.bad || undefined} role={shown.bad ? 'alert' : 'status'} data-testid="mx-flash">
      <Icon name={shown.bad ? 'alert' : 'check'} size={18} />{shown.text}
    </div>
  );
}
