import { useBnkStore } from '@/store/bnkStore';
import { VgOnlineHome } from '@/components/voicegames/vgUi';
import { S } from './bnkStrings';
import { C, ACCENT, BnkIcon } from './bnkUi';

/** The rooms step: play (new room / code / open rooms) or watch. Shared screen, see voicegames/vgUi. */
export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const store = useBnkStore();
  return (
    <VgOnlineHome store={store} nickname={nickname} onBack={onBack} prefix="bnk" icon={<BnkIcon size={36} />} homeSub={S.homeSub} newRoomSub={S.newRoomSub}
      theme={{ accent: ACCENT, ink: C.ink, mute: C.mute, line: C.line, panel: C.panel, playBg: `linear-gradient(135deg,${ACCENT},#ff9f1c)`, playInk: '#1a1400', ctaBg: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', ctaInk: '#3a2000' }} />
  );
}
