import { useRef, useState } from 'react';
import type { GiftCatalogItem } from '@/types/index';
import { RARITY_ORDER, giftFormProblem } from '@/lib/giftLogic';
import { GiftArt } from './GiftArt';
import { themeOf } from './giftTheme';

export const GIFT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_FILE = 8_000_000;
const MAX_SIDE = 768;

/** Read a picture and, when it is big, shrink it (same format, transparency kept): a gift never shows larger than ~130px. */
export function readGiftImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!GIFT_IMAGE_TYPES.includes(file.type)) { reject(new Error('მხარდაჭერილია მხოლოდ PNG, JPG და WebP.')); return; }
    if (file.size > MAX_FILE) { reject(new Error('სურათი 8MB-ზე პატარა უნდა იყოს.')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('სურათი ვერ წაიკითხა.'));
    reader.onload = () => {
      const raw = String(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('ფაილი სურათად არ იკითხება.'));
      img.onload = () => {
        try {
          const big = Math.max(img.naturalWidth, img.naturalHeight);
          if (big <= MAX_SIDE && file.size < 600_000) { resolve(raw); return; }
          const k = Math.min(1, MAX_SIDE / big);
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * k));
          c.height = Math.max(1, Math.round(img.naturalHeight * k));
          c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
          const out = c.toDataURL(file.type, 0.9);
          resolve(out.startsWith(`data:${file.type}`) ? out : raw);
        } catch { resolve(raw); }
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

const LABEL = 'block font-display font-bold text-[13px] text-white/80 mb-1.5';
const FIELD = 'w-full h-11 px-3.5 rounded-xl bg-white/5 border border-white/12 text-white text-[16px] placeholder-white/25 outline-none focus:border-[rgba(255,200,58,0.6)] transition-colors';

interface Props { initial?: GiftCatalogItem | null; onSave: (data: any) => Promise<void>; onCancel: () => void }

/** The owner's gift maker: a picture first, a live card of how it will look, then the details. */
export function GiftAdminForm({ initial, onSave, onCancel }: Props) {
  const legacy = !!initial && !initial.imageUrl; // an old emoji-only gift: still editable, still shown by its emoji
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDesc] = useState(initial?.description ?? '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? '');
  const [rarity, setRarity] = useState<string>(initial?.rarity ?? 'common');
  const [stars, setStars] = useState(initial?.stars ?? 1);
  const [priceText, setPriceText] = useState(String(initial?.price ?? 100));
  const [active, setActive] = useState(initial?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [busyImg, setBusyImg] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const price = parseInt(priceText, 10);
  const priceNum = Number.isFinite(price) ? price : 0;
  const th = themeOf(rarity);
  const setPrice = (n: number) => setPriceText(String(Math.max(0, Math.min(1_000_000, Math.round(n)))));

  const takeFile = async (file?: File | null) => {
    if (!file) return;
    setError(null); setBusyImg(true);
    try { setImageUrl(await readGiftImage(file)); } catch (e: any) { setError(e.message); }
    finally { setBusyImg(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const submit = async () => {
    const problem = giftFormProblem({ name, imageUrl, price: priceNum, legacy });
    if (problem) { setError(problem); return; }
    setError(null); setSaving(true);
    try {
      await onSave({ name: name.trim(), description: description.trim(), imageUrl, rarity, stars, price: priceNum, active });
    } catch (e: any) {
      setError(e?.message ?? 'ვერ შეინახა');
    } finally { setSaving(false); }
  };

  const stepBtn = 'w-11 h-11 rounded-xl flex items-center justify-center font-display font-bold text-[18px] text-white/80 active:scale-90 transition-transform bg-white/6 border border-white/12 flex-shrink-0';

  return (
    <div className="rounded-2xl p-4 space-y-5" data-testid="gift-form"
      style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.02))', border: '1px solid rgba(255,200,58,0.2)' }}>
      <h2 className="font-display font-bold text-white text-[16px]">{initial ? 'საჩუქრის რედაქტირება' : '🎁 ახალი საჩუქარი'}</h2>

      {/* picture + live card */}
      <div className="flex gap-3 items-stretch">
        <button type="button" onClick={() => fileRef.current?.click()} data-testid="gift-image-drop" aria-label="სურათის ატვირთვა"
          onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); void takeFile(e.dataTransfer.files?.[0]); }}
          className="relative flex-[1.2] min-w-0 aspect-square rounded-2xl overflow-hidden flex flex-col items-center justify-center text-center active:scale-[0.98] transition-transform"
          style={{ background: imageUrl ? 'repeating-conic-gradient(rgba(255,255,255,0.05) 0% 25%, rgba(255,255,255,0.02) 0% 50%) 50% / 16px 16px' : 'rgba(255,255,255,0.03)', border: `2px ${imageUrl ? 'solid' : 'dashed'} ${drag ? '#ffd873' : imageUrl ? th.border : 'rgba(255,255,255,0.22)'}` }}>
          {imageUrl ? (
            <>
              <img src={imageUrl} alt="" className="w-full h-full object-contain" draggable={false} />
              <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 h-7 rounded-full flex items-center font-display font-bold text-[11px] text-white whitespace-nowrap" style={{ background: 'rgba(0,0,0,0.65)' }}>🖼 შეცვლა</span>
            </>
          ) : busyImg ? (
            <span className="font-mono text-[12px] text-white/50">მუშავდება…</span>
          ) : (
            <>
              <span className="text-[34px] leading-none mb-1.5 opacity-80">🖼</span>
              <span className="font-display font-bold text-[13px] text-white/85 px-2">ატვირთე სურათი</span>
              <span className="font-mono text-[10.5px] text-white/40 mt-1 px-2 leading-snug">PNG, JPG, WebP<br />კვადრატული, ≤ 8MB</span>
            </>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="gift-image-input" onChange={e => void takeFile(e.target.files?.[0])} />

        {/* how it will look in the market */}
        <div className="flex-1 min-w-0 rounded-2xl flex flex-col items-center justify-center gap-1.5 px-2 py-3 text-center" data-testid="gift-preview"
          style={{ background: th.soft, border: `1.5px solid ${th.main}`, boxShadow: `0 0 22px ${th.glow}` }}>
          <GiftArt gift={{ giftIcon: initial?.icon ?? '🎁', giftImageUrl: imageUrl, giftName: name, giftRarity: rarity }} size={64} glow />
          <span className="font-display font-bold text-[12.5px] text-white leading-tight w-full truncate">{name.trim() || 'სახელი'}</span>
          <span className="font-mono text-[10.5px]" style={{ color: th.main }}>{th.label}</span>
          <span className="text-[13px] leading-none tracking-[1px]" aria-label={`${stars} ვარსკვლავი`}>
            {Array.from({ length: 5 }, (_, i) => <span key={i} style={{ color: i < stars ? '#ffc83a' : 'rgba(255,255,255,0.14)' }}>★</span>)}
          </span>
          <span className="font-mono text-[12.5px] font-bold" style={{ color: '#ffd873' }}>🪙 {priceNum}</span>
        </div>
      </div>

      <div>
        <label className={LABEL} htmlFor="gf-name">სახელი</label>
        <input id="gf-name" value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="მაგ. ვოიდ ფრინველი" className={FIELD} data-testid="gift-name" />
      </div>

      <div>
        <label className={LABEL} htmlFor="gf-desc">აღწერა <span className="font-normal text-white/35">(არასავალდებულო)</span></label>
        <input id="gf-desc" value={description} onChange={e => setDesc(e.target.value)} maxLength={120} placeholder="ერთი მოკლე წინადადება" className={FIELD} />
      </div>

      <div>
        <span className={LABEL}>იშვიათობა</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="იშვიათობა">
          {RARITY_ORDER.map(r => {
            const t = themeOf(r); const on = rarity === r;
            return (
              <button key={r} type="button" role="radio" aria-checked={on} onClick={() => setRarity(r)} data-testid={`gift-rarity-${r}`}
                className="px-3.5 h-10 rounded-full font-display font-bold text-[12.5px] active:scale-95 transition-all"
                style={{ background: on ? t.soft : 'rgba(255,255,255,0.04)', border: `1.5px solid ${on ? t.main : 'rgba(255,255,255,0.1)'}`, color: on ? t.main : 'rgba(255,255,255,0.55)', boxShadow: on ? `0 0 14px ${t.glow}` : 'none' }}>
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className={LABEL}>ვარსკვლავები</span>
        <div className="flex items-center gap-0.5" role="radiogroup" aria-label="ვარსკვლავები">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n}`} onClick={() => setStars(n)} data-testid={`gift-star-${n}`}
              className="w-11 h-11 flex items-center justify-center text-[28px] leading-none active:scale-90 transition-transform"
              style={{ color: n <= stars ? '#ffc83a' : 'rgba(255,255,255,0.15)', textShadow: n <= stars ? '0 0 12px rgba(255,200,58,0.5)' : 'none' }}>★</button>
          ))}
          <span className="ml-1 font-mono text-[12px] text-white/40">{stars} / 5</span>
        </div>
      </div>

      <div>
        <label className={LABEL} htmlFor="gf-price">ფასი (მონეტა)</label>
        <div className="flex items-center gap-2">
          <button type="button" className={stepBtn} aria-label="−10" onClick={() => setPrice(priceNum - 10)}>−</button>
          <div className="relative flex-1 min-w-0">
            <input id="gf-price" inputMode="numeric" value={priceText} onChange={e => setPriceText(e.target.value.replace(/[^\d]/g, '').slice(0, 7))}
              className={`${FIELD} text-center font-mono font-bold pr-9`} data-testid="gift-price" />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[14px] pointer-events-none">🪙</span>
          </div>
          <button type="button" className={stepBtn} aria-label="+10" onClick={() => setPrice(priceNum + 10)}>+</button>
        </div>
        <div className="flex gap-1.5 mt-2">
          {[50, 100, 500, 1000].map(n => (
            <button key={n} type="button" onClick={() => setPrice(priceNum + n)}
              className="flex-1 h-9 rounded-lg font-mono text-[12px] font-bold text-amber-200/90 active:scale-95 transition-transform"
              style={{ background: 'rgba(255,200,58,0.08)', border: '1px solid rgba(255,200,58,0.22)' }}>+{n}</button>
          ))}
        </div>
      </div>

      <button type="button" role="switch" aria-checked={active} onClick={() => setActive(a => !a)} data-testid="gift-active"
        className="w-full flex items-center gap-3 px-3.5 h-12 rounded-xl text-left active:scale-[0.99]"
        style={{ background: active ? 'rgba(80,220,140,0.10)' : 'rgba(255,255,255,0.03)', border: `1px solid ${active ? 'rgba(80,220,140,0.4)' : 'rgba(255,255,255,0.1)'}` }}>
        <span className="flex-1 min-w-0">
          <span className="block font-display font-bold text-[13.5px] text-white/90">აქტიური</span>
          <span className="block font-mono text-[11px] text-white/40">{active ? 'მარკეტში ჩანს' : 'მარკეტში დამალულია'}</span>
        </span>
        <span className="relative w-11 h-6 rounded-full flex-shrink-0 transition-colors" style={{ background: active ? '#34d17f' : 'rgba(255,255,255,0.16)' }}>
          <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform" style={{ left: 2, transform: active ? 'translateX(20px)' : 'none' }} />
        </span>
      </button>

      {legacy && <p className="font-mono text-[11.5px] text-amber-200/70 leading-snug">ეს ძველი საჩუქარია (ემოჯით). სურათის დამატებით ის ახალ იერს მიიღებს.</p>}
      {error && <p className="font-mono text-[12.5px] text-red-300 leading-snug" role="alert" data-testid="gift-form-error">{error}</p>}

      <div className="flex gap-2.5">
        <button type="button" onClick={onCancel} data-testid="gift-cancel"
          className="flex-1 h-12 rounded-xl font-display font-bold text-[14px] text-white/60 active:scale-95 transition-transform border border-white/12 bg-white/4">გაუქმება</button>
        <button type="button" onClick={submit} disabled={saving || busyImg} data-testid="gift-save"
          className="flex-[1.4] h-12 rounded-xl font-display font-bold text-[14px] text-[#2a1800] active:scale-95 transition-transform disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg,#ffd873,#f2a81d)', boxShadow: '0 6px 22px rgba(255,200,58,0.3)' }}>
          {saving ? 'ინახება…' : initial ? 'შენახვა' : 'შექმნა'}
        </button>
      </div>
    </div>
  );
}
