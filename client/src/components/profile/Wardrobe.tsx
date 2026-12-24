import { FrameArt } from '@/components/newyear/FrameArt';
import { useState, type ReactNode } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import {
  FRAMES, TITLES, ROLE_SKINS, WALLPAPERS, BORDERS, NAME_COLORS, PROFILE_BACKGROUNDS, RARITY_COLOR,
  getFrameById, getTitleById, getRoleSkinById, getWallpaperById, getBackgroundById,
} from '@/constants/cosmetics';
import type { PlayerCosmetics, PlayerProfilePublic, Res } from '@/types/index';
import { itemName, RARITY_KA } from './logic';
import { Section } from './Section';

type Slot = 'frame' | 'title' | 'role_skin' | 'wallpaper' | 'border' | 'name_color';
type Tab = 'frames' | 'titles' | 'skins' | 'wallpapers' | 'borders' | 'colors';

const swatch = (style: React.CSSProperties, child?: ReactNode) =>
  <span aria-hidden style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, ...style }}>{child}</span>;

/** Cosmetics and the background shop: the same equip and buy calls as before. */
export function Wardrobe({ profile }: { profile: PlayerProfilePublic }) {
  const [tab, setTab] = useState<Tab>('frames');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const c = profile.cosmetics;
  const unlocked = c?.unlockedItems ?? [];
  const own = <T extends { id: string }>(l: readonly T[]) => l.filter(x => unlocked.includes(x.id));
  const apply = (cosmetics: PlayerCosmetics) => useAuthStore.setState(s => (s.profile ? { profile: { ...s.profile, cosmetics } } : s));

  const equip = async (type: Slot, itemId: string | null) => {
    if (busy) return;
    setBusy(itemId ?? type);
    try {
      const r = await emitWithAck<{ type: string; itemId: string | null }, Res<PlayerCosmetics>>('cosmetics:equip', { type, itemId });
      if (r.ok) apply(r.data);
    } finally { setBusy(null); }
  };
  const buy = async (itemId: string) => {
    if (busy) return;
    setBusy(itemId); setMsg(null);
    try {
      const r = await emitWithAck<{ itemId: string }, Res<{ cosmetics: PlayerCosmetics; newBalance: number }>>('cosmetics:buy_item' as any, { itemId });
      // The balance card follows the server's own coins:updated; nothing to keep here.
      if (r.ok) { apply(r.data.cosmetics); setMsg('შეძენილია!'); }
      else setMsg(/[\u10A0-\u10FF]/.test(r.error) ? r.error : 'ვერ შეიძინე — შეამოწმე ბალანსი.');
    } finally { setBusy(null); setTimeout(() => setMsg(null), 3000); }
  };

  const row = (item: { id: string; name: string; rarity: string }, art: ReactNode, type: Slot, equipped: string | null, price?: number) => {
    const on = equipped === item.id;
    const owned = price === undefined || unlocked.includes(item.id);
    return (
      <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, border: `1px solid ${on ? 'var(--vm-accent, #9b00ff)' : 'var(--vm-hairline, rgba(255,255,255,.08))'}`, marginBottom: 6 }}>
        {art}
        <span className="pf-grow">
          <span className="pf-t" style={{ fontSize: 13 }}>{itemName(item)}</span>
          <span className="pf-s" style={{ color: (RARITY_COLOR as Record<string, string>)[item.rarity] }}>{RARITY_KA[item.rarity] ?? item.rarity}{!owned && price ? ` · ${price} 🪙` : ''}</span>
        </span>
        <button type="button" className="pf-btn" data-v={on ? 'accent' : undefined} style={{ minHeight: 44, fontSize: 12.5 }} disabled={!!busy} onClick={() => (owned ? equip(type, on ? null : item.id) : buy(item.id))}>
          {busy === item.id ? '…' : !owned ? 'ყიდვა' : on ? 'მოხსნა' : 'ჩაცმა'}
        </button>
      </div>
    );
  };
  const none = <p className="pf-s" style={{ textAlign: 'center', padding: '12px 0' }}>ჯერ არაფერი გაქვს გახსნილი — ლეველის მატებასთან ერთად გაიხსნება.</p>;
  const eq = {
    frame: getFrameById(c?.equippedFrame ?? null), title: getTitleById(c?.equippedTitle ?? null), skin: getRoleSkinById(c?.equippedRoleSkin ?? null),
    wall: getWallpaperById(c?.equippedWallpaper ?? null) ?? getBackgroundById(c?.equippedWallpaper ?? null),
  };
  const tabs: Array<[Tab, string]> = [
    ['frames', `ჩარჩოები ${own(FRAMES).length}`], ['titles', `ტიტულები ${own(TITLES).length}`], ['skins', `ბარათები ${own(ROLE_SKINS).length}`],
    ['wallpapers', 'ფონები'], ['borders', `რგოლები ${own(BORDERS).length}`], ['colors', `ფერები ${own(NAME_COLORS).length}`],
  ];

  return (
    <Section icon="✨" title="გარდერობი და ფონები" hint={[eq.frame, eq.title, eq.skin, eq.wall].filter(Boolean).map(x => itemName(x!)).join(' · ') || 'ჩარჩოები, ტიტულები, ფონები'} testId="pf-wardrobe">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {tabs.map(([id, label]) => <button key={id} type="button" className="pf-btn" data-v={tab === id ? 'accent' : undefined} aria-pressed={tab === id} style={{ minHeight: 44, fontSize: 12.5, flex: '1 0 30%', padding: '0 6px' }} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {msg && <p role="status" className="pf-s" style={{ textAlign: 'center', marginBottom: 6, color: 'var(--vm-success, #34e0a1)' }}>{msg}</p>}
      {tab === 'frames' && (own(FRAMES).length ? own(FRAMES).map(f => row(f, swatch({ position: 'relative', borderRadius: 99, background: `linear-gradient(135deg, ${f.colors[0]}, ${f.colors[1]})`, boxShadow: `0 0 8px ${f.glow}` }, f.art ? <FrameArt size={40} /> : f.badge), 'frame', c?.equippedFrame ?? null)) : none)}
      {tab === 'titles' && (own(TITLES).length ? own(TITLES).map(t => row(t, swatch({ color: t.color, border: `1px solid ${t.color}66` }, 'T'), 'title', c?.equippedTitle ?? null)) : none)}
      {tab === 'skins' && (own(ROLE_SKINS).length ? own(ROLE_SKINS).map(s => row(s, swatch({ background: s.bg, border: `2px solid ${s.c1}` }, '🃏'), 'role_skin', c?.equippedRoleSkin ?? null)) : none)}
      {tab === 'wallpapers' && (
        <>
          {PROFILE_BACKGROUNDS.map(b => row(b, swatch({ background: b.css, border: `1px solid ${b.accent}66` }), 'wallpaper', c?.equippedWallpaper ?? null, b.price))}
          {own(WALLPAPERS).map(w => row(w, swatch({ background: w.gradient, border: `1px solid ${w.accent}66` }), 'wallpaper', c?.equippedWallpaper ?? null))}
        </>
      )}
      {tab === 'borders' && (own(BORDERS).length ? own(BORDERS).map(b => row(b, swatch({ borderRadius: 99, background: `linear-gradient(135deg, ${b.colors[0]}, ${b.colors[1]})` }), 'border', c?.equippedBorder ?? null)) : none)}
      {tab === 'colors' && (own(NAME_COLORS).length ? own(NAME_COLORS).map(n => row(n, swatch({ color: n.color, border: `1px solid ${n.color}55`, background: 'rgba(255,255,255,.06)' }, 'აბ'), 'name_color', c?.equippedNameColor ?? null)) : none)}
    </Section>
  );
}
