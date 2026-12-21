import { useTelStore } from '@/store/telStore';
import { BigButton } from '@/components/toko/derbyUi';
import { RoomsBrowser } from '@/components/toko/derbyKit';
import { ACCENT, TelIcon } from './telUi';

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const st = useTelStore();
  return (
    <RoomsBrowser testPrefix="tel" accent={ACCENT} icon={<TelIcon size={36} />} subtitle="4–12 მოთამაშე · ხმით"
      list={st.list} watchList={st.watchList} fetchList={st.fetchList} fetchWatchList={st.fetchWatchList}
      busy={st.busy} error={st.error} clearError={st.clearError} closed={st.closed} clearClosed={st.clearClosed}
      onJoin={c => { void st.joinRoom(c, nickname); }} onWatch={c => { void st.spectateMatch(c, nickname); }} onBack={onBack}
      rowMeta={m => [`${m.steps} ნაბიჯი`]}
      create={<BigButton tone="sun" onClick={() => { void st.createRoom(nickname); }} disabled={st.busy} sub="4-დან 12 მოთამაშემდე · ხმით · ყურებაც შეიძლება">＋ ახალი ოთახი</BigButton>} />
  );
}
