import { useGalStore } from '@/store/galStore';
import { BigButton } from '@/components/toko/derbyUi';
import { RoomsBrowser } from '@/components/toko/derbyKit';
import { ACCENT, GalIcon } from './galUi';

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const st = useGalStore();
  return (
    <RoomsBrowser testPrefix="gal" accent={ACCENT} icon={<GalIcon size={36} />} subtitle="3–16 მოთამაშე · ხმით" playSub="შექმენი ოთახი ან შეუერთდი მეგობრებს"
      list={st.list} watchList={st.watchList} fetchList={st.fetchList} fetchWatchList={st.fetchWatchList}
      busy={st.busy} error={st.error} clearError={st.clearError} closed={st.closed} clearClosed={st.clearClosed}
      onJoin={c => { void st.joinRoom(c, nickname); }} onWatch={c => { void st.spectateMatch(c, nickname); }} onBack={onBack}
      rowMeta={m => [`${m.rounds} რაუნდი`]}
      create={<BigButton tone="sun" onClick={() => { void st.createRoom(nickname); }} disabled={st.busy} sub="3-დან 16 მოთამაშემდე · ხმით · ყურებაც შეიძლება">＋ ახალი ოთახი</BigButton>} />
  );
}
