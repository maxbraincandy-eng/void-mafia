import { useGameStore } from '@/store/gameStore';
import { useT } from '@/store/langStore';

export function MafiaKillPanel() {
  const t = useT();
  const { room, myPlayer, submitMafiaKillVote, skipNight, skipPhase, isLoading } = useGameStore();

  if (!room) return null;

  const me = myPlayer();
  const myRole = me?.role;
  const isMafia = myRole === 'mafia' || myRole === 'don';
  const amAlive = me?.isAlive ?? false;
  const amHost = me?.isHost ?? false;

  const alivePlayers = room.players.filter(p => p.isAlive && !p.isSpectator && p.team !== 'mafia');
  // The choice can change until skip locks it.
  const mine = room.myNight ?? null;
  const done = mine?.done ?? false;
  const tn = t.game.night as unknown as Record<string, string>;

  return (
    <div className="space-y-4">
      <div className="py-4">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-1.5 h-1.5 rounded-full bg-neon-purple/70" style={{ boxShadow: '0 0 6px rgba(85,0,153,0.8)' }} />
          <span className="font-mono text-[12px] tracking-[0.25em] uppercase" style={{ color: 'rgba(155,0,255,0.7)' }}>
            {t.gamePanels.killTitle}
          </span>
          <div className="h-px flex-1" style={{ background: 'linear-gradient(90deg, rgba(85,0,153,0.25), transparent)' }} />
        </div>
        <p className="text-white/40 text-sm font-mono pl-4">
          {isMafia && amAlive
            ? t.gamePanels.killMafia
            : t.gamePanels.killWait}
        </p>
      </div>

      {isMafia && amAlive && !done && (
        <div className="space-y-3">
          {mine?.targetName ? (
            <div data-testid="night-chosen" className="rounded-xl border-2 border-dashed border-yellow-400/60 bg-yellow-400/10 px-4 py-3 text-center">
              <p className="text-sm font-display font-bold text-yellow-300">{tn.chosen}</p>
              <p className="text-lg font-bold text-white">{mine.targetName}</p>
            </div>
          ) : (
            <p className="text-center text-xs font-mono text-white/55">{tn.tapChange}</p>
          )}
          <div className="space-y-2">
            {alivePlayers.map(p => (
              <button
                key={p.id}
                data-testid="night-target"
                onClick={() => void submitMafiaKillVote(p.id)}
                className="w-full min-h-[52px] text-left px-4 py-3 rounded-xl border transition-all"
                style={{
                  background: mine?.targetId === p.id ? 'rgba(155,0,255,0.15)' : 'rgba(10,6,28,0.5)',
                  borderColor: mine?.targetId === p.id ? 'rgba(155,0,255,0.5)' : 'rgba(255,255,255,0.06)',
                }}
              >
                <span className="text-sm font-mono text-white/80">
                  {p.seat}. {p.name}
                </span>
              </button>
            ))}
          </div>

          <div className="sticky bottom-0 z-10 pt-2 pb-1 pr-16 md:pr-0" style={{ background: 'linear-gradient(180deg,rgba(7,4,18,0),rgba(7,4,18,.96) 30%)', boxShadow: '0 84px 0 rgba(7,4,18,.96)' }}>
          <button
            data-testid="night-skip"
            onClick={() => void skipNight()}
            disabled={isLoading}
            className="w-full min-h-[52px] px-4 py-2.5 rounded-xl text-base font-mono transition-all disabled:opacity-40"
            style={{ background: '#2a0f55', border: '1px solid rgba(155,0,255,0.6)', color: '#d9b3ff' }}
          >
            ⏭ {tn.skip}
          </button>
          </div>
        </div>
      )}

      {done && isMafia && amAlive && (
        <div data-testid="night-locked" className="rounded-xl border-2 border-neon-green/60 bg-neon-green/10 px-4 py-3 text-center">
          <p className="text-sm font-display font-bold text-neon-green uppercase tracking-widest">🔒 {mine?.targetName ? tn.locked : tn.passed}</p>
          {mine?.targetName && <p className="text-lg font-bold text-white">{mine.targetName}</p>}
        </div>
      )}

      {amHost && (
        <button
          onClick={() => skipPhase()}
          disabled={isLoading}
          className="w-full px-4 py-2 border border-white/10 text-white/30 text-xs font-mono rounded-xl hover:border-neon-purple/30 hover:text-neon-purple/50 transition-all disabled:opacity-40"
        >
          {t.gamePanels.skip}
        </button>
      )}
    </div>
  );
}
