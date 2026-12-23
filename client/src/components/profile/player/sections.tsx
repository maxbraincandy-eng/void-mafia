/** The showcase part of another player's profile. Every section draws nothing when there is nothing to show. */
import { useState } from 'react';
import { GiftArt } from '@/components/gifts/GiftArt';
import { IQLogo } from '@/components/iq/IQLogo';
import { MFN_VISIBLE } from '@/lib/featureFlags';
import { giftDate, giftNameKa, publicDisplay, senderLabel, showcaseOrder, MAX_PINNED } from '@/lib/giftLogic';
import {
  FRAMES, TITLES, BORDERS, WALLPAPERS, ROLE_SKINS, NAME_COLORS, RARITY_COLOR,
} from '@/constants/cosmetics';
import type { PlayerCosmetics, UserGift } from '@/types/index';
import type { IQPublicProfile } from '@/types/iq';
import { fmt, gameMeta, itemName, topGames, type MedalInput } from '../logic';
import { XpLine, type LevelInfo } from '../LevelRing';
import { earnedMedals, iqPercentileKa } from '../playerLogic';
import type { ProfileSummary } from '../useProfileSummary';

const HIDDEN = MFN_VISIBLE ? [] : ['mfn'];

export function StatStrip({ info, summary }: { info: LevelInfo; summary: ProfileSummary | null }) {
  const king = summary?.king;
  return (
    <section className="pl-card" data-testid="pl-stats">
      <XpLine info={info} />
      {king?.all && (
        <div className="pl-grid">
          {king.season && <div className="pl-num"><b className="pl-gold">{fmt(king.season.points)}</b><span>ქულა ამ თვეში</span></div>}
          {king.season && <div className="pl-num"><b>#{king.season.rank}</b><span>ადგილი თვეში</span></div>}
          <div className="pl-num"><b>{fmt(king.all.points)}</b><span>ქულა სულ</span></div>
          {!king.season && <div className="pl-num"><b>#{king.all.rank}</b><span>ადგილი სულ</span></div>}
        </div>
      )}
    </section>
  );
}

export function GiftShowcase({ gifts, total }: { gifts: UserGift[]; total: number }) {
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const shown = showcaseOrder(publicDisplay(gifts));
  if (shown.length === 0) return null;
  const favourites = shown.filter(g => g.pinned).slice(0, MAX_PINNED);
  const rest = shown.filter(g => !favourites.includes(g));
  const sel = shown.find(g => g.id === picked);
  const tile = (g: UserGift, size: number, favourite = false) => (
    <button key={g.id} type="button" className="pl-gift" data-testid="pl-gift" aria-pressed={picked === g.id} aria-label={`${giftNameKa(g.giftName)} — ${senderLabel(g)}`} onClick={() => setPicked(p => (p === g.id ? null : g.id))}>
      <GiftArt gift={g} size={size} />
      {favourite && <b>{giftNameKa(g.giftName)}</b>}
      <span>{senderLabel(g)}</span>
    </button>
  );
  return (
    <section className="pl-card" data-v="gold" data-testid="pl-gifts">
      <h3 className="pl-h">საჩუქრები<small>{total || shown.length}</small></h3>
      {favourites.length > 0 && <div className="pl-pedestal" data-testid="pl-favorites">{favourites.map(g => tile(g, 68, true))}</div>}
      {rest.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
          {(all ? rest : rest.slice(0, 4)).map(g => tile(g, 48))}
        </div>
      )}
      {sel && (
        <div role="status" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 14, background: 'rgba(0,0,0,.24)', fontSize: 12.5, lineHeight: 1.5 }}>
          <b>{giftNameKa(sel.giftName)}</b> · {senderLabel(sel)} · {giftDate(sel.openedAt ?? sel.createdAt)}
          {sel.message && <p style={{ fontStyle: 'italic', overflowWrap: 'anywhere' }}>„{sel.message}“</p>}
        </div>
      )}
      {rest.length > 4 && <button type="button" className="pl-btn" style={{ marginTop: 10 }} onClick={() => setAll(a => !a)}>{all ? 'ნაკლები' : `ყველა საჩუქარი (${shown.length})`}</button>}
    </section>
  );
}

export function GamesShowcase({ summary, mine }: { summary: ProfileSummary | null; mine: boolean }) {
  const [all, setAll] = useState(false);
  const standing = summary?.king.all;
  const games = topGames(standing?.byGame, HIDDEN);
  if (games.length === 0) return null;
  const best = games[0]!.points;
  return (
    <section className="pl-card" data-testid="pl-games">
      <h3 className="pl-h">{mine ? 'ჩემი თამაშები' : 'მისი თამაშები'}{standing && <small className="pf-wide">{fmt(standing.games)} თამაში · {fmt(standing.wins)} მოგება</small>}</h3>
      {!all ? (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(3, games.length)}, minmax(0, 1fr))`, gap: 8 }}>
          {games.slice(0, 3).map((g, i) => {
            const m = gameMeta(g.id);
            return (
              <div key={g.id} data-testid="pl-game" style={{ minWidth: 0, textAlign: 'center', padding: '12px 4px 10px', borderRadius: 18, border: `1px solid ${m.color}${i === 0 ? '88' : '40'}`, background: `linear-gradient(180deg, ${m.color}2b, ${m.color}08)` }}>
                <p aria-hidden style={{ fontSize: 30, lineHeight: 1.15 }}>{m.emoji}</p>
                <p style={{ fontSize: 12, fontWeight: 800, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{m.name}</p>
                <p style={{ fontSize: 11.5, whiteSpace: 'nowrap', color: 'var(--vm-text-3, #9aa2bd)' }}>{i === 0 ? '★ ' : ''}{fmt(g.points)}<span className="pf-wide"> ქულა</span></p>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {games.map(g => {
            const m = gameMeta(g.id);
            return (
              <div key={g.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, marginBottom: 4 }}><span>{m.emoji} {m.name}</span><b>{fmt(g.points)}</b></div>
                <div className="pf-bar" style={{ height: 6 }}><i style={{ width: `${(g.points / best) * 100}%`, background: m.color }} /></div>
              </div>
            );
          })}
        </div>
      )}
      {games.length > 3 && <button type="button" className="pl-btn" style={{ marginTop: 10 }} onClick={() => setAll(a => !a)}>{all ? 'ნაკლები' : `ყველა თამაში (${games.length})`}</button>}
    </section>
  );
}

export function MedalRow({ input }: { input: MedalInput }) {
  const list = earnedMedals(input);
  const [picked, setPicked] = useState<string | null>(null);
  if (list.length === 0) return null;
  const sel = list.find(m => m.id === picked);
  return (
    <section className="pl-card" data-testid="pl-medals">
      <h3 className="pl-h">მედლები<small>{list.length}</small></h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px 8px' }}>
        {list.map(m => (
          <button key={m.id} type="button" aria-pressed={picked === m.id} onClick={() => setPicked(p => (p === m.id ? null : m.id))} style={{ width: 66, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
            <span aria-hidden style={{ width: 54, height: 54, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 25, border: `2px solid ${m.color}`, background: `radial-gradient(circle at 50% 28%, ${m.color}66, ${m.color}0d 72%)`, boxShadow: `0 0 16px ${m.color}3d, inset 0 0 0 3px rgba(9,7,18,.75)` }}>{m.emoji}</span>
            <span style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.25, textAlign: 'center', overflowWrap: 'anywhere' }}>{m.name}</span>
          </button>
        ))}
      </div>
      {sel && <p role="status" className="pf-s" style={{ textAlign: 'center', marginTop: 10 }}>{sel.how} ✓</p>}
    </section>
  );
}

export function IqCard({ iq }: { iq: IQPublicProfile | null }) {
  if (!iq?.hasResult || iq.bestIq == null) return null;
  return (
    <section className="pl-card pl-row" data-testid="pl-iq" style={{ background: 'linear-gradient(120deg, rgba(0,229,255,.1), rgba(139,92,255,.12))', borderColor: 'rgba(120,200,255,.3)', padding: '12px 14px' }}>
      <IQLogo size={34} className="flex-shrink-0" />
      <span className="pf-grow">
        <span className="pf-t">VOID IQ</span>
        {iq.bestPercentile != null && <span className="pf-s">{iqPercentileKa(iq.bestPercentile)}</span>}
      </span>
      <span style={{ textAlign: 'right', flexShrink: 0 }}>
        <b style={{ display: 'block', fontSize: 24, fontWeight: 900, color: '#8ee9ff', lineHeight: 1.1 }}>{iq.bestIq}</b>
        {!!iq.rank && <span className="pf-s">#{iq.rank} ადგილი</span>}
      </span>
    </section>
  );
}

/** What they have unlocked (nothing locked is drawn). Folded: it is the least of the page. */
export function Collection({ cosmetics }: { cosmetics: PlayerCosmetics | undefined }) {
  const [open, setOpen] = useState(false);
  const unlocked = new Set(cosmetics?.unlockedItems ?? []);
  const items = [
    ...FRAMES.map(f => ({ id: f.id, name: f.name, rarity: f.rarity, swatch: f.colors })),
    ...BORDERS.map(b => ({ id: b.id, name: b.name, rarity: b.rarity, swatch: b.colors })),
    ...TITLES.map(t => ({ id: t.id, name: t.name, rarity: t.rarity, swatch: [t.color, t.color] as const })),
    ...WALLPAPERS.map(w => ({ id: w.id, name: w.name, rarity: w.rarity, swatch: [w.accent, w.accent] as const })),
    ...ROLE_SKINS.map(s => ({ id: s.id, name: s.name, rarity: s.rarity, swatch: [s.c1, s.c2] as const })),
    ...NAME_COLORS.map(n => ({ id: n.id, name: n.name, rarity: n.rarity, swatch: [n.color, n.color] as const })),
  ].filter(i => unlocked.has(i.id));
  if (items.length === 0) return null;
  return (
    <section className="pl-card" style={{ padding: 0 }} data-testid="pl-collection">
      <button type="button" className="pl-row" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span aria-hidden style={{ fontSize: 22 }}>✨</span>
        <span className="pf-grow"><span className="pf-t">კოლექცია</span><span className="pf-s">{items.length} გახსნილი</span></span>
        <span className="pf-chev" aria-hidden style={{ transform: open ? 'rotate(90deg)' : 'none' }}>›</span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 14px 14px' }}>
          {items.map(i => (
            <span key={i.id} className="pf-chip" style={{ borderColor: `${(RARITY_COLOR as Record<string, string>)[i.rarity]}66` }}>
              <i aria-hidden style={{ width: 10, height: 10, borderRadius: 99, background: `linear-gradient(135deg, ${i.swatch[0]}, ${i.swatch[1]})` }} />{itemName(i)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
