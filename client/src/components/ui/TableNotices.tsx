import { useLiesStore } from '@/store/liesStore';
import { useDrawStore } from '@/store/drawStore';
import { useCodenamesStore } from '@/store/codenamesStore';
import { useSpyfallStore } from '@/store/spyfallStore';
import { useWWWStore } from '@/store/wwwStore';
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
import { TableNotice } from '@/components/ui/tableUi';

/**
 * "The host removed you" — said once, over whatever the app is showing, for every table game that can remove
 * somebody (ალიასი has its own, AliasNotice). The table's own screen is gone by then, so it cannot say it.
 */
export function TableNotices() {
  const mfnNotice = useMfnStore(s => (MFN_VISIBLE ? s.notice : null));
  const clearMfnNotice = useMfnStore(s => s.clearNotice);
  return (
    <>
      <TableNotice notice={useLiesStore(s => s.notice)} clear={useLiesStore(s => s.clearNotice)} />
      <TableNotice notice={useDrawStore(s => s.notice)} clear={useDrawStore(s => s.clearNotice)} />
      <TableNotice notice={useCodenamesStore(s => s.notice)} clear={useCodenamesStore(s => s.clearNotice)} />
      <TableNotice notice={useSpyfallStore(s => s.notice)} clear={useSpyfallStore(s => s.clearNotice)} />
      <TableNotice notice={useWWWStore(s => s.notice)} clear={useWWWStore(s => s.clearNotice)} />
      <TableNotice notice={useTokoStore(s => s.notice)} clear={useTokoStore(s => s.clearNotice)} />
      <TableNotice notice={useIceStore(s => s.notice)} clear={useIceStore(s => s.clearNotice)} />
      <TableNotice notice={useBxStore(s => s.notice)} clear={useBxStore(s => s.clearNotice)} />
      <TableNotice notice={useGalStore(s => s.notice)} clear={useGalStore(s => s.clearNotice)} />
      <TableNotice notice={useTelStore(s => s.notice)} clear={useTelStore(s => s.clearNotice)} />
      <TableNotice notice={useAucStore(s => s.notice)} clear={useAucStore(s => s.clearNotice)} />
      <TableNotice notice={useDecodeStore(s => s.notice)} clear={useDecodeStore(s => s.clearNotice)} />
      <TableNotice notice={useMineStore(s => s.notice)} clear={useMineStore(s => s.clearNotice)} />
      <TableNotice notice={useRingStore(s => s.notice)} clear={useRingStore(s => s.clearNotice)} />
      <TableNotice notice={useIdentityStore(s => s.notice)} clear={useIdentityStore(s => s.clearNotice)} />
      <TableNotice notice={useTrustStore(s => s.notice)} clear={useTrustStore(s => s.clearNotice)} />
      <TableNotice notice={useOneStore(s => s.notice)} clear={useOneStore(s => s.clearNotice)} />
      <TableNotice notice={useCourtStore(s => s.notice)} clear={useCourtStore(s => s.clearNotice)} />
      <TableNotice notice={useAgStore(s => s.notice)} clear={useAgStore(s => s.clearNotice)} />
      <TableNotice notice={useGspStore(s => s.notice)} clear={useGspStore(s => s.clearNotice)} />
      <TableNotice notice={mfnNotice} clear={clearMfnNotice} />
      <TableNotice notice={useBnkStore(s => s.notice)} clear={useBnkStore(s => s.clearNotice)} />
      <TableNotice notice={useLkStore(s => s.notice)} clear={useLkStore(s => s.clearNotice)} />
      <TableNotice notice={useGuessStore(s => s.notice)} clear={useGuessStore(s => s.clearNotice)} />
    </>
  );
}
