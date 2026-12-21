import { useOneStore } from '@/store/oneStore';
import { VgOnlineHome } from '@/components/voicegames/vgUi';
import { S } from './oneStrings';
import { C, ACCENT, BONE, OneIcon } from './oneUi';

/** The rooms step: play (new room / code / open rooms) or watch. Shared screen, see voicegames/vgUi. */
export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const store = useOneStore();
  return (
    <VgOnlineHome store={store} nickname={nickname} onBack={onBack} prefix="one" icon={<OneIcon size={36} />} homeSub={S.homeSub} newRoomSub={S.newRoomSub}
      theme={{ accent: ACCENT, ink: BONE, mute: C.mute, line: C.line, panel: C.panel, playBg: 'linear-gradient(135deg,#c1243a,#5c0b17)', playInk: '#fff3ea', ctaBg: 'linear-gradient(135deg,#c1243a,#6e0f1d)', ctaInk: '#fff3ea' }} />
  );
}
