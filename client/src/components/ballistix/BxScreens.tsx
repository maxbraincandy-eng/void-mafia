import { useMemo } from 'react';
import { CHARS, CHAR_NAMES, TARGETS, TRICKS, ARENAS, ARENA_NAMES, ARENA_SUB, type CharId } from './bxCore';
import { BxArena } from './BxArena';
import { DemoSource } from './bxLocal';
import { ACCENT, C, CHAR_COLOR, CHAR_MOUNT, BxIcon, Rider, SoundSwitches, type BxSound } from './bxUi';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';

/**
 * ბალისტიქსი — the front page: the arena playing by itself behind the buttons, and the page that says how it is played.
 */

/** The four riders in a row, with their names. */
function Quartet({ size = 64 }: { size?: number }) {
  return (
    <div className="flex items-end justify-center" style={{ gap: 4 }}>
      {CHARS.map(c => (
        <div key={c} className="flex flex-col items-center" style={{ width: size + 8 }}>
          <Rider char={c} size={size} />
          <span className="font-display font-black" style={{ fontSize: 12, color: CHAR_COLOR[c], marginTop: 1 }}>{CHAR_NAMES[c]}</span>
        </div>
      ))}
    </div>
  );
}

export type HomeChoice = 'online' | 'board' | 'ai' | 'two' | 'tournament' | 'practice' | 'how';

export function HomeScreen({ sound, error, onChoose, onClose }: { sound: BxSound; error: string | null; onChoose: (c: HomeChoice) => void; onClose: () => void }) {
  const demo = useMemo(() => new DemoSource(11), []);
  const seats = useMemo(() => CHARS.map((char, i) => ({ char, team: i, nickname: CHAR_NAMES[char] })), []);
  return (
    <Shell title="ბალისტიქსი" sub="ბურთები · გოლები · ოთხი მხედარი" onClose={onClose} right={<SoundSwitches s={sound} />}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '0 12px 16px', gap: 10 }}>
          <div className="relative w-full flex flex-col" style={{ height: 300, borderRadius: 22, overflow: 'hidden', border: `1px solid ${C.line}` }}>
            <BxArena source={demo} seats={() => seats} mySeat={() => -1} audio={null} role="demo" subscribe={demo.subscribe} />
            <div className="absolute left-0 right-0 bottom-0 pointer-events-none" style={{ height: 60, background: 'linear-gradient(180deg, rgba(11,6,38,0), rgba(11,6,38,0.92))' }} />
            <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ bottom: 4 }}><Quartet size={42} /></div>
          </div>
          <BigButton tone="aqua" onClick={() => onChoose('online')} sub="ოთახი 2-დან 4 მოთამაშემდე · ხმით · ყურებაც შეიძლება">🌐 თამაში ონლაინ</BigButton>
          <BigButton tone="sun" onClick={() => onChoose('ai')} sub="4 სირთულე: ახალბედიდან ლეგენდამდე">🤖 ბოტთან თამაში</BigButton>
          <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
            <BigButton tone="ghost" onClick={() => onChoose('two')} sub="ერთ ეკრანზე" small>👥 ორი მოთამაშე</BigButton>
            <BigButton tone="ghost" onClick={() => onChoose('tournament')} sub="2 მატჩი, თასი" small>🏆 ტურნირი</BigButton>
          </div>
          <BigButton tone="ghost" onClick={() => onChoose('board')} sub="ვინ იმარჯვებს ყველაზე ხშირად · ბოლო გამარჯვებულები">🥇 ლიდერბორდი</BigButton>
          <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
            <BigButton tone="ghost" onClick={() => onChoose('practice')} sub="დაუსრულებელი" small>🎯 ვარჯიში</BigButton>
            <BigButton tone="ghost" onClick={() => onChoose('how')} small>📖 როგორ ვთამაშობთ</BigButton>
          </div>
          {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{error}</p>}
        </div>
      </div>
    </Shell>
  );
}

export function HowToScreen({ onBack }: { onBack: () => void }) {
  const line = (children: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{children}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ბალისტიქსი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Quartet size={60} />
          <Card>
            <Label>მიზანი</Label>
            {line('ოთხკუთხა არენაა, თითოეულ მხარეს კარი აქვს. შუაში ბურთები გამოდის. შენი ამოცანაა, შენი ბამპერით ბურთი სხვის კარში შეაგდო და თავისი კარი დაიცვა.')}
            {line('ქულას იღებს ის, ვინც ბურთს ბოლოს შეეხო (ბურთზე მისი ფერის რგოლია). თუ ბურთს თავისსავე კარში შეაგდებ — ქულა გაკლდება („ჩემი ბურთები!“). ზედიზედ სამი გოლი 6 წამში — მესამე ორ ქულად ითვლება 🔥.')}
            {line(`ბურთები ყოველ დარტყმაზე უფრო სწრაფდება, და თამაშის განმავლობაში მათი რიცხვი იზრდება (2-დან 4-მდე). ჰოსტი ირჩევს, სადამდე თამაშობთ: ${TARGETS.join(', ')} ქულა.`)}
          </Card>
          <Card>
            <Label>მართვა</Label>
            {line('ტელეფონზე: ეკრანის ქვედა ნაწილზე თითი დააჭირე და მარცხნივ/მარჯვნივ გადაწიე — ბამპერი ამ მხარეს გადაადგილდება. მარჯვნივ ორი ღილაკია: 💥 ძლიერი დარტყმა და ⚡ შენი მხედრის უნარი.')}
            {line('კლავიატურაზე: A / D ან ისრები — მოძრაობა, Space ან W — ძლიერი დარტყმა, Shift ან S — უნარი.')}
            {line('ძლიერი დარტყმა: დააჭირე ზუსტად მაშინ, როცა ბურთი ბამპერს უახლოვდება (ფანჯარა ძალიან მოკლეა!) — ბურთი ცეცხლივით გადის და ბევრად უფრო სწრაფია. შემდეგ ცოტა ხანს უნდა დაისვენოს. ბამპერის კიდით ბურთს კუთხით გააგდებ.')}
          </Card>
          <Card>
            <Label>მხედრები და მათი უნარები</Label>
            <div className="flex flex-col" style={{ gap: 8 }}>
              {CHARS.map((c: CharId) => (
                <div key={c} className="flex items-center" style={{ gap: 8 }}>
                  <Rider char={c} size={56} />
                  <div className="min-w-0">
                    <p className="font-display font-black" style={{ fontSize: 13.5, margin: 0, color: CHAR_COLOR[c] }}>{CHAR_NAMES[c]} <span className="font-mono" style={{ fontSize: 11.5, color: C.mute, fontWeight: 400 }}>· {CHAR_MOUNT[c]}</span></p>
                    <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.ink, lineHeight: 1.4 }}>⚡ <b>{TRICKS[c].name}</b> — {TRICKS[c].sub} ({TRICKS[c].cd} წმ-ში ბრუნდება)</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <Label>არენები</Label>
            {ARENAS.map(a => <p key={a} className="font-mono" style={{ fontSize: 12, margin: '0 0 4px', color: C.ink }}><b>{ARENA_NAMES[a]}</b> — {ARENA_SUB[a]}</p>)}
          </Card>
          <Card>
            <Label>რეჟიმები</Label>
            {line('🌐 ონლაინ — ოთახში 2-დან 4 მოთამაშემდე; შეგიძლია ბოტიც დაამატო. „ყველა თავისთვის“ ან „დუო“ (ორი გუნდი: პირველი ორი ადგილი მეორე ორის წინააღმდეგ; გუნდს საერთო ქულა აქვს). შეგიძლია მაყურებლადაც შეხვიდე და უყურო.')}
            {line('🤖 ბოტთან — ერთი ბოტი, ოთხი სირთულე. 👥 ორი მოთამაშე — ერთ ტელეფონზე ან კლავიატურაზე. 🏆 ტურნირი — ნახევარფინალი და ფინალი. 🎯 ვარჯიში — დაუსრულებელი, ნელ ბოტთან.')}
          </Card>
          <div className="flex items-center justify-center" style={{ gap: 8, color: ACCENT, paddingTop: 6 }}><BxIcon size={28} /></div>
        </div>
      </div>
    </Shell>
  );
}
