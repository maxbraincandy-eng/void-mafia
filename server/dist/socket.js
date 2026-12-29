import { isGifCdnUrl } from './lib/gifCdn.js';
import { E_PRIVATE_ROOM, inPrivateRoom, registerOwnerRooms } from './ownerRooms.js';
import { registerLiveTables } from './liveTables.js';
import { registerOwnerStats, noteActive } from './ownerStats.js';
import { mentionsToPlain } from './services/mentionCore.js';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { ok, err, } from './types/index.js';
import { createRoom, getRoom, getRoomByCode, deleteRoom, addPlayer, addSpectatorPlayer, removePlayer, reseatForDonModerator, getPlayerBySocket, toPublicRoom, getHostPlayer, toRoomListItem, isPrivateRoom, openUnlessAllowed, getAllRooms, getPlayerByProfile, transferHost, rematchRoom, resetGameState, isEjectedId, reassignSeats, setPlayerAvatarUrl, enqueueForNextRound, dequeueFromNextRound, promoteQueuedPlayers, becomeSpectator, becomePlayer, } from './services/roomService.js';
import { startGame, setPhase, advancePhase, submitNightAction, submitVote, submitNomination, checkWin, ejectPlayer, QUIET_CYCLES_DRAW, isWinner, buildGameOverResult, nightCanEndEarly, takeInvestigations, voteWeight, skipNight, doubleElimView, classicTie, getTrackResult, resolveVotes, submitDonCheck, submitSheriffCheck, submitMafiaKillVote, submitDoubleEliminationVote, allMafiaKillVotesSubmitted, allDoubleElimVotesSubmitted, } from './services/gameService.js';
import { createPlayerMessage, createSystemMessage, addMessage, validateChat, } from './services/chatService.js';
import { registerCheckersHandlers, handleCheckersDisconnect } from './checkers.js';
import { registerJokerHandlers, handleJokerDisconnect } from './joker.js';
import { registerLudoHandlers, handleLudoDisconnect } from './ludo.js';
import { registerWWWHandlers, handleWWWDisconnect } from './www.js';
import { registerUnoHandlers, handleUnoDisconnect } from './uno.js';
import { registerBlackoutHandlers, handleBlackoutDisconnect } from './blackout.js';
import { registerDeathrunHandlers } from './deathrun.js';
import { registerLogicHandlers } from './logic.js';
import { registerMergeHandlers } from './merge.js';
import { registerAliasHandlers, handleAliasDisconnect } from './alias.js';
import { bindStealthIo } from './lib/stealth.js';
import { registerYavelaHandlers, handleYavelaDisconnect } from './yavela.js';
import { registerTokoHandlers, handleTokoDisconnect } from './toko.js';
import { registerIceHandlers, handleIceDisconnect } from './ice.js';
import { registerBxHandlers, handleBxDisconnect } from './bx.js';
import { registerGalHandlers, handleGalDisconnect } from './gal.js';
import { registerTelHandlers, handleTelDisconnect } from './tel.js';
import { registerAucHandlers, handleAucDisconnect } from './auc.js';
import { setWatchHidden, isUnseen, hasWatchPass, hiddenOnlineFrom, hiddenAtTableFrom } from './lib/stealth.js';
import { rankOf, banRefusal } from './services/modQuickCore.js';
import { coalesceEmit, isListEvent } from './lib/emitCoalesce.js';
import { registerGamesLive, noteList } from './gamesLive.js';
import { registerTrustHandlers, handleTrustDisconnect } from './trust.js';
import { registerIdentityHandlers, handleIdentityDisconnect } from './identity.js';
import { registerDecodeHandlers, handleDecodeDisconnect } from './decode.js';
import { registerRingHandlers, handleRingDisconnect } from './ring.js';
import { registerMineHandlers, handleMineDisconnect } from './mine.js';
import { registerOneHandlers, handleOneDisconnect } from './one.js';
import { registerGspHandlers, handleGspDisconnect } from './gsp.js';
import { registerCourtHandlers, handleCourtDisconnect } from './court.js';
import { registerAgHandlers, handleAgDisconnect } from './ag.js';
import { registerMfnHandlers, handleMfnDisconnect } from './mfn.js';
import { registerBnkHandlers, handleBnkDisconnect } from './bnk.js';
import { registerLkHandlers, handleLkDisconnect } from './lk.js';
import { registerKingHandlers, finishTable } from './services/kingStats.js';
import { countsForRewards, gameStarts } from './services/tablePrivacy.js';
import { getProfileSummary } from './services/profileSummary.js';
import { registerGuessHandlers, handleGuessDisconnect } from './guess.js';
import { registerP2PVoice, refreshP2PHidden } from './p2pVoice.js';
import { registerCfSfuVoice, refreshCfHidden } from './cfSfuVoice.js';
import { registerVoiceDiag } from './voiceDiag.js';
import { registerVoiceRoomMode } from './voiceRoomMode.js';
import { registerNewsHandlers } from './news.js';
import { registerCrowdHandlers } from './crowd.js';
import { registerSenseiCoopHandlers, handleSenseiCoopDisconnect } from './senseiCoop.js';
import { registerDrawHandlers, handleDrawDisconnect } from './draw.js';
import { registerCodenamesHandlers, handleCodenamesDisconnect } from './codenames.js';
import { registerSpyfallHandlers, handleSpyfallDisconnect } from './spyfall.js';
import { registerLiesHandlers, handleLiesDisconnect } from './lies.js';
import { registerSxvaMafiaHandlers, handleSxvaMafiaDisconnect } from './sxvaMafia.js';
import { registerPokerHandlers, handlePokerDisconnect } from './poker/poker.js';
import { registerWatchPartyHandlers, handleWatchPartyDisconnect } from './watchParty.js';
import { registerIQHandlers } from './iq.js';
import { registerDumbHandlers } from './dumbTest.js';
import { registerWordHandlers } from './word.js';
import { registerSoloXpHandlers } from './soloXp.js';
import { earnsXp } from './services/levels.js';
import { registerTrickOrTreatHandlers } from './trickOrTreat.js';
import { registerWhoSaidHandlers } from './whoSaid.js';
import { registerMaxPuzzleHandlers } from './maxpuzzle.js';
import { registerModQuickHandlers, pushModBadge } from './modQuick.js';
import { registerAdminOps, updateGate } from './adminOps.js';
import { isGatedEvent, UPDATE_BLOCK_MSG } from './services/opsCore.js';
import { addCrown as ganabAddCrown, listCrowned as ganabListCrowned } from './services/ganabService.js';
import { timerService } from './services/timerService.js';
import { getRole } from './services/roleService.js';
import { getOrCreatePlayer, getPlayer, toPublicProfile, addGameResult, getActiveBan, getActiveMute, findSocketByProfile, registerWithEmail, authenticateWithEmail, getCosmetics, equipCosmetic, getNameColors, setOwnerShine, getNameStyles, grantStarterCosmetics, incrementSpaceKnockouts, getKnockoutLeaderboard, getWinsLeaderboard, getLevelLeaderboard, getLeaderboard, getPlayerByFriendCode, setGrantedModLevel, updateAvatarUrl, updateUsername, } from './services/playerService.js';
import { markOnline, markOffline, sendFriendRequest, acceptFriend, declineFriend, removeFriend, getFriends, getInvitablePeople, getPendingRequests, getOnlineCount, getFriendshipStatus, isOnline, getSpectatingCount, setLoungePresence, clearLoungePresence, getFriendIds, getPlayerStatus, setInvisible, isInvisible, setGhost, isGhost, appearsOffline, isOffline, saveAppearOffline, getPeakOnline, isOnlineRaw, getFriendSuggestions, getPeopleToInvite, } from './services/friendService.js';
import { checkAndAwardChallenges, getDailyQuestsForPlayer, } from './services/challengeService.js';
import { checkAchievements, getPlayerAchievements } from './services/achievementService.js';
import { recordGame, getPlayerHistory, getPlayerRoleStats, getPlayersLastRolesInRoom } from './services/gameHistoryService.js';
import { createClan, getClan, getClanByPlayer, getClanMembershipByPlayer, getAllClans, getClanMembers, joinClan, leaveClan, setClanMemberRole, addClanModLog, getClanModLogs, setClanImage, } from './services/clanService.js';
import { challengeClan, acceptWar, declineWar, recordWarGame, getActiveWar, getWarHistory, } from './services/clanWarService.js';
import { recordLeagueGame, getLeague, getClanLeagueDetail, getLeagueHistory, getClanTrophies, weekStartMs as leagueWeekStart, WEEK_MS as LEAGUE_WEEK_MS, PLAYER_WEEKLY_CAP, MIN_CONTRIBUTORS, LEAGUE_PRIZES, } from './services/clanLeagueService.js';
import { getSubject as marsGetSubject, getSubjectByCode as marsGetByCode, upload as marsUpload, purge as marsPurge, directory as marsDirectory, stats as marsStats, getSubjectById as marsGetById, listStewarded as marsListStewarded, upsertMemorial as marsUpsertMemorial, MANIFEST_MIN, MANIFEST_MAX, DESIGNATION_MAX, DOCS_MAX_COUNT, DOC_MAX_CHARS, LETTER_MAX, RESTORE_NOTE_MAX, KIN_MAX, SAMPLE_NOTE_MAX, } from './services/marsService.js';
import { respond as marsRespond, BOOT_LINES as MARS_BOOT } from './services/marsPersona.js';
import { addMemory as marsAddMemory, listMemories as marsListMemories, deleteMemory as marsDeleteMemory, buildCorpus as marsBuildCorpus, speak as marsSpeak, } from './services/marsMemorial.js';
import { addMedia as marsAddMedia, listMedia as marsListMedia, listMediaWithData as marsListMediaWithData, deleteMedia as marsDeleteMedia, updateMediaCaption as marsUpdateCaption, subjectIdOfMedia, addEvent as marsAddEvent, listEvents as marsListEvents, deleteEvent as marsDeleteEvent, subjectIdOfEvent, PHOTOS_MAX, VOICES_MAX, EVENTS_MAX, } from './services/marsMedia.js';
import { buildExportHtml } from './services/marsExport.js';
import { issueRecoveryCode, hasRecoveryCode, resetWithCode } from './services/recoveryService.js';
import { report as marsReport, listReports as marsListReports, resolveReport as marsResolveReport, restoreRecord as marsRestoreRecord, REPORT_REASONS as MARS_REPORT_REASONS, } from './services/marsReports.js';
/** Per-socket turn counter, so the architect's phrasing rotates per session. */
const marsTurns = new Map();
// Uploads run a text analysis and two DB statements; without a floor a script
// could re-upload in a loop. One every 3 seconds is far above any human edit.
const marsUploadAt = new Map();
/**
 * Media adds get their own, much shorter floor.
 *
 * The upload throttle is 3 seconds because an upload re-analyses the manifest.
 * Adding a photo does none of that, and a person picking eight pictures at
 * once should not wait 24 seconds for them. What actually bounds this is the
 * per-record cap and the per-item size limit, not the clock.
 */
const marsMediaAt = new Map();
function marsMediaRateOk(profileId) {
    const now = Date.now();
    const last = marsMediaAt.get(profileId) ?? 0;
    if (now - last < 400)
        return false;
    marsMediaAt.set(profileId, now);
    return true;
}
function marsUploadRateOk(profileId) {
    const now = Date.now();
    const last = marsUploadAt.get(profileId) ?? 0;
    if (now - last < 3000)
        return false;
    marsUploadAt.set(profileId, now);
    return true;
}
import { canDo, banPlayer, unbanPlayer, mutePlayer, unmutePlayer, warnPlayer, createReport, getReports, resolveReport, getLogs, getModPlayers, getBannedPlayers, logKick, addModNote, freezeAccount, unfreezeAccount, renamePlayer, getPlayerDetail, assignReport, getDashboardDbStats, addModLog, } from './services/moderationService.js';
import { canJoin as voiceCanJoin, canTransmitVoice, join as voiceJoin, leave as voiceLeave, getMembers as voiceGetMembers, getSharedChannel as voiceGetSharedChannel, removeFromChannel as voiceRemoveFromChannel, factionVoiceRoom, } from './services/voiceService.js';
import { createAccessToken, isLiveKitEnabled } from './services/livekitService.js';
import { sql } from './db.js';
import { issueSocketToken, verifySocketToken } from './services/socketAuth.js';
import { deleteCommentAsStaff } from './services/commentStaff.js';
import bcrypt from 'bcryptjs';
import { sendPushToUser } from './pushService.js';
import { getOrCreateConversation, listConversations, sendMessage, sendVoiceDm, sendImageDm, getMessages, markRead, getTotalUnread, toggleDmReaction, markViewOnceViewed, deleteConversationForUser, sendCallLog, } from './services/dmService.js';
import { getCoins, claimDailyReward, grantCoins, deductCoins, refundGift, getTransactions, getAllTransactions, getGiftCatalog, createGift, updateGift, purchaseCosmeticItem, checkProfileCompletionBonus, } from './services/coinService.js';
import { sendUserGift, getInbox as getGiftInbox, openGift as openUserGift, openAllGifts as openAllUserGifts, getCollection as getGiftCollection, setGiftHidden, setGiftPinned, getGiftsOf, getUnreadGiftCount, giftLeaderboard, getGiftSuggestions, } from './services/giftService.js';
import { giftPushPayload } from './services/giftCore.js';
import { PERK_ITEMS, getPerks, buyPerk, setPerkMode, setPerkChoice, resolveSpectatorInvisible, resolveAnon, consumeXpBoost, resolveSpotlightUntil, aliasFor, resolveEntrance, resolveRoomSkin, resolveVoiceMask, consumeSticker, consumePostBoost, POST_BOOST_MS, refundPostBoost, } from './services/perkService.js';
/** Accepted values for the perks:configure / perks:choose sockets. */
const TOGGLE_PERKS = ['invisible', 'anon', 'entrance', 'voicemask'];
const CHOICE_PERKS = ['entrance', 'roomskin', 'voicemask'];
/** The only stickers that can be thrown. Anything else is rejected, so the
 *  broadcast can never carry arbitrary client text to every screen in a room. */
const STICKER_SET = [
    '💀', '🔪', '🤡', '👑', '🔥', '💣', '🕵️', '🎭', '😂', '😱', '🤝', '👀', '🍿', '⚡', '🌹', '🚨',
];
// One sticker per 1.5s per socket, 6 in any 15s window. The perk already caps
// the total, but nothing stopped 30 of them landing in three seconds.
const stickerTimes = new Map();
function stickerRateOk(socketId) {
    const now = Date.now();
    const times = (stickerTimes.get(socketId) ?? []).filter(t => now - t < 15000);
    if (times.length >= 6)
        return false;
    if (times.length > 0 && now - times[times.length - 1] < 1500)
        return false;
    times.push(now);
    stickerTimes.set(socketId, times);
    return true;
}
import { submitRun as noirSubmit, leaderboard as noirBoard, myStats as noirStats } from './services/noirService.js';
import { getVerifiedMap, setVerifiedTier, listVerified, grantCosmeticItem } from './services/playerService.js';
import { isMafiaHalloween, HALLOWEEN_FRAME_ID } from './services/halloween.js';
import { isMafiaNewYear, NEWYEAR_FRAME_ID, santaState } from './services/newYear.js';
import { tierOf, limitsFor, perkList, recordProfileVisit, getProfileVisitors, getVisitorCounts, refreshVipSnapshot, } from './services/vipService.js';
import { inspectMessage } from './services/autoModService.js';
import { createAppeal, getAppeals, decideAppeal, getModeratorStats } from './services/moderationService.js';
import { applyReferral, getReferralCount } from './services/referralService.js';
import { updateRatingsAfterGame, getPlayerRating, getRankedLeaderboard, getRankTier } from './services/ratingService.js';
import { getActiveSeason, getSeasonLeaderboard, getMySeasonHistory } from './services/seasonService.js';
import { startReplay, recordEvent, finishReplay, listReplays, getReplay, getMyReplays, } from './services/replayService.js';
import { listNews, createNews, deleteNews, listRecommends, createRecommend, deleteRecommend, listThoughts, createThought, deleteThought, listFeed, createPost, deletePost, toggleLike, getComments, addComment, deleteComment, reportPost, toggleCommentLike, toggleCommentReaction, editPost, notifyMentions, searchMentionable, listCommunityReports, resolveCommunityReport, follow, unfollow, getFollowerIds, createNotification, notifyAllPlayers, listNotifications, getUnreadNotificationCount, markNotificationsRead, listLoungeRows, getLoungeRow, rowToLounge, createLounge, deleteLounge, setLoungeLive, communityBanPlayer, communityUnbanPlayer, getActiveCommunityBan, updateCommunityProfile, getCommunityProfileV2, assignBadge, revokeBadge, setShowcaseAchievement, clearShowcaseSlot, getPrivacySettings, setPrivacySettings, createPostV2, listFeedV2, getUserPosts, votePoll, togglePostSave, getSavedPosts, boostPost, createStory, listActiveStories, deleteStory, recordStoryView, getStoryViewers, toggleStoryReaction, getStoryReactions, getUnreadStoryReactionCount, markStoryReactionNotificationsRead, pinPost, featurePost, hidePost, logCommunityModAction, getCommunityModLogs, listPeopleDirectory, getFollowersList, getFollowingList, searchCommunity, upsertOnlineSeen, getOnlineMembers, generateAnonymousName, togglePostReaction, getWeeklyLeaderboard, getPostById, } from './services/communityService.js';
import { findPlayers, allowSearch } from './services/playerSearch.js';
import { listDebates, getDebateFull, createDebate, joinDebate, postArgument, voteDebate, closeDebate, startDebate, advancePhase as advanceDebatePhase, skipPhase, raiseHand, lowerHand, getRaisedHands, promoteSpeaker, PHASE_DURATION_SECONDS, } from './services/debateService.js';
import { voiceJoin as debateVoiceJoin, voiceLeave as debateVoiceLeave } from './services/debateVoiceService.js';
import { recordActivity, getFriendActivityFeed } from './services/activityService.js';
import { getPetData, addPetXp } from './services/petService.js';
import { createTournament, joinTournament, leaveTournament, startTournament, deleteTournament, listOpenTournaments, getTournament } from './services/tournamentService.js';
import { adminSearchUser, adminGetUserProfile, issueWarning, suspendUser, liftSuspension, muteUser, unmuteUser, setProfileControls, adminDeletePost, adminRestorePost, adminDeleteComment, adminRestoreComment, adminDeleteDebate, adminRestoreDebate, adminSetDebateFlags, listAllReports, listDeletedContent, getAdminAuditLogs, } from './services/adminService.js';
import { join as loungeJoin, leave as loungeLeave, getMembers as loungeGetMembers, getMemberByPlayerId as loungeGetMemberByPlayerId, setRole as loungeSetRole, setHandRaised as loungeSetHandRaised, removeMember as loungeRemoveMember, getCounts as loungeGetCounts, } from './services/loungeVoiceService.js';
// ── TURN / ICE server config ──────────────────────────────────────────
// Centralised in server/src/lib/iceConfig.ts.  Reads Railway env vars:
// TURN_URL, TURN_USERNAME, TURN_CREDENTIAL, FORCE_TURN_RELAY, STUN_URL.
import { award, getCharacter, legacyLeaderboard, legacyBadges } from './services/legacyService.js';
import { listMatchesForMod, isHostedMatch, dissolveMatch as dissolveHostedMatch } from './services/sxvaMafiaService.js';
import { broadcastHostedState, broadcastHostedList } from './sxvaMafia.js';
import { forgetViewer, roomFor, } from './services/liveService.js';
import { registerLiveHandlers } from './liveSocket.js';
import { registerEventHandlers, startEventScheduler } from './eventSocket.js';
import { registerNewYearHandlers } from './newYearSocket.js';
import { calendarStart } from './services/newYearCalendar.js';
import { registerScheduledDmHandlers, startScheduledDms } from './scheduledDmSocket.js';
import { p2pEvict } from './p2pVoice.js';
import { cfEvict } from './cfSfuVoice.js';
import { removeLiveKitParticipant } from './services/livekitService.js';
import { roomMode } from './voiceRoomMode.js';
import { voiceMode as voiceTransportMode } from './services/voiceModeConfig.js';
import { eventVoiceRights } from './services/eventRoom.js';
import { inspectMessage as inspectEventText } from './services/autoModService.js';
import { buildIceConfig } from './lib/iceConfig.js';
// ── Rate limiting ─────────────────────────────────────────────────────
const rateLimits = new Map();
/** The voice effects a client may claim. Anything else is stored as none. */
/**
 * The voice profiles a client may claim on a recording.
 *
 * These are the SAME profiles the live disguise uses (client voiceDisguise.ts).
 * The thirteen effects that used to be here were retired for quality — they are
 * not accepted on new recordings, and old messages keep whatever name they were
 * saved with, since this list only ever gates what is being written now.
 */
const VOICE_FX_NAMES = new Set([
    'baritone', 'tenor', 'alto', 'soprano', 'phantom', 'machine',
]);
/** The subset a badge unlocks. A free account claiming one is stored as none. */
const VIP_VOICE_FX_NAMES = new Set(['alto', 'soprano', 'phantom', 'machine']);
function rateOk(socketId, limit = 15) {
    const now = Date.now();
    const r = rateLimits.get(socketId);
    if (!r || now > r.resetAt) {
        rateLimits.set(socketId, { count: 1, resetAt: now + 1000 });
        return true;
    }
    if (r.count >= limit)
        return false;
    r.count++;
    return true;
}
// Credential failures are counted by normalized account key, not socket id,
// so reconnecting cannot reset the password-guessing budget.
const loginFailureWindows = new Map();
const LOGIN_FAILURE_WINDOW_MS = 60000;
const LOGIN_FAILURE_LIMIT = 10;
function loginAttemptAllowed(email) {
    const now = Date.now();
    const key = email.trim().toLowerCase();
    const hits = (loginFailureWindows.get(key) ?? []).filter(at => now - at < LOGIN_FAILURE_WINDOW_MS);
    loginFailureWindows.set(key, hits);
    if (loginFailureWindows.size > 10000) {
        for (const [k, times] of loginFailureWindows) {
            if (times.length === 0 || now - times[times.length - 1] >= LOGIN_FAILURE_WINDOW_MS)
                loginFailureWindows.delete(k);
        }
    }
    return hits.length < LOGIN_FAILURE_LIMIT;
}
function recordLoginFailure(email) {
    const key = email.trim().toLowerCase();
    const hits = loginFailureWindows.get(key) ?? [];
    hits.push(Date.now());
    loginFailureWindows.set(key, hits);
}
/**
 * Password-recovery attempts, per socket, over a minute.
 *
 * Deliberately separate from rateOk: that counter is bumped by the global
 * middleware on every single event, so a handler that also called it was
 * measuring traffic rather than attempts. Ten a minute is far more than a
 * person needs to type a code they wrote down, and far less than a spray
 * across many accounts needs to be useful.
 */
const recoveryAttempts = new Map();
const RECOVERY_BURST_MS = 60 * 1000;
const RECOVERY_BURST_MAX = 10;
function recoveryRateOk(socketId) {
    const now = Date.now();
    const hits = (recoveryAttempts.get(socketId) ?? []).filter(t => now - t < RECOVERY_BURST_MS);
    hits.push(now);
    recoveryAttempts.set(socketId, hits);
    return hits.length <= RECOVERY_BURST_MAX;
}
// ── Chat spam / flood protection ──────────────────────────────────────
const chatCooldowns = new Map(); // key → lastMessageAt
const chatWindows = new Map(); // key → recent timestamps
const lastChatMsg = new Map(); // key → last message text
const CHAT_COOLDOWN_MS = 1200;
const CHAT_FLOOD_WINDOW_MS = 4000;
const CHAT_FLOOD_LIMIT = 5;
function chatRateOk(key, text) {
    const now = Date.now();
    const last = chatCooldowns.get(key);
    if (last && now - last < CHAT_COOLDOWN_MS)
        return { ok: false, error: 'ძალიან სწრაფად აგზავნი შეტყობინებებს.' };
    if (lastChatMsg.get(key) === text.trim())
        return { ok: false, error: 'არ გაიმეორო ერთი და იგივე შეტყობინება.' };
    const window = (chatWindows.get(key) ?? []).filter(t => now - t < CHAT_FLOOD_WINDOW_MS);
    if (window.length >= CHAT_FLOOD_LIMIT)
        return { ok: false, error: 'ზედმეტი შეტყობინება. ცოტა გაჩერდი.' };
    window.push(now);
    chatCooldowns.set(key, now);
    chatWindows.set(key, window);
    lastChatMsg.set(key, text.trim());
    return { ok: true };
}
// ── Session concurrency (one active socket per profile) ───────────────
const activeSessions = new Map(); // profileId → socketId
const pendingCalls = new Map();
const PENDING_CALL_TTL = 40000;
function deliverPendingCall(socket, profileId) {
    const pc = pendingCalls.get(profileId);
    if (!pc)
        return;
    if (Date.now() - pc.at > PENDING_CALL_TTL) {
        pendingCalls.delete(profileId);
        return;
    }
    socket.emit('dm:call_ring', {
        roomId: pc.roomId, conversationId: pc.conversationId, video: pc.video,
        fromProfileId: pc.callerId, fromUsername: pc.fromUsername,
        fromAvatar: pc.fromAvatar, fromAvatarUrl: pc.fromAvatarUrl,
    });
}
function enforceSessionUniqueness(io, profileId, newSocketId) {
    const existing = activeSessions.get(profileId);
    if (existing && existing !== newSocketId) {
        const oldSock = io.sockets.sockets.get(existing);
        if (oldSock?.connected) {
            oldSock.emit('session:replaced', { reason: 'სხვა მოწყობილობიდან შესვლა დაფიქსირდა. ეს სესია დაიხურა.' });
            setTimeout(() => oldSock.disconnect(true), 300);
        }
    }
    activeSessions.set(profileId, newSocketId);
}
// ── Report rate limiting ──────────────────────────────────────────────
// key: reporterId+targetId+reason → lastReportAt (ms)
const reportCooldowns = new Map();
// key: reporterId → timestamps of last 10min reports
const reportWindows = new Map();
/**
 * Apply the invisibility perk to a player who has just landed on the spectator
 * bench. EVERY path that produces a spectator must go through here.
 *
 * The perk originally resolved in one branch only — "join as spectator while a
 * game is running" — so anyone who reached the bench another way (joining a
 * lobby as spectator, queueing for the next round, or stepping out of a seat
 * with room:to-spectator) stayed fully visible even with the perk bought and
 * switched on. That is the "უჩინრობა არ მუშაობს" report.
 *
 * Returns whether the player ended up invisible, so the caller can suppress the
 * arrival announcement — a system message would give them away instantly.
 */
/**
 * The name to put in a message the whole room can read.
 *
 * Every join/leave/queue announcement used the real name. Masking the player
 * LIST while the chat log says "Giorgi joined the room" and then shows an alias
 * in the seat is not a disguise — it is a puzzle with one piece missing, and
 * everyone solves it. One helper, applied at every announcement, because the
 * leak only has to survive in one of them.
 */
function shown(p) { return p.anonAlias ?? p.name; }
async function applySpectatorInvisibility(player, profileId) {
    if (!player.isSpectator)
        return false;
    // The saved default (a bought perk) — or the owner's stealth, which hides them from every game's spectator list.
    try {
        player.invisibleSpectator = (await resolveSpectatorInvisible(profileId)) || isUnseen(profileId);
    }
    catch { /* non-fatal */ }
    return !!player.invisibleSpectator;
}
/**
 * Put a player behind an alias from the moment they arrive.
 *
 * Called on EVERY join path for the same reason applySpectatorInvisibility is:
 * a disguise that works on three of four routes into a room is not a disguise.
 *
 * The seed is the player's row id plus the ROOM id, not the game start, because
 * incognito begins before there is a game. Same player, same room, same alias
 * all evening; a different room and they are somebody else.
 *
 * Returns whether the player is masked, so callers can phrase the arrival
 * announcement with the alias rather than the real name.
 */
async function applyIncognito(player, profileId, room, wanted) {
    if (!wanted)
        return false;
    // Checked here rather than trusted from the payload: the flag arrives from
    // the client, and the whole perk is worthless if a free account can send it.
    try {
        if (!(await limitsFor(profileId)).incognito)
            return false;
    }
    catch {
        return false;
    }
    player.incognito = true;
    player.anonAlias = aliasFor(`${player.id}:${room.id}`);
    return true;
}
function reportRateOk(reporterId, targetId, reason) {
    const now = Date.now();
    const cooldownKey = `${reporterId}:${targetId}:${reason}`;
    const lastReport = reportCooldowns.get(cooldownKey);
    if (lastReport && now - lastReport < 60000) {
        return { ok: false, error: 'Please wait before reporting the same player for the same reason.' };
    }
    const windowKey = reporterId;
    const window = (reportWindows.get(windowKey) ?? []).filter(t => now - t < 600000);
    if (window.length >= 5) {
        return { ok: false, error: 'You are reporting too frequently. Please wait a few minutes.' };
    }
    reportCooldowns.set(cooldownKey, now);
    window.push(now);
    reportWindows.set(windowKey, window);
    return { ok: true };
}
// ── Debate phase timers ───────────────────────────────────────────────
const debatePhaseTimers = new Map();
function scheduleDebatePhaseAdvance(io, debateId, durationSeconds) {
    const existing = debatePhaseTimers.get(debateId);
    if (existing)
        clearTimeout(existing);
    if (durationSeconds <= 0)
        return;
    const t = setTimeout(async () => {
        debatePhaseTimers.delete(debateId);
        try {
            const updated = await advanceDebatePhase(debateId);
            io.to(`debate:${debateId}`).emit('debate:phase_update', updated);
            const nextDur = PHASE_DURATION_SECONDS[updated.phase] ?? 0;
            if (nextDur > 0)
                scheduleDebatePhaseAdvance(io, debateId, nextDur);
        }
        catch { }
    }, durationSeconds * 1000);
    debatePhaseTimers.set(debateId, t);
}
// ── Maintenance mode ─────────────────────────────────────────────────
let maintenanceMode = false;
// ── Lobby auto-start timers ───────────────────────────────────────────
const autoStartTimers = new Map();
function cancelAutoStart(roomId) {
    const t = autoStartTimers.get(roomId);
    if (t) {
        clearTimeout(t);
        autoStartTimers.delete(roomId);
    }
}
// ── Spectate queues (roomId → socketIds waiting) ──────────────────────
const spectateQueues = new Map();
// ── Host disconnect grace period (roomId → reconnect data) ────────────
const HOST_GRACE_MS = 30000; // extended to 30s to cover slower reconnects
const hostGraceTimers = new Map();
// ── Lobby disconnect grace period (playerId → cleanup timer) ──────────
// Non-host players who disconnect in the lobby get 60s to reconnect before
// their slot is freed. This is the same pattern used during active games.
const LOBBY_GRACE_MS = 60000;
const lobbyGraceTimers = new Map();
const _lobbyChat = [];
const MAX_LOBBY_CHAT = 200;
const _clanChat = new Map(); // clanId → messages
const MAX_CLAN_CHAT = 200;
const SPACE_MAX_HP = 10;
const _spaceHitAt = new Map(); // attackerSocketId → last hit ms (cooldown)
const _duelOpponent = new Map(); // socketId → opponent socketId (active 1v1 duel)
const _duelPending = new Map(); // targetSocketId → challengerSocketId (unanswered invite)
const _duelPendingTimer = new Map(); // targetSocketId → auto-expire timer
const DUEL_HP = 36; // fresh HP for both fighters when a duel starts
function _clearDuel(socketId) {
    const opp = _duelOpponent.get(socketId);
    if (opp)
        _duelOpponent.delete(opp);
    _duelOpponent.delete(socketId);
    // Drop any pending invite involving this socket (as target or challenger).
    const t1 = _duelPendingTimer.get(socketId);
    if (t1) {
        clearTimeout(t1);
        _duelPendingTimer.delete(socketId);
    }
    _duelPending.delete(socketId);
    for (const [target, challenger] of _duelPending) {
        if (challenger === socketId) {
            const t = _duelPendingTimer.get(target);
            if (t) {
                clearTimeout(t);
                _duelPendingTimer.delete(target);
            }
            _duelPending.delete(target);
        }
    }
}
const _rpsPending = new Map(); // targetSocketId → challengerSocketId
const _rpsPendingTimer = new Map();
const _rpsGames = new Map(); // key = `${a}:${b}` (sorted)
function _rpsKey(a, b) { return a < b ? `${a}:${b}` : `${b}:${a}`; }
function _clearRps(socketId) {
    const t1 = _rpsPendingTimer.get(socketId);
    if (t1) {
        clearTimeout(t1);
        _rpsPendingTimer.delete(socketId);
    }
    _rpsPending.delete(socketId);
    for (const [target, challenger] of _rpsPending) {
        if (challenger === socketId) {
            const t = _rpsPendingTimer.get(target);
            if (t) {
                clearTimeout(t);
                _rpsPendingTimer.delete(target);
            }
            _rpsPending.delete(target);
        }
    }
    for (const [key, g] of _rpsGames) {
        if (g.aSocketId === socketId || g.bSocketId === socketId)
            _rpsGames.delete(key);
    }
}
function _rpsWinner(a, b) {
    if (a === b)
        return 'draw';
    if ((a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper'))
        return 'a';
    return 'b';
}
// ── Truth or Dare ("სიმართლე თუ მოქმედება") ─────────────────────────
const _todPending = new Map();
const _todPendingTimer = new Map();
function _clearTod(socketId) {
    const t1 = _todPendingTimer.get(socketId);
    if (t1) {
        clearTimeout(t1);
        _todPendingTimer.delete(socketId);
    }
    _todPending.delete(socketId);
    for (const [target, challenger] of _todPending) {
        if (challenger === socketId) {
            const t = _todPendingTimer.get(target);
            if (t) {
                clearTimeout(t);
                _todPendingTimer.delete(target);
            }
            _todPending.delete(target);
        }
    }
}
const TOD_TRUTHS = [
    'რომელია შენი ყველაზე სარცხვინო მომენტი?',
    'ვის ეტყოდი "მიყვარხარ" ახლა?',
    'რა არის შენი საიდუმლო ნიჭი?',
    'რომელი მოთამაშე მოგწონს აქ ყველაზე მეტად?',
    'რა გიკეთებია რაც არავის უთქვამს?',
    'რომელია შენი ყველაზე უცნაური ჩვევა?',
    'ბოლოს როდის იტირე და რატომ?',
    'რა გეზარება ცხოვრებაში ყველაზე მეტად?',
    'ვის დაურეკავდი ახლა თუ ერთი ზარის უფლება გექნებოდა?',
    'რომელია შენი ყველაზე დიდი შიში?',
    'რა ოცნება გაქვს რომელიც არავისთვის გითქვამს?',
    'რომელი სუპერძალა გინდა რომ გქონდეს?',
    'ვისზე გაგიწყრია ბოლო 1 კვირაში?',
    'რა გააკეთებდი მილიონი ლარი რომ გქონდეს?',
    'რომელია შენი ყველაზე სასაცილო ჩავარდნა?',
    'რამდენჯერ გატყუებულა ვინმეს?',
    'რა არის შენი guilty pleasure?',
    'რა არის ყველაზე საშიში რამ რაც გაგიკეთებია?',
    'ვისგან გინდა ბოდიშის მოხდა?',
    'რა იქნებოდა შენი ბოლო სიტყვები?',
];
const TOD_DARES = [
    'დაწერე ჩატში "მიყვარხარ" 3-ჯერ ზედიზედ! ❤️',
    'გაუკეთე კომპლიმენტი ყველას ჩატში! 💐',
    'დაწერე ჩატში სასაცილო ხუმრობა 30 წამში! 😂',
    'დაწერე ჩატში შენი საყვარელი სიმღერის სტრიქონი! 🎵',
    'დაწერე ჩატში 5 ემოჯი რომელიც შენს დღეს აღწერს! 🎭',
    'გამოიცანი რომელიმე მოთამაშის ასაკი ჩატში! 🔮',
    'დაწერე ჩატში რამე უცხო ენაზე! 🌍',
    'გაგზავნე 10 ემოჯი ზედიზედ ჩატში! 🚀',
    'დაწერე ჩატში პატარა ლექსი 4 სტრიქონზე! ✍️',
    'გადაუხადე პატივი ყველას ჩატში სათითაოდ! 🫡',
    'დაწერე ჩატში რატომ ხარ კარგი ადამიანი! 😇',
    'დაწერე ჩატში 3 რამ რისიც გეშინია! 👻',
    'მოიგონე გმირის სახელი საკუთარი თავისთვის! 🦸',
    'გაგზავნე ხმოვანი შეტყობინება სიმღერით! 🎤',
    'დაწერე ჩატში "sorry" 5 ენაზე! 🗣️',
    'მოთამაშეებს უთხარი რა მოგწონთ თითოეულში! 💫',
    'დაწერე ჩატში შენი ყველაზე უცნაური ფაქტი! 🤯',
    'ითამაშე "მე არასდროს" — დაწერე 3 რამ! 🙈',
    'დაწერე ჩატში რას აკეთებდი 1 საათის წინ! ⏰',
    'გაგზავნე ჩატში შენი საყვარელი საჭმლის სახელი 5-ჯერ! 🍕',
];
const _reactionGames = new Map(); // spaceId → game
const _reactionLeaderboard = new Map(); // spaceId → (socketId → {name, wins})
function _clearReactionGame(spaceId) {
    const g = _reactionGames.get(spaceId);
    if (g) {
        for (const t of g.timers)
            clearTimeout(t);
    }
    _reactionGames.delete(spaceId);
}
function _finishReaction(spaceId, io) {
    const g = _reactionGames.get(spaceId);
    if (!g)
        return;
    g.phase = 'done';
    g.results.sort((a, b) => a.ms - b.ms);
    // Update leaderboard — winner gets +1
    if (g.results.length > 0) {
        let lb = _reactionLeaderboard.get(spaceId);
        if (!lb) {
            lb = new Map();
            _reactionLeaderboard.set(spaceId, lb);
        }
        const winner = g.results[0];
        const entry = lb.get(winner.socketId) || { name: winner.name, wins: 0 };
        entry.wins++;
        entry.name = winner.name;
        lb.set(winner.socketId, entry);
    }
    const lb = _reactionLeaderboard.get(spaceId);
    const leaderboard = lb ? [...lb.values()].sort((a, b) => b.wins - a.wins).slice(0, 10) : [];
    io.to(`space:${spaceId}`).emit('space:reaction_result', { results: g.results, leaderboard });
    _clearReactionGame(spaceId);
}
const _spaces = new Map();
const _spaceDJ = new Map();
const _spaceTV = new Map();
const _spaceVoice = new Map(); // spaceId → Map<socketId, playerName>
const _spaceMeta = new Map();
// Seed the always-on public lounge.
_spaceMeta.set('main', {
    id: 'main', name: 'Void Lounge', icon: '🌌', theme: 'void', layout: 'penthouse',
    maxPlayers: 50, isPublic: true, ownerId: null, ownerName: 'Void Mafia',
    code: 'VOIDLOUNGE', createdAt: Date.now(), persistent: true,
});
_spaceMeta.set('beach', {
    id: 'beach', name: 'Wavefire Camp', icon: '🔥', theme: 'void', layout: 'beach',
    maxPlayers: 30, isPublic: true, ownerId: null, ownerName: 'Void Mafia',
    code: 'WAVEFIRE', createdAt: Date.now(), persistent: true,
});
const _worlds = new Map(); // worldId → players
const _worldVoice = new Map(); // worldId → Map<socketId, name>
const _worldTV = new Map(); // worldId → shared cinema
const WORLD_MAX = 40;
const WORLD_IDS = new Set(['beach_camp', 'cyber_lounge', 'mountain_cabin', 'skyline_terrace', 'yacht_club', 'rotmundi', 'speedway']);
const _hex6 = (v, fallback) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) ? v : fallback;
function _leaveWorldVoice(sid, io) {
    for (const [worldId, voices] of _worldVoice) {
        if (voices.has(sid)) {
            voices.delete(sid);
            io.to(`world:${worldId}`).emit('world:voice-peer-left', { socketId: sid });
            if (voices.size === 0)
                _worldVoice.delete(worldId);
            return;
        }
    }
}
function _leaveWorld(sid, io) {
    _leaveWorldVoice(sid, io);
    for (const [worldId, room] of _worlds) {
        if (room.has(sid)) {
            room.delete(sid);
            io.to(`world:${worldId}`).emit('world:player-left', { socketId: sid });
            if (room.size === 0) {
                _worlds.delete(worldId);
                _worldTV.delete(worldId);
            }
            return;
        }
    }
}
const _backrooms = new Map(); // instanceId → players
const _backroomsMeta = new Map();
const _backroomsVoice = new Map(); // instanceId → Map<socketId, name>
const _backroomsEventTimers = new Map(); // instanceId → next-event timer
const _backroomsVoidTimers = new Map(); // instanceId → next VOID timer
const _backroomsVoidSeq = new Map(); // instanceId → in-flight VOID stage timers
const _backroomsMimics = new Map(); // instanceId → active mimic
const _backroomsMimicTimers = new Map(); // instanceId → next-mimic timer
const BACKROOMS_MAX = 16;
const BACKROOMS_CELL = 6; // must match the client engine's lattice spacing
const BACKROOMS_WALL_DENSITY = 0.3; // must match the client engine
// Mirror of the client engine's deterministic world hash — lets the server
// reason about the maze layout (e.g. don't drop a Void shelter in a sealed cell).
function _brHash3(x, z, s) {
    let h = (x | 0) * 374761393 + (z | 0) * 668265263 + s * 2147483647;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967295;
}
function _brCellSealed(cx, cz, seed) {
    return _brHash3(cx, cz, 11 + seed) < BACKROOMS_WALL_DENSITY
        && _brHash3(cx, cz + 1, 11 + seed) < BACKROOMS_WALL_DENSITY
        && _brHash3(cx, cz, 23 + seed) < BACKROOMS_WALL_DENSITY
        && _brHash3(cx + 1, cz, 23 + seed) < BACKROOMS_WALL_DENSITY;
}
const BACKROOMS_AMBIENT_SOUNDS = ['footstep', 'footstep', 'whisper', 'whisper', 'buzz', 'scrape', 'scream', 'vent', 'rumble'];
// Seed a few always-on public instances so players can regroup on the same map.
[
    { id: 'level0', name: 'LEVEL 0 · THE HUB', seed: 1337 },
    { id: 'level0n', name: 'LEVEL 0 · NIGHTSHIFT', seed: 90210 },
    { id: 'level0d', name: 'LEVEL 0 · DEEP', seed: 44921 },
].forEach(i => _backroomsMeta.set(i.id, { ...i, maxPlayers: BACKROOMS_MAX }));
function _leaveBackroomsVoice(sid, io) {
    for (const [instanceId, voices] of _backroomsVoice) {
        if (voices.has(sid)) {
            voices.delete(sid);
            io.to(`backrooms:${instanceId}`).emit('backrooms:voice-peer-left', { socketId: sid });
            if (voices.size === 0)
                _backroomsVoice.delete(instanceId);
            return;
        }
    }
}
function _leaveBackrooms(sid, io) {
    _leaveBackroomsVoice(sid, io);
    for (const [instanceId, room] of _backrooms) {
        if (room.has(sid)) {
            room.delete(sid);
            io.to(`backrooms:${instanceId}`).emit('backrooms:player-left', { socketId: sid });
            if (room.size === 0) {
                _backrooms.delete(instanceId);
                const t = _backroomsEventTimers.get(instanceId);
                if (t) {
                    clearTimeout(t);
                    _backroomsEventTimers.delete(instanceId);
                }
                const vt = _backroomsVoidTimers.get(instanceId);
                if (vt) {
                    clearTimeout(vt);
                    _backroomsVoidTimers.delete(instanceId);
                }
                const seq = _backroomsVoidSeq.get(instanceId);
                if (seq) {
                    seq.forEach(clearTimeout);
                    _backroomsVoidSeq.delete(instanceId);
                }
                const mt = _backroomsMimicTimers.get(instanceId);
                if (mt) {
                    clearTimeout(mt);
                    _backroomsMimicTimers.delete(instanceId);
                }
                const mm = _backroomsMimics.get(instanceId);
                if (mm) {
                    clearInterval(mm.tick);
                    _backroomsMimics.delete(instanceId);
                }
            }
            return;
        }
    }
}
// ── Backrooms dynamic-event scheduler (synced per instance) ────────────
// Every ~20–45s an instance gets a random event that every client runs in
// sync: mostly a positional "strange sound" near a random player, sometimes a
// light flicker, rarely a full blackout. Psychological, not cheap jumpscares.
function _ensureBackroomsEvents(instanceId, io) {
    if (_backroomsEventTimers.has(instanceId))
        return;
    _scheduleBackroomsEvent(instanceId, io);
}
function _scheduleBackroomsEvent(instanceId, io) {
    const delay = 20000 + Math.floor(Math.random() * 25000);
    const timer = setTimeout(() => {
        const room = _backrooms.get(instanceId);
        if (!room || room.size === 0) {
            _backroomsEventTimers.delete(instanceId);
            return;
        }
        const r = Math.random();
        if (r < 0.08) {
            io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'blackout', duration: 11000 + Math.floor(Math.random() * 5000) });
        }
        else if (r < 0.30) {
            io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'flicker', duration: 4500 + Math.floor(Math.random() * 4000) });
        }
        else {
            // Positional sound anchored near a random player (so "was that another
            // player… or something else?"). World coords are shared across the instance.
            const players = [...room.values()];
            const anchor = players[Math.floor(Math.random() * players.length)];
            const ang = Math.random() * Math.PI * 2;
            const d = 6 + Math.random() * 16;
            const sound = BACKROOMS_AMBIENT_SOUNDS[Math.floor(Math.random() * BACKROOMS_AMBIENT_SOUNDS.length)];
            io.to(`backrooms:${instanceId}`).emit('backrooms:event', {
                kind: 'ambient', sound,
                x: anchor.x + Math.cos(ang) * d, z: anchor.z + Math.sin(ang) * d,
            });
        }
        _backroomsEventTimers.delete(instanceId);
        _scheduleBackroomsEvent(instanceId, io); // reschedule
    }, delay);
    _backroomsEventTimers.set(instanceId, timer);
}
// ── The VOID IS COMING event (staged, synced across the instance) ──────
// A cinematic warning builds tension for ~20s, then a black fog sweeps the
// corridors and every player is scattered to a random distant spot. Groups
// get separated; nobody knows where anyone ended up.
function _ensureBackroomsVoid(instanceId, io) {
    if (_backroomsVoidTimers.has(instanceId))
        return;
    _scheduleBackroomsVoid(instanceId, io, true);
}
function _scheduleBackroomsVoid(instanceId, io, first) {
    const delay = first ? (70000 + Math.floor(Math.random() * 50000)) : (150000 + Math.floor(Math.random() * 120000));
    const timer = setTimeout(() => {
        _backroomsVoidTimers.delete(instanceId);
        const room = _backrooms.get(instanceId);
        if (!room || room.size === 0)
            return;
        _runVoidEvent(instanceId, io);
        _scheduleBackroomsVoid(instanceId, io, false); // reschedule
    }, delay);
    _backroomsVoidTimers.set(instanceId, timer);
}
function _runVoidEvent(instanceId, io) {
    const room = _backrooms.get(instanceId);
    if (!room || room.size === 0)
        return;
    // Track the staged timers so an empty→refill can't fire a stale stage.
    const prev = _backroomsVoidSeq.get(instanceId);
    if (prev)
        prev.forEach(clearTimeout);
    const seq = [];
    _backroomsVoidSeq.set(instanceId, seq);
    // Escape mechanic: pick 2–3 green-light shelters near random players; anyone
    // standing inside one when the Void sweeps is spared. Skip sealed maze
    // pockets so a shelter is always reachable.
    const seed = _backroomsMeta.get(instanceId)?.seed ?? 0;
    const playersArr = [...room.values()];
    const shelters = [];
    const want = Math.min(3, Math.max(2, Math.ceil(playersArr.length / 4)));
    let guard = 0;
    while (shelters.length < want && guard++ < 24) {
        const p = playersArr[Math.floor(Math.random() * playersArr.length)];
        const ang = Math.random() * Math.PI * 2;
        const cells = 2 + Math.floor(Math.random() * 4); // ~12–30m away: reachable in 20s
        const scx = Math.round(p.x / BACKROOMS_CELL) + Math.round(Math.cos(ang) * cells);
        const scz = Math.round(p.z / BACKROOMS_CELL) + Math.round(Math.sin(ang) * cells);
        if (_brCellSealed(scx, scz, seed))
            continue;
        shelters.push({ x: scx * BACKROOMS_CELL + BACKROOMS_CELL / 2, z: scz * BACKROOMS_CELL + BACKROOMS_CELL / 2 });
    }
    io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'void_warning', shelters });
    // Tension builds for ~20s, then the fog sweeps in.
    seq.push(setTimeout(() => {
        const r2 = _backrooms.get(instanceId);
        if (!r2 || r2.size === 0)
            return;
        io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'void_sweep' });
        // Scatter everyone shortly after the sweep peaks.
        seq.push(setTimeout(() => {
            const r3 = _backrooms.get(instanceId);
            if (!r3 || r3.size === 0)
                return;
            const SHELTER_R2 = 5.5 * 5.5;
            for (const p of r3.values()) {
                // Standing in a shelter → spared: no teleport, just the survival cue.
                if (shelters.some(s => (p.x - s.x) * (p.x - s.x) + (p.z - s.z) * (p.z - s.z) < SHELTER_R2)) {
                    io.to(p.socketId).emit('backrooms:event', { kind: 'void_spared' });
                    continue;
                }
                const baseCx = Math.round(p.x / BACKROOMS_CELL), baseCz = Math.round(p.z / BACKROOMS_CELL);
                const ang = Math.random() * Math.PI * 2;
                const cells = 20 + Math.floor(Math.random() * 30);
                const nx = (baseCx + Math.round(Math.cos(ang) * cells)) * BACKROOMS_CELL + BACKROOMS_CELL / 2;
                const nz = (baseCz + Math.round(Math.sin(ang) * cells)) * BACKROOMS_CELL + BACKROOMS_CELL / 2;
                p.x = nx;
                p.z = nz;
                io.to(p.socketId).emit('backrooms:event', { kind: 'void_teleport', x: nx, z: nz });
            }
            // Restore normality a few seconds after the scatter.
            seq.push(setTimeout(() => {
                _backroomsVoidSeq.delete(instanceId);
                if (_backrooms.get(instanceId)?.size)
                    io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'void_end' });
            }, 4200));
        }, 3200));
    }, 20000));
}
// ── The Void Mimic ──────────────────────────────────────────────────────
function _ensureBackroomsMimic(instanceId, io) {
    if (_backroomsMimicTimers.has(instanceId))
        return;
    _scheduleBackroomsMimic(instanceId, io);
}
function _scheduleBackroomsMimic(instanceId, io) {
    const delay = 90000 + Math.floor(Math.random() * 90000);
    const timer = setTimeout(() => {
        _backroomsMimicTimers.delete(instanceId);
        const room = _backrooms.get(instanceId);
        if (!room || room.size === 0)
            return;
        // Needs ≥2 players — the mimic wears someone ELSE's face.
        if (room.size >= 2 && !_backroomsMimics.has(instanceId))
            _spawnBackroomsMimic(instanceId, io);
        _scheduleBackroomsMimic(instanceId, io);
    }, delay);
    _backroomsMimicTimers.set(instanceId, timer);
}
function _despawnBackroomsMimic(instanceId, io) {
    const m = _backroomsMimics.get(instanceId);
    if (!m)
        return;
    clearInterval(m.tick);
    _backroomsMimics.delete(instanceId);
    io.to(`backrooms:${instanceId}`).emit('backrooms:player-left', { socketId: m.id });
}
function _spawnBackroomsMimic(instanceId, io) {
    const room = _backrooms.get(instanceId);
    if (!room || room.size < 2)
        return;
    const seed = _backroomsMeta.get(instanceId)?.seed ?? 0;
    const players = [...room.values()];
    const victim = players[Math.floor(Math.random() * players.length)];
    const others = players.filter(p => p.socketId !== victim.socketId);
    const identity = others[Math.floor(Math.random() * others.length)] ?? victim;
    // spawn 5–7 cells from the victim in an unsealed cell
    let sx = victim.x + 30, sz = victim.z;
    for (let i = 0; i < 20; i++) {
        const ang = Math.random() * Math.PI * 2;
        const cells = 5 + Math.floor(Math.random() * 3);
        const cx = Math.floor(victim.x / BACKROOMS_CELL) + Math.round(Math.cos(ang) * cells);
        const cz = Math.floor(victim.z / BACKROOMS_CELL) + Math.round(Math.sin(ang) * cells);
        if (_brCellSealed(cx, cz, seed))
            continue;
        sx = cx * BACKROOMS_CELL + BACKROOMS_CELL / 2;
        sz = cz * BACKROOMS_CELL + BACKROOMS_CELL / 2;
        break;
    }
    const id = `mimic-${Math.random().toString(36).slice(2, 9)}`;
    io.to(`backrooms:${instanceId}`).emit('backrooms:player-joined', {
        socketId: id, name: identity.name, profileId: null, x: sx, y: 1.6, z: sz, ry: 0, fl: false,
        skin: identity.skin, shirt: identity.shirt,
    });
    const SPEED = 1.8, TICK = 0.4;
    const m = {
        id, victimId: victim.socketId, x: sx, z: sz, wx: sx, wz: sz, bornAt: Date.now(),
        tick: setInterval(() => {
            const r = _backrooms.get(instanceId);
            if (!r || r.size === 0) {
                _despawnBackroomsMimic(instanceId, io);
                return;
            }
            let victimP = r.get(m.victimId);
            if (!victimP) {
                // victim left → hunt whoever is nearest
                let best = null;
                let bd = Infinity;
                for (const p of r.values()) {
                    const d = (p.x - m.x) * (p.x - m.x) + (p.z - m.z) * (p.z - m.z);
                    if (d < bd) {
                        bd = d;
                        best = p;
                    }
                }
                if (!best) {
                    _despawnBackroomsMimic(instanceId, io);
                    return;
                }
                m.victimId = best.socketId;
                victimP = best;
            }
            if (Date.now() - m.bornAt > 100000) {
                _despawnBackroomsMimic(instanceId, io);
                return;
            }
            // Grid navigation: walk cell-to-cell through actual maze openings so it
            // looks like a real player moving, never phasing through walls.
            const dwx = m.wx - m.x, dwz = m.wz - m.z;
            const dw = Math.hypot(dwx, dwz);
            if (dw < 0.25) {
                const a = Math.floor(m.x / BACKROOMS_CELL), b = Math.floor(m.z / BACKROOMS_CELL);
                const D = BACKROOMS_WALL_DENSITY;
                const opts = [];
                const consider = (na, nb, blocked) => {
                    if (blocked)
                        return;
                    const nx = na * BACKROOMS_CELL + BACKROOMS_CELL / 2, nz = nb * BACKROOMS_CELL + BACKROOMS_CELL / 2;
                    opts.push({ x: nx, z: nz, d: (victimP.x - nx) ** 2 + (victimP.z - nz) ** 2 + Math.random() * 8 });
                };
                consider(a + 1, b, _brHash3(a + 1, b, 23 + seed) < D);
                consider(a - 1, b, _brHash3(a, b, 23 + seed) < D);
                consider(a, b + 1, _brHash3(a, b + 1, 11 + seed) < D);
                consider(a, b - 1, _brHash3(a, b, 11 + seed) < D);
                if (opts.length) {
                    opts.sort((q, w) => q.d - w.d);
                    m.wx = opts[0].x;
                    m.wz = opts[0].z;
                }
            }
            else {
                const step = Math.min(dw, SPEED * TICK);
                m.x += dwx / dw * step;
                m.z += dwz / dw * step;
            }
            const ry = Math.atan2(-(victimP.x - m.x), -(victimP.z - m.z));
            io.to(`backrooms:${instanceId}`).emit('backrooms:player-moved', { socketId: m.id, x: m.x, y: 1.6, z: m.z, ry, fl: false });
            // Strike anyone who lets it get close (after a 6s grace so it can't
            // spawn-kill), then reveal and vanish.
            if (Date.now() - m.bornAt > 6000) {
                for (const p of r.values()) {
                    const d2 = (p.x - m.x) * (p.x - m.x) + (p.z - m.z) * (p.z - m.z);
                    if (d2 >= 1.6 * 1.6)
                        continue;
                    const bx = Math.round(p.x / BACKROOMS_CELL), bz = Math.round(p.z / BACKROOMS_CELL);
                    const ang = Math.random() * Math.PI * 2;
                    const cells = 20 + Math.floor(Math.random() * 30);
                    const nx = (bx + Math.round(Math.cos(ang) * cells)) * BACKROOMS_CELL + BACKROOMS_CELL / 2;
                    const nz = (bz + Math.round(Math.sin(ang) * cells)) * BACKROOMS_CELL + BACKROOMS_CELL / 2;
                    p.x = nx;
                    p.z = nz;
                    io.to(p.socketId).emit('backrooms:event', { kind: 'mimic_kill', x: nx, z: nz });
                    io.to(`backrooms:${instanceId}`).emit('backrooms:event', { kind: 'mimic_reveal', x: m.x, z: m.z });
                    _despawnBackroomsMimic(instanceId, io);
                    return;
                }
            }
        }, TICK * 1000),
    };
    _backroomsMimics.set(instanceId, m);
}
const SPACE_FURNITURE_KINDS = new Set([
    'sofa', 'chair', 'plant', 'lamp', 'bar', 'billiard', 'arcade', 'speaker',
    'piano', 'disco', 'art', 'candle', 'chess', 'fountain', 'statue', 'rug',
    'jukebox', 'neon_heart',
]);
const SPACE_FURNITURE_MAX = 40;
const _spaceFurniture = new Map(); // spaceId → items (cache)
const _spaceFurnitureLoaded = new Set(); // spaceIds already loaded from DB
const _spaceFurnitureSaveTimer = new Map(); // debounced persistence
async function _loadSpaceFurniture(spaceId) {
    if (_spaceFurnitureLoaded.has(spaceId))
        return _spaceFurniture.get(spaceId) ?? [];
    _spaceFurnitureLoaded.add(spaceId);
    try {
        const [row] = await sql `SELECT items FROM space_furniture WHERE space_id = ${spaceId}`;
        const items = row?.items ? JSON.parse(row.items) : [];
        _spaceFurniture.set(spaceId, Array.isArray(items) ? items.slice(0, SPACE_FURNITURE_MAX) : []);
    }
    catch {
        _spaceFurniture.set(spaceId, []);
    }
    return _spaceFurniture.get(spaceId) ?? [];
}
function _saveSpaceFurniture(spaceId) {
    const t = _spaceFurnitureSaveTimer.get(spaceId);
    if (t)
        clearTimeout(t);
    _spaceFurnitureSaveTimer.set(spaceId, setTimeout(() => {
        _spaceFurnitureSaveTimer.delete(spaceId);
        const items = JSON.stringify(_spaceFurniture.get(spaceId) ?? []);
        sql `
      INSERT INTO space_furniture (space_id, items, updated_at)
      VALUES (${spaceId}, ${items}, ${Date.now()})
      ON CONFLICT (space_id) DO UPDATE SET items = ${items}, updated_at = ${Date.now()}
    `.catch(() => { });
    }, 800));
}
/** Editing rights: owned spaces → the owner; ownerless lounges (main/clan) → staff. */
function _canEditSpace(meta, profileId, isStaff) {
    if (meta.ownerId)
        return meta.ownerId === profileId;
    return isStaff;
}
const SPACE_THEMES = ['void', 'neon', 'cyber', 'sunset', 'mono', 'blood', 'gold'];
const SPACE_LAYOUTS = ['lounge', 'home', 'penthouse', 'beach'];
const SPACE_ICONS = ['🌌', '🎮', '🎬', '🎧', '🔥', '💎', '🛸', '🌃', '⚡', '🃏', '👾', '🎲'];
function _genSpaceCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no ambiguous 0/O/1/I
    const pick = (n) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    let code = '';
    do {
        code = `${pick(4)}-${pick(4)}`;
    } while ([..._spaceMeta.values()].some(m => m.code === code));
    return code;
}
function _findSpaceByCode(code) {
    const norm = code.trim().toUpperCase().replace(/\s/g, '');
    for (const m of _spaceMeta.values()) {
        if (m.code.toUpperCase() === norm || m.id.toUpperCase() === norm)
            return m;
    }
    return null;
}
function _spaceOnlineCount(spaceId) {
    return _spaces.get(spaceId)?.size ?? 0;
}
function _spaceOfSocket(socketId) {
    for (const [spaceId, room] of _spaces)
        if (room.has(socketId))
            return spaceId;
    return null;
}
function _canControlTv(spaceId, profileId) {
    const meta = _spaceMeta.get(spaceId);
    if (!meta)
        return false;
    // Owned spaces: only the owner. Ownerless public lounges (main): anyone present.
    return !meta.ownerId || meta.ownerId === profileId;
}
function _publicSpaceMeta(m, online) {
    return {
        id: m.id, name: m.name, icon: m.icon, theme: m.theme, layout: m.layout,
        maxPlayers: m.maxPlayers, isPublic: m.isPublic,
        ownerName: m.ownerName, code: m.code, online, persistent: m.persistent,
    };
}
// Lazily seed a persistent, members-only lounge space for a clan.
function _ensureClanSpace(clanId, clanName) {
    const id = `clan_${clanId}`;
    let meta = _spaceMeta.get(id);
    if (!meta) {
        meta = {
            id, name: `${clanName} Lounge`, icon: '⚔', theme: 'void', layout: 'penthouse',
            maxPlayers: 30, isPublic: false, ownerId: null, ownerName: clanName,
            code: _genSpaceCode(), createdAt: Date.now(), persistent: true,
        };
        _spaceMeta.set(id, meta);
    }
    return meta;
}
// Does this player own a given purchasable space theme? ('void' is always free.)
async function _ownsSpaceTheme(profileId, theme) {
    if (theme === 'void')
        return true;
    if (!profileId)
        return false;
    try {
        const c = await getCosmetics(profileId);
        return c.unlockedItems.includes(`sp_theme_${theme}`);
    }
    catch {
        return false;
    }
}
function _leaveSpace(sid, io) {
    for (const [spaceId, room] of _spaces) {
        if (room.has(sid)) {
            const pid = room.get(sid)?.profileId;
            if (pid)
                clearLoungePresence(pid);
            // Mid-duel exit → the opponent wins by forfeit.
            const opp = _duelOpponent.get(sid);
            if (opp) {
                const oppP = room.get(opp);
                const meP = room.get(sid);
                if (oppP) {
                    oppP.hp = SPACE_MAX_HP;
                    io.to(`space:${spaceId}`).emit('space:duel_end', { winnerName: oppP.name, loserName: meP?.name ?? '?', forfeit: true });
                }
            }
            _clearDuel(sid);
            _clearRps(sid);
            _clearTod(sid);
            room.delete(sid);
            io.to(`space:${spaceId}`).emit('space:player-left', { socketId: sid });
            if (room.size === 0) {
                _spaces.delete(spaceId);
                _spaceDJ.delete(spaceId);
                _spaceTV.delete(spaceId);
                // Tear down user-created spaces when empty; keep seeded lounges alive.
                const meta = _spaceMeta.get(spaceId);
                if (meta && !meta.persistent)
                    _spaceMeta.delete(spaceId);
            }
            return;
        }
    }
}
function _leaveSpaceVoice(sid, io) {
    for (const [spaceId, voices] of _spaceVoice) {
        if (voices.has(sid)) {
            voices.delete(sid);
            io.to(`space:${spaceId}`).emit('space:voice-peer-left', { socketId: sid });
            if (voices.size === 0)
                _spaceVoice.delete(spaceId);
            return;
        }
    }
}
function clearLobbyGrace(playerId) {
    const entry = lobbyGraceTimers.get(playerId);
    if (entry) {
        clearTimeout(entry.timer);
        lobbyGraceTimers.delete(playerId);
    }
}
// ── Role-specific death messages ──────────────────────────────────────
const NIGHT_DEATH = {
    sheriff: 'The badge falls silent. The town lost its protector.',
    doctor: 'The healer is gone. No one is safe tonight.',
    bodyguard: 'The guardian fell in the line of duty.',
    don: 'The Don has fallen — but who will take the throne?',
    cult_leader: 'The Cult Leader is dead. The cult crumbles.',
    veteran: 'The Veteran fought to the last.',
    mayor: 'The Mayor is gone. The town is leaderless.',
    vigilante: 'The Vigilante fires no more.',
    spy: "The Spy's final report goes unread.",
    escort: 'The Escort danced her last.',
    tracker: "The Tracker's trail goes cold.",
    arsonist: 'The Arsonist burns out.',
    yakuza: 'The Yakuza enforcer falls. The clan is weakened.',
    shogun: 'A hidden blade is revealed too late.',
    werewolf: 'The beast is slain before the full moon rises again.',
    santa: '🎅 სანტა დაეცა. საჩუქრები აღარ იქნება.',
};
const VOTE_DEATH = {
    jester: '🃏 The Jester laughs from beyond the grave.',
    sheriff: '⚖️ The town voted out one of their own. The badge was real.',
    doctor: '⚖️ The healer is exiled. The town will regret this.',
    mafia: '⚖️ Justice is served. A killer leaves the shadows.',
    don: '⚖️ The Godfather is dethroned by his own people.',
    cult_leader: '⚖️ The Cult Leader is exposed and cast out.',
    maniac: '⚖️ The Maniac smiles. You voted out a madman.',
    arsonist: '⚖️ The Arsonist is extinguished.',
    yakuza: '⚖️ The Yakuza enforcer is unmasked and cast out.',
    shogun: '⚖️ A hidden ally is exposed. The Yakuza loses its shadow.',
    vampire: '🧛 A stake through the heart. The Vampire hunts no more.',
    werewolf: '🐺 A silver bullet. The Werewolf will not see another full moon.',
    santa: '🎅 ქალაქმა სანტა გარიცხა. ამ წელს საჩუქრების გარეშე დავრჩით.',
};
function nightDeathMsg(name, role, lastWill) {
    const flavour = role ? NIGHT_DEATH[role] : null;
    let msg = flavour
        ? `Dawn breaks. ${name} was found dead.\n${flavour}`
        : `Dawn breaks. ${name} was found dead.`;
    if (lastWill)
        msg += `\n📜 Last Will: "${lastWill}"`;
    return msg;
}
function voteDeathMsg(name, role, lastWill) {
    const flavour = role ? VOTE_DEATH[role] : null;
    let msg = flavour
        ? `${name} was eliminated by vote.\n${flavour}`
        : `${name} was eliminated by vote.`;
    if (lastWill)
        msg += `\n📜 Last Will: "${lastWill}"`;
    return msg;
}
// ── Validation Schemas ────────────────────────────────────────────────
const CreateRoomSchema = z.object({
    name: z.string().min(1).max(24),
    roomName: z.string().max(30).optional().default(''),
    settings: z.record(z.unknown()).optional(),
    clanRoom: z.boolean().optional().default(false),
    incognito: z.boolean().optional().default(false),
});
const JoinRoomSchema = z.object({
    code: z.string().length(6),
    name: z.string().min(1).max(24),
    isSpectator: z.boolean().optional().default(false),
    joinMode: z.enum(['player', 'spectator', 'next_round']).optional(),
    password: z.string().max(64).optional().default(''),
    incognito: z.boolean().optional().default(false),
});
const ChatSchema = z.object({
    text: z.string().min(1).max(400),
    channel: z.enum(['room', 'mafia', 'yakuza', 'dead', 'spectator']),
});
const AuthSchema = z.object({
    uid: z.string().min(1).max(64),
    username: z.string().min(1).max(24),
    token: z.string().min(1).max(2048),
    referralCode: z.string().max(8).optional(),
});
const GuestCreateSchema = z.object({ username: z.string().min(1).max(24), referralCode: z.string().max(8).optional() });
const ReportSchema = z.object({
    targetProfileId: z.string().min(1),
    roomId: z.string().nullable(),
    reason: z.enum([
        'cheating', 'offensive_language', 'voice_abuse', 'spamming',
        'inappropriate_nickname', 'harassment', 'game_sabotage', 'bug_abuse', 'other',
        'hate_speech', 'inappropriate_chat', 'toxic_behavior',
    ]),
    details: z.string().max(500).default(''),
});
// ── Game invites ──────────────────────────────────────────────────────
/**
 * The games an invite can carry someone into, and how they are announced.
 *
 * A match code is worthless without knowing which game it opens, and this is
 * the one place that mapping lives — the client's overlay reads the same names
 * back from the invite it receives.
 */
const INVITABLE_GAMES = {
    checkers: { name: 'შაშკი', emoji: '⚪' },
    ludo: { name: 'ლუდო', emoji: '🎲' },
    lk: { name: 'ლუდო', emoji: '🎲' },
    uno: { name: 'UNO', emoji: '🎴' },
    joker: { name: 'ჯოკერი', emoji: '🃏' },
    www: { name: 'ვინ იქნება მილიონერი', emoji: '❓' },
    lies: { name: 'ტყუილების ოსტატი', emoji: '🎭' },
    spyfall: { name: 'ჯაშუში', emoji: '🕵️' },
    codenames: { name: 'Codenames', emoji: '🔤' },
    alias: { name: 'ალიასი', emoji: '🗣' },
    vor: { name: 'ვოროვსკოი ალიასი', emoji: '✯' },
    draw: { name: 'დახაზე & გამოიცანი', emoji: '🎨' },
    sxvamafia: { name: 'მაფია ჰოსტით', emoji: '🎬' },
    poker: { name: 'სოციალური პოკერი', emoji: '♠️' },
    // The two games with rooms for a few people and a voice: the code is the room's code.
    sensei: { name: 'სენსეის კუჭები', emoji: '🥟' },
    yavela: { name: 'ყაველას თავგადასავალი', emoji: '🏆' },
    toko: { name: 'თოკო და ქაშაყუნები', emoji: '🎣' },
    ice: { name: 'ყინულის ბიძგი', emoji: '🧊' },
    bx: { name: 'ბალისტიქსი', emoji: '⚽' },
    gal: { name: 'გალერეა', emoji: '🎨' },
    tel: { name: 'გატეხილი ტელეფონი', emoji: '📞' },
    auc: { name: 'მაფიის აუქციონი', emoji: '💰' },
    trust: { name: 'ნდობა თუ ღალატი', emoji: '🤝' },
    identity: { name: 'ვინ ვარ მე?', emoji: '🪪' },
    decode: { name: 'გაშიფრე', emoji: '🧩' },
    ring: { name: 'ბეჭედი', emoji: '💍' },
    mine: { name: 'ნაღმი', emoji: '💣' },
    bnk: { name: 'ბუნკერი', emoji: '☢️' },
    one: { name: 'აზაზელი', emoji: '😈' },
    gsp: { name: 'ჭორიანი სოფელი', emoji: '🗣️' },
    court: { name: 'სასამართლო', emoji: '⚖️' },
    ag: { name: 'არისტოკრატები და გლეხები', emoji: '🌾' },
    mfn: { name: 'მაფიის ღამე', emoji: '🌙' },
    guess: { name: 'გამოიცანი მოთამაშე', emoji: '🕵️' },
};
/**
 * Invites now reach strangers, which is the point — a table short of players
 * cannot wait for a friend request to be accepted. It also means anyone could
 * aim a full-screen overlay at anyone, so the same invite cannot be repeated at
 * one person, and no one can fan out faster than a person filling a lobby.
 */
const _invitesSent = new Map(); // inviter → recent timestamps
const _invitePairs = new Map(); // inviter→target → last sent
const INVITE_BURST = 20; // per minute, enough for the biggest lobby
const INVITE_PAIR_COOLDOWN = 45000;
function assertInviteAllowance(fromId, toId, context) {
    const now = Date.now();
    const recent = (_invitesSent.get(fromId) ?? []).filter(t => now - t < 60000);
    if (recent.length >= INVITE_BURST)
        throw new Error('ძალიან ბევრი მოწვევა — დაიცადე წუთი.');
    // Keyed by what is being invited TO, so re-sending the same invite is the
    // thing that waits, while "actually, come to this other game instead" is not
    // punished. The per-minute cap still bounds anyone cycling through games.
    const pair = `${fromId}>${toId}>${context}`;
    if (now - (_invitePairs.get(pair) ?? 0) < INVITE_PAIR_COOLDOWN)
        throw new Error('უკვე მიიწვიე — ცოტა მოითმინე.');
    recent.push(now);
    _invitesSent.set(fromId, recent);
    _invitePairs.set(pair, now);
    if (_invitePairs.size > 5000)
        for (const [k, t] of _invitePairs)
            if (now - t > INVITE_PAIR_COOLDOWN)
                _invitePairs.delete(k);
}
// ── Smart presence notifications ──────────────────────────────────────
// Tell a player's friends when they start something worth joining (created a
// Mafia room, entered a Lounge). Online friends get a real-time toast; offline
// friends get a push. Rate-limited per actor so it can't spam.
const _activeNotifyAt = new Map();
async function notifyFriendsActive(io, actorId, payload) {
    try {
        if (appearsOffline(actorId))
            return; // invisible owners never ping friends
        const now = Date.now();
        if (now - (_activeNotifyAt.get(actorId) ?? 0) < 5 * 60000)
            return; // ≤1 ping / 5 min
        _activeNotifyAt.set(actorId, now);
        const friendIds = await getFriendIds(actorId);
        if (!friendIds.length)
            return;
        const title = payload.kind === 'lounge' ? '🎬 Lounge' : '🎮 Mafia';
        const body = payload.kind === 'lounge'
            ? `${payload.fromName} ახლა ${payload.label}-შია`
            : `${payload.fromName}-მა შექმნა ოთახი`;
        for (const fid of friendIds) {
            const sock = findSocketByProfile(io, fid);
            if (sock)
                sock.emit('presence:friend_active', { ...payload, fromId: actorId });
            else
                sendPushToUser(fid, { title, body }).catch(() => { });
        }
    }
    catch { /* best-effort */ }
}
// ── Helpers ───────────────────────────────────────────────────────────
function broadcastRoom(io, room) {
    for (const player of room.players.values()) {
        if (player.socketId) {
            io.to(player.socketId).emit('room:update', toPublicRoom(room, player.id));
        }
    }
    // Also update queued players
    for (const player of room.nextRoundQueue) {
        if (player.socketId) {
            io.to(player.socketId).emit('room:update', toPublicRoom(room, player.id));
        }
    }
}
function broadcastQueueUpdated(io, room) {
    const nextRoundQueue = room.nextRoundQueue.map(p => ({
        id: p.id,
        socketId: p.socketId,
        name: p.name,
        avatar: p.avatar,
        avatarUrl: p.avatarUrl,
        isHost: false,
        isAlive: false,
        isConnected: p.isConnected,
        isReady: false,
        role: null,
        team: null,
        voteTarget: null,
        hasActed: false,
        seat: 0,
        profileId: p.profileId,
        isModerator: p.isModerator,
        moderatorLevel: p.moderatorLevel,
        isSpectator: true,
        isQueuedNextRound: true,
        queuePosition: p.queuePosition,
        deathType: null,
        foulCount: 0,
    }));
    io.to(room.id).emit('queue:updated', { nextRoundQueue });
    // Also to queued players
    for (const p of room.nextRoundQueue) {
        if (p.socketId)
            io.to(p.socketId).emit('queue:updated', { nextRoundQueue });
    }
}
function broadcastOnlineCount(io) {
    io.emit('online:count', { count: getOnlineCount() });
}
// ── Community Hub helpers (separate from Mafia game logic) ─────────────
async function requireOwnerLevel(profileId) {
    if (!profileId)
        throw new Error('Not authenticated.');
    const requester = await getPlayer(profileId);
    if (!requester || requester.moderatorLevel !== 'owner')
        throw new Error('Owner only.');
}
async function requireNotCommunityBanned(profileId) {
    const ban = await getActiveCommunityBan(profileId);
    if (ban)
        throw new Error(`You are banned from the Community Hub: ${ban.reason}`);
}
async function broadcastLoungeState(io, loungeId) {
    const row = await getLoungeRow(loungeId);
    if (!row)
        return;
    const { listenerCount, speakerCount } = loungeGetCounts(loungeId);
    io.emit('community:lounge_update', rowToLounge(row, listenerCount, speakerCount));
}
function handleLoungeLeave(io, socket) {
    const loungeId = socket.data.loungeId;
    if (!loungeId)
        return;
    socket.data.loungeId = null;
    socket.leave(`lounge:${loungeId}`);
    const removed = loungeLeave(socket.id);
    for (const { loungeId: lid, remaining } of removed) {
        for (const peer of remaining) {
            io.to(peer.socketId).emit('lounge:peer-left', { socketId: socket.id });
        }
        const { listenerCount, speakerCount } = loungeGetCounts(lid);
        getLoungeRow(lid).then(async (row) => {
            if (!row)
                return;
            // Auto-delete user-created lounges when the owner leaves
            if (row.kind === 'lounge' && row.owner_id === socket.data.profileId) {
                for (const m of remaining) {
                    io.to(m.socketId).emit('lounge:kicked');
                }
                try {
                    await sql `DELETE FROM community_lounges WHERE id = ${lid}`;
                }
                catch { }
                io.emit('community:lounge_removed', { loungeId: lid });
            }
            else {
                io.emit('community:lounge_update', rowToLounge(row, listenerCount, speakerCount));
            }
        });
    }
}
function startPhaseTimer(io, room) {
    timerService.stop(room.id);
    if (!room.timer || room.timer <= 0)
        return;
    timerService.start(room.id, room.timer, (remaining) => {
        room.timer = remaining;
        io.to(room.id).emit('room:timer', remaining);
    }, async () => {
        if (room.phase === 'don_check')
            broadcastSystemMsg(io, room, 'Don has completed the night check. Mafia selecting target...');
        await finishPhase(io, room);
    });
}
/**
 * The one way out of a phase, whoever ends it (the clock, the last player to
 * act, a skip): resolve it, advance, tell everyone what they may know, restart
 * the clock. The part up to the first await runs in one go, so two triggers
 * cannot both advance the same phase.
 */
async function finishPhase(io, room) {
    if (room.phase === 'lobby' || room.phase === 'game_over')
        return;
    timerService.stop(room.id);
    cancelNightEnd(room.id);
    room.timer = 0;
    room.isPaused = false;
    const from = room.phase;
    if (from === 'voting' || from === 'revote')
        announceVoteResult(io, room);
    const deTally = from === 'double_elim_vote' ? doubleElimView(room) : null;
    // Before advancing: the answer depends on tonight's moon and fog.
    if (from === 'night')
        deliverInvestigations(io, room, true);
    advancePhase(room);
    const nextPhase = room.phase;
    // ── Replay: record phase change ──────────────────────────────────
    if (nextPhase !== 'game_over') {
        recordEvent(room.id, { t: Date.now() - room.startedAt, type: 'phase_change', data: { phase: nextPhase, round: room.day } });
    }
    // Don-mode night resolves after the Sheriff's check (or after mafia_kill when
    // there is no living Sheriff to skip through). Only announce once resolved.
    if (from === 'night' || from === 'sheriff_check' || (from === 'mafia_kill' && nextPhase !== 'sheriff_check')) {
        announceNightResult(io, room);
        notifySpies(io, room);
        notifyTrackers(io, room);
        notifyCultConversions(io, room);
        notifyRoleblocked(io, room);
    }
    if (from === 'speech' && nextPhase !== 'speech')
        announceSpeechEnd(io, room, nextPhase);
    if (deTally) {
        broadcastSystemMsg(io, room, deTally.yes > deTally.no
            ? '⚖️ გადაწყვეტილება: ორივე მოთამაშე გაძევებულია.'
            : '⚖️ გადაწყვეტილება: ორივე მოთამაშე რჩება.');
    }
    if (nextPhase === 'don_check') {
        // Send private notification to Don only
        for (const p of room.players.values()) {
            if (p.role === 'don' && p.socketId && p.isAlive) {
                io.to(p.socketId).emit('game:notification', { title: '🌙 Don Check', body: 'Choose a player to check for Sheriff role.' });
            }
        }
    }
    if (nextPhase === 'mafia_kill') {
        for (const p of room.players.values()) {
            if (p.team === 'mafia' && p.socketId && p.isAlive) {
                io.to(p.socketId).emit('game:notification', { title: '🔫 Mafia Selection', body: 'All mafia must choose the same target to kill.' });
            }
        }
    }
    if (nextPhase === 'sheriff_check') {
        for (const p of room.players.values()) {
            if (p.role === 'sheriff' && p.socketId && p.isAlive) {
                io.to(p.socketId).emit('game:notification', { title: '🔎 Sheriff Check', body: 'Choose a player to investigate.' });
            }
        }
    }
    if (nextPhase === 'night') {
        io.to(room.id).emit('game:notification', { title: 'Night Falls', body: 'Perform your night action.' });
        // Push offline players
        for (const p of room.players.values()) {
            if (!p.socketId && p.profileId && p.isAlive && !p.isSpectator) {
                sendPushToUser(p.profileId, { title: '🌙 Night Falls', body: 'Return to the game — night action awaits.' }).catch(() => { });
            }
        }
    }
    if (nextPhase === 'voting') {
        // Push offline players
        for (const p of room.players.values()) {
            if (!p.socketId && p.profileId && p.isAlive && !p.isSpectator) {
                sendPushToUser(p.profileId, { title: '⚖️ Voting Has Begun', body: 'Cast your vote now!' }).catch(() => { });
            }
        }
    }
    // Notify the next speaker if they're offline
    if (nextPhase === 'speech' && room.speechOrder) {
        const speakerId = room.speechOrder[room.currentSpeakerIdx ?? 0];
        const speaker = speakerId ? room.players.get(speakerId) : null;
        if (speaker && !speaker.socketId && speaker.profileId) {
            sendPushToUser(speaker.profileId, { title: '🎙️ Your Turn to Speak', body: 'Come back — it is your turn!' }).catch(() => { });
        }
    }
    if (from === 'sheriff_check')
        broadcastSystemMsg(io, room, '🔎 შერიფის ჯერი დასრულდა.');
    if (nextPhase === 'game_over' && room.drawReason === 'quiet') {
        broadcastSystemMsg(io, room, '🤝 ფრე: სამი დღე-ღამე ზედიზედ არავინ დაღუპულა. თამაში დასრულდა.');
    }
    else if (room.quietMark?.quiet === QUIET_CYCLES_DRAW - 1 && (nextPhase === 'night' || nextPhase === 'don_check' || (nextPhase === 'mafia_kill' && from !== 'don_check'))) {
        broadcastSystemMsg(io, room, '⚠️ ორი დღე-ღამე არავინ დაღუპულა. კიდევ ერთი ასეთი და თამაში ფრედ დასრულდება.');
    }
    announceActiveEvent(io, room);
    if (nextPhase === 'game_over')
        await emitGameOver(io, room);
    broadcastRoom(io, room);
    enforceVoicePhaseRules(io, room);
    if (room.phase !== 'game_over')
        startPhaseTimer(io, room);
}
// ── Early end of the night ────────────────────────────────────────────
// A short, uneven pause before the night closes, so the exact moment does not
// say who tapped last; a longer one when it is a disconnect that completes the
// night, which also gives the player time to come back.
const NIGHT_END_MS = 1500;
const NIGHT_END_DISCONNECT_MS = 8000;
const nightEndTimers = new Map();
function cancelNightEnd(roomId) {
    const pending = nightEndTimers.get(roomId);
    if (pending) {
        clearTimeout(pending.timer);
        nightEndTimers.delete(roomId);
    }
}
function considerNightEnd(io, room, delayMs = NIGHT_END_MS + Math.random() * 1500) {
    if (!nightCanEndEarly(room))
        return;
    const night = room.nightActions;
    if (nightEndTimers.get(room.id)?.night === night)
        return;
    cancelNightEnd(room.id);
    const timer = setTimeout(() => {
        nightEndTimers.delete(room.id);
        // Stale after a restart or a new night; void if someone came back and has not moved.
        if (getRoom(room.id) !== room || room.nightActions !== night || !nightCanEndEarly(room))
            return;
        finishPhase(io, room).catch(e => console.error('[night end]', e));
    }, delayMs);
    nightEndTimers.set(room.id, { night, timer });
}
/** Send the sheriff's answers that are due. */
function deliverInvestigations(io, room, nightOver = false) {
    for (const { actorId, result } of takeInvestigations(room, nightOver)) {
        const actor = room.players.get(actorId);
        if (actor?.socketId)
            io.to(actor.socketId).emit('game:investigation', result);
    }
}
/** Everyone who may vote has voted: no need to wait for the clock. */
function allVotesIn(room) {
    if (room.phase !== 'voting' && room.phase !== 'revote')
        return false;
    const eligible = [...room.players.values()].filter(p => p.isAlive && !p.isSpectator && !p.isQueuedNextRound);
    return eligible.length > 0 && eligible.every(p => room.votes.has(p.id));
}
/** Start a game that startGame() accepts: roles out, aliases on, clock running. */
async function launchGame(io, room) {
    startGame(room);
    gameStarts(room);
    room.startedAt = Date.now();
    setPhase(room, 'role_reveal');
    // Anonymous perk: give each opted-in active player a stable alias for
    // this game. Seed = player id + game start, so the alias is consistent
    // all game but leaks nothing. Resolved before any state is broadcast.
    for (const player of room.players.values()) {
        // An incognito player is already masked and STAYS masked — clearing
        // the alias here would unmask them the instant the game began, which
        // is the one moment everyone is looking at the list.
        if (player.incognito)
            continue;
        player.anonAlias = null;
        if (player.isSpectator || !player.role || !player.profileId)
            continue;
        try {
            if (await resolveAnon(player.profileId)) {
                player.anonAlias = aliasFor(`${player.id}:${room.startedAt}`);
            }
        }
        catch { /* non-fatal */ }
    }
    // ── Replay: start recording ──────────────────────────────────
    startReplay(room.id, room.code, room.startedAt);
    const activePlayers = [...room.players.values()].filter(p => !p.isSpectator);
    recordEvent(room.id, { t: 0, type: 'game_start', data: { playerCount: activePlayers.length } });
    for (const player of room.players.values()) {
        if (player.socketId && player.role) {
            io.to(player.socketId).emit('game:role', { role: getRole(player.role) });
            io.to(player.socketId).emit('game:notification', {
                title: 'Game Started!',
                body: `Your role: ${player.role}`,
            });
        }
        // Push to everyone with a profile (catches background/lock-screen players)
        if (player.profileId && player.role) {
            sendPushToUser(player.profileId, {
                title: '🎮 Game Started!',
                body: player.socketId
                    ? `Your role: ${player.role}. The game is on!`
                    : `Your role: ${player.role}. Get back in!`,
            }).catch(() => { });
        }
    }
    broadcastSystemMsg(io, room, 'The game has begun. Roles are being revealed…');
    notifyYakuzaAllies(io, room);
    broadcastRoom(io, room);
    enforceVoicePhaseRules(io, room);
    startPhaseTimer(io, room);
}
function broadcastSystemMsg(io, room, text) {
    const msg = createSystemMessage(text);
    addMessage(room, msg);
    io.to(room.id).emit('chat:new', msg);
}
function announceActiveEvent(io, room) {
    if (!room.activeEvent)
        return;
    const { icon, label, description } = room.activeEvent;
    broadcastSystemMsg(io, room, `${icon} ${label} — ${description}`);
    io.to(room.id).emit('game:notification', { title: label, body: description });
}
function getPlayerOrError(socket, room) {
    const player = getPlayerBySocket(room, socket.id);
    if (!player)
        throw new Error('Player not found in room.');
    return player;
}
function getRoomFromSocket(socket) {
    const roomId = socket.data.roomId;
    if (!roomId)
        throw new Error('You are not in a room.');
    const room = getRoom(roomId);
    if (!room)
        throw new Error('Room not found.');
    return room;
}
async function emitGameOver(io, room) {
    const result = buildGameOverResult(room);
    // A private (closed) room pays nothing: no history or stats, no XP, ranking, achievements, frames or clan points.
    const counts = countsForRewards(room);
    // Record persistent game history
    if (counts) {
        try {
            await recordGame(room);
        }
        catch { /* non-fatal */ }
    }
    // Release all voice mutes and reset voice state so players can freely talk after the game
    io.to(room.id).emit('voice:force-unmute');
    io.to(room.id).emit('voice:reset');
    // Emit spec:game_over with role reveals to spectators (safe — game is over)
    const roleReveals = {};
    for (const [pid, info] of Object.entries(result.allRoles)) {
        roleReveals[pid] = info.role;
    }
    io.to(`spec:${room.id}`).emit('spec:game_over', { roleReveals });
    // Send game:notification push event
    const decided = room.winner && room.winner !== 'draw' ? room.winner : null;
    io.to(room.id).emit('game:notification', {
        title: 'Game Over',
        body: room.winner === 'draw' ? 'ფრე!' : room.winner ? `${room.winner.charAt(0).toUpperCase() + room.winner.slice(1)} wins!` : 'Game ended.',
    });
    // The King ranking (mafia XP stays the award below). Its history is game_players, so it is not logged twice.
    if (counts && decided && room.startedAt && Date.now() - room.startedAt >= 60000) {
        void finishTable({
            key: `mafia:${room.code}:${room.startedAt}`, game: 'mafia', team: true, log: false,
            seats: [...room.players.values()].filter(p => !p.isSpectator && p.role)
                .map(p => ({ userId: p.profileId ?? p.id, won: isWinner(room, p), bot: /^bot_/.test(p.profileId ?? p.id) })),
        }).catch(e => console.warn('[mafia] not ranked:', e?.message ?? e));
    }
    for (const p of room.players.values()) {
        if (p.socketId)
            io.to(p.socketId).emit('game:over', result);
        else if (p.profileId && !p.isSpectator) {
            const won = isWinner(room, p);
            sendPushToUser(p.profileId, {
                title: won ? '🏆 You Won!' : '💀 Game Over',
                body: decided ? `${decided.charAt(0).toUpperCase() + decided.slice(1)} wins the game!` : 'The game has ended.',
            }).catch(() => { });
        }
        // Only participants who actually played (got a role) earn stats/XP —
        // spectators and players promoted from the queue at game over must not
        // receive a win/loss record for a game they never played.
        if (counts && p.profileId && room.winner && p.role) {
            const won = isWinner(room, p);
            if (decided)
                await addGameResult(p.profileId, won);
            // Award XP — not to somebody who walked out on the first day, alive, and never came back.
            if (p.isConnected || (p.quitDay ?? Infinity) > 1)
                try {
                    const roundsAlive = Math.min(room.day, 10);
                    let xpAmount = won ? 150 : 50;
                    xpAmount += Math.min(roundsAlive * 5, 50);
                    // Check daily quests (3 simultaneous)
                    const { totalBonus, anyCompleted } = await checkAndAwardChallenges(p.profileId, won, p.role, room.day, p.team);
                    const challengeCompleted = anyCompleted;
                    const challengeBonus = totalBonus;
                    xpAmount += challengeBonus;
                    // XP Booster perk: double this game's level-XP if the player has boost
                    // games left. Consumed exactly once here — the single level-XP award
                    // site — so one game burns one boost. (Elo/season rating is untouched:
                    // this is account level-XP only, so the ranked ladder stays fair.)
                    let xpBoosted = false;
                    if (earnsXp(p.profileId)) {
                        try {
                            xpBoosted = await consumeXpBoost(p.profileId);
                        }
                        catch { /* non-fatal */ }
                    }
                    if (xpBoosted)
                        xpAmount *= 2;
                    const xpResult = await award({
                        userId: p.profileId, source: 'mafia', amount: xpAmount,
                        reason: xpBoosted ? 'game+boost' : 'game',
                    });
                    if (p.socketId && xpResult.awarded) {
                        io.to(p.socketId).emit('xp:gained', {
                            amount: xpAmount,
                            newXP: xpResult.newXP,
                            newLevel: xpResult.newLevel,
                            leveledUp: xpResult.leveledUp,
                            challengeCompleted,
                            challengeBonus,
                            xpBoosted,
                        });
                    }
                    // Pet XP from game completion
                    try {
                        const petXpAmount = won ? 15 : 5;
                        const petResult = await addPetXp(p.profileId, petXpAmount);
                        if (p.socketId) {
                            io.to(p.socketId).emit('pet:xp_gained', { amount: petXpAmount, ...petResult.data, leveled: petResult.leveled });
                        }
                    }
                    catch { /* non-fatal */ }
                }
                catch { /* non-fatal */ }
            // Halloween: finishing a game this season unlocks the frame, once.
            // Announced through the achievement toast, together with any real
            // achievements — two separate emits would have the second replace the first.
            let seasonal = [];
            if (isMafiaHalloween()) {
                try {
                    if (await grantCosmeticItem(p.profileId, HALLOWEEN_FRAME_ID)) {
                        seasonal = [{
                                key: HALLOWEEN_FRAME_ID, name: 'ჰელოუინის ჩარჩო 🎃', icon: '🎃', rarity: 'epic',
                                description: 'პროფილის ჩარჩო — ჰელოუინი 2026. ჩაიცვი პროფილის კოსმეტიკაში.',
                            }];
                    }
                }
                catch { /* non-fatal */ }
            }
            // New Year: finishing a game this season unlocks the frame, once.
            if (isMafiaNewYear()) {
                try {
                    if (await grantCosmeticItem(p.profileId, NEWYEAR_FRAME_ID)) {
                        seasonal.push({
                            key: NEWYEAR_FRAME_ID, name: 'საახალწლო ჩარჩო 🎄', icon: '🎄', rarity: 'epic',
                            description: 'პროფილის ჩარჩო — ახალი წელი 2027. ჩაიცვი პროფილის კოსმეტიკაში.',
                        });
                    }
                }
                catch { /* non-fatal */ }
            }
            // Check and award achievements
            try {
                const newKeys = await checkAchievements(room, p.id);
                const allAchs = newKeys.length > 0 ? await getPlayerAchievements(p.profileId) : [];
                const earned = [...allAchs.filter(a => newKeys.includes(a.key)), ...seasonal];
                if (earned.length > 0 && p.socketId) {
                    io.to(p.socketId).emit('achievement:earned', { achievements: earned });
                }
            }
            catch {
                if (seasonal.length && p.socketId)
                    io.to(p.socketId).emit('achievement:earned', { achievements: seasonal });
            }
        }
    }
    // Ranked ELO update
    if (counts && room.settings.ranked && decided) {
        try {
            const winnerPlayers = [...room.players.values()].filter(p => !p.isSpectator && p.role && isWinner(room, p) && p.profileId);
            const loserPlayers = [...room.players.values()].filter(p => !p.isSpectator && p.role && !isWinner(room, p) && p.profileId);
            const winnerIds = winnerPlayers.map(p => p.profileId);
            const loserIds = loserPlayers.map(p => p.profileId);
            const roleMap = {};
            for (const p of room.players.values()) {
                if (p.profileId && p.role)
                    roleMap[p.profileId] = p.role;
            }
            const eloResults = await updateRatingsAfterGame(winnerIds, loserIds, room.id, decided, roleMap);
            for (const [profileId, res] of eloResults) {
                const ratingRow = await getPlayerRating(profileId);
                const tier = ratingRow ? getRankTier(ratingRow.elo, ratingRow.isPlaced) : 'unranked';
                const playerSock = findSocketByProfile(io, profileId);
                if (playerSock) {
                    playerSock.emit('rated:elo_update', { eloChange: res.change, newElo: res.after, tier });
                }
            }
        }
        catch { /* non-fatal */ }
    }
    // ── Clan League scoring ───────────────────────────────────────────────
    // Every clan member who actually played earns points for their clan, whoever
    // else was in the room. Unlike clan wars this needs no clan-vs-clan lobby,
    // which is why it scores the games people really play.
    if (counts && decided) {
        try {
            const played = [...room.players.values()].filter(p => !p.isSpectator && p.role && p.profileId);
            for (const p of played) {
                const membership = await getClanMembershipByPlayer(p.profileId).catch(() => null);
                if (!membership)
                    continue;
                await recordLeagueGame({
                    playerId: p.profileId,
                    clanId: membership.id,
                    won: isWinner(room, p),
                    ranked: !!room.settings.ranked,
                }).catch(() => { });
            }
        }
        catch { /* non-fatal */ }
    }
    // ── Clan War game recording ───────────────────────────────────────────
    // If this room belongs to a clan and there's a winner, try to record the result
    // in any active war between the hosting clan and the opponent clan.
    if (counts && room.clanId && decided) {
        try {
            // Collect profile IDs of players on the winning team
            const winningProfileIds = [...room.players.values()]
                .filter(p => !p.isSpectator && isWinner(room, p) && p.profileId)
                .map(p => p.profileId);
            // Find which clans those winners belong to (including the room's own clan)
            const winnerClanIds = new Set();
            for (const pid of winningProfileIds) {
                const membership = await getClanMembershipByPlayer(pid).catch(() => null);
                if (membership)
                    winnerClanIds.add(membership.id);
            }
            // Only count the win if ALL winners are from one distinct clan
            if (winnerClanIds.size === 1) {
                const winnerClanId = [...winnerClanIds][0];
                // Find the other clan: gather all loser profile IDs
                const loserProfileIds = [...room.players.values()]
                    .filter(p => !p.isSpectator && !isWinner(room, p) && p.profileId)
                    .map(p => p.profileId);
                const loserClanIds = new Set();
                for (const pid of loserProfileIds) {
                    const membership = await getClanMembershipByPlayer(pid).catch(() => null);
                    if (membership)
                        loserClanIds.add(membership.id);
                }
                if (loserClanIds.size === 1) {
                    const loserClanId = [...loserClanIds][0];
                    const updatedWar = await recordWarGame(room.id, winnerClanId, loserClanId).catch(() => null);
                    if (updatedWar) {
                        // Notify members of both clans
                        const eventName = updatedWar.status === 'completed' ? 'clan:war_ended' : 'clan:war_started';
                        for (const [, sock] of io.sockets.sockets) {
                            const sid = sock.data.profileId;
                            if (!sid)
                                continue;
                            const m = await getClanMembershipByPlayer(sid).catch(() => null);
                            if (m && (m.id === updatedWar.challengerClanId || m.id === updatedWar.defenderClanId)) {
                                sock.emit(eventName, { war: updatedWar });
                            }
                        }
                    }
                }
            }
        }
        catch { /* non-fatal — war recording never breaks game flow */ }
    }
    // Resolve spectator predictions
    if (room.winner) {
        try {
            const preds = await sql `
        SELECT id, player_id, predicted FROM spectator_predictions
        WHERE room_id = ${room.id} AND correct IS NULL
      `;
            for (const pred of preds) {
                const correct = pred.predicted === room.winner ? 1 : 0;
                const xpEarned = counts && correct ? 50 : 0;
                await sql `
          UPDATE spectator_predictions SET correct = ${correct}, xp_earned = ${xpEarned}
          WHERE id = ${pred.id}
        `;
                if (xpEarned > 0 && pred.player_id) {
                    // A prediction is its own source: it is watching, not playing.
                    await award({ userId: pred.player_id, source: 'predict', amount: xpEarned, reason: 'correct' });
                }
                const spectator = [...room.players.values()].find(p => p.profileId === pred.player_id);
                if (spectator?.socketId) {
                    io.to(spectator.socketId).emit('prediction:result', { correct: correct === 1, xpGained: xpEarned, winningTeam: room.winner });
                }
            }
        }
        catch { /* non-fatal */ }
    }
    // ── Replay: save to DB ──────────────────────────────────────────────
    try {
        const endedAt = Date.now();
        recordEvent(room.id, { t: endedAt - room.startedAt, type: 'game_end', data: { winner: room.winner ?? 'draw' } });
        const playerRoles = {};
        for (const p of room.players.values()) {
            if (!p.isSpectator && p.profileId) {
                playerRoles[p.profileId] = {
                    username: p.incognito ? shown(p) : p.name,
                    role: p.role ?? 'unknown',
                    team: p.team ?? 'unknown',
                    alive: p.isAlive,
                };
            }
        }
        await finishReplay(room.id, { winner: room.winner ?? 'draw', endedAt, playerRoles });
    }
    catch { /* non-fatal */ }
    // ── Queue payout ────────────────────────────────────────────────────
    // The game is fully recorded — NOW queued spectators drop into the player
    // pool (next free seat each), so by the time the room returns to the lobby
    // they are seated players, not stuck in the spectator list. Runs after all
    // stats/history above so they never inherit a result for a game they
    // didn't play.
    try {
        const promoted = promoteQueuedPlayers(room);
        if (promoted.length > 0) {
            broadcastSystemMsg(io, room, `${promoted.map(p => `${shown(p)} (seat ${p.seat})`).join(', ')} joined the players for the next game.`);
            broadcastQueueUpdated(io, room);
            broadcastRoom(io, room);
        }
    }
    catch { /* non-fatal */ }
}
/** Remove a player from whichever classic room they are in, log it, and tell the other moderators. Throws if they are in none. */
async function kickProfileFromAnyRoom(io, mod, modProfileId, targetProfileId, reason) {
    let foundRoom = null;
    let foundTarget = null;
    let closed = false;
    for (const room of getAllRooms()) {
        const player = getPlayerByProfile(room, targetProfileId);
        if (!player)
            continue;
        if (mod.moderatorLevel !== 'owner' && isPrivateRoom(room)) {
            closed = true;
            continue;
        }
        foundRoom = room;
        foundTarget = player;
        break;
    }
    if (closed && !foundRoom)
        throw new Error(E_PRIVATE_ROOM);
    if (!foundRoom || !foundTarget)
        throw new Error('Player is not currently in any room.');
    const priv = isPrivateRoom(foundRoom);
    if (await modEject(io, foundRoom, foundTarget.id, { reason: `Removed by moderator. Reason: ${reason}` })) {
        // out of the running game
    }
    else if (foundTarget.socketId) {
        const targetSock = io.sockets.sockets.get(foundTarget.socketId);
        if (targetSock) {
            targetSock.emit('kicked', { reason: `Removed by moderator. Reason: ${reason}` });
            handleVoiceLeave(io, foundTarget.socketId);
            handlePlayerLeave(io, targetSock, foundRoom.id, foundTarget.id);
        }
        else {
            removePlayer(foundRoom, foundTarget.id);
            if (foundRoom.players.size > 0) {
                broadcastSystemMsg(io, foundRoom, `${shown(foundTarget)} was removed by a moderator.`);
                broadcastRoom(io, foundRoom);
            }
        }
    }
    else {
        removePlayer(foundRoom, foundTarget.id);
        if (foundRoom.players.size > 0) {
            broadcastSystemMsg(io, foundRoom, `${shown(foundTarget)} was removed by a moderator.`);
            broadcastRoom(io, foundRoom);
        }
    }
    await logKick(modProfileId, mod.username, foundTarget.profileId ?? targetProfileId, foundTarget.name, foundRoom.id, reason, priv);
    notifyMods(io, 'mod_kick', `${mod.username} kicked ${foundTarget.name} from room`, foundTarget.name, priv).catch(() => { });
}
/** Nobody acts on a moderator of equal or higher level (acting on one's own account stays allowed). */
async function assertOutranks(mod, targetProfileId) {
    const target = await getPlayer(targetProfileId);
    if (target?.moderatorLevel && target.id !== mod.id && rankOf(target.moderatorLevel) >= rankOf(mod.moderatorLevel)) {
        throw new Error('Cannot act on a moderator of equal or higher rank.');
    }
}
/** A staff level given or taken away (owner only) is a moderation action: it belongs in the log. */
async function logRoleChange(ownerId, ownerName, target, level) {
    if ((target.moderatorLevel ?? null) === level)
        return;
    await addModLog('role_change', ownerId, ownerName, target.id, target.username, null, `${target.moderatorLevel ?? 'none'} -> ${level ?? 'none'}`).catch(() => { });
}
/** Closed rooms are the owner's alone: every staff action on one is refused to anybody else. */
function assertRoomOpenTo(mod, room) {
    if (mod.moderatorLevel !== 'owner' && isPrivateRoom(room))
        throw new Error(E_PRIVATE_ROOM);
}
/** `ownerOnly`: the notice names a closed room or the people in it. */
async function notifyMods(io, type, message, targetName, ownerOnly = false) {
    const socketsWithProfile = [];
    for (const [, sock] of io.sockets.sockets) {
        const profileId = sock.data.profileId;
        if (profileId)
            socketsWithProfile.push({ sock, profileId });
    }
    await Promise.all(socketsWithProfile.map(async ({ sock, profileId }) => {
        try {
            const profile = await getPlayer(profileId);
            if (profile?.isModerator && (!ownerOnly || profile.moderatorLevel === 'owner'))
                sock.emit('mod:notification', { type, message, targetName });
        }
        catch { /* ignore per-socket errors */ }
    }));
}
function announceSpeechEnd(io, room, nextPhase) {
    if (nextPhase === 'voting') {
        const names = room.tribunalCandidates
            .map(id => { const p = room.players.get(id); return p ? shown(p) : '?'; })
            .join(', ');
        broadcastSystemMsg(io, room, `⚖️ Tribunal begins — nominated: ${names}.`);
    }
    else if (nextPhase === 'night') {
        broadcastSystemMsg(io, room, 'No one was nominated. Night begins.');
    }
}
function announceNightResult(io, room) {
    const result = { killed: room.killedLastNight, saved: room.savedLastNight };
    io.to(room.id).emit('game:night_result', result);
    // Notify Mafia privately if they had votes but couldn't reach consensus
    const mafiaVoteCount = [...room.nightActions.values()]
        .filter(a => a.role === 'mafia' || a.role === 'don').length;
    if (mafiaVoteCount > 0 && room.mafiaKillTarget === null) {
        const msg = createSystemMessage("Your team couldn't agree on a target. No kill happened.", 'mafia');
        addMessage(room, msg);
    }
    // Night summary card (aggregate stats for all players)
    const summary = {
        day: room.day,
        saved: room.savedLastNight,
        eliminated: room.killedLastNight.map(k => {
            const p = room.players.get(k.id);
            return { name: k.name, role: p?.role ?? null };
        }),
    };
    io.to(room.id).emit('game:night_summary', summary);
    if (room.killedLastNight.length > 0) {
        for (const killed of room.killedLastNight) {
            const p = room.players.get(killed.id);
            broadcastSystemMsg(io, room, nightDeathMsg(killed.name, p?.role ?? null, killed.lastWill));
            if (p?.socketId && killed.id !== room.deathSpeakerId) {
                io.to(p.socketId).emit('voice:force-mute', { reason: 'You were eliminated.' });
            }
            if (!p?.socketId && p?.profileId) {
                sendPushToUser(p.profileId, { title: '💀 You Were Eliminated', body: 'Come back to watch the rest of the game.' }).catch(() => { });
            }
            // ── Replay: record death ─────────────────────────────────────────
            recordEvent(room.id, {
                t: Date.now() - room.startedAt,
                type: 'death',
                data: { playerId: killed.id, username: killed.name, role: p?.role ?? null, team: p?.team ?? null, cause: 'night_kill', round: room.day },
            });
        }
    }
    else if (room.savedLastNight) {
        broadcastSystemMsg(io, room, 'Dawn breaks. Everyone survived the night.');
    }
    else {
        broadcastSystemMsg(io, room, 'Dawn breaks. The night passed quietly.');
    }
    // 🎅 Santa's gift is told to everybody: who got it, and that their vote counts twice today.
    for (const id of santaState(room).gifted) {
        const gifted = room.players.get(id);
        if (gifted)
            broadcastSystemMsg(io, room, `🎁 სანტამ საჩუქარი დატოვა: ${shown(gifted)}. 🗳 დღეს მისი ხმა ორმაგად ითვლება.`);
    }
}
function notifyTrackers(io, room) {
    for (const p of room.players.values()) {
        // The night's victim is shown alive for their last words; they learn nothing more.
        if (p.role === 'tracker' && p.isAlive && p.socketId && p.id !== room.deathSpeakerId) {
            const result = getTrackResult(room, p);
            if (result)
                io.to(p.socketId).emit('game:track_result', result);
        }
    }
}
function notifyCultConversions(io, room) {
    for (const cultistId of room.newlyConvertedCultists) {
        const cultist = room.players.get(cultistId);
        if (cultist && cultist.socketId) {
            io.to(cultist.socketId).emit('game:role', { role: getRole('cultist') });
        }
    }
}
function notifyYakuzaAllies(io, room) {
    const yakuzaPlayer = [...room.players.values()].find(p => p.role === 'yakuza');
    const shogunPlayer = [...room.players.values()].find(p => p.role === 'shogun');
    if (yakuzaPlayer?.socketId) {
        io.to(yakuzaPlayer.socketId).emit('game:yakuza_ally', {
            allyRole: 'shogun',
            allyId: shogunPlayer?.id ?? null,
            allyName: shogunPlayer ? shown(shogunPlayer) : null,
        });
    }
    if (shogunPlayer?.socketId) {
        io.to(shogunPlayer.socketId).emit('game:yakuza_ally', {
            allyRole: 'yakuza',
            allyId: yakuzaPlayer?.id ?? null,
            allyName: yakuzaPlayer ? shown(yakuzaPlayer) : null,
        });
    }
}
function notifySpies(io, room) {
    // Use the resolved consensus kill target (even if Doctor saved the victim)
    const targetId = room.mafiaKillTarget;
    const target = targetId ? room.players.get(targetId) : null;
    const targetName = target ? shown(target) : null;
    for (const p of room.players.values()) {
        if (p.role === 'spy' && p.isAlive && p.socketId && p.id !== room.deathSpeakerId) {
            io.to(p.socketId).emit('spy:night_report', {
                mafiaTarget: targetId,
                mafiaTargetName: targetName,
            });
        }
    }
}
function announceVoteResult(io, room) {
    const isAnonymous = room.activeEvent?.key === 'anonymous_voting';
    const isNoReveal = room.activeEvent?.key === 'no_reveal_day';
    // Emit vote breakdown (hidden for anonymous voting)
    if (!isAnonymous) {
        const eventMultiplier = room.activeEvent?.key === 'double_vote' ? 2 : 1;
        const breakdown = [...room.votes.entries()]
            .filter(([, tid]) => tid !== null)
            .map(([vid, tid]) => {
            const voter = room.players.get(vid);
            const target = room.players.get(tid);
            return {
                voterId: vid, voterName: voter ? shown(voter) : '?',
                targetId: tid, targetName: target ? shown(target) : '?',
                weight: voteWeight(room, voter) * eventMultiplier,
            };
        });
        io.to(room.id).emit('game:vote_breakdown', breakdown);
        // Journal: the who-voted-for-whom record becomes public only NOW, after
        // the tribunal has ended (votes stay secret while voting is live).
        for (const b of breakdown) {
            broadcastSystemMsg(io, room, `🗳 ${b.voterName} → ${b.targetName}${b.weight > 1 ? ` ×${b.weight}` : ''}`);
        }
    }
    const eliminated = resolveVotes(room);
    if (eliminated) {
        const target = room.players.get(eliminated);
        if (target) {
            io.to(room.id).emit('game:vote_result', {
                name: shown(target),
                role: isNoReveal ? null : (target.role ?? null),
                lastWill: target.lastWill ?? null,
                seat: target.seat,
            });
            const revealedRole = isNoReveal ? null : (target.role ?? null);
            broadcastSystemMsg(io, room, voteDeathMsg(shown(target), revealedRole, target.lastWill));
            if (isNoReveal) {
                broadcastSystemMsg(io, room, `${shown(target)}'s role remains hidden. (No Reveal Day)`);
            }
            if (target.socketId) {
                io.to(target.socketId).emit('voice:force-mute', { reason: 'You were eliminated.' });
            }
            // ── Replay: record vote death ──────────────────────────────────
            recordEvent(room.id, {
                t: Date.now() - room.startedAt,
                type: 'death',
                data: { playerId: eliminated, username: shown(target), role: target.role ?? null, team: target.team ?? null, cause: 'vote', round: room.day },
            });
        }
    }
    else {
        if (classicTie(room))
            broadcastSystemMsg(io, room, '⚖️ ხმები გაიყო. ახლა ყველა წყვეტს: დაისაჯოს თუ არა ორივე მოთამაშე.');
        else if (room.donModeState)
            broadcastSystemMsg(io, room, room.votes.size > 0 ? '⚖️ ხმები დათვლილია.' : 'ხმა არავის მიუცია.');
        else
            broadcastSystemMsg(io, room, 'The vote ended in a tie. No one was eliminated.');
    }
}
function notifyRoleblocked(io, room) {
    const escortActions = [...room.nightActions.values()].filter(a => a.role === 'escort');
    for (const action of escortActions) {
        const blocked = room.players.get(action.targetId);
        // Only somebody with a night move had anything to block.
        if (blocked?.isAlive && blocked.socketId && blocked.role && getRole(blocked.role).wakeAtNight) {
            io.to(blocked.socketId).emit('game:roleblocked');
        }
    }
}
// ── DB-ready gate ─────────────────────────────────────────────────────
let _dbReady = false;
export function setDbReady(v) { _dbReady = v; }
// ── DM constants ──────────────────────────────────────────────────────
// Void-themed sticker pack (keys must match the client's DM_STICKERS).
const DM_STICKER_KEYS = new Set([
    'don', 'gun', 'night', 'eye', 'skull', 'joker',
    'rose', 'whiskey', 'smoke', 'shades', 'chess', 'heart',
]);
const DM_REACTION_EMOJIS = new Set(['❤️', '🔥', '😂', '👍', '😮', '😢']);
// ── Main ──────────────────────────────────────────────────────────────
/** What the meetups need from the rest of the app (eventSocket.ts). */
function eventDeps(io) {
    return {
        ok, err,
        notify: async (userId, type, title, body, link) => {
            const notif = await createNotification(userId, type, title, body, link);
            findSocketByProfile(io, userId)?.emit('community:notification', notif);
            await sendPushToUser(userId, { title, body, tag: link });
        },
        followerIds: getFollowerIds,
        silencedBecause: async (userId) => {
            if (await getActiveCommunityBan(userId))
                return 'ვოიდგრამზე შეზღუდული გაქვს წვდომა.';
            return (await getActiveMute(userId)) ? 'დადუმებული ხარ.' : null;
        },
        blockedText: (userId, text) => inspectEventText(userId, text).block,
        report: async (r) => {
            const [reporter, reported] = await Promise.all([getPlayer(r.reporterId), getPlayer(r.reportedId)]);
            if (!reporter || !reported)
                throw new Error('Player not found.');
            await createReport(r.reporterId, reporter.username, r.reportedId, reported.username, null, r.reason, r.details, r.evidence);
            await notifyMods(io, 'new_report', `New report: ${reported.username} — ${r.reason}`, reported.username);
            pushModBadge(io);
        },
        evictVoice: (room, identity) => { p2pEvict(io, room, identity); cfEvict(io, room, identity); if (voiceTransportMode() === 'livekit')
            void removeLiveKitParticipant(room, identity); },
        videoMode: () => (voiceTransportMode() === 'cfsfu' ? 'sfu' : 'p2p'),
        voiceP2P: room => roomMode(room).mode === 'p2p',
        unseen: userId => isUnseen(userId),
    };
}
/** Reminders and the end of abandoned lectures (index.ts, once the database is ready). */
/** What scheduled private messages need from the rest of the app (scheduledDmSocket.ts). */
function scheduledDmDeps(io) {
    return {
        ok, err,
        // the same ceilings and voices as a message sent now (dm:voice)
        voiceRules: async (senderId) => {
            const limits = await limitsFor(senderId);
            return {
                maxChars: limits.voiceBytes, maxSeconds: limits.voiceSeconds,
                fx: claimed => (VOICE_FX_NAMES.has(claimed) && (!VIP_VOICE_FX_NAMES.has(claimed) || limits.vipVoices) ? claimed : null),
            };
        },
        emitTo: (userId, event, payload) => {
            let sent = false;
            for (const [, s] of io.sockets.sockets)
                if (s.data?.profileId === userId) {
                    s.emit(event, payload);
                    sent = true;
                }
            return sent;
        },
        push: (userId, payload) => sendPushToUser(userId, payload),
        senderCard: async (userId) => { const p = await getPlayer(userId); return p ? { username: p.username, avatar: p.avatar } : null; },
    };
}
export function startEvents(io) {
    startScheduledDms(scheduledDmDeps(io));
    // the New Year calendar begins on the first day this code runs: write that day down now, not at somebody's first look
    void calendarStart().catch(e => console.warn('[newyear] calendar start:', e?.message));
    return startEventScheduler(io, eventDeps(io));
}
export function attachSocketHandlers(io) {
    // Lists and the online count go to everybody: merge the ones that come in a burst (see lib/emitCoalesce.ts).
    const coalesced = coalesceEmit(io.emit.bind(io), isListEvent, 600);
    io.emit = (event, ...args) => { noteList(event, args[0]); return coalesced(event, ...args); };
    io.on('connection', (socket) => {
        socket.data.playerId = null;
        socket.data.roomId = null;
        socket.data.profileId = null;
        socket.data.loungeId = null;
        // Rate-limit + payload size check on every incoming event
        socket.use(([event, ...args], next) => {
            // Image upload events are exempt — they have their own size checks in their handlers.
            // mars:upload carries a portrait plus up to five documents; marsService
            // validates every one of them by mime and by size, which is a far tighter
            // check than this blanket 16 KB. Leaving it off this list is what made
            // "the image won't upload" — ANY real photo blew the 16 KB ceiling here
            // and was rejected before its handler ever ran.
            const largePayloadEvents = new Set(['player:update_avatar', 'community:post_create_v2', 'community:profile_update', 'clan:update_image', 'community:story_create', 'dm:voice', 'dm:image', 'owner:gift_create', 'owner:gift_update', 'mars:upload', 'mars:memorial_save', 'mars:memory_add', 'mars:media_add', 'ag:voice_save', 'ev:create', 'ev:update', 'ev:slide_add', 'ev:cam_push', 'ev:cam_answer', 'community:event_create', 'dm:schedule_create', 'decode:ed_upload']);
            // 4. Payload size limit — reject anything over 16 KB
            const payload = args[0];
            if (!largePayloadEvents.has(event) && payload !== null && payload !== undefined && typeof payload === 'object') {
                try {
                    if (JSON.stringify(payload).length > 16384) {
                        const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
                        if (ack)
                            ack(err('Payload too large.'));
                        return;
                    }
                }
                catch { /* non-serialisable — let Zod reject it */ }
            }
            const authEvents = new Set(['player:auth', 'player:guest_create', 'player:register', 'player:login_email']);
            // Opening the page sends a burst of ~45 requests in the first second (stories, feed, friends, notifications, live…);
            // 40 a second cut it off and the screen filled with "Too many requests". 90 still stops a flood.
            // The sign-in events have a bucket of their own: sharing the general one meant a page that had just fired a dozen
            // requests on (re)connect found "player:auth" turned away as "too many", and the player was shown the login screen.
            const isAuthEvent = authEvents.has(event);
            // Voice between phones has buckets of its own too. The relayed voice alone is ~50 packets a second and the hand-shake
            // of a newcomer in a full room is hundreds of messages at once: counted with everything else they used up the 90 a
            // second, and the table saw "Too many requests" and a silent voice bar. The relay has its own credit in p2pVoice.ts;
            // these only keep a flood from one socket within reason, and are dropped silently (no error toast).
            // voice:room_mode / voice:demote (voiceRoomMode.ts) are part of every join: they share the SFU's bucket and have their own per-socket limits
            if (event.startsWith('cf:') || event === 'voice:room_mode' || event === 'voice:demote') { // Cloudflare SFU voice (cfSfuVoice.ts): a handful of handshakes per join, own bucket
                if (!rateOk(`${socket.id}:cf`, 120))
                    return;
                next();
                return;
            }
            // a meetup's camera handshake (network candidates come in a burst)
            if (event === 'ev:cam_signal') {
                if (rateOk(`${socket.id}:evcam`, 200))
                    next();
                return;
            }
            if (event === 'p2p:audio' || event === 'p2p:signal') {
                if (!rateOk(`${socket.id}:${event}`, event === 'p2p:audio' ? 150 : 800))
                    return;
                next();
                return;
            }
            // Update countdown: in its final 60 s new tables/rooms/game starts are refused politely (running games go on).
            if (isGatedEvent(event) && updateGate.blocking()) {
                const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
                if (ack)
                    ack(err(UPDATE_BLOCK_MSG));
                else
                    socket.emit('error', { message: UPDATE_BLOCK_MSG });
                return;
            }
            if (!rateOk(isAuthEvent ? `${socket.id}:auth` : socket.id, isAuthEvent ? 6 : 90)) {
                socket.emit('error', { message: 'Too many requests. Slow down.' });
                const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
                if (ack)
                    ack(err('Too many requests. Slow down.'));
                return;
            }
            next();
        });
        // The owner's private-room watching, and the silence that goes with being unseen (ownerRooms.ts).
        registerOwnerRooms(io, socket);
        // «აქტიური მაგიდები»: every live table of every game, for the owner (liveTables.ts).
        registerOwnerStats(socket);
        registerLiveTables(io, socket, {
            closeClassic: (id, reason) => { const r = getRoom(id); if (r)
                closeRoom(io, r, reason); },
        });
        // ── Auth ─────────────────────────────────────────────────────────
        socket.on('player:auth', async (data, cb) => {
            // A restart: give the database a few seconds instead of bouncing the player back to the login screen.
            for (let i = 0; i < 40 && !_dbReady; i++)
                await new Promise(r => setTimeout(r, 250));
            if (!_dbReady) {
                cb(err('Server is starting up — please wait a few seconds and try again.'));
                return;
            }
            try {
                const parsed = AuthSchema.parse(data);
                if (await verifySocketToken(parsed.token, parsed.uid) !== parsed.uid) {
                    cb(err('Session expired. Please sign in again.'));
                    return;
                }
                const profile = await getPlayer(parsed.uid);
                if (!profile) {
                    cb(err('Account not found. Please sign in again.'));
                    return;
                }
                // Check ban
                const ban = await getActiveBan(parsed.uid);
                if (ban) {
                    cb(err(`You are banned until ${new Date(ban.expiresAt).toLocaleString()}. Reason: ${ban.reason}`));
                    return;
                }
                socket.data.profileId = parsed.uid;
                enforceSessionUniqueness(io, parsed.uid, socket.id);
                markOnline(parsed.uid);
                void noteActive(parsed.uid);
                // A returning session is a visit too: written now, not only at disconnect (a release kills the server before that).
                sql `UPDATE players SET last_seen_at = ${Date.now()} WHERE id = ${parsed.uid}`.catch(() => { });
                deliverPendingCall(socket, parsed.uid);
                broadcastOnlineCount(io);
                if (maintenanceMode)
                    socket.emit('maintenance:status', { enabled: true }); // surface banner to fresh connections
                await grantStarterCosmetics(parsed.uid);
                if (parsed.referralCode) {
                    applyReferral(parsed.uid, parsed.referralCode).catch(() => { });
                }
                const freshProfile = await getOrCreatePlayer(parsed.uid, parsed.username);
                socket.emit('player:profile', toPublicProfile(freshProfile));
                cb(ok(toPublicProfile(freshProfile)));
                // Check profile completion bonus on login
                checkProfileCompletionBonus(parsed.uid).then(r => {
                    if (r.awarded)
                        socket.emit('coin:bonus', { type: 'profile_complete', coins: 300, newBalance: r.newBalance });
                }).catch(() => { });
            }
            catch (e) {
                cb(err(e.message ?? 'Auth failed.'));
            }
        });
        socket.on('player:logout', async (cb) => {
            const profileId = socket.data.profileId;
            if (!profileId) {
                cb(err('Not authenticated.'));
                return;
            }
            try {
                await sql `UPDATE players SET auth_version = auth_version + 1 WHERE id = ${profileId}`;
                cb(ok(null));
                // Let the existing disconnect path clean up presence and room membership.
                setTimeout(() => socket.disconnect(true), 0);
            }
            catch {
                cb(err('Could not revoke the session.'));
            }
        });
        // Guest identity is issued by the server. Never let a client choose an existing uid.
        socket.on('player:guest_create', async (data, cb) => {
            if (!_dbReady) {
                cb(err('Server is starting up — please wait a few seconds and try again.'));
                return;
            }
            try {
                const { username, referralCode } = GuestCreateSchema.parse(data);
                const uid = `guest_${randomUUID()}`;
                const profile = await getOrCreatePlayer(uid, username);
                const ban = await getActiveBan(uid);
                if (ban)
                    throw new Error('Account unavailable.');
                const sessionToken = await issueSocketToken(uid);
                socket.data.profileId = uid;
                enforceSessionUniqueness(io, uid, socket.id);
                markOnline(uid);
                void noteActive(uid);
                deliverPendingCall(socket, uid);
                broadcastOnlineCount(io);
                if (maintenanceMode)
                    socket.emit('maintenance:status', { enabled: true });
                await grantStarterCosmetics(uid);
                if (referralCode)
                    applyReferral(uid, referralCode).catch(() => { });
                const freshProfile = await getPlayer(uid);
                if (!freshProfile)
                    throw new Error('Could not load player profile.');
                socket.emit('player:profile', toPublicProfile(freshProfile));
                cb(ok({ uid, profile: toPublicProfile(freshProfile), sessionToken }));
                checkProfileCompletionBonus(uid).then(r => {
                    if (r.awarded)
                        socket.emit('coin:bonus', { type: 'profile_complete', coins: 300, newBalance: r.newBalance });
                }).catch(() => { });
            }
            catch (e) {
                cb(err(e.message ?? 'Guest registration failed.'));
            }
        });
        // ── Email Register ───────────────────────────────────────────────
        socket.on('player:register', async (data, cb) => {
            try {
                const { email, password, username } = z.object({
                    email: z.string().email().max(200),
                    password: z.string().min(6).max(128),
                    username: z.string().min(2).max(24),
                }).parse(data);
                if (Buffer.byteLength(password, 'utf8') > 72)
                    throw new Error('Password must be at most 72 bytes.');
                const profile = await registerWithEmail(email, password, username);
                socket.data.profileId = profile.id;
                enforceSessionUniqueness(io, profile.id, socket.id);
                markOnline(profile.id);
                void noteActive(profile.id);
                deliverPendingCall(socket, profile.id);
                broadcastOnlineCount(io);
                socket.emit('player:profile', toPublicProfile(profile));
                cb(ok({ uid: profile.id, profile: toPublicProfile(profile), sessionToken: await issueSocketToken(profile.id) }));
            }
            catch (e) {
                cb(err(e.message ?? 'Registration failed.'));
            }
        });
        // ── Email Login ──────────────────────────────────────────────────
        socket.on('player:login_email', async (data, cb) => {
            try {
                const { email, password } = z.object({
                    email: z.string().email(),
                    password: z.string().min(1),
                }).parse(data);
                if (!loginAttemptAllowed(email)) {
                    cb(err('Too many sign-in attempts. Please wait a minute and try again.'));
                    return;
                }
                let profile;
                try {
                    profile = await authenticateWithEmail(email, password);
                    loginFailureWindows.delete(email.trim().toLowerCase());
                }
                catch (e) {
                    if (e.message === 'Invalid email or password.') {
                        recordLoginFailure(email);
                        cb(err(e.message));
                        return;
                    }
                    throw e;
                }
                const ban = await getActiveBan(profile.id);
                if (ban) {
                    cb(err(`You are banned until ${new Date(ban.expiresAt).toLocaleString()}. Reason: ${ban.reason}`));
                    return;
                }
                socket.data.profileId = profile.id;
                enforceSessionUniqueness(io, profile.id, socket.id);
                markOnline(profile.id);
                void noteActive(profile.id);
                deliverPendingCall(socket, profile.id);
                broadcastOnlineCount(io);
                socket.emit('player:profile', toPublicProfile(profile));
                cb(ok({ uid: profile.id, profile: toPublicProfile(profile), sessionToken: await issueSocketToken(profile.id) }));
                // Check profile completion bonus on login
                checkProfileCompletionBonus(profile.id).then(r => {
                    if (r.awarded)
                        socket.emit('coin:bonus', { type: 'profile_complete', coins: 300, newBalance: r.newBalance });
                }).catch(() => { });
            }
            catch (e) {
                cb(err(e.message ?? 'Login failed.'));
            }
        });
        // ── Change Password ──────────────────────────────────────────────
        socket.on('player:change_password', async (data, cb) => {
            try {
                const { uid, currentPassword, newPassword } = z.object({
                    uid: z.string().min(1),
                    currentPassword: z.string().min(1),
                    newPassword: z.string().min(6),
                }).parse(data);
                if (Buffer.byteLength(newPassword, 'utf8') > 72)
                    throw new Error('Password must be at most 72 bytes.');
                const authenticatedProfileId = socket.data.profileId;
                if (!authenticatedProfileId || authenticatedProfileId !== uid) {
                    cb({ ok: false, error: 'Not authenticated for this account.' });
                    return;
                }
                const rows = await sql `SELECT password_hash, email FROM players WHERE id = ${uid} LIMIT 1`;
                if (!rows[0]) {
                    cb({ ok: false, error: 'Player not found.' });
                    return;
                }
                if (!rows[0].password_hash) {
                    cb({ ok: false, error: 'No password set on this account.' });
                    return;
                }
                const match = await bcrypt.compare(currentPassword, rows[0].password_hash);
                if (!match) {
                    cb({ ok: false, error: 'Current password is incorrect.' });
                    return;
                }
                const newHash = await bcrypt.hash(newPassword, 10);
                await sql `UPDATE players SET password_hash = ${newHash}, auth_version = auth_version + 1 WHERE id = ${uid}`;
                cb({ ok: true, sessionToken: await issueSocketToken(uid) });
            }
            catch (e) {
                cb({ ok: false, error: e.message ?? 'Failed to change password.' });
            }
        });
        // ── Player Stats ─────────────────────────────────────────────────
        socket.on('player:stats', async ({ profileId }, cb) => {
            try {
                const profile = await getPlayer(profileId);
                if (!profile)
                    throw new Error('Player not found.');
                cb(ok(toPublicProfile(profile)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Avatar Upload ────────────────────────────────────────────────
        socket.on('player:update_avatar', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb({ ok: false, error: 'Not authenticated.' });
                    return;
                }
                const { imageData } = data;
                if (!imageData || typeof imageData !== 'string') {
                    cb({ ok: false, error: 'Invalid image data.' });
                    return;
                }
                if (!imageData.startsWith('data:image/')) {
                    cb({ ok: false, error: 'Unsupported image type.' });
                    return;
                }
                // ~6MB base64 limit (profile avatar)
                if (imageData.length > 8000000) {
                    cb({ ok: false, error: 'Image is too large.' });
                    return;
                }
                await updateAvatarUrl(profileId, imageData);
                // Update all rooms this player is in
                const profile = await getPlayer(profileId);
                for (const room of getAllRooms()) {
                    setPlayerAvatarUrl(room, profileId, imageData);
                    broadcastRoom(io, room);
                }
                cb({ ok: true, data: toPublicProfile(profile) });
                // Check profile completion bonus (avatar + banner = 300 coins)
                checkProfileCompletionBonus(profileId).then(r => {
                    if (r.awarded)
                        socket.emit('coin:bonus', { type: 'profile_complete', coins: 300, newBalance: r.newBalance });
                }).catch(() => { });
            }
            catch (e) {
                cb({ ok: false, error: e.message ?? 'Upload failed.' });
            }
        });
        socket.on('player:remove_avatar', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb({ ok: false, error: 'Not authenticated.' });
                    return;
                }
                await updateAvatarUrl(profileId, null);
                const profile = await getPlayer(profileId);
                for (const room of getAllRooms()) {
                    setPlayerAvatarUrl(room, profileId, profile?.avatarUrl ?? null);
                    broadcastRoom(io, room);
                }
                cb({ ok: true, data: toPublicProfile(profile) });
            }
            catch (e) {
                cb({ ok: false, error: e.message ?? 'Remove failed.' });
            }
        });
        socket.on('player:update_name', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb({ ok: false, error: 'Not authenticated.' });
                    return;
                }
                const { newName } = data;
                if (!newName || typeof newName !== 'string') {
                    cb({ ok: false, error: 'Invalid name.' });
                    return;
                }
                const trimmed = newName.trim();
                if (trimmed.length < 2 || trimmed.length > 20) {
                    cb({ ok: false, error: 'Name must be 2–20 characters.' });
                    return;
                }
                if (!/^[a-zA-Z0-9ა-ჿ _-]+$/.test(trimmed)) {
                    cb({ ok: false, error: 'Name contains invalid characters.' });
                    return;
                }
                await updateUsername(profileId, trimmed);
                const profile = await getPlayer(profileId);
                if (!profile) {
                    cb({ ok: false, error: 'Profile not found.' });
                    return;
                }
                // Update in-room player names
                for (const room of getAllRooms()) {
                    const player = getPlayerByProfile(room, profileId);
                    if (player) {
                        player.name = trimmed;
                        broadcastRoom(io, room);
                    }
                }
                socket.emit('player:profile', toPublicProfile(profile));
                cb({ ok: true, data: toPublicProfile(profile) });
            }
            catch (e) {
                cb({ ok: false, error: e.message ?? 'Name change failed.' });
            }
        });
        // ── Report ───────────────────────────────────────────────────────
        socket.on('player:report', async (data, cb) => {
            try {
                const parsed = ReportSchema.parse(data);
                const reporterProfileId = socket.data.profileId;
                if (!reporterProfileId)
                    throw new Error('Not authenticated.');
                if (parsed.targetProfileId === reporterProfileId)
                    throw new Error('You cannot report yourself.');
                const rateCheck = reportRateOk(reporterProfileId, parsed.targetProfileId, parsed.reason);
                if (!rateCheck.ok)
                    throw new Error(rateCheck.error);
                const reporter = await getPlayer(reporterProfileId);
                const reported = await getPlayer(parsed.targetProfileId);
                if (!reporter || !reported)
                    throw new Error('Player not found.');
                // Freeze what was said. Room chat lives in memory and dies with the
                // room, so by the time a moderator opens this the words are otherwise
                // gone and the decision is made on "they said that they said".
                let evidence = [];
                try {
                    const room = parsed.roomId ? getRoom(parsed.roomId) : null;
                    if (room) {
                        const target = [...room.players.values()].find(p => p.profileId === parsed.targetProfileId);
                        evidence = room.chat.slice(-30).map(m => ({
                            at: m.timestamp, name: m.senderName, text: m.text,
                            isTarget: !!target && m.senderId === target.id,
                        }));
                    }
                }
                catch { /* a missing room must not stop the report */ }
                const report = await createReport(reporterProfileId, reporter.username, parsed.targetProfileId, reported.username, parsed.roomId, parsed.reason, parsed.details, evidence);
                await notifyMods(io, 'new_report', `New report: ${reported.username} — ${parsed.reason}`, reported.username);
                pushModBadge(io);
                // Auto-flag: if reported player has 3+ open reports in last 24h, alert mods
                const since24h = Date.now() - 86400000;
                const [countRow] = await sql `
          SELECT COUNT(*) as cnt FROM reports
          WHERE reported_id = ${parsed.targetProfileId} AND status = 'open' AND created_at > ${since24h}
        `;
                const recentCount = Number(countRow?.cnt ?? 0);
                if (recentCount >= 3) {
                    await notifyMods(io, 'auto_flag', `⚠️ AUTO-FLAG: ${reported.username} has ${recentCount} open reports in 24h`, reported.username);
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Create Room ─────────────────────────────────────────────────
        socket.on('room:create', async (data, cb) => {
            try {
                const parsed = CreateRoomSchema.parse(data);
                const profileId = socket.data.profileId;
                const ban = profileId ? await getActiveBan(profileId) : null;
                if (ban)
                    throw new Error(`You are banned. Reason: ${ban.reason}`);
                const playerProfile = profileId ? await getPlayer(profileId) : null;
                if (maintenanceMode && !playerProfile?.isModerator)
                    throw new Error('Server is under maintenance. Please try again later.');
                const username = playerProfile?.username ?? parsed.name;
                // If creating a clan room, validate clan membership and get clanId
                let clanId = null;
                if (parsed.clanRoom && profileId) {
                    const clanMembership = await getClanMembershipByPlayer(profileId);
                    if (clanMembership)
                        clanId = clanMembership.id;
                }
                // Sports (donMode) is temporarily locked while under repair — force
                // every new table to classic regardless of what the client requests.
                // (Flip this back to `if (reqSettings.donMode) reqSettings.minPlayers = 10`
                // to re-enable Sports; the whole engine is intact behind donMode.)
                const reqSettings = { ...parsed.settings, donMode: false };
                const room = createRoom(socket.id, username, profileId, reqSettings, clanId, parsed.roomName);
                const hostInRoom = [...room.players.values()][0];
                if (hostInRoom && playerProfile?.avatarUrl)
                    hostInRoom.avatarUrl = playerProfile.avatarUrl;
                if (hostInRoom)
                    await applyIncognito(hostInRoom, profileId, room, parsed.incognito);
                // VIP "Room Spotlight" perk: if the host has it active, stamp the room so
                // it floats to the top of the public list until the perk expires.
                try {
                    room.spotlightUntil = await resolveSpotlightUntil(profileId);
                }
                catch { /* non-fatal */ }
                // Room Skin perk: the host's palette dresses the room for everyone in it.
                try {
                    room.skin = await resolveRoomSkin(profileId);
                }
                catch { /* non-fatal */ }
                socket.join(room.id);
                socket.data.playerId = room.hostId;
                socket.data.roomId = room.id;
                const hostPlayer = room.players.get(room.hostId);
                broadcastSystemMsg(io, room, `${shown(hostPlayer)} created the room.`);
                cb(ok(toPublicRoom(room, room.hostId)));
                // Ping friends that a joinable room is up (public rooms only).
                if (profileId && !room.settings.isPrivate) {
                    notifyFriendsActive(io, profileId, { kind: 'game', code: room.code, label: 'Mafia', fromName: hostPlayer.name });
                }
            }
            catch (e) {
                cb(err(e.message ?? 'Failed to create room.'));
            }
        });
        // ── Join Room ───────────────────────────────────────────────────
        socket.on('room:join', async (data, cb) => {
            try {
                const parsed = JoinRoomSchema.parse(data);
                const profileId = socket.data.profileId;
                const ban = profileId ? await getActiveBan(profileId) : null;
                if (ban)
                    throw new Error(`You are banned until ${new Date(ban.expiresAt).toLocaleString()}. Reason: ${ban.reason}`);
                if (maintenanceMode) {
                    const joiner = profileId ? await getPlayer(profileId) : null;
                    if (!joiner?.isModerator)
                        throw new Error('Server is under maintenance. Please try again later.');
                }
                const room = getRoomByCode(parsed.code);
                if (!room)
                    throw new Error('Room not found. Check the code and try again.');
                // Maintenance lets staff in, but not into a closed room they were not already in (owner excepted).
                if (maintenanceMode && isPrivateRoom(room) && ![...room.players.values()].some(p => p.profileId === profileId)
                    && (await getPlayer(profileId))?.moderatorLevel !== 'owner') {
                    throw new Error('Server is under maintenance. Please try again later.');
                }
                // The owner let in to a private room (ownerRooms.ts): a watcher and nothing else — no password, no seat,
                // no queue, nobody told.
                if (profileId && hasWatchPass(profileId, `mafia:${room.id}`) && ![...room.players.values()].some(p => p.profileId === profileId && !isEjectedId(room, p.id) && !p.isSpectator)) {
                    const me = await getPlayer(profileId);
                    let player = [...room.players.values()].find(p => p.profileId === profileId && !isEjectedId(room, p.id));
                    if (!player)
                        player = addSpectatorPlayer(room, socket.id, me?.username ?? parsed.name, profileId);
                    Object.assign(player, { socketId: socket.id, isConnected: true, invisibleSpectator: true, avatarUrl: me?.avatarUrl ?? null, isModerator: me?.isModerator, moderatorLevel: me?.moderatorLevel });
                    socket.join(room.id);
                    socket.join(`spec:${room.id}`);
                    socket.data.playerId = player.id;
                    socket.data.roomId = room.id;
                    broadcastRoom(io, room);
                    cb(ok(toPublicRoom(room, player.id)));
                    return;
                }
                // Password check
                if (room.settings.password) {
                    const existing = room.players ? [...room.players.values()].find(p => p.profileId === profileId && p.isConnected && !isEjectedId(room, p.id)) : null;
                    if (!existing && parsed.password !== room.settings.password) {
                        throw new Error('Wrong room password.');
                    }
                }
                // Check if this is a re-join attempt (existing player reconnecting)
                const isRejoinActive = profileId
                    ? [...room.players.values()].some(p => p.profileId === profileId && !isEjectedId(room, p.id))
                    : [...room.players.values()].some(p => !p.profileId && p.name === parsed.name.trim() && !isEjectedId(room, p.id));
                const isRejoinQueued = profileId
                    ? room.nextRoundQueue.some(p => p.profileId === profileId)
                    : room.nextRoundQueue.some(p => p.name === parsed.name.trim());
                const isRejoin = isRejoinActive || isRejoinQueued;
                // If game is active and this is a new joiner (not a rejoin), route by joinMode
                if (!isRejoin && room.phase !== 'lobby') {
                    if (!parsed.joinMode) {
                        // Signal client to show mode selection
                        cb(err('GAME_ALREADY_STARTED_CHOOSE_MODE'));
                        return;
                    }
                    const playerProfile = profileId ? await getPlayer(profileId) : null;
                    const username = playerProfile?.username ?? parsed.name;
                    if (parsed.joinMode === 'next_round' || parsed.joinMode === 'player') {
                        // "Join as player" while a game is running = spectate now, auto-seat
                        // when this game ends. Join as spectator first, then enqueue.
                        const player = addSpectatorPlayer(room, socket.id, username, profileId);
                        if (playerProfile?.avatarUrl)
                            player.avatarUrl = playerProfile.avatarUrl;
                        if (playerProfile?.isModerator) {
                            player.isModerator = playerProfile.isModerator;
                            player.moderatorLevel = playerProfile.moderatorLevel;
                        }
                        await applyIncognito(player, profileId, room, parsed.incognito);
                        socket.join(room.id);
                        socket.join(`spec:${room.id}`);
                        socket.data.playerId = player.id;
                        socket.data.roomId = room.id;
                        const hidden = await applySpectatorInvisibility(player, profileId);
                        // Auto-enqueue if settings allow
                        try {
                            // Queueing drops invisibility (see enqueueForNextRound) — you
                            // cannot hold a public seat in the queue and be hidden — so this
                            // announcement is always correct here.
                            const position = enqueueForNextRound(room, player.id);
                            broadcastSystemMsg(io, room, `${shown(player)} joined the queue for next round (#${position}).`);
                            broadcastQueueUpdated(io, room);
                        }
                        catch {
                            if (!hidden)
                                broadcastSystemMsg(io, room, `${shown(player)} joined as spectator.`);
                        }
                        broadcastRoom(io, room);
                        cb(ok(toPublicRoom(room, player.id)));
                        return;
                    }
                    else {
                        // spectator mode
                        const player = addSpectatorPlayer(room, socket.id, username, profileId);
                        if (playerProfile?.avatarUrl)
                            player.avatarUrl = playerProfile.avatarUrl;
                        if (playerProfile?.isModerator) {
                            player.isModerator = playerProfile.isModerator;
                            player.moderatorLevel = playerProfile.moderatorLevel;
                        }
                        // Invisibility perk (default "always"): watch without appearing in
                        // anyone's list. Resolved here from the profile's saved preference.
                        await applySpectatorInvisibility(player, profileId);
                        await applyIncognito(player, profileId, room, parsed.incognito);
                        socket.join(room.id);
                        socket.join(`spec:${room.id}`);
                        socket.data.playerId = player.id;
                        socket.data.roomId = room.id;
                        // An invisible spectator's arrival is not announced — the system
                        // message would give them away.
                        if (!player.invisibleSpectator)
                            broadcastSystemMsg(io, room, `${shown(player)} joined as spectator.`);
                        broadcastRoom(io, room);
                        cb(ok(toPublicRoom(room, player.id)));
                        return;
                    }
                }
                // Re-join: if queued player reconnects, find them in the queue
                if (isRejoinQueued) {
                    const queuedPlayer = profileId
                        ? room.nextRoundQueue.find(p => p.profileId === profileId)
                        : room.nextRoundQueue.find(p => p.name === parsed.name.trim());
                    if (queuedPlayer) {
                        queuedPlayer.socketId = socket.id;
                        queuedPlayer.isConnected = true;
                        socket.join(room.id);
                        socket.data.playerId = queuedPlayer.id;
                        socket.data.roomId = room.id;
                        broadcastRoom(io, room);
                        cb(ok(toPublicRoom(room, queuedPlayer.id)));
                        return;
                    }
                }
                // Spectate queue (legacy): if room is full during active game and not a re-join
                const activePlayers = [...room.players.values()].filter(p => !p.isSpectator);
                if (!isRejoin && room.phase !== 'lobby' && activePlayers.length >= 16) {
                    const queue = spectateQueues.get(room.id) ?? [];
                    if (!queue.includes(socket.id)) {
                        queue.push(socket.id);
                        spectateQueues.set(room.id, queue);
                    }
                    const position = queue.indexOf(socket.id) + 1;
                    socket.emit('queue:position', { position, roomCode: room.code });
                    cb(err(`Room is full. You are #${position} in queue.`));
                    return;
                }
                const playerProfile = profileId ? await getPlayer(profileId) : null;
                const username = playerProfile?.username ?? parsed.name;
                const player = addPlayer(room, socket.id, username, profileId);
                if (playerProfile?.avatarUrl)
                    player.avatarUrl = playerProfile.avatarUrl;
                await applyIncognito(player, profileId, room, parsed.incognito);
                if ((parsed.isSpectator || parsed.joinMode === 'spectator') && !player.isSpectator) {
                    // Normalize a lobby spectator: no seat number, not "alive" — otherwise
                    // the seat stays occupied and blocks the next joining player.
                    player.isSpectator = true;
                    player.isAlive = false;
                    player.seat = 0;
                }
                if (playerProfile?.isModerator) {
                    player.isModerator = playerProfile.isModerator;
                    player.moderatorLevel = playerProfile.moderatorLevel;
                }
                socket.join(room.id);
                if (player.isSpectator)
                    socket.join(`spec:${room.id}`);
                socket.data.playerId = player.id;
                socket.data.roomId = room.id;
                // Lobby spectator: same perk, same rules as the mid-game bench.
                const lobbyHidden = await applySpectatorInvisibility(player, profileId);
                // Cancel lobby disconnect grace (player reconnected in time)
                clearLobbyGrace(player.id);
                // Cancel host grace period if this is the host reconnecting
                const grace = hostGraceTimers.get(room.id);
                if (grace && player.isHost && (profileId === grace.profileId || (!profileId && player.name === grace.hostName))) {
                    clearTimeout(grace.timer);
                    hostGraceTimers.delete(room.id);
                    broadcastSystemMsg(io, room, `${shown(player)} (host) reconnected.`);
                }
                else if (isRejoin) {
                    // Silent reconnect — avoid "X joined" spam on refresh.
                    // Re-push the phase voice rules: force-mute/unmute events sent while
                    // this player was away went to their OLD socket id, so without this a
                    // reconnected player can be stuck muted until the next phase change.
                    broadcastRoom(io, room);
                    enforceVoicePhaseRules(io, room);
                    cb(ok(toPublicRoom(room, player.id)));
                    // After the reply: a reloaded page has forgotten its role.
                    if (player.role && room.phase !== 'lobby')
                        socket.emit('game:role', { role: getRole(player.role) });
                    return;
                }
                else if (!lobbyHidden) {
                    broadcastSystemMsg(io, room, `${shown(player)} joined the room.`);
                    // Entrance perk: announce the arrival with the player's chosen banner.
                    // Only on a real join — a reconnect is handled by the isRejoin branch
                    // above, so refreshing the page can't replay your own fanfare.
                    // Never for a hidden spectator: the whole point of that perk is the
                    // opposite of this one.
                    try {
                        const style = await resolveEntrance(profileId);
                        if (style) {
                            io.to(room.id).emit('room:entrance', {
                                playerId: player.id, name: player.name, avatar: player.avatar,
                                avatarUrl: player.avatarUrl ?? null, style,
                            });
                        }
                    }
                    catch { /* non-fatal */ }
                }
                broadcastRoom(io, room);
                cb(ok(toPublicRoom(room, player.id)));
            }
            catch (e) {
                cb(err(e.message ?? 'Failed to join room.'));
            }
        });
        // ── Leave Room ──────────────────────────────────────────────────
        socket.on('room:leave', (cb) => {
            const { roomId, playerId } = socket.data;
            if (roomId && playerId)
                handlePlayerLeave(io, socket, roomId, playerId, true);
            cb(ok(null));
        });
        // ── Ready ───────────────────────────────────────────────────────
        socket.on('room:ready', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                player.isReady = !player.isReady;
                broadcastRoom(io, room);
                // Auto-start: if all non-spectator players are ready and >= minPlayers
                const activePlayers = [...room.players.values()].filter(p => !p.isSpectator);
                const allReady = room.phase === 'lobby' && activePlayers.length >= room.settings.minPlayers
                    && activePlayers.every(p => p.isReady);
                if (allReady) {
                    let countdown = 10;
                    io.to(room.id).emit('lobby:autostart', { secondsLeft: countdown });
                    const tick = setInterval(() => {
                        countdown--;
                        if (countdown <= 0) {
                            clearInterval(tick);
                            autoStartTimers.delete(room.id);
                            // Only auto-start if still in lobby and all still ready
                            const still = [...room.players.values()].filter(p => !p.isSpectator);
                            if (getRoom(room.id) === room && room.phase === 'lobby' && still.length >= room.settings.minPlayers && still.every(p => p.isReady)) {
                                // A refused setup (Don mode count, role balance) throws: tell the room.
                                launchGame(io, room).catch((e) => broadcastSystemMsg(io, room, `⚠️ ${e?.message ?? 'Failed to start.'}`));
                            }
                        }
                        else {
                            io.to(room.id).emit('lobby:autostart', { secondsLeft: countdown });
                        }
                    }, 1000);
                    cancelAutoStart(room.id);
                    autoStartTimers.set(room.id, tick);
                }
                else {
                    // Cancel auto-start if someone unreadied
                    if (autoStartTimers.has(room.id)) {
                        cancelAutoStart(room.id);
                        io.to(room.id).emit('lobby:autostart', { secondsLeft: -1 }); // cancel signal
                    }
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Kick Player ─────────────────────────────────────────────────
        socket.on('room:kick', async ({ playerId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                // Moderators (mod/admin/owner) may kick anyone, at any time — even
                // mid-game. The plain host is still limited to the lobby.
                const pid = socket.data.profileId;
                const modProfile = pid ? await getPlayer(pid) : null;
                const isMod = !!modProfile && canDo(modProfile, 'kick');
                if (!actor.isHost && !isMod)
                    throw new Error('Only the host or a moderator can kick players.');
                if (room.phase !== 'lobby' && !isMod)
                    throw new Error('Cannot kick during an active game.');
                const target = room.players.get(playerId);
                if (!target)
                    throw new Error('Player not found.');
                if (target.id === actor.id)
                    throw new Error('Cannot kick yourself.');
                const byMod = isMod && !actor.isHost;
                const label = byMod ? 'a moderator' : 'the host';
                const targetSock = target.socketId ? io.sockets.sockets.get(target.socketId) : null;
                targetSock?.emit('kicked', { reason: `You were removed by ${label}.` });
                if (!(isMod && await modEject(io, room, target.id, null))) {
                    if (room.phase !== 'lobby' && targetSock) {
                        // Mid-game: route through the same safe teardown mods already use.
                        handleVoiceLeave(io, target.socketId);
                        handlePlayerLeave(io, targetSock, room.id, target.id);
                    }
                    else {
                        removePlayer(room, playerId);
                    }
                    broadcastSystemMsg(io, room, `${shown(target)} was removed by ${label}.`);
                    broadcastRoom(io, room);
                }
                if (byMod && modProfile) {
                    logKick(pid, modProfile.username, target.profileId ?? '', target.name, room.id, 'In-game moderator kick').catch(() => { });
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Warn Player (host OR moderator, announced to the whole room) ──
        socket.on('room:warn', async ({ playerId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                const pid = socket.data.profileId;
                const modProfile = pid ? await getPlayer(pid) : null;
                const isMod = !!modProfile && canDo(modProfile, 'warn');
                if (!actor.isHost && !isMod)
                    throw new Error('Only the host or a moderator can warn players.');
                const target = room.players.get(playerId);
                if (!target)
                    throw new Error('Player not found.');
                if (target.id === actor.id)
                    throw new Error('Cannot warn yourself.');
                const who = (isMod && !actor.isHost) ? (modProfile?.username ?? actor.name) : actor.name;
                broadcastSystemMsg(io, room, `⚠️ ${who} sent a warning to ${shown(target)}.`);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Transfer Host ───────────────────────────────────────────────
        socket.on('room:transfer_host', async ({ playerId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                if (!host.isHost)
                    throw new Error('Only the host can transfer host status.');
                if (playerId === host.id)
                    throw new Error('You are already the host.');
                const newHost = room.players.get(playerId);
                if (!newHost)
                    throw new Error('Player not found.');
                transferHost(room, playerId);
                // The skin belongs to whoever is host, not to the room — so it follows
                // the crown. Without this the room keeps wearing the old host's palette
                // after they hand over (or leave).
                try {
                    room.skin = await resolveRoomSkin(newHost.profileId ?? null);
                }
                catch { /* non-fatal */ }
                broadcastSystemMsg(io, room, `👑 ${shown(host)} transferred host to ${shown(newHost)}.`);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Update Settings ─────────────────────────────────────────────
        socket.on('room:settings', ({ settings }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                if (!host.isHost)
                    throw new Error('Only the host can change settings.');
                if (room.phase !== 'lobby')
                    throw new Error('Settings cannot be changed after game starts.');
                room.settings = {
                    ...room.settings,
                    ...settings,
                    // The game style (Sports/classic) is fixed at creation — never let a
                    // settings save flip donMode or shrink a Sports table below 10.
                    donMode: room.settings.donMode,
                    ...(room.settings.donMode ? { minPlayers: 10 } : {}),
                    roles: { ...room.settings.roles, ...(settings.roles ?? {}) },
                    dynamicEvents: settings.dynamicEvents
                        ? {
                            ...room.settings.dynamicEvents,
                            ...settings.dynamicEvents,
                            allowed: { ...room.settings.dynamicEvents.allowed, ...(settings.dynamicEvents.allowed ?? {}) },
                        }
                        : room.settings.dynamicEvents,
                };
                openUnlessAllowed(room.settings);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Incognito (verified only) ─────────────────────────────────────
        // Only in the lobby. Flipping identity mid-game would be a mechanic — mask
        // yourself the round you are caught, unmask to prove you were never the one
        // in seat four — and none of that is a mechanic this game has.
        socket.on('room:set_incognito', async ({ on }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (room.phase !== 'lobby')
                    throw new Error('შენიღბვის შეცვლა მხოლოდ ლობიშია შესაძლებელი.');
                if (on) {
                    if (!(await limitsFor(socket.data.profileId)).incognito)
                        throw new Error('ინკოგნიტო ვერიფიცირებულებისთვისაა.');
                    player.incognito = true;
                    player.anonAlias = aliasFor(`${player.id}:${room.id}`);
                }
                else {
                    player.incognito = false;
                    player.anonAlias = null;
                }
                broadcastRoom(io, room);
                cb(ok({ on: !!player.incognito, alias: player.anonAlias ?? null }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Start Game ──────────────────────────────────────────────────
        socket.on('game:start', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                if (!host.isHost)
                    throw new Error('Only the host can start the game.');
                if (room.phase !== 'lobby')
                    throw new Error('Game is already in progress.');
                await launchGame(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Queue: Join Next Round ───────────────────────────────────────
        socket.on('queue:join', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (!player.isSpectator)
                    throw new Error('Only spectators can join the next-round queue.');
                if (player.isQueuedNextRound)
                    throw new Error('Already in queue.');
                const position = enqueueForNextRound(room, player.id);
                broadcastSystemMsg(io, room, `${shown(player)} joined the queue for next round (#${position}).`);
                broadcastQueueUpdated(io, room);
                broadcastRoom(io, room);
                cb(ok({ position }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Queue: Leave Next Round ──────────────────────────────────────
        socket.on('queue:leave', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (!player.isQueuedNextRound)
                    throw new Error('You are not in the queue.');
                dequeueFromNextRound(room, player.id);
                broadcastSystemMsg(io, room, `${shown(player)} left the next-round queue.`);
                broadcastQueueUpdated(io, room);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Switch: active player → spectator (lobby only) ──────────────
        socket.on('room:to-spectator', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (room.phase !== 'lobby' && room.phase !== 'game_over')
                    throw new Error('You can switch to spectator only in the lobby.');
                if (player.isSpectator)
                    throw new Error('Already a spectator.');
                becomeSpectator(room, player.id);
                socket.join(`spec:${room.id}`);
                const hidden = await applySpectatorInvisibility(player, socket.data.profileId ?? null);
                // "X switched to spectators" would announce exactly the moment they
                // vanish from the list, which is worse than not hiding them at all.
                if (!hidden)
                    broadcastSystemMsg(io, room, `${shown(player)} switched to spectators.`);
                broadcastRoom(io, room);
                cb?.(ok(null));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // ── Switch: spectator → active player ───────────────────────────
        // In the lobby: takes the next free seat immediately.
        // Mid-game: joins the next-round queue (auto-seated when the game ends).
        socket.on('room:to-player', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (!player.isSpectator)
                    throw new Error('Already a player.');
                if (room.phase !== 'lobby' && room.phase !== 'game_over') {
                    if (player.isQueuedNextRound)
                        throw new Error('Already in the next-round queue.');
                    const position = enqueueForNextRound(room, player.id);
                    broadcastSystemMsg(io, room, `${shown(player)} joined the queue for next round (#${position}).`);
                    broadcastQueueUpdated(io, room);
                    broadcastRoom(io, room);
                    cb?.(ok({ queued: true, position }));
                    return;
                }
                becomePlayer(room, player.id);
                socket.leave(`spec:${room.id}`);
                broadcastSystemMsg(io, room, `${shown(player)} joined the game (seat ${player.seat}).`);
                broadcastRoom(io, room);
                cb?.(ok({ queued: false, seat: player.seat }));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // ── Night Action ────────────────────────────────────────────────
        socket.on('game:action', async ({ targetId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                if (actor.isSpectator)
                    throw new Error('Spectators cannot perform night actions.');
                if (actor.isQueuedNextRound)
                    throw new Error('Not an active player.');
                submitNightAction(room, actor, targetId);
                deliverInvestigations(io, room);
                // Broadcast Mafia/Don kill choice to private Mafia chat so teammates see it
                if (actor.role === 'mafia' || actor.role === 'don') {
                    const target = room.players.get(targetId);
                    const label = actor.role === 'don' ? 'Don' : 'Mafia';
                    addMessage(room, createSystemMessage(`[${label}] ${shown(actor)} → ${target ? shown(target) : '?'}`, 'mafia'));
                }
                broadcastRoom(io, room);
                cb(ok(null));
                considerNightEnd(io, room);
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── «გასქიფვა»: lock the choice, or pass the night ──────
        socket.on('game:night_skip', async (_p, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                if (actor.isSpectator)
                    throw new Error('Spectators cannot perform night actions.');
                if (actor.isQueuedNextRound)
                    throw new Error('Not an active player.');
                skipNight(room, actor);
                if (actor.role === 'mafia' || actor.role === 'don') {
                    addMessage(room, createSystemMessage(`[${actor.role === 'don' ? 'Don' : 'Mafia'}] ${shown(actor)} → 🔒`, 'mafia'));
                }
                deliverInvestigations(io, room);
                broadcastRoom(io, room);
                cb?.(ok(null));
                if (room.phase === 'mafia_kill') {
                    if (allMafiaKillVotesSubmitted(room))
                        await finishPhase(io, room);
                }
                else {
                    considerNightEnd(io, room);
                }
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // ── Vote ────────────────────────────────────────────────────────
        socket.on('game:vote', async ({ targetId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const voter = getPlayerOrError(socket, room);
                if (voter.isSpectator)
                    throw new Error('Spectators cannot vote.');
                if (voter.isQueuedNextRound)
                    throw new Error('Not an active player.');
                submitVote(room, voter, targetId);
                // Votes are SECRET while the tribunal runs — never announce who voted
                // for whom live. The full breakdown is revealed by announceVoteResult
                // (game:vote_breakdown + journal messages) once voting ends.
                broadcastRoom(io, room);
                cb(ok(null));
                // Auto-advance when every eligible player has voted (not while paused)
                if (!room.isPaused && allVotesIn(room))
                    await finishPhase(io, room);
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Nominate ────────────────────────────────────────────────────
        socket.on('game:nominate', ({ nomineeId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                if (actor.isSpectator || actor.isQueuedNextRound)
                    throw new Error('Not an active player.');
                submitNomination(room, actor, nomineeId);
                const nominee = nomineeId ? room.players.get(nomineeId) : null;
                io.to(room.id).emit('game:nomination', {
                    nominatorId: actor.id,
                    nominatorName: shown(actor),
                    nomineeId: nomineeId ?? null,
                    nomineeName: nominee ? shown(nominee) : null,
                });
                if (nomineeId) {
                    broadcastSystemMsg(io, room, `⚖️ ${shown(actor)} nominated ${nominee ? shown(nominee) : '?'}`);
                }
                else {
                    broadcastSystemMsg(io, room, `${shown(actor)} withdrew their nomination.`);
                }
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Don Check (Don Mode) ────────────────────────────────────────
        socket.on('game:don_check', async ({ targetId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                submitDonCheck(room, actor, targetId ?? null);
                // Send result privately to Don
                if (targetId && room.donModeState?.donCheckResult !== null) {
                    const isSheriff = room.donModeState.donCheckResult;
                    const t = room.players.get(targetId);
                    const targetName = t ? shown(t) : '?';
                    io.to(socket.id).emit('game:don_check_result', { targetId, targetName, isSheriff });
                    broadcastSystemMsg(io, room, `🔍 Don has investigated a player.`);
                }
                else {
                    broadcastSystemMsg(io, room, `🔍 Don skipped the investigation.`);
                }
                cb(ok(null));
                await finishPhase(io, room);
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Don Mode: claim / release the წამყვანი (moderator) seat ──────
        socket.on('room:don_moderator', ({ claim }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (!room.settings.donMode)
                    throw new Error('Don რეჟიმი არ არის ჩართული.');
                if (!room.settings.donModerator)
                    throw new Error('წამყვანით თამაში გამორთულია.');
                if (room.phase !== 'lobby')
                    throw new Error('წამყვანის არჩევა მხოლოდ ლობიშია შესაძლებელი.');
                if (claim) {
                    if (room.donModeratorId && room.donModeratorId !== player.id) {
                        throw new Error('წამყვანის ადგილი უკვე დაკავებულია.');
                    }
                    room.donModeratorId = player.id;
                    broadcastSystemMsg(io, room, `♛ ${shown(player)} გახდა თამაშის წამყვანი.`);
                }
                else {
                    // The moderator themselves or the host can vacate the seat.
                    if (room.donModeratorId !== player.id && !player.isHost) {
                        throw new Error('მხოლოდ წამყვანს ან ჰოსტს შეუძლია ადგილის გათავისუფლება.');
                    }
                    if (room.donModeratorId) {
                        const prev = room.players.get(room.donModeratorId);
                        broadcastSystemMsg(io, room, `♛ წამყვანის ადგილი გათავისუფლდა${prev ? ` (${shown(prev)})` : ''}.`);
                    }
                    room.donModeratorId = null;
                }
                // Keep the playing seats numbered 1..N with the moderator last.
                reseatForDonModerator(room);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mafia Kill Vote (Don Mode) ──────────────────────────────────
        socket.on('game:mafia_kill_vote', async ({ targetId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                submitMafiaKillVote(room, actor, targetId);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Sheriff Check (Don Mode night) ──────────────────────────────
        socket.on('game:sheriff_check', async ({ targetId }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                submitSheriffCheck(room, actor, targetId ?? null);
                // Send the investigation result privately to the Sheriff.
                if (targetId && room.donModeState?.sheriffCheckResult !== null) {
                    const suspicious = room.donModeState.sheriffCheckResult;
                    const t = room.players.get(targetId);
                    const targetName = t ? shown(t) : '?';
                    io.to(socket.id).emit('game:sheriff_check_result', { targetId, targetName, suspicious });
                }
                // The step runs its full time (SHERIFF_STEP_SECONDS): ending it on the tap would set a living Sheriff apart from a dead one.
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Double Elimination Vote (Don Mode) ─────────────────────────
        socket.on('game:double_elim_vote', async ({ yes }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const voter = getPlayerOrError(socket, room);
                if (voter.isSpectator || voter.isQueuedNextRound)
                    throw new Error('Not an active player.');
                submitDoubleEliminationVote(room, voter, yes);
                broadcastRoom(io, room);
                cb(ok(null));
                if (!room.isPaused && allDoubleElimVotesSubmitted(room))
                    await finishPhase(io, room);
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Dev: Fill Bots (owner-only, lobby phase only) ───────────────
        socket.on('dev:fill_bots', async ({ count }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const actor = getPlayerOrError(socket, room);
                const profile = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
                if (profile?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                if (room.phase !== 'lobby')
                    throw new Error('Can only fill bots in lobby.');
                const existing = [...room.players.values()].filter(p => !p.isSpectator).length;
                const toAdd = Math.min(count, 20 - existing);
                if (toAdd <= 0)
                    throw new Error('Room already has enough players.');
                const botNames = ['Beka', 'Nino', 'Gio', 'Maka', 'Dato', 'Lika', 'Zura', 'Ana', 'Sandro', 'Tama',
                    'Keti', 'Nika', 'Mari', 'Irakli', 'Salome', 'Giorgi', 'Levan', 'Nana', 'Lasha', 'Elene'];
                const taken = new Set([...room.players.values()].map(p => p.name));
                let seatNum = Math.max(...[...room.players.values()].map(p => p.seat), 0);
                for (let i = 0; i < toAdd; i++) {
                    const name = botNames.find(n => !taken.has(n)) ?? `Bot${i + 1}`;
                    taken.add(name);
                    seatNum++;
                    const botId = `bot_${randomUUID()}`;
                    const bot = {
                        id: botId, name, avatar: '🤖', avatarUrl: null, socketId: `bot_socket_${botId}`,
                        isHost: false, isAlive: true, isConnected: true, isReady: true,
                        role: null, team: null, voteTarget: null, hasActedThisPhase: false,
                        seat: seatNum, joinedAt: Date.now(), profileId: null,
                        isSpectator: false, isQueuedNextRound: false, queuePosition: null,
                        lastWill: null, isModerator: false, moderatorLevel: null,
                        deathType: null, foulCount: 0, isBot: true,
                    };
                    room.players.set(botId, bot);
                }
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Dev: Remove Bots (owner-only) ────────────────────────────────
        socket.on('dev:clear_bots', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const profile = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
                if (profile?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                if (room.phase !== 'lobby')
                    throw new Error('Can only clear bots in lobby.');
                for (const [id, p] of room.players) {
                    if (p.isBot)
                        room.players.delete(id);
                }
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Skip Phase ──────────────────────────────────────────────────
        socket.on('game:skip', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                const isDonModerator = room.settings.donMode && room.donModeratorId === host.id;
                if (!host.isHost && !isDonModerator)
                    throw new Error('Only the host can skip phases.');
                if (room.phase === 'lobby' || room.phase === 'game_over')
                    throw new Error('Cannot skip this phase.');
                // During speech phase: host can only skip another player's turn if hostSkipPrivilege is enabled.
                // Don mode: the host and the წამყვანი moderate every turn by design.
                if (room.phase === 'speech' && !isDonModerator && !room.settings.donMode) {
                    const currentSpeakerId = room.speechOrder[room.currentSpeakerIdx ?? 0] ?? null;
                    const isOwnTurn = host.id === currentSpeakerId;
                    if (!isOwnTurn && !room.settings.hostSkipPrivilege) {
                        throw new Error('Host skip privilege is not enabled for this room.');
                    }
                }
                await finishPhase(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Speech Pass (current speaker skips own turn) ─────────────────
        socket.on('game:speech_pass', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (room.phase !== 'speech' && room.phase !== 'final_words')
                    throw new Error('Can only pass during speech phase.');
                if (room.phase === 'final_words') {
                    // The player sent away may end their own last minute early.
                    if (player.id !== room.deathSpeakerId)
                        throw new Error('Only the player giving final words can end them.');
                }
                else {
                    if (!player.isAlive || player.isSpectator)
                        throw new Error('Only alive players can pass.');
                    const currentSpeakerId = room.speechOrder?.[room.currentSpeakerIdx ?? 0];
                    if (player.id !== currentSpeakerId)
                        throw new Error('Only the current speaker can pass.');
                }
                await finishPhase(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Day Skip Vote ───────────────────────────────────────────────
        socket.on('game:day_skip_vote', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (room.phase !== 'day')
                    throw new Error('Can only skip during day phase.');
                if (!player.isAlive || player.isSpectator)
                    throw new Error('Cannot vote to skip.');
                if (room.daySkipVotes.includes(player.id))
                    throw new Error('Already voted to skip.');
                room.daySkipVotes.push(player.id);
                const alivePlayers = [...room.players.values()].filter(p => p.isAlive && !p.isSpectator);
                const skipNeeded = Math.min(3, alivePlayers.length);
                if (room.daySkipVotes.length >= skipNeeded) {
                    await finishPhase(io, room);
                }
                else {
                    broadcastRoom(io, room);
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Skip Defense (current defense candidate skips own turn) ─────────
        socket.on('game:skip-defense', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (room.phase !== 'trial_defense')
                    throw new Error('Not in trial defense phase.');
                if (!player.isAlive || player.isSpectator)
                    throw new Error('Only alive players can skip defense.');
                const tds = room.trialDefenseState;
                if (!tds)
                    throw new Error('No trial defense in progress.');
                const currentCandidateId = tds.candidateIds[tds.currentCandidateIdx];
                const isHost = player.isHost;
                if (player.id !== currentCandidateId && !isHost) {
                    throw new Error('Only the current defense candidate (or host) can skip.');
                }
                await finishPhase(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Issue Foul (presser interrupts current speaker for 6 seconds) ───
        socket.on('game:foul', async (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const presser = getPlayerOrError(socket, room);
                if (room.phase !== 'speech')
                    throw new Error('Fouls can only be issued during speech phase.');
                if (!presser.isAlive || presser.isSpectator)
                    throw new Error('Only alive players can issue fouls.');
                const currentSpeakerId = room.speechOrder[room.currentSpeakerIdx];
                if (presser.id === currentSpeakerId)
                    throw new Error('The current speaker cannot foul themselves.');
                // Only one active foul at a time
                if (room.activeFoul && Date.now() < room.activeFoul.endsAt) {
                    throw new Error('A foul is already active. Wait for it to expire.');
                }
                const speaker = room.players.get(currentSpeakerId ?? '');
                if (!speaker)
                    throw new Error('No active speaker found.');
                // Track fouls on the PRESSER (the player who pressed the foul button)
                presser.foulCount = (presser.foulCount ?? 0) + 1;
                if (presser.foulCount >= 4) {
                    // 4th foul: the player gets the SAME 6-second word window as fouls
                    // 1-3 — say your piece — and is eliminated when it expires. (An
                    // instant drop made pressing the 4th foul pointless: you'd die
                    // before saying anything.)
                    const fatalEndsAt = Date.now() + 6000;
                    room.activeFoul = { playerId: presser.id, endsAt: fatalEndsAt };
                    broadcastSystemMsg(io, room, `⚠️ ${shown(presser)}: ფოლი #4 — ბოლო სიტყვა (6 წმ), შემდეგ გარიცხვა`);
                    // Open the presser's mic for the fatal word (mesh + LiveKit).
                    enforceVoicePhaseRules(io, room);
                    broadcastRoom(io, room);
                    const fatalRoomId = room.id;
                    setTimeout(async () => {
                        const liveRoom = getRoom(fatalRoomId);
                        if (!liveRoom)
                            return;
                        // Only act if this exact fatal window is still the active one.
                        if (liveRoom.activeFoul?.playerId !== presser.id || liveRoom.activeFoul.endsAt !== fatalEndsAt)
                            return;
                        liveRoom.activeFoul = null;
                        const dying = liveRoom.players.get(presser.id);
                        if (!dying || !dying.isAlive || liveRoom.phase === 'game_over') {
                            enforceVoicePhaseRules(io, liveRoom);
                            broadcastRoom(io, liveRoom);
                            return;
                        }
                        dying.isAlive = false;
                        dying.deathType = 'foul';
                        liveRoom.votes.delete(dying.id); // a vote cast before falling does not count
                        liveRoom.nightActions.delete(dying.id);
                        broadcastSystemMsg(io, liveRoom, `⚠️ ${shown(dying)}: ფოლი #4 — გარიცხულია!`);
                        if (checkWin(liveRoom)) {
                            timerService.stop(liveRoom.id);
                            setPhase(liveRoom, 'game_over');
                            await emitGameOver(io, liveRoom);
                        }
                        else if (liveRoom.phase === 'speech' && liveRoom.speechOrder[liveRoom.currentSpeakerIdx] === dying.id) {
                            await finishPhase(io, liveRoom); // their own turn came up while the word ran out
                            return;
                        }
                        else if (!liveRoom.isPaused && allVotesIn(liveRoom)) {
                            await finishPhase(io, liveRoom);
                            return;
                        }
                        broadcastRoom(io, liveRoom);
                        enforceVoicePhaseRules(io, liveRoom);
                        considerNightEnd(io, liveRoom);
                    }, 6000);
                    cb(ok(null));
                    return;
                }
                // Activate the foul window: presser gets 6 seconds to speak
                const foulEndsAt = Date.now() + 6000;
                room.activeFoul = { playerId: presser.id, endsAt: foulEndsAt };
                broadcastSystemMsg(io, room, `⚠️ ${shown(presser)}: ფოლი #${presser.foulCount}/3`);
                // Give the presser voice access for the foul window. enforceVoicePhaseRules
                // re-applies the speech rules for BOTH mesh and LiveKit users, and its
                // foul check unmutes the presser (activeFoul is set above).
                enforceVoicePhaseRules(io, room);
                // Expire the foul after 6 seconds and re-mute presser
                const foulRoomId = room.id;
                setTimeout(() => {
                    const liveRoom = getRoom(foulRoomId);
                    if (!liveRoom)
                        return;
                    if (liveRoom.activeFoul?.playerId === presser.id && liveRoom.activeFoul.endsAt === foulEndsAt) {
                        liveRoom.activeFoul = null;
                        if (liveRoom.phase === 'speech') {
                            // Foul window over — re-mute the presser (mesh + LiveKit).
                            enforceVoicePhaseRules(io, liveRoom);
                            broadcastRoom(io, liveRoom);
                        }
                    }
                }, 6000);
                broadcastRoom(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Set Last Will ────────────────────────────────────────────────────
        socket.on('game:set_will', ({ text }, cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                if (!player.isAlive)
                    throw new Error('Eliminated players cannot change their last will.');
                player.lastWill = text.slice(0, 200);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Pause / Resume Timer ─────────────────────────────────────────────
        socket.on('game:pause', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                const isDonModerator = room.settings.donMode && room.donModeratorId === host.id;
                if (!host.isHost && !isDonModerator)
                    throw new Error('Only the host can pause.');
                if (room.phase === 'lobby' || room.phase === 'game_over')
                    throw new Error('Cannot pause now.');
                if (room.isPaused) {
                    room.isPaused = false;
                    timerService.resume(room.id);
                    broadcastSystemMsg(io, room, '▶ Game resumed.');
                    considerNightEnd(io, room);
                    if (allVotesIn(room))
                        void finishPhase(io, room);
                }
                else {
                    room.isPaused = true;
                    timerService.pause(room.id);
                    broadcastSystemMsg(io, room, '⏸ Game paused by host.');
                }
                broadcastRoom(io, room);
                cb(ok({ isPaused: room.isPaused }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Leaderboard ──────────────────────────────────────────────────────
        socket.on('leaderboard:get', async (cb) => {
            try {
                cb(ok(await getLeaderboard()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Terminate Game (host-only, resets to lobby) ─────────────────
        socket.on('game:terminate', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                if (!host.isHost)
                    throw new Error('Only the host can terminate the game.');
                if (room.phase === 'lobby')
                    throw new Error('No active game to terminate.');
                timerService.stop(room.id);
                cancelNightEnd(room.id);
                resetGameState(room);
                room.phase = 'lobby';
                room.day = 0;
                room.timer = 0;
                room.maxTimer = 0;
                // Queued spectators were promised a seat next round — honour it even on
                // terminate: promote them into the player pool (next free seats).
                const promotedOnTerminate = promoteQueuedPlayers(room);
                for (const p of room.players.values()) {
                    p.role = null;
                    p.team = null;
                    p.isAlive = !p.isSpectator;
                    p.isReady = false;
                    p.voteTarget = null;
                    p.hasActedThisPhase = false;
                    p.deathType = null;
                }
                if (promotedOnTerminate.length > 0) {
                    broadcastSystemMsg(io, room, `${promotedOnTerminate.map(shown).join(', ')} joined from the queue.`);
                    broadcastQueueUpdated(io, room);
                }
                broadcastSystemMsg(io, room, 'The host terminated the game. Returning to lobby.');
                broadcastRoom(io, room);
                // Clear all phase-based force mutes so lobby voice works normally
                io.to(room.id).emit('voice:reset');
                enforceVoicePhaseRules(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Restart ─────────────────────────────────────────────────────
        socket.on('game:restart', (cb) => {
            try {
                const room = getRoomFromSocket(socket);
                const host = getPlayerOrError(socket, room);
                if (!host.isHost)
                    throw new Error('Only the host can restart.');
                // Stop any running timers immediately so stale onComplete callbacks cannot fire
                timerService.stop(room.id);
                // Full game-state wipe — only room-level fields persist (id, code, players, settings)
                cancelNightEnd(room.id);
                resetGameState(room);
                room.phase = 'lobby';
                room.day = 0;
                room.timer = 0;
                room.maxTimer = 0;
                // Promote queued players into lobby seats before resetting state
                const promoted = promoteQueuedPlayers(room);
                for (const p of room.players.values()) {
                    p.role = null;
                    p.team = null;
                    p.isAlive = !p.isSpectator;
                    p.isReady = false;
                    p.voteTarget = null;
                    p.hasActedThisPhase = false;
                    p.deathType = null;
                    p.lastWill = null;
                }
                if (promoted.length > 0) {
                    const names = promoted.map(shown).join(', ');
                    broadcastSystemMsg(io, room, `${names} joined from the queue and will play next round!`);
                    broadcastQueueUpdated(io, room);
                }
                broadcastSystemMsg(io, room, 'The host has restarted the room. Prepare for a new game.');
                broadcastRoom(io, room);
                // Clear all phase-based force mutes so lobby voice works normally
                io.to(room.id).emit('voice:reset');
                enforceVoicePhaseRules(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Chat ────────────────────────────────────────────────────────
        socket.on('chat:send', async (data, cb) => {
            try {
                const parsed = ChatSchema.parse(data);
                const room = getRoomFromSocket(socket);
                const player = getPlayerOrError(socket, room);
                // Check mute
                const profileId = socket.data.profileId;
                if (profileId) {
                    const mute = await getActiveMute(profileId);
                    if (mute)
                        throw new Error(`You are muted until ${new Date(mute.expiresAt).toLocaleString()}. Reason: ${mute.reason}`);
                }
                // ── automatic filter ──
                // Flags for a human; only blocks the two categories where the message
                // itself is the harm (a slur, a repeated flood). It never bans: an
                // automatic ban turns a false positive into a lost player.
                if (profileId) {
                    const verdict = inspectMessage(profileId, parsed.text);
                    if (verdict.flag) {
                        const me = await getPlayer(profileId);
                        const recentChat = room.chat.slice(-20).map(m => ({
                            at: m.timestamp, name: m.senderName, text: m.text, isTarget: m.senderId === player.id,
                        }));
                        recentChat.push({ at: Date.now(), name: player.name, text: parsed.text, isTarget: true });
                        createReport('system', 'ავტომატური ფილტრი', profileId, me?.username ?? player.name, room.id, 'other', verdict.reason, recentChat, verdict.flag).then(() => notifyMods(io, 'new_report', `ავტო-flag: ${me?.username ?? player.name} — ${verdict.reason}`, me?.username ?? player.name))
                            .catch(() => { });
                        if (verdict.block)
                            throw new Error('შეტყობინება დაიბლოკა ავტომატური ფილტრით.');
                    }
                }
                const validationError = validateChat(room, player, parsed.channel);
                if (validationError)
                    throw new Error(validationError);
                const chatKey = socket.data.profileId ?? socket.id;
                const chatCheck = chatRateOk(chatKey, parsed.text);
                if (!chatCheck.ok)
                    throw new Error(chatCheck.error);
                const profile = profileId ? await getPlayer(profileId) : null;
                const msg = createPlayerMessage(player, parsed.text, parsed.channel, profile?.isModerator ?? false);
                addMessage(room, msg);
                if (parsed.channel === 'mafia') {
                    for (const p of room.players.values()) {
                        if (p.team === 'mafia' && p.socketId)
                            io.to(p.socketId).emit('chat:new', msg);
                    }
                }
                else if (parsed.channel === 'yakuza') {
                    for (const p of room.players.values()) {
                        if (p.team === 'yakuza' && p.socketId)
                            io.to(p.socketId).emit('chat:new', msg);
                    }
                }
                else if (parsed.channel === 'dead') {
                    for (const p of room.players.values()) {
                        if (!p.isAlive && !p.isSpectator && p.socketId) {
                            io.to(p.socketId).emit('chat:new', msg);
                        }
                    }
                }
                else if (parsed.channel === 'spectator') {
                    for (const p of room.players.values()) {
                        if (p.isSpectator && p.socketId)
                            io.to(p.socketId).emit('chat:new', msg);
                    }
                }
                else {
                    io.to(room.id).emit('chat:new', msg);
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Kick from room ──────────────────────────────────────────
        socket.on('mod:kick_from_room', async ({ targetProfileId, roomId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                const priv = isPrivateRoom(room);
                const target = getPlayerByProfile(room, targetProfileId);
                if (!target)
                    throw new Error('Player not found in room.');
                if (await modEject(io, room, target.id, { reason: `Removed by moderator. Reason: ${reason}` })) {
                    // out of the running game
                }
                else if (target.socketId) {
                    const targetSock = io.sockets.sockets.get(target.socketId);
                    if (targetSock) {
                        targetSock.emit('kicked', { reason: `Removed by moderator. Reason: ${reason}` });
                        handleVoiceLeave(io, target.socketId);
                        handlePlayerLeave(io, targetSock, roomId, target.id);
                    }
                    else {
                        removePlayer(room, target.id);
                        if (room.players.size > 0) {
                            broadcastSystemMsg(io, room, `${shown(target)} was removed by a moderator.`);
                            broadcastRoom(io, room);
                        }
                    }
                }
                else {
                    removePlayer(room, target.id);
                    if (room.players.size > 0) {
                        broadcastSystemMsg(io, room, `${shown(target)} was removed by a moderator.`);
                        broadcastRoom(io, room);
                    }
                }
                await logKick(modProfileId, mod.username, target.profileId ?? targetProfileId, target.name, roomId, reason, priv);
                cb(ok(null));
                notifyMods(io, 'mod_kick', `${mod.username} kicked ${target.name} from room`, target.name, priv).catch(() => { });
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Kick player (any room) ──────────────────────────────────
        socket.on('mod:kick_player', async ({ targetProfileId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const targetProfile = await getPlayer(targetProfileId);
                if (targetProfile && targetProfile.moderatorLevel) {
                    const targetRank = ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(targetProfile.moderatorLevel);
                    const modRank = mod.moderatorLevel ? ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(mod.moderatorLevel) : -1;
                    if (targetRank >= modRank)
                        throw new Error('Cannot kick a moderator of equal or higher rank.');
                }
                await kickProfileFromAnyRoom(io, mod, modProfileId, targetProfileId, reason);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Get active rooms ────────────────────────────────────────
        socket.on('mod:get_active_rooms', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok(getAllRooms().filter(r => mod.moderatorLevel === 'owner' || !isPrivateRoom(r)).map(toRoomListItem)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Ban ─────────────────────────────────────────────────────
        socket.on('mod:ban', async ({ targetProfileId, reason, duration }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                const targetForRankCheck = await getPlayer(targetProfileId);
                if (targetForRankCheck && targetForRankCheck.moderatorLevel) {
                    const targetRank = ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(targetForRankCheck.moderatorLevel);
                    const modRank = mod.moderatorLevel ? ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(mod.moderatorLevel) : -1;
                    if (targetRank >= modRank)
                        throw new Error('Cannot ban a moderator of equal or higher rank.');
                }
                const tooLong = banRefusal(mod.moderatorLevel, duration);
                if (tooLong)
                    throw new Error(tooLong);
                const ban = await banPlayer(modProfileId, mod.username, targetProfileId, reason, duration);
                // Disconnect target from all rooms
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock) {
                    targetSock.emit('ban:received', { reason, expiresAt: ban.expiresAt });
                    const { roomId: targetRoomId, playerId: targetPlayerId } = targetSock.data;
                    if (targetRoomId && targetPlayerId) {
                        const banned = getRoom(targetRoomId);
                        if (!(banned && await modEject(io, banned, targetPlayerId, null)))
                            handlePlayerLeave(io, targetSock, targetRoomId, targetPlayerId);
                    }
                    targetSock.disconnect(true);
                }
                cb(ok(null));
                // Notify mods in background — don't block the ack
                getPlayer(targetProfileId).then(target => {
                    notifyMods(io, 'mod_ban', `${mod.username} banned ${target?.username ?? '?'}`, target?.username).catch(() => { });
                }).catch(() => { });
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Unban ───────────────────────────────────────────────────
        socket.on('mod:unban', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                await unbanPlayer(modProfileId, mod.username, targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Mute ────────────────────────────────────────────────────
        socket.on('mod:mute', async ({ targetProfileId, reason, duration }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'mute'))
                    throw new Error('Insufficient permissions.');
                await assertOutranks(mod, targetProfileId);
                const mute = await mutePlayer(modProfileId, mod.username, targetProfileId, reason, duration);
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock) {
                    targetSock.emit('mute:received', { reason, expiresAt: mute.expiresAt });
                }
                cb(ok(null));
                getPlayer(targetProfileId).then(target => {
                    notifyMods(io, 'mod_mute', `${mod.username} muted ${target?.username ?? '?'}`, target?.username).catch(() => { });
                }).catch(() => { });
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Unmute ──────────────────────────────────────────────────
        socket.on('mod:unmute', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'mute'))
                    throw new Error('Insufficient permissions.');
                await unmutePlayer(modProfileId, mod.username, targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Warn ────────────────────────────────────────────────────
        socket.on('mod:warn', async ({ targetProfileId, reason, category }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'warn'))
                    throw new Error('Insufficient permissions.');
                const target = await getPlayer(targetProfileId);
                if (target && target.moderatorLevel) {
                    const targetRank = ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(target.moderatorLevel);
                    const modRank = mod.moderatorLevel ? ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(mod.moderatorLevel) : -1;
                    if (targetRank >= modRank)
                        throw new Error('Cannot warn a moderator of equal or higher rank.');
                }
                const warnCat = (category ?? 'other');
                const warning = await warnPlayer(modProfileId, mod.username, targetProfileId, reason, warnCat);
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock) {
                    targetSock.emit('warning:received', { reason, category: warnCat, moderatorName: mod.username });
                }
                cb(ok(null));
                notifyMods(io, 'mod_warn', `${mod.username} warned ${target?.username ?? '?'}`, target?.username).catch(() => { });
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Get data ────────────────────────────────────────────────
        socket.on('mod:get_reports', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok(await getReports(mod.moderatorLevel === 'owner')));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_rooms', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok(getAllRooms().filter(r => mod.moderatorLevel === 'owner' || !isPrivateRoom(r)).map(toRoomListItem)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_players', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                // A hidden owner reads as offline to every other member of staff.
                cb(ok((await getModPlayers()).map(p => hiddenOnlineFrom(p.id, mod.id)
                    ? { ...p, isOnline: false, playerStatus: 'offline', lastSeenAt: 0 }
                    : p.playerStatus === 'spectating' && hiddenAtTableFrom(p.id, mod.id) ? { ...p, playerStatus: 'online' } : p)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_banned_players', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok(await getBannedPlayers()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_logs', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_logs'))
                    throw new Error('Insufficient permissions.');
                cb(ok(await getLogs(mod.moderatorLevel === 'owner')));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:resolve_report', async ({ reportId, status, notes }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'resolve_reports'))
                    throw new Error('Insufficient permissions.');
                await resolveReport(modProfileId, reportId, status, notes);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Terminate any room's game ───────────────────────────────
        socket.on('mod:terminate_game', async ({ roomId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'ban_long'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                if (room.phase === 'lobby')
                    throw new Error('No active game to terminate.');
                timerService.stop(room.id);
                cancelNightEnd(room.id);
                resetGameState(room);
                room.phase = 'lobby';
                room.day = 0;
                room.timer = 0;
                room.maxTimer = 0;
                for (const p of room.players.values()) {
                    p.role = null;
                    p.team = null;
                    p.isAlive = true;
                    p.isReady = false;
                    p.voteTarget = null;
                    p.hasActedThisPhase = false;
                    p.deathType = null;
                }
                broadcastSystemMsg(io, room, `A moderator terminated the game. Reason: ${reason || 'Rule violation'}`);
                broadcastRoom(io, room);
                io.to(room.id).emit('voice:reset');
                enforceVoicePhaseRules(io, room);
                await logKick(modProfileId, mod.username, roomId, room.code, roomId, `Terminated game: ${reason || 'Rule violation'}`);
                await notifyMods(io, 'mod_kick', `${mod.username} terminated game in room ${room.code}`, room.code, isPrivateRoom(room));
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Close Room (permanently removes room, kicks all players) ─
        socket.on('mod:close_room', async ({ roomId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                if (!modProfileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(modProfileId);
                if (!mod || !canDo(mod, 'ban_long'))
                    throw new Error('Insufficient permissions. Admin+ required.');
                /*
                 * A hosted table closes differently.
                 *
                 * It is not in `getRoom` — it lives in the hosted-mafia service — and
                 * dissolving it is what "close" means there. Without this branch the
                 * panel could list a hosted table and then refuse to close it with
                 * "Room not found", which is worse than not listing it at all.
                 */
                if (isHostedMatch(roomId)) {
                    const hosted = listMatchesForMod().find(h => h.id === roomId);
                    if (hosted?.isPrivate && mod.moderatorLevel !== 'owner')
                        throw new Error(E_PRIVATE_ROOM);
                    const m = dissolveHostedMatch(roomId, modProfileId);
                    if (!m)
                        throw new Error('Room not found.');
                    broadcastHostedState(io, roomId);
                    broadcastHostedList(io);
                    const names = hosted?.players.map(p => p.name).join(', ') ?? '';
                    await logKick(modProfileId, mod.username, roomId, m.code, roomId, `Closed hosted table: ${reason || 'No reason given'}`, !!hosted?.isPrivate);
                    await notifyMods(io, 'mod_kick', `${mod.username} closed hosted table ${m.code} (${names})`, m.code, !!hosted?.isPrivate);
                    cb(ok(null));
                    return;
                }
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                const priv = isPrivateRoom(room);
                const code = room.code;
                const playerNames = [...room.players.values()].map(p => p.name).join(', ');
                closeRoom(io, room, reason || 'Closed by moderator');
                await logKick(modProfileId, mod.username, roomId, code, roomId, `Closed room: ${reason || 'No reason given'}`, priv);
                await notifyMods(io, 'mod_kick', `${mod.username} closed room ${code} (${playerNames})`, code, priv);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Dashboard Stats ──────────────────────────────────────────
        socket.on('mod:get_dashboard', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                const { openReports, recentBans, newUsersToday, avgMatchSeconds } = await getDashboardDbStats();
                // Both kinds of table. `getAllRooms` is classic mafia's map only, and
                // hosted mafia keeps its own — which is why a hosted table with nine
                // people in it counted as zero active rooms.
                const rooms = getAllRooms();
                const hosted = listMatchesForMod();
                let voiceUsers = 0;
                for (const [, voices] of _spaceVoice) {
                    for (const sid of voices.keys())
                        if (!hiddenAtTableFrom(io.sockets.sockets.get(sid)?.data.profileId, mod.id))
                            voiceUsers++;
                }
                cb(ok({
                    // Hidden people are not counted for anybody else; a hidden viewer still counts themselves.
                    onlinePlayers: getOnlineCount() + (appearsOffline(mod.id) && isOnlineRaw(mod.id) ? 1 : 0),
                    spectatingPlayers: getSpectatingCount(),
                    activeRooms: rooms.length + hosted.length,
                    openReports,
                    recentBans,
                    peakOnline: getPeakOnline(),
                    newUsersToday,
                    avgMatchSeconds,
                    voiceUsers,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Live Rooms (NO roles/teams) ─────────────────────────────
        socket.on('mod:get_rooms_live', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                const owner = mod.moderatorLevel === 'owner';
                const rooms = getAllRooms().filter(r => owner || !isPrivateRoom(r));
                const unseen = (pid) => !!pid && hiddenAtTableFrom(pid, mod.id);
                const result = rooms.map(room => {
                    const hostPlayer = getHostPlayer(room);
                    const players = Array.from(room.players.values())
                        .filter(p => !p.isSpectator && !unseen(p.profileId))
                        .map(p => ({
                        id: p.id,
                        name: p.name,
                        seat: p.seat,
                        isAlive: p.isAlive,
                        isConnected: p.isConnected,
                        profileId: p.profileId ?? null,
                        // role and team intentionally omitted — never expose before game_over
                    }));
                    return {
                        id: room.id,
                        code: room.code,
                        phase: room.phase,
                        day: room.day,
                        timer: room.timer,
                        maxTimer: room.maxTimer,
                        playerCount: players.length,
                        hostName: unseen(hostPlayer?.profileId) ? '—' : hostPlayer?.name ?? '?',
                        isPrivate: isPrivateRoom(room),
                        isPaused: room.isPaused,
                        players,
                        kind: 'classic',
                    };
                });
                /*
                 * Hosted tables, shown beside the classic ones.
                 *
                 * Mapped into the same shape rather than given a list of their own: a
                 * moderator wants one place that answers "what is running right now",
                 * and two lists is two places to forget to look. The fields that do not
                 * translate are filled honestly — a hosted table has no engine timer,
                 * because a human is the timer.
                 */
                for (const h of listMatchesForMod()) {
                    if (!owner && h.isPrivate)
                        continue;
                    result.push({
                        id: h.id,
                        code: h.code,
                        phase: h.phase,
                        day: h.round,
                        timer: 0,
                        maxTimer: 0,
                        playerCount: h.players.filter(p => !unseen(p.profileId)).length,
                        hostName: h.players.some(p => p.name === h.hostName && unseen(p.profileId)) ? '—' : h.hostName,
                        isPrivate: h.isPrivate,
                        isPaused: false,
                        players: h.players.filter(p => !unseen(p.profileId)).map((p) => ({
                            id: p.id, name: p.name, seat: p.seat,
                            isAlive: p.isAlive, isConnected: p.isConnected, profileId: p.profileId,
                        })),
                        kind: 'hosted',
                    });
                }
                cb(ok(result));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Pause Timer ──────────────────────────────────────────────
        socket.on('mod:pause_timer', async ({ roomId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                if (room.phase === 'lobby' || room.phase === 'game_over')
                    throw new Error('No active game timer.');
                timerService.pause(room.id);
                room.isPaused = true;
                broadcastSystemMsg(io, room, `⏸ A moderator paused the timer.`);
                broadcastRoom(io, room);
                await addModLog('pause_timer', modProfileId, mod.username, roomId, room.code, roomId, 'Mod pause');
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Resume Timer ─────────────────────────────────────────────
        socket.on('mod:resume_timer', async ({ roomId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                timerService.resume(room.id);
                room.isPaused = false;
                broadcastSystemMsg(io, room, `▶ A moderator resumed the timer.`);
                broadcastRoom(io, room);
                await addModLog('resume_timer', modProfileId, mod.username, roomId, room.code, roomId, 'Mod resume');
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Force Phase ──────────────────────────────────────────────
        socket.on('mod:force_phase', async ({ roomId, phase }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_long'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                if (phase === 'game_over')
                    throw new Error('Use terminate to end a game.');
                const allowed = ['night', 'morning', 'day', 'speech', 'voting'];
                if (!allowed.includes(phase))
                    throw new Error('Invalid phase.');
                if (room.phase === 'lobby' || room.phase === 'game_over')
                    throw new Error('No game is running.');
                timerService.stop(room.id);
                cancelNightEnd(room.id);
                // A death still waiting for its last words happens now.
                const dying = room.deathSpeakerId ? room.players.get(room.deathSpeakerId) : null;
                if (dying)
                    dying.isAlive = false;
                room.deathSpeakerId = null;
                room.finalWordsReason = null;
                room.isPaused = false;
                setPhase(room, phase);
                broadcastSystemMsg(io, room, `⚡ A moderator forced phase: ${phase}.`);
                broadcastRoom(io, room);
                enforceVoicePhaseRules(io, room);
                startPhaseTimer(io, room);
                await addModLog('force_phase', modProfileId, mod.username, roomId, room.code, roomId, `Force phase: ${phase}`);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: System Message to Room ───────────────────────────────────
        socket.on('mod:system_message', async ({ roomId, message }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                const text = message.trim().slice(0, 300);
                if (!text)
                    throw new Error('Message cannot be empty.');
                broadcastSystemMsg(io, room, `[MOD] ${text}`);
                await addModLog('system_message', modProfileId, mod.username, roomId, room.code, roomId, text);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Broadcast to All Rooms ───────────────────────────────────
        socket.on('mod:broadcast', async ({ message }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                const text = message.trim().slice(0, 300);
                if (!text)
                    throw new Error('Message cannot be empty.');
                for (const room of getAllRooms()) {
                    broadcastSystemMsg(io, room, `[BROADCAST] ${text}`);
                }
                io.emit('mod:notification', { type: 'broadcast', message: `[BROADCAST] ${text}` });
                await addModLog('broadcast', modProfileId, mod.username, 'all', 'all', null, text);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Global Announcement (banner / popup to EVERY connected user) ──
        socket.on('mod:announce', async ({ message, style }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                const text = message.trim().slice(0, 300);
                if (!text)
                    throw new Error('Message cannot be empty.');
                const safeStyle = style === 'popup' ? 'popup' : 'banner';
                io.emit('system:announce', { id: randomUUID(), message: text, style: safeStyle });
                await addModLog('broadcast', modProfileId, mod.username, 'all', 'all', null, `Announce (${safeStyle}): ${text}`);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Toggle Maintenance Mode ──────────────────────────────────
        socket.on('mod:toggle_maintenance', async ({ enabled }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_long'))
                    throw new Error('Insufficient permissions.');
                maintenanceMode = enabled;
                io.emit('maintenance:status', { enabled });
                await addModLog('broadcast', modProfileId, mod.username, 'system', 'system', null, `Maintenance mode: ${enabled}`);
                cb(ok({ enabled }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_maintenance', async (cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok({ enabled: maintenanceMode }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Watching unseen: admins and the owner (not moderators, not senior moderators) choose, each time they sit down to
        // watch a table, whether the others see them. The client asks them first and sends the answer here. ──────────────
        socket.on('mod:set_watch_hidden', async ({ enabled }, cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || (mod.moderatorLevel !== 'owner' && mod.moderatorLevel !== 'admin'))
                    throw new Error('Admins only.');
                setWatchHidden(pid, !!enabled);
                refreshP2PHidden(io, pid);
                refreshCfHidden(io, pid);
                cb?.(ok({ enabled: !!enabled }));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // ── Owner stealth: Invisible Mode ─────────────────────────────────
        socket.on('mod:set_invisible', async ({ enabled }, cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                setInvisible(pid, !!enabled);
                refreshP2PHidden(io, pid);
                refreshCfHidden(io, pid);
                broadcastOnlineCount(io); // others' online count drops/rises accordingly
                cb(ok({ enabled: !!enabled }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_invisible', async (cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                cb(ok({ enabled: isInvisible(pid) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Owner stealth: "Offline" status (presence only; stored) ───────
        socket.on('mod:set_offline', async ({ enabled }, cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                await saveAppearOffline(pid, !!enabled);
                broadcastOnlineCount(io);
                cb?.(ok({ enabled: isOffline(pid) }));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('mod:get_offline', async (cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                cb?.(ok({ enabled: isOffline(pid) }));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // ── Owner stealth: Ghost Mode (extends Invisible) ─────────────────
        socket.on('mod:set_ghost', async ({ enabled }, cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                setGhost(pid, !!enabled); // enabling also forces invisible on
                refreshP2PHidden(io, pid);
                refreshCfHidden(io, pid);
                broadcastOnlineCount(io);
                cb(ok({ ghost: isGhost(pid), invisible: isInvisible(pid) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:get_ghost', async (cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                cb(ok({ ghost: isGhost(pid), invisible: isInvisible(pid) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Player Detail ────────────────────────────────────────────
        socket.on('mod:get_player_detail', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                const detail = await getPlayerDetail(targetProfileId);
                cb(ok(detail));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Get Player Auth Info (owner only) ─────────────────────────
        socket.on('mod:get_player_auth_info', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const accounts = await sql `
          SELECT provider, email, display_name, provider_user_id, created_at
          FROM auth_accounts WHERE user_id = ${targetProfileId}
          ORDER BY created_at ASC
        `;
                cb(ok({ accounts }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Add Note ─────────────────────────────────────────────────
        socket.on('mod:add_note', async ({ targetProfileId, note }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                await addModNote(modProfileId, mod.username, targetProfileId, note);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Freeze / Unfreeze Account ────────────────────────────────
        socket.on('mod:freeze_account', async ({ targetProfileId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                await assertOutranks(mod, targetProfileId);
                await freezeAccount(modProfileId, mod.username, targetProfileId, reason);
                await notifyMods(io, 'mod_freeze', `${mod.username} froze account of ${targetProfileId}`, targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:unfreeze_account', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                await unfreezeAccount(modProfileId, mod.username, targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Rename Player ────────────────────────────────────────────
        socket.on('mod:rename_player', async ({ targetProfileId, newName, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                await assertOutranks(mod, targetProfileId);
                await renamePlayer(modProfileId, mod.username, targetProfileId, newName, reason);
                await notifyMods(io, 'mod_rename', `${mod.username} renamed player`, targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Voice Mute Room ──────────────────────────────────────────
        socket.on('mod:voice_mute_room', async ({ roomId, reason }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                assertRoomOpenTo(mod, room);
                io.to(room.id).emit('voice:force-mute', { reason: reason || 'Muted by moderator' });
                broadcastSystemMsg(io, room, `🔇 A moderator muted all voice in this room.`);
                await addModLog('kick', modProfileId, mod.username, roomId, room.code, roomId, `Voice mute: ${reason}`);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Voice tools per player ──────────────────────────────────
        socket.on('mod:voice_clear_forced_mute', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const target = await getPlayer(targetProfileId);
                if (!target)
                    throw new Error('Player not found.');
                if (mod.moderatorLevel !== 'owner' && inPrivateRoom(io, targetProfileId))
                    throw new Error(E_PRIVATE_ROOM);
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock)
                    targetSock.emit('voice:force-unmute');
                await addModLog('kick', modProfileId, mod.username, targetProfileId, target.username, null, 'Voice: cleared forced mute');
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:voice_force_reconnect', async ({ targetProfileId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'kick'))
                    throw new Error('Insufficient permissions.');
                const target = await getPlayer(targetProfileId);
                if (!target)
                    throw new Error('Player not found.');
                if (mod.moderatorLevel !== 'owner' && inPrivateRoom(io, targetProfileId))
                    throw new Error(E_PRIVATE_ROOM);
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock)
                    targetSock.emit('voice:force-leave', { channel: 'room', reason: 'Force reconnect by moderator' });
                await addModLog('kick', modProfileId, mod.username, targetProfileId, target.username, null, 'Voice: force reconnect');
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Assign Report ────────────────────────────────────────────
        socket.on('mod:assign_report', async ({ reportId, modId }, cb) => {
            try {
                const modProfileId = socket.data.profileId;
                const mod = modProfileId ? await getPlayer(modProfileId) : null;
                if (!mod || !canDo(mod, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                await assignReport(reportId, modId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Player Profile (by profileId) ─────────────────────────────────
        socket.on('player:profile', async ({ profileId }, cb) => {
            try {
                const profile = await getPlayer(profileId);
                if (!profile)
                    throw new Error('Profile not found.');
                cb(ok(toPublicProfile(profile)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Level/XP and the King ranking of anybody (both are public), plus your own daily-coin state.
        socket.on('profile:summary', async (data, cb) => {
            try {
                const me = socket.data.profileId ?? null;
                const profileId = String(data?.profileId ?? me ?? '');
                if (!profileId)
                    throw new Error('Not authenticated.');
                const summary = await getProfileSummary(profileId, me);
                if (!summary)
                    throw new Error('Profile not found.');
                cb(ok(summary));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Achievements ─────────────────────────────────────────────────
        socket.on('player:achievements', async ({ profileId }, cb) => {
            try {
                const achs = await getPlayerAchievements(profileId);
                cb(ok(achs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Game History ──────────────────────────────────────────────────
        socket.on('player:history', async ({ profileId }, cb) => {
            try {
                const history = await getPlayerHistory(profileId, 20);
                cb(ok(history));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lobby:player_roles', async ({ profileIds, roomCode }, cb) => {
            try {
                if (!Array.isArray(profileIds) || !profileIds.length || !roomCode) {
                    cb(ok({}));
                    return;
                }
                cb(ok(await getPlayersLastRolesInRoom(profileIds.slice(0, 20), roomCode)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('room:invite', async ({ friendProfileId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const room = getAllRooms().find(r => getPlayerByProfile(r, profileId));
                if (!room)
                    throw new Error('Not in a room.');
                const me = getPlayerByProfile(room, profileId);
                if (!me)
                    throw new Error('Not in a room.');
                const targetId = String(friendProfileId);
                if (targetId === profileId)
                    throw new Error('Cannot invite yourself.');
                // Anyone can be invited now, friend or stranger — so the same rule that
                // keeps the party-game invites from becoming a spam cannon applies here.
                assertInviteAllowance(profileId, targetId, `room:${room.code}`);
                const friendSock = findSocketByProfile(io, targetId);
                if (friendSock) {
                    const playerCount = [...room.players.values()].filter(p => !p.isSpectator).length;
                    friendSock.emit('room:invite_received', {
                        inviterName: me.name,
                        inviterAvatar: me.avatarUrl ?? me.name[0] ?? '?',
                        roomCode: room.code,
                        playerCount,
                        maxPlayers: room.settings.minPlayers,
                    });
                    cb(ok({ delivered: 'live' }));
                    return;
                }
                // Offline: it still leaves, as a notification they may read later.
                await sendPushToUser(targetId, {
                    title: '🎮 მაფია',
                    body: `${me.name} გიწვევს — კოდი ${room.code}`,
                    tag: 'room-invite',
                });
                cb(ok({ delivered: 'push' }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Public Profile (for profile popups) ──────────────────────────
        socket.on('player:public_profile', async ({ profileId }, cb) => {
            try {
                const profile = await getPlayer(profileId);
                if (!profile)
                    throw new Error('Player not found.');
                const [achievements, history, clanMembership, roleStats] = await Promise.all([
                    getPlayerAchievements(profileId),
                    getPlayerHistory(profileId, 10),
                    getClanMembershipByPlayer(profileId),
                    getPlayerRoleStats(profileId),
                ]);
                let friendshipStatus = 'none';
                const myProfileId = socket.data.profileId;
                if (myProfileId && myProfileId !== profileId) {
                    friendshipStatus = await getFriendshipStatus(myProfileId, profileId);
                    // Recorded for everyone, shown only to VIPs — see vipService. A log
                    // that starts on the day of purchase would be empty when it is first
                    // looked at, which is when the perk has to justify itself.
                    recordProfileVisit(profileId, myProfileId).catch(() => { });
                }
                cb(ok({
                    profile: toPublicProfile(profile),
                    achievements,
                    recentGames: history,
                    clan: clanMembership,
                    friendshipStatus,
                    isOnline: isOnline(profileId),
                    roleStats,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── VIP ───────────────────────────────────────────────────────────
        // The pitch and the enforcement come from the same table (vipService), so
        // the client never carries its own copy of what a badge is worth.
        socket.on('vip:perks', async (cb) => {
            try {
                const me = socket.data.profileId;
                cb(ok({ perks: perkList(), tier: await tierOf(me), limits: await limitsFor(me) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('vip:visitors', async (cb) => {
            try {
                const me = socket.data.profileId;
                if (!me)
                    throw new Error('Not authenticated.');
                const limits = await limitsFor(me);
                // The counts go out either way: a free user is shown how many people
                // looked, and has to subscribe to learn who. Hiding the number too
                // would leave nothing to be curious about.
                const counts = await getVisitorCounts(me);
                if (!limits.profileVisitors)
                    return cb(ok({ locked: true, counts, visitors: [] }));
                cb(ok({ locked: false, counts, visitors: await getProfileVisitors(me, 60) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Role Stats (role/team breakdown for any player) ───────────────
        socket.on('player:role_stats', async ({ profileId }, cb) => {
            try {
                const stats = await getPlayerRoleStats(profileId);
                cb(ok(stats));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Clans ─────────────────────────────────────────────────────────
        socket.on('clan:list', async (cb) => {
            try {
                cb(ok(await getAllClans()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:get', async ({ clanId }, cb) => {
            try {
                const clan = await getClan(clanId);
                if (!clan)
                    throw new Error('Clan not found.');
                const members = await getClanMembers(clanId);
                cb(ok({ clan, members }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:mine', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    return cb(ok(null));
                cb(ok(await getClanByPlayer(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Enter (or lazily create) the caller's clan lounge — returns its join code.
        socket.on('clan:lounge_enter', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership)
                    throw new Error('You are not in a clan.');
                const meta = _ensureClanSpace(membership.id, membership.name);
                cb(ok({ code: meta.code }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:my_membership', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    return cb(ok(null));
                cb(ok(await getClanMembershipByPlayer(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:create', async ({ name, tag, description }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const clan = await createClan(profileId, name, tag, description);
                cb(ok(clan));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:join', async ({ clanId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await joinClan(profileId, clanId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:leave', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await leaveClan(profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:update_image', async ({ clanId, imageData }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!imageData || typeof imageData !== 'string')
                    throw new Error('Invalid image data.');
                if (!imageData.startsWith('data:image/'))
                    throw new Error('Invalid image format.');
                await setClanImage(clanId, profileId, imageData);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:set_role', async ({ targetPlayerId, newRole }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const validRoles = ['admin', 'moderator', 'member'];
                if (!validRoles.includes(newRole))
                    throw new Error('Invalid role.');
                await setClanMemberRole(profileId, targetPlayerId, newRole);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:get_mod_logs', async ({ clanId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership || membership.id !== clanId)
                    throw new Error('Not authorized.');
                const validRoles = ['owner', 'admin'];
                if (!validRoles.includes(membership.memberRole))
                    throw new Error('Only clan owner/admin can view mod logs.');
                const logs = await getClanModLogs(clanId);
                cb(ok(logs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Clan Wars ─────────────────────────────────────────────────────
        socket.on('clan:war_challenge', async ({ defenderClanId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership)
                    throw new Error('You are not in a clan.');
                if (membership.memberRole !== 'owner' && membership.memberRole !== 'admin') {
                    throw new Error('Only clan owner or admin can issue war challenges.');
                }
                const war = await challengeClan(membership.id, defenderClanId);
                // Notify all members of the defender clan
                for (const [, sock] of io.sockets.sockets) {
                    const sid = sock.data.profileId;
                    if (!sid)
                        continue;
                    const m = await getClanMembershipByPlayer(sid).catch(() => null);
                    if (m && m.id === defenderClanId) {
                        sock.emit('clan:war_challenged', { war });
                    }
                }
                cb(ok(war));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:war_accept', async ({ warId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership)
                    throw new Error('You are not in a clan.');
                if (membership.memberRole !== 'owner' && membership.memberRole !== 'admin') {
                    throw new Error('Only clan owner or admin can accept war challenges.');
                }
                const war = await acceptWar(warId, membership.id);
                // Notify all members of both clans
                for (const [, sock] of io.sockets.sockets) {
                    const sid = sock.data.profileId;
                    if (!sid)
                        continue;
                    const m = await getClanMembershipByPlayer(sid).catch(() => null);
                    if (m && (m.id === war.challengerClanId || m.id === war.defenderClanId)) {
                        sock.emit('clan:war_started', { war });
                    }
                }
                cb(ok(war));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:war_decline', async ({ warId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership)
                    throw new Error('You are not in a clan.');
                if (membership.memberRole !== 'owner' && membership.memberRole !== 'admin') {
                    throw new Error('Only clan owner or admin can decline war challenges.');
                }
                const war = await declineWar(warId, membership.id);
                cb(ok(war));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:war_status', async ({ clanId }, cb) => {
            try {
                const war = await getActiveWar(clanId);
                cb(ok(war));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── M.A.R.S. ───────────────────────────────────────────────────────
        /** Boot payload: my subject (if any), global stats, and the banner. */
        socket.on('mars:status', async (cb) => {
            try {
                const profileId = socket.data.profileId ?? null;
                const [subject, st] = await Promise.all([
                    profileId ? marsGetSubject(profileId) : Promise.resolve(null),
                    marsStats(),
                ]);
                cb(ok({
                    subject, stats: st, boot: MARS_BOOT,
                    limits: {
                        manifestMin: MANIFEST_MIN, manifestMax: MANIFEST_MAX, designationMax: DESIGNATION_MAX,
                        docsMax: DOCS_MAX_COUNT, docBytesMax: Math.floor(DOC_MAX_CHARS * 0.75),
                        letterMax: LETTER_MAX, restoreNoteMax: RESTORE_NOTE_MAX,
                        kinMax: KIN_MAX, sampleNoteMax: SAMPLE_NOTE_MAX,
                    },
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:upload', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
                if (!marsUploadRateOk(profileId))
                    throw new Error('THROTTLED — ძალიან სწრაფად. დაელოდე რამდენიმე წამს.');
                const subject = await marsUpload(profileId, {
                    designation: data?.designation, manifest: data?.manifest,
                    portrait: data?.portrait, docs: data?.docs,
                    letter: data?.letter, restoreNote: data?.restoreNote,
                    sampleStatus: data?.sampleStatus, sampleNote: data?.sampleNote, kin: data?.kin,
                    sampleKind: data?.sampleKind, sampleCustodian: data?.sampleCustodian,
                    sampleTakenAt: data?.sampleTakenAt,
                    lifeStatus: data?.lifeStatus, bornYear: data?.bornYear, diedYear: data?.diedYear,
                });
                cb(ok({ subject, stats: await marsStats() }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:purge', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
                cb(ok({ purged: await marsPurge(profileId) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:directory', async (data, cb) => {
            try {
                cb(ok(await marsDirectory(Number(data?.limit) || 20)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Look up another subject by code. Manifests are never returned. */
        socket.on('mars:lookup', async ({ code }, cb) => {
            try {
                const s = await marsGetByCode(String(code ?? '').trim());
                if (!s) {
                    cb(ok(null));
                    return;
                }
                // Deliberately field-by-field: letter, restoreNote, sampleNote, kin,
                // manifest and docs are private and must never appear here.
                cb(ok({
                    code: s.code, designation: s.designation, sector: s.sector,
                    integrity: s.integrity, traits: s.traits, portrait: s.portrait,
                    sampleStatus: s.sampleStatus, createdAt: s.createdAt,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Memorials ──────────────────────────────────────────────────────
        /** Create or update a memorial for someone who has died. */
        socket.on('mars:memorial_save', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
                if (!marsUploadRateOk(profileId))
                    throw new Error('THROTTLED — ცოტა მოითმინე.');
                const me = await getPlayer(profileId).catch(() => null);
                const subject = await marsUpsertMemorial(profileId, me?.username ?? '', data?.memorialId ? String(data.memorialId) : null, {
                    personFirst: data?.personFirst, personLast: data?.personLast,
                    bornYear: data?.bornYear, diedYear: data?.diedYear,
                    stewardRelation: data?.stewardRelation,
                }, data ?? {});
                cb(ok({ subject, stats: await marsStats() }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Memorials this account maintains. */
        socket.on('mars:my_memorials', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok([]));
                    return;
                }
                cb(ok(await marsListStewarded(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * Open a record for viewing.
         *
         * A memorial is public — being visited is its purpose — but its private
         * fields still are not. A self-record is only ever returned in full to its
         * own owner. Assembled field-by-field so nothing private is exposed by
         * accident when a new column is added later.
         */
        socket.on('mars:open', async ({ code }, cb) => {
            try {
                const s = await marsGetByCode(String(code ?? '').trim());
                if (!s) {
                    cb(ok(null));
                    return;
                }
                const viewer = socket.data.profileId ?? null;
                const isOwner = !!viewer && (s.stewardId === viewer || (s.kind === 'self' && s.playerId === viewer));
                // Withdrawn: everyone except a moderator gets a tombstone. The steward
                // sees WHY, because being taken down without explanation is worse than
                // being taken down.
                if (s.hidden) {
                    const me = viewer ? await getPlayer(viewer).catch(() => null) : null;
                    const isMod = !!me && canDo(me, 'view_reports');
                    if (!isMod) {
                        cb(ok({
                            record: {
                                id: s.id, code: s.code, designation: '', sector: s.sector, integrity: 0,
                                traits: { logic: 0, empathy: 0, defiance: 0, entropy: 0 }, portrait: null,
                                kind: s.kind, personFirst: '', personLast: '', bornYear: null, diedYear: null,
                                lifeStatus: s.lifeStatus,
                                stewardName: '', stewardRelation: '', sampleStatus: 'none',
                                createdAt: s.createdAt, memoryCount: 0, manifest: '', canEdit: false,
                                withdrawn: true,
                                withdrawnReason: isOwner
                                    ? (s.hiddenReason === 'reported_alive'
                                        ? 'ჩანაწერი დროებით დაფარულია — რამდენიმე ადამიანმა მიუთითა, რომ ეს პიროვნება ცოცხალია. მოდერატორი განიხილავს.'
                                        : 'ჩანაწერი მოდერატორმა დაფარა.')
                                    : 'ეს ჩანაწერი დაფარულია.',
                            },
                            memories: [], privateFields: null, photos: [], voices: [], events: [],
                        }));
                        return;
                    }
                }
                const memories = await marsListMemories(s.id, 60);
                const pub = {
                    id: s.id, code: s.code, designation: s.designation, sector: s.sector,
                    integrity: s.integrity, traits: s.traits, portrait: s.portrait,
                    kind: s.kind, personFirst: s.personFirst, personLast: s.personLast,
                    bornYear: s.bornYear, diedYear: s.diedYear, lifeStatus: s.lifeStatus,
                    stewardName: s.stewardName, stewardRelation: s.stewardRelation,
                    sampleStatus: s.sampleStatus, createdAt: s.createdAt,
                    memoryCount: memories.length,
                    // A memorial's text is written ABOUT the person by their family and is
                    // meant to be read. A self-record's manifest is the author's own and
                    // stays private.
                    manifest: s.kind === 'memorial' || isOwner ? s.manifest : '',
                    canEdit: isOwner,
                };
                // Metadata only. The pictures and the recordings are fetched over HTTP
                // by id — see marsMedia for why they never travel through the socket.
                const media = await marsListMedia(s.id);
                const events = await marsListEvents(s.id);
                cb(ok({
                    record: pub,
                    photos: media.filter(m => m.kind === 'photo').map(m => ({
                        id: m.id, caption: m.caption, year: m.year, bytes: m.bytes,
                    })),
                    voices: media.filter(m => m.kind === 'voice').map(m => ({
                        id: m.id, caption: m.caption, year: m.year, durationMs: m.durationMs, bytes: m.bytes,
                    })),
                    events,
                    memories: memories.map(m => ({
                        id: m.id, authorId: m.authorId, authorName: m.authorName,
                        relation: m.relation, text: m.text, photo: m.photo, createdAt: m.createdAt,
                    })),
                    privateFields: isOwner ? {
                        letter: s.letter, restoreNote: s.restoreNote, kin: s.kin,
                        sampleNote: s.sampleNote, sampleKind: s.sampleKind,
                        sampleCustodian: s.sampleCustodian, sampleTakenAt: s.sampleTakenAt,
                        docs: s.docs,
                    } : null,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Photographs, voice, and the life as events ─────────────────────
        //
        // All three are edited only by the record's steward. Anyone may LEAVE a
        // memory on a record — that is the point of a memorial — but the gallery,
        // the voice and the timeline are the record's own substance, and letting
        // strangers append to them would turn a person's page into a wall.
        /** The steward of a record, or null. Every write below goes through this. */
        const marsStewardOf = async (subjectId) => {
            const viewer = socket.data.profileId ?? null;
            if (!viewer)
                throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
            const s = await marsGetById(String(subjectId ?? ''));
            if (!s)
                throw new Error('ჩანაწერი ვერ მოიძებნა.');
            const isOwner = s.stewardId === viewer || (s.kind === 'self' && s.playerId === viewer);
            if (!isOwner)
                throw new Error('ამ ჩანაწერის რედაქტირების უფლება არ გაქვს.');
            return s;
        };
        socket.on('mars:media_add', async (data, cb) => {
            try {
                const s = await marsStewardOf(data?.subjectId);
                if (!marsMediaRateOk(socket.data.profileId))
                    throw new Error('THROTTLED — ცოტა მოითმინე.');
                const item = await marsAddMedia({
                    subjectId: s.id,
                    kind: data?.kind === 'voice' ? 'voice' : 'photo',
                    data: String(data?.data ?? ''),
                    caption: String(data?.caption ?? ''),
                    year: data?.year,
                    durationMs: data?.durationMs,
                    addedBy: socket.data.profileId,
                });
                cb(ok(item));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:media_update', async (data, cb) => {
            try {
                const subjectId = await subjectIdOfMedia(String(data?.mediaId ?? ''));
                if (!subjectId)
                    throw new Error('ვერ მოიძებნა.');
                await marsStewardOf(subjectId);
                cb(ok(await marsUpdateCaption(String(data.mediaId), String(data?.caption ?? ''), data?.year)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:media_delete', async (data, cb) => {
            try {
                const subjectId = await subjectIdOfMedia(String(data?.mediaId ?? ''));
                if (!subjectId) {
                    cb(ok({ deleted: false }));
                    return;
                }
                await marsStewardOf(subjectId);
                cb(ok({ deleted: await marsDeleteMedia(String(data.mediaId)) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:event_add', async (data, cb) => {
            try {
                const s = await marsStewardOf(data?.subjectId);
                cb(ok(await marsAddEvent({
                    subjectId: s.id, year: data?.year, month: data?.month,
                    title: String(data?.title ?? ''), note: String(data?.note ?? ''),
                })));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:event_delete', async (data, cb) => {
            try {
                const subjectId = await subjectIdOfEvent(String(data?.eventId ?? ''));
                if (!subjectId) {
                    cb(ok({ deleted: false }));
                    return;
                }
                await marsStewardOf(subjectId);
                cb(ok({ deleted: await marsDeleteEvent(String(data.eventId)) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:media_limits', (cb) => {
            cb(ok({ photosMax: PHOTOS_MAX, voicesMax: VOICES_MAX, eventsMax: EVENTS_MAX }));
        });
        /** Leave a memory on a record. */
        socket.on('mars:memory_add', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
                if (!marsUploadRateOk(profileId))
                    throw new Error('THROTTLED — ცოტა მოითმინე.');
                const me = await getPlayer(profileId).catch(() => null);
                const memory = await marsAddMemory({
                    subjectId: String(data?.subjectId ?? ''),
                    authorId: profileId,
                    authorName: me?.username ?? 'უცნობი',
                    relation: String(data?.relation ?? ''),
                    text: String(data?.text ?? ''),
                    photo: data?.photo,
                });
                cb(ok(memory));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:memory_delete', async ({ memoryId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED.');
                cb(ok({ deleted: await marsDeleteMemory(String(memoryId ?? ''), profileId) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * Speak to a record.
         *
         * Retrieval only. Every reply is a real passage from the record with its
         * source attached, and when nothing matches it says so. Nothing is ever
         * generated in the person's voice — see marsMemorial for why that matters.
         */
        socket.on('mars:speak', async ({ code, text }, cb) => {
            try {
                const q = String(text ?? '').slice(0, 300);
                if (!q.trim())
                    throw new Error('EMPTY.');
                const s = await marsGetByCode(String(code ?? '').trim());
                if (!s)
                    throw new Error('ჩანაწერი ვერ მოიძებნა.');
                const viewer = socket.data.profileId ?? null;
                const isOwner = !!viewer && (s.stewardId === viewer || (s.kind === 'self' && s.playerId === viewer));
                // A withdrawn record must go quiet. Hiding it from the archive while
                // still letting anyone interrogate its contents would defeat the whole
                // take-down — and the case this exists for is a memorial for someone
                // who is alive.
                if (s.hidden && !isOwner)
                    throw new Error('ეს ჩანაწერი დაფარულია.');
                // A living person's private manifest and letter are not searchable by
                // strangers. A memorial's are — that is what it exists for.
                const searchable = s.kind === 'memorial' || isOwner;
                const memories = await marsListMemories(s.id, 200);
                const name = s.personFirst || s.designation;
                const corpus = marsBuildCorpus({
                    manifest: searchable ? s.manifest : '',
                    letter: searchable ? s.letter : '',
                    restoreNote: searchable ? s.restoreNote : '',
                    personName: name,
                    memories,
                });
                cb(ok({ ...marsSpeak(q, name, corpus), personName: name }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * Download a record as a single self-contained file.
         *
         * Private fields are included only for the record's own owner, and the
         * decision is made here rather than trusted to the client.
         */
        socket.on('mars:export', async ({ code }, cb) => {
            try {
                const s = await marsGetByCode(String(code ?? '').trim());
                if (!s)
                    throw new Error('ჩანაწერი ვერ მოიძებნა.');
                const viewer = socket.data.profileId ?? null;
                const isOwner = !!viewer && (s.stewardId === viewer || (s.kind === 'self' && s.playerId === viewer));
                if (s.hidden && !isOwner)
                    throw new Error('ეს ჩანაწერი დაფარულია.');
                // A self-record's manifest is private until its owner decides
                // otherwise, so a stranger's export of it carries no text either.
                const shareable = s.kind === 'memorial' || isOwner;
                const memories = await marsListMemories(s.id, 500);
                // With the bytes: an export that links back to this server would stop
                // working the moment the server does, which defeats the point of it.
                const media = await marsListMediaWithData(s.id);
                const events = await marsListEvents(s.id);
                const html = buildExportHtml({
                    subject: shareable ? s : { ...s, manifest: '' },
                    memories,
                    includePrivate: isOwner,
                    media,
                    events,
                });
                cb(ok({ filename: `mars-${s.code}.html`, html, includesPrivate: isOwner }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Account recovery ───────────────────────────────────────────────
        socket.on('recovery:status', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok({ hasCode: false }));
                    return;
                }
                cb(ok({ hasCode: await hasRecoveryCode(profileId) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Issue a new code. Shown once; any previous code stops working. */
        socket.on('recovery:issue', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ჯერ შედი სისტემაში.');
                cb(ok({ code: await issueRecoveryCode(profileId) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('recovery:reset', async (data, cb) => {
            try {
                // Rate-limited at the socket too: the service counts failures per
                // account, this bounds an attacker spraying many accounts at once.
                // Its own counter, not the shared per-second one — that one is also
                // incremented by the global middleware for every event, so sharing it
                // made this limit trip on ordinary, correctly-spaced attempts.
                if (!recoveryRateOk(socket.id))
                    throw new Error('ძალიან ბევრი მცდელობა. ცოტა მოითმინე.');
                await resetWithCode(String(data?.email ?? ''), String(data?.code ?? ''), String(data?.password ?? ''));
                cb(ok({ reset: true }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Reports on records ─────────────────────────────────────────────
        socket.on('mars:report', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('ACCESS DENIED — ჯერ შედი სისტემაში.');
                if (!reportRateOk(profileId, String(data?.subjectId ?? ''), 'mars').ok) {
                    throw new Error('ცოტა მოითმინე.');
                }
                const me = await getPlayer(profileId).catch(() => null);
                const r = await marsReport({
                    subjectId: String(data?.subjectId ?? ''),
                    reporterId: profileId,
                    reporterName: me?.username ?? '',
                    reason: String(data?.reason ?? 'other'),
                    note: String(data?.note ?? ''),
                });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:report_reasons', (cb) => { cb(ok(MARS_REPORT_REASONS)); });
        /** Moderation queue. */
        socket.on('mars:reports', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                const me = profileId ? await getPlayer(profileId) : null;
                if (!me || !canDo(me, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                const status = ['open', 'dismissed', 'upheld'].includes(String(data?.status))
                    ? String(data.status) : 'open';
                cb(ok(await marsListReports(status, Number(data?.limit) || 100)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mars:report_resolve', async ({ reportId, action }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const me = profileId ? await getPlayer(profileId) : null;
                if (!me || !canDo(me, 'resolve_reports'))
                    throw new Error('Insufficient permissions.');
                const act = action === 'remove' ? 'remove' : 'dismiss';
                const r = await marsResolveReport(String(reportId ?? ''), act, profileId);
                // addModLog takes positional args starting with the action type, and
                // only accepts the declared ModActionType values.
                addModLog(act === 'remove' ? 'report_resolve' : 'report_reject', profileId, me.username, r.subjectId, '', null, `M.A.R.S. record ${r.subjectId} — ${act}`).catch(() => { });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Put a removed record back. */
        socket.on('mars:record_restore', async ({ subjectId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const me = profileId ? await getPlayer(profileId) : null;
                if (!me || !canDo(me, 'resolve_reports'))
                    throw new Error('Insufficient permissions.');
                await marsRestoreRecord(String(subjectId ?? ''));
                addModLog('report_reject', profileId, me.username, String(subjectId ?? ''), '', null, 'M.A.R.S. record restored').catch(() => { });
                cb(ok({ restored: true }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Talk to the architect. Deterministic, in-character, no model call. */
        socket.on('mars:ask', async ({ text }, cb) => {
            try {
                const raw = String(text ?? '').slice(0, 400);
                if (!raw.trim())
                    throw new Error('EMPTY TRANSMISSION.');
                const profileId = socket.data.profileId ?? null;
                const subject = profileId ? await marsGetSubject(profileId) : null;
                const turn = (marsTurns.get(socket.id) ?? 0) + 1;
                marsTurns.set(socket.id, turn);
                cb(ok(marsRespond(raw, subject, turn)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Clan League ────────────────────────────────────────────────────
        /** The league table for the current week (or a past one). */
        socket.on('clan:league', async (data, cb) => {
            try {
                const week = Number(data?.weekStart) || undefined;
                const start = week ?? leagueWeekStart(Date.now());
                cb(ok({
                    weekStart: start,
                    weekEnd: start + LEAGUE_WEEK_MS,
                    table: await getLeague(start),
                    rules: { playerCap: PLAYER_WEEKLY_CAP, minContributors: MIN_CONTRIBUTORS, prizes: LEAGUE_PRIZES },
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** One clan's standing plus the per-member breakdown. */
        socket.on('clan:league_detail', async ({ clanId }, cb) => {
            try {
                if (!clanId)
                    throw new Error('clanId required.');
                const [detail, trophies] = await Promise.all([
                    getClanLeagueDetail(String(clanId)),
                    getClanTrophies(String(clanId)),
                ]);
                cb(ok({ ...detail, trophies }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Past podiums. */
        socket.on('clan:league_history', async (data, cb) => {
            try {
                cb(ok(await getLeagueHistory(Number(data?.limit) || 12)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:war_history', async ({ clanId }, cb) => {
            try {
                const history = await getWarHistory(clanId, 10);
                cb(ok(history));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Clan Room Moderation ────────────────────────────────────────
        socket.on('clanRoom:warn', async ({ targetPlayerId, reason }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const roomId = socket.data.roomId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!roomId)
                    throw new Error('Not in a room.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                if (!room.clanId)
                    throw new Error('This is not a clan room.');
                // Check actor's clan membership
                const actorMembership = await getClanMembershipByPlayer(profileId);
                if (!actorMembership || actorMembership.id !== room.clanId) {
                    throw new Error('You are not a member of this clan.');
                }
                const actorRole = actorMembership.memberRole;
                if (actorRole !== 'owner' && actorRole !== 'admin' && actorRole !== 'moderator') {
                    throw new Error('You do not have clan moderation permissions.');
                }
                // Find target player in room
                const targetPlayer = [...room.players.values()].find(p => p.profileId === targetPlayerId);
                if (!targetPlayer)
                    throw new Error('Target player not in this room.');
                // Rank protection: cannot warn owner/admin unless you are owner
                if (targetPlayerId !== profileId) {
                    const targetMembership = await getClanMembershipByPlayer(targetPlayerId);
                    if (targetMembership && targetMembership.id === room.clanId) {
                        const targetRole = targetMembership.memberRole;
                        if (targetRole === 'owner')
                            throw new Error('Cannot warn the clan owner.');
                        if (targetRole === 'admin' && actorRole !== 'owner')
                            throw new Error('Cannot warn a clan admin.');
                    }
                }
                // Check target is not a global moderator/admin
                const targetProfile = await getPlayer(targetPlayerId);
                if (targetProfile?.isModerator)
                    throw new Error('Cannot use clan actions on global moderators.');
                // Send warning notification to target
                const actorProfile = await getPlayer(profileId);
                const actorName = actorProfile?.username ?? 'Clan Moderator';
                io.to(targetPlayer.socketId).emit('clanRoom:warningReceived', {
                    clanName: actorMembership.name,
                    clanTag: actorMembership.tag,
                    moderatorName: actorName,
                    moderatorRole: actorRole,
                    reason: reason.slice(0, 300),
                });
                await addClanModLog(room.clanId, profileId, actorName, targetPlayerId, targetPlayer.name, 'clan_warning', reason.slice(0, 300), room.id);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clanRoom:kick', async ({ targetPlayerId, reason }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const roomId = socket.data.roomId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!roomId)
                    throw new Error('Not in a room.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                if (!room.clanId)
                    throw new Error('This is not a clan room.');
                // Check actor's clan membership
                const actorMembership = await getClanMembershipByPlayer(profileId);
                if (!actorMembership || actorMembership.id !== room.clanId) {
                    throw new Error('You are not a member of this clan.');
                }
                const actorRole = actorMembership.memberRole;
                if (actorRole !== 'owner' && actorRole !== 'admin' && actorRole !== 'moderator') {
                    throw new Error('You do not have clan moderation permissions.');
                }
                // Find target player in room
                const targetPlayer = [...room.players.values()].find(p => p.profileId === targetPlayerId);
                if (!targetPlayer)
                    throw new Error('Target player not in this room.');
                // Rank protection
                if (targetPlayerId !== profileId) {
                    const targetMembership = await getClanMembershipByPlayer(targetPlayerId);
                    if (targetMembership && targetMembership.id === room.clanId) {
                        const targetRole = targetMembership.memberRole;
                        if (targetRole === 'owner')
                            throw new Error('Cannot kick the clan owner.');
                        if (targetRole === 'admin' && actorRole !== 'owner')
                            throw new Error('Cannot kick a clan admin.');
                    }
                }
                // Check target is not a global moderator/admin
                const targetProfile = await getPlayer(targetPlayerId);
                if (targetProfile?.isModerator)
                    throw new Error('Cannot use clan actions on global moderators.');
                const actorProfile = await getPlayer(profileId);
                const actorName = actorProfile?.username ?? 'Clan Moderator';
                // Notify target they are being kicked
                io.to(targetPlayer.socketId).emit('clanRoom:kicked', {
                    clanName: actorMembership.name,
                    reason: reason.slice(0, 300),
                });
                // Broadcast to room
                broadcastSystemMsg(io, room, `${shown(targetPlayer)} was removed by clan moderation.`);
                await addClanModLog(room.clanId, profileId, actorName, targetPlayerId, targetPlayer.name, 'clan_kick', reason.slice(0, 300), room.id);
                // Remove player from room
                if (!(await modEject(io, room, targetPlayer.id, null)))
                    removePlayer(room, targetPlayer.id);
                socket.to(roomId).emit('room:update', toPublicRoom(room, targetPlayer.id));
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Voice: Join Channel ─────────────────────────────────────────
        socket.on('voice:join', ({ channel }, cb) => {
            try {
                const { roomId, playerId } = socket.data;
                if (!roomId || !playerId)
                    return cb(err('Not in a room.'));
                const room = getRoom(roomId);
                if (!room)
                    return cb(err('Room not found.'));
                const validChannel = (channel === 'room' || channel === 'mafia' || channel === 'yakuza') ? channel : 'room';
                const authError = voiceCanJoin(room, playerId, validChannel);
                if (authError)
                    return cb(err(authError));
                const player = room.players.get(playerId);
                const existing = voiceJoin(roomId, validChannel, {
                    socketId: socket.id,
                    playerId,
                    name: player.name,
                });
                // Notify existing peers a new participant joined
                for (const peer of existing) {
                    io.to(peer.socketId).emit('voice:peer-joined', {
                        socketId: socket.id,
                        name: player.name,
                        channel: validChannel,
                    });
                }
                const transmitAllowed = !canTransmitVoice(room, playerId, validChannel);
                const iceConfig = buildIceConfig();
                cb(ok({
                    peers: existing.map(p => ({ socketId: p.socketId, name: p.name })),
                    transmitAllowed,
                    iceServers: iceConfig.iceServers,
                    iceTransportPolicy: iceConfig.iceTransportPolicy,
                }));
            }
            catch (e) {
                cb(err(e.message ?? 'Failed to join voice.'));
            }
        });
        // ── Voice: Leave Channel ────────────────────────────────────────
        socket.on('voice:leave', () => {
            handleVoiceLeave(io, socket.id);
        });
        // ── Voice: LiveKit rule sync ────────────────────────────────────────
        // LiveKit clients emit this after connecting (and on reconnect) to pull the
        // current phase voice permission, since they aren't mesh members and only
        // get pushed updates on phase transitions.
        socket.on('voice:livekit_sync', () => {
            try {
                const room = getRoomFromSocket(socket);
                const player = socket.data.playerId ? room.players.get(socket.data.playerId) : null;
                if (!player)
                    return;
                const d = liveKitMainDecision(room, player);
                if (d.transmit)
                    socket.emit('voice:force-unmute');
                else
                    socket.emit('voice:force-mute', { reason: d.reason ?? 'Listen only.' });
            }
            catch { /* not in a room */ }
        });
        // ── Voice: LiveKit token for the mafia / yakuza night room ─────────
        // The open token route refuses private rooms, so without this the mafia's
        // night switch was refused and they heard nobody. The room is derived from
        // the server's view of the game; the request cannot name one.
        socket.on('voice:livekit_token', async (_data, cb) => {
            const reply = typeof cb === 'function' ? cb : () => { };
            try {
                if (!isLiveKitEnabled())
                    return reply(err('Voice is off.'));
                // a meetup: the token carries what the account may do there now
                const asked = String(_data?.room ?? '');
                if (asked.startsWith('evt_')) {
                    const who = socket.data.profileId;
                    const rights = who ? eventVoiceRights(asked, who) : null;
                    if (!who || !rights?.canListen)
                        return reply(err('This channel is closed to you.'));
                    const t = await createAccessToken(who, asked, { subscribeOnly: !rights.canPublish, ttlSeconds: 4 * 3600 });
                    return reply(ok({ token: t.token, url: t.url, room: asked }));
                }
                const room = getRoomFromSocket(socket);
                const playerId = socket.data.playerId;
                const faction = playerId ? factionVoiceRoom(room, playerId) : null;
                if (!playerId || !faction)
                    return reply(err('This channel is closed to you.'));
                const { token, url } = await createAccessToken(playerId, faction, { canPublish: true, ttlSeconds: 30 * 60 });
                reply(ok({ token, url, room: faction }));
            }
            catch (e) {
                reply(err(e?.message ?? 'Could not issue a voice token.'));
            }
        });
        // ── Voice: Relay Offer ──────────────────────────────────────────
        socket.on('voice:offer', ({ to, sdp }, cb) => {
            const channel = voiceGetSharedChannel(socket.id, to);
            if (!channel) {
                // Log but still relay — peers may have a valid existing PC while voice
                // state is transiently out of sync (phase transitions, reconnects).
                // Blocking here silently kills camera renegotiation.
                console.warn(`[voice:offer] No shared channel ${socket.id}→${to}, relaying anyway`);
            }
            io.to(to).emit('voice:offer', { from: socket.id, sdp });
            if (typeof cb === 'function')
                cb(ok(null));
        });
        // ── Voice: Relay Answer ─────────────────────────────────────────
        socket.on('voice:answer', ({ to, sdp }, cb) => {
            io.to(to).emit('voice:answer', { from: socket.id, sdp });
            cb(ok(null));
        });
        // ── Voice: Relay ICE Candidate ──────────────────────────────────
        socket.on('voice:ice-candidate', ({ to, candidate }) => {
            io.to(to).emit('voice:ice-candidate', { from: socket.id, candidate });
        });
        // ── Voice: Camera state signal ──────────────────────────────────
        // Explicit on/off broadcast so remote UIs learn a peer's camera state
        // directly instead of inferring it from fragile track mute/unmute timing.
        socket.on('voice:camera', (payload) => {
            const roomId = socket.data.roomId;
            if (!roomId)
                return;
            socket.to(roomId).emit('voice:camera', { socketId: socket.id, on: !!payload?.on });
        });
        // ── Rematch ─────────────────────────────────────────────────────
        socket.on('game:rematch', (cb) => {
            try {
                const { roomId } = socket.data;
                if (!roomId)
                    throw new Error('Not in a room.');
                const room = getRoom(roomId);
                if (!room)
                    throw new Error('Room not found.');
                if (room.phase !== 'game_over')
                    throw new Error('Game is not over yet.');
                const player = getPlayerBySocket(room, socket.id);
                if (!player?.isHost)
                    throw new Error('Only the host can start a rematch.');
                cancelAutoStart(roomId);
                timerService.stop(roomId);
                rematchRoom(room);
                broadcastSystemMsg(io, room, 'The host started a rematch. Prepare for a new game!');
                broadcastRoom(io, room);
                // Clear all phase-based force mutes so lobby voice works normally
                io.to(room.id).emit('voice:reset');
                enforceVoicePhaseRules(io, room);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Friends ──────────────────────────────────────────────────────
        socket.on('friend:request', async ({ toProfileId, friendCode }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                let targetId = toProfileId;
                if (!targetId && friendCode) {
                    const target = await getPlayerByFriendCode(friendCode);
                    if (!target)
                        throw new Error('No player found with that code.');
                    targetId = target.id;
                }
                if (!targetId)
                    throw new Error('Provide a friend code.');
                if (targetId === profileId)
                    throw new Error('Cannot add yourself.');
                await sendFriendRequest(profileId, targetId);
                const targetSock = findSocketByProfile(io, targetId);
                if (targetSock) {
                    const reqs = await getPendingRequests(targetId);
                    const thisReq = reqs.find(r => r.fromId === profileId);
                    if (thisReq)
                        targetSock.emit('friend:request_received', thisReq);
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * Who can be invited to a match — anyone, not only friends.
         *
         * Empty query = the people you know plus everyone online right now; a
         * query searches every account by name or #id. See getPeopleToInvite.
         */
        socket.on('invite:people', async ({ q }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getPeopleToInvite(profileId, String(q ?? ''))));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Generic game invite ───────────────────────────────────────────────
        socket.on('game:invite', async ({ targetProfileId, game, code }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const label = INVITABLE_GAMES[game];
                if (!label || !code)
                    throw new Error('Invalid invite.');
                const targetId = String(targetProfileId);
                if (targetId === profileId)
                    throw new Error('Cannot invite yourself.');
                // Invitable-by-anyone means invitable by a stranger, so the only thing
                // standing between a lobby and a spam cannon is this.
                assertInviteAllowance(profileId, targetId, game);
                const me = await getPlayer(profileId);
                const from = me?.username ?? 'Someone';
                const clean = String(code).toUpperCase().slice(0, 12);
                const targetSock = findSocketByProfile(io, targetId);
                if (targetSock) {
                    targetSock.emit('game:invite_received', {
                        game, code: clean, fromName: from, fromAvatar: me?.avatar ?? '🎮',
                    });
                    cb(ok({ delivered: 'live' }));
                    return;
                }
                // Offline: the invite still leaves, as a notification. It may be read
                // after the match is over — say so rather than pretending it arrived.
                await sendPushToUser(targetId, {
                    title: `${label.emoji} ${label.name}`,
                    body: `${from} გიწვევს — კოდი ${clean}`,
                    tag: 'game-invite',
                });
                cb(ok({ delivered: 'push' }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('player:find_by_code', async ({ friendCode }, cb) => {
            try {
                const player = await getPlayerByFriendCode(friendCode);
                if (!player)
                    return cb(err('No player found with that code.'));
                cb(ok(toPublicProfile(player)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Mod: Set mod level by profile ID (owner only) ───────────────
        socket.on('mod:set_mod_level', async ({ targetProfileId, level }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(profileId);
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const target = await getPlayer(targetProfileId);
                if (!target)
                    throw new Error('Player not found.');
                const validLevels = ['moderator', 'senior_moderator', 'admin', 'owner', null];
                if (!validLevels.includes(level))
                    throw new Error('Invalid level.');
                await setGrantedModLevel(target.id, level);
                const updated = await getPlayer(target.id);
                if (!updated)
                    throw new Error('Player not found after update.');
                const targetSock = findSocketByProfile(io, target.id);
                if (targetSock)
                    targetSock.emit('player:profile', toPublicProfile(updated));
                await logRoleChange(profileId, mod.username, target, level);
                cb(ok({ username: target.username, newLevel: level }));
                notifyMods(io, 'mod_grant', `${mod.username} set ${target.username} → ${level ?? 'none'}`, target.username).catch(() => { });
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('mod:set_level_by_code', async ({ friendCode, level }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const mod = await getPlayer(profileId);
                if (!mod || mod.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const target = await getPlayerByFriendCode(friendCode);
                if (!target)
                    throw new Error('No player found with that code.');
                const validLevels = ['moderator', 'senior_moderator', 'admin', 'owner', null];
                if (!validLevels.includes(level))
                    throw new Error('Invalid level.');
                await setGrantedModLevel(target.id, level);
                const updated = await getPlayer(target.id);
                if (!updated)
                    throw new Error('Player not found after update.');
                const targetSock = findSocketByProfile(io, target.id);
                if (targetSock)
                    targetSock.emit('player:profile', toPublicProfile(updated));
                await logRoleChange(profileId, mod.username, target, level);
                cb(ok({ username: target.username, newLevel: level }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:accept', async ({ fromProfileId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await acceptFriend(fromProfileId, profileId);
                recordActivity(profileId, 'became_friends', fromProfileId, {}).catch(() => { });
                recordActivity(fromProfileId, 'became_friends', profileId, {}).catch(() => { });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:decline', async ({ fromProfileId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await declineFriend(fromProfileId, profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:remove', async ({ profileId: friendId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await removeFriend(profileId, friendId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:list', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getFriends(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Invitable pool = friends + community follows (following + followers).
        socket.on('friend:invitable_list', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getInvitablePeople(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:requests', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getPendingRequests(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('friend:suggestions', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getFriendSuggestions(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('pet:data', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getPetData(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Tournaments ─────────────────────────────────────────────────────
        socket.on('tournament:list', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await listOpenTournaments()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('tournament:create', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const name = (data?.name ?? 'Tournament').slice(0, 50);
                const maxPlayers = Math.min(Math.max(Number(data?.maxPlayers ?? 8), 2), 16);
                const t = await createTournament(profileId, name, maxPlayers, 0);
                cb(ok(t));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('tournament:join', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await joinTournament(data.tournamentId, profileId);
                const t = await getTournament(data.tournamentId);
                cb(ok(t));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('tournament:leave', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await leaveTournament(data.tournamentId, profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('tournament:start', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await startTournament(data.tournamentId, profileId);
                const t = await getTournament(data.tournamentId);
                cb(ok(t));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('tournament:delete', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await deleteTournament(data.tournamentId, profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Daily Quests ─────────────────────────────────────────────────
        socket.on('challenge:today', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getDailyQuestsForPlayer(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Spectator Predictions ────────────────────────────────────────
        socket.on('prediction:submit', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const parsed = z.object({ roomId: z.string(), predicted: z.enum(['mafia', 'town', 'neutral', 'cult', 'yakuza']) }).safeParse(data);
                if (!parsed.success)
                    throw new Error('Invalid prediction.');
                const room = getRoom(parsed.data.roomId);
                if (!room)
                    throw new Error('Room not found.');
                const player = [...room.players.values()].find(p => p.profileId === profileId);
                if (!player?.isSpectator)
                    throw new Error('Only spectators can predict.');
                if (room.phase === 'lobby' || room.phase === 'game_over')
                    throw new Error('Game not active.');
                await sql `
          INSERT INTO spectator_predictions (id, room_id, player_id, predicted, created_at)
          VALUES (${randomUUID()}, ${parsed.data.roomId}, ${profileId}, ${parsed.data.predicted}, ${Date.now()})
          ON CONFLICT (room_id, player_id) DO UPDATE SET predicted = ${parsed.data.predicted}, created_at = ${Date.now()}
        `;
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Cosmetics ────────────────────────────────────────────────────
        socket.on('cosmetics:equip', async ({ type, itemId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const cosmetics = await equipCosmetic(profileId, type, itemId);
                cb(ok(cosmetics));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('cosmetics:get', async ({ profileId }, cb) => {
            try {
                cb(ok(await getCosmetics(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Batch-resolve equipped name colors for a list of profiles (for app-wide name coloring)
        socket.on('cosmetics:name_colors', async ({ profileIds }, cb) => {
            try {
                cb(ok(await getNameColors(profileIds ?? [])));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Same batch as name_colors plus the admin/owner flag (staff green in table games).
        socket.on('cosmetics:name_styles', async ({ profileIds }, cb) => {
            try {
                cb(ok(await getNameStyles(profileIds ?? [])));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * The verified (owner) profile ids, as one list. Deliberately NOT a batch
         * lookup beside name colours: the set is tiny and near-static, so clients
         * fetch it once per session and answer every badge question locally.
         */
        socket.on('players:verified_list', async (cb) => {
            try {
                cb(ok(await getVerifiedMap()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── verification management (owners only) ──────────────────────────
        // Deliberately owner-gated rather than moderator-gated: a badge is an
        // identity claim the whole app repeats, not a moderation action.
        const requireOwner = async () => {
            const me = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
            if (me?.moderatorLevel !== 'owner')
                throw new Error('Owners only.');
            return me;
        };
        socket.on('verify:list', async (cb) => {
            try {
                await requireOwner();
                cb(ok(await listVerified()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:name_shine', async (data, cb) => {
            try {
                const me = socket.data.profileId;
                if (!me)
                    throw new Error('Not authenticated.');
                cb(ok({ shine: await setOwnerShine(me, data?.shine ?? null) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('verify:set', async (data, cb) => {
            try {
                const me = await requireOwner();
                const target = await getPlayer(String(data?.targetProfileId ?? ''));
                if (!target)
                    throw new Error('Player not found.');
                if (target.moderatorLevel === 'owner') {
                    throw new Error('მფლობელს ოქროსფერი ბეჯი როლიდან აქვს — ცალკე მინიჭება არ სჭირდება.');
                }
                const tier = data?.tier === 'vip' ? 'vip' : null;
                await setVerifiedTier(target.id, tier);
                // The perks a badge unlocks are read from a snapshot that otherwise
                // refreshes on a timer; without this the new VIP waits up to a minute
                // for the thing they were just granted.
                await refreshVipSnapshot();
                await addModLog((tier ? 'verify_grant' : 'verify_revoke'), me.id, me.username, target.id, target.username, null, tier ? 'ლურჯი ვერიფიკაცია მიენიჭა' : 'ვერიფიკაცია მოეხსნა');
                cb(ok({ id: target.id, username: target.username, tier }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Buy a purchasable cosmetic item with coins, then unlock it
        socket.on('cosmetics:buy_item', async ({ itemId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const { newBalance, cosmetics } = await purchaseCosmeticItem(profileId, itemId);
                socket.emit('coins:updated', { coins: newBalance });
                cb(ok({ cosmetics, newBalance }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Perks (shop "Items" tab) ───────────────────────────────────────
        socket.on('perks:get', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok({ perks: await getPerks(profileId), catalog: Object.values(PERK_ITEMS) }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('perks:buy', async ({ perkId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const r = await buyPerk(profileId, String(perkId));
                socket.emit('coins:updated', { coins: r.coins });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('perks:configure', async ({ which, mode }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!TOGGLE_PERKS.includes(which))
                    throw new Error('უცნობი პარამეტრი');
                if (mode !== 'off' && mode !== 'always')
                    throw new Error('უცნობი რეჟიმი');
                const perks = await setPerkMode(profileId, which, mode);
                // The voice mask changes how this player's OWN mic is processed, and
                // only their client can do that — so it needs the new state pushed back
                // rather than waiting for the next perks:get.
                if (which === 'voicemask') {
                    socket.emit('perks:voicemask', { preset: mode === 'always' ? perks.voiceMaskPreset : null });
                }
                cb(ok({ perks }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Pick the variant of an owned perk: entrance style, room skin, voice preset. */
        socket.on('perks:choose', async ({ which, value }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!CHOICE_PERKS.includes(which))
                    throw new Error('უცნობი პარამეტრი');
                const perks = await setPerkChoice(profileId, which, String(value));
                if (which === 'voicemask' && perks.voiceMaskMode === 'always') {
                    socket.emit('perks:voicemask', { preset: perks.voiceMaskPreset });
                }
                // A host changing their skin should repaint the room they're already in,
                // not only the next one they open.
                if (which === 'roomskin') {
                    const room = socket.data.roomId ? getRoom(socket.data.roomId) : null;
                    const me = room?.players.get(socket.data.playerId ?? '');
                    if (room && me?.isHost) {
                        room.skin = perks.roomSkin === 'default' ? null : perks.roomSkin;
                        broadcastRoom(io, room);
                    }
                }
                cb(ok({ perks }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /**
         * Throw a sticker across everyone's screen in the current room.
         *
         * Rate-limited per socket on top of the perk cost: 30 stickers is enough to
         * make the lobby unreadable in ten seconds if fired in a loop, and the
         * thrower is the only one who can stop it.
         */
        socket.on('room:sticker', async ({ sticker }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const room = getRoomFromSocket(socket);
                const player = room.players.get(socket.data.playerId ?? '');
                if (!player)
                    throw new Error('Player not found.');
                if (!STICKER_SET.includes(String(sticker)))
                    throw new Error('უცნობი სტიკერი');
                if (!stickerRateOk(socket.id))
                    throw new Error('ცოტა მოითმინე.');
                // Consume BEFORE broadcasting — if the spend fails there is nothing to show.
                if (!await consumeSticker(profileId))
                    throw new Error('სტიკერები აღარ გაქვს.');
                io.to(room.id).emit('room:sticker', {
                    from: player.name, playerId: player.id, sticker: String(sticker),
                });
                cb(ok({ left: (await getPerks(profileId)).stickers }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** Tell a client which voice preset its own mic should use (or none). */
        socket.on('perks:voicemask_get', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok({ preset: null }));
                    return;
                }
                cb(ok({ preset: await resolveVoiceMask(profileId) }));
            }
            catch {
                cb(ok({ preset: null }));
            }
        });
        /** Spend one Post Boost on one of your own community posts. */
        socket.on('community:boost_post', async ({ postId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                // Spend first: boosting and then charging would hand a free boost to
                // anyone with zero units left. boostPost validates ownership of the
                // post and throws, so the failure path refunds the unit.
                if (!await consumePostBoost(profileId))
                    throw new Error('აწევა აღარ გაქვს.');
                let until;
                try {
                    until = await boostPost(String(postId), profileId, POST_BOOST_MS);
                }
                catch (e) {
                    await refundPostBoost(profileId).catch(() => { });
                    throw e;
                }
                cb(ok({ boostedUntil: until, left: (await getPerks(profileId)).postBoosts }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Live invisibility toggle while spectating — flips the runtime flag for the
        // current session only (does not change the saved default). Requires owning
        // the perk. Lets a spectator vanish/reappear mid-watch.
        socket.on('spectator:toggle_invisible', async ({ on }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const room = getRoomFromSocket(socket);
                const player = room.players.get(socket.data.playerId ?? '');
                if (!player || !player.isSpectator)
                    throw new Error('მხოლოდ დამკვირვებელს შეუძლია.');
                const perks = await getPerks(profileId);
                if (!perks.ownsInvisible)
                    throw new Error('ჯერ იყიდე უჩინარობა.');
                player.invisibleSpectator = !!on;
                broadcastRoom(io, room);
                cb(ok({ invisible: player.invisibleSpectator }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── ნუარი (adventure) ──────────────────────────────────────────────
        socket.on('noir:submit', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                // The client's own score is deliberately not read — noirService
                // recomputes it from the run's facts.
                const r = await noirSubmit(profileId, String(data?.name ?? ''), {
                    endingId: String(data?.endingId ?? ''),
                    tone: data?.tone,
                    chapter: Number(data?.chapter ?? 0),
                    scenesSeen: Number(data?.scenesSeen ?? 0),
                    stats: data?.stats ?? {},
                });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('noir:board', async (data, cb) => {
            try {
                cb(ok(await noirBoard(Number(data?.limit ?? 50))));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('noir:me', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await noirStats(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Appeals ────────────────────────────────────────────────────────
        // Filed by the banned player themselves, so this must NOT require the
        // normal "not banned" guards other handlers use.
        socket.on('appeal:create', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const me = await getPlayer(profileId);
                if (!me)
                    throw new Error('Player not found.');
                const ban = await getActiveBan(profileId);
                const mute = ban ? null : await getActiveMute(profileId);
                if (!ban && !mute)
                    throw new Error('შენ არ გაქვს გასაჩივრებელი შეზღუდვა.');
                const body = String(data?.body ?? '').trim();
                if (body.length < 10)
                    throw new Error('აღწერე მოკლედ რა მოხდა (მინიმუმ 10 სიმბოლო).');
                const a = await createAppeal(profileId, me.username, ban ? 'ban' : 'mute', body);
                await notifyMods(io, 'new_report', `ახალი გასაჩივრება: ${me.username}`, me.username);
                cb(ok(a));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /** What restriction (if any) this player could appeal, and their open appeal. */
        socket.on('appeal:mine', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok({ restricted: null, appeal: null }));
                    return;
                }
                const ban = await getActiveBan(profileId);
                const mute = ban ? null : await getActiveMute(profileId);
                const [row] = await sql `
          SELECT * FROM appeals WHERE player_id = ${profileId} ORDER BY created_at DESC LIMIT 1
        `;
                cb(ok({
                    restricted: ban ? 'ban' : mute ? 'mute' : null,
                    reason: ban?.reason ?? mute?.reason ?? null,
                    expiresAt: ban?.expiresAt ?? mute?.expiresAt ?? null,
                    appeal: row ? {
                        id: row.id, status: row.status, body: row.body,
                        createdAt: Number(row.created_at), decision: row.decision ?? '',
                    } : null,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('appeal:list', async (data, cb) => {
            try {
                const me = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
                if (!me?.isModerator)
                    throw new Error('Moderators only.');
                cb(ok(await getAppeals(data?.status ?? 'open')));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('appeal:decide', async (data, cb) => {
            try {
                const me = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
                if (!me?.isModerator)
                    throw new Error('Moderators only.');
                cb(ok(await decideAppeal(me.id, me.username, String(data?.appealId), !!data?.grant, String(data?.decision ?? ''))));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Per-moderator accountability, including how many of their bans were
        // later lifted on appeal.
        socket.on('mod:stats', async (cb) => {
            try {
                const me = socket.data.profileId ? await getPlayer(socket.data.profileId) : null;
                if (!me?.isModerator)
                    throw new Error('Moderators only.');
                cb(ok(await getModeratorStats(me.moderatorLevel === 'owner')));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Direct Messages ────────────────────────────────────────────────
        socket.on('dm:start', async ({ profileId: targetProfileId }, cb) => {
            try {
                const myProfileId = socket.data.profileId;
                if (!myProfileId)
                    throw new Error('Not authenticated.');
                if (myProfileId === targetProfileId)
                    throw new Error('Cannot message yourself.');
                const conv = await getOrCreateConversation(myProfileId, targetProfileId);
                const messages = await getMessages(conv.id, myProfileId);
                await markRead(conv.id, myProfileId);
                const otherProfile = await getPlayer(targetProfileId);
                cb(ok({
                    id: conv.id,
                    conversation: conv,
                    messages,
                    otherUsername: otherProfile?.username ?? 'Unknown',
                    otherAvatar: otherProfile?.avatar ?? '?',
                    otherAvatarUrl: otherProfile?.avatarUrl ?? null,
                }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:send', async ({ conversationId, text, type, replyToId }, cb) => {
            try {
                const senderId = socket.data.profileId;
                if (!senderId)
                    throw new Error('Not authenticated.');
                if (!text?.trim())
                    throw new Error('Message cannot be empty.');
                const msgType = type === 'sticker' || type === 'invite' ? type : 'text';
                if (msgType === 'sticker' && !DM_STICKER_KEYS.has(text.trim()))
                    throw new Error('Unknown sticker.');
                if (msgType === 'invite' && !/^[A-Z0-9]{6}$/i.test(text.trim()))
                    throw new Error('Invalid room code.');
                const [conv] = await sql `SELECT * FROM conversations WHERE id = ${conversationId}`;
                if (!conv)
                    throw new Error('Conversation not found.');
                const receiverId = conv.participant1 === senderId ? conv.participant2 : conv.participant1;
                if (conv.participant1 !== senderId && conv.participant2 !== senderId)
                    throw new Error('Not a participant.');
                const msg = await sendMessage(conversationId, senderId, text.trim(), receiverId, { type: msgType, replyToId: replyToId ?? null });
                // Notify recipient in real time with sender info for toast
                const recipientSocket = findSocketByProfile(io, receiverId);
                const senderProfile = await getPlayer(senderId);
                if (recipientSocket) {
                    recipientSocket.emit('dm:new_message', {
                        conversationId,
                        message: msg,
                        senderUsername: senderProfile?.username ?? 'Unknown',
                        senderAvatar: senderProfile?.avatar ?? '?',
                    });
                }
                else {
                    // Recipient is offline — send push notification
                    sendPushToUser(receiverId, {
                        title: `💬 ${senderProfile?.username ?? 'Someone'}`,
                        body: text.trim().slice(0, 100),
                    }).catch(() => { });
                }
                cb(ok(msg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── 1:1 calls (audio / video) — signaling only; media rides LiveKit ──
        // Both participants join a deterministic LiveKit room `dmcall_<sorted ids>`.
        async function callPeerOf(conversationId, selfId) {
            const [conv] = await sql `SELECT * FROM conversations WHERE id = ${conversationId}`;
            if (!conv)
                throw new Error('Conversation not found.');
            if (conv.participant1 !== selfId && conv.participant2 !== selfId)
                throw new Error('Not a participant.');
            return conv.participant1 === selfId ? conv.participant2 : conv.participant1;
        }
        socket.on('dm:call_invite', async ({ conversationId, video }, cb) => {
            try {
                const selfId = socket.data.profileId;
                if (!selfId)
                    throw new Error('Not authenticated.');
                const peerId = await callPeerOf(conversationId, selfId);
                const roomId = `dmcall_${[selfId, peerId].sort().join('_')}`;
                const me = await getPlayer(selfId);
                // Ring EVERY socket the peer has open (a phone may hold a stale + live
                // socket; the first match could be the dead one).
                let delivered = 0;
                for (const [, s] of io.sockets.sockets) {
                    if (s.data.profileId === peerId) {
                        s.emit('dm:call_ring', {
                            roomId,
                            conversationId,
                            video: !!video,
                            fromProfileId: selfId,
                            fromUsername: me?.username ?? 'Unknown',
                            fromAvatar: me?.avatar ?? '?',
                            fromAvatarUrl: me?.avatarUrl ?? null,
                        });
                        delivered++;
                    }
                }
                // Remember the ring so a phone that reconnects mid-ring gets it re-sent.
                pendingCalls.set(peerId, {
                    callerId: selfId, conversationId, roomId, video: !!video,
                    fromUsername: me?.username ?? 'Unknown', fromAvatar: me?.avatar ?? '?',
                    fromAvatarUrl: me?.avatarUrl ?? null, at: Date.now(),
                });
                // Always push too — iOS Safari suspends the socket when the screen locks
                // or the tab backgrounds, so the in-app ring alone is unreliable there.
                sendPushToUser(peerId, {
                    title: `📞 ${me?.username ?? 'Someone'}`,
                    body: video ? 'Video call' : 'Audio call',
                    tag: 'vm-call',
                    requireInteraction: true,
                    vibrate: [400, 200, 400, 200, 400],
                }).catch(() => { });
                // Even if no live socket received the ring (peer backgrounded on iOS),
                // keep the call "ringing": the push wakes them and deliverPendingCall
                // re-sends the ring the moment they reconnect. The caller still gets a
                // roomId so an answer that arrives later can connect.
                cb(ok({ roomId, delivered }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:call_answer', async ({ conversationId, roomId, accept }) => {
            try {
                const selfId = socket.data.profileId;
                if (!selfId)
                    return;
                pendingCalls.delete(selfId); // callee responded — stop re-ringing
                const peerId = await callPeerOf(conversationId, selfId);
                findSocketByProfile(io, peerId)?.emit('dm:call_answered', { roomId, accept: !!accept });
            }
            catch { /* ignore */ }
        });
        socket.on('dm:call_close', async ({ conversationId, roomId }) => {
            try {
                const selfId = socket.data.profileId;
                if (!selfId)
                    return;
                const peerId = await callPeerOf(conversationId, selfId);
                pendingCalls.delete(peerId); // caller hung up / cancelled — clear the ring
                pendingCalls.delete(selfId);
                findSocketByProfile(io, peerId)?.emit('dm:call_closed', { roomId });
            }
            catch { /* ignore */ }
        });
        // Persist a finished call as a DM (the caller reports the outcome).
        socket.on('dm:call_log', async ({ conversationId, kind, status, duration }, cb) => {
            try {
                const selfId = socket.data.profileId;
                if (!selfId)
                    return;
                const peerId = await callPeerOf(conversationId, selfId);
                const k = kind === 'video' ? 'video' : 'audio';
                const s = status === 'missed' || status === 'declined' ? status : 'completed';
                const msg = await sendCallLog(conversationId, selfId, { kind: k, status: s, duration });
                const me = await getPlayer(selfId);
                // Caller gets a silent echo so their open chat updates without a toast.
                socket.emit('dm:call_logged', { conversationId, message: msg });
                const peerSock = findSocketByProfile(io, peerId);
                if (s === 'completed') {
                    // Both were present — silent update, no toast/unread nag.
                    peerSock?.emit('dm:call_logged', { conversationId, message: msg });
                }
                else {
                    // Missed / declined — a real notification for the peer.
                    peerSock?.emit('dm:new_message', {
                        conversationId, message: msg,
                        senderUsername: me?.username ?? 'Unknown', senderAvatar: me?.avatar ?? '?',
                    });
                }
                cb?.(ok(msg));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        // Presence for the DM header: online / in-game / last-seen.
        socket.on('presence:get', async ({ profileId }, cb) => {
            try {
                if (!profileId)
                    throw new Error('Missing profileId.');
                const status = getPlayerStatus(profileId);
                let lastSeenAt = null;
                if (status === 'offline' && !appearsOffline(profileId)) {
                    const p = await getPlayer(profileId);
                    lastSeenAt = p?.lastSeenAt ?? null;
                }
                cb(ok({ status, lastSeenAt }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:voice', async (data, cb) => {
            try {
                const senderId = socket.data.profileId;
                if (!senderId)
                    throw new Error('Not authenticated.');
                if (!data.audioData?.startsWith('data:audio'))
                    throw new Error('Invalid audio data.');
                // A minute of speech: ~1 MB as Opus, more when the clip has been
                // levelled or had a voice applied and is therefore delivered as WAV.
                // A VIP records three times as long, so the transport cap has to move
                // with the recorder's or the longer clip is captured and then refused.
                const voiceCap = (await limitsFor(senderId)).voiceBytes;
                if (data.audioData.length > voiceCap)
                    throw new Error('Voice message too large.');
                const [conv] = await sql `SELECT * FROM conversations WHERE id = ${data.conversationId}`;
                if (!conv)
                    throw new Error('Conversation not found.');
                if (conv.participant1 !== senderId && conv.participant2 !== senderId)
                    throw new Error('Not a participant.');
                const receiverId = conv.participant1 === senderId ? conv.participant2 : conv.participant1;
                // Only a name from the known list is stored, so the badge can never
                // be forced to say something arbitrary by a modified client.
                const claimedFx = String(data.fx ?? '');
                const mayUseFx = VOICE_FX_NAMES.has(claimedFx)
                    && (!VIP_VOICE_FX_NAMES.has(claimedFx) || (await limitsFor(senderId)).vipVoices);
                const fx = mayUseFx ? claimedFx : null;
                const msg = await sendVoiceDm(data.conversationId, senderId, data.audioData, data.duration, receiverId, fx);
                const recipientSocket = findSocketByProfile(io, receiverId);
                const senderProfile = await getPlayer(senderId);
                if (recipientSocket) {
                    recipientSocket.emit('dm:new_message', {
                        conversationId: data.conversationId,
                        message: msg,
                        senderUsername: senderProfile?.username ?? 'Unknown',
                        senderAvatar: senderProfile?.avatar ?? '?',
                    });
                }
                else {
                    sendPushToUser(receiverId, {
                        title: `🎙 ${senderProfile?.username ?? 'Someone'}`,
                        body: 'Sent you a voice message',
                    }).catch(() => { });
                }
                cb(ok(msg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:image', async (data, cb) => {
            try {
                const senderId = socket.data.profileId;
                if (!senderId)
                    throw new Error('Not authenticated.');
                if (!data.imageData?.startsWith('data:image/') && !isGifCdnUrl(data.imageData))
                    throw new Error('Invalid image data.');
                if (data.imageData.length > 950000)
                    throw new Error('სურათი ძალიან დიდია — სცადე პატარა.');
                const [conv] = await sql `SELECT * FROM conversations WHERE id = ${data.conversationId}`;
                if (!conv)
                    throw new Error('Conversation not found.');
                if (conv.participant1 !== senderId && conv.participant2 !== senderId)
                    throw new Error('Not a participant.');
                const receiverId = conv.participant1 === senderId ? conv.participant2 : conv.participant1;
                const msg = await sendImageDm(data.conversationId, senderId, data.imageData, data.viewOnce === true);
                const recipientSocket = findSocketByProfile(io, receiverId);
                const senderProfile = await getPlayer(senderId);
                if (recipientSocket) {
                    recipientSocket.emit('dm:new_message', {
                        conversationId: data.conversationId,
                        message: msg,
                        senderUsername: senderProfile?.username ?? 'Unknown',
                        senderAvatar: senderProfile?.avatar ?? '?',
                    });
                }
                else {
                    sendPushToUser(receiverId, {
                        title: `🖼 ${senderProfile?.username ?? 'Someone'}`,
                        body: 'Sent you a photo',
                    }).catch(() => { });
                }
                cb(ok(msg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Lightweight typing relay — no persistence, only to the online peer.
        socket.on('dm:typing', async ({ conversationId }) => {
            try {
                const senderId = socket.data.profileId;
                if (!senderId)
                    return;
                const [conv] = await sql `SELECT participant1, participant2 FROM conversations WHERE id = ${conversationId}`;
                if (!conv)
                    return;
                if (conv.participant1 !== senderId && conv.participant2 !== senderId)
                    return;
                const receiverId = conv.participant1 === senderId ? conv.participant2 : conv.participant1;
                const recipientSocket = findSocketByProfile(io, receiverId);
                if (recipientSocket)
                    recipientSocket.emit('dm:typing', { conversationId, fromUserId: senderId });
            }
            catch { /* best effort */ }
        });
        socket.on('dm:list', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const conversations = await listConversations(profileId);
                cb(ok(conversations));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:messages', async ({ conversationId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const [conv] = await sql `SELECT * FROM conversations WHERE id = ${conversationId}`;
                if (!conv || (conv.participant1 !== profileId && conv.participant2 !== profileId)) {
                    throw new Error('Not a participant.');
                }
                const messages = await getMessages(conversationId, profileId);
                const peerId = await markRead(conversationId, profileId);
                if (peerId) {
                    const peerSocket = findSocketByProfile(io, peerId);
                    if (peerSocket)
                        peerSocket.emit('dm:read', { conversationId, readerId: profileId });
                }
                cb(ok(messages));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:mark_read', async ({ conversationId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const peerId = await markRead(conversationId, profileId);
                // Live seen-receipt (✓✓) for the peer's open chat.
                if (peerId) {
                    const peerSocket = findSocketByProfile(io, peerId);
                    if (peerSocket)
                        peerSocket.emit('dm:read', { conversationId, readerId: profileId });
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── DM reactions (❤️🔥😂👍😮😢 — one per user per message) ─────────
        socket.on('dm:react', async ({ messageId, emoji }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!DM_REACTION_EMOJIS.has(emoji))
                    throw new Error('Invalid reaction.');
                const { conversationId, emoji: finalEmoji } = await toggleDmReaction(messageId, profileId, emoji);
                // Notify both participants for live chip updates.
                const [conv] = await sql `SELECT participant1, participant2 FROM conversations WHERE id = ${conversationId}`;
                for (const pid of [conv.participant1, conv.participant2]) {
                    const s = findSocketByProfile(io, pid);
                    if (s)
                        s.emit('dm:reaction', { conversationId, messageId, reactorId: profileId, emoji: finalEmoji });
                }
                cb(ok({ emoji: finalEmoji }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── View-once photo opened — burn it ──────────────────────────────
        socket.on('dm:viewonce_open', async ({ messageId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const burned = await markViewOnceViewed(messageId, profileId);
                cb(ok({ burned }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:unread_count', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok(0));
                    return;
                }
                const count = await getTotalUnread(profileId);
                cb(ok(count));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('dm:delete', async ({ conversationId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await deleteConversationForUser(conversationId, profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Lobby Chat ────────────────────────────────────────────────────
        socket.on('lobby:history', async (_data, cb) => {
            try {
                if (!socket.data.profileId)
                    throw new Error('Not authenticated.');
                cb(ok(_lobbyChat.slice(-50)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lobby:send', async ({ text }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const trimmed = (text ?? '').trim().slice(0, 200);
                if (!trimmed)
                    throw new Error('Empty message.');
                const [ban, mute, player] = await Promise.all([
                    getActiveBan(profileId),
                    getActiveMute(profileId),
                    getPlayer(profileId),
                ]);
                if (ban)
                    throw new Error('You are banned.');
                if (mute)
                    throw new Error('You are muted.');
                if (!player)
                    throw new Error('Player not found.');
                const msg = {
                    id: randomUUID(),
                    profileId,
                    username: player.username,
                    avatar: player.avatar,
                    avatarUrl: player.avatarUrl ?? null,
                    text: trimmed,
                    level: player.level,
                    nameColor: player.cosmetics?.equippedNameColor ?? null,
                    createdAt: Date.now(),
                };
                _lobbyChat.push(msg);
                if (_lobbyChat.length > MAX_LOBBY_CHAT)
                    _lobbyChat.shift();
                io.emit('lobby:message', msg);
                cb(ok(msg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lobby:delete_msg', async ({ msgId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const player = await getPlayer(profileId);
                if (!player?.isModerator)
                    throw new Error('Moderator only.');
                const idx = _lobbyChat.findIndex(m => m.id === msgId);
                if (idx !== -1)
                    _lobbyChat.splice(idx, 1);
                io.emit('lobby:msg_deleted', { msgId });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Clan Chat ─────────────────────────────────────────────────────
        // Members join their clan's chat room to receive live messages; history
        // is returned on join. The clan is always derived from the sender's own
        // membership, so a player can only ever read/write their own clan's chat.
        socket.on('clan:chat_join', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const membership = await getClanMembershipByPlayer(profileId);
                if (!membership)
                    throw new Error('You are not in a clan.');
                socket.join(`clanchat:${membership.id}`);
                cb(ok((_clanChat.get(membership.id) ?? []).slice(-50)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:chat_leave', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                const membership = profileId ? await getClanMembershipByPlayer(profileId) : null;
                if (membership)
                    socket.leave(`clanchat:${membership.id}`);
                cb?.(ok(null));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('clan:chat_send', async ({ text }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const trimmed = (text ?? '').trim().slice(0, 300);
                if (!trimmed)
                    throw new Error('Empty message.');
                const [ban, mute, player, membership] = await Promise.all([
                    getActiveBan(profileId),
                    getActiveMute(profileId),
                    getPlayer(profileId),
                    getClanMembershipByPlayer(profileId),
                ]);
                if (ban)
                    throw new Error('You are banned.');
                if (mute)
                    throw new Error('You are muted.');
                if (!player)
                    throw new Error('Player not found.');
                if (!membership)
                    throw new Error('You are not in a clan.');
                const msg = {
                    id: randomUUID(), clanId: membership.id, profileId,
                    username: player.username, avatar: player.avatar, avatarUrl: player.avatarUrl ?? null,
                    text: trimmed, level: player.level,
                    nameColor: player.cosmetics?.equippedNameColor ?? null, createdAt: Date.now(),
                };
                const arr = _clanChat.get(membership.id) ?? [];
                arr.push(msg);
                if (arr.length > MAX_CLAN_CHAT)
                    arr.shift();
                _clanChat.set(membership.id, arr);
                // Ensure the sender is subscribed even if they didn't explicitly join.
                socket.join(`clanchat:${membership.id}`);
                io.to(`clanchat:${membership.id}`).emit('clan:message', msg);
                cb(ok(msg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('clan:chat_delete', async ({ msgId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const [player, membership] = await Promise.all([
                    getPlayer(profileId), getClanMembershipByPlayer(profileId),
                ]);
                if (!membership)
                    throw new Error('You are not in a clan.');
                const arr = _clanChat.get(membership.id) ?? [];
                const idx = arr.findIndex(m => m.id === msgId);
                if (idx === -1) {
                    cb(ok(null));
                    return;
                }
                const target = arr[idx];
                const isLeader = membership.memberRole === 'owner' || membership.memberRole === 'admin';
                const canDelete = target.profileId === profileId || isLeader || !!player?.isModerator;
                if (!canDelete)
                    throw new Error('Not allowed.');
                arr.splice(idx, 1);
                io.to(`clanchat:${membership.id}`).emit('clan:msg_deleted', { msgId });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Referral count ───────────────────────────────────────────────
        socket.on('profile:referral_count', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const count = await getReferralCount(profileId);
                cb(ok(count));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Economy — Coins & Gifts ─────────────────────────────────────
        socket.on('coins:balance', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok({ coins: 0 }));
                    return;
                }
                const coins = await getCoins(profileId);
                cb(ok({ coins }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('coins:daily_reward', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const result = await claimDailyReward(profileId);
                if (!result.alreadyClaimed) {
                    socket.emit('coins:updated', { coins: result.balance });
                }
                cb(ok(result));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Gifts (v3): market → sealed box → open → collection / public display ──
        // One system. The recipient is told live (a red dot on the top bar + a notification); the gift stays sealed
        // until they open it. Old clients' `coins:send_gift` / `gifts:catalog` / `gifts:player_gifts` are answered
        // from the same tables so a stale app keeps working.
        const giftViewer = async () => {
            const id = socket.data.profileId ?? null;
            if (!id)
                return { id: null, isAdmin: false };
            const me = await getPlayer(id);
            return { id, isAdmin: me?.moderatorLevel === 'owner' || me?.moderatorLevel === 'admin' };
        };
        const doSendGift = async (data) => {
            const profileId = socket.data.profileId;
            if (!profileId)
                throw new Error('საჩუქრის გასაგზავნად შედი ანგარიშში.');
            const mute = await getActiveMute(profileId);
            if (mute && String(data?.message ?? '').trim())
                throw new Error('მუტის დროს საჩუქარს ტექსტს ვერ დაურთავ.');
            const r = await sendUserGift({
                senderId: profileId, recipientId: String(data?.recipientId ?? ''), giftId: String(data?.giftId ?? ''),
                message: data?.message, anonymous: !!data?.anonymous,
            });
            socket.emit('coins:updated', { coins: r.newBalance });
            // Every device of the recipient: the gift (for a toast), the new count, and the notification row.
            let delivered = false;
            for (const [, s] of io.sockets.sockets) {
                if (s.data.profileId !== data.recipientId)
                    continue;
                delivered = true;
                s.emit('gifts:new', { gift: r.gift, unread: r.recipientUnread });
                if (r.notification)
                    s.emit('community:notification', r.notification);
            }
            if (!delivered) {
                // Spoiler-free: never says which gift. An anonymous gift names nobody.
                sendPushToUser(data.recipientId, giftPushPayload(r.gift.senderName, !!data?.anonymous)).catch(() => { });
            }
            return r;
        };
        socket.on('gifts:market', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                const catalog = await getGiftCatalog(false);
                cb(ok({ catalog, balance: profileId ? await getCoins(profileId) : 0, canSend: !!profileId }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // "My people": friends, DM contacts, recent co-players and gift recipients, best first.
        socket.on('gifts:suggest', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(ok([]));
                    return;
                }
                cb(ok(await getGiftSuggestions(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:send', async (data, cb) => {
            try {
                const r = await doSendGift(data);
                cb(ok({ newBalance: r.newBalance, giftId: r.giftId }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Legacy name, same system.
        socket.on('coins:send_gift', async (data, cb) => {
            try {
                const r = await doSendGift(data);
                cb(ok({ newBalance: r.newBalance }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:inbox', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getGiftInbox(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:unread', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                cb(ok({ count: profileId ? await getUnreadGiftCount(profileId) : 0 }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:open', async ({ id }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const r = await openUserGift(profileId, String(id ?? ''));
                // Their other devices drop the red dot too.
                for (const [, s] of io.sockets.sockets)
                    if (s.data.profileId === profileId)
                        s.emit('gifts:unread', { count: r.unread });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:open_all', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const r = await openAllUserGifts(profileId);
                for (const [, s] of io.sockets.sockets)
                    if (s.data.profileId === profileId)
                        s.emit('gifts:unread', { count: r.unread });
                cb(ok(r));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:collection', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getGiftCollection(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:set_hidden', async ({ id, hidden }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await setGiftHidden(profileId, String(id ?? ''), !!hidden)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:set_pinned', async ({ id, pinned }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await setGiftPinned(profileId, String(id ?? ''), !!pinned)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:of', async ({ profileId: targetId }, cb) => {
            try {
                if (!targetId || typeof targetId !== 'string')
                    throw new Error('profileId required.');
                const v = await giftViewer();
                cb(ok(await getGiftsOf(targetId, v.id, v.isAdmin)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Legacy shape for stale clients: the displayed gifts as the old list.
        socket.on('gifts:player_gifts', async ({ profileId: targetId }, cb) => {
            try {
                const v = await giftViewer();
                const { gifts } = await getGiftsOf(String(targetId ?? ''), v.id, v.isAdmin);
                cb(ok(gifts.filter(g => !g.hidden).map(g => ({
                    id: g.id, recipientId: g.toUser, senderId: g.senderId ?? '', senderUsername: g.senderName, senderAvatar: g.senderAvatar,
                    senderAvatarUrl: g.senderAvatarUrl, giftId: g.giftId, giftKey: g.giftId, giftName: g.giftName, giftIcon: g.giftIcon,
                    giftImageUrl: g.giftImageUrl, giftRarity: g.giftRarity, giftStars: g.giftStars, coinCost: 0, message: g.message,
                    transactionId: '', createdAt: g.createdAt, receiverPublicId: null, receiverName: '', senderPublicId: null,
                }))));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:catalog', async (cb) => {
            try {
                cb(ok(await getGiftCatalog(false)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('gifts:leaderboard', async (cb) => {
            try {
                cb(ok(await giftLeaderboard()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('coins:transactions', async ({ profileId: targetId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                // A player can view their own transactions; owner can view anyone's
                const requester = await getPlayer(profileId);
                const resolvedId = targetId && requester?.moderatorLevel === 'owner' ? targetId : profileId;
                const txs = await getTransactions(resolvedId);
                cb(ok(txs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Economy — Owner only ────────────────────────────────────────
        socket.on('owner:coins_grant', async ({ targetProfileId, amount, description }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const target = await getPlayer(targetProfileId);
                if (!target)
                    throw new Error('Player not found.');
                const result = await grantCoins(profileId, targetProfileId, Number(amount), description ?? '');
                // Notify target if online
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock)
                    targetSock.emit('coins:updated', { coins: result.newBalance });
                cb(ok(result));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:coins_deduct', async ({ targetProfileId, amount, description }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const target = await getPlayer(targetProfileId);
                if (!target)
                    throw new Error('Player not found.');
                const result = await deductCoins(profileId, targetProfileId, Number(amount), description ?? '');
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock)
                    targetSock.emit('coins:updated', { coins: result.newBalance });
                cb(ok(result));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:coins_refund', async ({ transactionId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                await refundGift(transactionId, profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:gift_create', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner' && requester?.moderatorLevel !== 'admin')
                    throw new Error('Admins only.'); // gifts may be made by admins; moving coins stays the owner's
                const gift = await createGift(profileId, data);
                cb(ok(gift));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:gift_update', async ({ giftId, ...data }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner' && requester?.moderatorLevel !== 'admin')
                    throw new Error('Admins only.'); // gifts may be made by admins; moving coins stays the owner's
                if (!giftId)
                    throw new Error('giftId required.');
                const gift = await updateGift(giftId, data);
                cb(ok(gift));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:gift_catalog_all', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner' && requester?.moderatorLevel !== 'admin')
                    throw new Error('Admins only.'); // gifts may be made by admins; moving coins stays the owner's
                const catalog = await getGiftCatalog(true);
                cb(ok(catalog));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('owner:all_transactions', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (requester?.moderatorLevel !== 'owner')
                    throw new Error('Owner only.');
                const txs = await getAllTransactions(500);
                cb(ok(txs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Ranked ELO ──────────────────────────────────────────────────
        socket.on('rating:get_my', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const rating = await getPlayerRating(profileId);
                cb(ok(rating ? {
                    elo: rating.elo,
                    peakElo: rating.peakElo,
                    tier: rating.tier,
                    rankedWins: rating.rankedWins,
                    rankedLosses: rating.rankedLosses,
                    isPlaced: rating.isPlaced,
                    placementGames: rating.placementGames,
                } : null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('rating:leaderboard', async (cb) => {
            try {
                const data = await getRankedLeaderboard(50);
                cb(ok(data));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Season ──────────────────────────────────────────────────────
        socket.on('season:current', async (cb) => {
            try {
                const season = await getActiveSeason();
                cb(ok(season));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('season:leaderboard', async (data, cb) => {
            try {
                const entries = await getSeasonLeaderboard(data?.seasonId ?? '');
                cb(ok(entries));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('season:my_history', async (cb) => {
            try {
                if (!socket.data.profileId) {
                    cb(err('Not authenticated'));
                    return;
                }
                const history = await getMySeasonHistory(socket.data.profileId);
                cb(ok(history));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Replays ─────────────────────────────────────────────────────
        socket.on('replay:list', async (data, cb) => {
            try {
                const { limit = 20, offset = 0 } = data ?? {};
                const replays = await listReplays(limit, offset);
                cb(ok(replays));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('replay:get', async (data, cb) => {
            try {
                const replay = await getReplay(data.replayId);
                if (!replay) {
                    cb(err('Not found'));
                    return;
                }
                cb(ok(replay));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('replay:my', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated'));
                    return;
                }
                const replays = await getMyReplays(profileId);
                cb(ok(replays));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Push Notifications ───────────────────────────────────────────
        socket.on('push:subscribe', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const { endpoint, p256dh, auth } = data;
                if (!endpoint || !p256dh || !auth)
                    throw new Error('Invalid subscription data.');
                await sql `
          INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
          VALUES (${profileId}, ${endpoint}, ${p256dh}, ${auth})
          ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
        `;
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('push:unsubscribe', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const { endpoint } = data;
                if (endpoint) {
                    await sql `DELETE FROM push_subscriptions WHERE endpoint = ${endpoint} AND user_id = ${profileId}`;
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Spectator Theater: Spec Chat ──────────────────────────────────────
        socket.on('spec:chat', async (data, cb) => {
            try {
                if (!rateOk(socket.id, 10)) {
                    cb(err('Rate limit.'));
                    return;
                }
                const room = getRoom(data.roomId);
                if (!room) {
                    cb(err('Room not found.'));
                    return;
                }
                const player = getPlayerBySocket(room, socket.id);
                if (!player?.isSpectator) {
                    cb(err('Only spectators can use spec chat.'));
                    return;
                }
                const text = (data.text ?? '').trim().slice(0, 200);
                if (!text) {
                    cb(err('Message is empty.'));
                    return;
                }
                const msg = {
                    id: randomUUID(),
                    senderId: player.profileId ?? player.id,
                    senderName: player.name,
                    text,
                    t: Date.now(),
                };
                io.to(`spec:${data.roomId}`).emit('spec:message', msg);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message ?? 'Error'));
            }
        });
        // ── Spectator Theater: Cast Suspicion Vote ─────────────────────────────
        socket.on('spec:vote_suspect', async (data, cb) => {
            try {
                const room = getRoom(data.roomId);
                if (!room) {
                    cb(err('Room not found.'));
                    return;
                }
                const player = getPlayerBySocket(room, socket.id);
                if (!player?.isSpectator) {
                    cb(err('Only spectators can vote.'));
                    return;
                }
                if (room.phase === 'lobby' || room.phase === 'game_over') {
                    cb(err('No active game.'));
                    return;
                }
                const suspect = room.players.get(data.suspectedPlayerId);
                if (!suspect || suspect.isSpectator) {
                    cb(err('Invalid suspect.'));
                    return;
                }
                const voterId = player.profileId ?? player.id;
                const gameId = room.startedAt ? `${room.id}_${room.startedAt}` : room.id;
                await sql `
          INSERT INTO spectator_suspicion_votes (id, game_id, voter_id, suspected_player_id, created_at)
          VALUES (${randomUUID()}, ${gameId}, ${voterId}, ${data.suspectedPlayerId}, ${Date.now()})
          ON CONFLICT (game_id, voter_id) DO UPDATE SET suspected_player_id = EXCLUDED.suspected_player_id, created_at = EXCLUDED.created_at
        `;
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message ?? 'Error'));
            }
        });
        // ── Spectator Theater: Get Suspicion Results ───────────────────────────
        socket.on('spec:suspicion_results', async (data, cb) => {
            try {
                const votes = await sql `
          SELECT voter_id, suspected_player_id FROM spectator_suspicion_votes
          WHERE game_id = ${data.gameId}
        `;
                cb(ok(votes));
            }
            catch (e) {
                cb(err(e.message ?? 'Error'));
            }
        });
        // ════════════════════════════════════════════════════════════════
        // Community Hub — completely separate from Mafia game rooms/state.
        // ════════════════════════════════════════════════════════════════
        // ── Void News ─────────────────────────────────────────────────
        socket.on('community:news_list', async (cb) => {
            try {
                cb(ok(await listNews()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:news_create', async ({ title, content, pinned }, cb) => {
            try {
                const profileId = socket.data.profileId;
                await requireOwnerLevel(profileId);
                const post = await createNews(profileId, title, content, !!pinned);
                await notifyAllPlayers('void_news', 'Void News', post.title, null);
                cb(ok(post));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:news_delete', async ({ id }, cb) => {
            try {
                await requireOwnerLevel(socket.data.profileId);
                await deleteNews(id);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Max Recommends ───────────────────────────────────────────
        socket.on('community:recommend_list', async (cb) => {
            try {
                cb(ok(await listRecommends()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:recommend_create', async ({ category, title, review, imageUrl }, cb) => {
            try {
                await requireOwnerLevel(socket.data.profileId);
                cb(ok(await createRecommend(category, title, review, imageUrl ?? null)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:recommend_delete', async ({ id }, cb) => {
            try {
                await requireOwnerLevel(socket.data.profileId);
                await deleteRecommend(id);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Daily Thoughts ───────────────────────────────────────────
        socket.on('community:thought_list', async (cb) => {
            try {
                cb(ok(await listThoughts()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:thought_create', async ({ content, pinned }, cb) => {
            try {
                await requireOwnerLevel(socket.data.profileId);
                cb(ok(await createThought(content, !!pinned)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:thought_delete', async ({ id }, cb) => {
            try {
                await requireOwnerLevel(socket.data.profileId);
                await deleteThought(id);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Community Feed ───────────────────────────────────────────
        socket.on('community:feed_list', async ({ before }, cb) => {
            try {
                cb(ok(await listFeed(socket.data.profileId, before)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_create', async ({ content, imageUrl }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await requireNotCommunityBanned(profileId);
                const post = await createPost(profileId, content, imageUrl ?? null);
                io.emit('community:post_new', post);
                cb(ok(post));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_delete', async ({ id }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                const isMod = !!requester && canDo(requester, 'kick');
                await deletePost(id, profileId, isMod);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_like', async ({ postId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await toggleLike(postId, profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_react', async ({ postId, emoji }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const result = await togglePostReaction(postId, profileId, emoji);
                cb(ok(result));
                io.emit('community:post_reacted', { postId, reactions: result.reactions, myReaction: result.myReaction });
                if (result.added && result.authorId && result.authorId !== profileId) {
                    (async () => {
                        try {
                            const reactor = await getPlayer(profileId);
                            const notif = await createNotification(result.authorId, 'post_reaction', `${emoji} რეაქცია`, `${reactor?.username ?? 'ვიღაცამ'} დაარეაქთა ${emoji} შენს პოსტზე`, null, { actorId: profileId, actorAvatarUrl: reactor?.avatarUrl ?? null, postId: postId });
                            const ownerSock = findSocketByProfile(io, result.authorId);
                            if (ownerSock)
                                ownerSock.emit('community:notification', notif);
                        }
                        catch { }
                    })();
                }
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:get_reaction_users', async ({ postId }, cb) => {
            try {
                const rows = await sql `
          SELECT r.emoji, p.username, p.avatar_url, r.player_id
          FROM community_post_reactions r
          JOIN players p ON p.id = r.player_id
          WHERE r.post_id = ${postId}
          ORDER BY r.created_at ASC
        `;
                cb(ok(rows));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:leaderboard', async (cb) => {
            try {
                const leaders = await getWeeklyLeaderboard();
                cb(ok(leaders));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_comment', async ({ postId, content, parentId, gifUrl }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await requireNotCommunityBanned(profileId);
                const comment = await addComment(postId, profileId, content ?? '', { parentId: parentId ?? null, gifUrl: gifUrl ?? null });
                // Notifications: post author, replied-to comment author, @mentions.
                (async () => {
                    try {
                        const me = await getPlayer(profileId);
                        const myName = me?.username ?? 'ვიღაც';
                        const preview = mentionsToPlain(content ?? '').trim().slice(0, 80) || '🎞 GIF';
                        const notifiedIds = new Set([profileId]);
                        const pushLive = (targetId, notif) => {
                            const s = findSocketByProfile(io, targetId);
                            if (s)
                                s.emit('community:notification', notif);
                        };
                        if (parentId) {
                            const [parent] = await sql `SELECT author_id FROM community_post_comments WHERE id = ${parentId}`;
                            if (parent && !notifiedIds.has(parent.author_id)) {
                                notifiedIds.add(parent.author_id);
                                const n = await createNotification(parent.author_id, 'comment_reply', `💬 ${myName} გიპასუხა`, preview, null, { actorId: profileId, actorAvatarUrl: me?.avatarUrl ?? null, postId });
                                pushLive(parent.author_id, n);
                            }
                        }
                        const [post] = await sql `SELECT author_id, is_anonymous FROM community_posts WHERE id = ${postId}`;
                        if (post && !post.is_anonymous && !notifiedIds.has(post.author_id)) {
                            notifiedIds.add(post.author_id);
                            const n = await createNotification(post.author_id, 'comment', `💬 ${myName}-მა დააკომენტარა შენს პოსტს`, preview, null, { actorId: profileId, actorAvatarUrl: me?.avatarUrl ?? null, postId });
                            pushLive(post.author_id, n);
                        }
                        await notifyMentions(content ?? '', profileId, myName, 'comment', { postId, actorAvatarUrl: me?.avatarUrl ?? null, push: pushLive });
                    }
                    catch { /* notifications are best-effort */ }
                })();
                cb(ok(comment));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_comments', async ({ postId }, cb) => {
            try {
                cb(ok(await getComments(postId, socket.data.profileId ?? undefined)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:comment_like', async ({ commentId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await toggleCommentLike(commentId, profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:comment_react', async ({ commentId, emoji }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const result = await toggleCommentReaction(commentId, profileId, emoji);
                cb(ok(result));
                if (result.added && result.authorId && result.authorId !== profileId) {
                    (async () => {
                        try {
                            const reactor = await getPlayer(profileId);
                            const notif = await createNotification(result.authorId, 'comment_reaction', `${emoji} რეაქცია`, `${reactor?.username ?? 'ვიღაცამ'} დაარეაქთა ${emoji} შენს კომენტარზე`, null, { actorId: profileId, actorAvatarUrl: reactor?.avatarUrl ?? null });
                            const ownerSock = findSocketByProfile(io, result.authorId);
                            if (ownerSock)
                                ownerSock.emit('community:notification', notif);
                        }
                        catch { }
                    })();
                }
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:get_comment_reaction_users', async ({ commentId }, cb) => {
            try {
                const rows = await sql `
          SELECT r.emoji, p.username, p.avatar_url, r.player_id
          FROM community_comment_reactions r
          JOIN players p ON p.id = r.player_id
          WHERE r.comment_id = ${commentId}
          ORDER BY r.created_at ASC
        `;
                cb(ok(rows));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_edit', async ({ postId, content }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await requireNotCommunityBanned(profileId);
                const [oldRow] = await sql `SELECT content, is_anonymous FROM community_posts WHERE id = ${postId}`;
                const post = await editPost(postId, profileId, content);
                io.emit('community:post_updated', post);
                // Mentions added in the edit also notify (not for anonymous posts; not for people already mentioned).
                if (!oldRow?.is_anonymous) {
                    const me = await getPlayer(profileId);
                    notifyMentions(content ?? '', profileId, me?.username ?? 'ვიღაც', 'post', {
                        postId, oldText: oldRow?.content ?? '', actorAvatarUrl: me?.avatarUrl ?? null,
                        push: (tid, n) => { const sk = findSocketByProfile(io, tid); if (sk)
                            sk.emit('community:notification', n); },
                    }).catch(() => { });
                }
                cb(ok(post));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:comment_delete', async ({ commentId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                // An admin or the owner may remove anybody's comment (it is written in the moderation log); everybody else only their own.
                const [own] = await sql `SELECT author_id FROM community_post_comments WHERE id = ${commentId}`;
                if (own && own.author_id !== profileId) {
                    const me = await getPlayer(profileId);
                    if (!['admin', 'owner'].includes(me?.moderatorLevel ?? ''))
                        throw new Error('Not authorized.');
                    await deleteCommentAsStaff(commentId);
                    await logCommunityModAction(profileId, 'delete_comment', own.author_id, null, commentId).catch(() => { });
                    io.emit('community:comment_deleted', { commentId });
                }
                else {
                    await deleteComment(commentId, profileId);
                }
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_report', async ({ postId, reason }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await reportPost(postId, profileId, reason);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Follow System ─────────────────────────────────────────────
        socket.on('community:follow', async ({ targetId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await follow(profileId, targetId);
                const follower = await getPlayer(profileId);
                const notif = await createNotification(targetId, 'new_follower', '👤 ახალი მიმდევარი', `${follower?.username ?? 'ვიღაცამ'} დაგიწყო გამოწერა`, null, { actorId: profileId, actorAvatarUrl: follower?.avatarUrl ?? null });
                const targetSock = findSocketByProfile(io, targetId);
                if (targetSock)
                    targetSock.emit('community:notification', notif);
                recordActivity(profileId, 'followed', targetId, { targetUsername: follower?.username }).catch(() => { });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:unfollow', async ({ targetId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await unfollow(profileId, targetId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:profile', async ({ profileId: targetId }, cb) => {
            try {
                const viewerId = socket.data.profileId ?? '';
                const profile = await getCommunityProfileV2(targetId, viewerId);
                if (!profile) {
                    cb(err('Player not found.'));
                    return;
                }
                cb(ok(profile));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Community Events: live meetups (eventSocket.ts) ────────────
        registerEventHandlers(io, socket, eventDeps(io));
        registerNewYearHandlers(socket, { ok, err });
        registerScheduledDmHandlers(socket, scheduledDmDeps(io));
        // ── Notifications ─────────────────────────────────────────────
        socket.on('community:notifications', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await listNotifications(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:notifications_unread', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getUnreadNotificationCount(profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:notifications_mark_read', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await markNotificationsRead(profileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Community Lounges ─────────────────────────────────────────
        socket.on('community:lounge_list', async (cb) => {
            try {
                const rows = await listLoungeRows();
                const lounges = rows.map((row) => {
                    const { listenerCount, speakerCount } = loungeGetCounts(row.id);
                    return rowToLounge(row, listenerCount, speakerCount);
                });
                cb(ok(lounges));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:lounge_create', async ({ name, description }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await requireNotCommunityBanned(profileId);
                cb(ok(await createLounge(profileId, name, description)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:lounge_delete', async ({ loungeId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                const isMod = !!requester?.moderatorLevel;
                // Force-remove all members from in-memory state
                const members = loungeGetMembers(loungeId);
                for (const m of members) {
                    loungeRemoveMember(loungeId, m.socketId);
                    io.to(m.socketId).emit('lounge:kicked');
                }
                await deleteLounge(loungeId, profileId, isMod);
                io.emit('community:lounge_removed', { loungeId });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:lounge_set_live', async ({ loungeId, isLive, lastTopic }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const row = await getLoungeRow(loungeId);
                if (!row)
                    throw new Error('Lounge not found.');
                const requester = await getPlayer(profileId);
                const isOwnerLevel = requester?.moderatorLevel === 'owner';
                const isLoungeOwner = row.owner_id === profileId;
                if (!isOwnerLevel && !isLoungeOwner)
                    throw new Error('Not authorized.');
                await setLoungeLive(loungeId, isLive, lastTopic ?? null);
                await broadcastLoungeState(io, loungeId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Community Moderation (separate from Mafia mod tools) ───────
        socket.on('community:report_list', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (!requester || !canDo(requester, 'view_reports'))
                    throw new Error('Insufficient permissions.');
                cb(ok(await listCommunityReports()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:report_resolve', async ({ reportId, status }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (!requester || !canDo(requester, 'resolve_reports'))
                    throw new Error('Insufficient permissions.');
                await resolveCommunityReport(reportId, status);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:ban', async ({ targetProfileId, reason, duration }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (!requester || !canDo(requester, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                // the feed's ban: `duration` in seconds, 0 = permanent. Same limits by role, and never on an equal or higher rank.
                const tooLong = banRefusal(requester.moderatorLevel, duration, true);
                if (tooLong)
                    throw new Error(tooLong);
                const ranks = ['moderator', 'senior_moderator', 'admin', 'owner'];
                const targetStaff = (await getPlayer(targetProfileId))?.moderatorLevel;
                if (targetStaff && ranks.indexOf(targetStaff) >= ranks.indexOf(requester.moderatorLevel ?? ''))
                    throw new Error('Cannot ban a moderator of equal or higher rank.');
                const ban = await communityBanPlayer(targetProfileId, profileId, reason, duration);
                const targetSock = findSocketByProfile(io, targetProfileId);
                if (targetSock)
                    targetSock.emit('community:notification', {
                        id: ban.id, type: 'community_ban', title: 'Community Hub access restricted',
                        body: reason, link: null, read: false, createdAt: ban.issuedAt,
                    });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:unban', async ({ targetProfileId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const requester = await getPlayer(profileId);
                if (!requester || !canDo(requester, 'ban_short'))
                    throw new Error('Insufficient permissions.');
                await communityUnbanPlayer(targetProfileId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Community V2 Extensions ─────────────────────────────────────────────
        socket.on('community:profile_update', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await updateCommunityProfile(profileId, data);
                const profile = await getCommunityProfileV2(profileId, profileId);
                cb(ok(profile));
                // Check profile completion bonus (avatar + banner = 300 coins)
                if (data.coverUrl) {
                    checkProfileCompletionBonus(profileId).then(r => {
                        if (r.awarded)
                            socket.emit('coin:bonus', { type: 'profile_complete', coins: 300, newBalance: r.newBalance });
                    }).catch(() => { });
                }
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:feed_v2', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const posts = await listFeedV2(profileId, { category: data.category ?? 'all', before: data.before, hashtag: data.hashtag });
                cb(ok(posts));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:user_posts', async ({ authorId, before }, cb) => {
            try {
                const viewerId = socket.data.profileId ?? '';
                const posts = await getUserPosts(authorId, viewerId, { before });
                cb(ok(posts));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_get', async (data, cb) => {
            try {
                const viewerId = socket.data.profileId ?? '';
                const post = await getPostById(data.postId, viewerId);
                if (!post) {
                    cb(err('Post not found.'));
                    return;
                }
                cb(ok(post));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Stories (24h ephemeral) ───────────────────────────────────────
        socket.on('community:stories_list', async (cb) => {
            try {
                cb(ok(await listActiveStories(socket.data.profileId ?? undefined)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:story_view', async ({ storyId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb?.(ok(null));
                    return;
                }
                await recordStoryView(storyId, profileId);
                cb?.(ok(null));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('community:story_viewers', async ({ storyId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                cb(ok(await getStoryViewers(storyId, profileId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Toggle a reaction (one per user per story) and broadcast fresh counts.
        socket.on('community:story_react', async ({ storyId, reaction }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const result = await toggleStoryReaction(storyId, profileId, reaction);
                cb?.(ok(result)); // caller gets counts + their own reaction
                // Real-time: push updated counts to everyone (socket.io broadcast).
                io.emit('community:story_reacted', { storyId, reactions: result.reactions });
                // New reaction on someone else's story → notify the owner (unread) + live red dot.
                if (result.added && result.authorId && result.authorId !== profileId) {
                    const reactor = await getPlayer(profileId);
                    const notif = await createNotification(result.authorId, 'story_reaction', `${reaction} სტორის რეაქცია`, `${reactor?.username ?? 'ვიღაცამ'} დაარეაქთა ${reaction} შენს სტორიზე`, `story:${storyId}`, { actorId: profileId, actorAvatarUrl: reactor?.avatarUrl ?? null });
                    const ownerSock = findSocketByProfile(io, result.authorId);
                    if (ownerSock) {
                        ownerSock.emit('community:notification', notif);
                        ownerSock.emit('community:story_notif', { storyId }); // drives the story-icon red dot live
                    }
                }
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('community:story_reactions', async ({ storyId }, cb) => {
            try {
                cb(ok(await getStoryReactions(storyId, socket.data.profileId ?? undefined)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Red-dot state for the owner's own story icon (story-reaction notifications).
        socket.on('community:story_notif_unread', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                cb(ok(profileId ? await getUnreadStoryReactionCount(profileId) : 0));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // Mark read when the owner opens their story / the reaction list → red dot disappears.
        socket.on('community:story_notif_read', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (profileId)
                    await markStoryReactionNotificationsRead(profileId);
                cb?.(ok(null));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('community:story_create', async ({ imageUrl, caption, tags, musicVideoId, musicTitle }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const ban = await getActiveBan(profileId);
                if (ban)
                    throw new Error('You are banned.');
                const story = await createStory(profileId, imageUrl, caption ?? '', tags, musicVideoId, musicTitle);
                cb(ok(story));
                const tagged = (story.tags ?? []).filter(t => t.id !== profileId);
                if (tagged.length > 0) {
                    const me = await getPlayer(profileId);
                    const myName = me?.username ?? 'ვიღაცამ';
                    for (const t of tagged) {
                        createNotification(t.id, 'story_tag', '📸 სთორიზე დაგთეგეს', `${myName}-მა სთორიზე დაგთეგა`, `story:${story.id}`, { actorId: profileId, actorAvatarUrl: me?.avatarUrl ?? null }).then(notif => {
                            const sock = findSocketByProfile(io, t.id);
                            if (sock)
                                sock.emit('community:notification', notif);
                            sendPushToUser(t.id, { title: '📸 სთორიზე დაგთეგეს', body: `${myName}-მა სთორიზე დაგთეგა` }).catch(() => { });
                        }).catch(() => { });
                    }
                }
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:story_delete', async ({ id }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                const player = await getPlayer(profileId);
                await deleteStory(id, profileId, !!player?.isModerator);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        /*
         * ── Going live ────────────────────────────────────────────────────────
         *
         * The handlers live in `liveSocket.ts`. Not for tidiness: the socket tests
         * could not import this file — it drags in every game in the app — so they
         * re-implemented the live handlers standalone, agreed with their own copy,
         * and passed while the real one was missing the line that put a host into
         * their own broadcast room. Both sides call the same function now.
         */
        registerLiveHandlers(io, socket, { rateOk, ok, err });
        /*
         * ── Legacy character ──────────────────────────────────────────────────
         *
         * Read-only. There is deliberately no socket event that grants XP: XP is
         * earned by the server watching a game end, never by a client asking for
         * it, and an endpoint that awards on request is an endpoint that awards on
         * a modified client's request.
         */
        /** One player's whole Legacy identity. Own profile if no id is given. */
        socket.on('legacy:character', async (payload, cb) => {
            const ack = typeof payload === 'function' ? payload : cb;
            if (typeof ack !== 'function')
                return;
            try {
                const target = (typeof payload === 'object' && payload?.userId) || socket.data.profileId;
                if (!target) {
                    ack(err('Not authenticated.'));
                    return;
                }
                const character = await getCharacter(String(target));
                ack(character ? ok(character) : err('No such player.'));
            }
            catch (e) {
                ack(err(e?.message ?? 'Failed.'));
            }
        });
        /** Everybody, by the one total. Separate from the per-game boards. */
        socket.on('legacy:leaderboard', async (payload, cb) => {
            const ack = typeof payload === 'function' ? payload : cb;
            if (typeof ack !== 'function')
                return;
            try {
                ack(ok(await legacyLeaderboard(Number(payload?.limit) || 50)));
            }
            catch (e) {
                ack(err(e?.message ?? 'Failed.'));
            }
        });
        /*
         * Level and aura for a screenful of names at once.
         *
         * A lobby of twelve and a feed page of twenty each need this for every name
         * on screen; asking per name is how a list gets slow.
         */
        socket.on('legacy:badges', async (payload, cb) => {
            const ack = typeof payload === 'function' ? payload : cb;
            if (typeof ack !== 'function')
                return;
            try {
                const ids = Array.isArray(payload?.userIds) ? payload.userIds.map(String) : [];
                ack(ok(await legacyBadges(ids)));
            }
            catch (e) {
                ack(err(e?.message ?? 'Failed.'));
            }
        });
        socket.on('community:post_create_v2', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                if (!data.content?.trim() && data.postType === 'text') {
                    cb(err('Content required.'));
                    return;
                }
                const post = await createPostV2(profileId, data);
                io.emit('community:post_new', post);
                recordActivity(profileId, 'posted', post.id, { postType: data.postType, preview: mentionsToPlain(data.content ?? '').slice(0, 80) }).catch(() => { });
                // @mention notifications (skip for anonymous posts — don't leak the author).
                if (!data.isAnonymous) {
                    getPlayer(profileId).then(me => notifyMentions(data.content ?? '', profileId, me?.username ?? 'ვიღაც', 'post', {
                        postId: post.id, actorAvatarUrl: me?.avatarUrl ?? null,
                        push: (tid, n) => { const sk = findSocketByProfile(io, tid); if (sk)
                            sk.emit('community:notification', n); },
                    })).catch(() => { });
                }
                cb(ok(post));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_pin', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (!profile?.isModerator && profile?.moderatorLevel !== 'owner') {
                    cb(err('Unauthorized.'));
                    return;
                }
                await pinPost(data.postId, data.pin, profileId);
                io.emit('community:post_pinned', data.postId, !!data.pin);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_feature', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (!profile?.isModerator && profile?.moderatorLevel !== 'owner') {
                    cb(err('Unauthorized.'));
                    return;
                }
                await featurePost(data.postId, data.feature, profileId);
                io.emit('community:post_featured', { postId: data.postId, featured: !!data.feature });
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_hide', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (!profile?.isModerator && profile?.moderatorLevel !== 'owner') {
                    cb(err('Unauthorized.'));
                    return;
                }
                await hidePost(data.postId, profileId);
                io.emit('community:post_hidden', data.postId);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_save', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const saved = await togglePostSave(data.postId, profileId);
                cb(ok({ saved }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:post_saves', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const posts = await getSavedPosts(profileId, data.before);
                cb(ok(posts));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:poll_vote', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const results = await votePoll(data.postId, profileId, data.optionId);
                cb(ok(results));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:showcase_set', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await setShowcaseAchievement(profileId, data.slot, data.achievementKey);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:showcase_clear', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await clearShowcaseSlot(profileId, data.slot);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:people_list', async (dataOrCb, maybeCb) => {
            const cb = typeof dataOrCb === 'function' ? dataOrCb : maybeCb;
            const data = typeof dataOrCb === 'function' ? {} : (dataOrCb ?? {});
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const people = await listPeopleDirectory(profileId);
                cb(ok(people));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:followers_list', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const list = await getFollowersList(data.profileId, profileId);
                cb(ok(list));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:following_list', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const list = await getFollowingList(data.profileId, profileId);
                cb(ok(list));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:search', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                if (!data.query?.trim()) {
                    cb(ok({ posts: [], people: [], hashtags: [], lounges: [], clans: [] }));
                    return;
                }
                const results = await searchCommunity(data.query, profileId);
                cb(ok(results));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:mention_search', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                // An error, never an empty list: "nobody found" must only ever mean that.
                if (!allowSearch(profileId)) {
                    cb(err('Too many requests.'));
                    return;
                }
                cb(ok(await searchMentionable(profileId, String(data?.q ?? ''))));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // The people picker: a list to browse (my people first, then everyone) and a search over every player, self included.
        socket.on('community:player_search', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                if (!allowSearch(profileId))
                    throw new Error('Too many requests.');
                cb?.(ok(await findPlayers(profileId, data?.q, { offset: data?.offset })));
            }
            catch (e) {
                cb?.(err(e.message));
            }
        });
        socket.on('community:online_members', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await upsertOnlineSeen(profileId);
                const members = await getOnlineMembers();
                cb(ok({ members, count: members.length }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:badge_assign', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (profile?.moderatorLevel !== 'owner' && !profile?.isModerator) {
                    cb(err('Unauthorized.'));
                    return;
                }
                await assignBadge(data.targetId, data.badge, profileId);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:badge_revoke', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (profile?.moderatorLevel !== 'owner' && !profile?.isModerator) {
                    cb(err('Unauthorized.'));
                    return;
                }
                await revokeBadge(data.targetId, data.badge);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Debate Rooms ──────────────────────────────────────────────────────
        socket.on('debate:list', async ({ status } = {}, cb) => {
            try {
                const safeStatus = (status === 'all' || status === 'open' || status === 'finished') ? status : 'open';
                const debates = await listDebates(safeStatus);
                cb(ok(debates));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:get', async ({ debateId }, cb) => {
            try {
                const profileId = socket.data.profileId ?? '';
                const debate = await getDebateFull(debateId, profileId);
                if (!debate) {
                    cb(err('Debate not found.'));
                    return;
                }
                cb(ok(debate));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:create', async ({ topic, description }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const debate = await createDebate(profileId, topic, description ?? '');
                io.emit('debate:new', debate);
                cb(ok(debate));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:join', async ({ debateId, side }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const safeSide = (side === 'pro' || side === 'con' || side === 'spectator') ? side : 'spectator';
                const participant = await joinDebate(debateId, profileId, safeSide);
                io.to(`debate:${debateId}`).emit('debate:participant_update', participant);
                socket.join(`debate:${debateId}`);
                // Emit current debate state so the joining socket gets phase info
                const debateFull = await getDebateFull(debateId, profileId);
                if (debateFull) {
                    socket.emit('debate:phase_update', debateFull);
                }
                recordActivity(profileId, 'joined_debate', debateId, { side }).catch(() => { });
                cb(ok(participant));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:argument', async ({ debateId, content }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const arg = await postArgument(debateId, profileId, content);
                io.to(`debate:${debateId}`).emit('debate:new_argument', arg);
                recordActivity(profileId, 'debate_argument', debateId, { preview: content.slice(0, 80) }).catch(() => { });
                cb(ok(arg));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:vote', async ({ debateId, side }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const counts = await voteDebate(debateId, profileId, side);
                io.to(`debate:${debateId}`).emit('debate:vote_update', { debateId, counts });
                cb(ok(counts));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:close', async ({ debateId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const debate = await closeDebate(debateId, profileId);
                io.emit('debate:closed', debate);
                cb(ok(debate));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:subscribe', async ({ debateId }, cb) => {
            socket.join(`debate:${debateId}`);
            cb(ok(null));
        });
        socket.on('debate:unsubscribe', async ({ debateId }, cb) => {
            socket.leave(`debate:${debateId}`);
            cb(ok(null));
        });
        socket.on('debate:start', async ({ debateId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const debate = await startDebate(debateId, profileId);
                io.to(`debate:${debateId}`).emit('debate:phase_update', debate);
                const dur = PHASE_DURATION_SECONDS[debate.phase] ?? 0;
                if (dur > 0)
                    scheduleDebatePhaseAdvance(io, debateId, dur);
                cb(ok(debate));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:skip_phase', async ({ debateId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const existing = debatePhaseTimers.get(debateId);
                if (existing) {
                    clearTimeout(existing);
                    debatePhaseTimers.delete(debateId);
                }
                const debate = await skipPhase(debateId, profileId);
                io.to(`debate:${debateId}`).emit('debate:phase_update', debate);
                const dur = PHASE_DURATION_SECONDS[debate.phase] ?? 0;
                if (dur > 0)
                    scheduleDebatePhaseAdvance(io, debateId, dur);
                cb(ok(debate));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:raise_hand', async ({ debateId, side }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const safeSide = side === 'pro' ? 'pro' : 'con';
                await raiseHand(debateId, profileId, safeSide);
                const hands = await getRaisedHands(debateId);
                io.to(`debate:${debateId}`).emit('debate:hands_update', { debateId, hands });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:lower_hand', async ({ debateId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await lowerHand(debateId, profileId);
                const hands = await getRaisedHands(debateId);
                io.to(`debate:${debateId}`).emit('debate:hands_update', { debateId, hands });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:promote', async ({ debateId, targetPlayerId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const participant = await promoteSpeaker(debateId, targetPlayerId, profileId);
                const hands = await getRaisedHands(debateId);
                io.to(`debate:${debateId}`).emit('debate:participant_update', participant);
                io.to(`debate:${debateId}`).emit('debate:hands_update', { debateId, hands });
                cb(ok(participant));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:voice_join', async ({ debateId, side }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const player = await getPlayer(profileId);
                const safeSide = (side === 'pro' || side === 'con' || side === 'spectator') ? side : 'spectator';
                const peers = debateVoiceJoin(debateId, profileId, socket.id, safeSide, player?.username ?? '???');
                const iceServers = buildIceConfig();
                socket.join(`debate:voice:${debateId}`);
                socket.to(`debate:voice:${debateId}`).emit('debate:voice_peer_joined', {
                    socketId: socket.id, playerId: profileId, username: player?.username ?? '???', side: safeSide
                });
                cb(ok({ peers: peers.map(p => ({ socketId: p.socketId, playerId: p.playerId, username: p.username, side: p.side })), iceServers }));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('debate:voice_leave', ({ debateId }, cb) => {
            const profileId = socket.data.profileId;
            if (profileId) {
                debateVoiceLeave(debateId, profileId);
                socket.leave(`debate:voice:${debateId}`);
                socket.to(`debate:voice:${debateId}`).emit('debate:voice_peer_left', { socketId: socket.id });
            }
            if (typeof cb === 'function')
                cb(ok(null));
        });
        socket.on('debate:voice_offer', ({ debateId, to, sdp }, cb) => {
            io.to(to).emit('debate:voice_offer', { from: socket.id, sdp });
            if (typeof cb === 'function')
                cb(ok(null));
        });
        socket.on('debate:voice_answer', ({ debateId, to, sdp }, cb) => {
            io.to(to).emit('debate:voice_answer', { from: socket.id, sdp });
            if (typeof cb === 'function')
                cb(ok(null));
        });
        socket.on('debate:voice_ice', ({ debateId, to, candidate }, cb) => {
            io.to(to).emit('debate:voice_ice', { from: socket.id, candidate });
            if (typeof cb === 'function')
                cb(ok(null));
        });
        // ── Activity Feed ─────────────────────────────────────────────────────
        socket.on('activity:feed', async (_data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const events = await getFriendActivityFeed(profileId);
                cb(ok(events));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:privacy_get', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const settings = await getPrivacySettings(profileId);
                cb(ok(settings));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:privacy_set', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                await setPrivacySettings(profileId, data);
                cb(ok(undefined));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('community:mod_logs', async (cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const profile = await getPlayer(profileId);
                if (!profile?.isModerator && profile?.moderatorLevel !== 'owner') {
                    cb(err('Unauthorized.'));
                    return;
                }
                const logs = await getCommunityModLogs(100);
                cb(ok(logs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Admin Panel Events ────────────────────────────────────────────────
        socket.on('admin:user_search', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { query } = data;
                if (!query || query.trim().length < 2) {
                    cb(err('Query too short.'));
                    return;
                }
                const users = await adminSearchUser(query.trim());
                cb(ok(users));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:user_profile', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { playerId } = data;
                const profile = await adminGetUserProfile(playerId);
                if (!profile) {
                    cb(err('User not found.'));
                    return;
                }
                cb(ok(profile));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:user_action', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { action, playerId, reason, duration } = data;
                const requesterRank = { moderator: 1, senior_moderator: 2, admin: 3, owner: 4 }[requester.moderatorLevel] ?? 0;
                const target = playerId ? await getPlayer(playerId) : null;
                if (!target) {
                    cb(err('User not found.'));
                    return;
                }
                const targetRank = { moderator: 1, senior_moderator: 2, admin: 3, owner: 4 }[target.moderatorLevel] ?? 0;
                if (target.id === requester.id || targetRank >= requesterRank) {
                    cb(err('You cannot moderate yourself or an equal/higher-ranked moderator.'));
                    return;
                }
                const actionReason = String(reason ?? '').trim().slice(0, 300);
                if (action === 'warn') {
                    await issueWarning(playerId, requester.id, reason ?? '');
                    await logCommunityModAction(requester.id, 'warn', playerId, null, reason ?? '');
                }
                else if (action === 'mute') {
                    await muteUser(playerId, requester.id, reason ?? '', duration ?? 3600);
                    await logCommunityModAction(requester.id, 'mute', playerId, null, reason ?? '');
                }
                else if (action === 'unmute') {
                    await unmuteUser(playerId);
                    await logCommunityModAction(requester.id, 'unmute', playerId, null, '');
                }
                else if (action === 'suspend') {
                    await suspendUser(playerId, requester.id, reason ?? '', duration ?? 86400);
                    await logCommunityModAction(requester.id, 'suspend', playerId, null, reason ?? '');
                }
                else if (action === 'unsuspend') {
                    await liftSuspension(playerId);
                    await logCommunityModAction(requester.id, 'unsuspend', playerId, null, '');
                }
                else if (action === 'ban') {
                    const banDuration = Number(duration ?? 0);
                    if (!actionReason) {
                        cb(err('A reason is required for a community ban.'));
                        return;
                    }
                    if (!Number.isFinite(banDuration) || !Number.isInteger(banDuration) || banDuration < 0 || banDuration > 2592000) {
                        cb(err('Ban duration must be between 1 second and 30 days, or zero for permanent.'));
                        return;
                    }
                    if (banDuration === 0 && requesterRank < 3) {
                        cb(err('Permanent community bans require admin or owner rank.'));
                        return;
                    }
                    await communityBanPlayer(playerId, requester.id, actionReason, banDuration);
                    await logCommunityModAction(requester.id, 'ban', playerId, null, `${actionReason} (duration: ${banDuration === 0 ? 'permanent' : `${banDuration}s`})`);
                }
                else if (action === 'unban') {
                    await communityUnbanPlayer(playerId);
                    await logCommunityModAction(requester.id, 'unban', playerId, null, '');
                }
                else if (action === 'profile_controls') {
                    if (requester.moderatorLevel !== 'owner' && requester.moderatorLevel !== 'admin') {
                        cb(err('Unauthorized.'));
                        return;
                    }
                    const { profileLocked, secretModeDisabled, forcePublic } = data;
                    await setProfileControls(playerId, { profileLocked, secretModeDisabled, forcePublic });
                    await logCommunityModAction(requester.id, 'profile_controls', playerId, null, JSON.stringify({ profileLocked, secretModeDisabled, forcePublic }));
                }
                else {
                    cb(err('Unknown action.'));
                    return;
                }
                cb(ok({}));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:post_action', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { action, postId } = data;
                if (action === 'delete') {
                    if (requester.moderatorLevel !== 'owner') {
                        cb(err('Only owner can delete posts.'));
                        return;
                    }
                    await adminDeletePost(postId, requester.id);
                    await logCommunityModAction(requester.id, 'delete_post', null, postId, '');
                    io.emit('community:post_deleted', { postId });
                }
                else if (action === 'restore') {
                    if (requester.moderatorLevel !== 'owner') {
                        cb(err('Only owner can restore.'));
                        return;
                    }
                    await adminRestorePost(postId);
                    await logCommunityModAction(requester.id, 'restore_post', null, postId, '');
                }
                else if (action === 'pin') {
                    await pinPost(postId, true, requester.id);
                    io.emit('community:post_pinned', postId, true);
                }
                else if (action === 'unpin') {
                    await pinPost(postId, false, requester.id);
                    io.emit('community:post_pinned', postId, false);
                }
                else if (action === 'feature') {
                    await featurePost(postId, true, requester.id);
                    io.emit('community:post_featured', { postId, featured: true });
                }
                else if (action === 'unfeature') {
                    await featurePost(postId, false, requester.id);
                    io.emit('community:post_featured', { postId, featured: false });
                }
                else if (action === 'hide') {
                    await hidePost(postId, requester.id);
                    io.emit('community:post_hidden', postId);
                }
                else {
                    cb(err('Unknown action.'));
                    return;
                }
                cb(ok({}));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:post_list', async (_data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const isOwner = requester.moderatorLevel === 'owner';
                const rows = await sql `
          SELECT p.id, p.author_id, p.content, p.post_type, p.created_at, p.is_pinned, p.is_featured,
                 p.hidden, p.likes_count, p.comments_count, p.is_anonymous,
                 pl.username AS author_name
          FROM community_posts p
          JOIN players pl ON pl.id = p.author_id
          WHERE p.deleted_at IS NULL
          ORDER BY p.created_at DESC
          LIMIT 50
        `;
                const posts = rows.map(r => {
                    const isAnon = Boolean(r.is_anonymous);
                    const anonName = generateAnonymousName(r.author_id);
                    return {
                        id: r.id,
                        authorId: r.author_id,
                        isAnonymous: isAnon,
                        authorName: isAnon ? anonName : r.author_name,
                        realAuthorName: isOwner && isAnon ? r.author_name : null,
                        content: r.content ?? '',
                        postType: r.post_type ?? 'text',
                        createdAt: Number(r.created_at),
                        isPinned: Boolean(r.is_pinned),
                        isFeatured: Boolean(r.is_featured),
                        hidden: Boolean(r.hidden),
                        likesCount: Number(r.likes_count ?? 0),
                        commentsCount: Number(r.comments_count ?? 0),
                    };
                });
                cb(ok(posts));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:comment_action', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { action, commentId } = data;
                if (action === 'delete') {
                    await adminDeleteComment(commentId, requester.id);
                    await logCommunityModAction(requester.id, 'delete_comment', null, null, commentId);
                    io.emit('community:comment_deleted', { commentId });
                }
                else if (action === 'restore') {
                    if (requester.moderatorLevel !== 'owner') {
                        cb(err('Only owner can restore.'));
                        return;
                    }
                    await adminRestoreComment(commentId);
                    await logCommunityModAction(requester.id, 'restore_comment', null, null, commentId);
                }
                else {
                    cb(err('Unknown action.'));
                    return;
                }
                cb(ok({}));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:debate_action', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { action, debateId } = data;
                if (action === 'delete') {
                    await adminDeleteDebate(debateId, requester.id);
                    await logCommunityModAction(requester.id, 'delete_debate', null, debateId, '');
                    io.emit('community:debate_deleted', { debateId });
                }
                else if (action === 'restore') {
                    if (requester.moderatorLevel !== 'owner') {
                        cb(err('Only owner can restore.'));
                        return;
                    }
                    await adminRestoreDebate(debateId);
                }
                else if (action === 'pin') {
                    await adminSetDebateFlags(debateId, { pinned: true });
                    await logCommunityModAction(requester.id, 'pin_debate', null, debateId, '');
                    io.emit('community:debate_updated', { debateId, pinned: true });
                }
                else if (action === 'unpin') {
                    await adminSetDebateFlags(debateId, { pinned: false });
                    io.emit('community:debate_updated', { debateId, pinned: false });
                }
                else if (action === 'feature') {
                    await adminSetDebateFlags(debateId, { featured: true });
                    await logCommunityModAction(requester.id, 'feature_debate', null, debateId, '');
                    io.emit('community:debate_updated', { debateId, featured: true });
                }
                else if (action === 'unfeature') {
                    await adminSetDebateFlags(debateId, { featured: false });
                    io.emit('community:debate_updated', { debateId, featured: false });
                }
                else if (action === 'lock') {
                    await adminSetDebateFlags(debateId, { locked: true });
                    await logCommunityModAction(requester.id, 'lock_debate', null, debateId, '');
                    io.emit('community:debate_updated', { debateId, locked: true });
                }
                else if (action === 'unlock') {
                    await adminSetDebateFlags(debateId, { locked: false });
                    io.emit('community:debate_updated', { debateId, locked: false });
                }
                else {
                    cb(err('Unknown action.'));
                    return;
                }
                cb(ok({}));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:report_list', async (_data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['moderator', 'senior_moderator', 'admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const reports = await listAllReports();
                cb(ok(reports));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:audit_logs', async (_data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || !['admin', 'owner'].includes(requester.moderatorLevel ?? '')) {
                    cb(err('Unauthorized.'));
                    return;
                }
                const logs = await getAdminAuditLogs();
                cb(ok(logs));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('admin:deleted_content', async (data, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId) {
                    cb(err('Not authenticated.'));
                    return;
                }
                const requester = await getPlayer(profileId);
                if (!requester || requester.moderatorLevel !== 'owner') {
                    cb(err('Unauthorized.'));
                    return;
                }
                const { type } = data;
                const content = await listDeletedContent(type);
                cb(ok(content));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ════════════════════════════════════════════════════════════════
        // Lounge Voice — independent P2P mesh signaling for Community
        // lounges. Mirrors voice:* above but with zero Room/Phase coupling.
        // ════════════════════════════════════════════════════════════════
        socket.on('lounge:join', async ({ loungeId, asSpeaker }, cb) => {
            try {
                const profileId = socket.data.profileId;
                if (!profileId)
                    throw new Error('Not authenticated.');
                await requireNotCommunityBanned(profileId);
                const row = await getLoungeRow(loungeId);
                if (!row)
                    throw new Error('Lounge not found.');
                const player = await getPlayer(profileId);
                if (!player)
                    throw new Error('Player not found.');
                if (socket.data.loungeId && socket.data.loungeId !== loungeId) {
                    handleLoungeLeave(io, socket);
                }
                const isOwnerLevel = player.moderatorLevel === 'owner';
                const isLoungeOwner = row.owner_id === profileId;
                let role = 'listener';
                if (isOwnerLevel || isLoungeOwner)
                    role = 'host';
                else if (asSpeaker)
                    role = 'speaker';
                const member = {
                    socketId: socket.id, playerId: profileId,
                    username: player.username, avatar: player.avatar,
                    avatarUrl: player.avatarUrl ?? null,
                    role, handRaised: false, joinedAt: Date.now(),
                };
                const existing = loungeJoin(loungeId, member);
                socket.data.loungeId = loungeId;
                socket.join(`lounge:${loungeId}`);
                for (const peer of existing) {
                    io.to(peer.socketId).emit('lounge:peer-joined', { socketId: socket.id, name: member.username, role });
                }
                const iceConfig = buildIceConfig();
                cb(ok({
                    peers: existing.map(p => ({ socketId: p.socketId, name: p.username, role: p.role })),
                    role,
                    iceServers: iceConfig.iceServers,
                }));
                await broadcastLoungeState(io, loungeId);
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
            }
            catch (e) {
                cb(err(e.message ?? 'Failed to join lounge.'));
            }
        });
        socket.on('lounge:leave', () => {
            const loungeId = socket.data.loungeId;
            handleLoungeLeave(io, socket);
            if (loungeId)
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
        });
        socket.on('lounge:offer', ({ to, sdp }, cb) => {
            io.to(to).emit('lounge:offer', { from: socket.id, sdp });
            cb(ok(null));
        });
        socket.on('lounge:answer', ({ to, sdp }, cb) => {
            io.to(to).emit('lounge:answer', { from: socket.id, sdp });
            cb(ok(null));
        });
        socket.on('lounge:ice-candidate', ({ to, candidate }) => {
            io.to(to).emit('lounge:ice-candidate', { from: socket.id, candidate });
        });
        socket.on('lounge:raise_hand', (cb) => {
            try {
                const loungeId = socket.data.loungeId;
                if (!loungeId)
                    throw new Error('Not in a lounge.');
                const member = loungeSetHandRaised(loungeId, socket.id, true);
                if (!member)
                    throw new Error('Not in this lounge.');
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lounge:lower_hand', (cb) => {
            try {
                const loungeId = socket.data.loungeId;
                if (!loungeId)
                    throw new Error('Not in a lounge.');
                const member = loungeSetHandRaised(loungeId, socket.id, false);
                if (!member)
                    throw new Error('Not in this lounge.');
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lounge:promote', async ({ targetPlayerId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const loungeId = socket.data.loungeId;
                if (!profileId || !loungeId)
                    throw new Error('Not in a lounge.');
                const self = loungeGetMemberByPlayerId(loungeId, profileId);
                if (!self || self.role !== 'host')
                    throw new Error('Only the host can promote.');
                const target = loungeGetMemberByPlayerId(loungeId, targetPlayerId);
                if (!target)
                    throw new Error('Member not found.');
                loungeSetRole(loungeId, target.socketId, 'speaker');
                io.to(target.socketId).emit('lounge:promoted');
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
                await broadcastLoungeState(io, loungeId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lounge:demote', async ({ targetPlayerId }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const loungeId = socket.data.loungeId;
                if (!profileId || !loungeId)
                    throw new Error('Not in a lounge.');
                const self = loungeGetMemberByPlayerId(loungeId, profileId);
                if (!self || self.role !== 'host')
                    throw new Error('Only the host can demote.');
                const target = loungeGetMemberByPlayerId(loungeId, targetPlayerId);
                if (!target)
                    throw new Error('Member not found.');
                loungeSetRole(loungeId, target.socketId, 'listener');
                io.to(target.socketId).emit('lounge:demoted');
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
                await broadcastLoungeState(io, loungeId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lounge:kick', async ({ targetPlayerId, reason }, cb) => {
            try {
                const profileId = socket.data.profileId;
                const loungeId = socket.data.loungeId;
                if (!profileId || !loungeId)
                    throw new Error('Not in a lounge.');
                const self = loungeGetMemberByPlayerId(loungeId, profileId);
                if (!self || self.role !== 'host')
                    throw new Error('Only the host can kick.');
                const target = loungeGetMemberByPlayerId(loungeId, targetPlayerId);
                if (!target)
                    throw new Error('Member not found.');
                loungeRemoveMember(loungeId, target.socketId);
                io.to(target.socketId).emit('lounge:kicked', { reason: reason || 'Removed by host.' });
                const targetSocket = io.sockets.sockets.get(target.socketId);
                if (targetSocket) {
                    targetSocket.leave(`lounge:${loungeId}`);
                    targetSocket.data.loungeId = null;
                }
                io.to(`lounge:${loungeId}`).emit('lounge:member_update', { loungeId, members: loungeGetMembers(loungeId) });
                await broadcastLoungeState(io, loungeId);
                cb(ok(null));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('lounge:members', (data, cb) => {
            try {
                cb(ok(loungeGetMembers(data.loungeId)));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Checkers mini-game ──────────────────────────────────────────
        registerCheckersHandlers(io, socket);
        // ── Joker card game ─────────────────────────────────────────────
        registerJokerHandlers(io, socket);
        // ── Ludo board game ──────────────────────────────────────────────
        registerLudoHandlers(io, socket);
        // ── What? Where? When? quiz game ──────────────────────────────────
        registerWWWHandlers(io, socket);
        // ── UNO card game ────────────────────────────────────────────────
        registerUnoHandlers(io, socket);
        // ── Blackout social-deduction game ───────────────────────────────
        registerBlackoutHandlers(io, socket);
        // ── Deathrun / bhop ──────────────────────────────────────────────
        registerDeathrunHandlers(io, socket);
        // ── ფორმალური ლოგიკის აკადემია ──────────────────────────────────
        registerLogicHandlers(io, socket);
        // ── Merge Evolution ─────────────────────────────────────────────
        registerMergeHandlers(io, socket);
        // ── Alias word game ──────────────────────────────────────────────
        registerAliasHandlers(io, socket);
        bindStealthIo(io); // so a socket id can be traced back to the owner it belongs to (lib/stealth.ts)
        // ── ყაველას თავგადასავალი ───────────────────────────────────────
        registerYavelaHandlers(io, socket);
        // ── თოკო და ქაშაყუნები — ბადის დერბი ──────────────────────────────
        registerTokoHandlers(io, socket);
        // ── ყინულის ბიძგი ────────────────────────────────────────────────
        registerIceHandlers(io, socket);
        registerBxHandlers(io, socket);
        registerGalHandlers(io, socket);
        registerTelHandlers(io, socket);
        registerAucHandlers(io, socket);
        registerTrustHandlers(io, socket);
        registerIdentityHandlers(io, socket);
        registerDecodeHandlers(io, socket);
        registerRingHandlers(io, socket);
        registerMineHandlers(io, socket);
        registerOneHandlers(io, socket);
        registerGspHandlers(io, socket);
        registerCourtHandlers(io, socket);
        registerAgHandlers(io, socket);
        registerMfnHandlers(io, socket);
        registerBnkHandlers(io, socket);
        registerGamesLive(io, socket);
        registerLkHandlers(io, socket);
        registerKingHandlers(socket);
        registerGuessHandlers(io, socket);
        registerP2PVoice(io, socket);
        registerCfSfuVoice(io, socket);
        registerVoiceRoomMode(io, socket);
        registerVoiceDiag(io, socket);
        registerNewsHandlers(io, socket);
        registerCrowdHandlers(io, socket);
        // ── სენსეის კუჭები, ორნი ─────────────────────────────────────────
        registerSenseiCoopHandlers(io, socket);
        // ── Draw & Guess ─────────────────────────────────────────────────
        registerDrawHandlers(io, socket);
        // ── Codenames ────────────────────────────────────────────────────
        registerCodenamesHandlers(io, socket);
        // ── ჯაშუში (Spyfall) ─────────────────────────────────────────────
        registerSpyfallHandlers(io, socket);
        // ── ტყუილების ოსტატი (Master of Lies) ────────────────────────────
        registerLiesHandlers(io, socket);
        // ── Social poker ─────────────────────────────────────────────────
        // No-op unless POKER_ENABLED is set: the handlers are not registered at
        // all, so the events do not exist rather than existing and refusing.
        registerPokerHandlers(io, socket);
        // ── სხვა მაფია (Other Mafia) ─────────────────────────────────────
        registerSxvaMafiaHandlers(io, socket);
        // ── Watch Party (co-watch) ───────────────────────────────────────
        registerWatchPartyHandlers(io, socket);
        // ── VOID IQ ──────────────────────────────────────────────────────
        registerIQHandlers(io, socket);
        registerDumbHandlers(io, socket);
        registerWordHandlers(io, socket);
        registerSoloXpHandlers(socket);
        registerTrickOrTreatHandlers(io, socket);
        registerWhoSaidHandlers(io, socket);
        // ── ბატონი მაქსის თავსატეხი ──────────────────────────────────────
        registerMaxPuzzleHandlers(io, socket);
        registerAdminOps(io, socket);
        // ── Moderator quick-actions panel (modq:*) ──────────────────────
        registerModQuickHandlers(io, socket, {
            rateOk, ok, err,
            notifyMods: (type, message, targetName) => notifyMods(io, type, message, targetName),
            kickAnywhere: (mod, targetId, reason) => kickProfileFromAnyRoom(io, mod, mod.id, targetId, reason),
            room: {
                kickClassic: (mod, targetId, reason) => kickProfileFromAnyRoom(io, mod, mod.id, targetId, reason),
                spectateClassic: (roomId, targetId) => {
                    const room = getRoom(roomId);
                    const p = room && room.phase === 'lobby' ? getPlayerByProfile(room, targetId) : undefined;
                    if (!room || !p || p.isSpectator)
                        throw new Error('მაყურებლებში გადაყვანა მხოლოდ ლობიდან შეიძლება.');
                    if (p.isHost)
                        throw new Error('ჰოსტი მაყურებლებში ვერ გადავა.');
                    p.isSpectator = true;
                    p.isAlive = false;
                    p.isReady = false;
                    p.seat = 0;
                    reassignSeats(room);
                    if (p.socketId)
                        io.sockets.sockets.get(p.socketId)?.join(`spec:${room.id}`);
                    broadcastSystemMsg(io, room, `👁 ${shown(p)} მოდერატორმა მაყურებლებში გადაიყვანა.`);
                    broadcastRoom(io, room);
                },
                afterXm: (_io, matchId, sid) => {
                    const sock = sid ? io.sockets.sockets.get(sid) : undefined;
                    sock?.emit('xm:kicked', { matchId });
                    sock?.leave(`xm:${matchId}`);
                    broadcastHostedState(io, matchId);
                    broadcastHostedList(io);
                },
            },
            dropFromRoom: (socketId) => {
                const sock = io.sockets.sockets.get(socketId);
                const { roomId, playerId } = (sock?.data ?? {});
                if (!sock || !roomId || !playerId)
                    return;
                const room = getRoom(roomId);
                void (room ? modEject(io, room, playerId, null) : Promise.resolve(false))
                    .then(done => { if (!done)
                    handlePlayerLeave(io, sock, roomId, playerId); });
            },
        });
        // ── Ganab Simulator — global coronation hall of fame ─────────────
        socket.on('ganab:crown', async (data, cb) => {
            try {
                const pid = socket.data.profileId ?? socket.id;
                await ganabAddCrown(pid, String(data?.nickname ?? ''));
                const list = await ganabListCrowned();
                io.emit('ganab:crowned_update', list);
                cb?.({ ok: true, data: list });
            }
            catch (e) {
                cb?.({ ok: false, error: e.message });
            }
        });
        socket.on('ganab:crowned', async (cb) => {
            try {
                cb({ ok: true, data: await ganabListCrowned() });
            }
            catch (e) {
                cb({ ok: false, error: e.message });
            }
        });
        // ── Disconnect ──────────────────────────────────────────────────
        // ── Virtual Space ─────────────────────────────────────────────────
        socket.on('space:join', async ({ spaceId = 'main', name, bodyColor, glowColor, mask, hat, pet, form }, cb) => {
            try {
                if (!name || !bodyColor)
                    return cb?.({ ok: false, error: 'Missing fields' });
                const safeName = String(name).slice(0, 24);
                const safeBody = /^#[0-9a-fA-F]{6}$/.test(bodyColor) ? bodyColor : '#9b00ff';
                const safeGlow = /^#[0-9a-fA-F]{6}$/.test(glowColor ?? '') ? glowColor : '#00e5ff';
                const safeMask = ['none', 'half', 'full', 'visor'].includes(mask) ? mask : 'none';
                const safeHat = ['none', 'cap', 'crown', 'halo', 'party', 'cat', 'beanie', 'star', 'star2'].includes(hat) ? hat : 'none';
                const safePet = ['none', 'cat', 'bot', 'ghost', 'star', 'starduo', 'fish', 'fish2', 'egg', 'chick', 'moon', 'car'].includes(pet) ? pet : 'none';
                const safeForm = ['human', 'car'].includes(form) ? form : 'human';
                const safeSpace = String(spaceId).slice(0, 48).replace(/[^a-zA-Z0-9_-]/g, '') || 'main'; // 48: fits clan_<uuid>
                const meta = _spaceMeta.get(safeSpace);
                // Only 'main' may be joined without pre-existing metadata; everything
                // else must have been created (so private codes/capacity are enforced).
                if (!meta)
                    return cb?.({ ok: false, error: 'ეს Space აღარ არსებობს.' });
                // Clan lounges are members-only.
                if (safeSpace.startsWith('clan_')) {
                    const clanId = safeSpace.slice(5);
                    const membership = socket.data.profileId ? await getClanMembershipByPlayer(socket.data.profileId) : null;
                    if (!membership || membership.id !== clanId) {
                        return cb?.({ ok: false, error: 'Clan members only.' });
                    }
                }
                const room = _spaces.get(safeSpace) ?? new Map();
                if (!_spaces.has(safeSpace))
                    _spaces.set(safeSpace, room);
                if (!room.has(socket.id) && room.size >= meta.maxPlayers) {
                    return cb?.({ ok: false, error: 'Space სავსეა.' });
                }
                const x = 15 + Math.random() * 70;
                const y = 20 + Math.random() * 60;
                const player = { socketId: socket.id, name: safeName, bodyColor: safeBody, glowColor: safeGlow, mask: safeMask, hat: safeHat, pet: safePet, form: safeForm, profileId: socket.data.profileId ?? null, x, y, seat: null, hp: SPACE_MAX_HP };
                room.set(socket.id, player);
                socket.join(`space:${safeSpace}`);
                if (socket.data.profileId) {
                    // Only public spaces are exposed to friends (presence strip + push).
                    // Private and clan lounges stay hidden — no visibility, no join code.
                    if (meta.isPublic) {
                        setLoungePresence(socket.data.profileId, { spaceId: safeSpace, name: meta.name, code: meta.code });
                        notifyFriendsActive(io, socket.data.profileId, { kind: 'lounge', code: meta.code, label: meta.name, fromName: safeName });
                    }
                    else {
                        clearLoungePresence(socket.data.profileId);
                    }
                }
                socket.to(`space:${safeSpace}`).emit('space:player-joined', player);
                const existingDJ = _spaceDJ.get(safeSpace) ?? null;
                const existingTV = _tvPublic(safeSpace);
                // Furniture + per-viewer edit rights (owner of owned spaces; staff for main/clan).
                const furniture = await _loadSpaceFurniture(safeSpace);
                let canEdit = false;
                if (socket.data.profileId) {
                    if (meta.ownerId)
                        canEdit = meta.ownerId === socket.data.profileId;
                    else {
                        const prof = await getPlayer(socket.data.profileId).catch(() => null);
                        canEdit = !!prof?.isModerator;
                    }
                }
                socket.data.spaceCanEdit = canEdit;
                const spacePublic = { ..._publicSpaceMeta(meta, room.size), canControlTv: _canControlTv(safeSpace, socket.data.profileId ?? null), canEdit };
                cb?.({ ok: true, data: { players: [...room.values()], mySocketId: socket.id, djState: existingDJ, tvState: existingTV, space: spacePublic, furniture } });
                if (existingDJ)
                    socket.emit('space:dj-update', existingDJ);
                if (existingTV)
                    socket.emit('tv:update', existingTV);
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        // Ghost observe a Virtual Space: receive its state + live updates without
        // spawning an avatar, joining the participant map, touching presence, or
        // notifying anyone. Owner + ghost mode only.
        socket.on('space:ghost_join', async ({ spaceId = 'main' }, cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner' || !isGhost(pid))
                    return cb?.({ ok: false, error: 'Ghost mode (owner) only.' });
                const safeSpace = String(spaceId).slice(0, 48).replace(/[^a-zA-Z0-9_-]/g, '') || 'main';
                const meta = _spaceMeta.get(safeSpace);
                if (!meta)
                    return cb?.({ ok: false, error: 'Space not found.' });
                socket.join(`space:${safeSpace}`); // receive broadcasts only — not a member
                const room = _spaces.get(safeSpace);
                const players = room ? [...room.values()] : [];
                const existingDJ = _spaceDJ.get(safeSpace) ?? null;
                const existingTV = _tvPublic(safeSpace);
                cb?.({ ok: true, data: { players, mySocketId: socket.id, djState: existingDJ, tvState: existingTV,
                        space: { ..._publicSpaceMeta(meta, room?.size ?? 0), canControlTv: _canControlTv(safeSpace, pid ?? null) } } });
                if (existingDJ)
                    socket.emit('space:dj-update', existingDJ);
                if (existingTV)
                    socket.emit('tv:update', existingTV);
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('space:ghost_leave', () => {
            for (const r of socket.rooms)
                if (typeof r === 'string' && r.startsWith('space:'))
                    socket.leave(r);
        });
        socket.on('space:create', async ({ name, icon, theme, layout, maxPlayers, isPublic }, cb) => {
            try {
                const safeName = String(name ?? '').trim().slice(0, 28) || 'Void Space';
                const safeIcon = SPACE_ICONS.includes(icon) ? icon : '🌌';
                let safeTheme = SPACE_THEMES.includes(theme) ? theme : 'void';
                // Premium themes require the matching unlock; fall back to void otherwise.
                if (safeTheme !== 'void' && !(await _ownsSpaceTheme(socket.data.profileId ?? null, safeTheme))) {
                    safeTheme = 'void';
                }
                const safeLayout = SPACE_LAYOUTS.includes(layout) ? layout : 'lounge';
                const cap = Math.max(2, Math.min(50, Number(maxPlayers) || 12));
                const id = 'sp_' + _genSpaceCode().replace('-', '').toLowerCase();
                const meta = {
                    id, name: safeName, icon: safeIcon, theme: safeTheme, layout: safeLayout,
                    maxPlayers: cap, isPublic: isPublic !== false,
                    ownerId: socket.data.profileId ?? null,
                    ownerName: String(name && socket.data.profileId ? '' : '') || 'You',
                    code: _genSpaceCode(), createdAt: Date.now(), persistent: false,
                };
                // Resolve a friendly owner name from the connected profile if available.
                if (socket.data.profileId) {
                    getPlayer(socket.data.profileId).then(p => { if (p)
                        meta.ownerName = p.username; }).catch(() => { });
                }
                _spaceMeta.set(id, meta);
                cb?.({ ok: true, data: { space: _publicSpaceMeta(meta, 0) } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        // Change the visual theme of the space the caller is in (owner, or anyone
        // in the ownerless main lounge — same rule as TV control). Premium themes
        // require the changer to own the matching unlock.
        socket.on('space:set_theme', async ({ theme }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false, error: 'Not in a space.' });
                const meta = _spaceMeta.get(spaceId);
                if (!meta)
                    return cb?.({ ok: false, error: 'Space not found.' });
                if (!_canControlTv(spaceId, socket.data.profileId ?? null)) {
                    return cb?.({ ok: false, error: 'Only the owner can change the theme.' });
                }
                if (!SPACE_THEMES.includes(theme))
                    return cb?.({ ok: false, error: 'Unknown theme.' });
                if (!(await _ownsSpaceTheme(socket.data.profileId ?? null, theme))) {
                    return cb?.({ ok: false, error: 'You don\'t own this theme yet.' });
                }
                meta.theme = theme;
                io.to(`space:${spaceId}`).emit('space:meta-update', { theme });
                cb?.({ ok: true, data: { theme } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        // Playful combat: hit another player in the same space. 10 hits knocks
        // them out of the space (they must re-enter). HP resets on re-join.
        socket.on('space:hit', ({ targetSocketId, weapon }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                if (targetSocketId === socket.id)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const attacker = room?.get(socket.id);
                const target = room?.get(targetSocketId);
                if (!room || !attacker || !target)
                    return cb?.({ ok: false });
                // Light cooldown so each punch is a discrete tap, not a scripted insta-KO.
                const now = Date.now();
                if (now - (_spaceHitAt.get(socket.id) ?? 0) < 250)
                    return cb?.({ ok: false });
                _spaceHitAt.set(socket.id, now);
                const safeWeapon = ['fist', 'tomato', 'snowball'].includes(weapon) ? weapon : 'fist';
                const inDuel = _duelOpponent.get(socket.id) === targetSocketId;
                target.hp = Math.max(0, (target.hp ?? SPACE_MAX_HP) - 1);
                io.to(`space:${spaceId}`).emit('space:hit', { targetSocketId, bySocketId: socket.id, byName: attacker.name, hp: target.hp, weapon: safeWeapon });
                if (target.hp <= 0) {
                    if (inDuel) {
                        // Friendly duel: nobody is kicked. Winner announced, HP restored.
                        attacker.hp = SPACE_MAX_HP;
                        target.hp = SPACE_MAX_HP;
                        if (attacker.profileId)
                            incrementSpaceKnockouts(attacker.profileId).catch(() => { });
                        io.to(`space:${spaceId}`).emit('space:duel_end', { winnerName: attacker.name, loserName: target.name, forfeit: false });
                        _clearDuel(socket.id);
                        // Push the restored HP to everyone so bars reset.
                        io.to(`space:${spaceId}`).emit('space:hit', { targetSocketId, bySocketId: socket.id, byName: attacker.name, hp: target.hp, weapon: safeWeapon, silent: true });
                    }
                    else {
                        // Non-duel KO: knock the target out of the space (must re-enter).
                        room.delete(targetSocketId);
                        if (target.profileId)
                            clearLoungePresence(target.profileId);
                        if (attacker.profileId)
                            incrementSpaceKnockouts(attacker.profileId).catch(() => { });
                        _clearDuel(targetSocketId);
                        const vsock = io.sockets.sockets.get(targetSocketId);
                        if (vsock)
                            vsock.leave(`space:${spaceId}`);
                        io.to(targetSocketId).emit('space:knockout', { byName: attacker.name });
                        io.to(`space:${spaceId}`).emit('space:player-left', { socketId: targetSocketId });
                    }
                }
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        // KO leaderboard (bragging rights only — no coins/wagering).
        socket.on('space:ko_leaderboard', async (cb) => {
            try {
                cb(ok(await getKnockoutLeaderboard()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('space:wins_leaderboard', async (cb) => {
            try {
                cb(ok(await getWinsLeaderboard()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        socket.on('space:level_leaderboard', async (cb) => {
            try {
                cb(ok(await getLevelLeaderboard()));
            }
            catch (e) {
                cb(err(e.message));
            }
        });
        // ── Space furniture editor (owner-built lounges) ───────────────────
        const furnitureGuard = () => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId)
                return null;
            const meta = _spaceMeta.get(spaceId);
            if (!meta)
                return null;
            if (!socket.data.spaceCanEdit)
                return null;
            return { spaceId, items: _spaceFurniture.get(spaceId) ?? [] };
        };
        const furnitureBroadcast = (spaceId) => {
            io.to(`space:${spaceId}`).emit('space:furniture', { items: _spaceFurniture.get(spaceId) ?? [] });
            _saveSpaceFurniture(spaceId);
        };
        socket.on('space:furniture_add', ({ kind, x, y }, cb) => {
            try {
                const ctx = furnitureGuard();
                if (!ctx)
                    return cb?.({ ok: false, error: 'რედაქტირების უფლება არ გაქვს.' });
                if (!SPACE_FURNITURE_KINDS.has(String(kind)))
                    return cb?.({ ok: false, error: 'Unknown item.' });
                if (ctx.items.length >= SPACE_FURNITURE_MAX)
                    return cb?.({ ok: false, error: `მაქს. ${SPACE_FURNITURE_MAX} ნივთი.` });
                const item = {
                    id: 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                    kind: String(kind),
                    x: Math.max(2, Math.min(98, Number(x) || 50)),
                    y: Math.max(2, Math.min(95, Number(y) || 55)),
                    scale: 1, flip: false,
                };
                _spaceFurniture.set(ctx.spaceId, [...ctx.items, item]);
                furnitureBroadcast(ctx.spaceId);
                cb?.({ ok: true, data: item });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:furniture_update', ({ id, x, y, scale, flip }, cb) => {
            try {
                const ctx = furnitureGuard();
                if (!ctx)
                    return cb?.({ ok: false });
                const item = ctx.items.find(f => f.id === id);
                if (!item)
                    return cb?.({ ok: false });
                if (x !== undefined)
                    item.x = Math.max(2, Math.min(98, Number(x) || item.x));
                if (y !== undefined)
                    item.y = Math.max(2, Math.min(95, Number(y) || item.y));
                if (scale !== undefined)
                    item.scale = Math.max(0.5, Math.min(2.4, Number(scale) || 1));
                if (flip !== undefined)
                    item.flip = !!flip;
                furnitureBroadcast(ctx.spaceId);
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:furniture_remove', ({ id }, cb) => {
            try {
                const ctx = furnitureGuard();
                if (!ctx)
                    return cb?.({ ok: false });
                _spaceFurniture.set(ctx.spaceId, ctx.items.filter(f => f.id !== id));
                furnitureBroadcast(ctx.spaceId);
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        // ── Duels (friendly 1v1 — first to 0 HP loses, nobody is kicked) ────
        socket.on('space:duel_challenge', ({ targetSocketId }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId || targetSocketId === socket.id)
                    return cb?.({ ok: false, error: 'Invalid target.' });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const target = room?.get(targetSocketId);
                if (!me || !target)
                    return cb?.({ ok: false, error: 'Player not here.' });
                if (_duelOpponent.has(socket.id) || _duelOpponent.has(targetSocketId)) {
                    return cb?.({ ok: false, error: 'Already in a duel.' });
                }
                if (_duelPending.has(targetSocketId))
                    return cb?.({ ok: false, error: 'Invite already pending.' });
                _duelPending.set(targetSocketId, socket.id);
                const timer = setTimeout(() => {
                    if (_duelPending.get(targetSocketId) === socket.id) {
                        _duelPending.delete(targetSocketId);
                        _duelPendingTimer.delete(targetSocketId);
                        io.to(socket.id).emit('space:duel_declined', { byName: target.name, expired: true });
                    }
                }, 20000);
                _duelPendingTimer.set(targetSocketId, timer);
                io.to(targetSocketId).emit('space:duel_invite', { fromSocketId: socket.id, fromName: me.name });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:duel_respond', ({ fromSocketId, accept }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const challenger = room?.get(fromSocketId);
                // Clear the pending invite + its expiry timer regardless of outcome.
                const t = _duelPendingTimer.get(socket.id);
                if (t) {
                    clearTimeout(t);
                    _duelPendingTimer.delete(socket.id);
                }
                const wasPending = _duelPending.get(socket.id) === fromSocketId;
                _duelPending.delete(socket.id);
                if (!me || !challenger || !wasPending)
                    return cb?.({ ok: false, error: 'Invite expired.' });
                if (!accept) {
                    io.to(fromSocketId).emit('space:duel_declined', { byName: me.name });
                    return cb?.({ ok: true });
                }
                if (_duelOpponent.has(socket.id) || _duelOpponent.has(fromSocketId))
                    return cb?.({ ok: false, error: 'Already in a duel.' });
                _duelOpponent.set(socket.id, fromSocketId);
                _duelOpponent.set(fromSocketId, socket.id);
                // Fresh HP for both fighters.
                me.hp = DUEL_HP;
                challenger.hp = DUEL_HP;
                io.to(`space:${spaceId}`).emit('space:duel_start', {
                    aSocketId: fromSocketId, aName: challenger.name, aHp: DUEL_HP,
                    bSocketId: socket.id, bName: me.name, bHp: DUEL_HP, maxHp: DUEL_HP,
                });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        // ── Rock-Paper-Scissors ("ჯეირანი") ────────────────────────────────
        socket.on('space:rps_challenge', ({ targetSocketId }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const target = room?.get(targetSocketId);
                if (!me || !target || socket.id === targetSocketId)
                    return cb?.({ ok: false });
                if (_rpsPending.has(targetSocketId))
                    return cb?.({ ok: false, error: 'Invite already pending.' });
                const key = _rpsKey(socket.id, targetSocketId);
                if (_rpsGames.has(key))
                    return cb?.({ ok: false, error: 'Already playing.' });
                _rpsPending.set(targetSocketId, socket.id);
                const timer = setTimeout(() => {
                    if (_rpsPending.get(targetSocketId) === socket.id) {
                        _rpsPending.delete(targetSocketId);
                        _rpsPendingTimer.delete(targetSocketId);
                    }
                }, 20000);
                _rpsPendingTimer.set(targetSocketId, timer);
                io.to(targetSocketId).emit('space:rps_invite', { fromSocketId: socket.id, fromName: me.name });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:rps_respond', ({ fromSocketId, accept }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const challenger = room?.get(fromSocketId);
                const t = _rpsPendingTimer.get(socket.id);
                if (t) {
                    clearTimeout(t);
                    _rpsPendingTimer.delete(socket.id);
                }
                const wasPending = _rpsPending.get(socket.id) === fromSocketId;
                _rpsPending.delete(socket.id);
                if (!me || !challenger || !wasPending)
                    return cb?.({ ok: false, error: 'Invite expired.' });
                if (!accept) {
                    io.to(fromSocketId).emit('space:rps_declined', { byName: me.name });
                    return cb?.({ ok: true });
                }
                const key = _rpsKey(socket.id, fromSocketId);
                const game = { aSocketId: fromSocketId, aName: challenger.name, bSocketId: socket.id, bName: me.name, round: 1, aWins: 0, bWins: 0 };
                _rpsGames.set(key, game);
                io.to(fromSocketId).emit('space:rps_start', { opponent: me.name, opponentSocketId: socket.id, round: 1 });
                io.to(socket.id).emit('space:rps_start', { opponent: challenger.name, opponentSocketId: fromSocketId, round: 1 });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:rps_pick', ({ choice }, cb) => {
            try {
                if (!['rock', 'paper', 'scissors'].includes(choice))
                    return cb?.({ ok: false });
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                let myGame;
                let myKey = '';
                for (const [key, g] of _rpsGames) {
                    if (g.aSocketId === socket.id || g.bSocketId === socket.id) {
                        myGame = g;
                        myKey = key;
                        break;
                    }
                }
                if (!myGame)
                    return cb?.({ ok: false, error: 'No active game.' });
                if (socket.id === myGame.aSocketId)
                    myGame.aPick = choice;
                else
                    myGame.bPick = choice;
                cb?.({ ok: true });
                // Both picked — resolve the round
                if (myGame.aPick && myGame.bPick) {
                    const result = _rpsWinner(myGame.aPick, myGame.bPick);
                    if (result === 'a')
                        myGame.aWins++;
                    else if (result === 'b')
                        myGame.bWins++;
                    const roundData = { round: myGame.round, aPick: myGame.aPick, bPick: myGame.bPick, result, aWins: myGame.aWins, bWins: myGame.bWins };
                    // Best of 3: first to 2 wins
                    if (myGame.aWins >= 2 || myGame.bWins >= 2) {
                        const winnerName = myGame.aWins >= 2 ? myGame.aName : myGame.bName;
                        const loserName = myGame.aWins >= 2 ? myGame.bName : myGame.aName;
                        io.to(myGame.aSocketId).emit('space:rps_round', { ...roundData, finished: true, winnerName, loserName });
                        io.to(myGame.bSocketId).emit('space:rps_round', { ...roundData, finished: true, winnerName, loserName });
                        // Chat announcement
                        _rpsGames.delete(myKey);
                    }
                    else {
                        myGame.round++;
                        myGame.aPick = undefined;
                        myGame.bPick = undefined;
                        io.to(myGame.aSocketId).emit('space:rps_round', { ...roundData, finished: false, nextRound: myGame.round });
                        io.to(myGame.bSocketId).emit('space:rps_round', { ...roundData, finished: false, nextRound: myGame.round });
                    }
                }
            }
            catch {
                cb?.({ ok: false });
            }
        });
        // ── Truth or Dare ("სიმართლე თუ მოქმედება") ───────────────────────
        socket.on('space:tod_challenge', ({ targetSocketId }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const target = room?.get(targetSocketId);
                if (!me || !target || socket.id === targetSocketId)
                    return cb?.({ ok: false });
                if (_todPending.has(targetSocketId))
                    return cb?.({ ok: false, error: 'Invite already pending.' });
                _todPending.set(targetSocketId, socket.id);
                const timer = setTimeout(() => { if (_todPending.get(targetSocketId) === socket.id) {
                    _todPending.delete(targetSocketId);
                    _todPendingTimer.delete(targetSocketId);
                } }, 20000);
                _todPendingTimer.set(targetSocketId, timer);
                io.to(targetSocketId).emit('space:tod_invite', { fromSocketId: socket.id, fromName: me.name });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:tod_respond', ({ fromSocketId, accept }, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                const challenger = room?.get(fromSocketId);
                const t = _todPendingTimer.get(socket.id);
                if (t) {
                    clearTimeout(t);
                    _todPendingTimer.delete(socket.id);
                }
                const wasPending = _todPending.get(socket.id) === fromSocketId;
                _todPending.delete(socket.id);
                if (!me || !challenger || !wasPending)
                    return cb?.({ ok: false, error: 'Invite expired.' });
                if (!accept) {
                    io.to(fromSocketId).emit('space:tod_declined', { byName: me.name });
                    return cb?.({ ok: true });
                }
                io.to(fromSocketId).emit('space:tod_start', { opponent: me.name, opponentSocketId: socket.id });
                io.to(socket.id).emit('space:tod_start', { opponent: challenger.name, opponentSocketId: fromSocketId });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:tod_pick', ({ choice }, cb) => {
            try {
                if (choice !== 'truth' && choice !== 'dare')
                    return cb?.({ ok: false });
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                if (!me)
                    return cb?.({ ok: false });
                const bank = choice === 'truth' ? TOD_TRUTHS : TOD_DARES;
                const question = bank[Math.floor(Math.random() * bank.length)];
                const label = choice === 'truth' ? 'სიმართლე' : 'მოქმედება';
                // Send to everyone in space so it shows in chat
                io.to(`space:${spaceId}`).emit('space:tod_question', { playerName: me.name, choice, label, question });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        // ── Reaction Test (⚡ რეაქციის ტესტი) ────────────────────────────
        socket.on('space:reaction_start', (_, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                if (_reactionGames.has(spaceId))
                    return cb?.({ ok: false, error: 'Already running.' });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                if (!me)
                    return cb?.({ ok: false });
                const players = new Map();
                players.set(socket.id, me.name);
                const game = { spaceId, phase: 'joining', starterSocketId: socket.id, players, results: [], timers: [] };
                _reactionGames.set(spaceId, game);
                // Broadcast invite to everyone in the space
                io.to(`space:${spaceId}`).emit('space:reaction_invite', { starterName: me.name });
                // Auto-start after 8 seconds
                const startTimer = setTimeout(() => {
                    const g = _reactionGames.get(spaceId);
                    if (!g || g.phase !== 'joining')
                        return;
                    if (g.players.size < 2) {
                        io.to(`space:${spaceId}`).emit('space:reaction_cancelled', {});
                        _clearReactionGame(spaceId);
                        return;
                    }
                    g.phase = 'countdown';
                    io.to(`space:${spaceId}`).emit('space:reaction_countdown', { count: 3, players: [...g.players.entries()].map(([sid, name]) => ({ socketId: sid, name })) });
                    const t2 = setTimeout(() => io.to(`space:${spaceId}`).emit('space:reaction_countdown', { count: 2 }), 1000);
                    const t3 = setTimeout(() => io.to(`space:${spaceId}`).emit('space:reaction_countdown', { count: 1 }), 2000);
                    const randomDelay = 3000 + Math.floor(Math.random() * 3000); // 3-6s after countdown starts (1-4s after "1")
                    const tGo = setTimeout(() => {
                        const gg = _reactionGames.get(spaceId);
                        if (!gg)
                            return;
                        gg.phase = 'go';
                        gg.goTime = Date.now();
                        io.to(`space:${spaceId}`).emit('space:reaction_go', {});
                        // Auto-end after 5 seconds if not everyone tapped
                        const tEnd = setTimeout(() => {
                            const ggg = _reactionGames.get(spaceId);
                            if (!ggg || ggg.phase !== 'go')
                                return;
                            _finishReaction(spaceId, io);
                        }, 5000);
                        gg.timers.push(tEnd);
                    }, randomDelay);
                    g.timers.push(t2, t3, tGo);
                }, 8000);
                game.timers.push(startTimer);
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:reaction_join', (_, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const g = _reactionGames.get(spaceId);
                if (!g || g.phase !== 'joining')
                    return cb?.({ ok: false });
                const room = _spaces.get(spaceId);
                const me = room?.get(socket.id);
                if (!me)
                    return cb?.({ ok: false });
                g.players.set(socket.id, me.name);
                io.to(`space:${spaceId}`).emit('space:reaction_player_joined', { name: me.name, count: g.players.size });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:reaction_tap', (_, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const g = _reactionGames.get(spaceId);
                if (!g || g.phase !== 'go' || !g.goTime)
                    return cb?.({ ok: false });
                if (!g.players.has(socket.id))
                    return cb?.({ ok: false });
                if (g.results.some(r => r.socketId === socket.id))
                    return cb?.({ ok: false }); // already tapped
                const ms = Date.now() - g.goTime;
                g.results.push({ socketId: socket.id, name: g.players.get(socket.id), ms });
                cb?.({ ok: true, ms });
                // If everyone tapped, finish early
                if (g.results.length >= g.players.size)
                    _finishReaction(spaceId, io);
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:reaction_leaderboard', (_, cb) => {
            try {
                const spaceId = _spaceOfSocket(socket.id);
                if (!spaceId)
                    return cb?.({ ok: false });
                const lb = _reactionLeaderboard.get(spaceId);
                const entries = lb ? [...lb.values()].sort((a, b) => b.wins - a.wins).slice(0, 10) : [];
                cb?.({ ok: true, data: entries });
            }
            catch {
                cb?.({ ok: false });
            }
        });
        socket.on('space:list', (cb) => {
            try {
                const list = [..._spaceMeta.values()]
                    .filter(m => m.isPublic)
                    .map(m => _publicSpaceMeta(m, _spaceOnlineCount(m.id)))
                    .sort((a, b) => (b.persistent ? 1 : 0) - (a.persistent ? 1 : 0) || b.online - a.online);
                cb?.({ ok: true, data: list });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('space:resolve', ({ code }, cb) => {
            try {
                const meta = _findSpaceByCode(String(code ?? ''));
                if (!meta)
                    return cb?.({ ok: false, error: 'კოდი ვერ მოიძებნა.' });
                cb?.({ ok: true, data: { space: _publicSpaceMeta(meta, _spaceOnlineCount(meta.id)) } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('space:invite', ({ targetProfileId }, cb) => {
            try {
                // Locate the space the inviter is currently in.
                let mySpaceId = null;
                for (const [sid, room] of _spaces) {
                    if (room.has(socket.id)) {
                        mySpaceId = sid;
                        break;
                    }
                }
                if (!mySpaceId)
                    return cb?.({ ok: false, error: 'You are not in a space.' });
                const meta = _spaceMeta.get(mySpaceId);
                if (!meta)
                    return cb?.({ ok: false, error: 'Space not found.' });
                const targetSock = findSocketByProfile(io, String(targetProfileId));
                if (!targetSock)
                    return cb?.({ ok: false, error: 'მოთამაშე ოფლაინია.' });
                const fromName = _spaces.get(mySpaceId)?.get(socket.id)?.name ?? 'Someone';
                targetSock.emit('space:invited', { spaceId: meta.id, code: meta.code, name: meta.name, icon: meta.icon, fromName });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('space:move', ({ x, y }) => {
            if (typeof x !== 'number' || typeof y !== 'number')
                return;
            const cx = Math.max(2, Math.min(98, x));
            const cy = Math.max(2, Math.min(96, y));
            for (const [spaceId, room] of _spaces) {
                const player = room.get(socket.id);
                if (player) {
                    player.x = cx;
                    player.y = cy;
                    // Walking off a seat stands you up.
                    if (player.seat) {
                        player.seat = null;
                        io.to(`space:${spaceId}`).emit('space:player-stood', { socketId: socket.id });
                    }
                    socket.to(`space:${spaceId}`).emit('space:player-moved', { socketId: socket.id, x: cx, y: cy });
                    return;
                }
            }
        });
        // ── Cinema seating ─────────────────────────────────────────────────
        socket.on('space:sit', ({ seatId, x, y }) => {
            const sid = String(seatId ?? '').slice(0, 24);
            if (!sid)
                return;
            for (const [spaceId, room] of _spaces) {
                const player = room.get(socket.id);
                if (player) {
                    // Reject if the seat is already taken by someone else.
                    for (const other of room.values()) {
                        if (other.socketId !== socket.id && other.seat === sid)
                            return;
                    }
                    player.seat = sid;
                    if (typeof x === 'number')
                        player.x = Math.max(2, Math.min(98, x));
                    if (typeof y === 'number')
                        player.y = Math.max(2, Math.min(96, y));
                    io.to(`space:${spaceId}`).emit('space:player-sat', { socketId: socket.id, seatId: sid, x: player.x, y: player.y });
                    return;
                }
            }
        });
        socket.on('space:stand', () => {
            for (const [spaceId, room] of _spaces) {
                const player = room.get(socket.id);
                if (player && player.seat) {
                    player.seat = null;
                    io.to(`space:${spaceId}`).emit('space:player-stood', { socketId: socket.id });
                    return;
                }
            }
        });
        // ── Expressions: reactions, gestures, typing (broadcast to the whole space) ──
        socket.on('space:react', ({ emoji }) => {
            const e = String(emoji ?? '').slice(0, 8);
            if (!e)
                return;
            const spaceId = _spaceOfSocket(socket.id);
            if (spaceId)
                io.to(`space:${spaceId}`).emit('space:player-reacted', { socketId: socket.id, emoji: e });
        });
        socket.on('space:gesture', ({ gesture }) => {
            const g = String(gesture ?? '');
            if (!['wave', 'clap', 'point', 'dance', 'bow', 'flex', 'spin', 'sleep', 'heart', 'dab'].includes(g))
                return;
            const spaceId = _spaceOfSocket(socket.id);
            if (spaceId)
                io.to(`space:${spaceId}`).emit('space:player-gesture', { socketId: socket.id, gesture: g });
        });
        socket.on('space:typing', ({ typing }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (spaceId)
                socket.to(`space:${spaceId}`).emit('space:player-typing', { socketId: socket.id, typing: !!typing });
        });
        socket.on('space:chat', ({ message }) => {
            if (typeof message !== 'string')
                return;
            const msg = message.trim().slice(0, 200);
            if (!msg)
                return;
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    io.to(`space:${spaceId}`).emit('space:message', { socketId: socket.id, message: msg });
                    return;
                }
            }
        });
        socket.on('space:leave', () => { _leaveSpace(socket.id, io); });
        // ── Backrooms (3D horror mode) — Phase 2 multiplayer presence ──────
        socket.on('backrooms:list', (cb) => {
            const list = [..._backroomsMeta.values()].map(m => ({
                id: m.id, name: m.name, seed: m.seed, maxPlayers: m.maxPlayers,
                count: _backrooms.get(m.id)?.size ?? 0,
            }));
            cb?.({ ok: true, data: list });
        });
        socket.on('backrooms:join', ({ instanceId, name, skin, shirt }, cb) => {
            try {
                const id = String(instanceId ?? '').slice(0, 32).replace(/[^a-zA-Z0-9_-]/g, '');
                const meta = _backroomsMeta.get(id);
                if (!meta)
                    return cb?.({ ok: false, error: 'ეს ინსტანსი აღარ არსებობს.' });
                const safeName = String(name ?? 'Lost').slice(0, 24) || 'Lost';
                // Leave any other instance first (single presence).
                _leaveBackrooms(socket.id, io);
                const room = _backrooms.get(id) ?? new Map();
                if (!_backrooms.has(id))
                    _backrooms.set(id, room);
                if (!room.has(socket.id) && room.size >= meta.maxPlayers) {
                    return cb?.({ ok: false, error: 'ინსტანსი სავსეა.' });
                }
                const player = {
                    socketId: socket.id, name: safeName, profileId: socket.data.profileId ?? null,
                    x: 0, y: 1.6, z: 0, ry: 0, fl: true,
                    skin: Number.isFinite(+skin) ? (+skin & 0xffffff) : 0xf2c9a0,
                    shirt: Number.isFinite(+shirt) ? (+shirt & 0xffffff) : 0x7c3aed,
                };
                room.set(socket.id, player);
                socket.join(`backrooms:${id}`);
                _ensureBackroomsEvents(id, io);
                _ensureBackroomsVoid(id, io);
                _ensureBackroomsMimic(id, io);
                socket.to(`backrooms:${id}`).emit('backrooms:player-joined', player);
                cb?.({ ok: true, data: {
                        seed: meta.seed, name: meta.name, mySocketId: socket.id,
                        players: [...room.values()],
                    } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        // High-frequency position update (client throttles to ~10Hz).
        socket.on('backrooms:move', ({ x, y, z, ry, fl }) => {
            if (typeof x !== 'number' || typeof z !== 'number')
                return;
            for (const [instanceId, room] of _backrooms) {
                const p = room.get(socket.id);
                if (!p)
                    continue;
                p.x = x;
                p.y = typeof y === 'number' ? y : p.y;
                p.z = z;
                p.ry = typeof ry === 'number' ? ry : p.ry;
                p.fl = !!fl;
                socket.to(`backrooms:${instanceId}`).emit('backrooms:player-moved', {
                    socketId: socket.id, x: p.x, y: p.y, z: p.z, ry: p.ry, fl: p.fl,
                });
                return;
            }
        });
        socket.on('backrooms:leave', () => { _leaveBackrooms(socket.id, io); });
        // Social gesture (wave / point / flashlight signal) → relay to the instance.
        socket.on('backrooms:gesture', ({ kind }) => {
            const k = String(kind ?? '');
            if (!['wave', 'point', 'signal'].includes(k))
                return;
            for (const [instanceId, room] of _backrooms) {
                if (room.has(socket.id)) {
                    socket.to(`backrooms:${instanceId}`).emit('backrooms:gesture', { socketId: socket.id, kind: k });
                    return;
                }
            }
        });
        // ── Premium Worlds — presence, seats, wave, spatial voice ──────────
        socket.on('world:list', (cb) => {
            const list = [...WORLD_IDS].map(id => ({ id, count: _worlds.get(id)?.size ?? 0 }));
            cb?.({ ok: true, data: list });
        });
        socket.on('world:join', ({ worldId, name, bodyColor, glowColor, spec }, cb) => {
            try {
                const id = String(worldId ?? '');
                if (!WORLD_IDS.has(id))
                    return cb?.({ ok: false, error: 'ეს სამყარო არ არსებობს.' });
                _leaveWorld(socket.id, io);
                const room = _worlds.get(id) ?? new Map();
                if (!_worlds.has(id))
                    _worlds.set(id, room);
                if (!room.has(socket.id) && room.size >= WORLD_MAX)
                    return cb?.({ ok: false, error: 'სამყარო სავსეა.' });
                // Accept the character spec but bound it (opaque appearance blob, ~2KB cap).
                let safeSpec = null;
                try {
                    if (spec && typeof spec === 'object' && JSON.stringify(spec).length < 2048)
                        safeSpec = spec;
                }
                catch { /* ignore */ }
                const p = {
                    socketId: socket.id, name: String(name ?? 'Guest').slice(0, 24) || 'Guest',
                    profileId: socket.data.profileId ?? null,
                    bodyColor: _hex6(bodyColor, '#9b00ff'), glowColor: _hex6(glowColor, '#00e5ff'), spec: safeSpec,
                    x: 0, z: 8.5, ry: 0, seatId: null,
                };
                room.set(socket.id, p);
                socket.join(`world:${id}`);
                socket.to(`world:${id}`).emit('world:player-joined', p);
                cb?.({ ok: true, data: { mySocketId: socket.id, players: [...room.values()], tv: _worldTV.get(id) ?? null } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('world:move', ({ x, z, ry, seatId }) => {
            if (typeof x !== 'number' || typeof z !== 'number')
                return;
            for (const [worldId, room] of _worlds) {
                const p = room.get(socket.id);
                if (!p)
                    continue;
                p.x = x;
                p.z = z;
                p.ry = typeof ry === 'number' ? ry : p.ry;
                // seat claim: only take a free seat; keep own; clear on stand
                const sid = (seatId === null || typeof seatId === 'string') ? seatId : p.seatId;
                if (sid && sid !== p.seatId) {
                    const taken = [...room.values()].some(o => o.socketId !== socket.id && o.seatId === sid);
                    p.seatId = taken ? null : sid;
                }
                else if (sid === null) {
                    p.seatId = null;
                }
                socket.to(`world:${worldId}`).emit('world:player-moved', { socketId: socket.id, x: p.x, z: p.z, ry: p.ry, seatId: p.seatId });
                return;
            }
        });
        socket.on('world:wave', () => {
            for (const [worldId, room] of _worlds) {
                if (room.has(socket.id)) {
                    socket.to(`world:${worldId}`).emit('world:wave', { socketId: socket.id });
                    return;
                }
            }
        });
        socket.on('world:emote', ({ kind }) => {
            const k = String(kind ?? '');
            if (!['wave', 'dance', 'clap', 'heart', 'laugh', 'disco', 'spin'].includes(k))
                return;
            for (const [worldId, room] of _worlds) {
                if (room.has(socket.id)) {
                    socket.to(`world:${worldId}`).emit('world:emote', { socketId: socket.id, kind: k });
                    return;
                }
            }
        });
        socket.on('world:interact', ({ id }) => {
            const oid = String(id ?? '').slice(0, 32);
            if (!oid)
                return;
            for (const [worldId, room] of _worlds) {
                if (room.has(socket.id)) {
                    socket.to(`world:${worldId}`).emit('world:interact', { id: oid });
                    return;
                }
            }
        });
        socket.on('world:chat', ({ text }) => {
            const msg = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
            if (!msg)
                return;
            for (const [worldId, room] of _worlds) {
                if (room.has(socket.id)) {
                    const name = room.get(socket.id)?.name ?? 'Guest';
                    io.to(`world:${worldId}`).emit('world:chat', { socketId: socket.id, name, text: msg, at: Date.now() });
                    return;
                }
            }
        });
        socket.on('world:leave', () => { _leaveWorld(socket.id, io); });
        socket.on('world:update-spec', ({ spec, bodyColor, glowColor }) => {
            for (const [worldId, room] of _worlds) {
                const p = room.get(socket.id);
                if (!p)
                    continue;
                let safeSpec = null;
                try {
                    if (spec && typeof spec === 'object' && JSON.stringify(spec).length < 2048)
                        safeSpec = spec;
                }
                catch { }
                p.spec = safeSpec;
                p.bodyColor = _hex6(bodyColor, p.bodyColor);
                p.glowColor = _hex6(glowColor, p.glowColor);
                socket.to(`world:${worldId}`).emit('world:player-spec', { socketId: socket.id, spec: safeSpec, bodyColor: p.bodyColor, glowColor: p.glowColor });
                return;
            }
        });
        // ── World cinema (shared YouTube) ──────────────────────────────────
        const _worldOf = () => { for (const [wid, room] of _worlds)
            if (room.has(socket.id))
                return wid; return null; };
        socket.on('world:tv-set', ({ videoId, title }) => {
            const wid = _worldOf();
            if (!wid)
                return;
            const vid = String(videoId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
            if (!vid)
                return;
            const tv = { videoId: vid, title: String(title ?? '').slice(0, 120), startedAt: Date.now(), position: 0, isPlaying: true, byName: _worlds.get(wid).get(socket.id)?.name ?? '' };
            _worldTV.set(wid, tv);
            io.to(`world:${wid}`).emit('world:tv', tv);
        });
        socket.on('world:tv-toggle', () => {
            const wid = _worldOf();
            if (!wid)
                return;
            const tv = _worldTV.get(wid);
            if (!tv)
                return;
            if (tv.isPlaying) {
                tv.position = (Date.now() - tv.startedAt) / 1000;
                tv.isPlaying = false;
            }
            else {
                tv.startedAt = Date.now() - tv.position * 1000;
                tv.isPlaying = true;
            }
            io.to(`world:${wid}`).emit('world:tv', tv);
        });
        socket.on('world:tv-stop', () => {
            const wid = _worldOf();
            if (!wid)
                return;
            _worldTV.delete(wid);
            io.to(`world:${wid}`).emit('world:tv', null);
        });
        // Invite a friend into the world you're in.
        socket.on('world:invite', ({ targetProfileId }, cb) => {
            try {
                const wid = _worldOf();
                if (!wid)
                    return cb?.({ ok: false, error: 'You are not in a world.' });
                const targetSock = findSocketByProfile(io, String(targetProfileId));
                if (!targetSock)
                    return cb?.({ ok: false, error: 'მოთამაშე ოფლაინია.' });
                const fromName = _worlds.get(wid)?.get(socket.id)?.name ?? 'Someone';
                targetSock.emit('world:invited', { worldId: wid, fromName });
                cb?.({ ok: true });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        // spatial voice mesh (own channel)
        socket.on('world:voice-join', (_, cb) => {
            for (const [worldId, room] of _worlds) {
                if (room.has(socket.id)) {
                    if (!_worldVoice.has(worldId))
                        _worldVoice.set(worldId, new Map());
                    const voices = _worldVoice.get(worldId);
                    const peers = [...voices.entries()].map(([s, n]) => ({ socketId: s, name: n }));
                    voices.set(socket.id, room.get(socket.id).name);
                    socket.to(`world:${worldId}`).emit('world:voice-peer-joined', { socketId: socket.id, name: room.get(socket.id).name });
                    const ice = buildIceConfig();
                    cb?.({ ok: true, data: { peers, iceServers: ice.iceServers, iceTransportPolicy: ice.iceTransportPolicy } });
                    return;
                }
            }
            cb?.({ ok: false, error: 'Not in a world' });
        });
        socket.on('world:voice-leave', () => { _leaveWorldVoice(socket.id, io); });
        socket.on('world:voice-offer', ({ to, sdp }) => { if (typeof to === 'string' && sdp)
            io.to(to).emit('world:voice-offer', { from: socket.id, sdp }); });
        socket.on('world:voice-answer', ({ to, sdp }) => { if (typeof to === 'string' && sdp)
            io.to(to).emit('world:voice-answer', { from: socket.id, sdp }); });
        socket.on('world:voice-ice', ({ to, candidate }) => { if (typeof to === 'string' && candidate)
            io.to(to).emit('world:voice-ice', { from: socket.id, candidate }); });
        // ── Backrooms spatial voice (Phase 3) — mesh signaling per instance ─
        socket.on('backrooms:voice-join', (_, cb) => {
            for (const [instanceId, room] of _backrooms) {
                if (room.has(socket.id)) {
                    if (!_backroomsVoice.has(instanceId))
                        _backroomsVoice.set(instanceId, new Map());
                    const voices = _backroomsVoice.get(instanceId);
                    const peers = [...voices.entries()].map(([sid, nm]) => ({ socketId: sid, name: nm }));
                    const player = room.get(socket.id);
                    voices.set(socket.id, player.name);
                    socket.to(`backrooms:${instanceId}`).emit('backrooms:voice-peer-joined', { socketId: socket.id, name: player.name });
                    const iceConfig = buildIceConfig();
                    cb?.({ ok: true, data: { peers, iceServers: iceConfig.iceServers, iceTransportPolicy: iceConfig.iceTransportPolicy } });
                    return;
                }
            }
            cb?.({ ok: false, error: 'Not in a Backrooms instance' });
        });
        socket.on('backrooms:voice-leave', () => { _leaveBackroomsVoice(socket.id, io); });
        socket.on('backrooms:voice-offer', ({ to, sdp }) => {
            if (typeof to !== 'string' || !sdp)
                return;
            io.to(to).emit('backrooms:voice-offer', { from: socket.id, sdp });
        });
        socket.on('backrooms:voice-answer', ({ to, sdp }) => {
            if (typeof to !== 'string' || !sdp)
                return;
            io.to(to).emit('backrooms:voice-answer', { from: socket.id, sdp });
        });
        socket.on('backrooms:voice-ice', ({ to, candidate }) => {
            if (typeof to !== 'string' || !candidate)
                return;
            io.to(to).emit('backrooms:voice-ice', { from: socket.id, candidate });
        });
        // ── Virtual Space DJ ──────────────────────────────────────────────
        socket.on('space:dj-play', ({ videoId, position = 0 }) => {
            const vid = String(videoId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
            if (!vid)
                return;
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    const prevVol = _spaceDJ.get(spaceId)?.volume ?? 70;
                    const state = {
                        videoId: vid,
                        startedAt: Date.now() - Math.round((Number(position) || 0) * 1000),
                        position: Number(position) || 0,
                        isPlaying: true,
                        djName: room.get(socket.id).name,
                        volume: prevVol,
                    };
                    _spaceDJ.set(spaceId, state);
                    io.to(`space:${spaceId}`).emit('space:dj-update', state);
                    return;
                }
            }
        });
        socket.on('space:dj-pause', ({ position }) => {
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    const state = _spaceDJ.get(spaceId);
                    if (!state)
                        return;
                    state.isPlaying = false;
                    state.position = Number(position) || 0;
                    io.to(`space:${spaceId}`).emit('space:dj-update', { ...state });
                    return;
                }
            }
        });
        socket.on('space:dj-stop', () => {
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    _spaceDJ.delete(spaceId);
                    io.to(`space:${spaceId}`).emit('space:dj-update', null);
                    return;
                }
            }
        });
        socket.on('space:dj-volume', ({ volume }) => {
            const v = Math.max(0, Math.min(100, Math.round(Number(volume) || 0)));
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    const state = _spaceDJ.get(spaceId);
                    if (!state)
                        return;
                    state.volume = v;
                    io.to(`space:${spaceId}`).emit('space:dj-update', { ...state });
                    return;
                }
            }
        });
        socket.on('space:yt-search', async ({ query }, cb) => {
            if (!query || typeof query !== 'string' || query.length > 120)
                return cb?.(err('Bad query'));
            try {
                const res = await fetch('https://www.youtube.com/youtubei/v1/search', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ query: query.trim(), context: { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00' } } }),
                });
                if (!res.ok)
                    throw new Error('search failed');
                const data = await res.json();
                const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ?? [];
                const items = [];
                for (const s of sections) {
                    for (const item of (s?.itemSectionRenderer?.contents ?? [])) {
                        const v = item?.videoRenderer;
                        if (!v?.videoId)
                            continue;
                        const durText = v?.lengthText?.simpleText ?? '';
                        const parts = durText.split(':').map(Number);
                        const dur = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 60 + parts[1] : 0;
                        items.push({
                            videoId: v.videoId,
                            title: String(v?.title?.runs?.[0]?.text ?? '').slice(0, 120),
                            author: String(v?.ownerText?.runs?.[0]?.text ?? '').slice(0, 60),
                            duration: dur,
                        });
                        if (items.length >= 8)
                            break;
                    }
                    if (items.length >= 8)
                        break;
                }
                cb?.(ok(items));
            }
            catch {
                cb?.(err('Search unavailable'));
            }
        });
        // ── Cinema TV / Watch Party ────────────────────────────────────────
        function _skipNeeded(spaceId) {
            return Math.max(1, Math.floor(_spaceOnlineCount(spaceId) / 2) + 1);
        }
        function _tvPublic(spaceId) {
            const s = _spaceTV.get(spaceId);
            if (!s)
                return null;
            return {
                videoId: s.videoId, title: s.title, startedAt: s.startedAt, position: s.position,
                isPlaying: s.isPlaying, byName: s.byName,
                queue: s.queue.map(q => ({ videoId: q.videoId, title: q.title })),
                skipVotes: s.skipVoters.size, skipNeeded: _skipNeeded(spaceId),
            };
        }
        function _tvBroadcast(spaceId) {
            io.to(`space:${spaceId}`).emit('tv:update', _tvPublic(spaceId));
        }
        // Auto-pause the DJ music when the TV takes over the room's audio.
        function _pauseDj(spaceId) {
            const dj = _spaceDJ.get(spaceId);
            if (dj && dj.isPlaying) {
                dj.isPlaying = false;
                io.to(`space:${spaceId}`).emit('space:dj-update', { ...dj });
            }
        }
        function _startVideo(spaceId, vid, title, byName) {
            const prev = _spaceTV.get(spaceId);
            _spaceTV.set(spaceId, {
                videoId: vid, title: String(title ?? '').slice(0, 120),
                startedAt: Date.now(), position: 0, isPlaying: true, byName,
                queue: prev ? prev.queue : [], skipVoters: new Set(),
            });
            _pauseDj(spaceId);
            _tvBroadcast(spaceId);
        }
        function _tvAdvance(spaceId) {
            const s = _spaceTV.get(spaceId);
            if (!s)
                return;
            const next = s.queue.shift();
            if (next)
                _startVideo(spaceId, next.videoId, next.title, 'Up Next');
            else {
                _spaceTV.delete(spaceId);
                _tvBroadcast(spaceId);
            }
        }
        const sanitizeVid = (v) => String(v ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
        socket.on('tv:set', ({ videoId, title }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            const vid = sanitizeVid(videoId);
            if (!vid)
                return;
            const byName = _spaces.get(spaceId)?.get(socket.id)?.name ?? 'Someone';
            _startVideo(spaceId, vid, title, byName);
        });
        // Anyone present may add to the shared queue (collaborative playlist).
        socket.on('tv:enqueue', ({ videoId, title }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId)
                return;
            const vid = sanitizeVid(videoId);
            if (!vid)
                return;
            const cur = _spaceTV.get(spaceId);
            if (!cur) {
                const byName = _spaces.get(spaceId)?.get(socket.id)?.name ?? 'Someone';
                _startVideo(spaceId, vid, title, byName);
            }
            else {
                if (cur.queue.length < 30)
                    cur.queue.push({ videoId: vid, title: String(title ?? '').slice(0, 120) });
                _tvBroadcast(spaceId);
            }
        });
        socket.on('tv:next', () => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            _tvAdvance(spaceId);
        });
        socket.on('tv:vote_skip', () => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId)
                return;
            const s = _spaceTV.get(spaceId);
            if (!s)
                return;
            s.skipVoters.add(socket.id);
            if (s.skipVoters.size >= _skipNeeded(spaceId))
                _tvAdvance(spaceId);
            else
                _tvBroadcast(spaceId);
        });
        // A client whose player reached the end reports it; first valid report advances.
        socket.on('tv:ended', ({ videoId }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId)
                return;
            const s = _spaceTV.get(spaceId);
            if (s && s.videoId === sanitizeVid(videoId))
                _tvAdvance(spaceId);
        });
        socket.on('tv:play', ({ position }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            const state = _spaceTV.get(spaceId);
            if (!state)
                return;
            const pos = Math.max(0, Number(position) || 0);
            state.isPlaying = true;
            state.position = pos;
            state.startedAt = Date.now() - Math.round(pos * 1000);
            _pauseDj(spaceId);
            _tvBroadcast(spaceId);
        });
        socket.on('tv:pause', ({ position }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            const state = _spaceTV.get(spaceId);
            if (!state)
                return;
            state.isPlaying = false;
            state.position = Math.max(0, Number(position) || 0);
            _tvBroadcast(spaceId);
        });
        socket.on('tv:seek', ({ position }) => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            const state = _spaceTV.get(spaceId);
            if (!state)
                return;
            const pos = Math.max(0, Number(position) || 0);
            state.position = pos;
            if (state.isPlaying)
                state.startedAt = Date.now() - Math.round(pos * 1000);
            _tvBroadcast(spaceId);
        });
        socket.on('tv:stop', () => {
            const spaceId = _spaceOfSocket(socket.id);
            if (!spaceId || !_canControlTv(spaceId, socket.data.profileId ?? null))
                return;
            _spaceTV.delete(spaceId);
            _tvBroadcast(spaceId);
        });
        // ── Virtual Space Voice ────────────────────────────────────────────
        socket.on('space:voice-join', (_, cb) => {
            for (const [spaceId, room] of _spaces) {
                if (room.has(socket.id)) {
                    if (!_spaceVoice.has(spaceId))
                        _spaceVoice.set(spaceId, new Map());
                    const voices = _spaceVoice.get(spaceId);
                    const peers = [...voices.entries()].map(([sid, nm]) => ({ socketId: sid, name: nm }));
                    const player = room.get(socket.id);
                    voices.set(socket.id, player.name);
                    socket.to(`space:${spaceId}`).emit('space:voice-peer-joined', { socketId: socket.id, name: player.name });
                    const iceConfig = buildIceConfig();
                    cb?.({ ok: true, data: { peers, iceServers: iceConfig.iceServers, iceTransportPolicy: iceConfig.iceTransportPolicy } });
                    return;
                }
            }
            cb?.({ ok: false, error: 'Not in a space' });
        });
        // Ghost listen-only voice: owner receives others' audio without being
        // added to the voice roster (hidden, no count) and never transmits.
        socket.on('space:voice-ghost_join', async (cb) => {
            try {
                const pid = socket.data.profileId;
                const mod = pid ? await getPlayer(pid) : null;
                if (!mod || mod.moderatorLevel !== 'owner' || !isGhost(pid))
                    return cb?.({ ok: false, error: 'Ghost mode (owner) only.' });
                let spaceId = null;
                for (const r of socket.rooms)
                    if (typeof r === 'string' && r.startsWith('space:')) {
                        spaceId = r.slice(6);
                        break;
                    }
                if (!spaceId)
                    return cb?.({ ok: false, error: 'Not observing a space.' });
                const voices = _spaceVoice.get(spaceId);
                const peers = voices ? [...voices.entries()].map(([sid, nm]) => ({ socketId: sid, name: nm })) : [];
                const iceConfig = buildIceConfig();
                // Intentionally NOT added to _spaceVoice and no peer-joined broadcast —
                // the ghost just offers to current peers (and to future joiners via the
                // space-room peer-joined broadcast it already receives).
                cb?.({ ok: true, data: { peers, iceServers: iceConfig.iceServers, iceTransportPolicy: iceConfig.iceTransportPolicy } });
            }
            catch {
                cb?.({ ok: false, error: 'Internal error' });
            }
        });
        socket.on('space:voice-leave', () => { _leaveSpaceVoice(socket.id, io); });
        socket.on('space:voice-offer', ({ to, sdp }) => {
            if (typeof to !== 'string' || !sdp)
                return;
            io.to(to).emit('space:voice-offer', { from: socket.id, sdp });
        });
        socket.on('space:voice-answer', ({ to, sdp }) => {
            if (typeof to !== 'string' || !sdp)
                return;
            io.to(to).emit('space:voice-answer', { from: socket.id, sdp });
        });
        socket.on('space:voice-ice', ({ to, candidate }) => {
            if (typeof to !== 'string' || !candidate)
                return;
            io.to(to).emit('space:voice-ice', { from: socket.id, candidate });
        });
        socket.on('disconnect', () => {
            rateLimits.delete(socket.id);
            rateLimits.delete(`${socket.id}:auth`);
            rateLimits.delete(`${socket.id}:p2p:audio`);
            rateLimits.delete(`${socket.id}:p2p:signal`);
            rateLimits.delete(`${socket.id}:cf`);
            {
                const pid = socket.data.profileId;
                if (pid)
                    setWatchHidden(pid, false);
            }
            recoveryAttempts.delete(socket.id);
            const { roomId, playerId, profileId } = socket.data;
            if (profileId) {
                markOffline(profileId);
                void noteActive(profileId); // somebody who stayed past midnight counts for the new day too
                // Stamp last-seen so the DM header can show "last seen …" accurately.
                sql `UPDATE players SET last_seen_at = ${Date.now()} WHERE id = ${profileId}`.catch(() => { });
                broadcastOnlineCount(io);
                if (activeSessions.get(profileId) === socket.id)
                    activeSessions.delete(profileId);
                chatCooldowns.delete(profileId);
                chatWindows.delete(profileId);
                lastChatMsg.delete(profileId);
            }
            else {
                chatCooldowns.delete(socket.id);
                chatWindows.delete(socket.id);
                lastChatMsg.delete(socket.id);
            }
            if (roomId && playerId)
                handlePlayerLeave(io, socket, roomId, playerId);
            _leaveSpace(socket.id, io);
            _leaveSpaceVoice(socket.id, io);
            _leaveBackrooms(socket.id, io);
            _leaveWorld(socket.id, io);
            handleVoiceLeave(io, socket.id);
            handleLoungeLeave(io, socket);
            handleCheckersDisconnect(io, socket.id);
            handleJokerDisconnect(io, socket.id);
            handleLudoDisconnect(io, socket.id);
            handleWWWDisconnect(io, socket.id);
            handleUnoDisconnect(io, socket.id);
            handleBlackoutDisconnect(io, socket.id);
            handleAliasDisconnect(io, socket.id);
            handleYavelaDisconnect(io, socket.id);
            handleTokoDisconnect(io, socket.id);
            handleIceDisconnect(io, socket.id);
            handleBxDisconnect(io, socket.id);
            handleGalDisconnect(io, socket.id);
            handleTelDisconnect(io, socket.id);
            handleAucDisconnect(io, socket.id);
            handleTrustDisconnect(io, socket.id);
            handleIdentityDisconnect(io, socket.id);
            handleDecodeDisconnect(io, socket.id);
            handleRingDisconnect(io, socket.id);
            handleMineDisconnect(io, socket.id);
            handleOneDisconnect(io, socket.id);
            handleGspDisconnect(io, socket.id);
            handleCourtDisconnect(io, socket.id);
            handleAgDisconnect(io, socket.id);
            handleMfnDisconnect(io, socket.id);
            handleBnkDisconnect(io, socket.id);
            handleLkDisconnect(io, socket.id);
            handleGuessDisconnect(io, socket.id);
            handleSenseiCoopDisconnect(io, socket.id);
            handleDrawDisconnect(io, socket.id);
            handleCodenamesDisconnect(io, socket.id);
            handleSpyfallDisconnect(io, socket.id);
            handleLiesDisconnect(io, socket.id);
            handleSxvaMafiaDisconnect(io, socket.id);
            /*
             * Closing the tab is how most people stop watching, and a viewer count
             * that only ever goes up is worse than none. The host's own session is
             * NOT ended here — a phone that loses signal for ten seconds is still
             * live, and the heartbeat is what decides that.
             */
            {
                const gone = socket.data.profileId;
                if (gone) {
                    // The remaining count, not zero. Announcing zero for every session the
                    // leaver touched emptied a roomful of thirty on everybody's screen the
                    // moment one of them closed a tab.
                    for (const { sessionId, viewers } of forgetViewer(gone)) {
                        io.to(roomFor(sessionId)).emit('live:viewers', { sessionId, viewers, left: { userId: gone } });
                    }
                }
            }
            handlePokerDisconnect(io, socket);
            handleWatchPartyDisconnect(io, socket.id);
            // Remove from any spectate queues
            for (const [qRoomId, queue] of spectateQueues) {
                const idx = queue.indexOf(socket.id);
                if (idx !== -1) {
                    queue.splice(idx, 1);
                    if (queue.length === 0)
                        spectateQueues.delete(qRoomId);
                }
            }
        });
    });
}
// ── Leave / Disconnect Logic ──────────────────────────────────────────
function startHostGrace(io, room, hostName, profileId) {
    const roomId = room.id;
    // Cancel any existing grace timer for this room
    const existing = hostGraceTimers.get(roomId);
    if (existing)
        clearTimeout(existing.timer);
    broadcastSystemMsg(io, room, room.phase === 'lobby'
        ? `${hostName} (host) disconnected. Room closes in 30s if they don't return.`
        : `${hostName} (host) disconnected. The host role passes on in 30s if they don't return.`);
    broadcastRoom(io, room);
    const timer = setTimeout(() => {
        hostGraceTimers.delete(roomId);
        const currentRoom = getRoom(roomId);
        if (!currentRoom || currentRoom.players.get(currentRoom.hostId)?.isConnected)
            return;
        if (currentRoom.phase === 'lobby') {
            closeRoom(io, currentRoom, `${hostName} (host) did not return. Room closed.`);
            spectateQueues.delete(roomId);
        }
        else {
            void passHost(io, currentRoom);
        }
    }, HOST_GRACE_MS);
    hostGraceTimers.set(roomId, { timer, profileId, hostName });
}
/**
 * A running (or just finished) game does not end with its host: the role goes to
 * another player who is here, the living first, the longest at the table first.
 * With nobody left, the room closes.
 */
async function passHost(io, room) {
    const old = room.players.get(room.hostId);
    const next = [...room.players.values()]
        .filter(p => p.id !== room.hostId && p.isConnected && !p.isSpectator && !p.isBot && !isEjectedId(room, p.id))
        .sort((a, b) => Number(b.isAlive) - Number(a.isAlive) || a.joinedAt - b.joinedAt)[0];
    if (!next) {
        closeRoom(io, room, 'Nobody is left at the table. Room closed.');
        spectateQueues.delete(room.id);
        return;
    }
    transferHost(room, next.id);
    broadcastSystemMsg(io, room, old ? `👑 ${shown(old)} გავიდა. ახალი ჰოსტია ${shown(next)}.` : `👑 ახალი ჰოსტია ${shown(next)}.`);
    broadcastRoom(io, room);
    try {
        room.skin = await resolveRoomSkin(next.profileId ?? null);
        broadcastRoom(io, room);
    }
    catch { /* non-fatal */ }
}
/**
 * A moderator takes a player out of the game in progress. False when there is no
 * game to take them out of (lobby, finished, or they only watch): the caller then
 * removes them the ordinary way.
 */
async function modEject(io, room, targetId, notice) {
    const target = room.players.get(targetId);
    if (!target || target.isSpectator || room.phase === 'lobby' || room.phase === 'game_over')
        return false;
    const sock = target.socketId ? io.sockets.sockets.get(target.socketId) : undefined;
    if (sock) {
        if (notice)
            sock.emit('kicked', notice);
        handleVoiceLeave(io, sock.id);
        sock.leave(room.id);
        sock.leave(`spec:${room.id}`);
        sock.data.playerId = null;
        sock.data.roomId = null;
    }
    const wasHost = target.isHost;
    const outcome = ejectPlayer(room, targetId);
    broadcastSystemMsg(io, room, `⛔ ${shown(target)} მოდერატორმა თამაშიდან გააძევა.`);
    if (wasHost) {
        const grace = hostGraceTimers.get(room.id);
        if (grace) {
            clearTimeout(grace.timer);
            hostGraceTimers.delete(room.id);
        }
        await passHost(io, room);
        if (getRoom(room.id) !== room)
            return true;
    }
    if (outcome === 'game_over') {
        timerService.stop(room.id);
        cancelNightEnd(room.id);
        setPhase(room, 'game_over');
        await emitGameOver(io, room);
    }
    else if (outcome === 'advance' || (!room.isPaused && allVotesIn(room))) {
        await finishPhase(io, room);
        return true;
    }
    broadcastRoom(io, room);
    enforceVoicePhaseRules(io, room);
    considerNightEnd(io, room);
    return true;
}
function closeRoom(io, room, reason) {
    timerService.stop(room.id);
    // Cancel all pending lobby grace timers for this room's players
    for (const p of room.players.values()) {
        clearLobbyGrace(p.id);
        if (p.socketId) {
            io.to(p.socketId).emit('room:closed', { reason });
        }
    }
    io.socketsLeave(room.id);
    deleteRoom(room.id);
}
function promoteFromQueue(io, room) {
    const queue = spectateQueues.get(room.id);
    if (!queue || queue.length === 0)
        return;
    const nextSocketId = queue.shift();
    if (queue.length === 0)
        spectateQueues.delete(room.id);
    else
        spectateQueues.set(room.id, queue);
    io.to(nextSocketId).emit('queue:promoted', { roomCode: room.code });
}
function handlePlayerLeave(io, socket, roomId, playerId, explicit = false) {
    const room = getRoom(roomId);
    if (!room)
        return;
    const player = room.players.get(playerId);
    if (!player)
        return;
    const wasHost = player.isHost;
    const profileId = socket.data.profileId ?? null;
    socket.leave(roomId);
    socket.data.playerId = null;
    socket.data.roomId = null;
    if (room.phase === 'lobby') {
        if (explicit) {
            // ── Explicit leave (room:leave event) — remove immediately ──────
            clearLobbyGrace(playerId);
            removePlayer(room, playerId);
            if (room.players.size === 0) {
                timerService.stop(roomId);
                const grace = hostGraceTimers.get(roomId);
                if (grace) {
                    clearTimeout(grace.timer);
                    hostGraceTimers.delete(roomId);
                }
                deleteRoom(roomId);
                spectateQueues.delete(roomId);
                return;
            }
            if (wasHost) {
                const grace = hostGraceTimers.get(roomId);
                if (grace) {
                    clearTimeout(grace.timer);
                    hostGraceTimers.delete(roomId);
                }
                closeRoom(io, room, `${shown(player)} (host) left. The room has been closed.`);
                spectateQueues.delete(roomId);
                return;
            }
            if (!(player.isSpectator && player.invisibleSpectator))
                broadcastSystemMsg(io, room, `${shown(player)} left the room.`);
            broadcastRoom(io, room);
            promoteFromQueue(io, room);
        }
        else {
            // ── Disconnect (browser refresh / network drop) — grace period ──
            // Keep the player slot so they can seamlessly rejoin.
            // addPlayer() in roomService recognises them by profileId/name.
            clearLobbyGrace(playerId); // cancel any previous timer
            player.isConnected = false;
            player.socketId = '';
            if (wasHost) {
                // Existing host-grace logic closes the room if host doesn't return
                startHostGrace(io, room, shown(player), profileId);
                spectateQueues.delete(roomId);
            }
            else {
                if (!(player.isSpectator && player.invisibleSpectator))
                    broadcastSystemMsg(io, room, `${shown(player)} disconnected.`);
                broadcastRoom(io, room);
            }
            // After LOBBY_GRACE_MS, if still offline, finalize the removal
            const timer = setTimeout(() => {
                lobbyGraceTimers.delete(playerId);
                const currentRoom = getRoom(roomId);
                if (!currentRoom)
                    return;
                const stillPlayer = currentRoom.players.get(playerId);
                if (stillPlayer && !stillPlayer.isConnected) {
                    const wasStillHost = stillPlayer.isHost;
                    removePlayer(currentRoom, playerId);
                    if (currentRoom.players.size === 0) {
                        timerService.stop(roomId);
                        const hg = hostGraceTimers.get(roomId);
                        if (hg) {
                            clearTimeout(hg.timer);
                            hostGraceTimers.delete(roomId);
                        }
                        deleteRoom(roomId);
                        spectateQueues.delete(roomId);
                        return;
                    }
                    if (!wasStillHost) {
                        if (!(stillPlayer.isSpectator && stillPlayer.invisibleSpectator))
                            broadcastSystemMsg(io, currentRoom, `${shown(stillPlayer)} left the room.`);
                        broadcastRoom(io, currentRoom);
                        promoteFromQueue(io, currentRoom);
                    }
                }
            }, LOBBY_GRACE_MS);
            lobbyGraceTimers.set(playerId, { timer, roomId, playerName: player.name });
        }
    }
    else {
        if (wasHost) {
            // During a game — keep the player's slot; the room lives on and the role passes to someone else.
            player.isConnected = false;
            player.quitDay = player.isAlive ? room.day : undefined;
            player.socketId = '';
            spectateQueues.delete(roomId);
            if (explicit) {
                const grace = hostGraceTimers.get(roomId);
                if (grace) {
                    clearTimeout(grace.timer);
                    hostGraceTimers.delete(roomId);
                }
                void passHost(io, room);
            }
            else {
                startHostGrace(io, room, shown(player), profileId);
            }
            considerNightEnd(io, room, NIGHT_END_DISCONNECT_MS);
            return;
        }
        if (explicit && room.phase === 'game_over') {
            // Game is fully over — explicit leave means "I'm done", remove the player cleanly.
            // This prevents orphaned player slots when host later restarts the room.
            removePlayer(room, playerId);
            if (room.players.size === 0) {
                timerService.stop(roomId);
                deleteRoom(roomId);
                spectateQueues.delete(roomId);
                return;
            }
            broadcastSystemMsg(io, room, `${shown(player)} left.`);
            broadcastRoom(io, room);
            promoteFromQueue(io, room);
        }
        else {
            // Mid-game disconnect or non-game_over explicit leave — keep slot for reconnect.
            player.isConnected = false;
            player.quitDay = player.isAlive ? room.day : undefined;
            player.socketId = '';
            if (!(player.isSpectator && player.invisibleSpectator))
                broadcastSystemMsg(io, room, `${shown(player)} disconnected.`);
            broadcastRoom(io, room);
            promoteFromQueue(io, room);
            considerNightEnd(io, room, NIGHT_END_DISCONNECT_MS);
        }
    }
}
function handleVoiceLeave(io, socketId) {
    const removed = voiceLeave(socketId);
    for (const { channel, remaining } of removed) {
        for (const peer of remaining) {
            io.to(peer.socketId).emit('voice:peer-left', { socketId, channel });
        }
    }
}
function forceLeaveVoiceChannel(io, roomId, channel, reason) {
    const members = [...voiceGetMembers(roomId, channel)];
    for (const member of members) {
        io.to(member.socketId).emit('voice:force-leave', { channel, reason });
        const removed = voiceRemoveFromChannel(member.socketId, channel);
        if (removed) {
            for (const peer of removed.remaining) {
                io.to(peer.socketId).emit('voice:peer-left', { socketId: member.socketId, channel });
            }
        }
    }
}
// Per-player transmit permission for the LiveKit MAIN room, mirroring the
// mesh phase rules below. LiveKit uses one room per game, so night faction
// voice isn't available there — everyone is muted at night (mafia use team chat).
function liveKitMainDecision(room, player) {
    if (!player.isAlive || player.isSpectator)
        return { transmit: false, reason: 'Listen only.' };
    const phase = room.phase;
    const silentDay = room.activeEvent?.key === 'silent_day';
    switch (phase) {
        case 'night':
            // Mafia and Yakuza teams coordinate at night in their PRIVATE LiveKit
            // sub-rooms (roomId::mafia / roomId::yakuza — the client switches rooms),
            // so unmuting them here is only heard by their teammates.
            if (player.team === 'mafia' || player.team === 'yakuza')
                return { transmit: true };
            return { transmit: false, reason: 'Voice muted during night phase.' };
        case 'role_reveal':
            return { transmit: false, reason: 'Voice disabled during role reveal.' };
        case 'voting':
            return { transmit: false, reason: 'Silent during voting.' };
        case 'mafia_kill':
            // Don-mode kill step: the mafia team talks in its private sub-room.
            if (player.team === 'mafia')
                return { transmit: true };
            return { transmit: false, reason: 'Silent phase.' };
        case 'don_check':
        case 'sheriff_check':
        case 'revote':
        case 'double_elim_vote':
            return { transmit: false, reason: 'Silent phase.' };
        case 'speech': {
            if (silentDay)
                return { transmit: false, reason: 'Silent Day — voice is disabled today.' };
            const speakerId = room.speechOrder[room.currentSpeakerIdx] ?? null;
            const foulPlayerId = (room.activeFoul && Date.now() < room.activeFoul.endsAt) ? room.activeFoul.playerId : null;
            if (player.id === speakerId || player.id === foulPlayerId)
                return { transmit: true };
            return { transmit: false, reason: 'Only the current speaker may transmit.' };
        }
        case 'trial_defense': {
            const tds = room.trialDefenseState;
            const candidateId = tds ? tds.candidateIds[tds.currentCandidateIdx] : null;
            if (player.id === candidateId)
                return { transmit: true };
            return { transmit: false, reason: 'Only the defense candidate may speak.' };
        }
        case 'planning_night':
            if (player.team === 'mafia')
                return { transmit: true };
            return { transmit: false, reason: 'Planning Night — Mafia team is planning.' };
        case 'tie_defense': {
            const dms = room.donModeState;
            const speakerId = dms ? dms.defenseQueue[dms.currentDefenseIdx] : null;
            if (player.id === speakerId)
                return { transmit: true };
            return { transmit: false, reason: 'Only the defending player may speak.' };
        }
        case 'final_words':
            if (player.id === room.deathSpeakerId)
                return { transmit: true };
            return { transmit: false, reason: 'Final words — only the eliminated player may speak.' };
        case 'day':
            if (silentDay)
                return { transmit: false, reason: 'Silent Day — voice is disabled today.' };
            return { transmit: true };
        default:
            return { transmit: true }; // lobby / game_over / other → alive may talk
    }
}
// Broadcast the same phase voice rules to LiveKit users. They aren't tracked as
// mesh voice members, so the mesh loop below never reaches them; this pushes the
// per-player force-mute/unmute to every room player NOT on the legacy mesh.
function enforceLiveKitVoiceRules(io, room) {
    const meshPlayerIds = new Set();
    for (const ch of ['room', 'mafia', 'yakuza']) {
        for (const m of voiceGetMembers(room.id, ch))
            meshPlayerIds.add(m.playerId);
    }
    for (const player of room.players.values()) {
        if (!player.socketId || meshPlayerIds.has(player.id))
            continue;
        const d = liveKitMainDecision(room, player);
        if (d.transmit)
            io.to(player.socketId).emit('voice:force-unmute');
        else
            io.to(player.socketId).emit('voice:force-mute', { reason: d.reason ?? 'Listen only.' });
    }
}
function enforceVoicePhaseRules(io, room) {
    enforceLiveKitVoiceRules(io, room);
    const { id: roomId, phase } = room;
    if (phase === 'night') {
        // Faction players leave the room channel to join their private faction channel.
        // All other players stay in room channel but are muted until day resumes.
        const roomMembers = [...voiceGetMembers(roomId, 'room')];
        for (const member of roomMembers) {
            const player = room.players.get(member.playerId);
            // Only ALIVE faction players move to their private channel. Dead faction
            // players (and spectators) stay in the room channel as listen-only so
            // they keep hearing — they never join the faction channel, so moving
            // them would strand them with no voice for the rest of the match.
            const isActiveFaction = player?.isAlive && !player?.isSpectator;
            if (isActiveFaction && player?.team === 'mafia') {
                io.to(member.socketId).emit('voice:force-leave', { channel: 'room', reason: 'Use the Mafia channel during night.' });
                const removed = voiceRemoveFromChannel(member.socketId, 'room');
                if (removed) {
                    for (const peer of removed.remaining) {
                        io.to(peer.socketId).emit('voice:peer-left', { socketId: member.socketId, channel: 'room' });
                    }
                }
            }
            else if (isActiveFaction && player?.team === 'yakuza') {
                io.to(member.socketId).emit('voice:force-leave', { channel: 'room', reason: 'Use the Yakuza channel during night.' });
                const removed = voiceRemoveFromChannel(member.socketId, 'room');
                if (removed) {
                    for (const peer of removed.remaining) {
                        io.to(peer.socketId).emit('voice:peer-left', { socketId: member.socketId, channel: 'room' });
                    }
                }
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Voice muted during night phase.' });
            }
        }
        return;
    }
    // Leaving night — clean up any stale private faction channel connections
    forceLeaveVoiceChannel(io, roomId, 'mafia', 'Mafia voice is only available during night.');
    forceLeaveVoiceChannel(io, roomId, 'yakuza', 'Yakuza voice is only available during night.');
    // Silent Day event — mute all active players during day & speech phases
    if ((phase === 'day' || phase === 'speech') && room.activeEvent?.key === 'silent_day') {
        for (const member of voiceGetMembers(roomId, 'room')) {
            const player = room.players.get(member.playerId);
            if (player?.isAlive && !player?.isSpectator) {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Silent Day — voice is disabled today.' });
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Listen only.' });
            }
        }
        return;
    }
    if (phase === 'speech') {
        const speakerId = room.speechOrder[room.currentSpeakerIdx] ?? null;
        const foulPlayerId = (room.activeFoul && Date.now() < room.activeFoul.endsAt)
            ? room.activeFoul.playerId
            : null;
        for (const member of voiceGetMembers(roomId, 'room')) {
            const player = room.players.get(member.playerId);
            if (!player?.isAlive || player?.isSpectator) {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Listen only.' });
            }
            else if (member.playerId === speakerId || member.playerId === foulPlayerId) {
                io.to(member.socketId).emit('voice:force-unmute');
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Only the current speaker may transmit.' });
            }
        }
        return;
    }
    if (phase === 'trial_defense') {
        const tds = room.trialDefenseState;
        const candidateId = tds ? tds.candidateIds[tds.currentCandidateIdx] : null;
        for (const member of voiceGetMembers(roomId, 'room')) {
            const player = room.players.get(member.playerId);
            if (!player?.isAlive || player?.isSpectator) {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Listen only.' });
            }
            else if (member.playerId === candidateId) {
                io.to(member.socketId).emit('voice:force-unmute');
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Only the defense candidate may speak.' });
            }
        }
        return;
    }
    if (phase === 'voting') {
        // All players silent during voting — no voice chat allowed
        for (const member of voiceGetMembers(roomId, 'room')) {
            io.to(member.socketId).emit('voice:force-mute', { reason: 'Silent during voting.' });
        }
        return;
    }
    // ── Don Mode exclusive phases ──────────────────────────────────────
    if (phase === 'planning_night') {
        for (const member of voiceGetMembers(roomId, 'room')) {
            const player = room.players.get(member.playerId);
            if (player?.team === 'mafia') {
                io.to(member.socketId).emit('voice:force-unmute');
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Planning Night — Mafia team is planning.' });
            }
        }
        return;
    }
    if (phase === 'tie_defense') {
        const dms = room.donModeState;
        const speakerId = dms ? dms.defenseQueue[dms.currentDefenseIdx] : null;
        for (const member of voiceGetMembers(roomId, 'room')) {
            if (member.playerId === speakerId) {
                io.to(member.socketId).emit('voice:force-unmute');
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Only the defending player may speak.' });
            }
        }
        return;
    }
    if (phase === 'don_check' || phase === 'mafia_kill' || phase === 'sheriff_check' || phase === 'revote' || phase === 'double_elim_vote') {
        for (const member of voiceGetMembers(roomId, 'room')) {
            io.to(member.socketId).emit('voice:force-mute', { reason: 'Silent phase.' });
        }
        return;
    }
    if (phase === 'final_words') {
        const speakerId = room.deathSpeakerId;
        for (const member of voiceGetMembers(roomId, 'room')) {
            if (member.playerId === speakerId) {
                io.to(member.socketId).emit('voice:force-unmute');
            }
            else {
                io.to(member.socketId).emit('voice:force-mute', { reason: 'Final words — only the eliminated player may speak.' });
            }
        }
        return;
    }
    // role_reveal — mute everyone while roles are being shown
    if (phase === 'role_reveal') {
        for (const member of voiceGetMembers(roomId, 'room')) {
            io.to(member.socketId).emit('voice:force-mute', { reason: 'Voice disabled during role reveal.' });
        }
        return;
    }
    // day, lobby, game_over — lift force mutes for alive players only
    for (const member of voiceGetMembers(roomId, 'room')) {
        const player = room.players.get(member.playerId);
        if (player?.isAlive && !player?.isSpectator) {
            io.to(member.socketId).emit('voice:force-unmute');
        }
        else {
            // Dead players and spectators remain listen-only
            io.to(member.socketId).emit('voice:force-mute', { reason: 'Listen only.' });
        }
    }
}
//# sourceMappingURL=socket.js.map