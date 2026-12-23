/**
 * ალიასი — the host's lobby settings: the summary chips everyone sees, and the sheet the host changes them in.
 * The server validates every value (aliasService.setAliasSettings); these lists mirror what it accepts.
 */
import { useEffect, useState } from 'react';
import { BottomSheet, Button, Chip, Input, SegmentedControl, Toggle } from '@/components/ui/kit';
import type { RoomChip } from '@/components/ui/tableEntry';
import { useAliasStore } from '@/store/aliasStore';
import type { AliasCategory, AliasPublicState } from '@/types/alias';

const ROUNDS = [30, 45, 60, 90] as const;
const TARGETS = [20, 30, 50, 75] as const;
const NAME_MAX = 16;
const DIFFICULTIES = [[1, 'მარტივი'], [2, 'საშუალო'], [3, 'რთული']] as const;
const CATEGORIES: ReadonlyArray<readonly [AliasCategory, string]> = [
  ['animals', 'ცხოველები'], ['food', 'საჭმელი და სასმელი'], ['home', 'სახლი და ნივთები'], ['clothes', 'ტანსაცმელი'],
  ['nature', 'ბუნება'], ['people', 'ადამიანი და სხეული'], ['jobs', 'პროფესიები'], ['sport', 'სპორტი და თამაშები'],
  ['transport', 'ტრანსპორტი და ტექნიკა'], ['places', 'ადგილები'], ['culture', 'ხელოვნება და კულტურა'],
  ['abstract', 'აბსტრაქტული'], ['actions', 'მოქმედებები'],
];
const ACCENT = '#4d9fff';

export function settingsChips(s: AliasPublicState['settings']): RoomChip[] {
  const diff = DIFFICULTIES.filter(([d]) => s.difficulties.includes(d)).map(([, l]) => l).join(', ');
  const cats = CATEGORIES.filter(([c]) => s.categories.includes(c)).map(([, l]) => l);
  return [
    { icon: 'target', label: `${s.targetScore} ქულამდე` },
    { icon: 'clock', label: `${s.roundSeconds}წმ რაუნდი` },
    { icon: 'repeat', label: `გამოტოვება ${s.skipPenalty ? '−1' : '0'}` },
    { label: `„აკრძალული!“ ${s.forbidden ? 'ჩართულია' : 'გამორთულია'}` },
    { label: `სირთულე: ${diff || 'ყველა'}` },
    { label: `კატეგორია: ${cats.length === 0 ? 'ყველა' : cats.length > 3 ? `${cats.length} არჩეული` : cats.join(', ')}` },
  ];
}

/** Said to whoever can change the filter, when it holds too few words to play on its own. */
export function narrowNote(info: AliasPublicState['deckInfo']): string | null {
  return info.matched < info.size ? `ამ არჩევანში მხოლოდ ${info.matched} სიტყვაა — დაემატა იმავე კატეგორიების სხვა სირთულეები (სულ ${info.size}).` : null;
}

/** Several of a list, or „ყველა“ (which is the empty list). */
function Many<T extends string | number>({ label, options, value, onChange, testId }: {
  label: string; options: ReadonlyArray<readonly [T, string]>; value: T[]; onChange: (v: T[]) => void; testId: string;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="vmk-over" style={{ marginBottom: 8 }}>{label}</p>
      <div className="flex flex-wrap" style={{ gap: 8 }}>
        <Chip selected={value.length === 0} accent={ACCENT} onClick={() => onChange([])} data-testid={`${testId}-all`}>ყველა</Chip>
        {options.map(([v, l]) => (
          <Chip key={v} selected={value.includes(v)} accent={ACCENT} data-testid={`${testId}-${v}`}
            onClick={() => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v])}>{l}</Chip>
        ))}
      </div>
    </div>
  );
}

function One({ label, values, value, onChange, fmt, testId }: {
  label: string; values: readonly number[]; value: number; onChange: (v: number) => void; fmt: (v: number) => string; testId: string;
}) {
  // A value chosen when the table was made may not be one of these: it is still the one in force.
  const all = values.includes(value) ? values : [...values, value].sort((a, b) => a - b);
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="vmk-over" style={{ marginBottom: 8 }}>{label}</p>
      <div className="flex flex-wrap" style={{ gap: 8 }}>
        {all.map(v => <Chip key={v} role="radio" selected={v === value} accent={ACCENT} onClick={() => onChange(v)} data-testid={`${testId}-${v}`}>{fmt(v)}</Chip>)}
      </div>
    </div>
  );
}

export function AliasSettingsSheet({ match, onClose }: { match: AliasPublicState; onClose: () => void }) {
  const st = match.settings;
  const change = useAliasStore.getState().settings;
  const [names, setNames] = useState<[string, string]>(st.teamNames);
  useEffect(() => setNames(st.teamNames), [st.teamNames[0], st.teamNames[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Saved on leaving a box and on closing: iOS does not blur an input when a button is tapped. */
  const saveNames = async () => {
    const now = useAliasStore.getState().match?.settings.teamNames;
    if (!now || (names[0] === now[0] && names[1] === now[1])) return;
    await change({ teamNames: names });
    const after = useAliasStore.getState().match?.settings.teamNames;
    if (after) setNames(after);
  };
  const narrow = narrowNote(match.deckInfo);
  const close = () => { void saveNames(); onClose(); };
  return (
    <BottomSheet open onClose={close} title="პარამეტრები" accent={ACCENT} testId="alias-settings"
      footer={<Button accent={ACCENT} onClick={close} data-testid="alias-settings-done">მზადაა</Button>}>
      <div className="flex flex-col" style={{ gap: 18, paddingBottom: 8 }}>
        <One label="რაუნდის დრო" values={ROUNDS} value={st.roundSeconds} onChange={v => void change({ roundSeconds: v })} fmt={v => `${v}წმ`} testId="alias-set-round" />
        <One label="მიზნის ქულა" values={TARGETS} value={st.targetScore} onChange={v => void change({ targetScore: v })} fmt={String} testId="alias-set-target" />
        <div>
          <p className="vmk-over" style={{ marginBottom: 8 }}>გამოტოვების ჯარიმა</p>
          <SegmentedControl label="გამოტოვების ჯარიმა" accent={ACCENT} value={st.skipPenalty} onChange={v => void change({ skipPenalty: v })}
            options={[{ value: 0, label: 'ჯარიმის გარეშე' }, { value: 1, label: '−1 ქულა' }]} />
        </div>
        <Toggle accent={ACCENT} testId="alias-set-forbidden" checked={st.forbidden} onChange={v => void change({ forbidden: v })} label="„აკრძალული!“"
          hint="მოწინააღმდეგე გუნდი ხედავს სიტყვას. თუ ამხსნელმა იმავე ფუძის სიტყვა თქვა, აჭერენ: −1 ქულა და ახალი სიტყვა (რაუნდში მაქს. 3-ჯერ)." />
        <Many label="სირთულე" options={DIFFICULTIES} value={st.difficulties} onChange={v => void change({ difficulties: v })} testId="alias-set-diff" />
        <Many label="კატეგორიები" options={CATEGORIES} value={st.categories} onChange={v => void change({ categories: v })} testId="alias-set-cat" />
        <div aria-live="polite">
          <p className="font-mono" style={{ fontSize: 12, color: 'rgba(255,255,255,0.65)' }} data-testid="alias-deck-size">სიტყვები დასტაში: {match.deckInfo.size}</p>
          {narrow && <p className="font-mono" data-testid="alias-narrow" style={{ fontSize: 12.5, lineHeight: 1.4, color: '#f5c542', marginTop: 4 }}>{narrow}</p>}
        </div>
        <div className="flex flex-col" style={{ gap: 10 }}>
          <p className="vmk-over" style={{ marginBottom: 0 }}>გუნდების სახელები</p>
          {([0, 1] as const).map(t => (
            <Input key={t} aria-label={t === 0 ? 'პირველი გუნდის სახელი' : 'მეორე გუნდის სახელი'} data-testid={`alias-set-name-${t}`} maxLength={NAME_MAX} value={names[t]}
              onChange={e => { const v = e.target.value; setNames(n => (t === 0 ? [v, n[1]] : [n[0], v])); }}
              onBlur={() => void saveNames()} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}
