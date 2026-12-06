import { useMemo } from 'react';
import { CHARS, CRATE_KINDS, CHAR_NAMES, WINS_TO_WIN, ROUND_SECS, type CrateKind } from './iceCore';
import { CRATE_COLOR } from './iceArt';
import { IceArena } from './IceArena';
import { DemoSource } from './iceDemo';
import { ACCENT, C, CHAR_COLOR, CHAR_MOUNT, CrateIcon, IceIcon, Rider, SoundSwitches, Trophy, type IceSound } from './iceUi';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';

/**
 * ყინულის ბიძგი — the front page: the ice playing by itself behind the buttons, and the page that says how it is played.
 */

/** The four riders in a row, with their names. */
function Quartet({ size = 64 }: { size?: number }) {
  return (
    <div className="flex items-end justify-center" style={{ gap: 4 }}>
      {CHARS.map(c => (
        <div key={c} className="flex flex-col items-center" style={{ width: size + 8 }}>
          <Rider char={c} size={size} />
          <span className="font-display font-black" style={{ fontSize: 11.5, color: CHAR_COLOR[c], marginTop: 1 }}>{CHAR_NAMES[c]}</span>
        </div>
      ))}
    </div>
  );
}

export function HomeScreen({ sound, busy, error, onOnline, onPractice, onHow, onClose }: {
  sound: IceSound; busy: boolean; error: string | null; onOnline: () => void; onPractice: () => void; onHow: () => void; onClose: () => void;
}) {
  const demo = useMemo(() => new DemoSource(11, false), []);
  const seats = useMemo(() => CHARS.map((char, i) => ({ char, team: i, nickname: CHAR_NAMES[char] })), []);
  return (
    <Shell title="ყინულის ბიძგი" sub={`4 მხედარი · ერთი ყინული · ${WINS_TO_WIN} თასამდე`} onClose={onClose} right={<SoundSwitches s={sound} />}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '0 12px 16px', gap: 12 }}>
          <div className="relative w-full flex flex-col" style={{ height: 300, borderRadius: 22, overflow: 'hidden', border: `1px solid ${C.line}` }}>
            <IceArena source={demo} seats={() => seats} mySeat={() => -1} audio={null} role="demo" subscribe={demo.subscribe} />
            <div className="absolute left-0 right-0 bottom-0 pointer-events-none" style={{ height: 70, background: 'linear-gradient(180deg, rgba(7,34,77,0), rgba(7,34,77,0.92))' }} />
            <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ bottom: 4 }}><Quartet size={46} /></div>
          </div>
          <BigButton tone="aqua" onClick={onOnline} disabled={busy} sub="ოთახი 4 მოთამაშემდე · ხმით · ყურებაც შეიძლება">🧊 თამაში ონლაინ</BigButton>
          <BigButton tone="sun" onClick={onPractice} disabled={busy} sub="შენ და სამი ბოტი — ივარჯიშე მართვაზე">🤖 ვარჯიში ბოტებთან</BigButton>
          <BigButton tone="ghost" onClick={onHow} small>📖 როგორ ვთამაშობთ</BigButton>
          {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }}>{error}</p>}
        </div>
      </div>
    </Shell>
  );
}

const CRATE_TEXT: Record<CrateKind, string> = {
  grow: 'ცოტა ხნით დიდი ხდები და უფრო ძლიერად ურტყამ.',
  shrink: 'ცუდი ყუთი: ცოტა ხნით პატარავდები და მსუბუქი ხდები — ადვილად გაგაგდებენ.',
  bomb: 'ხუთ წამში ფეთქდება! შეჯახებით გადაეცი სხვას, თორემ შენ ჩავარდები.',
  rocket: 'ორი რაკეტა — იმ მხარეს მიფრინავს, საით დგახარ (🚀 ღილაკი).',
  turbo: 'უფრო სწრაფი ხარ და დოჯი ნახევარი ღირს.',
  shield: 'მძიმე ხდები — ვერ გაგაგდებენ და რაკეტაც ვერაფერს გიშავებს.',
  energy: 'დოჯის ძალა მაშინვე ივსება და სამჯერ უფრო სწრაფად აღდგება.',
  repair: 'გატეხილ ბლოკებს აბრუნებს ყინულის გარშემო.',
};

export function HowToScreen({ onBack }: { onBack: () => void }) {
  const line = (children: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{children}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ყინულის ბიძგი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Quartet size={60} />
          <Card>
            <Label>მიზანი</Label>
            {line(<>ოთხი მხედარი მრგვალ ყინულზე სრიალებს და ერთმანეთს ზღვაში აგდებს. ბოლო დარჩენილი იგებს რაუნდს და იღებს თასს <span style={{ verticalAlign: 'middle', display: 'inline-block' }}><Trophy size={14} /></span>.
              {' '}{WINS_TO_WIN} თასი — მატჩი შენია! რაუნდი {Math.round(ROUND_SECS / 60)} წუთია; თუ ამ დროში არავინ გაიმარჯვა, ყინული დნობას იწყებს და ვიწროვდება.</>)}
          </Card>
          <Card>
            <Label>მართვა</Label>
            {line('მარცხნივ თითი დააჭირე და გადაწიე — ეს სტიკია. მარჯვნივ ⚡ დოჯია: მოკლე, ძლიერი ბიძგი. დოჯის შემდეგ ცოტა ხანს უფრო ძლიერად ურტყამ, მაგრამ ძალა იხარჯება (ღილაკზე ხაზია) და თანდათან ივსება.')}
            {line('კლავიატურაზე: ისრები ან WASD, დოჯი — Space, რაკეტა — F.')}
          </Card>
          <Card>
            <Label>ყინულის ბარიერი</Label>
            {line('ყინულს ბლოკები ერტყმის. საკმარისად ძლიერი შეჯახებისას ბლოკი ზუსტად იმ ადგილას ტყდება — და იქ ზღვისკენ გზა იხსნება.')}
          </Card>
          <Card>
            <Label>კიდეზე ჩამოკიდება</Label>
            {line('თუ ბარიერის გატეხილ ადგილას გადახვედი, მაშინვე არ ვარდები — კიდეზე ეკიდები და ფართხალებ (დაახლოებით ერთი-ორი წამი). დააჭირე ⚡ — და ამოძვრები.')}
            {line('ვერ გადარჩები, თუ დოჯის ძალა ჯერ არ აგიღდგენია (ზედიზედ ორი დოჯის მერე) ან თუ მეტოქე კიდევ ერთხელ დაგარტყა.')}
          </Card>
          <Card>
            <Label>ყუთები</Label>
            <div className="flex flex-col" style={{ gap: 8 }}>
              {CRATE_KINDS.map(k => (
                <div key={k} className="flex items-center" style={{ gap: 10 }}>
                  <div className="flex-shrink-0" style={{ width: 44, height: 44 }}><CrateIcon kind={k} size={44} /></div>
                  <div className="min-w-0">
                    <p className="font-display font-black" style={{ fontSize: 13.5, margin: 0, color: CRATE_COLOR[k].glow }}>{CRATE_COLOR[k].name}</p>
                    <p className="font-mono" style={{ fontSize: 11.5, margin: 0, color: C.mute, lineHeight: 1.4 }}>{CRATE_TEXT[k]}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
          <Card>
            <Label>ოთახი</Label>
            {line('ოთახში 2-დან 4 მოთამაშემდე შედის; შეგიძლია ბოტიც დაამატო. თითოეულმა აირჩიოს თავისი მხედარი:')}
            <div className="flex flex-col" style={{ gap: 6, marginBottom: 8 }}>
              {CHARS.map(c => (
                <div key={c} className="flex items-center" style={{ gap: 8 }}>
                  <Rider char={c} size={50} />
                  <span className="font-mono" style={{ fontSize: 12 }}><b style={{ color: CHAR_COLOR[c] }}>{CHAR_NAMES[c]}</b> — {CHAR_MOUNT[c]}</span>
                </div>
              ))}
            </div>
            {line('„ყველა თავისთვის“ — ყველა თავისი გამარჯვებისთვის თამაშობს. „დუო“ — ორი გუნდი ორ-ორი; მოწინააღმდეგე გუნდი უნდა გადააგდოთ და თასი ორივეს ერგება. შეგიძლია მაყურებლადაც შეხვიდე.')}
          </Card>
          <div className="flex items-center justify-center" style={{ gap: 8, color: ACCENT, paddingTop: 6 }}><IceIcon size={28} /></div>
        </div>
      </div>
    </Shell>
  );
}
