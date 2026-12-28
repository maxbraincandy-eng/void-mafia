/** «გაშიფრე»: the owner's puzzles — list, add, change, switch off, delete. The server checks that it is the owner. */
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { emitWithAck } from '@/lib/socket';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { CATEGORIES, categoryLabel, picUrl, type DeEditorPuzzle } from '@/types/decode';
import { ACCENT, TEAL, RED, INK, MUTE, LINE, PANEL } from './decodeUi';

const MAX_SIDE = 800;
const MAX_BYTES = 200 * 1024;

async function ask<T>(event: string, data: Record<string, unknown> = {}): Promise<T> {
  const r = await emitWithAck<any, any>(`decode:${event}`, data);
  if (!r?.ok) throw new Error(r?.error ?? 'error');
  return r.data as T;
}

/** A phone photo made small: at most 800px a side and 200 KB, WebP where the phone can write it, else JPEG. */
export async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('სურათი ვერ გაიხსნა')); i.src = url; });
    for (let side = MAX_SIDE; side >= 320; side = Math.round(side * 0.8)) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.7, 0.55]) {
        let out = c.toDataURL('image/webp', q);
        if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', q);
        if ((out.length - out.indexOf(',') - 1) * 0.75 <= MAX_BYTES - 3) return out;
      }
    }
    throw new Error('სურათი ძალიან დიდია');
  } finally { URL.revokeObjectURL(url); }
}

type Draft = Omit<DeEditorPuzzle, 'id' | 'builtin' | 'variants'> & { id?: string; variants: string };
const blank = (): Draft => ({ category: 'cinema', question: 'დაასახელეთ დაშიფრული ', answer: '', variants: '', explanation: '', notes: ['', '', '', ''], pictures: ['', '', '', ''], enabled: true });
const panel: CSSProperties = { background: PANEL, border: `1px solid ${LINE}`, borderRadius: 16, padding: 10 };
const field: CSSProperties = { width: '100%', minHeight: 46, borderRadius: 12, padding: '10px 12px', fontSize: 16, background: '#0c0713', color: INK, border: `1px solid ${LINE}` };
const btn = (bg: string, ink = INK): CSSProperties => ({ minHeight: 46, borderRadius: 12, background: bg, color: ink, fontSize: 14, padding: '8px 14px', border: '1px solid rgba(255,255,255,.14)' });

function Form({ start, onDone }: { start: Draft; onDone: (saved: boolean) => void }) {
  const [d, setD] = useState<Draft>(start);
  const [busy, setBusy] = useState<number | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const set = (patch: Partial<Draft>) => setD(v => ({ ...v, ...patch }));
  const at = <T,>(list: T[], i: number, v: T) => list.map((x, k) => (k === i ? v : x));
  const upload = async (i: number, file: File | undefined) => {
    if (!file) return;
    setBusy(i); setError(null);
    try {
      const { token } = await ask<{ token: string }>('ed_upload', { data: await shrink(file) });
      setD(v => ({ ...v, pictures: at(v.pictures, i, token) }));
    } catch (e: any) { setError(e.message); }
    setBusy(null);
  };
  const save = async () => {
    setBusy('save'); setError(null);
    try { await ask('ed_save', { puzzle: { ...d, variants: d.variants.split('\n').map(v => v.trim()).filter(Boolean) } }); onDone(true); }
    catch (e: any) { setError(e.message); setBusy(null); }
  };
  if (preview) {
    return (
      <div className="flex flex-col" style={{ gap: 8 }} data-testid="decode-ed-preview">
        <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>{categoryLabel(d.category)}</p>
        <p className="font-display font-black" style={{ fontSize: 17, margin: 0 }}>{d.question}</p>
        <div className="grid grid-cols-2" style={{ gap: 8 }}>
          {d.pictures.map((t, i) => <div key={i} style={{ aspectRatio: '1 / 1', borderRadius: 14, overflow: 'hidden', background: '#1a0f26' }}>{t && <img src={picUrl(t)} alt="" className="w-full h-full" style={{ objectFit: 'cover' }} />}</div>)}
        </div>
        <div style={panel}>
          <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }}>{d.answer}</p>
          {d.explanation && <p className="font-mono" style={{ fontSize: 12.5, margin: '4px 0' }}>{d.explanation}</p>}
          {d.notes.map((n, i) => n && <p key={i} className="font-mono" style={{ fontSize: 12.5, margin: 0 }}>{i + 1}. {n}</p>)}
        </div>
        <button onClick={() => setPreview(false)} className="font-display font-black" style={btn(ACCENT, '#2a1500')}>← რედაქტირება</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col select-text" style={{ gap: 8 }} data-testid="decode-ed-form">
      <select value={d.category} onChange={e => set({ category: e.target.value })} aria-label="კატეგორია" style={field}>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      <input value={d.question} onChange={e => set({ question: e.target.value })} maxLength={140} placeholder="კითხვა" data-testid="decode-ed-question" style={field} />
      <input value={d.answer} onChange={e => set({ answer: e.target.value })} maxLength={60} placeholder="პასუხი" data-testid="decode-ed-answer" style={field} />
      <textarea value={d.variants} onChange={e => set({ variants: e.target.value })} rows={3} placeholder={'სხვა მისაღები ვარიანტები, თითო ხაზზე\n(გვარი ცალკე, ლათინური წერა…)'} data-testid="decode-ed-variants" style={field} />
      <textarea value={d.explanation} onChange={e => set({ explanation: e.target.value })} maxLength={500} rows={2} placeholder="განმარტება" style={field} />
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="flex items-center" style={{ ...panel, gap: 10 }}>
          <label className="flex items-center justify-center flex-shrink-0 overflow-hidden" style={{ width: 92, height: 92, borderRadius: 12, border: `1px dashed ${ACCENT}`, cursor: 'pointer' }}>
            {d.pictures[i] ? <img src={picUrl(d.pictures[i]!)} alt="" className="w-full h-full" style={{ objectFit: 'cover' }} />
              : <span className="font-mono text-center" style={{ fontSize: 12, color: MUTE }}>{busy === i ? 'იტვირთება…' : `+ სურათი ${i + 1}`}</span>}
            <input type="file" accept="image/*" className="sr-only" data-testid={`decode-ed-file-${i}`} onChange={e => { void upload(i, e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <textarea value={d.notes[i] ?? ''} onChange={e => set({ notes: at(d.notes, i, e.target.value) })} maxLength={200} rows={3} placeholder={`რას ნიშნავს ${i + 1}-ლი სურათი`} style={{ ...field, flex: 1, minWidth: 0 }} />
        </div>
      ))}
      <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>სურათები იხსნება ამ თანმიმდევრობით: ყველაზე ძნელი მინიშნება პირველი.</p>
      <label className="flex items-center font-mono" style={{ gap: 8, minHeight: 44, fontSize: 14 }}><input type="checkbox" checked={d.enabled} onChange={e => set({ enabled: e.target.checked })} style={{ width: 20, height: 20 }} />ჩართულია თამაშში</label>
      {error && <p role="alert" className="font-mono" data-testid="decode-ed-error" style={{ color: RED, fontSize: 13, margin: 0 }}>{error}</p>}
      <div className="flex" style={{ gap: 6 }}>
        <button onClick={() => onDone(false)} className="font-display font-bold" style={btn('rgba(255,255,255,.07)')}>გაუქმება</button>
        <button onClick={() => setPreview(true)} data-testid="decode-ed-preview-btn" className="font-display font-bold flex-1" style={btn('rgba(255,255,255,.07)')}>👁 გადახედვა</button>
        <button onClick={() => { void save(); }} disabled={busy !== null} data-testid="decode-ed-save" className="font-display font-black flex-1 disabled:opacity-40" style={btn(ACCENT, '#2a1500')}>შენახვა</button>
      </div>
    </div>
  );
}

export function DecodeEditor({ onBack }: { onBack: () => void }) {
  const [list, setList] = useState<DeEditorPuzzle[] | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [category, setCategory] = useState('all');
  const needle = find.trim().toLowerCase();
  const shown = list?.filter(p => (category === 'all' || p.category === category) && (!needle || [p.answer, ...p.variants].some(v => v.toLowerCase().includes(needle))));
  const load = useCallback(async () => { try { setList(await ask<DeEditorPuzzle[]>('ed_list')); setError(null); } catch (e: any) { setError(e.message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (event: string, data: Record<string, unknown>) => { try { await ask(event, data); } catch (e: any) { setError(e.message); } await load(); };
  return (
    <Shell title={editing ? (editing.id ? 'რედაქტირება' : 'ახალი თავსატეხი') : 'თავსატეხები'} sub="გაშიფრე · ოუნერი" onClose={editing ? () => setEditing(null) : onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 14px 40px', gap: 8 }} data-testid="decode-editor">
          {editing ? <Form start={editing} onDone={saved => { setEditing(null); if (saved) void load(); }} /> : (
            <>
              <button onClick={() => setEditing(blank())} data-testid="decode-ed-new" className="font-display font-black" style={btn(ACCENT, '#2a1500')}>+ ახალი თავსატეხი</button>
              {error && <p role="alert" className="font-mono" style={{ color: RED, fontSize: 13, margin: 0 }}>{error}</p>}
              {list && <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>სულ {list.length} · ჩართული {list.filter(p => p.enabled).length}</p>}
              {list && (
                <div className="flex" style={{ gap: 6 }}>
                  <input value={find} onChange={e => setFind(e.target.value)} placeholder="ძებნა პასუხით…" aria-label="ძებნა" data-testid="decode-ed-find" className="select-text" style={{ ...field, flex: 1, minWidth: 0 }} />
                  <select value={category} onChange={e => setCategory(e.target.value)} aria-label="კატეგორიის ფილტრი" style={{ ...field, width: 'auto', maxWidth: '46%' }}>
                    <option value="all">ყველა</option>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </div>
              )}
              {shown?.map(p => (
                <div key={p.id} className="flex items-center" style={{ ...panel, gap: 8, opacity: p.enabled ? 1 : 0.55 }} data-testid="decode-ed-row">
                  {p.pictures[3] && <img src={picUrl(p.pictures[3])} alt="" loading="lazy" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />}
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-black truncate" style={{ fontSize: 14, margin: 0 }}>{p.answer}</p>
                    <p className="font-mono truncate" style={{ fontSize: 12, margin: 0, color: MUTE }}>{categoryLabel(p.category)}</p>
                  </div>
                  <button onClick={() => { void run('ed_enable', { id: p.id, on: !p.enabled }); }} aria-label={p.enabled ? 'გამორთვა' : 'ჩართვა'} data-testid="decode-ed-toggle" style={{ ...btn('rgba(255,255,255,.07)', p.enabled ? TEAL : MUTE), minWidth: 46, padding: 0 }}>{p.enabled ? '●' : '○'}</button>
                  <button onClick={() => setEditing({ ...p, variants: p.variants.join('\n') })} aria-label="რედაქტირება" data-testid="decode-ed-edit" style={{ ...btn('rgba(255,255,255,.07)'), minWidth: 46, padding: 0 }}>✏️</button>
                  <button onClick={() => { if (window.confirm(`წავშალოთ «${p.answer}»?`)) void run('ed_delete', { id: p.id }); }} aria-label="წაშლა" data-testid="decode-ed-delete" style={{ ...btn('rgba(255,107,129,.14)', RED), minWidth: 46, padding: 0 }}>🗑</button>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}
