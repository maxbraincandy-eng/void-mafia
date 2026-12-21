import { useGspStore } from '@/store/gspStore';
import { VgOnlineHome } from '@/components/voicegames/vgUi';
import { S } from './gspStrings';
import { C, ACCENT, GspIcon } from './gspUi';

/** The rooms step: play (new room / code / open rooms) or watch. Shared screen, see voicegames/vgUi. */
export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const store = useGspStore();
  return (
    <VgOnlineHome store={store} nickname={nickname} onBack={onBack} prefix="gsp" icon={<GspIcon size={40} />} homeSub={S.homeSub} newRoomSub={S.newRoomSub}
      theme={{ accent: ACCENT, ink: '#fff', mute: C.mute, line: 'rgba(43,29,14,0.2)', panel: C.cream, playBg: 'linear-gradient(180deg,#ffd84a,#ff9f1c)', playInk: '#3a2000', ctaBg: 'linear-gradient(180deg,#ffd84a,#ff9f1c)', ctaInk: '#3a2000', watchBg: C.cream, watchBorder: 'rgba(43,29,14,0.2)', watchInk: C.ink, onPage: '#fff', shadow: true, plate: true }} />
  );
}
