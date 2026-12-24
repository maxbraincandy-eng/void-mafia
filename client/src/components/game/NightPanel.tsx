import { useRef } from 'react';
import { motion } from 'framer-motion';
import { RoleKey } from '@/types/index';
import { useGameStore } from '@/store/gameStore';
import { useT } from '@/store/langStore';
import { PlayerList } from './PlayerList';
import { Button } from '@/components/ui/Button';
import { isFullMoon } from '@/lib/halloween';

const WAKE_ROLES = new Set<RoleKey>([
  'mafia', 'don', 'sheriff', 'doctor', 'bodyguard', 'maniac', 'vigilante',
  'escort', 'tracker', 'veteran', 'arsonist', 'cult_leader', 'yakuza', 'vampire', 'werewolf', 'santa',
]);

export function NightPanel() {
  const { room, myPlayer, myRole, submitNightAction, skipNight, isLoading } = useGameStore(s => ({
    room: s.room,
    myPlayer: s.myPlayer(),
    myRole: s.myRole,
    submitNightAction: s.submitNightAction,
    skipNight: s.skipNight,
    isLoading: s.isLoading,
  }));
  const t = useT();

  // One request at a time: a second quick tap must not race the first.
  const sending = useRef(false);

  if (!room || !myPlayer) return null;

  const role = myPlayer.role as RoleKey | undefined;
  const hasActed = myPlayer.hasActed;
  const wakeAtNight = role && WAKE_ROLES.has(role);

  if (!wakeAtNight) {
    const isSpy = role === 'spy';
    const isShogun = role === 'shogun';
    if (isShogun) {
      const yakuzaPlayer = room.players.find(p => p.role === 'yakuza');
      return (
        <div className="flex flex-col items-center justify-center h-64 gap-4">
          <div className="text-4xl">⚔️</div>
          <p className="font-mono text-sm text-center" style={{ color: '#ef4444' }}>
            You are hidden support for the Yakuza.
          </p>
          {yakuzaPlayer && (
            <p className="text-white/50 font-mono text-xs text-center">
              Yakuza: <span className="text-red-400 font-bold">{yakuzaPlayer.name}</span>
            </p>
          )}
          <p className="text-white/30 font-mono text-xs text-center">Your identity appears clean to investigators.</p>
        </div>
      );
    }
    const msg = isSpy ? t.game.night.spyWaiting : t.game.night.citizenSleep;
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <div className="text-4xl animate-pulse">{isSpy ? '🕵️' : '😴'}</div>
        <p className="text-white/50 font-mono text-sm text-center whitespace-pre-line">{msg}</p>
      </div>
    );
  }

  // The werewolf is only a beast under the full moon; other nights it sleeps.
  if (role === 'werewolf' && myPlayer.isAlive && !isFullMoon(room.day)) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <div className="text-4xl">🌒</div>
        <p className="font-mono text-sm text-center" style={{ color: '#ffb347' }}>მთვარე ჯერ არ არის სავსე.</p>
        <p className="text-white/45 font-mono text-xs text-center">
          ამაღამ ადამიანი ხარ და გძინავს. სავსე მთვარე — {room.day + 1}-ე ღამეს.
        </p>
      </div>
    );
  }

  if (!myPlayer.isAlive) {
    return (
      <div className="flex flex-col items-center justify-center h-40 gap-3">
        <div className="text-3xl">💀</div>
        <p className="text-white/40 font-mono text-sm">{t.game.night.eliminatedMsg}</p>
      </div>
    );
  }

  const nightRoleDesc = t.game.nightRoleDesc as Record<string, string>;
  const nightActions  = t.game.nightActions  as Record<string, string>;
  const tn = t.game.night as unknown as Record<string, string>;
  const roleDesc = nightRoleDesc[role ?? ''] ?? t.game.night.actionDefault;

  const mine = room.myNight ?? null;
  const changeable = mine?.changeable ?? ['mafia', 'don', 'doctor', 'maniac', 'arsonist', 'vampire', 'werewolf', 'yakuza'].includes(role ?? '');
  const done = mine?.done ?? hasActed;
  const targetId = mine?.targetId ?? null;
  const targetName = targetId === myPlayer.id && role === 'veteran' ? tn.alerted
    : targetId === myPlayer.id && role === 'arsonist' ? tn.ignited
    : mine?.targetName ?? null;

  const send = (run: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    void run().finally(() => { sending.current = false; });
  };
  const act = (id: string) => send(() => submitNightAction(id));

  const status = done ? (
    <div data-testid="night-locked" className="rounded-xl border-2 border-neon-green/60 bg-neon-green/10 px-4 py-3 text-center space-y-1">
      <p className="text-sm font-display font-bold text-neon-green uppercase tracking-widest">
        🔒 {targetName ? tn.locked : tn.passed}
      </p>
      {targetName && <p className="text-lg font-bold text-white">{targetName}</p>}
      {/* Blackout Night gives no answer at all: the event says so. */}
      {role === 'sheriff' && targetName && (
        mine?.investigation ? (
          <p data-testid="night-result" className={mine.investigation.result === 'suspicious' ? 'text-base font-bold text-neon-pink' : 'text-base font-bold text-neon-green'}>
            {mine.investigation.result === 'suspicious' ? '🔴 ' + t.game.investigation.suspicious : '🟢 ' + t.game.investigation.clear}
          </p>
        ) : (
          <p className="text-xs font-mono text-white/45">{room.activeEvent?.key === 'blackout_night' ? room.activeEvent.description : tn.answerSoon}</p>
        )
      )}
      <p className="text-xs font-mono text-white/45">{tn.waitNight}</p>
    </div>
  ) : targetName && changeable ? (
    <div data-testid="night-chosen" className="rounded-xl border-2 border-dashed border-yellow-400/60 bg-yellow-400/10 px-4 py-3 text-center space-y-1">
      <p className="text-sm font-display font-bold text-yellow-300">{tn.chosen}</p>
      <p className="text-lg font-bold text-white">{targetName}</p>
    </div>
  ) : (
    <p className="text-center text-xs font-mono text-white/55">{changeable ? tn.tapChange : tn.tapOnce}</p>
  );

  const skipButton = (
    <div className="sticky bottom-0 z-10 pt-2 pb-1 pr-16 md:pr-0" style={{ background: 'linear-gradient(180deg,rgba(7,4,18,0),rgba(7,4,18,.96) 30%)', boxShadow: '0 84px 0 rgba(7,4,18,.96)' }}>
    <button
      type="button"
      data-testid="night-skip"
      disabled={isLoading}
      onClick={() => send(skipNight)}
      className="w-full min-h-[52px] py-2.5 rounded-xl border border-white/30 bg-[#1f1840] text-white/90 text-base font-mono hover:bg-[#2a2154] active:scale-[.98] transition"
    >
      ⏭ {tn.skip}
      {changeable && targetName && <span className="block text-[12px] text-white/45">{tn.lockHint}</span>}
    </button>
    </div>
  );

  // ── Veteran: single "Go on Alert" button, self-targets ───────────
  if (role === 'veteran') {
    return (
      <div className="space-y-4">
        <div className="p-3 rounded-xl border border-white/8 bg-void-50/40">
          <p className="text-xs font-mono text-white/40 uppercase tracking-widest mb-1">{t.game.night.objective}</p>
          <p className="text-sm text-white/80">{roleDesc}</p>
        </div>
        {done ? status : (
          <>
            <Button fullWidth size="lg" variant="danger" loading={isLoading} onClick={() => act(myPlayer.id)}>
              🎖️ {nightActions['alert'] ?? 'Go on Alert'}
            </Button>
            {skipButton}
          </>
        )}
      </div>
    );
  }

  // ── Determine valid targets ───────────────────────────────────────
  const isMafiaRole = role === 'mafia' || role === 'don';
  const canSelfKill = isMafiaRole && (room.settings.mafiaCanSelfKill ?? false);
  const targetablePlayers = room.players.filter(p => {
    if (!p.isAlive) return false;
    if (p.id === myPlayer.id) return false;
    if (isMafiaRole && p.team === 'mafia') return false;
    if (role === 'cult_leader' && p.team === 'cult') return false;
    if (role === 'yakuza' && p.team === 'yakuza') return false;
    return true;
  });

  // Yakuza info panel — show Shogun ally above target list
  const yakuzaShogunInfo = role === 'yakuza'
    ? room.players.find(p => p.role === 'shogun')
    : null;

  // Doctor/Bodyguard can protect themselves; Mafia can self-kill if setting is on
  // Santa may give himself a gift too (once a game — the server says no the second time)
  const selfProtect = (role === 'doctor' || role === 'bodyguard') && room.settings.allowDoctorSelfHeal !== false;
  const targets = (selfProtect || role === 'santa' || canSelfKill)
    ? [myPlayer, ...targetablePlayers]
    : targetablePlayers;

  const selectableIds = new Set(targets.map(p => p.id));

  // Compute consensus state for Mafia
  const allMafiaTeammates = room.players.filter(
    p => p.isAlive && (p.role === 'mafia' || p.role === 'don') && p.id !== myPlayer.id,
  );
  const mafiaVoteTargets = Object.values(room.mafiaVotes ?? {}).map(v => v.targetName).filter((v): v is string => !!v);
  const myMafiaVote = room.mafiaVotes?.[myPlayer.id];
  const allVotesSame = mafiaVoteTargets.length > 0
    && mafiaVoteTargets.every(t => t === mafiaVoteTargets[0]);

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-xl border border-white/8 bg-void-50/40">
        <p className="text-xs font-mono text-white/40 uppercase tracking-widest mb-1">{t.game.night.objective}</p>
        <p className="text-sm text-white/80">{roleDesc}</p>
      </div>

      {/* Mafia teammate votes panel */}
      {(role === 'mafia' || role === 'don') && allMafiaTeammates.length > 0 && (
        <div className="p-3 rounded-xl border border-pink-500/30 bg-pink-950/20 space-y-1.5">
          <p className="text-[12px] font-mono text-pink-400/60 uppercase tracking-widest">
            {t.mafia.teamPick} — {allVotesSame && mafiaVoteTargets.length > 0 ? `✓ ${t.mafia.agreed}` : mafiaVoteTargets.length > 0 ? `⚠ ${t.mafia.disagree}` : t.mafia.waiting}
          </p>
          {allMafiaTeammates.map(tm => {
            const vote = room.mafiaVotes?.[tm.id];
            return (
              <div key={tm.id} className="flex items-center justify-between text-xs font-mono">
                <span className="text-pink-300">{tm.role === 'don' ? '👑' : '🔫'} {tm.name}</span>
                <span className={vote ? 'text-white/70' : 'text-white/25 animate-pulse'}>
                  {vote ? `→ ${vote.targetName ?? '⏭'}${vote.locked ? ' 🔒' : ''}` : '…'}
                </span>
              </div>
            );
          })}
          {myMafiaVote?.targetName && (
            <div className="flex items-center justify-between text-xs font-mono border-t border-pink-500/20 pt-1.5 mt-1">
              <span className="text-pink-300/60">{t.mafia.you}</span>
              <span className="text-white/70">→ {myMafiaVote.targetName}{myMafiaVote.locked ? ' 🔒' : ''}</span>
            </div>
          )}
        </div>
      )}

      {yakuzaShogunInfo && (
        <div className="p-3 rounded-xl border border-red-500/30 bg-red-950/20">
          <p className="text-[12px] font-mono text-red-400/60 uppercase tracking-widest mb-0.5">{t.mafia.yourAlly}</p>
          <p className="text-sm font-bold text-red-400">⚔️ {(t.game.roles as Record<string, string>).shogun}: {yakuzaShogunInfo.name}</p>
        </div>
      )}

      {status}

      {!done && (
        <>
          <PlayerList
            players={room.players.filter(p => p.isAlive && !p.isSpectator)}
            phase="night"
            large
            onSelectTarget={p => act(p.id)}
            selectableIds={selectableIds}
            selectedId={targetId}
          />

          {/* Arsonist: always-visible Ignite button (self-target) */}
          {role === 'arsonist' && (
            <Button fullWidth size="lg" variant="danger" loading={isLoading} onClick={() => act(myPlayer.id)}>
              🔥 {nightActions['ignite'] ?? 'Ignite All Doused'}
            </Button>
          )}

          {skipButton}
        </>
      )}
    </div>
  );
}
