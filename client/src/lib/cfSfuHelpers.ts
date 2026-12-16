/** Pure helpers for services/cfSfuVoice.ts (Cloudflare Realtime SFU voice), kept apart so they can be tested. */

export interface CfPub { identity: string; sessionId: string; trackName: string; sid?: string }
export const trackKey = (sessionId: string, trackName: string): string => `${sessionId}/${trackName}`;

/** What is published but not yet pulled (and not mine): the next batch for `cf:pull`. */
export function planPulls(published: Iterable<CfPub>, pulled: ReadonlySet<string>, myIdentity: string, mySessionId?: string): Array<{ sessionId: string; trackName: string }> {
  const out: Array<{ sessionId: string; trackName: string }> = [];
  const seen = new Set<string>();
  for (const p of published) {
    const k = trackKey(p.sessionId, p.trackName);
    if (p.identity === myIdentity || p.sessionId === mySessionId || pulled.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push({ sessionId: p.sessionId, trackName: p.trackName });
  }
  return out;
}

/**
 * Opus for speech: mono, in-band error correction and a bitrate cap (no DTX: a muted phone keeps sending tiny silence packets, so the receiver can tell a live track from a dead one), written into the
 * `a=fmtp` line of every opus payload type. Anything it does not recognise is returned unchanged.
 */
export function tuneOpusSdp(sdp: string, kbps = 28): string {
  const pts = [...sdp.matchAll(/^a=rtpmap:(\d+) opus\/48000(?:\/2)?\s*$/gim)].map(m => m[1]!);
  if (!pts.length) return sdp;
  const want: Record<string, string> = { stereo: '0', 'sprop-stereo': '0', useinbandfec: '1', maxaveragebitrate: String(Math.round(kbps * 1000)) };
  let out = sdp;
  for (const pt of pts) {
    const re = new RegExp(`^(a=fmtp:${pt} )(.*)$`, 'im');
    const m = re.exec(out);
    if (m) {
      const params = new Map(m[2]!.split(';').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('='); return (i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]) as [string, string]; }));
      for (const [k, v] of Object.entries(want)) params.set(k, v);
      out = out.replace(re, `$1${[...params].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';')}`);
    } else {
      out = out.replace(new RegExp(`^(a=rtpmap:${pt} opus/48000(?:/2)?)(\\r?\\n)`, 'im'), `$1$2a=fmtp:${pt} ${Object.entries(want).map(([k, v]) => `${k}=${v}`).join(';')}$2`);
    }
  }
  return out;
}

/** Who is talking, from RTP audio levels (0…1): those above the threshold, loudest first, at most `max`. */
export function speakingFromLevels(levels: Array<{ identity: string; level: number }>, threshold = 0.02, max = 6): Set<string> {
  return new Set(levels.filter(l => l.level > threshold).sort((a, b) => b.level - a.level).slice(0, max).map(l => l.identity));
}
