/**
 * The master switch of how voice travels (kept apart from routes/livekitRoutes.ts so voiceRoomMode.ts can read it without a cycle).
 *
 * LiveKit only when it is asked for (VOICE_MODE=livekit) and configured; the Cloudflare SFU only when VOICE_MODE=cfsfu AND both
 * CF_SFU_APP_ID / CF_SFU_APP_SECRET are set; otherwise the phones talk to each other directly (p2pVoice.ts), which costs nothing.
 * Per ROOM the transport may still be moved from the SFU to phone-to-phone by voiceRoomMode.ts — never the other way round.
 */
import { isLiveKitEnabled } from './livekitService.js';
import { cfSfuConfigured } from './cfSfuService.js';

export type VoiceModeName = 'livekit' | 'cfsfu' | 'p2p';

export function voiceMode(): VoiceModeName {
  if (process.env.VOICE_MODE === 'cfsfu') return cfSfuConfigured() ? 'cfsfu' : 'p2p';
  return process.env.VOICE_MODE === 'livekit' && isLiveKitEnabled() ? 'livekit' : 'p2p';
}
