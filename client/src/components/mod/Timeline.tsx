/** One strip of everything that has happened with a player, newest first. */
import { useState } from 'react';
import { Button } from '@/components/ui/kit';
import { Head, Loaded, Tag, call, useLoad } from './modUi';
import { REPORT_REASON, REPORT_STATUS, TIMELINE_WORD, ago, fmtDur, niceReason, type TimelineItem } from './modShared';

export function Timeline({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => call<{ items: TimelineItem[] }>('modq:history', { targetId: id }), `history:${id}`);
  const [all, setAll] = useState(false);
  return (
    <>
      <Head aside={data ? <Tag>{data.items.length}</Tag> : null}>ისტორია</Head>
      <Loaded data={data} error={error} retry={reload}>
        {d => d.items.length === 0 ? <p className="mx-note">ისტორია სუფთაა.</p> : (
          <div className="mx-timeline" data-testid="mx-timeline">
            {(all ? d.items : d.items.slice(0, 8)).map(i => (
              <div key={i.id} className="mx-tl" data-kind={i.kind} data-testid="mx-tl">
                <b>{TIMELINE_WORD[i.kind]}{i.seconds ? ` · ${fmtDur(i.seconds)}` : ''}{i.active ? ' · მოქმედი' : ''}{i.status ? ` · ${REPORT_STATUS[i.status] ?? i.status}` : ''}</b>
                <span className="mx-text mx-wrap">{i.kind === 'report' ? REPORT_REASON[i.text] ?? i.text : niceReason(i.text) || '—'}</span>
                <span className="mx-time">{i.by} · {ago(i.at)}</span>
              </div>
            ))}
            {!all && d.items.length > 8 && <Button size="sm" variant="secondary" onClick={() => setAll(true)}>მეტის ჩვენება ({d.items.length})</Button>}
          </div>
        )}
      </Loaded>
    </>
  );
}
