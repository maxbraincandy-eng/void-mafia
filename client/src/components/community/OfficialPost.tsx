/**
 * What makes the official account ("Void - News") look unlike anybody else's.
 *
 * The server says which posts are official (`post.official`, `post.newsKind`); this file only draws it:
 * a gold-and-neon frame with a bar on top, a ring around the logo that slowly turns, a "Void Official" stamp
 * by the name, a coloured label for the kind of post, the strip of the latest news at the top of the feed, and
 * the switch that sends a notification when a new one is posted.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useCommunityStore } from '@/store/communityStore';
import { timeAgo } from '@/components/community/shared';

export type NewsKind = 'news' | 'tech' | 'event' | 'important' | 'update';

export const NEWS_KINDS: { id: NewsKind; emoji: string; label: string; color: string }[] = [
  { id: 'news',      emoji: '🆕', label: 'სიახლე',       color: '#22d3ee' },
  { id: 'update',    emoji: '🚀', label: 'განახლება',    color: '#4ade80' },
  { id: 'event',     emoji: '🎉', label: 'ივენთი',       color: '#f472b6' },
  { id: 'tech',      emoji: '🔧', label: 'ტექნიკური',    color: '#fb923c' },
  { id: 'important', emoji: '⚠️', label: 'მნიშვნელოვანი', color: '#f87171' },
];

export function kindMeta(kind: string | null | undefined) {
  return NEWS_KINDS.find(k => k.id === kind) ?? null;
}

const GOLD = '255,215,0';

/** The card's frame — merged over the ordinary card style when the post is official. */
export const OFFICIAL_CARD: CSSProperties = {
  borderColor: `rgba(${GOLD},0.55)`,
  background: `linear-gradient(135deg, rgba(${GOLD},0.07), rgba(155,0,255,0.08) 60%, rgba(0,245,255,0.05))`,
  boxShadow: `0 0 20px rgba(${GOLD},0.12), inset 0 0 24px rgba(155,0,255,0.06)`,
};

const KEYFRAMES = `@keyframes vmOfficialSpin{to{transform:rotate(360deg)}}@keyframes vmOfficialGlint{0%{transform:translateX(-120%)}60%,100%{transform:translateX(220%)}}`;

function Keyframes() { return <style>{KEYFRAMES}</style>; }

/** The bar across the top of an official post: who is speaking and what kind of post it is. */
export function OfficialBar({ kind }: { kind: string | null | undefined }) {
  const k = kindMeta(kind);
  return (
    <div
      className="-mx-4 -mt-3.5 px-4 py-1.5 rounded-t-2xl flex items-center justify-between gap-2 overflow-hidden relative"
      style={{ background: `linear-gradient(90deg, rgba(${GOLD},0.22), rgba(155,0,255,0.2), rgba(0,245,255,0.14))`, borderBottom: `1px solid rgba(${GOLD},0.3)` }}
      data-testid="official-bar"
    >
      <Keyframes />
      <span aria-hidden style={{ position: 'absolute', inset: 0, width: '35%', background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.14), transparent)', animation: 'vmOfficialGlint 5s ease-in-out infinite' }} />
      <span className="font-mono text-[11px] uppercase tracking-widest font-bold relative" style={{ color: `rgb(${GOLD})`, textShadow: `0 0 8px rgba(${GOLD},0.45)` }}>
        📣 ოფიციალური განცხადება
      </span>
      {k && (
        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full relative whitespace-nowrap"
          style={{ color: k.color, background: 'rgba(0,0,0,0.35)', border: `1px solid ${k.color}66` }} data-testid="official-kind">
          {k.emoji} {k.label}
        </span>
      )}
    </div>
  );
}

/** A slowly turning ring around the logo. Does nothing when the post is not official. */
export function OfficialRing({ active, size, children }: { active: boolean; size: number; children: ReactNode }) {
  if (!active) return <>{children}</>;
  const pad = 3;
  return (
    <span style={{ position: 'relative', display: 'inline-flex', width: size + pad * 2, height: size + pad * 2, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Keyframes />
      <span aria-hidden style={{
        position: 'absolute', inset: 0, borderRadius: '50%',
        background: `conic-gradient(from 0deg, rgb(${GOLD}), #9b00ff, #00f5ff, rgb(${GOLD}))`,
        animation: 'vmOfficialSpin 6s linear infinite', opacity: 0.95,
      }} />
      <span style={{ position: 'relative', display: 'inline-flex', borderRadius: '50%', background: '#0a0a12', padding: 1.5 }}>{children}</span>
    </span>
  );
}

/** The stamp beside the name. */
export function OfficialMark() {
  return (
    <span className="font-mono font-bold whitespace-nowrap" data-testid="official-mark"
      style={{ fontSize: 9, letterSpacing: 1, padding: '1px 6px', borderRadius: 999, color: '#1a1200', background: `linear-gradient(135deg, rgb(${GOLD}), #ffb800)`, boxShadow: `0 0 8px rgba(${GOLD},0.5)` }}>
      ✓ OFFICIAL
    </span>
  );
}

// ── The strip at the top of the feed ───────────────────────────────────────────────────────────────

interface StripItem { id: string; kind: NewsKind | null; text: string; createdAt: number; pinned: boolean; hasMedia: boolean }

const DISMISS_KEY = 'news.dismissed';
function readDismissed(): number { try { return Number(localStorage.getItem(DISMISS_KEY) ?? 0) || 0; } catch { return 0; } }
function writeDismissed(n: number) { try { localStorage.setItem(DISMISS_KEY, String(n)); } catch { /* the strip comes back next time */ } }

/** The switch that asks for a notification at each new official post. Its state comes with the strip (one request, not two). */
export function NewsBell({ initial, compact }: { initial: boolean; compact?: boolean }) {
  const [on, setOn] = useState<boolean>(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOn(initial); }, [initial]);
  const flip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r: any = await emitWithAck<any, any>('news:subscribe', { on: !on });
      if (r?.ok) setOn(Boolean(r.data?.subscribed));
    } catch { /* stays as it was */ }
    finally { setBusy(false); }
  };
  return (
    <button onClick={flip} disabled={busy} data-testid="news-bell"
      className="font-mono text-[11px] px-2.5 py-1 rounded-full whitespace-nowrap active:scale-95 transition-transform disabled:opacity-50"
      style={{
        color: on ? '#1a1200' : `rgb(${GOLD})`,
        background: on ? `linear-gradient(135deg, rgb(${GOLD}), #ffb800)` : 'rgba(0,0,0,0.3)',
        border: `1px solid rgba(${GOLD},0.5)`,
      }}>
      {on ? '🔔 ჩართულია' : compact ? '🔕 შემატყობინე' : '🔕 შემატყობინეთ სიახლეებზე'}
    </button>
  );
}

/** One request at a time, and the answer is kept for a few seconds: a page that mounts the strip twice (or hears auth twice) asks once. */
let stripCache: { at: number; p: Promise<{ items: StripItem[]; subscribed: boolean } | null> } | null = null;
function fetchStrip(force = false) {
  if (!force && stripCache && Date.now() - stripCache.at < 8000) return stripCache.p;
  const p = emitWithAck<undefined, any>('news:strip')
    .then(r => (r?.ok ? { items: (r.data.items ?? []) as StripItem[], subscribed: Boolean(r.data.subscribed) } : null))
    .catch(() => null);
  stripCache = { at: Date.now(), p };
  return p;
}

export function NewsStrip({ onOpenAll }: { onOpenAll?: () => void }) {
  const [items, setItems] = useState<StripItem[] | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback((force = false) => {
    void fetchStrip(force).then(r => { if (r) { setItems(r.items); setSubscribed(r.subscribed); } });
  }, []);
  useEffect(() => {
    // not in the first second: the page already sends a burst of requests when it opens, and the strip can wait
    const first = setTimeout(() => load(), 1200);
    const again = () => { if (document.visibilityState === 'visible') load(); };
    const onAuth = () => load();
    window.addEventListener('vm:auth-ready', onAuth);
    document.addEventListener('visibilitychange', again);
    const t = setInterval(again, 5 * 60_000);
    return () => { clearTimeout(first); window.removeEventListener('vm:auth-ready', onAuth); document.removeEventListener('visibilitychange', again); clearInterval(t); };
  }, [load]);

  // A new official post arrives in the feed (everybody is sent every new post): the strip learns of it at once.
  const newestOfficialInFeed = useCommunityStore(st => st.feedV2Posts.find(p => p.official)?.id ?? '');
  // only when it is a post the strip has not got yet
  const askedFor = useRef('');
  useEffect(() => {
    if (!newestOfficialInFeed || !items || askedFor.current === newestOfficialInFeed) return;
    askedFor.current = newestOfficialInFeed;
    if (!items.some(i => i.id === newestOfficialInFeed)) load(true);
  }, [newestOfficialInFeed, items, load]);

  if (!items || items.length === 0) return null;
  const newest = Math.max(...items.map(i => i.createdAt));
  // Closed with ✕, it stays closed until something newer is posted.
  if (dismissed >= newest) return null;
  const shown = items.slice(0, 2);

  return (
    <div className="rounded-2xl border overflow-hidden" data-testid="news-strip"
      style={{ borderColor: `rgba(${GOLD},0.5)`, background: `linear-gradient(135deg, rgba(${GOLD},0.09), rgba(155,0,255,0.09))`, boxShadow: `0 0 16px rgba(${GOLD},0.1)` }}>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5" style={{ borderBottom: `1px solid rgba(${GOLD},0.2)` }}>
        <span className="font-mono text-[11px] font-bold uppercase tracking-widest" style={{ color: `rgb(${GOLD})` }}>📣 Void News</span>
        <div className="flex items-center gap-2">
          <NewsBell initial={subscribed} compact />
          <button onClick={() => { writeDismissed(newest); setDismissed(newest); }} aria-label="დახურვა" data-testid="news-close"
            className="font-mono text-[13px] text-white/40 hover:text-white/80 px-1">✕</button>
        </div>
      </div>
      <div className="divide-y" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        {shown.map(it => {
          const k = kindMeta(it.kind);
          const isOpen = open === it.id;
          const long = it.text.length > 110;
          return (
            <button key={it.id} onClick={() => setOpen(isOpen ? null : it.id)} className="w-full text-left px-3 py-2 block" data-testid="news-item">
              <div className="flex items-center gap-2 mb-0.5">
                {k && <span className="font-mono text-[10px] font-bold" style={{ color: k.color }}>{k.emoji} {k.label}</span>}
                {it.pinned && <span className="font-mono text-[10px] text-white/40">📌</span>}
                <span className="font-mono text-[10px] text-white/30">{timeAgo(it.createdAt)}</span>
              </div>
              <p className="font-mono text-[12px] text-white/80 leading-relaxed" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {isOpen || !long ? it.text : it.text.slice(0, 110).trimEnd() + '…'}
                {it.hasMedia && !it.text && '🖼'}
              </p>
            </button>
          );
        })}
      </div>
      {onOpenAll && (
        <button onClick={onOpenAll} className="w-full font-mono text-[11px] py-1.5" style={{ color: `rgb(${GOLD})`, borderTop: `1px solid rgba(${GOLD},0.2)` }}>
          ყველა სიახლე →
        </button>
      )}
    </div>
  );
}

// ── The composer's kind picker (shown only to those who may use it) ────────────────────────────────

export function NewsKindPicker({ value, onChange }: { value: NewsKind | null; onChange: (k: NewsKind | null) => void }) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    let alive = true;
    emitWithAck<undefined, any>('news:me').then(r => { if (alive && r?.ok) setCan(Boolean(r.data?.canLabel)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!can) return null;
  return (
    <div className="mb-3 rounded-xl p-2.5" style={{ border: `1px solid rgba(${GOLD},0.35)`, background: `rgba(${GOLD},0.05)` }} data-testid="kind-picker">
      <p className="font-mono text-[11px] mb-1.5" style={{ color: `rgb(${GOLD})` }}>📣 ოფიციალური პოსტის ტიპი</p>
      <div className="flex flex-wrap gap-1.5">
        {NEWS_KINDS.map(k => {
          const on = value === k.id;
          return (
            <button key={k.id} onClick={() => onChange(on ? null : k.id)} data-testid={`kind-${k.id}`}
              className="font-mono text-[11px] px-2.5 py-1 rounded-full active:scale-95 transition-transform"
              style={{ color: on ? '#0a0a12' : k.color, background: on ? k.color : 'rgba(0,0,0,0.3)', border: `1px solid ${k.color}88` }}>
              {k.emoji} {k.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
