import { isDefaultAvatar } from '@/lib/defaultAvatar';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
/** The server's limits (player:update_name). */
const NAME_MIN = 2, NAME_MAX = 20;

function resizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, 200 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/webp', 0.7));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load')); };
    img.src = url;
  });
}
const ka = (msg: string | undefined, fallback: string) => (msg && /[\u10A0-\u10FF]/.test(msg) ? msg : fallback);

/** Name and photo, in one place: change, upload, remove. */
export function EditProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, localAvatar, uploadAvatar, removeAvatar, changeName } = useAuthStore();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'name' | 'photo' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { if (open) { setName(useAuthStore.getState().profile?.username ?? ''); setMsg(null); } }, [open]);
  if (!profile) return null;

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setMsg(null);
    if (!ALLOWED_TYPES.includes(f.type)) { setMsg({ ok: false, text: 'აირჩიე JPG, PNG ან WebP ფოტო.' }); return; }
    if (f.size > MAX_SIZE) { setMsg({ ok: false, text: 'ფოტო ძალიან დიდია — მაქსიმუმ 5MB.' }); return; }
    setBusy('photo');
    try {
      const r = await uploadAvatar(await resizeImage(f));
      setMsg(r.ok ? { ok: true, text: 'ფოტო შეიცვალა.' } : { ok: false, text: ka(r.error, 'ფოტო ვერ აიტვირთა — სცადე თავიდან.') });
    } catch { setMsg({ ok: false, text: 'ფოტო ვერ აიტვირთა — სცადე თავიდან.' }); }
    finally { setBusy(null); }
  };
  const remove = async () => {
    setBusy('photo'); setMsg(null);
    const r = await removeAvatar();
    setMsg(r.ok ? { ok: true, text: 'ფოტო წაიშალა.' } : { ok: false, text: ka(r.error, 'ფოტო ვერ წაიშალა.') });
    setBusy(null);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (next === profile.username) { onClose(); return; }
    if (next.length < NAME_MIN || next.length > NAME_MAX) { setMsg({ ok: false, text: `სახელი უნდა იყოს ${NAME_MIN}–${NAME_MAX} სიმბოლო.` }); return; }
    setBusy('name'); setMsg(null);
    const r = await changeName(next);
    setBusy(null);
    setMsg(r.ok ? { ok: true, text: 'სახელი შეიცვალა.' } : { ok: false, text: ka(r.error, 'სახელი ვერ შეიცვალა — სცადე სხვა.') });
  };

  return (
    <Modal open={open} onClose={onClose} title="პროფილის რედაქტირება" testId="pf-edit">
      <div className="pf pf-stack" style={{ paddingBottom: 12 }}>
        <input ref={file} type="file" accept={ALLOWED_TYPES.join(',')} className="hidden" onChange={pick} data-testid="pf-file" />
        <div className="pf-av" style={{ width: 104, height: 104, margin: '0 auto', fontSize: 46 }}>
          {localAvatar ? <img src={localAvatar} alt={profile.username} /> : profile.avatar}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="pf-btn pf-grow" data-v="accent" disabled={!!busy} onClick={() => file.current?.click()}>
            {busy === 'photo' ? 'იტვირთება…' : localAvatar && !isDefaultAvatar(localAvatar) ? 'ფოტოს შეცვლა' : 'ფოტოს ატვირთვა'}
          </button>
          {localAvatar && !isDefaultAvatar(localAvatar) && <button type="button" className="pf-btn" data-v="danger" disabled={!!busy} onClick={remove}>წაშლა</button>}
        </div>
        <form onSubmit={save} className="pf-stack">
          <label className="pf-s" htmlFor="pf-name">სახელი</label>
          <input id="pf-name" className="pf-input" value={name} onChange={e => setName(e.target.value)} maxLength={NAME_MAX} autoComplete="off" />
          <button type="submit" className="pf-btn" style={{ width: '100%' }} disabled={!!busy || !name.trim()}>{busy === 'name' ? 'ინახება…' : 'სახელის შენახვა'}</button>
        </form>
        {msg && <p role="status" style={{ textAlign: 'center', fontSize: 13, color: msg.ok ? 'var(--vm-success, #34e0a1)' : 'var(--vm-danger, #ff6b81)' }}>{msg.text}</p>}
      </div>
    </Modal>
  );
}
