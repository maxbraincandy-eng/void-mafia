/**
 * «⏰ დაგეგმვა» in private messages: write now, it arrives at its time. The sheet says how in three lines; what waits is
 * shown to the sender in the chat and in one short list, where it can be changed or removed.
 */
import { useEffect, useState } from 'react';
import { BottomSheet, Button } from '@/components/ui/kit';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useScheduledDm, askDm, type ScheduledItem } from '@/store/scheduledDmStore';
import { friendlyError } from '@/styles/uiTokens';
import { fromTbilisi, newYearOffered, tbilisiInputs, whenKa } from './scheduleTime';
import { MIDNIGHT } from '@/components/newyear/logic';
import './scheduled.css';

/** above the chat panel */
const LAYER = 900;
const MAX_PEOPLE = 20;
const secs = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface Peer { id: string; username: string; avatar: string; avatarUrl: string | null }
const HINT = 'vm-hint-schedule-2027';
const hintSeen = () => { try { return localStorage.getItem(HINT) === '1'; } catch { return true; } };
const markHint = () => { try { localStorage.setItem(HINT, '1'); } catch { /* shown again */ } };
export interface VoiceDraft { duration: number; fx: string | null; dataUrl: () => Promise<string> }

function When({ preset, setPreset, date, setDate, time, setTime }: {
  preset: boolean; setPreset: (v: boolean) => void; date: string; setDate: (v: string) => void; time: string; setTime: (v: string) => void;
}) {
  const offered = newYearOffered();
  const at = preset ? MIDNIGHT : fromTbilisi(date, time);
  return (
    <>
      {offered && (
        <div className="sdm-pick">
          <button type="button" aria-pressed={preset} onClick={() => setPreset(true)} data-testid="sdm-newyear">🎆 ახალ წელს, 00:00</button>
          <button type="button" aria-pressed={!preset} onClick={() => setPreset(false)} data-testid="sdm-custom">სხვა დრო</button>
        </div>
      )}
      {!preset && (
        <div className="sdm-when">
          <label>თარიღი<input type="date" value={date} min={tbilisiInputs(Date.now()).date} onChange={e => setDate(e.target.value)} data-testid="sdm-date" /></label>
          <label>საათი<input type="time" value={time} onChange={e => setTime(e.target.value)} data-testid="sdm-time" /></label>
        </div>
      )}
      <p className="sdm-note">{Number.isFinite(at) ? <>გაიგზავნება: <b data-testid="sdm-at">{whenKa(at)}</b> (თბილისის დროით)</> : 'აირჩიე თარიღი და საათი'}</p>
    </>
  );
}

const useWhen = (initial?: number) => {
  const [preset, setPreset] = useState(initial === undefined ? newYearOffered() : initial === MIDNIGHT && newYearOffered());
  const start = tbilisiInputs(initial ?? Date.now() + 3_600_000);
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time);
  return { preset, setPreset, date, setDate, time, setTime, at: () => (preset ? MIDNIGHT : fromTbilisi(date, time)) };
};

/** Write → choose who and when → «დაგეგმვა». */
export function ScheduleSheet({ peer, text: initial, voice, onClose, onScheduled }: {
  peer: Peer; text: string; voice: VoiceDraft | null; onClose: () => void; onScheduled: () => void;
}) {
  const [text, setText] = useState(initial);
  const [more, setMore] = useState(false);
  const [people, setPeople] = useState<Peer[] | null>(null);
  const [extra, setExtra] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<{ names: string[]; sendAt: number } | null>(null);
  const when = useWhen();
  useEffect(() => {
    if (!more || people) return;
    void askDm<Peer[]>('dm:schedule_people').then(setPeople).catch(() => setPeople([]));
  }, [more, people]);

  const others = (people ?? []).filter(p => p.id !== peer.id && p.username.toLowerCase().includes(query.trim().toLowerCase()));
  const count = 1 + extra.length;
  const at = when.at();
  const ready = (voice ? true : !!text.trim()) && Number.isFinite(at);
  const toggle = (id: string) => setExtra(list => (list.includes(id) ? list.filter(x => x !== id) : list.length + 1 >= MAX_PEOPLE ? list : [...list, id]));

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true); setErr('');
    try {
      const what = voice ? { type: 'voice', audioData: await voice.dataUrl(), duration: voice.duration, fx: voice.fx } : { type: 'text', text };
      const r = await askDm<{ names: string[]; sendAt: number }>('dm:schedule_create', { to: [peer.id, ...extra], chatWith: peer.id, sendAt: at, ...what }, 30_000);
      setDone(r);
      markHint();   // the hint has nothing left to say
      onScheduled();
      void useScheduledDm.getState().load();
    } catch (e: any) { setErr(friendlyError(e)); }
    finally { setBusy(false); }
  };

  return (
    <BottomSheet open onClose={onClose} title="⏰ დაგეგმვა" testId="sdm-sheet" size="lg" layer={LAYER}
      footer={done
        ? <Button block size="lg" onClick={onClose} data-testid="sdm-ok">გასაგებია</Button>
        : <Button block size="lg" loading={busy} disabled={!ready} onClick={submit} data-testid="sdm-submit">⏰ დაგეგმვა{count > 1 ? ` · ${count} ადამიანს` : ''}</Button>}>
      <div className="sdm">
        {done ? (
          <div className="sdm-done" role="status" data-testid="sdm-done">
            <i aria-hidden>✓</i>
            <b>დაგეგმილია!</b>
            <p><span>მიიღებს:</span> {done.names.join(', ')}</p>
            <p><span>როდის:</span> {whenKa(done.sendAt)} (თბილისის დროით)</p>
            <small>მანამდე ადრესატი ვერაფერს ნახავს. შეცვლა ან წაშლა შეგიძლია ამ ჩატში, ან ჩატების სიაში — «⏰ დაგეგმილი».</small>
          </div>
        ) : (
          <>
            <div className="sdm-how" data-testid="sdm-how">
              <ol>
                <li>{voice ? 'ხმოვანი უკვე ჩაწერილია' : 'დაწერე შეტყობინება (ხმოვანისთვის ჯერ ჩაწერე 🎙 ჩატში)'}</li>
                <li>აირჩიე ვის და როდის</li>
                <li>დააჭირე «დაგეგმვა»</li>
              </ol>
              <p>🔒 ადრესატი ვერაფერს ნახავს, სანამ დრო არ მოვა.</p>
              <p>✏️ გაგზავნამდე შეგიძლია შეცვალო ან წაშალო.</p>
            </div>

            <h3>1. შეტყობინება</h3>
            {voice
              ? <p className="sdm-voice">🎙 ხმოვანი · {secs(voice.duration)}</p>
              : <textarea value={text} onChange={e => setText(e.target.value)} maxLength={500} rows={3} placeholder="გილოცავ ახალ წელს!" aria-label="შეტყობინება" data-testid="sdm-text" />}

            <h3>2. ვის</h3>
            <div className="sdm-to"><PlayerAvatar pid={peer.id} name={peer.username} avatar={peer.avatar} avatarUrl={peer.avatarUrl} size={28} /><b>{peer.username}</b></div>
            {!more
              ? <button type="button" className="sdm-more" onClick={() => setMore(true)} data-testid="sdm-more">＋ იგივე მისალოცი სხვა მეგობრებსაც</button>
              : (
                <div data-testid="sdm-people">
                  {people === null ? <p className="sdm-note">იტვირთება…</p> : people.filter(p => p.id !== peer.id).length === 0
                    ? <p className="sdm-note">აქ ჩანან მეგობრები და ვისაც მიჰყვები.</p>
                    : <>
                      <input className="sdm-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="ძებნა" aria-label="ძებნა" />
                      <div className="sdm-list">
                        {others.map(p => (
                          <button key={p.id} type="button" aria-pressed={extra.includes(p.id)} onClick={() => toggle(p.id)} data-testid={`sdm-person-${p.username}`}>
                            <PlayerAvatar pid={p.id} name={p.username} avatar={p.avatar} avatarUrl={p.avatarUrl} size={28} />
                            <b>{p.username}</b>
                            <i aria-hidden>{extra.includes(p.id) ? '✓' : ''}</i>
                          </button>
                        ))}
                      </div>
                      <p className="sdm-note">არჩეულია {count} · მაქსიმუმ {MAX_PEOPLE}</p>
                    </>}
                </div>
              )}

            <h3>3. როდის</h3>
            <When {...when} />
            {err && <p className="sdm-err" role="alert">{err}</p>}
          </>
        )}
      </div>
    </BottomSheet>
  );
}

function EditSheet({ item, onClose }: { item: ScheduledItem; onClose: () => void }) {
  const [text, setText] = useState(item.text);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const when = useWhen(item.sendAt);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await askDm('dm:schedule_update', { id: item.id, ...(item.type === 'text' ? { text } : {}), sendAt: when.at() });
      await useScheduledDm.getState().load();
      onClose();
    } catch (e: any) { setErr(friendlyError(e)); void useScheduledDm.getState().load(); }
    finally { setBusy(false); }
  };
  return (
    <BottomSheet open onClose={onClose} title={`შეცვლა · ${item.receiverName}`} testId="sdm-edit" layer={LAYER + 2}
      footer={<Button block size="lg" loading={busy} disabled={(item.type === 'text' && !text.trim()) || !Number.isFinite(when.at())} onClick={save} data-testid="sdm-save">შენახვა</Button>}>
      <div className="sdm">
        {item.type === 'text'
          ? <textarea value={text} onChange={e => setText(e.target.value)} maxLength={500} rows={3} aria-label="შეტყობინება" data-testid="sdm-edit-text" />
          : <p className="sdm-voice">🎙 ხმოვანი · {secs(item.duration)} (ხმის შესაცვლელად წაშალე და თავიდან ჩაწერე)</p>}
        <h3>როდის</h3>
        <When {...when} />
        {err && <p className="sdm-err" role="alert">{err}</p>}
      </div>
    </BottomSheet>
  );
}

function Item({ item, named }: { item: ScheduledItem; named?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState('');
  const failed = item.status === 'failed';
  const remove = async () => {
    if (!sure) { setSure(true); return; }
    try { await askDm('dm:schedule_cancel', { id: item.id }); } catch (e: any) { setErr(friendlyError(e)); }
    void useScheduledDm.getState().load();
  };
  return (
    <div className="sdm-item" data-failed={failed || undefined} data-testid="sdm-item">
      <small>{failed ? `⚠ ვერ გაიგზავნა — ${item.reason}` : `⏰ ${whenKa(item.sendAt)}`}{named ? ` · ${item.receiverName}` : ''}</small>
      <p>{item.type === 'voice' ? `🎙 ხმოვანი · ${secs(item.duration)}` : item.text}</p>
      <div>
        {!failed && <button type="button" onClick={() => setEditing(true)} data-testid="sdm-item-edit">შეცვლა</button>}
        <button type="button" data-bad onClick={remove} onBlur={() => setSure(false)} data-testid="sdm-item-delete">{sure ? 'ნამდვილად წავშალო?' : 'წაშლა'}</button>
      </div>
      {err && <small className="sdm-err">{err}</small>}
      {editing && <EditSheet item={item} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** At the foot of a chat: what waits for this person. They do not see it. */
export function ScheduledInChat({ receiverId }: { receiverId: string | null }) {
  const items = useScheduledDm(s => s.items);
  const mine = items.filter(i => i.receiverId === receiverId);
  if (!mine.length) return null;
  return (
    <section className="sdm-inchat" data-testid="sdm-inchat" aria-label="დაგეგმილი">
      <div>დაგეგმილი — ჯერ ვერ ხედავს</div>
      {mine.map(i => <Item key={i.id} item={i} />)}
    </section>
  );
}


/** Above the chat list: the way to everything waiting, and in the New Year season one hint that can be closed for good. */
export function ScheduledTop() {
  const items = useScheduledDm(s => s.items);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(() => newYearOffered() && !hintSeen());
  const close = () => { setHint(false); markHint(); };
  if (!items.length && !hint) return null;
  return (
    <div className="sdm-top">
      {hint && !hintSeen() && (
        <div className="sdm-hint" data-testid="sdm-hint">
          <p><b>🎆 მისალოცი 00:00-ზე გაგზავნე</b>გახსენი ჩატი, დაწერე და დააჭირე «⏰ დაგეგმვა».</p>
          <button type="button" aria-label="დახურვა" onClick={close} data-testid="sdm-hint-close">✕</button>
        </div>
      )}
      {items.length > 0 && <button type="button" className="sdm-all" onClick={() => setOpen(true)} data-testid="sdm-all">⏰ დაგეგმილი · {items.length}<em aria-hidden>›</em></button>}
      {open && (
        <BottomSheet open onClose={() => setOpen(false)} title="⏰ დაგეგმილი" testId="sdm-alllist" size="lg" layer={LAYER}>
          <div className="sdm">
            {items.length ? items.map(i => <Item key={i.id} item={i} named />) : <p className="sdm-note">არაფერია დაგეგმილი.</p>}
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

export const ScheduledMark = ({ kind, me }: { kind: 'newyear' | 'later'; me: boolean }) => (
  <div className="sdm-mark" data-me={me || undefined} data-testid="sdm-mark">{kind === 'newyear' ? '🎆 დაგეგმილი მისალოცი' : '⏰ დაგეგმილი შეტყობინება'}</div>
);
