import { useTrustStore } from '@/store/trustStore';
import { VgOnlineHome } from '@/components/voicegames/vgUi';
import { C, ACCENT, TrustIcon } from './trustUi';

/** The rooms step: play (new room / code / open rooms) or watch. Shared screen, see voicegames/vgUi. */
export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const store = useTrustStore();
  return (
    <VgOnlineHome store={store} nickname={nickname} onBack={onBack} prefix="trust" icon={<TrustIcon size={36} />} homeSub={'2–12 მოთამაშე · ხმით'} newRoomSub={'2-დან 12 მოთამაშემდე · ხმით · ყურებაც შეიძლება'}
      theme={{ accent: ACCENT, ink: C.ink, mute: C.mute, line: C.line, panel: C.panel, playBg: 'linear-gradient(135deg,#34e0cf,#2ea8d8)', playInk: '#022a35', ctaBg: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', ctaInk: '#3a2000' }} />
  );
}
