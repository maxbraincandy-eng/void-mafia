# Voice through Cloudflare Realtime SFU (`cfsfu`)

Each phone sends ONE audio track to Cloudflare's SFU and pulls the others' tracks, instead of the p2p mesh (N-1 encodes and
decodes per phone). Default stays p2p; nothing changes until you set the variables below.

## The one rule: the transport belongs to the ROOM, and the SERVER decides it
A phone that fell back to p2p ALONE ends up in a different server room (`p2p:join` vs `cf:join`) from the phones that stayed on
the SFU: they can never hear each other, and nobody is told. So no phone ever changes transport by itself any more.

* A voice room starts on the SFU (or p2p, see below). The server keeps `room → {mode, epoch, since, reason}` (`server/src/voiceRoomMode.ts`).
* When the SFU proves unusable for a **speaker**, or for several members, the server moves the **whole room** to p2p and tells every
  member (`voice:mode`, to the cf AND the p2p registry). Everybody switches together, keeping mute / lock / dead / mask / mic.
* The move is **sticky** (no flapping): the room stays p2p until it has been empty (in both registries) for 60 s.
* A phone asks `voice:room_mode` at EVERY join and does what the answer says. What it cached from `/livekit/status` is only the
  fallback when the ask got no answer within 2 s (older server / bad line).
* A phone that only **listens** (spectator, dead) never moves a room alone and never goes to p2p alone: it keeps retrying the SFU
  (backoff capped at 15 s) and goes with the room when the server moves it.

`VOICE_MODE` stays the master switch: `p2p` / `livekit` are untouched (rooms are then always that mode); only while it is `cfsfu`
do rooms have a transport entry.

## Railway variables
| Variable | Value |
| --- | --- |
| `VOICE_MODE` | `cfsfu` |
| `CF_SFU_APP_ID` | the App ID of the SFU app |
| `CF_SFU_APP_SECRET` | the App secret (server only, never sent to clients) |
| `CF_TURN_KEY_ID` + `CF_TURN_API_TOKEN` | Cloudflare TURN (already used by `/livekit/ice`); now ALSO used by the SFU connections |
| `VOICE_P2P_PREFIXES` | optional, comma list, e.g. `bnk_,one_`: rooms whose name starts with one of them START on p2p (per-game rollout). Default empty |
| `CF_SFU_CONCURRENCY` | optional, default `6`: most Cloudflare HTTP requests in flight at once (the rest queue) |
| `CF_SFU_BASE` | **test only**: overrides `https://rtc.live.cloudflare.com/v1`. Honoured only for a loopback address or a `cloudflare.com` host (so the secret can never be sent elsewhere) |
| `VOICE_DIAG_KEY_SHA256` | optional, sha256 of the key for `GET /livekit/diag?key=…` |

`GET /livekit/status?v=2` then answers `mode: "cfsfu"`. If `VOICE_MODE=cfsfu` but either `CF_SFU_*` is missing, the mode stays `p2p`.
Clients without `?v=2` (older cached builds) are told `p2p` there.

## Roll back
Unset `VOICE_MODE` (or set it to `p2p`) and redeploy/restart: everyone is back on p2p. No client change needed. (Per game:
`VOICE_P2P_PREFIXES`.) A restart also forgets every room's move: rooms start on the SFU again, and phones that were p2p are
**redirected** to it (`p2p:join` → `redirect:'cfsfu'`).

## Create the SFU app
Cloudflare dashboard -> Realtime -> SFU -> Create application. Copy the App ID and App Secret into Railway.
(The free tier is 1000 GB/month of Realtime TURN/SFU egress.)

## Protocol (all small, kinds only — never SDP, secrets or addresses)
| Event | Direction | Meaning |
| --- | --- | --- |
| `voice:room_mode {room}` → `{ok, mode:'cfsfu'\|'p2p'\|'livekit', epoch}` | phone → server | asked at every join; cheap, no Cloudflare call. Also counts as "tried to enter" |
| `cf:join {room, identity, publish, cid, v:2}` → `{ok, …, mode, epoch}` | phone → server | for a room that is not on the SFU: `{ok:false, fallback:true, error:'room-p2p', mode, epoch}` and **no Cloudflare call** |
| `p2p:join {room, identity, publish, v:2}` | phone → server | for a room that IS on the SFU: `{ok:false, redirect:'cfsfu', mode:'cfsfu', epoch}` → the phone joins the SFU. A build without `v` (cannot follow a redirect) instead **moves the room to p2p** (reason `legacy-p2p-join`), so it is never alone |
| `voice:demote {room, why}` → `{ok, mode, epoch}` | phone → server | sender must be in that room (cf or p2p registry) or have just tried to enter it. A speaker's request moves the room; a listener's only counts as trouble — except `why:'camera'` (video needs the mesh) and `why:'unsupported'` (browser cannot do the SFU), which any member may ask |
| `cf:trouble {kind}` → `{ok, mode, epoch}` | phone → server | stalled track, rebuilt line… (rate limited: 1 per kind per 5 s, 8 a minute) |
| `voice:mode {room, mode, epoch, reason}` | server → every member of the room | the room moved. `epoch` makes late / repeated messages harmless |
| `cf:rebuild {room, reason:'room-p2p'}` | server → members without `v:2` | nudge for builds that do not know `voice:mode`: they rejoin, hear `room-p2p`, end up on p2p (by their old logic, ~30 s) |
| `owner:voice_overview` → `{ok, data}` | owner only | the rooms people are in now, see below |

Camera: turning it on in an SFU room sends `voice:demote {why:'camera'}`: the WHOLE room moves to p2p, never one phone.

## When is a room moved? (`noteTrouble`)
A room moves to p2p when
* **(a)** a **publisher** reports a fatal kind: `fallback`, `setup`, `join-api`, `join-timeout`, `push-api`, `push-timeout`, `push-offer`, `push-ice`, `recover-exhausted`, `unsupported`; or
* **(b)** **two distinct members** report trouble within 60 s; or
* **(c)** **six** trouble events within 60 s and at least one is a publisher's.

A listener-only phone **alone** never moves a room (its reports count towards (b) with a second member, never towards (a)/(c)).
One phone across socket reconnects is one member (keyed on its page id). The same kind twice within 3 s is one incident; one phone
cannot put more than 20 reports in a window. `socket`, `mic`, `wake*`, `offline` reports are never counted.
The server also counts what it sees itself: a failed `cf:join` (session create) or `cf:push` after the retries below (a publisher's
moves the room and the reply already says so), pull / renegotiate errors, and a listener's "track missing" poke.

**Circuit breaker** (`services/cfApiHealth.ts`): over the last 20 HTTP attempts to Cloudflare, ≥ 6 samples and ≥ 50 % failed
(no answer, timeout, 429, 5xx, 401/403) → the breaker opens for 3 minutes (logged once): rooms that do not exist yet START on p2p.
Rooms already on the SFU are left to the accounting above. A 404 / 400 is Cloudflare answering and is not held against it.

## Cloudflare HTTP client (`services/cfSfuService.ts`)
Per attempt timeout 8 s; every attempt feeds the breaker. `sessions/new`: 3 tries (network error, timeout, 429, 5xx; jittered backoff,
`Retry-After` honoured, capped at 5 s). `tracks/new` push/pull: up to 2 retries, ONLY on 429/502/503/504 or a network error before
any answer — never after a timeout or a plain 500 (the request may have been carried out). A push whose first request ended that
way is offered once more on a **fresh session** (nothing can be published twice) and the abandoned track is closed. `tracks/close`:
2 retries. `renegotiate`: none. At most `CF_SFU_CONCURRENCY` requests in flight; closing waits behind joining. Overall budget per call
(≈10 s) so a phone's own timeout is not outlived. *Could not be verified:* Cloudflare's real "track already exists" error code.

## TURN for the SFU connections
Both SFU PeerConnections (push, pull) use the ICE servers of `GET /livekit/ice` (STUN + Cloudflare TURN udp / tcp / tls), cached
10 min, prefetched at join, STUN-only if the fetch fails or is slow (3 s), `iceTransportPolicy: 'all'` (direct first, relay only if
needed — so a healthy phone shows ~0 TURN traffic; UDP-blocked networks now reach the SFU through the relay). Candidate gathering waits
for completion, or for a server-reflexive/relay candidate + 0.5 s of quiet (1.5 s if TURN is configured and no relay yet), 4 s at most.
To try TURN from ONE phone: `localStorage.setItem('voice.forceRelay','1')` and reload (relay-only, also for p2p) — if you hear and
are heard, the relay works; remove the key afterwards.

## Owner visibility
* Admin console → **🎙 ხმა** tab (owner only; refreshes every 10 s): per room the transport (SFU / პირდაპირი), epoch, reason, members
  (SFU / p2p / speakers / listeners), the last trouble kinds (10 min), the demotions of today and the last 24 h, the breaker state and
  the Cloudflare API success rate (last 50 attempts). Socket event `owner:voice_overview`.
* `GET /livekit/diag?key=…` carries the same summary as `voiceRooms`.
* Logs: `[voicemode] room … moved to phone-to-phone (reason), epoch N`, `[voicemode] Cloudflare API unhealthy…` (once per opening),
  `[cfsfu] cloudflare … -> HTTP … (try n/3)`.

## Self-healing (client/src/services/cfSfuVoice.ts, pure rules in client/src/lib/cfSfuHelpers.ts)
A 1 s health tick looks at both connections and every pulled track. Smallest repair first:
1. A pulled track whose `packetsReceived` stops growing for 5 s (6 s if it never started) **while its publisher's mic is on** (`cf:mic`) is pulled again.
   A publisher whose mic is OFF (the game's lock: Bunker's other speakers, Azazel / Gossip outside the day) is **never judged**, also when its
   track never delivered a packet (the old rule only skipped it after the first packet: a listener then re-pulled, rebuilt and rejoined over and over).
2. After 3 such re-pulls without success, or when the pull connection is `failed` / `disconnected` for 4 s, the pull connection is thrown away and the server gives it a new Cloudflare pull session (`cf:resetpull`).
3. Push connection down, socket reconnected, microphone ended, `cf:rebuild`: leave and join again with backoff 1, 2, 4, 8, 15 s (±20 %; 0–800 ms extra after a socket reconnect, so a restarted server is not hit by every phone at once).
   The push connection must be `connected` within 12 s of its answer (`push-ice`): "connecting for ever" (UDP blocked, no relay) is a failure now.
4. A rejoin that is not followed by 20 s of everything healthy counts as a failed attempt. After 6 in a row a **publisher** asks the server
   to move the room (`voice:demote`); a **listener** never gives up. (Before, a line that "joined" but carried no sound rejoined every ~8 s for ever.)
- The phone reports `cf:trouble` for these (rate limited), so the server's accounting sees them.
- ICE restart is not attempted: the Cloudflare HTTP API has no trickle/ICE-restart exchange we could verify, so a broken connection is rebuilt (new session) instead.
- `cf:join` carries a per-page `cid`; a new join with the same `cid` removes the page's older (ghost) membership at once.
- iOS: a paused `<audio>` / suspended AudioContext is resumed on the health tick, on waking, and on the next tap.
- Voice bar dot (`link`): green ok, amber "ხმა ბრუნდება…", blue p2p ("the room went phone to phone"), red "ხმა გაწყდა" + "თავიდან ცდა".

## The microphone at a speaker's turn (iPhone)
`getUserMedia` fails without a tap (after a reload, or when the game locked the line at the join). The Bunker / Azazel / Gossip gates open the
speaker's mic at his turn by a server event, so it could fail — and the gate had remembered "off", so it never tried again: a silent speaker, no hint.
Now: a mic that should be on but could not open is `micNeedsTap` (counts as ON for the gates); the voice bar shows a big pulsing
"🎙 შენი ჯერია — დააჭირე მიკროფონის ჩასართავად" (and an app-wide copy for screens with no bar); the **first tap anywhere** opens it, or — while the game has
the line locked — takes the microphone and keeps it closed, so the unlock at the turn needs no gesture. A refused tap (permission) stops the pulsing. Pure rules: `client/src/lib/micTurn.ts`.
The live microphone is also handed over when a room moves cf ↔ p2p (the move is not a tap), and the camera is taken inside the tap before the room moves.

## Manual test checklist for a phone test (2–3 phones, different networks if possible)
1. Set the variables, restart. `/livekit/status?v=2` → `"mode":"cfsfu"`. Admin → 🎙 ხმა is empty.
2. Phones A, B, C join the same game room. Each speaks, the others hear. The tab shows the room as **SFU**, 3 members.
3. Mute/unmute on A: no reconnect. Voice mask on A: others hear it and see the badge.
4. Lock a speaker with the game (Bunker turn / Azazel night): the others' bars stay green, no "reconnecting" every few seconds.
5. iPhone: reload the page in the middle of a Bunker game and do not touch the screen; when it is your turn the pulsing button appears; one tap and you are heard.
6. Turn a camera on (mafia video): ALL phones go p2p together (blue dot), the tab shows reason `camera`. No phone is left alone.
7. Force a failure: wrong `CF_SFU_APP_SECRET` → all phones end up p2p **together** (tab: reason `trouble:join-api`, breaker open); fix and restart → back on the SFU.
8. Restart the server with phones in a room: all come back, together (0–2 s jitter), on the SFU.
9. A spectator joins while Cloudflare is down: it shows "reconnecting" and does NOT go p2p alone; when Cloudflare is back it joins and hears.
10. UDP-blocked network (hotel / office Wi-Fi) or `voice.forceRelay`: the phone joins the SFU through TURN. A phone of an old cached build in the room: the room moves to p2p, it follows within ~30 s.
11. Check a phone does not overheat in a room of 8–10 (the point of this).

## Tests
* `cd server && npx tsx --test src/voiceRoomMode.test.ts src/voiceRoomMode.sio.test.ts src/services/cfSfuService.test.ts src/cfSfuVoice.test.ts` —
  registry thresholds, sticky move, cleanup, breaker, gates, auth, broadcasts to both registries, Cloudflare retries (stubbed fetch), queue,
  a real Socket.IO scenario (A, B, C on the SFU, B's push refused ⇒ all follow, late D gets p2p).
* `client/src/lib/{voiceTransport,micTurn,cfSfuHelpers}.test.ts` — pure rules (transport pick, epochs, ICE list, mic-turn scenarios, recovery).
* Browser E2E (Playwright + real WebRTC) lived outside the repo: default p2p audio; cfsfu with a Cloudflare that answers 500; the SFU path against a
  **simulated** Cloudflare (a headless-Chromium "brain" doing the SDP/forwarding; the API shapes are inferred from this code, NOT from Cloudflare);
  the old v816 client in the same rooms; Bunker with an iPhone-like "no getUserMedia without a tap".
  **Not proven without the real thing:** Cloudflare's actual error shapes, limits and session expiry, real TURN relaying, real iOS/Android audio
  stacks and background behaviour.
