/** A penalty before it is given: reason, step (the one the history suggests is marked), length, and the words the player will read. */
import { useEffect, useRef, useState } from 'react';
import { BottomSheet, Button, Chip } from '@/components/ui/kit';
import { useModQuickStore, type ModAsk } from '@/store/modQuickStore';
import { call, useRank } from './modUi';
import { ACTION_WORD, REASON_TEMPLATES, actionsFor, durationsFor, fmtDur, warningText } from './modShared';

type Sanction = Extract<ModAsk, { kind: 'sanction' }>;
type Act = 'warn' | 'mute' | 'ban';
interface Suggestion { prior: number; index: number; action: Act; minutes: number; capped: boolean }
const STEP_NAME = ['გაფრთხილება', 'მუტი 1 საათით', 'მუტი 1 დღით', 'უფრო ხანგრძლივი (მუტი 7 დღე)'];
const UNDO_EVENT = { warn: 'warn', mute: 'mute', ban: 'ban' } as const;

export function PenaltySheet({ ask }: { ask: Sanction }) {
  const rank = useRank();
  const { setAsk, say, bump, offerUndo } = useModQuickStore.getState();
  const [action, setAction] = useState<Act>(ask.action as Act);
  const [mins, setMins] = useState(ask.action === 'ban' ? 1440 : 60);
  const [text, setText] = useState('');
  const [sug, setSug] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const touched = useRef(false);
  const apply = (s: Suggestion) => { setAction(s.action); if (s.minutes) setMins(s.minutes); };
  useEffect(() => {
    let off = false;
    // A ban was asked for by name: the suggestion is shown, not forced over it.
    call<Suggestion>('modq:suggest', { targetId: ask.targetId }).then(s => { if (off) return; setSug(s); if (!touched.current && ask.action !== 'ban') apply(s); }).catch(() => {});
    return () => { off = true; };
  }, [ask.targetId, ask.action]);
  const pick = (f: () => void) => { touched.current = true; setError(null); f(); };

  const actions = actionsFor(rank).filter((a): a is Act => a !== 'kick');
  const durations = action === 'warn' ? [] : durationsFor(action, rank);
  const minutes = durations.length && !durations.some(d => d.mins === mins) ? durations[0]!.mins : mins;
  const reason = text.trim() || 'მოდერატორის გადაწყვეტილება';

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await call<{ undo: { kind: Act; id: string } | null }>('modq:act', {
        action, targetId: ask.targetId, reason, ...(action === 'warn' ? {} : { minutes }),
        category: REASON_TEMPLATES.find(t => t.text === text.trim())?.category,
      });
      if (useModQuickStore.getState().ask === ask) setAsk(null);
      const done = `${ask.name} — ${ACTION_WORD[action].done}${action === 'warn' ? '' : ` (${fmtDur(minutes * 60)})`}`;
      say(done); bump();
      // Taking a ban back needs the same rank as giving one, which whoever gave it has.
      if (r?.undo) { const u = r.undo; offerUndo(done, () => call('modq:undo', { kind: UNDO_EVENT[u.kind], id: u.id })); }
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <BottomSheet open layer={8600} testId="mx-ask" onClose={() => setAsk(null)} title={`სასჯელი · ${ask.name}`}
      footer={<>
        <Button variant="secondary" onClick={() => setAsk(null)}>დახურვა</Button>
        <Button variant={action === 'ban' ? 'danger' : 'primary'} accent="#ff5c7a" icon={ACTION_WORD[action].icon} loading={busy} onClick={() => void submit()} data-testid="mx-ask-ok">
          {ACTION_WORD[action].confirm}
        </Button>
      </>}>
      <div className="mx mx-sheet-body">
        <div className="mx-head"><h3>მიზეზი</h3></div>
        <div className="mx-chips">
          {REASON_TEMPLATES.map(t => <Chip key={t.text} accent="#ff5c7a" selected={text === t.text} onClick={() => setText(text === t.text ? '' : t.text)}>{t.text}</Chip>)}
        </div>
        <textarea className="mx-area" value={text} rows={2} maxLength={200} data-testid="mx-ask-text" placeholder="ან დაწერე საკუთარი…" onChange={e => setText(e.target.value)} />
        {sug && (
          <button type="button" className="mx-suggest" data-testid="mx-suggest" data-step={sug.index} onClick={() => pick(() => apply(sug))}>
            <b>★ შემოთავაზებული: {STEP_NAME[sug.index]}</b>
            <span>ბოლო 90 დღეში: {sug.prior} სასჯელი{sug.capped ? ' · ვადა შენს დონემდე შემცირდა' : ''}</span>
          </button>
        )}
        <div className="mx-head"><h3>სასჯელი</h3></div>
        <div className="mx-chips" role="radiogroup" aria-label="სასჯელი">
          {actions.map(a => <Chip key={a} role="radio" accent="#ff5c7a" selected={action === a} data-testid={`mx-step-${a}`} onClick={() => pick(() => setAction(a))}>{ACTION_WORD[a].title}</Chip>)}
        </div>
        {durations.length > 0 && (
          <div className="mx-chips" role="radiogroup" aria-label="ვადა">
            {durations.map(d => <Chip key={d.mins} role="radio" accent="#ff5c7a" selected={minutes === d.mins} onClick={() => pick(() => setMins(d.mins))}>{d.label}</Chip>)}
          </div>
        )}
        <div className="mx-head"><h3>მოთამაშე დაინახავს</h3></div>
        <div className="mx-card" data-tone={action === 'ban' ? 'danger' : 'warn'} data-testid="mx-preview">
          <b className="mx-name">{action === 'warn' ? '⚠️ გაფრთხილება' : action === 'mute' ? `🔇 დამუტული ხარ · ${fmtDur(minutes * 60)}` : `⛔ დაბანილი ხარ · ${fmtDur(minutes * 60)}`}</b>
          <span className="mx-text">{action === 'warn' ? warningText(reason) : `მიზეზი: ${reason}`}</span>
        </div>
        {error && <div className="mx-banner" role="alert">{error}</div>}
      </div>
    </BottomSheet>
  );
}
