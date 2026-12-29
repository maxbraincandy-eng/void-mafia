import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { socket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useCheckersStore } from '@/store/checkersStore';
import { useLudoStore } from '@/store/ludoStore';
import { useUnoStore } from '@/store/unoStore';
import { useJokerStore } from '@/store/jokerStore';
import { useWWWStore } from '@/store/wwwStore';
import { useLiesStore } from '@/store/liesStore';
import { useSpyfallStore } from '@/store/spyfallStore';
import { useCodenamesStore } from '@/store/codenamesStore';
import { useAliasStore } from '@/store/aliasStore';
import { useDrawStore } from '@/store/drawStore';
import { usePokerStore } from '@/store/pokerStore';
import { useSxvaMafiaStore } from '@/store/sxvaMafiaStore';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useTokoStore } from '@/store/tokoStore';
import { useIceStore } from '@/store/iceStore';
import { useBxStore } from '@/store/bxStore';
import { useGalStore } from '@/store/galStore';
import { useTelStore } from '@/store/telStore';
import { useAucStore } from '@/store/aucStore';
import { useTrustStore } from '@/store/trustStore';
import { useIdentityStore } from '@/store/identityStore';
import { useDecodeStore } from '@/store/decodeStore';
import { useRingStore } from '@/store/ringStore';
import { useMineStore } from '@/store/mineStore';
import { useOneStore } from '@/store/oneStore';
import { useGspStore } from '@/store/gspStore';
import { useCourtStore } from '@/store/courtStore';
import { useAgStore } from '@/store/agStore';
import { MFN_VISIBLE } from '@/lib/featureFlags';
import { useMfnStore } from '@/store/mfnStore';
import { useBnkStore } from '@/store/bnkStore';
import { useLkStore } from '@/store/lkStore';
import { useGuessStore } from '@/store/guessStore';
import { useGameDock } from '@/store/gameDockStore';
import { tNow } from '@/store/langStore';
import { Button, Icon, Toast } from '@/components/ui/kit';

interface GameInvite { game: string; code: string; fromName: string; fromAvatar: string }

const GAME_LABEL: Record<string, string> = {
  checkers: 'შაშკი', ludo: 'ლუდო', uno: 'UNO', joker: 'ჯოკერი', www: 'ვინ იქნება მილიონერი',
  lies: 'ტყუილების ოსტატი', spyfall: 'ჯაშუში', codenames: 'Codenames', alias: 'ალიასი', vor: 'ვოროვსკოი ალიასი', draw: 'დახაზე & გამოიცანი',
  sxvamafia: 'მაფია ჰოსტით', court: 'სასამართლო', ag: 'არისტოკრატები და გლეხები', poker: 'სოციალური პოკერი', sensei: 'სენსეის კუჭები', yavela: 'ყაველას თავგადასავალი', toko: 'თოკო და ქაშაყუნები', ice: 'ყინულის ბიძგი', bx: 'ბალისტიქსი', gal: 'გალერეა', tel: 'გატეხილი ტელეფონი', auc: 'მაფიის აუქციონი', trust: 'ნდობა თუ ღალატი', identity: 'ვინ ვარ მე?', decode: 'გაშიფრე', ring: 'ბეჭედი', mine: 'ნაღმი', bnk: 'ბუნკერი', one: 'აზაზელი', gsp: 'ჭორიანი სოფელი', mfn: 'მაფიის ღამე', lk: 'ლუდო', guess: 'გამოიცანი მოთამაშე',
};
const GAME_EMOJI: Record<string, string> = {
  checkers: '⚪', ludo: '🎲', uno: '🎴', joker: '🃏', www: '❓',
  lies: '🎭', spyfall: '🕵️', codenames: '🔤', alias: '🗣', vor: '✯', draw: '🎨', sxvamafia: '🎬',
  poker: '♠️', ag: '🌾', sensei: '🥟', yavela: '🏆', toko: '🎣', ice: '🧊', bx: '⚽', gal: '🎨', tel: '📞', auc: '💰', trust: '🤝', identity: '🪪', decode: '🧩', ring: '💍', mine: '💣', bnk: '☢️', one: '😈', gsp: '🗣️', court: '⚖️', mfn: '🌙', lk: '🎲', guess: '🕵️',
};

/**
 * Into a room by an invitation: the two games that have rooms with voices (Sensei, Yavela). They need two
 * things the older games do not. The game itself has to be brought up — it is drawn by the app, not by a
 * page (see gameDockStore) — and a room that is full, has begun or is gone is a reason to tell the person,
 * not to leave them looking at a game's title screen with no idea why.
 */
async function enterRoom(game: 'sensei' | 'yavela' | 'toko' | 'ice' | 'bx' | 'gal' | 'tel' | 'auc' | 'trust' | 'identity' | 'decode' | 'ring' | 'mine' | 'one' | 'gsp' | 'mfn' | 'bnk' | 'guess' | 'lk' | 'court' | 'ag', code: string, name: string): Promise<boolean> {
  const store = game === 'mine' ? useMineStore.getState() : game === 'ag' ? useAgStore.getState() : game === 'sensei' ? useSenseiCoopStore.getState() : game === 'toko' ? useTokoStore.getState() : game === 'ice' ? useIceStore.getState() : game === 'bx' ? useBxStore.getState() : game === 'gal' ? useGalStore.getState() : game === 'tel' ? useTelStore.getState() : game === 'auc' ? useAucStore.getState() : game === 'trust' ? useTrustStore.getState() : game === 'identity' ? useIdentityStore.getState() : game === 'decode' ? useDecodeStore.getState() : game === 'ring' ? useRingStore.getState() : game === 'one' ? useOneStore.getState() : game === 'gsp' ? useGspStore.getState() : game === 'court' ? useCourtStore.getState() : game === 'mfn' ? useMfnStore.getState() : game === 'bnk' ? useBnkStore.getState() : game === 'lk' ? useLkStore.getState() : game === 'guess' ? useGuessStore.getState() : useYavelaStore.getState();
  const ok = await store.joinRoom(code, name);
  if (ok) useGameDock.getState().show(game);
  else store.clearError();
  return ok;
}

/**
 * App-wide strict overlay for incoming game invites (Checkers/Ludo/UNO/…).
 * Accept → joins that game's match; Reject → ignore. Auto-dismisses after 15s.
 */
export function GameInviteOverlay() {
  const [invite, setInvite] = useState<GameInvite | null>(null);
  /** An invitation was accepted and the room could not be entered: said once, for a few seconds. */
  const [missed, setMissed] = useState(false);

  useEffect(() => {
    const onInvite = (data: GameInvite) => { if (!MFN_VISIBLE && (data as { game?: string }).game === 'mfn') return; setInvite(data); };
    (socket as any).on('game:invite_received', onInvite);
    return () => { (socket as any).off('game:invite_received', onInvite); };
  }, []);

  useEffect(() => {
    if (!invite) return;
    const t = setTimeout(() => setInvite(null), 15000);
    return () => clearTimeout(t);
  }, [invite]);

  useEffect(() => {
    if (!missed) return;
    const t = setTimeout(() => setMissed(false), 4500);
    return () => clearTimeout(t);
  }, [missed]);

  if (!invite && !missed) return null;

  const accept = () => {
    if (!invite) return;
    const name = useAuthStore.getState().profile?.username ?? 'Player';
    const { game, code } = invite;
    setInvite(null);
    if (game === 'ag' || game === 'sensei' || game === 'yavela' || game === 'toko' || game === 'ice' || game === 'bx' || game === 'gal' || game === 'tel' || game === 'auc' || game === 'trust' || game === 'identity' || game === 'decode' || game === 'ring' || game === 'mine' || game === 'one' || game === 'gsp' || game === 'court' || game === 'mfn' || game === 'bnk' || game === 'guess' || game === 'lk') {
      void enterRoom(game, code, name).then(ok => { if (!ok) setMissed(true); });
      return;
    }
    const join =
      game === 'checkers' ? useCheckersStore.getState().joinMatch :
      game === 'ludo' ? useLudoStore.getState().joinMatch :
      game === 'uno' ? useUnoStore.getState().joinMatch :
      game === 'joker' ? useJokerStore.getState().joinMatch :
      game === 'www' ? useWWWStore.getState().joinMatch :
      game === 'lies' ? useLiesStore.getState().joinMatch :
      game === 'spyfall' ? useSpyfallStore.getState().joinMatch :
      game === 'codenames' ? useCodenamesStore.getState().joinMatch :
      game === 'alias' || game === 'vor' ? useAliasStore.getState().joinMatch :
      game === 'draw' ? useDrawStore.getState().joinMatch :
      game === 'sxvamafia' ? useSxvaMafiaStore.getState().joinMatch :
      // Poker joins by code with no nickname argument, so the shared
      // `(code, name)` call below suits it too.
      game === 'poker' ? usePokerStore.getState().joinTable : null;
    join?.(code, name)?.catch?.(() => {});
  };

  return createPortal(
    <>
    {missed && (
      <div role="alert" style={{ position: 'fixed', left: 0, right: 0, top: 'calc(env(safe-area-inset-top, 0px) + 56px)', zIndex: 2950, display: 'flex', justifyContent: 'center', padding: '0 16px', pointerEvents: 'none' }}>
        <Toast inline tone="danger">ვერ შეხვედი — ოთახი სავსეა, უკვე დაიწყო ან დაიხურა.</Toast>
      </div>
    )}
    {invite && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 2900, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        style={{ width: 'min(340px, 100%)', background: 'rgba(10,4,26,0.99)', border: '1px solid rgba(0,229,255,0.4)', borderRadius: 22, padding: '24px 20px', textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.7), 0 0 40px rgba(0,229,255,0.12)', overflow: 'hidden', position: 'relative' }}
      >
        <motion.div initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: 15, ease: 'linear' }}
          style={{ position: 'absolute', top: 0, left: 0, height: 3, background: 'linear-gradient(90deg,#00e5ff,#9b00ff)' }} />
        <div style={{ fontSize: 40, marginBottom: 6 }}>{GAME_EMOJI[invite.game] ?? '🎮'}</div>
        <p className="vmk-over" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 4 }}><Icon name="gamepad" size={14} />მოწვევა თამაშში</p>
        <p style={{ fontFamily: '"Space Grotesk",sans-serif', fontWeight: 700, fontSize: 16, color: 'white', lineHeight: 1.3 }}><b>{invite.fromName}</b> {tNow().misc.invitesYou}</p>
        <p style={{ fontFamily: 'monospace', fontSize: 14, color: '#00e5ff', marginBottom: 20 }}>{GAME_LABEL[invite.game] ?? invite.game}</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <Button block variant="danger" icon="close" onClick={() => setInvite(null)} data-testid="invite-reject">უარყოფა</Button>
          <Button block variant="primary" icon="check" accent="#00e5ff" onClick={accept} data-testid="invite-accept">მიღება</Button>
        </div>
      </motion.div>
    </div>
    )}
    </>,
    document.body
  );
}
