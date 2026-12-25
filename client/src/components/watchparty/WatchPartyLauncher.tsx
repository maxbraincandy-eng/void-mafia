import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { useAuthStore } from '@/store/authStore';
import { useWatchPartyStore } from '@/store/watchPartyStore';
import { haptic } from '@/lib/haptics';
import { PrivateToggle } from '@/components/ui/TablePrivacy';
import { TopBar, Card, Input, CodeInput, Button, Toast, RoomRow, SkeletonRow, EmptyState, Icon } from '@/components/ui/kit';
import { friendlyError } from '@/styles/uiTokens';

const ACCENT = '#ff5d5d';
const PROVIDER_ICON: Record<string, string> = { youtube: '▶️', video: '🎞️', vimeo: '🎬', twitch: '🟣', tiktok: '🎵', embed: '🌐' };

/**
 * Watch Party lobby — create a room or join by code / from the live list.
 * On success the store's `match` is set and App mounts <WatchPartyRoom> over
 * everything, so this launcher just closes.
 */
export function WatchPartyLauncher({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const name = profile?.username ?? 'Guest';
  const avatar = profile?.avatar ?? '🎬';
  const { match, matchList, isLoading, error, fetchList, createMatch, joinMatch, clearError } = useWatchPartyStore();

  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { fetchList().finally(() => setLoaded(true)); const iv = setInterval(fetchList, 5000); return () => clearInterval(iv); }, [fetchList]);
  // Once we're in a room, hand off to the full-screen room and close the lobby.
  useEffect(() => { if (match) onClose(); }, [match, onClose]);
  useEffect(() => { if (error) { const t = setTimeout(clearError, 3500); return () => clearTimeout(t); } }, [error, clearError]);

  const create = () => { haptic('tap'); createMatch(name, title.trim(), avatar); };
  const join = (c: string) => { const cc = c.trim().toUpperCase(); if (cc.length < 4) return; haptic('tap'); joinMatch(cc, name, avatar); };

  return createPortal(
    <motion.div className="fixed inset-0 z-[190] flex flex-col overflow-y-auto"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ background: 'radial-gradient(120% 80% at 50% 0%, #241016 0%, #0a0709 60%)' }} data-testid="watchparty-launcher">
      <TopBar sticky safeTop accent={ACCENT} onBack={onClose} backLabel="დახურვა" title="კინო სივრცე" subtitle="ერთად უყურეთ · სინქრონში" />

      <div className="px-4 pb-8 pt-2 space-y-4 max-w-md w-full mx-auto" style={{ paddingBottom: 'max(32px, env(safe-area-inset-bottom))' }}>
        {error && <Toast inline tone="danger">{friendlyError(error)}</Toast>}

        <Card pad="md" accent={ACCENT}>
          <p className="font-display font-bold text-white text-[15px] mb-3">ახალი ოთახი</p>
          <div className="space-y-3">
            <Input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="ოთახის სახელი (არასავალდებულო)" aria-label="ოთახის სახელი" accent={ACCENT} />
            <PrivateToggle noRewards />
            <Button block size="lg" accent={ACCENT} loading={isLoading} icon="play" onClick={create} data-testid="wp-create">ოთახის შექმნა</Button>
          </div>
        </Card>

        <Card pad="md">
          <p className="font-display font-bold text-white text-[15px] mb-3">კოდით შესვლა</p>
          <div className="flex gap-2 items-start">
            <div className="flex-1 min-w-0"><CodeInput value={code} onChange={v => setCode(v.slice(0, 4))} onSubmit={() => join(code)} length={4} placeholder="ABCD" accent={ACCENT} aria-label="ოთახის კოდი" /></div>
            <Button variant="secondary" disabled={code.trim().length < 4} onClick={() => join(code)}>შესვლა</Button>
          </div>
        </Card>

        <div>
          <p className="font-mono text-[11px] text-white/60 uppercase tracking-widest mb-2 px-1">ღია ოთახები · {matchList.length}</p>
          <div className="space-y-2">
            {!loaded && matchList.length === 0 && <SkeletonRow count={2} />}
            {loaded && matchList.length === 0 && <EmptyState icon="play" accent={ACCENT} title="ღია ოთახი ჯერ არაა" text="შექმენი პირველი და დაპატიჟე მეგობრები." />}
            {matchList.map(m => (
              <RoomRow key={m.id} accent={ACCENT} testId="wp-room-row"
                lead={<span className="text-xl" aria-hidden>{m.provider ? PROVIDER_ICON[m.provider] : '🎬'}</span>}
                title={m.title} code={m.code}
                meta={[<span key="p" className="truncate">{m.nowPlaying ?? 'ვიდეო არ უკრავს'}</span>, <span key="u" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Icon name="users" size={13} />{m.memberCount}</span>]}
                action={<Button size="sm" variant="tonal" accent={ACCENT} onClick={() => join(m.code)}>შესვლა</Button>} />
            ))}
          </div>
        </div>
      </div>
    </motion.div>,
    document.body,
  );
}
