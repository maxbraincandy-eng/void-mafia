/** The one place the admin tools ask before acting: the sanction form (duration + reason templates) or a confirmation. */
import { useEffect, useState } from 'react';
import { BottomSheet, Button, Chip } from '@/components/ui/kit';
import { useModQuickStore, type ModAsk } from '@/store/modQuickStore';
import { call, useRank } from './modUi';
import { ACTION_WORD, REASON_TEMPLATES, durationsFor, fmtDur } from './modShared';

export function AskSheet() {
  const ask = useModQuickStore(s => s.ask);
  // A new question starts with empty fields.
  return ask ? <Form key={ask.kind === 'sanction' ? `${ask.action}:${ask.targetId}` : ask.title} ask={ask} /> : null;
}

function Form({ ask }: { ask: ModAsk }) {
  const rank = useRank();
  const { setAsk, say, bump } = useModQuickStore.getState();
  const timed = ask.kind === 'sanction' && (ask.action === 'mute' || ask.action === 'ban') ? ask.action : null;
  const durations = timed ? durationsFor(timed, rank) : [];
  const [mins, setMins] = useState(timed === 'mute' ? 15 : 1440);
  const [text, setText] = useState(ask.kind === 'confirm' ? ask.input?.initial ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setError(null); }, [text, mins]);

  const word = ask.kind === 'sanction' ? ACTION_WORD[ask.action] : null;
  const input = ask.kind === 'confirm' ? ask.input : null;
  const danger = ask.kind === 'sanction' ? ask.action === 'ban' || ask.action === 'kick' : !!ask.danger;
  const missing = !!input?.required && !text.trim();

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      let done: string | void;
      if (ask.kind === 'sanction') {
        const reason = text.trim();
        await call('modq:act', {
          action: ask.action, targetId: ask.targetId, reason: reason || undefined, ...(timed ? { minutes: mins } : {}),
          category: REASON_TEMPLATES.find(t => t.text === reason)?.category,
        });
        done = `${ask.name} — ${ACTION_WORD[ask.action].done}${timed ? ` (${fmtDur(mins * 60)})` : ''}`;
      } else done = await ask.run(text.trim());
      if (useModQuickStore.getState().ask === ask) setAsk(null);
      if (done) say(done);
      bump();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };

  return (
    <BottomSheet open layer={8600} testId="mx-ask" onClose={() => setAsk(null)}
      title={ask.kind === 'sanction' ? `${word!.title} · ${ask.name}` : ask.title}
      footer={<>
        <Button variant="secondary" onClick={() => setAsk(null)}>გაუქმება</Button>
        <Button variant={danger ? 'danger' : 'primary'} accent="#ff5c7a" icon={word?.icon} loading={busy} disabled={missing} onClick={() => void submit()} data-testid="mx-ask-ok">
          {ask.kind === 'sanction' ? word!.confirm : ask.confirm}
        </Button>
      </>}>
      <div className="mx mx-sheet-body">
        {ask.kind === 'confirm' && ask.text && <p className="mx-text">{ask.text}</p>}
        {ask.kind === 'sanction' && ask.action === 'kick' && <p className="mx-note">გაგდება მუშაობს მხოლოდ კლასიკური მაფიის ოთახში. სხვა თამაშებში გამოიყენე მუტი ან ბანი.</p>}
        {timed && (
          <>
            <div className="mx-head"><h3>ვადა</h3></div>
            <div className="mx-chips" role="radiogroup" aria-label="ვადა">
              {durations.map(d => <Chip key={d.mins} role="radio" accent="#ff5c7a" selected={mins === d.mins} onClick={() => setMins(d.mins)}>{d.label}</Chip>)}
            </div>
          </>
        )}
        {(ask.kind === 'sanction' || input) && (
          <>
            <div className="mx-head"><h3>{ask.kind === 'sanction' ? 'მიზეზი (მოთამაშე დაინახავს)' : input!.label}</h3></div>
            {(ask.kind === 'sanction' ? REASON_TEMPLATES.map(t => t.text) : input!.templates)?.length ? (
              <div className="mx-chips">
                {(ask.kind === 'sanction' ? REASON_TEMPLATES.map(t => t.text) : input!.templates!).map(t =>
                  <Chip key={t} accent="#ff5c7a" selected={text === t} onClick={() => setText(text === t ? '' : t)}>{t}</Chip>)}
              </div>
            ) : null}
            <textarea className="mx-area" value={text} rows={2} maxLength={input?.max ?? 200} data-testid="mx-ask-text"
              placeholder={ask.kind === 'sanction' ? 'ან დაწერე საკუთარი…' : input!.placeholder} onChange={e => setText(e.target.value)} />
          </>
        )}
        {error && <div className="mx-banner" role="alert">{error}</div>}
      </div>
    </BottomSheet>
  );
}
