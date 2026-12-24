/** Make or change a meetup. Date and time are the phone's own wheels (a day and a clock), so nothing can spill out of the sheet. */
import { useMemo, useRef, useState } from 'react';
import { BottomSheet, Button } from '@/components/ui/kit';
import { compressImage } from '@/lib/imageUtils';
import { useLangStore } from '@/store/langStore';
import { evAsk, useEventStore } from '@/store/eventStore';
import type { CommunityEvent } from '@/types/index';
import { useEventText } from './strings';
import { dayWord, daysAhead, fromParts, until, whenLong } from './format';
import { ARTS, Cover, FIELDS, FIELD_ICON } from './parts';

const DAYS = 90;
const DURATIONS = [30, 45, 60, 90, 120];
const SEATS = [0, 10, 20, 30, 50, 100, 150];
const two = (n: number) => String(n).padStart(2, '0');

export function EventForm({ edit, onClose, onDone }: { edit?: CommunityEvent | null; onClose: () => void; onDone: (e: CommunityEvent) => void }) {
  const t = useEventText();
  const lang = useLangStore(s => s.lang);
  // the next full hour, two hours from now
  const start = useMemo(() => { const d = new Date(edit ? edit.eventAt : Date.now() + 2 * 3_600_000); if (!edit) d.setMinutes(0, 0, 0); return d; }, [edit]);
  const [title, setTitle] = useState(edit?.title ?? '');
  const [field, setField] = useState(edit ? edit.field || 'other' : '');
  const [prof, setProf] = useState(edit?.speakerTitle ?? '');
  const [desc, setDesc] = useState(edit?.description ?? '');
  const [day, setDay] = useState(Math.max(0, daysAhead(start.getTime())));
  const [hour, setHour] = useState(start.getHours());
  const [minute, setMinute] = useState(start.getMinutes());
  const [duration, setDuration] = useState(edit?.durationMin ?? 60);
  const [seats, setSeats] = useState(edit?.capacity ?? 0);
  const [cover, setCover] = useState(edit?.cover ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const at = fromParts(day, hour, minute);
  const past = at < Date.now() - 60_000 && at !== edit?.eventAt;
  const minutes = [...new Set([0, 15, 30, 45, minute])].sort((a, b) => a - b);
  // what stands between the person and the button, said above it
  const missing = [!title.trim() && t.fTitle, !field && t.field, !desc.trim() && t.desc, past && t.time].filter(Boolean) as string[];
  const ready = !missing.length && !busy;
  const picture = !!cover && !cover.startsWith('p:');

  const upload = async (f: File | undefined) => {
    if (!f) return;
    try {
      let data = await compressImage(f, 960, 0.72);
      if (data.length > 400_000) data = await compressImage(f, 720, 0.6);
      setCover(data);
    } catch { setError(t.upload); }
  };
  const submit = async () => {
    if (!ready) return;
    setBusy(true); setError('');
    const body = { title, description: desc, field, speakerTitle: prof, eventAt: at, durationMin: duration, capacity: seats, cover };
    try {
      const e = await evAsk<CommunityEvent>(edit ? 'ev:update' : 'ev:create', edit ? { id: edit.id, ...body } : body, 25_000);
      void useEventStore.getState().refresh();
      onDone(e);
    } catch (e: any) { setError(e.message); setBusy(false); }
  };

  return (
    <BottomSheet open onClose={onClose} title={edit ? t.editTitle : t.newTitle} subtitle={t.youSpeak} size="lg" testId="ev-form" dismissible={false}
      footer={<div className="ev-submit">
        {missing.length > 0 && <p className="ev-missing" id="ev-missing" data-testid="ev-missing">{t.fillIn}: {missing.join(', ')}</p>}
        <Button block size="lg" disabled={!ready} loading={busy} onClick={submit} aria-describedby={missing.length ? 'ev-missing' : undefined} data-testid="ev-submit">{edit ? t.save : t.publish}</Button>
      </div>}>
      <div className="ev ev-form">
        {error && <p className="ev-err" role="alert">{error}</p>}
        <div>
          <label className="ev-lab" htmlFor="ev-title">{t.fTitle}</label>
          <input id="ev-title" className="ev-field" value={title} maxLength={120} placeholder={t.fTitlePh} onChange={e => setTitle(e.target.value)} data-testid="ev-title" />
        </div>
        <div>
          <span className="ev-lab">{t.field}</span>
          <div className="ev-wrap">
            {FIELDS.map(f => <button key={f} type="button" className="ev-opt" aria-pressed={field === f} onClick={() => setField(f)} data-testid={`ev-field-${f}`}>{FIELD_ICON[f]} {t.fields[f]}</button>)}
          </div>
        </div>
        <div>
          <label className="ev-lab" htmlFor="ev-prof">{t.prof}</label>
          <input id="ev-prof" className="ev-field" value={prof} maxLength={80} placeholder={t.profPh} onChange={e => setProf(e.target.value)} data-testid="ev-prof" />
        </div>
        <div>
          <label className="ev-lab" htmlFor="ev-desc">{t.desc}</label>
          <textarea id="ev-desc" className="ev-field" value={desc} maxLength={2000} placeholder={t.descPh} onChange={e => setDesc(e.target.value)} data-testid="ev-desc" />
        </div>
        <div>
          <span className="ev-lab">{t.date} · {t.time}</span>
          <div className="ev-when-row">
            <select className="ev-field" aria-label={t.date} value={day} onChange={e => setDay(Number(e.target.value))} data-testid="ev-day">
              {Array.from({ length: Math.max(DAYS, day + 1) }, (_, i) => <option key={i} value={i}>{dayWord(fromParts(i, 12, 0), lang)}</option>)}
            </select>
            <select className="ev-field" aria-label={t.hour} value={hour} onChange={e => setHour(Number(e.target.value))} data-testid="ev-hour">
              {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{two(i)}</option>)}
            </select>
            <select className="ev-field" aria-label={t.minute} value={minute} onChange={e => setMinute(Number(e.target.value))} data-testid="ev-minute">
              {minutes.map(m => <option key={m} value={m}>{two(m)}</option>)}
            </select>
          </div>
          <p className="ev-whenline" data-bad={past || undefined} data-testid="ev-whenline">{past ? t.pastTime : `${whenLong(at, lang)}${until(at, lang) ? ` · ${until(at, lang)}` : ''}`}</p>
        </div>
        <div>
          <span className="ev-lab">{t.duration}</span>
          <div className="ev-wrap">{DURATIONS.map(d => <button key={d} type="button" className="ev-opt" aria-pressed={duration === d} onClick={() => setDuration(d)}>{t.minutes(d)}</button>)}</div>
        </div>
        <div>
          <label className="ev-lab" htmlFor="ev-seats">{t.capacity}</label>
          <select id="ev-seats" className="ev-field" value={seats} onChange={e => setSeats(Number(e.target.value))}>
            {[...new Set([...SEATS, seats])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{n === 0 ? t.unlimited : n}</option>)}
          </select>
        </div>
        <div>
          <span className="ev-lab">{t.cover}</span>
          <Cover cover={cover} field={field} className="ev-hero" />
          <div className="ev-arts">
            <button type="button" aria-pressed={picture} aria-label={t.upload} title={t.upload} onClick={() => file.current?.click()} style={{ background: 'rgba(255,255,255,.08)' }}>＋</button>
            {ARTS.map(a => <button key={a} type="button" aria-label={a} aria-pressed={cover === `p:${a}`} onClick={() => setCover(`p:${a}`)}><Cover cover={`p:${a}`} field="" /></button>)}
          </div>
          <input ref={file} type="file" accept="image/*" hidden onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>
    </BottomSheet>
  );
}
