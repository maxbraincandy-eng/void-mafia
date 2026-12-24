/** 🏆 The village's rankings, from finished games of real people. */
import { useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { VgShell } from '@/components/voicegames/vgUi';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import type { AgRankings, AgRank } from '@/types/ag';
import { C, Panel, Mute, Head } from './agUi';

const BOARDS: Array<{ key: keyof AgRankings; title: string; note: string; value: (r: AgRank) => string }> = [
  { key: 'lords', title: '🎩 საუკეთესო ბატონი', note: 'ბატონობისას მოგებული თამაშები', value: r => `${r.value} / ${r.of}` },
  { key: 'sly', title: '🦊 ყველაზე ცბიერი', note: 'შეუმჩნევლად წაღებული მოსავალი', value: r => `🎒 ${r.value}` },
  { key: 'sleepy', title: '😴 ძილისგუდა', note: 'რამდენჯერ ჩაეძინა', value: r => `💤 ${r.value}` },
];

export function AgRanks({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<AgRankings | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { void emitWithAck<any, any>('ag:rankings', {}).then(r => (r?.ok ? setData(r.data) : setFailed(true))).catch(() => setFailed(true)); }, []);
  return (
    <VgShell title="სოფლის რეიტინგი" sub="დასრულებული თამაშებიდან" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto" data-testid="ag-rankings">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 12px 32px', gap: 10 }}>
          {failed && <Mute>ვერ ჩაიტვირთა — სცადე ცოტა ხანში.</Mute>}
          {!data && !failed && <Mute>იტვირთება…</Mute>}
          {data && BOARDS.map(b => (
            <Panel key={b.key} testId={`ag-board-${b.key}`}>
              <Head style={{ fontSize: 16 }}>{b.title}</Head>
              <Mute style={{ fontSize: 12, textAlign: 'center', marginBottom: 6 }}>{b.note}</Mute>
              {data[b.key].length === 0 && <Mute style={{ textAlign: 'center' }}>ჯერ არავინაა — პირველი იყავი!</Mute>}
              {data[b.key].map((r, i) => (
                <div key={r.userId} className="flex items-center" style={{ gap: 8, minHeight: 44, borderTop: i ? `1px solid ${C.line}` : undefined }}>
                  <span style={{ width: 24, textAlign: 'center', fontWeight: 900 }}>{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
                  <PlayerAvatar pid={r.userId} name={r.name} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={null} size={32} />
                  <span className="truncate font-display font-bold" style={{ flex: 1, minWidth: 0, fontSize: 14 }}><TableName userId={r.userId} name={r.name} /></span>
                  <b style={{ fontSize: 14, color: C.gold, flexShrink: 0 }}>{b.value(r)}</b>
                </div>
              ))}
            </Panel>
          ))}
        </div>
      </div>
    </VgShell>
  );
}
