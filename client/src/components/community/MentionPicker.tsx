import { OwnerRinged } from '@/components/ui/OwnerRing';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { makeMentionToken } from '@/utils/mentions';
import type { Res } from '@/types/index';

export interface MentionCandidate { id: string; username: string; avatar: string; avatarUrl: string | null; online?: boolean }

let onlineCache: { at: number; list: MentionCandidate[] } | null = null;
async function loadOnline(): Promise<MentionCandidate[]> {
  if (onlineCache && Date.now() - onlineCache.at < 30_000) return onlineCache.list;
  try {
    const r = await emitWithAck<undefined, Res<any>>('community:online_members');
    const members = (r as any)?.data?.members ?? [];
    const list = members.map((m: any) => ({ id: m.playerId, username: m.username, avatar: m.avatar, avatarUrl: m.avatarUrl ?? null, online: true }));
    onlineCache = { at: Date.now(), list };
    return list;
  } catch { return []; }
}

const TRIGGER_RE = /(^|\s)@([^@\[\]()\n]{0,24})$/;

/** Autocomplete for `@` in a textarea/input. Inserts `@[Name](id) ` tokens. */
export function useMentions(
  ref: RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  value: string,
  setValue: (v: string) => void,
  enabled = true,
) {
  const myId = useAuthStore(s => (s as any).profile?.id ?? (s as any).user?.id ?? null) as string | null;
  const [anchor, setAnchor] = useState<{ start: number; query: string } | null>(null);
  const [items, setItems] = useState<MentionCandidate[]>([]);
  const [active, setActive] = useState(0);
  const [above, setAbove] = useState(true);
  const dismissed = useRef<number>(-1);
  const seq = useRef(0);

  const detect = useCallback(() => {
    const el = ref.current;
    if (!enabled || !el || document.activeElement !== el) { setAnchor(null); return; }
    const caret = el.selectionStart ?? value.length;
    const m = TRIGGER_RE.exec(value.slice(0, caret));
    if (!m) { setAnchor(null); dismissed.current = -1; return; }
    const start = caret - m[2]!.length - 1;
    if (start === dismissed.current) { setAnchor(null); return; }
    setAnchor(prev => (prev && prev.start === start && prev.query === m[2] ? prev : { start, query: m[2]! }));
    setAbove(el.getBoundingClientRect().top > 250);
  }, [ref, value, enabled]);

  useEffect(() => { detect(); }, [detect]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = () => detect();
    el.addEventListener('click', h); el.addEventListener('keyup', h); el.addEventListener('focus', h);
    return () => { el.removeEventListener('click', h); el.removeEventListener('keyup', h); el.removeEventListener('focus', h); };
  }, [ref, detect]);

  // fetch candidates (debounced)
  const q = anchor?.query ?? null;
  useEffect(() => {
    if (q === null) { setItems([]); return; }
    const my = ++seq.current;
    const t = setTimeout(async () => {
      let list: MentionCandidate[] = [];
      if (!q.trim()) list = await loadOnline();
      else {
        try { list = ((await emitWithAck<any, Res<MentionCandidate[]>>('community:mention_search', { q })) as any)?.data ?? []; } catch { list = []; }
      }
      if (my !== seq.current) return;
      // Typing a name searches everyone, yourself too; the bare "@" list is who else is here.
      setItems(q.trim() ? list.slice(0, 20) : list.filter(c => c.id !== myId).slice(0, 6));
      setActive(0);
    }, q.trim() ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, myId]);

  const open = !!anchor && items.length > 0;

  const select = useCallback((c: MentionCandidate) => {
    const el = ref.current;
    if (!anchor || !el) return;
    const caret = el.selectionStart ?? value.length;
    const token = makeMentionToken(c.username, c.id) + ' ';
    const next = value.slice(0, anchor.start) + token + value.slice(caret);
    setValue(next);
    setAnchor(null); setItems([]);
    const pos = anchor.start + token.length;
    requestAnimationFrame(() => { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* */ } });
  }, [anchor, ref, value, setValue]);

  // keyboard (native capture so it wins over the field's own Enter handler)
  const st = useRef({ open, items, active, select, anchor });
  st.current = { open, items, active, select, anchor };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = (e: Event) => {
      const k = e as KeyboardEvent; const s = st.current;
      if (!s.open) return;
      if (k.key === 'ArrowDown') { k.preventDefault(); setActive(a => (a + 1) % s.items.length); }
      else if (k.key === 'ArrowUp') { k.preventDefault(); setActive(a => (a - 1 + s.items.length) % s.items.length); }
      else if (k.key === 'Enter' || k.key === 'Tab') { k.preventDefault(); k.stopPropagation(); s.select(s.items[s.active]!); }
      else if (k.key === 'Escape') { k.preventDefault(); dismissed.current = s.anchor!.start; setAnchor(null); }
    };
    el.addEventListener('keydown', h);
    return () => el.removeEventListener('keydown', h);
  }, [ref]);

  return { open, items, active, select, above, setActive };
}

export function MentionPicker({ m }: { m: ReturnType<typeof useMentions> }) {
  if (!m.open) return null;
  return (
    <div
      data-testid="mention-picker"
      className="absolute left-0 right-0 z-50 rounded-xl overflow-y-auto"
      style={{
        [m.above ? 'bottom' : 'top']: 'calc(100% + 4px)', maxHeight: 216,
        background: '#0d0818', border: '1px solid rgba(192,132,252,0.35)', boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
      } as any}
    >
      {m.items.map((c, i) => (
        <button
          key={c.id}
          type="button"
          data-testid="mention-row"
          onMouseDown={e => e.preventDefault()}
          onClick={() => m.select(c)}
          onMouseEnter={() => m.setActive(i)}
          className="w-full flex items-center gap-2 px-2.5 py-2 text-left"
          style={{ background: i === m.active ? 'rgba(192,132,252,0.15)' : 'transparent', minHeight: 36 }}
        >
          <OwnerRinged pid={c.id} src={c.avatarUrl}>
          <span className="relative w-7 h-7 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-sm shrink-0">
            {c.avatarUrl ? <img src={c.avatarUrl} alt="" className="w-full h-full object-cover" /> : c.avatar}
          </span>
          </OwnerRinged>
          <span className="font-mono text-xs text-white/90 truncate flex-1">{c.username}</span>
          {c.online && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#22c55e' }} />}
        </button>
      ))}
    </div>
  );
}
