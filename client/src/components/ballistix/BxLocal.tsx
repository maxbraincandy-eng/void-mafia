import { useEffect, useMemo, useRef, useState } from 'react';
import { DoorButton } from '@/components/ui/RoomDoor';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import {
  CHARS, CHAR_NAMES, TARGETS, ARENAS, ARENA_NAMES, ARENA_SUB, TRICKS, newWorld, step, drain, roundOver, botInput, newMind, DT,
  type CharId, type ArenaId, type Seat,
} from './bxCore';
import { BxArena } from './BxArena';
import { LocalSource, LEVELS } from './bxLocal';
import type { HudInfo, StageSeat } from './bxStage';
import { ACCENT, C, CHAR_COLOR, CHAR_MOUNT, Pip, Rider, SoundSwitches, Trophy, type BxSound } from './bxUi';

/**
 * ბალისტიქსი — the games that need nobody else: against the computer, two on one phone, the tournament and practice.
 * They are played by the same world as the server's matches, on the phone alone (see bxLocal.ts).
 */

export type LocalKind = 'ai' | 'two' | 'tournament' | 'practice';

const KIND_TITLE: Record<LocalKind, { title: string; sub: string }> = {
  ai: { title: 'ბოტთან თამაში', sub: 'აირჩიე მხედარი და სირთულე' },
  two: { title: 'ორი ერთ ტელეფონზე', sub: 'ერთი ქვემოდან, მეორე ზემოდან' },
  tournament: { title: 'ტურნირი', sub: 'ნახევარფინალი და ფინალი' },
  practice: { title: 'ვარჯიში', sub: 'დაუსრულებელი — ბურთები არ გამთავრდება' },
};

/** What a screen needs to play one match. */
export interface Plan {
  id: number;
  kind: LocalKind;
  seats: Seat[];
  names: string[];
  /** By seat: a computer player's skill, or null for a person at the screen. */
  skills: Array<number | null>;
  target: number;
  arena: ArenaId;
  /** For a tournament: which match this is. */
  stage?: 'semi' | 'final';
}
let planId = 1;

// ── Choosing ────────────────────────────────────────────────────────────────────

function CharPicker({ value, onPick, label, not, testid }: { value: CharId; onPick: (c: CharId) => void; label: string; not?: CharId; testid: string }) {
  return (
    <div data-testid={testid}>
      <Label>{label}</Label>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {CHARS.map(c => {
          const mine = value === c, taken = not === c;
          return (
            <button key={c} onClick={() => { if (!taken) onPick(c); }} disabled={taken} aria-pressed={mine} data-testid={`${testid}-${c}`}
              className="flex flex-col items-center active:scale-95 transition-transform"
              style={{ padding: '6px 2px 5px', borderRadius: 14, background: mine ? 'rgba(165,139,255,0.28)' : 'rgba(255,255,255,0.08)', border: `2px solid ${mine ? ACCENT : 'rgba(255,255,255,0.18)'}`, minWidth: 0, opacity: taken ? 0.35 : 1 }}>
              <Rider char={c} size={72} dim={taken} />
              <span className="font-display font-black" style={{ fontSize: 12, color: CHAR_COLOR[c] }}>{CHAR_NAMES[c]}</span>
              <span className="font-mono truncate" style={{ fontSize: 11.5, color: C.mute, maxWidth: '100%' }}>{CHAR_MOUNT[c]}</span>
            </button>
          );
        })}
      </div>
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '6px 2px 0' }}>⚡ <b style={{ color: CHAR_COLOR[value] }}>{TRICKS[value].name}</b> — {TRICKS[value].sub}</p>
    </div>
  );
}

function Chips<T extends string | number>({ items, value, onPick, testid }: { items: Array<{ id: T; text: string }>; value: T; onPick: (id: T) => void; testid: string }) {
  return (
    <div className="flex" style={{ gap: 6 }} data-testid={testid}>
      {items.map(it => (
        <button key={String(it.id)} onClick={() => onPick(it.id)} aria-pressed={value === it.id} data-testid={`${testid}-${it.id}`}
          className="flex-1 font-display font-black" style={{ minHeight: 44, borderRadius: 12, fontSize: 13, color: value === it.id ? '#1a0f4a' : C.ink, background: value === it.id ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'rgba(255,255,255,0.08)', border: `1px solid ${value === it.id ? '#ffd24a' : C.line}` }}>{it.text}</button>
      ))}
    </div>
  );
}

export function LocalSetup({ kind, nickname, sound, onBack, onStart, onTournament }: { kind: LocalKind; nickname: string; sound: BxSound; onBack: () => void; onStart: (plan: Plan) => void; onTournament: (me: CharId) => void }) {
  const [me, setMe] = useState<CharId>('sensei');
  const [p2, setP2] = useState<CharId>('yavela');
  const [level, setLevel] = useState<(typeof LEVELS)[number]['id']>('mid');
  const [target, setTarget] = useState(7);
  const [arena, setArena] = useState<ArenaId>('classic');
  const t = KIND_TITLE[kind];
  const skill = LEVELS.find(l => l.id === level)!.skill;

  const start = () => {
    sound.unlock();
    const others = CHARS.filter(c => c !== me);
    if (kind === 'two') {
      onStart({ id: planId++, kind, seats: [{ char: me, team: 0 }, { char: p2, team: 1 }], names: ['1-ლი მოთამაშე', 'მე-2 მოთამაშე'], skills: [null, null], target, arena });
    } else if (kind === 'ai') {
      const foe = others[Math.floor(Math.random() * others.length)]!;
      onStart({ id: planId++, kind, seats: [{ char: me, team: 0 }, { char: foe, team: 1 }], names: [nickname, `${CHAR_NAMES[foe]} 🤖`], skills: [null, skill], target, arena });
    } else if (kind === 'practice') {
      onStart({ id: planId++, kind, seats: [{ char: me, team: 0 }, { char: others[0]!, team: 1 }], names: [nickname, `${CHAR_NAMES[others[0]!]} 🤖`], skills: [null, 0.3], target: 0, arena });
    }
  };

  return (
    <Shell title={t.title} sub={t.sub} onClose={onBack} back right={<SoundSwitches s={sound} />}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 20px', gap: 14 }}>
          <CharPicker value={me} onPick={c => { setMe(c); if (p2 === c) setP2(CHARS.find(x => x !== c)!); }} label={kind === 'two' ? '1-ლი მოთამაშე (ქვემოთ)' : 'აირჩიე შენი მხედარი'} testid="bx-loc-me" />
          {kind === 'two' && <CharPicker value={p2} onPick={setP2} not={me} label="მე-2 მოთამაშე (ზემოთ)" testid="bx-loc-p2" />}
          {kind === 'ai' && (
            <div>
              <Label>სირთულე</Label>
              <Chips items={LEVELS.map(l => ({ id: l.id, text: l.name }))} value={level} onPick={setLevel} testid="bx-loc-level" />
            </div>
          )}
          {(kind === 'ai' || kind === 'two') && (
            <div>
              <Label>სადამდე თამაშობთ</Label>
              <Chips items={TARGETS.map(x => ({ id: x, text: String(x) }))} value={target} onPick={setTarget} testid="bx-loc-target" />
            </div>
          )}
          {kind !== 'tournament' && (
            <div>
              <Label>არენა</Label>
              <Chips items={ARENAS.map(a => ({ id: a, text: ARENA_NAMES[a] }))} value={arena} onPick={setArena} testid="bx-loc-arena" />
              <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{ARENA_SUB[arena]}</p>
            </div>
          )}
          {kind === 'two' && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, lineHeight: 1.5 }}>კლავიატურაზე: 1-ლი — A / D, W — დარტყმა, S — უნარი. მე-2 — ← / →, ↑ — დარტყმა, ↓ — უნარი. ტელეფონზე თითოეული თავის ნახევარს ეხება.</p>}
          {kind === 'tournament' ? null : <BigButton tone="sun" onClick={start}>▶ დაწყება</BigButton>}
          {kind === 'tournament' && <TournamentIntro me={me} onStart={() => { sound.unlock(); onTournament(me); }} />}
        </div>
      </div>
    </Shell>
  );
}

// ── The tournament ──────────────────────────────────────────────────────────────

/** The three others, in the order they meet the player: the first is in the player's semi-final, the other two play each other. */
export function tournamentField(me: CharId): [CharId, CharId, CharId] {
  const others = CHARS.filter(c => c !== me);
  return [others[0]!, others[1]!, others[2]!];
}

/** Two computer players play a match, at once and without a screen: who wins. */
export function simulate(a: CharId, b: CharId, skillA: number, skillB: number, target: number, seed: number): 0 | 1 {
  const seats: Seat[] = [{ char: a, team: 0 }, { char: b, team: 1 }];
  const w = newWorld(seats, seed, { target });
  const minds = [newMind(seed + 1), newMind(seed + 2)];
  for (let i = 0; i < 30 * 700 && !roundOver(w); i++) {
    step(w, [botInput(w, 0, minds[0]!, DT, skillA), botInput(w, 1, minds[1]!, DT, skillB)]);
    drain(w);
  }
  return (w.scores[0] ?? 0) >= (w.scores[1] ?? 0) ? 0 : 1;
}

export function tournamentPlan(me: CharId, nickname: string, stage: 'semi' | 'final', finalist: CharId | null): Plan {
  const [a] = tournamentField(me);
  const foe = stage === 'semi' ? a : finalist!;
  return {
    id: 0, kind: 'tournament', stage,
    seats: [{ char: me, team: 0 }, { char: foe, team: 1 }], names: [nickname, `${CHAR_NAMES[foe]} 🤖`],
    skills: [null, stage === 'semi' ? 0.55 : 0.82], target: stage === 'semi' ? 5 : 7, arena: stage === 'semi' ? 'classic' : 'bumpers',
  };
}

function TournamentIntro({ me, onStart }: { me: CharId; onStart: () => void }) {
  const [a, b, c] = tournamentField(me);
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <Bracket me={me} stage="semi" finalist={null} b={b} c={c} />
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, lineHeight: 1.5 }}>
        ნახევარფინალში {CHAR_NAMES[a]}-ს ხვდები (5 ქულამდე), ფინალში — მეორე ნახევარფინალის გამარჯვებულს (7 ქულამდე, ბამპერების არენაზე, უფრო ძლიერ ბოტს).
      </p>
      <BigButton tone="sun" onClick={onStart} sub="2 მატჩი — ჩემპიონის თასისთვის">🏆 ტურნირის დაწყება</BigButton>
    </div>
  );
}

function Bracket({ me, stage, finalist, b, c, lost }: { me: CharId; stage: 'semi' | 'final' | 'done'; finalist: CharId | null; b: CharId; c: CharId; lost?: boolean }) {
  const [a] = tournamentField(me);
  const slot = (ch: CharId | null, hot: boolean, out = false) => (
    <div className="flex items-center" style={{ gap: 6, padding: '4px 8px', borderRadius: 12, background: hot ? 'rgba(165,139,255,0.26)' : 'rgba(255,255,255,0.08)', border: `1.5px solid ${hot ? ACCENT : C.line}`, opacity: out ? 0.4 : 1, minWidth: 0 }}>
      {ch ? <Rider char={ch} size={36} dim={out} /> : <span style={{ width: 36, height: 28, display: 'inline-block' }} />}
      <span className="font-display font-black truncate" style={{ fontSize: 12.5, color: ch ? CHAR_COLOR[ch] : C.mute }}>{ch ? (ch === me ? `${CHAR_NAMES[ch]} (შენ)` : CHAR_NAMES[ch]) : '?'}</span>
    </div>
  );
  return (
    <Card style={{ padding: '10px 10px' }}>
      <div className="grid" style={{ gridTemplateColumns: '1fr 14px 1fr', gap: 6, alignItems: 'center' }}>
        <div className="flex flex-col" style={{ gap: 4 }}>
          {slot(me, stage === 'semi', stage === 'final' && !!lost && false)}
          {slot(a, stage === 'semi')}
          <div style={{ height: 6 }} />
          {slot(b, false)}
          {slot(c, false)}
        </div>
        <div className="font-mono text-center" style={{ color: C.mute, fontSize: 18 }}>›</div>
        <div className="flex flex-col" style={{ gap: 4 }}>
          <Label>ფინალი</Label>
          {slot(stage === 'semi' ? null : me, stage === 'final', !!lost)}
          {slot(finalist, stage === 'final')}
        </div>
      </div>
    </Card>
  );
}

// ── Playing ─────────────────────────────────────────────────────────────────────

/** A match on this phone: the arena, the points along the top, a pause, and the end with its dancing winner. */
export function LocalPlay({ plan, sound, onDone, onExit, onAgain }: {
  plan: Plan; sound: BxSound; onDone: (winner: number, scores: number[]) => void; onExit: () => void; onAgain: () => void;
}) {
  const src = useMemo(() => new LocalSource({ seats: plan.seats, skills: plan.skills, target: plan.target, arena: plan.arena }), [plan]);
  const seats = useMemo<StageSeat[]>(() => plan.seats.map((s, i) => ({ char: s.char, team: s.team, nickname: plan.names[i] ?? '' })), [plan]);
  const [hud, setHud] = useState<HudInfo | null>(null);
  const [paused, setPaused] = useState(false);
  const [end, setEnd] = useState<{ winner: number; scores: number[] } | null>(null);
  const two = plan.kind === 'two';
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    src.onFinish = (winner, scores) => { setEnd({ winner, scores }); const mine = winner === 0 || (two && winner >= 0); if (mine) sound.audio.champion(); };
    return () => { src.onFinish = null; };
  }, [src, two, sound.audio]);
  useEffect(() => { src.paused = paused; }, [src, paused]);

  const scores = hud?.scores ?? [0, 0, 0, 0];
  const chars = useMemo(() => () => [plan.seats[0]?.char, two ? plan.seats[1]?.char : undefined] as [CharId | undefined, CharId | undefined], [plan, two]);
  const mySeat = useMemo(() => () => 0, []);
  const winnerSeat = end ? end.winner : -1;
  const iWon = winnerSeat === 0;

  const head = (
    <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
      <DoorButton onClick={() => setPaused(true)} style={{ flexShrink: 0 }} />
      <div className="flex-1 min-w-0 flex items-center justify-center" style={{ gap: 10 }}>
        {plan.seats.map((s, i) => (
          <div key={i} className="flex items-center" style={{ gap: 6, flexDirection: i === 1 ? 'row-reverse' : 'row' }} data-testid={`bx-lscore-${i}`}>
            <Rider char={s.char} size={36} />
            <div className="flex flex-col items-center" style={{ minWidth: 38 }}>
              <span className="font-display font-black" style={{ fontSize: 24, lineHeight: 1, color: '#fff', textShadow: '0 2px 0 rgba(0,0,0,.35)' }}>{scores[s.team] ?? 0}</span>
              <span className="font-mono" style={{ fontSize: 11.5, color: C.mute }}>{plan.names[i]}</span>
            </div>
          </div>
        ))}
      </div>
      <SoundSwitches s={sound} />
    </div>
  );

  return (
    <div className="flex flex-col h-full min-h-0 relative" data-testid="bx-local-play">
      {head}
      <p className="font-mono text-center flex-shrink-0" style={{ fontSize: 12, margin: '0 0 2px', color: hud?.sudden ? '#ff8a7a' : C.mute }}>
        {hud?.sudden ? '⚡ ოქროს გოლი' : plan.target > 0 ? `🎯 ${plan.target} ქულამდე` : '🎯 ვარჯიში — დასასრული არ არის'}{plan.stage ? ` · ${plan.stage === 'final' ? 'ფინალი' : 'ნახევარფინალი'}` : ''}
      </p>
      <BxArena source={src} seats={() => seats} mySeat={mySeat} viewSeat={mySeat} audio={sound.audio} role="play" subscribe={src.subscribe} players={two ? 2 : 1} chars={chars}
        onHud={setHud}
        onStick={(x, pl) => src.setStick(pl, x)} onPress={(k, pl) => src.press(pl, k)} />
      {paused && !end && (
        <div role="dialog" aria-label="პაუზა" className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(8,4,32,0.8)', zIndex: 50, padding: 24 }} data-testid="bx-pause">
          <div style={{ width: '100%', maxWidth: 320, borderRadius: 18, padding: 16, background: 'rgba(20,12,60,0.98)', border: `1px solid ${ACCENT}` }}>
            <p className="font-display font-black" style={{ fontSize: 17, margin: '0 0 12px', textAlign: 'center', color: '#fff' }}>⏸ პაუზა</p>
            <div className="flex flex-col" style={{ gap: 8 }}>
              <BigButton tone="sun" onClick={() => setPaused(false)}>▶ გაგრძელება</BigButton>
              <BigButton tone="aqua" onClick={onAgain}>🔄 თავიდან</BigButton>
              <BigButton tone="ghost" onClick={onExit}>🚪 გასვლა</BigButton>
            </div>
          </div>
        </div>
      )}
      {end && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: 'rgba(8,4,32,0.72)', zIndex: 40, padding: 16 }} data-testid="bx-local-end">
          <div style={{ width: '100%', maxWidth: 360 }}>
            <Card tone={iWon || two ? 'gold' : undefined} style={{ textAlign: 'center', padding: '16px 12px' }}>
              <div className="flex justify-center" style={{ animation: 'bxSpin 3s ease-in-out infinite', marginBottom: 8 }}><Trophy size={44} /></div>
              <p className="font-display font-black" style={{ fontSize: 20, margin: '2px 0 0', color: C.gold }}>
                {two ? `${plan.names[winnerSeat] ?? ''} იმარჯვებს!` : iWon ? 'გამარჯვებული ხარ!' : 'ამჯერად ბოტმა გაგიმარჯვა'}
              </p>
              <div className="flex justify-center items-end" style={{ gap: 18, margin: '8px 0 6px' }}>
                {plan.seats.map((s, i) => {
                  const won = i === winnerSeat;
                  return (
                    <div key={i} className="flex flex-col items-center relative" style={{ animation: won ? 'bxDance .7s ease-in-out infinite alternate' : 'bxFlop 2.4s ease-in-out infinite' }}>
                      <Rider char={s.char} size={won ? 112 : 84} dim={!won} />
                      {!won && <span aria-hidden className="absolute" style={{ right: 4, top: -6, fontSize: 20 }}>💫</span>}
                      <span className="font-display font-black" style={{ fontSize: 13, color: CHAR_COLOR[s.char] }}>{CHAR_NAMES[s.char]}</span>
                      <span className="font-display font-black" style={{ fontSize: 22, color: won ? C.gold : '#fff' }}>{end.scores[s.team] ?? 0}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-col" style={{ gap: 8, marginTop: 6 }}>
                {plan.kind === 'tournament'
                  ? <BigButton tone="sun" onClick={() => doneRef.current(end.winner, end.scores)}>{iWon ? (plan.stage === 'semi' ? '▶ ფინალისკენ' : '🏆 გაგრძელება') : 'გაგრძელება'}</BigButton>
                  : <BigButton tone="sun" onClick={onAgain}>⚽ ახლიდან</BigButton>}
                {plan.kind !== 'tournament' && <BigButton tone="ghost" onClick={onExit}>გასვლა</BigButton>}
              </div>
            </Card>
          </div>
          <style>{'@keyframes bxDance{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-12px) rotate(6deg)}}@keyframes bxFlop{0%,100%{transform:rotate(0)}30%{transform:rotate(-14deg) translateY(2px)}60%{transform:rotate(10deg)}}@keyframes bxSpin{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(8deg) scale(1.1)}}'}</style>
        </div>
      )}
    </div>
  );
}

/** The whole tournament: the bracket between matches, the matches, and the end. */
export function Tournament({ me, nickname, sound, onExit }: { me: CharId; nickname: string; sound: BxSound; onExit: () => void }) {
  const [, b, c] = tournamentField(me);
  const [step_, setStep] = useState<'semi' | 'final' | 'won' | 'out'>('semi');
  const [plan, setPlan] = useState<Plan | null>(() => ({ ...tournamentPlan(me, nickname, 'semi', null), id: planId++ }));
  const [finalist, setFinalist] = useState<CharId | null>(null);
  const [lostAt, setLostAt] = useState<'semi' | 'final' | null>(null);

  if (plan) {
    return (
      <LocalPlay key={plan.id} plan={plan} sound={sound} onExit={onExit} onAgain={() => setPlan({ ...plan, id: planId++ })}
        onDone={winner => {
          setPlan(null);
          if (winner !== 0) { setLostAt(plan.stage ?? 'semi'); setStep('out'); return; }
          if (plan.stage === 'semi') {
            const w = simulate(b, c, 0.6, 0.6, 5, Math.floor(Math.random() * 1e9));
            setFinalist(w === 0 ? b : c); setStep('final');
          } else setStep('won');
        }} />
    );
  }
  const play = (stage: 'semi' | 'final') => { sound.unlock(); setPlan({ ...tournamentPlan(me, nickname, stage, finalist), id: planId++ }); };
  return (
    <Shell title="ტურნირი" sub={step_ === 'won' ? 'ჩემპიონი!' : step_ === 'out' ? 'ტურნირი დასრულდა' : step_ === 'final' ? 'ფინალი' : 'ნახევარფინალი'} onClose={onExit} back right={<SoundSwitches s={sound} />}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 20px', gap: 12 }}>
          <Bracket me={me} stage={step_ === 'won' || step_ === 'out' ? (lostAt === 'semi' ? 'semi' : 'final') : step_} finalist={finalist} b={b} c={c} lost={step_ === 'out'} />
          {step_ === 'semi' && <BigButton tone="sun" onClick={() => play('semi')}>▶ ითამაშე ნახევარფინალი</BigButton>}
          {step_ === 'final' && (<>
            <p className="font-mono text-center" style={{ margin: 0, fontSize: 12.5, color: C.ink }}>ფინალში გხვდება <b style={{ color: CHAR_COLOR[finalist!] }}>{CHAR_NAMES[finalist!]}</b>!</p>
            <BigButton tone="sun" onClick={() => play('final')}>🏆 ითამაშე ფინალი</BigButton>
          </>)}
          {step_ === 'won' && (
            <Card tone="gold" style={{ textAlign: 'center', padding: '16px 10px' }}>
              <div className="flex justify-center" style={{ animation: 'bxSpin 3s ease-in-out infinite' }}><Trophy size={56} /></div>
              <p className="font-display font-black" style={{ fontSize: 22, margin: '4px 0', color: C.gold }}>შენ ხარ ჩემპიონი!</p>
              <div className="flex justify-center" style={{ animation: 'bxDance .7s ease-in-out infinite alternate' }}><Rider char={me} size={130} /></div>
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{CHAR_NAMES[me]} ტურნირის გამარჯვებულია 🏆</p>
              <style>{'@keyframes bxDance{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-12px) rotate(6deg)}}@keyframes bxSpin{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(8deg) scale(1.1)}}'}</style>
            </Card>
          )}
          {step_ === 'out' && <p className="font-mono text-center" style={{ margin: 0, fontSize: 13, color: C.mute }}>{lostAt === 'final' ? 'ფინალში წააგე — ცოტაც და თასი შენი იყო.' : 'ნახევარფინალში გაჩერდი. სცადე თავიდან!'}</p>}
          {(step_ === 'won' || step_ === 'out') && <BigButton tone="sun" onClick={() => { setStep('semi'); setFinalist(null); setLostAt(null); play('semi'); }}>🔄 ახალი ტურნირი</BigButton>}
          <BigButton tone="ghost" onClick={onExit}>გასვლა</BigButton>
        </div>
      </div>
    </Shell>
  );
}

void Pip;
