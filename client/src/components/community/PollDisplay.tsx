import { useT } from '@/store/langStore';
import type { CommunityPostV2, PollResult } from '@/types/index';
import './voidgram.css';

interface Props {
  post: CommunityPostV2;
  onVote: (optionId: string) => Promise<void>;
  voting: boolean;
}

export function PollDisplay({ post, onVote, voting }: Props) {
  const t = useT();
  const poll = post.poll;
  if (!poll) return null;

  const isExpired = poll.endsAt !== null && Date.now() > poll.endsAt;
  const showResults = poll.myVote !== null || isExpired;
  const totalVotes = poll.results?.reduce((sum, r) => sum + r.count, 0) ?? 0;

  return (
    <div className="vg-poll">
      {poll.question && <p className="vg-poll-q">{poll.question}</p>}
      {poll.options.map(opt => {
        const result: PollResult | undefined = poll.results?.find(r => r.option.id === opt.id);
        const pct = result?.percent ?? 0;
        const isMyVote = poll.myVote === opt.id;

        if (showResults) {
          return (
            <div key={opt.id} className="vg-opt" data-mine={isMyVote || undefined}>
              <span className="vg-fill" style={{ width: `${pct}%` }} />
              <span className="vg-mark" aria-hidden>{isMyVote ? '✓' : ''}</span>
              <span className="vg-opt-t">{opt.text}</span>
              <span className="vg-pct">{pct.toFixed(0)}%</span>
            </div>
          );
        }

        return (
          <button key={opt.id} type="button" onClick={() => onVote(opt.id)} disabled={voting} className="vg-opt">
            <span className="vg-mark" aria-hidden />
            <span className="vg-opt-t">{opt.text}</span>
          </button>
        );
      })}
      {(showResults || isExpired) && (
        <p className="vg-poll-sum">{totalVotes} {t.community.poll.votes}{isExpired && ` · ${t.community.poll.expired}`}</p>
      )}
    </div>
  );
}
