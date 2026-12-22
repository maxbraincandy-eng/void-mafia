# Table entry: one way into every table game

`client/src/components/ui/tableEntry/` is the shared entry and lobby experience first built for Alias. A game adopts it
with one adapter object; the flow, the states and the pure rules are not copied per game.

| File | What |
| --- | --- |
| `entryLogic.ts` (+ `.test.ts`) | pure rules: merge lists, status mapping, filters, sort, `roomsToWatch` (the watch list),  create-form defaults/clamp, start rule, Georgian errors. Private rooms are dropped here too. |
| `TableEntry.tsx` | entry modal (play / watch), room browser (filter chips, create button, cards, preview-before-join, join by code), watch browser (every public open room: lobbies AND running games), create screen (+ private switch), skeleton/empty/error states |
| `TableWaitingRoom.tsx` | lobby: copyable code, invite, capacity bar, settings chips, players as list / numbered seats / teams, owner-only start with the reason when blocked |
| `ui.tsx` | cards, badges (state, private), capacity bar, icons; accent comes from the adapter (`EntryTheme`) |
| `adapter.ts` | the types below |

Seat offers for a watcher ("take a seat") stay in `lib/tableSeat.ts` + `TakeSeatBar` (tableUi); the top-bar emoji/chat/end
slots are `TableDock`. A game that shows `seatsFree` in its state gets the bar by calling `seatOffer(...)`.

## Adopting it in a game

1. Adapter (`<game>Entry.tsx`) and the launcher: `custom: ({ onDone, onRecord }) => <TableEntry adapter={x} .../>` in `GamesTab`
   (see `alias/AliasEntry.tsx`, `lies/liesEntry.tsx`).
2. Lobby: replace the game's lobby block with `<TableWaitingRoom ... />` (see `alias/AliasWaitingRoom.tsx`, the lobby in `LiesGame.tsx`).
3. Server: nothing, as long as the game answers `<prefix>:list`, `:create`, `:join`, `:spectate`, `:watch_list` (tableKit /
   `registerTableExtras`). Lies needed two additive fields (`rounds` in the list item, `seatsFree` in the state).

### Adapter fields (`TableEntryAdapter<R, W>`)

| Field | Meaning |
| --- | --- |
| `prefix` | socket prefix and test-id prefix (`lies` -> `lies-room-card`, `lies-start`, ...) |
| `name`, `accent`, `accent2?` | Georgian name in the copy; the game's colour (every tint derives from it) |
| `store` | the game's zustand store, shape `EntryStoreState`: `matchList`, `watchList`, `error`, `isLoading`, `fetchList`, `fetchWatchList`, `createMatch(nick, opts)`, `joinMatch(code, nick)`, `spectateMatch(code, nick) -> boolean`, `clearError` |
| `roomChips(room)` | settings summary on cards/preview: `{ icon?, label, detail? }`; players x/y, status, owner, code, spectators and the private badge are drawn by the shell from the list item (`id, code, hostName, playerCount, maxPlayers, status, isPrivate?, spectatorCount`) |
| `createFields` | the create form: `choice` (numbers as chips), `stepper`, `segmented`, `toggle`; `key` is the option name of `<prefix>:create`; values are clamped by `buildCreateOptions`. Only what the engine takes. The private switch is always added (`withPrivacy`). |
| `status?` | `{ isLobby, isLive }` when the game's status words differ (default: `waiting` is the lobby, other unfinished = live) |
| `accept?` | hide rooms (Alias hides the vor pack) |
| `filters?` | subset of `waiting / playing / full` |
| `canWatch?` | `false` for a game without `:spectate` (hides the watch card and buttons) |
| `texts?`, `codeLength?` | copy overrides, code box length |

`TableWaitingRoom` props: `prefix, accent, layout: 'none' | 'seats' | 'teams', teams?, code, hostId, myUserId, maxPlayers, players (WaitPlayer: team?/seat?), chips, rule: { minPlayers, minPerTeam? }`,
`amSpectator, isHost, onPick, onStart, onSwitchTeam?`, slots `intro, hostExtras, belowPlayers, rowExtra`.

There is no quick join (removed on purpose): a person joins from the list or by code, creates a room, or watches.

Watching: the watch browser lists every public open room — a lobby (ლოდინი) and a running game (თამაშშია) — with players x/y and the
audience; only finished and private rooms are left out. A spectator may enter a lobby (the server's `:spectate` allows it in
every game that has it; the watcher gets the take-a-seat bar when a seat is free). A game without `:watch_list` (UNO) shows
the rooms of its play list there (`watchableRooms`). Private rooms are never in any list.

### Inside a game's own shell (one header only)

A game whose entry sits in its own full-screen frame (voice games via `VgEntryScreen`, Yavela, Toko, Ice, Ballistix, Mafia Night,
Sensei co-op) must not show the entry's own title + back button on top of the frame's. It calls
`const eh = useEntryHost({ title, sub }, onExit)`, draws its frame with `eh.title / eh.sub / eh.onBack` and gives the entry
`host={eh.host}`: the entry then draws no header, the frame shows the title of the current step, and the frame's back button goes one
step back inside the entry first (watch/browse -> entry, create/preview -> browse) and leaves the game only from the root.
Entries in the hub's launcher sheet keep their own step header (the sheet shows the game, the step header the screen).

Hub 'ახლა ცოცხალია': tiles come from `games:live` (people in `<prefix>:*` socket rooms, so a lobby with its host counts);
`open` = public rooms still gathering players (taken from each game's public `<prefix>:list_update`), shown as 'ღია ოთახი · N'.

## Engine settings per game (what `createFields` may offer) and step-2 feasibility

Legend: ok = adapter only; srv = needs a small server tweak; no = unsuitable.
Match-family stores (`createMatch / joinMatch / matchList`) fit directly. Room-family stores (`createRoom / joinRoom` returning
boolean, list called `list`) need a 10-line store facade with the `EntryStoreState` shape (no server change).

| Game | Engine settings | Layout | Step 2 |
| --- | --- | --- | --- |
| Alias | players 2-12, target score, round seconds | teams | done |
| Lies | players 3-12, rounds 1-12 | seats | done |
| Spyfall | players, rounds, discuss seconds | seats | ok |
| Draw | rounds, draw seconds | seats | ok |
| Codenames | none | teams | ok (watch ok) |
| WWW (ჩგკ) | none | seats | ok |
| UNO | max players 2-10 | seats | srv: no `uno:watch_list` (has `spectate`); `canWatch:false` works until added |
| Blackout | max players (hub sends 8) | seats | srv: no spectate/watch_list; `canWatch:false`; list item lacks nothing else |
| Joker | mode, khishti penalty | seats | srv: no spectate/watch; settings are a segmented + choice |
| Checkers | none (2 players) | none | srv: no spectate/watch; tiny value, `canWatch:false` |
| Ludo | players 2-4 | seats | srv: no spectate/watch |
| Sxva mafia | max seats | seats | srv: no spectate/watch; store is match-family |
| Auction, Bunker, Gallery, Gossip, Guess, Last-word (lk), One, Telephone, Trust, Yavela | none (nickname only) | seats | ok via room-family facade (all have spectate + watch_list) |
| Ballistix (bx) | mode, target, arena | seats | ok via facade |
| Ice | mode | seats | ok via facade |
| Toko / Derby | duel toggle | seats | ok via facade |
| Sensei co-op | level | seats | ok via facade (own watch_list) |
| Mafia night (mfn) | none | seats | ok via facade; hidden by flag |
| Poker | blinds, buy-in, seats (own `createTable`, `tables` list, no watch) | seats | no: different table model; keep its launcher |
| Main mafia (gameStore) | large host settings | seats | no: own lobby with roles/voice setup |
| Watch party | own model | none | no: not a table game |
| Single-player / canvas (skittles, deathrun, derby run, merge, ...) | n/a | n/a | no |
