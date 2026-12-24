/** Voidgram «ივენთები»: live lectures and meetups — on now, coming, and past. */
import { memo, useEffect, useState } from 'react';
import { useRefreshOnReturn } from '@/components/community/paneActive';
import { Button, EmptyState, SkeletonRow } from '@/components/ui/kit';
import { useLangStore } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useEventStore, evAsk } from '@/store/eventStore';
import type { CommunityEvent } from '@/types/index';
import { useEventText } from '@/components/events/strings';
import { isSoon, until, whenShort, type EvLang } from '@/components/events/format';
import { Cover, Face } from '@/components/events/parts';
import { EventForm } from '@/components/events/EventForm';
import { warmMic } from '@/components/events/EventHost';

function Card({ e, lang, now, onOpen }: { e: CommunityEvent; lang: EvLang; now: number; onOpen: () => void }) {
  const t = useEventText();
  const myId = useAuthStore(s => s.profile?.id);
  const [busy, setBusy] = useState(false);
  const live = e.phase === 'live';
  const soon = e.phase === 'upcoming' && isSoon(e.eventAt, now);
  const mine = e.createdBy === myId;
  const full = !e.joinedByMe && e.capacity > 0 && e.participantCount >= e.capacity;
  const act = async () => {
    if (live) { void warmMic(mine); if (!(await useEventStore.getState().enter(e.id))) onOpen(); return; }
    if (mine) return onOpen();
    setBusy(true);
    try { await evAsk('ev:rsvp', { id: e.id, going: !e.joinedByMe }); await useEventStore.getState().refresh(); }
    catch (err: any) { useEventStore.getState().say(err.message); }
    finally { setBusy(false); }
  };
  return (
    <article className="ev-card" data-hot={live || soon || undefined} data-testid="ev-card">
      <button type="button" className="ev-open" onClick={onOpen} data-testid="ev-open">
        <Cover cover={e.cover} field={e.field}>
          <div className="ev-chips">
            {live && <span className="ev-chip" data-red><span className="ev-dot" />{t.live}</span>}
            <span className="ev-chip">{t.fields[e.field] ?? t.fields.other}</span>
          </div>
        </Cover>
        <div className="ev-body">
          <h3 className="ev-clamp">{e.title}</h3>
          <div className="ev-who">
            <Face pid={e.createdBy} name={e.createdByName} avatar={e.createdByAvatar} avatarUrl={e.createdByAvatarUrl} size={34} />
            <div><b className="ev-one">{e.createdByName}</b><small className="ev-one">{e.speakerTitle || t.speaker}</small></div>
          </div>
          <div className="ev-when" data-hot={live || soon || undefined}>
            <span>{whenShort(e.eventAt, lang, now)}</span>
            <span>· {live ? t.liveNow : until(e.eventAt, lang, now) || t.minutes(e.durationMin)}</span>
          </div>
        </div>
      </button>
      <div className="ev-foot">
        <span className="ev-one">{e.capacity ? t.seats(e.participantCount, e.capacity) : t.goingCount(e.participantCount)}</span>
        <Button size="sm" variant={live ? 'primary' : e.joinedByMe || mine ? 'secondary' : 'tonal'} accent={live ? '#ff2d55' : undefined} loading={busy} disabled={!live && !mine && full} onClick={act} data-testid="ev-card-act">
          {live ? t.enter : mine ? t.start : e.joinedByMe ? t.goingDone : full ? t.full : t.going}
        </Button>
      </div>
    </article>
  );
}

export const EventsTab = memo(function EventsTab(): JSX.Element {
  const t = useEventText();
  const lang = useLangStore(s => s.lang);
  const events = useEventStore(s => s.events);
  const loaded = useEventStore(s => s.loaded);
  const profile = useAuthStore(s => s.profile);
  const [creating, setCreating] = useState(false);
  const [morePast, setMorePast] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    void useEventStore.getState().refresh();
    const onAuth = () => void useEventStore.getState().refresh();
    window.addEventListener('vm:auth-ready', onAuth);
    // the countdowns: a still text, rewritten twice a minute
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => { window.removeEventListener('vm:auth-ready', onAuth); clearInterval(id); };
  }, []);

  useRefreshOnReturn(() => { setNow(Date.now()); void useEventStore.getState().refresh(); });

  const live = events.filter(e => e.phase === 'live');
  const upcoming = events.filter(e => e.phase === 'upcoming');
  const past = events.filter(e => e.phase === 'past');
  const open = (id: string) => useEventStore.getState().focus(id);
  const card = (e: CommunityEvent) => <Card key={e.id} e={e} lang={lang} now={now} onOpen={() => open(e.id)} />;

  return (
    <div className="ev vg-noselect" data-testid="ev-tab">
      <div className="ev-head">
        <div style={{ minWidth: 0 }}><h2 className="ev-one">{t.title}</h2><small>{t.sub}</small></div>
        {profile && <Button icon="plus" onClick={() => setCreating(true)} data-testid="ev-create">{t.createShort}</Button>}
      </div>

      {!loaded ? <SkeletonRow count={3} /> : !live.length && !upcoming.length && !past.length ? (
        <EmptyState icon="mic" title={t.emptyTitle} text={t.emptyText} />
      ) : (
        <>
          {live.length > 0 && <><div className="ev-sec" data-live><span className="ev-dot" />{t.liveNow}</div><div className="ev-list">{live.map(card)}</div></>}
          {upcoming.length > 0 && <><div className="ev-sec">{t.upcoming}</div><div className="ev-list">{upcoming.map(card)}</div></>}
          {!live.length && !upcoming.length && <EmptyState icon="mic" title={t.emptyTitle} text={t.emptyText} />}
          {past.length > 0 && (
            <>
              <div className="ev-sec">{t.past}</div>
              <div className="ev-list" style={{ gap: 8 }}>
                {(morePast ? past : past.slice(0, 5)).map(e => (
                  <button key={e.id} type="button" className="ev-past" onClick={() => open(e.id)} data-testid="ev-past">
                    <Cover cover={e.cover} field={e.field} />
                    <div>
                      <b className="ev-one">{e.title}</b>
                      <small className="ev-one">{e.createdByName} · {whenShort(e.eventAt, lang, now)}</small>
                      <small className="ev-one">{e.status === 'ended' ? `${t.attended(e.attendance)}${e.ratingCount ? ` · ★ ${e.ratingAvg}` : ''}` : t.notStarted}</small>
                    </div>
                  </button>
                ))}
              </div>
              {!morePast && past.length > 5 && <Button variant="ghost" block onClick={() => setMorePast(true)}>{t.more(past.length - 5)}</Button>}
            </>
          )}
        </>
      )}

      {creating && <EventForm onClose={() => setCreating(false)} onDone={e => { setCreating(false); open(e.id); }} />}
    </div>
  );
});
