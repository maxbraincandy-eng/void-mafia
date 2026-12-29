/** One room from the staff's side: who is in it, one-tap actions on each, freeze / slow mode, the recent chat, closing. */
import { useState } from 'react';
import { BottomSheet, Button, Chip } from '@/components/ui/kit';
import { useModQuickStore } from '@/store/modQuickStore';
import { useLoad, useRank, call, Head, Loaded, PersonRow, Tag, LevelTag } from './modUi';
import { PHASE_NAME, ago, type BoardPerson } from './modShared';

interface RoomPerson extends BoardPerson { avatarUrl: string | null; modLevel: string | null; speaking: boolean; chatMuted: boolean; voiceMuted: boolean; actable: boolean }
interface RoomView {
  key: string; title: string; emoji: string; code: string | null; game: string; kind: 'classic' | 'hosted' | 'table'; roomId: string | null; phase: string | null; private: boolean;
  can: { kick: boolean; spectate: boolean }; speakerKnown: boolean; lock: { chat: boolean; voice: boolean; slow: number }; people: RoomPerson[];
}

export function RoomControl() {
  const key = useModQuickStore(s => s.room);
  if (!key) return null;
  return <Sheet key={key} k={key} />;
}

function Sheet({ k }: { k: string }) {
  const { setRoom } = useModQuickStore.getState();
  const { data, error, reload } = useLoad(() => call<RoomView>('modq:room', { key: k }), `room:${k}`, 5000);
  return (
    <BottomSheet open layer={8550} onClose={() => setRoom(null)} testId="mx-room" title={data ? `${data.emoji} ${data.title}${data.code ? ` · ${data.code}` : ''}` : 'ოთახი'}
      subtitle={data ? [data.phase ? PHASE_NAME[data.phase] ?? data.phase : null, `${data.people.length} ადამიანი`, data.private ? 'პირადი' : null].filter(Boolean).join(' · ') : 'ოთახის მართვა'}>
      <div className="mx mx-sheet-body"><Loaded data={data} error={error} retry={reload}>{d => <Body d={d} />}</Loaded></div>
    </BottomSheet>
  );
}

function Body({ d }: { d: RoomView }) {
  const rank = useRank();
  const { openCard, setAsk, say, bump, offerUndo, setRoom } = useModQuickStore.getState();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [chat, setChat] = useState<Array<{ name: string; text: string; at: number }> | null>(null);

  const send = async (event: string, payload: object, done: string, back?: object) => {
    setBusy(true);
    try {
      await call(event, { key: d.key, ...payload }); say(done); bump();
      if (back) offerUndo(done, () => call(event, { key: d.key, ...back }));
    } catch (e) { say((e as Error).message, true); }
    finally { setBusy(false); }
  };
  const toggle = (what: 'chat' | 'voice', on: boolean) => void send('modq:freeze', { [what]: on },
    on ? (what === 'chat' ? 'ჩატი გაიყინა' : 'ხმა გაიყინა') : (what === 'chat' ? 'ჩატი გაიხსნა' : 'ხმა გაიხსნა'), on ? { [what]: false } : undefined);
  const act = (p: RoomPerson, action: string, done: string, back?: string) =>
    void send('modq:room_act', { action, targetId: p.profileId }, `${p.name} — ${done}`, back ? { action: back, targetId: p.profileId } : undefined);

  const closeRoom = () => {
    const table = d.kind === 'table';
    setAsk({
      kind: 'confirm', title: `ოთახის დახურვა · ${d.code ?? d.title}`, text: 'ოთახი წაიშლება და ყველა გავა. ამის გაუქმება შეუძლებელია.', confirm: 'დახურე', danger: true,
      input: { label: 'მიზეზი', placeholder: 'წესების დარღვევა' },
      run: async reason => {
        if (table) await call('owner:table_close', { prefix: d.key.slice(0, d.key.indexOf(':')), id: d.key.slice(d.key.indexOf(':') + 1) });
        else await call('mod:close_room', { roomId: d.roomId, reason: reason || 'დახურა მოდერატორმა' });
        setRoom(null);
        return 'ოთახი დახურულია';
      },
    });
  };
  const mayClose = d.kind === 'table' ? rank >= 3 : rank >= 2;

  return (
    <>
      <Head>ოთახი</Head>
      <div className="mx-grid2">
        <Button variant={d.lock.chat ? 'primary' : 'secondary'} accent="#6cc8ff" icon="chat" disabled={busy} data-testid="mx-freeze-chat" onClick={() => toggle('chat', !d.lock.chat)}>{d.lock.chat ? 'ჩატის გახსნა' : 'ჩატის გაყინვა'}</Button>
        <Button variant={d.lock.voice ? 'primary' : 'secondary'} accent="#6cc8ff" icon="micOff" disabled={busy} data-testid="mx-freeze-voice" onClick={() => toggle('voice', !d.lock.voice)}>{d.lock.voice ? 'ხმის გახსნა' : 'ხმის გაყინვა'}</Button>
      </div>
      <div className="mx-chips" role="radiogroup" aria-label="ნელი რეჟიმი">
        {[0, 5, 15, 30].map(n => <Chip key={n} role="radio" accent="#6cc8ff" selected={d.lock.slow === n} data-testid={`mx-slow-${n}`} onClick={() => void send('modq:freeze', { slow: n }, n ? `ნელი რეჟიმი ${n} წმ` : 'ნელი რეჟიმი გამორთულია')}>{n ? `ნელი ${n} წმ` : 'ჩვეულებრივი'}</Chip>)}
      </div>

      <Head>ვინ არის</Head>
      {!d.speakerKnown && <p className="mx-note">ამ თამაშში სერვერმა არ იცის, ვინ ლაპარაკობს ახლა.</p>}
      <div className="mx-list">
        {d.people.map((p, i) => {
          const id = p.profileId ?? `guest${i}`;
          return (
            <div key={id} className="mx-card mx-person" data-testid="mx-room-person">
              <PersonRow pid={p.profileId} name={p.name} src={p.avatarUrl}
                sub={[p.seat != null ? `ადგილი ${p.seat}` : null, p.watching ? 'უყურებს' : 'ზის', p.connected ? null : 'კავშირგაწყვეტილი'].filter(Boolean).join(' · ')}
                tags={<>
                  {p.speaking && <Tag tone="good" icon="mic">ლაპარაკობს</Tag>}
                  <LevelTag level={p.modLevel} />
                  {p.chatMuted && <Tag tone="warn" icon="chat">ჩატი გათიშული</Tag>}
                  {p.voiceMuted && <Tag tone="warn" icon="micOff">ხმა გათიშული</Tag>}
                </>}
                onClick={p.profileId ? () => setOpen(open === id ? null : id) : undefined} />
              {open === id && p.profileId && (
                <div className="mx-grid2">
                  {p.actable && <Button size="sm" variant="secondary" icon="alert" onClick={() => setAsk({ kind: 'sanction', action: 'warn', targetId: p.profileId!, name: p.name })}>გაფრთხილება</Button>}
                  {p.actable && <Button size="sm" variant="secondary" icon="micOff" disabled={busy} data-testid="mx-p-voice"
                    onClick={() => p.voiceMuted ? act(p, 'unmute_voice', 'ხმა ჩაერთო') : act(p, 'mute_voice', 'ხმა გაეთიშა', 'unmute_voice')}>{p.voiceMuted ? 'ხმის ჩართვა' : 'ხმის გათიშვა'}</Button>}
                  {p.actable && <Button size="sm" variant="secondary" icon="chat" disabled={busy} data-testid="mx-p-chat"
                    onClick={() => p.chatMuted ? act(p, 'unmute_chat', 'ჩატი ჩაერთო') : act(p, 'mute_chat', 'ჩატი გაეთიშა', 'unmute_chat')}>{p.chatMuted ? 'ჩატის ჩართვა' : 'ჩატის გათიშვა'}</Button>}
                  {p.actable && d.can.spectate && !p.watching && <Button size="sm" variant="secondary" icon="eye" disabled={busy} data-testid="mx-p-watch" onClick={() => act(p, 'spectate', 'მაყურებლებში გადავიდა')}>მაყურებლებში</Button>}
                  {p.actable && d.can.kick && <Button size="sm" variant="danger" icon="logout" disabled={busy} data-testid="mx-p-kick" onClick={() => act(p, 'kick', 'გაგდებულია')}>გაგდება</Button>}
                  <Button size="sm" variant="secondary" icon="user" onClick={() => openCard(p.profileId!, p.name)}>ბარათი</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!d.can.kick && <p className="mx-note">ამ თამაშში პანელიდან გაგდება არ მუშაობს.</p>}

      <Head aside={chat ? <Button size="sm" variant="ghost" onClick={() => setChat(null)}>დამალვა</Button> : null}>ჩატი</Head>
      {!chat ? <Button variant="secondary" size="sm" icon="chat" data-testid="mx-chat-read"
        onClick={() => void call<{ lines: Array<{ name: string; text: string; at: number }> }>('modq:room_chat', { key: d.key }).then(r => setChat(r.lines)).catch(e => say(e.message, true))}>ბოლო შეტყობინებების ნახვა (ჩაიწერება ჟურნალში)</Button>
        : chat.length === 0 ? <p className="mx-note">შენახული შეტყობინება არ არის (ზოგი თამაში ჩატს არ ინახავს).</p>
        : <div className="mx-card" data-testid="mx-chat-lines">{chat.map((l, i) => <p key={i} className="mx-text mx-wrap"><b>{l.name}:</b> {l.text}{l.at > 0 && <span className="mx-time"> · {ago(l.at)}</span>}</p>)}</div>}

      {mayClose && <Button variant="danger" icon="trash" data-testid="mx-room-close" onClick={closeRoom}>ოთახის დახურვა</Button>}
    </>
  );
}
