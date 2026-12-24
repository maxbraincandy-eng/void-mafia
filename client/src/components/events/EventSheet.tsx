/** One meetup, in full: who speaks and about what, «I will come», go in or start, and afterwards the rating. */
import { useCallback, useEffect, useState } from 'react';
import { BottomSheet, Button, SkeletonRow } from '@/components/ui/kit';
import { copyText } from '@/lib/clipboard';
import { useLangStore } from '@/store/langStore';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import { useCommunityStore } from '@/store/communityStore';
import { evAsk, useEventStore, type EvDetail } from '@/store/eventStore';
import { useEventText } from './strings';
import { until, whenLong } from './format';
import { Cover, Face, shareLink } from './parts';
import { EventForm } from './EventForm';
import { warmMic } from './EventHost';

export function EventSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useEventText();
  const lang = useLangStore(s => s.lang);
  const profile = useAuthStore(s => s.profile);
  const openProfile = useSocialStore(s => s.openProfile);
  const summary = useEventStore(s => s.summary);
  const [data, setData] = useState<EvDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ending, setEnding] = useState(false);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');

  const load = useCallback(async () => {
    try { setData(await evAsk<EvDetail>('ev:get', { id })); setError(''); }
    catch (e: any) { setError(e.message); }
  }, [id]);
  // somebody started, ended or changed an event: look again
  useEffect(() => { void load(); }, [load, summary]);

  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name); setNote('');
    try { await fn(); await load(); void useEventStore.getState().refresh(); }
    catch (e: any) { setNote(e.message); }
    finally { setBusy(''); }
  };

  const e = data?.event;
  const mine = !!e && e.createdBy === profile?.id;
  const staff = !!data?.staff;
  const share = async () => {
    if (!e) return;
    try { if (navigator.share) { await navigator.share({ title: e.title, url: shareLink(e.id) }); return; } } catch { return; /* closed by the person */ }
    if (await copyText(shareLink(e.id))) setNote(t.copied);
  };
  const enter = async () => {
    void warmMic(mine);   // inside the tap: a speaker's phone may ask for the microphone only from a finger
    setBusy('enter');
    const ok = await useEventStore.getState().enter(id);
    setBusy('');
    if (ok) onClose(); else { setNote(useEventStore.getState().notice ?? ''); void load(); }
  };
  const start = async () => {
    void warmMic(true);
    await run('start', () => evAsk('ev:start', { id }));
    if (await useEventStore.getState().enter(id)) onClose();
  };

  return (
    <>
      <BottomSheet open={!editing} onClose={onClose} title={e ? t.fields[e.field] ?? t.title : t.title} size="lg" testId="ev-sheet">
        <div className="ev">
          {!e && !error && <SkeletonRow count={4} />}
          {error && <p className="ev-err">{error}</p>}
          {e && data && (
            <>
              <Cover cover={e.cover} field={e.field} className="ev-hero">
                {e.phase === 'live' && <div className="ev-chips"><span className="ev-chip" data-red><span className="ev-dot" />{t.live}</span></div>}
              </Cover>
              <h3 className="ev-h">{e.title}</h3>
              <div className="ev-speaker">
                <button type="button" onClick={() => openProfile(e.createdBy)}>
                  <Face pid={e.createdBy} name={e.createdByName} avatar={e.createdByAvatar} avatarUrl={e.createdByAvatarUrl} size={44} />
                  <span style={{ minWidth: 0 }}>
                    <b className="ev-one" style={{ display: 'block' }}>{e.createdByName}</b>
                    <small className="ev-clamp" style={{ color: 'var(--vm-text-3)' }}>{e.speakerTitle || t.speaker}</small>
                    <small className="ev-one" style={{ display: 'block', color: 'var(--vm-text-3)' }}>
                      {[data.speaker.lectures > 0 && t.lectures(data.speaker.lectures), data.speaker.ratingCount > 0 && `★ ${data.speaker.ratingAvg}`, data.speaker.followers > 0 && t.followers(data.speaker.followers)].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                </button>
                {!mine && profile && (
                  <Button size="sm" variant={data.speaker.followedByMe ? 'secondary' : 'tonal'} loading={busy === 'follow'} data-testid="ev-follow" title={t.followHint}
                    onClick={() => run('follow', () => data.speaker.followedByMe ? useCommunityStore.getState().unfollowUser(e.createdBy) : useCommunityStore.getState().followUser(e.createdBy))}>
                    {data.speaker.followedByMe ? t.following : t.follow}
                  </Button>
                )}
              </div>
              <div className="ev-facts">
                <div style={{ gridColumn: '1 / -1' }}><small>{t.date}</small><b>{whenLong(e.eventAt, lang)}{e.phase === 'upcoming' && until(e.eventAt, lang) ? ` · ${until(e.eventAt, lang)}` : ''}</b></div>
                <div><small>{t.duration}</small><b>{t.minutes(e.durationMin)}</b></div>
                <div><small>{e.phase === 'past' ? t.attendance : t.capacity}</small><b>{e.phase === 'past' ? t.attended(e.attendance) : e.capacity ? t.seats(e.participantCount, e.capacity) : t.goingCount(e.participantCount)}</b></div>
              </div>
              <p className="ev-desc">{e.description}</p>
              {note && <p className="ev-err" role="status">{note}</p>}

              <div className="ev-actions">
                {e.status === 'live' && <Button size="lg" block loading={busy === 'enter'} onClick={enter} data-testid="ev-enter">{t.enter}</Button>}
                {e.phase === 'upcoming' && mine && <Button size="lg" block loading={busy === 'start'} onClick={start} data-testid="ev-start">{t.start}</Button>}
                {e.phase === 'upcoming' && !mine && profile && (
                  <Button size="lg" block variant={e.joinedByMe ? 'secondary' : 'primary'} loading={busy === 'rsvp'} data-testid="ev-rsvp"
                    disabled={!e.joinedByMe && e.capacity > 0 && e.participantCount >= e.capacity}
                    onClick={() => run('rsvp', () => evAsk('ev:rsvp', { id, going: !e.joinedByMe }))}>
                    {e.joinedByMe ? t.goingDone : e.capacity > 0 && e.participantCount >= e.capacity ? t.full : t.going}
                  </Button>
                )}
                {e.phase === 'past' && e.status !== 'ended' && <p className="ev-empty">{t.notStarted}</p>}

                {e.status === 'ended' && e.attended && !mine && !e.myRating && (
                  <div data-testid="ev-rate">
                    <span className="ev-lab" style={{ textAlign: 'center' }}>{t.rateTitle}</span>
                    <div className="ev-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" data-on={n <= stars || undefined} aria-label={t.stars(n)} aria-pressed={stars === n} onClick={() => setStars(n)} data-testid={`ev-star-${n}`}>★</button>)}</div>
                    {stars > 0 && (
                      <div className="ev-actions">
                        <input className="ev-field" value={comment} maxLength={400} placeholder={t.ratePh} onChange={ev => setComment(ev.target.value)} />
                        <Button block loading={busy === 'rate'} onClick={() => run('rate', () => evAsk('ev:rate', { id, stars, comment }))} data-testid="ev-rate-send">{t.rateSend}</Button>
                      </div>
                    )}
                  </div>
                )}
                {e.status === 'ended' && e.myRating > 0 && <p className="ev-empty" data-testid="ev-rated">{t.rateThanks} · {t.myRating}: {'★'.repeat(e.myRating)}</p>}
                {e.status === 'ended' && (mine || staff) && (
                  <div data-testid="ev-results">
                    <div className="ev-facts">
                      <div><small>{t.attendance}</small><b>{t.attended(e.attendance)}</b></div>
                      <div><small>{t.rating}</small><b>{e.ratingCount ? `★ ${e.ratingAvg} (${e.ratingCount})` : '—'}</b></div>
                    </div>
                    {data.comments.length > 0 && <span className="ev-lab">{t.comments}</span>}
                    {data.comments.map((c, i) => <div key={i} className="ev-comment">{'★'.repeat(c.stars)} {c.comment}</div>)}
                  </div>
                )}

                <div className="ev-row2">
                  <Button variant="secondary" icon="share" onClick={share}>{t.share}</Button>
                  {mine && e.status === 'scheduled' && <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>{t.edit}</Button>}
                  {!mine && profile && <Button variant="ghost" icon="flag" onClick={() => run('report', async () => { await evAsk('ev:report', { id, reason: 'other' }); setNote(t.reported); })}>{t.report}</Button>}
                </div>
                {/* the speaker who cannot get in, or staff looking after the place, end it from here */}
                {(mine || staff) && e.status === 'live' && (ending
                  ? <div><p className="ev-empty">{t.endAsk}</p><Button block variant="danger" loading={busy === 'end'} onClick={() => run('end', () => evAsk('ev:end', { id }))} data-testid="ev-sheet-end-yes">{t.end}</Button></div>
                  : <Button variant="ghost" onClick={() => setEnding(true)} data-testid="ev-sheet-end">{t.end}</Button>)}
                {(mine || staff) && e.status === 'scheduled' && (asking
                  ? <div><p className="ev-empty">{t.cancelAsk}</p><div className="ev-row2">
                      <Button variant="secondary" onClick={() => setAsking(false)}>{t.keep}</Button>
                      <Button variant="danger" loading={busy === 'cancel'} onClick={async () => { try { await evAsk('ev:cancel', { id }); void useEventStore.getState().refresh(); onClose(); } catch (err: any) { setNote(err.message); } }}>{t.cancel}</Button>
                    </div></div>
                  : <Button variant="ghost" onClick={() => setAsking(true)}>{t.cancel}</Button>)}
              </div>
            </>
          )}
        </div>
      </BottomSheet>
      {editing && e && <EventForm edit={e} onClose={() => setEditing(false)} onDone={() => { setEditing(false); void load(); }} />}
    </>
  );
}
