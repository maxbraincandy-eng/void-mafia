/** Everything the staff may see and do about one person, above whichever panel opened it. */
import { useState } from 'react';
import { Avatar, BottomSheet, Button, Chip } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import { useModQuickStore } from '@/store/modQuickStore';
import type { ModPlayerDetail, ModeratorLevel } from '@/types/index';
import { Head, Loaded, LevelTag, Tag, call, useDo, useLoad, useRank, LogRow } from './modUi';
import { ACTION_WORD, LEVEL_NAME, REPORT_REASON, REPORT_STATUS, actionsFor, ago, fmtDate, niceReason, rankOf, timeLeft, type QLog } from './modShared';

interface Extra {
  online: boolean; where: string | null;
  reports: Array<{ id: string; reporterName: string; reason: string; details: string; status: string; at: number }>;
  history: Array<Omit<QLog, 'targetId' | 'targetName'>> | null;
}
interface AuthAccount { provider: string; email: string | null; display_name: string | null; provider_user_id: string }

export function PlayerCard() {
  const card = useModQuickStore(s => s.card);
  const close = useModQuickStore(s => s.closeCard);
  if (!card) return null;
  return (
    <BottomSheet open layer={8600} onClose={close} title={card.name} subtitle="მოთამაშის ბარათი" testId="mx-card">
      <Body key={card.id} id={card.id} />
    </BottomSheet>
  );
}

function Body({ id }: { id: string }) {
  const { data, error, reload } = useLoad(async () => {
    const [detail, extra] = await Promise.all([
      call<ModPlayerDetail>('mod:get_player_detail', { targetProfileId: id }),
      call<Extra>('modq:card', { targetId: id }),
    ]);
    return { detail, extra };
  }, `card:${id}`);
  return <div className="mx mx-sheet-body"><Loaded data={data} error={error} retry={reload}>{d => <Content {...d} />}</Loaded></div>;
}

function Content({ detail, extra }: { detail: ModPlayerDetail; extra: Extra }) {
  const p = detail.profile;
  const rank = useRank();
  const me = useAuthStore(s => s.profile?.id);
  const { setAsk, say } = useModQuickStore.getState();
  const { busy, run } = useDo();
  const [note, setNote] = useState('');
  const [auth, setAuth] = useState<AuthAccount[] | null>(null);
  const actable = p.id !== me && rankOf(p.moderatorLevel) < rank;
  const target = { targetProfileId: p.id };

  const confirmDo = (title: string, text: string, confirm: string, event: string, payload: object, done: string, danger = false) =>
    setAsk({ kind: 'confirm', title, text, confirm, danger, run: async () => { await call(event, payload); return done; } });

  const restrictions = [
    detail.ban && { kind: 'ban', label: 'ბანი', r: detail.ban, can: rank >= 1, lift: 'ბანის მოხსნა', action: 'unban' },
    detail.mute && { kind: 'mute', label: 'მუტი', r: detail.mute, can: true, lift: 'მუტის მოხსნა', action: 'unmute' },
  ].filter(Boolean) as Array<{ kind: string; label: string; r: NonNullable<ModPlayerDetail['ban']>; can: boolean; lift: string; action: string }>;

  return (
    <>
      <div className="mx-row" style={{ border: 0, background: 'transparent', padding: 0 }}>
        <Avatar pid={p.id} name={p.username} src={p.avatarUrl ?? undefined} size={56} presence={extra.online ? 'online' : 'offline'} />
        <span className="mx-grow">
          <span className="mx-sub" data-testid="mx-where">{extra.online ? (extra.where ? `ახლა: ${extra.where}` : 'ონლაინ') : p.lastSeenAt ? `ოფლაინ · ${ago(p.lastSeenAt)}` : 'ოფლაინ'}</span>
          <span className="mx-sub">{p.publicId != null ? `#${p.publicId} · ` : ''}დონე {p.level ?? 1}{p.joinedAt ? ` · შემოვიდა ${fmtDate(p.joinedAt).slice(0, 10)}` : ''}</span>
          <span className="mx-tags">
            <LevelTag level={p.moderatorLevel} />
            {detail.ban && <Tag tone="danger" icon="ban">დაბანილია</Tag>}
            {detail.mute && <Tag tone="warn" icon="micOff">დამუტულია</Tag>}
            {detail.accountFrozen && <Tag tone="info" icon="lock">გაყინულია</Tag>}
          </span>
        </span>
      </div>

      <div className="mx-tiles">
        <div className="mx-tile"><b>{p.stats.gamesPlayed}</b><span>თამაში</span></div>
        <div className="mx-tile"><b>{p.stats.wins}</b><span>მოგება</span></div>
        <div className="mx-tile" data-tone={detail.reportCount > 2 ? 'danger' : undefined}><b>{detail.reportCount}</b><span>ჩივილი მასზე</span></div>
      </div>

      <div className="mx-actions">
        {p.friendCode && <Button variant="secondary" size="sm" icon="copy" onClick={() => void navigator.clipboard?.writeText(p.friendCode!).then(() => say('კოდი დაკოპირდა'))}>კოდი {p.friendCode}</Button>}
        <Button variant="secondary" size="sm" icon="user" onClick={() => useSocialStore.getState().openProfile(p.id)}>სრული პროფილი</Button>
      </div>

      {restrictions.map(x => (
        <div key={x.kind} className="mx-card" data-tone={x.kind === 'ban' ? 'danger' : 'warn'}>
          <b className="mx-name">{x.label} · {timeLeft(x.r.expiresAt)}</b>
          <span className="mx-sub">{niceReason(x.r.reason) || 'მიზეზი არ არის'} · {x.r.issuedByName} · {fmtDate(x.r.expiresAt)}-მდე</span>
          {x.can && actable && <Button variant="secondary" size="sm" icon="check" disabled={busy}
            onClick={() => confirmDo(x.lift, `${p.username}: შეზღუდვა მაშინვე მოიხსნება.`, x.lift, 'modq:act', { action: x.action, targetId: p.id }, `${p.username}: ${x.label} მოხსნილია`)}>{x.lift}</Button>}
        </div>
      ))}

      <Head>სანქცია</Head>
      {actable ? (
        <div className="mx-actions">
          {actionsFor(rank).map(a => (
            <Button key={a} variant={a === 'ban' ? 'danger' : 'secondary'} size="sm" icon={ACTION_WORD[a].icon} data-testid={`mx-do-${a}`}
              onClick={() => setAsk({ kind: 'sanction', action: a, targetId: p.id, name: p.username })}>
              {a === 'kick' ? 'გაგდება' : ACTION_WORD[a].title}
            </Button>
          ))}
        </div>
      ) : <p className="mx-note">{p.id === me ? 'საკუთარ ანგარიშზე სანქციას ვერ დაადებ.' : 'თანაბარი ან უფრო მაღალი დონის მოდერატორზე ვერ იმოქმედებ.'}</p>}

      <div className="mx-actions">
        <Button variant="ghost" size="sm" icon="mic" disabled={busy} onClick={() => void run('mod:voice_clear_forced_mute', target, 'ხმა ჩართულია')}>ხმის ჩართვა</Button>
        <Button variant="ghost" size="sm" icon="refresh" disabled={busy} onClick={() => void run('mod:voice_force_reconnect', target, 'ხმის ხელახლა დაკავშირება გაიგზავნა')}>ხმის გადაბმა</Button>
      </div>

      {rank >= 1 && (actable || p.id === me) && (
        <div className="mx-actions">
          <Button variant="secondary" size="sm" icon="user" onClick={() => setAsk({
            kind: 'confirm', title: `სახელის შეცვლა · ${p.username}`, confirm: 'შეცვალე',
            input: { label: 'ახალი სახელი', required: true, max: 24 },
            run: async name => { await call('mod:rename_player', { ...target, newName: name, reason: 'შეუფერებელი სახელი' }); return `ახალი სახელი: ${name}`; },
          })}>სახელის შეცვლა</Button>
          {detail.accountFrozen
            ? <Button variant="secondary" size="sm" icon="check" onClick={() => confirmDo('ანგარიშის გალღობა', `${p.username} ისევ შეძლებს შესვლას.`, 'გალღობა', 'mod:unfreeze_account', target, 'ანგარიში გალღობილია')}>გალღობა</Button>
            : <Button variant="secondary" size="sm" icon="lock" onClick={() => setAsk({
              kind: 'confirm', title: `ანგარიშის გაყინვა · ${p.username}`, text: 'ანგარიში გაიყინება, სანამ ვინმე არ გაალღობს.', confirm: 'გაყინე', danger: true,
              input: { label: 'მიზეზი', required: true },
              run: async reason => { await call('mod:freeze_account', { ...target, reason }); return 'ანგარიში გაყინულია'; },
            })}>გაყინვა</Button>}
        </div>
      )}

      <Head>მოდერატორების ჩანაწერები</Head>
      <div className="mx-list" data-testid="modq-notes">
        {detail.notes.length === 0 && <p className="mx-note">ჩანაწერები ჯერ არ არის.</p>}
        {detail.notes.map(n => (
          <div key={n.id} className="mx-card"><span className="mx-text mx-wrap">{n.note}</span><span className="mx-time">{n.modName} · {ago(n.createdAt)}</span></div>
        ))}
        <div className="mx-inline">
          <input className="mx-input" value={note} maxLength={1000} placeholder="ახალი ჩანაწერი…" onChange={e => setNote(e.target.value)} />
          <Button accent="#ff5c7a" disabled={!note.trim() || busy} onClick={() => void run('mod:add_note', { ...target, note: note.trim() }, 'ჩანაწერი დაემატა').then(ok => { if (ok) setNote(''); })}>დამატება</Button>
        </div>
      </div>

      {detail.warnings.length > 0 && (
        <>
          <Head>გაფრთხილებები · {detail.warnings.length}</Head>
          <div className="mx-list">
            {detail.warnings.slice(0, 10).map(w => (
              <div key={w.id} className="mx-card"><span className="mx-text">{niceReason(w.reason) || 'გაფრთხილება'}</span><span className="mx-time">{w.issuedByName} · {ago(w.issuedAt)}</span></div>
            ))}
          </div>
        </>
      )}

      {extra.reports.length > 0 && (
        <>
          <Head>ჩივილები მასზე</Head>
          <div className="mx-list">
            {extra.reports.map(r => (
              <div key={r.id} className="mx-card">
                <span className="mx-tags"><Tag tone="danger">{REPORT_REASON[r.reason] ?? r.reason}</Tag><Tag>{REPORT_STATUS[r.status] ?? r.status}</Tag></span>
                {r.details && <span className="mx-text">{r.details}</span>}
                <span className="mx-time">{r.reporterName} · {ago(r.at)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {extra.history && (
        <>
          <Head>მოდერაციის ისტორია</Head>
          <div className="mx-list">
            {extra.history.length === 0 && <p className="mx-note">ამ მოთამაშეზე ქმედება არ ყოფილა.</p>}
            {extra.history.map(h => <LogRow key={h.id} log={{ ...h, targetId: p.id, targetName: '' }} />)}
          </div>
        </>
      )}

      {rank >= 3 && (
        <>
          <Head>როლი (მხოლოდ მფლობელი)</Head>
          <div className="mx-chips">
            {([null, 'moderator', 'senior_moderator', 'admin', 'owner'] as Array<ModeratorLevel | null>).map(level => (
              <Chip key={level ?? 'none'} accent="#ffc15a" selected={(p.moderatorLevel ?? null) === level}
                onClick={() => { if ((p.moderatorLevel ?? null) !== level) confirmDo('როლის შეცვლა', `${p.username} → ${level ? LEVEL_NAME[level] : 'როლის გარეშე'}`, 'დადასტურება', 'mod:set_mod_level', { ...target, level }, 'როლი შეიცვალა', true); }}>
                {level ? LEVEL_NAME[level] : 'როლის გარეშე'}
              </Chip>
            ))}
          </div>
          <Head>შესვლის ანგარიშები (მხოლოდ მფლობელი)</Head>
          {!auth ? <Button variant="secondary" size="sm" icon="eye" onClick={() => void call<{ accounts: AuthAccount[] }>('mod:get_player_auth_info', target).then(d => setAuth(d.accounts)).catch(e => say(e.message, true))}>ჩვენება</Button>
            : auth.length === 0 ? <p className="mx-note">მიბმული ანგარიში არ არის.</p>
            : auth.map(a => (
              <div key={a.provider + a.provider_user_id} className="mx-card">
                <b className="mx-name">{a.provider}{a.display_name ? ` · ${a.display_name}` : ''}</b>
                {a.email && <span className="mx-text">{a.email}</span>}
                <span className="mx-time">{a.provider_user_id}</span>
              </div>
            ))}
        </>
      )}
      <p className="mx-note" style={{ opacity: .6 }}>ID: {p.id}</p>
    </>
  );
}
