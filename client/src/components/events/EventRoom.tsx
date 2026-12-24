/**
 * The live room: the speaker's stage (face, camera, slides), the hands, the chat, the questions and the hall.
 * What somebody may do is the server's answer; this only shows the buttons for it.
 */
import { Fragment, memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BottomSheet, Button, Icon, useVisualViewportHeight } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import { useLivekitState } from '@/hooks/useLivekitVoice';
import { getLiveKitSpeaking } from '@/services/livekitVoice';
import { startCamera, stopCamera, watchCamera, localCamera } from '@/services/eventVideo';
import { compressImage } from '@/lib/imageUtils';
import { copyText } from '@/lib/clipboard';
import { socket } from '@/lib/socket';
import { useEventStore, evAsk, type EvPerson, type EvState } from '@/store/eventStore';
import { useEventText, type EventStrings } from './strings';
import { elapsed } from './format';
import { Face, shareLink } from './parts';
import { warmMic, voiceRoomName } from './EventHost';
import { PartyCountdown } from '@/components/newyear/PartyCountdown';
import { PARTY_ID } from '@/components/newyear/logic';

const REACTIONS = ['👏', '❤️'];
const ALL_REACTIONS = ['👏', '❤️', '🔥', '💡'];
type Tab = 'chat' | 'questions' | 'hall';
type Person = EvPerson & { role?: string; muted?: boolean; micOn?: boolean; camAllowed?: boolean; online?: boolean };

function Timer({ from }: { from: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return <span>{from ? elapsed(now - from) : '0:00'}</span>;
}

function Video({ stream, mirror }: { stream: MediaStream; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.srcObject = stream;
    void el.play().catch(() => {});
    return () => { el.srcObject = null; };
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted data-mirror={mirror || undefined} data-testid="ev-video" />;
}

/** Somebody else's camera, pulled only while it is on screen. */
function Watch({ eventId, userId, mode, onFull, fallback }: { eventId: string; userId: string; mode: 'sfu' | 'p2p'; onFull: () => void; fallback: React.ReactNode }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const full = useRef(onFull); full.current = onFull;
  useEffect(() => watchCamera(eventId, userId, mode, setStream, () => full.current()), [eventId, userId, mode]);
  return stream ? <Video stream={stream} /> : <>{fallback}</>;
}

/** A face with a ring while the person is heard. */
function Ringed({ p, size, speaking }: { p: Person; size: number; speaking: boolean }) {
  return (
    <span className="ev-ring" data-speaking={speaking || undefined}>
      <Face pid={p.id} name={p.name} avatar={p.avatar} avatarUrl={p.avatarUrl} size={size} />
      {(p.muted || p.micOn === false) && <em aria-hidden>🔇</em>}
    </span>
  );
}

const Messages = memo(function Messages({ t, onPerson }: { t: EventStrings; onPerson: (p: Person, msgId: string) => void }) {
  const chat = useEventStore(s => s.chat);
  const hostId = useEventStore(s => s.state?.hostId);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [chat.length]);
  if (!chat.length) return <p className="ev-empty">{t.chatEmpty}</p>;
  return (
    <>
      {chat.map(m => (
        <div key={m.id} className="ev-msg">
          <button type="button" aria-label={m.name} onClick={() => onPerson({ id: m.userId, name: m.name, avatar: m.avatar, avatarUrl: m.avatarUrl }, m.id)}><Face pid={m.userId} name={m.name} avatar={m.avatar} avatarUrl={m.avatarUrl} size={28} /></button>
          <p data-run={m.userId === hostId || undefined}><b>{m.name}</b>{m.text}</p>
        </div>
      ))}
      <div ref={end} />
    </>
  );
});

export function EventRoom() {
  const t = useEventText();
  const myId = useAuthStore(s => s.profile?.id ?? '');
  const state = useEventStore(s => s.state) as EvState;
  const staff = useEventStore(s => s.staff);
  const questions = useEventStore(s => s.questions);
  const reactions = useEventStore(s => s.reactions);
  const voice = useLivekitState();
  const vh = useVisualViewportHeight(true);
  const [tab, setTab] = useState<Tab>('chat');
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [person, setPerson] = useState<{ p: Person; msgId?: string } | null>(null);
  const [ending, setEnding] = useState(false);
  const [pinText, setPinText] = useState<string | null>(null);
  const [audioOnly, setAudioOnly] = useState(false);
  const [videoFull, setVideoFull] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const [mineStream, setMineStream] = useState<MediaStream | null>(() => localCamera());
  const [hall, setHall] = useState<EvPerson[] | null>(null);
  const [upload, setUpload] = useState('');
  const [online, setOnline] = useState(socket.connected);
  const file = useRef<HTMLInputElement>(null);
  // The stage folds away while typing. It comes back a moment after the field is left: at once, it would move the very button the finger is on.
  const blurTimer = useRef<ReturnType<typeof setTimeout>>();
  const type = (on: boolean) => { clearTimeout(blurTimer.current); if (on) setTyping(true); else blurTimer.current = setTimeout(() => setTyping(false), 250); };
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  const { act, say, setMinimized, leave } = useEventStore.getState();

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    socket.on('connect', on); socket.on('disconnect', off);
    return () => { socket.off('connect', on); socket.off('disconnect', off); };
  }, []);

  const me = state.stage.find(m => m.id === myId) ?? null;
  const role = me?.role ?? 'listener';
  const control = role === 'host' || role === 'cohost';
  const canSpeak = !!me && !me.muted;
  const moderator = control || staff;
  const host = state.stage.find(m => m.id === state.hostId) ?? null;
  const handAt = state.hands.findIndex(h => h.id === myId);
  const mayCam = !!me && (control || me.camAllowed);
  const cams = state.cams.filter(c => c.ready && c.userId !== myId).sort((a, b) => Number(b.userId === state.hostId) - Number(a.userId === state.hostId));
  const myCam = me?.camOn && mineStream ? mineStream : null;
  useEffect(() => { if (!me?.camOn && !localCamera()) setMineStream(null); }, [me?.camOn]);
  useEffect(() => { setVideoFull(false); }, [state.cams.length]);
  useEffect(() => { if (tab !== 'hall') setHall(null); }, [tab]);

  // identities that are heard right now (voice.rev changes with them)
  const speaking = useMemo(() => new Set(getLiveKitSpeaking()), [voice.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const isSpeaking = (p: Person) => speaking.has(p.id) && !p.muted;

  const elsewhere = !!voice.room && voice.room !== voiceRoomName(state.id);
  const rejoin = () => { void import('@/services/livekitVoice').then(v => v.leaveLiveKitVoice({ switching: true }).then(() => v.joinLiveKitVoice(myId, voiceRoomName(state.id), { alive: canSpeak }))); };

  // ── what is on the stage ──
  const slide = state.slides[state.slide] ?? null;
  const videos: Array<{ key: string; node: React.ReactNode }> = [];
  const solo = (
    <button type="button" className="ev-solo" onClick={() => host && setPerson({ p: host })}>
      {host ? <Ringed p={host} size={slide ? 40 : 84} speaking={isSpeaking(host)} /> : null}
      <b className="ev-one">{host?.name ?? (state.id === PARTY_ID ? 'წამყვანი მალე შემოვა' : t.speaker)}</b>
      <small>{host && !host.online ? t.reconnecting : !host && state.id === PARTY_ID ? '✋ ხელი აიწიე — სადღეგრძელოს იტყვი' : t.speaker}</small>
    </button>
  );
  if (myCam) videos.push({ key: 'me', node: <Video stream={myCam} mirror /> });
  if (!audioOnly && !videoFull) for (const c of cams) videos.push({ key: c.userId, node: <Watch eventId={state.id} userId={c.userId} mode={state.video} onFull={() => setVideoFull(true)} fallback={solo} /> });
  const stageMode = slide ? 'slides' : videos.length ? 'video' : 'face';

  const toggleCamera = async () => {
    if (camBusy) return;
    setCamBusy(true);
    try {
      if (me?.camOn) { stopCamera(); setMineStream(null); }
      else setMineStream(await startCamera(state.id));
    } catch (e: any) { say(e?.name ? t.camFail : e.message); setMineStream(null); }
    finally { setCamBusy(false); }
  };
  const addSlides = async (files: FileList | null) => {
    const list = [...(files ?? [])].slice(0, 20 - state.slides.length);
    for (let i = 0; i < list.length; i++) {
      setUpload(t.uploading(i + 1, list.length));
      try {
        let data = await compressImage(list[i]!, 1280, 0.72);
        if (data.length > 680_000) data = await compressImage(list[i]!, 960, 0.6);
        if (!(await act('ev:slide_add', { image: data }))) break;
      } catch { say(t.camFail); break; }
    }
    setUpload('');
  };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setText('');
    if (!(await act(tab === 'chat' ? 'ev:chat' : 'ev:ask', { text: v }))) setText(v);
  };
  const hand = () => { if (handAt < 0) void warmMic(true); void act('ev:hand', { up: handAt < 0 }); };
  const report = async (userId?: string) => { if (await act('ev:report', { userId, reason: 'other' })) say(t.reported); };

  const chip = (p: Person, extra?: string) => (
    <button key={p.id} type="button" className="ev-person" data-off={p.online === false || undefined} onClick={() => setPerson({ p })} data-testid={`ev-person-${p.name}`}>
      <Ringed p={p} size={34} speaking={isSpeaking(p)} />
      <b className="ev-one">{p.name}</b>
      {extra && <small className="ev-one">{extra}</small>}
    </button>
  );
  const roleWord = (r?: string) => (r === 'host' ? t.speaker : r === 'cohost' ? t.cohost : r === 'speaker' ? t.guest : t.listener);
  const guests = state.stage.filter(m => m.id !== state.hostId || stageMode !== 'face');

  return (
    <div className="ev-room" data-testid="ev-room" data-typing={typing || undefined} style={vh ? { height: vh } : undefined}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      <div className="ev-room-in">
        <header className="ev-top">
          <button type="button" className="ev-ib" aria-label={t.minimize} onClick={() => setMinimized(true)} data-testid="ev-minimize"><Icon name="chevronDown" size={22} /></button>
          <div>
            <b className="ev-one">{state.title}</b>
            <small><span className="ev-livetag"><span className="ev-dot" />{t.live}</span><Timer from={state.startedAt} /><span data-testid="ev-count">· {t.listeners(state.audienceCount)}</span></small>
          </div>
          <button type="button" className="ev-ib" aria-label={t.menu} onClick={() => setMenu(true)} data-testid="ev-menu"><Icon name="more" size={22} /></button>
        </header>

        {!online && <div className="ev-strip" data-tone="warn" role="status">{t.reconnecting}</div>}
        {online && host && !host.online && <div className="ev-strip" data-tone="warn" role="status">{t.speakerAway}</div>}
        {elsewhere && <div className="ev-strip" data-tone="warn"><button type="button" onClick={rejoin}>{t.voiceElsewhere} · {t.voiceBack}</button></div>}
        {voice.audioBlocked && <div className="ev-strip" data-tone="warn"><button type="button" onClick={voice.unlockAudio} data-testid="ev-hear">🔊 {t.hear}</button></div>}
        {canSpeak && voice.micNeedsTap && <div className="ev-strip" data-tone="warn"><button type="button" onClick={() => voice.setMic(true)} data-testid="ev-mictap">🎙 {t.micTap}</button></div>}
        {me?.muted && <div className="ev-strip" data-tone="warn" role="status">{t.mutedYou}</div>}
        {voice.error && !elsewhere && <div className="ev-strip" data-tone="warn" role="status">{voice.error}</div>}

        <PartyCountdown eventId={state.id} />

        <section className="ev-stagebox" data-mode={stageMode} data-testid="ev-stage">
          {slide ? (
            <>
              <img className="ev-slide" src={slide.url} alt={`${t.slides} ${state.slide + 1}`} data-testid="ev-slide" />
              {videos.slice(0, 2).map((v, i) => <div key={v.key} className="ev-pip" data-second={i === 1 || undefined}>{v.node}</div>)}
              <div className="ev-nav">
                {control ? <button type="button" aria-label={t.prev} disabled={state.slide <= 0} onClick={() => act('ev:slide', { index: state.slide - 1 })} data-testid="ev-prev">‹</button> : <i />}
                <span data-testid="ev-slideno">{state.slide + 1}/{state.slides.length}</span>
                {control ? <button type="button" aria-label={t.next} disabled={state.slide >= state.slides.length - 1} onClick={() => act('ev:slide', { index: state.slide + 1 })} data-testid="ev-next">›</button> : <i />}
              </div>
            </>
          ) : videos.length ? (
            <>
              <Fragment key={videos[0]!.key}>{videos[0]!.node}</Fragment>
              {videos[1] && <div key={videos[1].key} className="ev-pip" data-second>{videos[1].node}</div>}
            </>
          ) : solo}
        </section>

        {(guests.length > 0) && <div className="ev-people">{guests.map(m => chip(m, roleWord(m.role)))}</div>}
        {state.pinned && <div className="ev-strip" data-tone="pin" style={{ marginTop: 6, marginBottom: 0 }} data-testid="ev-pinned">📌 {state.pinned}</div>}

        {control && state.hands[0] && (
          <div className="ev-handline" data-testid="ev-handline">
            <span className="ev-clamp">✋ {t.wantsToSpeak(state.hands[0].name)}{state.hands.length > 1 ? ` ${t.more(state.hands.length - 1)}` : ''}</span>
            <Button size="sm" onClick={() => act('ev:accept', { userId: state.hands[0]!.id })} data-testid="ev-accept">{t.accept}</Button>
            <button type="button" className="ev-ib" aria-label={t.decline} onClick={() => act('ev:decline', { userId: state.hands[0]!.id })} data-testid="ev-decline"><Icon name="close" size={20} /></button>
          </div>
        )}

        <div className="ev-tabs" role="tablist">
          {(['chat', 'questions', 'hall'] as Tab[]).map(k => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`ev-tab-${k}`}>
              {t[k]}
              {k === 'questions' && questions.some(q => !q.answered) && <b>{questions.filter(q => !q.answered).length}</b>}
              {k === 'hall' && state.hands.length > 0 && <b data-hot>✋{state.hands.length}</b>}
            </button>
          ))}
        </div>

        <div className="ev-pane">
          {tab === 'chat' && <Messages t={t} onPerson={(p, msgId) => setPerson({ p, msgId })} />}
          {tab === 'questions' && (questions.length === 0 ? <p className="ev-empty">{t.qEmpty}</p> : questions.map(q => {
            const voted = q.voters.includes(myId);
            return (
              <div key={q.id} className="ev-q" data-done={q.answered || undefined} data-testid="ev-question">
                <button type="button" className="ev-vote" aria-pressed={voted} aria-label={t.vote} onClick={() => act('ev:vote', { questionId: q.id, up: !voted })}><span aria-hidden>▲</span>{q.votes}</button>
                <div>
                  {q.text}
                  <small>{q.authorName}{q.answered ? ` · ✓ ${t.answered}` : ''}</small>
                  <div className="ev-wrap" style={{ marginTop: 4 }}>
                    {control && <button type="button" className="ev-opt" onClick={() => act('ev:answered', { questionId: q.id, answered: !q.answered })} data-testid="ev-answered">{q.answered ? t.unmark : t.markAnswered}</button>}
                    {(moderator || q.authorId === myId) && <button type="button" className="ev-opt" onClick={() => act('ev:question_delete', { questionId: q.id })}>{t.del}</button>}
                  </div>
                </div>
              </div>
            );
          }))}
          {tab === 'hall' && (
            <>
              {state.hands.length > 0 && <><div className="ev-sec">✋ {t.handsUp}</div><div className="ev-grid">{state.hands.map((h, i) => chip(h, `#${i + 1}`))}</div></>}
              <div className="ev-sec">{t.hall} · {state.audienceCount}</div>
              {state.audienceCount === 0 ? <p className="ev-empty">{t.hallEmpty}</p> : <div className="ev-grid">{(hall ?? state.audience).map(p => chip(p))}</div>}
              {!hall && state.audienceCount > state.audience.length && <Button variant="ghost" block onClick={() => evAsk<EvPerson[]>('ev:audience', { id: state.id }).then(setHall).catch(() => {})}>{t.more(state.audienceCount - state.audience.length)}</Button>}
              {state.p2pVoice && <p className="ev-empty">{t.p2pNote}</p>}
            </>
          )}
        </div>

        {tab !== 'hall' && (
          <form className="ev-compose" onSubmit={send}>
            <input className="ev-field" value={text} maxLength={300} placeholder={tab === 'chat' ? t.say : t.ask} enterKeyHint="send" data-testid="ev-input"
              onChange={e => setText(e.target.value)} onFocus={() => type(true)} onBlur={() => type(false)} />
            <button type="submit" aria-label={t.send} disabled={!text.trim()} onPointerDown={e => e.preventDefault()} data-testid="ev-send"><Icon name="send" size={20} /></button>
          </form>
        )}

        <footer className="ev-bar">
          {canSpeak ? (
            <button type="button" className="ev-act" data-wide data-mic data-on={voice.micEnabled || undefined} onClick={voice.toggleMic} data-testid="ev-mic" aria-label={voice.micEnabled ? t.micOff : t.micOn}>
              <Icon name={voice.micEnabled ? 'mic' : 'micOff'} size={20} /><span className="ev-one">{t.mic}</span>
            </button>
          ) : role === 'listener' ? (
            <button type="button" className="ev-act" data-wide data-hand={handAt >= 0 || undefined} onClick={hand} data-testid="ev-hand">
              <span className="ev-emoji" aria-hidden>✋</span><span className="ev-one">{handAt >= 0 ? `${t.handDown} · ${t.handPos(handAt + 1)}` : t.hand}</span>
            </button>
          ) : <span className="ev-act" data-wide>{t.muted}</span>}
          {mayCam && <button type="button" className="ev-act" data-on={me?.camOn || undefined} disabled={camBusy} onClick={toggleCamera} aria-label={me?.camOn ? t.camOff : t.camOn} data-testid="ev-cam"><span className="ev-emoji" aria-hidden>{me?.camOn ? '📹' : '📷'}</span></button>}
          {control && <button type="button" className="ev-act" disabled={!!upload || state.slides.length >= 20} onClick={() => file.current?.click()} aria-label={t.addSlides} data-testid="ev-slides">{upload ? <span style={{ fontSize: 11 }}>{upload.replace(/^\D+/, '')}</span> : <Icon name="image" size={20} />}</button>}
          {REACTIONS.map(e => <button key={e} type="button" className="ev-act" onClick={() => act('ev:react', { emoji: e })} aria-label={`${t.reaction} ${e}`} data-testid={`ev-react-${e}`}><span className="ev-emoji">{e}</span></button>)}
        </footer>
        <input ref={file} type="file" accept="image/*" multiple hidden data-testid="ev-file" onChange={e => { void addSlides(e.target.files); e.target.value = ''; }} />
      </div>

      <div className="ev-floats" aria-hidden>{reactions.map(r => <span key={r.key}>{r.emoji}</span>)}</div>

      <BottomSheet open={menu} onClose={() => { setMenu(false); setEnding(false); setPinText(null); }} title={state.title} testId="ev-menu-sheet" layer={840}>
        <div className="ev ev-menu">
          <div className="ev-wrap" style={{ justifyContent: 'center' }}>{ALL_REACTIONS.map(e => <button key={e} type="button" className="ev-opt ev-emoji" onClick={() => { void act('ev:react', { emoji: e }); setMenu(false); }}>{e}</button>)}</div>
          {state.cams.length > 0 && <Button block variant="secondary" onClick={() => { setAudioOnly(v => !v); setMenu(false); }}>{audioOnly ? t.showVideo : t.audioOnly}</Button>}
          {role === 'speaker' && <Button block variant="secondary" onClick={() => { void act('ev:to_audience', {}); setMenu(false); }} data-testid="ev-stepdown">{t.stepDown}</Button>}
          {control && (pinText === null
            ? <Button block variant="secondary" onClick={() => setPinText(state.pinned)} data-testid="ev-pin-open">📌 {t.pin}</Button>
            : <div className="ev-row2"><input className="ev-field" autoFocus value={pinText} maxLength={200} placeholder={t.pinPh} onChange={e => setPinText(e.target.value)} data-testid="ev-pin-text" />
                <Button style={{ flex: '0 0 auto' }} onClick={async () => { await act('ev:pin', { text: pinText }); setPinText(null); setMenu(false); }} data-testid="ev-pin-save">{pinText.trim() ? t.save : t.unpin}</Button></div>)}
          {control && slide && <Button block variant="secondary" onClick={() => { void act('ev:slide_remove', { slideId: slide.id }); setMenu(false); }}>{t.removeSlide}</Button>}
          <Button block variant="secondary" icon="share" onClick={async () => { setMenu(false); if (await copyText(shareLink(state.id))) say(t.copied); }}>{t.share}</Button>
          {state.hostId !== myId && <Button block variant="secondary" icon="flag" onClick={() => { setMenu(false); void report(); }} data-testid="ev-report">{t.report}</Button>}
          <Button block variant="secondary" icon="logout" onClick={() => leave()} data-testid="ev-leave">{t.leave}</Button>
          {moderator && (ending
            ? <><p className="ev-empty">{t.endAsk}</p><Button block variant="danger" onClick={() => { setMenu(false); void act('ev:end'); }} data-testid="ev-end-yes">{t.end}</Button></>
            : <Button block variant="danger" onClick={() => setEnding(true)} data-testid="ev-end">{t.end}</Button>)}
        </div>
      </BottomSheet>

      <PersonSheet t={t} state={state} target={person} myId={myId} control={control} moderator={moderator} onClose={() => setPerson(null)} onReport={report} />
    </div>
  );
}

function PersonSheet({ t, state, target, myId, control, moderator, onClose, onReport }: {
  t: EventStrings; state: EvState; target: { p: Person; msgId?: string } | null; myId: string; control: boolean; moderator: boolean; onClose: () => void; onReport: (userId: string) => void;
}) {
  const { act } = useEventStore.getState();
  if (!target) return null;
  const { p, msgId } = target;
  const stage = state.stage.find(m => m.id === p.id);
  const isHost = p.id === state.hostId;
  const self = p.id === myId;
  const hasHand = state.hands.some(h => h.id === p.id);
  const run = (event: string, data?: object) => () => { void act(event, { userId: p.id, ...data }); onClose(); };
  return (
    <BottomSheet open onClose={onClose} title={p.name} lead={<Face pid={p.id} name={p.name} avatar={p.avatar} avatarUrl={p.avatarUrl} size={40} />} testId="ev-person-sheet" layer={840}>
      <div className="ev ev-menu">
        <Button block variant="secondary" icon="user" onClick={() => { onClose(); useSocialStore.getState().openProfile(p.id); }}>{t.profile}</Button>
        {control && hasHand && <Button block onClick={run('ev:accept')}>{t.accept}</Button>}
        {control && hasHand && <Button block variant="secondary" onClick={run('ev:decline')}>{t.decline}</Button>}
        {control && stage && !isHost && !self && <Button block variant="secondary" onClick={run('ev:mute', { muted: !stage.muted })} data-testid="ev-do-mute">{stage.muted ? t.unmute : t.mute}</Button>}
        {control && stage && !isHost && !self && stage.role === 'speaker' && <Button block variant="secondary" onClick={run('ev:to_audience')} data-testid="ev-do-audience">{t.toAudience}</Button>}
        {control && stage && !self && !isHost && <Button block variant="secondary" onClick={run('ev:cam_allow', { allowed: !stage.camAllowed })} data-testid="ev-do-cam">{stage.camAllowed ? t.denyCam : t.allowCam}</Button>}
        {state.hostId === myId && !self && <Button block variant="secondary" onClick={() => { void act('ev:cohost', { userId: state.cohostId === p.id ? null : p.id }); onClose(); }} data-testid="ev-do-cohost">{state.cohostId === p.id ? t.dropCohost : t.makeCohost}</Button>}
        {msgId && (moderator || self) && <Button block variant="secondary" icon="trash" onClick={() => { void act('ev:chat_delete', { msgId }); onClose(); }}>{t.del}</Button>}
        {moderator && !self && !isHost && <>
          <Button block variant="secondary" onClick={run('ev:remove')} data-testid="ev-do-remove">{t.remove}</Button>
          <Button block variant="danger" icon="ban" onClick={run('ev:remove', { ban: true })} data-testid="ev-do-ban">{t.ban}</Button>
        </>}
        {!self && <Button block variant="ghost" icon="flag" onClick={() => { onClose(); onReport(p.id); }}>{t.report}</Button>}
      </div>
    </BottomSheet>
  );
}
