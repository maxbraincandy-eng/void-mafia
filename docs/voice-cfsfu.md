# Voice through Cloudflare Realtime SFU (`cfsfu`)

Each phone sends ONE audio track to Cloudflare's SFU and pulls the others' tracks, instead of the p2p mesh (N-1 encodes and
decodes per phone). Default stays p2p; nothing changes until you set the variables below.

## Railway variables
| Variable | Value |
| --- | --- |
| `VOICE_MODE` | `cfsfu` |
| `CF_SFU_APP_ID` | the App ID of the SFU app |
| `CF_SFU_APP_SECRET` | the App secret (server only, never sent to clients) |

`GET /livekit/status?v=2` then answers `mode: "cfsfu"`. If `VOICE_MODE=cfsfu` but either `CF_SFU_*` is missing, the mode stays `p2p`.
Clients without `?v=2` (older cached builds) are always told `p2p`.

## Create the SFU app
Cloudflare dashboard -> Realtime -> SFU -> Create application. Copy the App ID and App Secret into Railway.
(The free tier is 1000 GB/month of Realtime TURN/SFU egress.)

## Roll back
Unset `VOICE_MODE` (or set it to `p2p`) and redeploy/restart: everyone is back on p2p. No client change needed.

## How it falls back
If the SFU fails when joining (API error, timeout, browser without `getSynchronizationSources`) the phone joins the same room
p2p for that session and sends a kinds-only `voice:report` (`cf-fallback-<kind>`). The camera is never carried by the SFU:
turning a camera on switches that phone to p2p for the room.

## Manual test checklist (2 phones, different networks if possible)
1. Set the variables, restart. Open `/livekit/status?v=2` -> `"mode":"cfsfu"`.
2. Phone A and B join the same voice room (any game). Both see the count `2`; A speaks -> B hears, B's ring for A lights.
3. Mute/unmute on A: no reconnect, B hears silence then voice again.
4. Voice mask on A: B hears the changed voice and sees the mask badge.
5. B leaves and rejoins: A hears B again within a few seconds.
6. A spectator/dead player listens but cannot be heard; an admin watching hidden is not counted.
7. Turn a camera on (mafia video): that phone goes p2p and still works.
8. Break it on purpose (wrong `CF_SFU_APP_SECRET`): both phones still talk, via p2p; `/livekit/diag` shows `cf-fallback-*`.
9. Check a phone does not overheat in a room of 8-9 (the point of this).

Untested against the real Cloudflare API when this was written (no credentials available): see the risks in the PR/report.

## Diagnostics and safeguards (added after the first real test)
- Publishers are announced (`cf:published`) only after their `cf:pushed` (media path up; a 6 s timer announces anyway). Phones compare socket ids, never identities.
- Pulls are serialised per phone (client queue + server queue); a phone with no mic still pushes a silent live track; Opus no longer uses DTX (mono, in-band FEC, 32 kbps; the answer SDP is tuned too, since the encoder follows it).
- After a pull the phone polls inbound RTP; no packets within ~6 s: pull again once, then fall back to p2p and report `cf-fallback-cf-nopackets`.
- Client console lines start with `[cf]`; server log lines `[cfsfu] cloudflare ... HTTP <status> errorCode=... errorDescription=...`.

## Self-healing (client/src/services/cfSfuVoice.ts, pure rules in client/src/lib/cfSfuHelpers.ts)
A 1 s health tick looks at both connections and every pulled track. Smallest repair first:
1. A pulled track whose `packetsReceived` stops growing for 5 s (6 s if it never started) while its publisher's mic is on (`cf:mic`) is pulled again.
2. After 3 such re-pulls without success, or when the pull connection is `failed` / `disconnected` for 4 s, the pull connection is thrown away and the server gives it a new Cloudflare pull session (`cf:resetpull`). A pull error that looks like "session gone" (HTTP 404 / "session" in the error) answers `reset:true` and does the same.
3. Push connection down, socket reconnected, page woken with dead connections (visibilitychange/pageshow/online), microphone track ended, or `cf:rebuild` from the server (a listener could not pull a track published 10+ s ago): leave and join again with backoff 1, 2, 4, 8, 15 s (+-20% jitter). The room is kept meanwhile, so the app still sees voice as on.
4. After 6 failed rejoins in a row (or 2 pull-connection rebuilds that did not help) the phone goes p2p (`onFallback`). Counters are forgiven after 20 s of everything healthy.
- ICE restart is not attempted: the Cloudflare HTTP API has no trickle/ICE-restart exchange we could verify, so a broken connection is rebuilt (new session) instead.
- `cf:join` carries a per-page `cid`; a new join with the same `cid` removes the page's older (ghost) membership at once, so others do not pull a dead track while the old socket times out. Two phones with the same identity have different `cid`s and are not touched.
- iOS: a paused `<audio>` / suspended AudioContext is resumed on the health tick, on waking, and on the next tap; `audioBlocked` shows the existing "enable sound" button.
- Voice bar dot (`link`): green ok, amber "ხმა ბრუნდება…", blue p2p fallback, red "ხმა გაწყდა" + "თავიდან ცდა" (re-runs the join).
- Diagnostics: `voice:report` with a pair `cf-recover` / state `cf-reconnect-<reason>` (socket, push, pull*, stall, repull, rebuild, mic, wakepush, wakepull); the server logs `[cfsfu] pull session recreated (...)`, replaced memberships and rebuild requests (no ids, no secrets).
- Not testable without real Cloudflare and phones: the "session gone" error shape, whether Chrome/Safari keep sending silence packets for a muted track (we skip judging muted publishers for that reason), iOS interruption behaviour.
