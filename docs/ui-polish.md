# UI polish: audit and design foundation (Phase 1)

Goal: every game and the hub look uniformly professional while keeping the dark, game-like style and each game's
own art and colour. Phase 1 = audit + reusable kit + applied to the shared table pieces and the hub chrome.
Later phases move individual games onto the kit.

## 1. Audit (390x844, spot checks at 320; screenshots: scratchpad `polish/audit`)

Measured on the hub, each game's launcher, "play" step and create step (62 screens, visible controls only):
**381 controls under 44 px, 488 text nodes under 11 px**. Worst on tap size: Alias/Vor (30 each), Joker 26, Spyfall 24,
Codenames 23, Lies/WWW/Draw/Poker 21-22. Hub tiles themselves were already fine (no control under 44 px).

Ranked by how visible they are:

1. **Room list rows (hub launcher, 14 near-copies)**: 26 px "join" buttons, 12 px mono text, room code at 25 % white
   (unreadable), every game's row slightly different. -> `RoomRow` + `Button size=sm` (fixed in hub).
2. **Emoji used as UI icons** all over the shared table kit and in games: lock/globe, chat, send, close, mute, back,
   bot, eye, "end game", "return to lobby", kick/report/profile in the player menu. They render differently per OS
   and sit off-baseline. -> `Icon` set (fixed in shared kit; games still have many).
3. **Different modal/sheet recipes** (at least 6): `absolute inset-0` overlays inside the game (clipped, no scroll
   lock, no Escape, no focus handling), `fixed z-[760]`, `z-[520]`, framer-motion sheets. Privacy, watchers, player
   menu, terminate-confirm, invite and the launcher each had their own. -> kit `Modal` / `BottomSheet` (fixed for
   those six; others remain).
4. **Tap targets 30-36 px** on the chat/emoji/privacy/eye chips in table top bars, bot remove, chat send/close (40 px),
   "mute" in chat lines (12 px glyph). -> `vmk-hit` expands the hit area to 44 px without moving the layout.
5. **Tiny and low-contrast text**: 9-11 px captions at 20-40 % white (hub tile subtitles, list captions, hints,
   banners). Kit minimum is 11 px for overlines and 12 px for hints, `--vm-text-3` or lighter.
6. **Back / close patterns differ**: "‹ უკან" text link, round 32 px "‹", "✕" in a 28 px ring, "დახ." text button.
   -> `TopBar` (44 px back) and `IconButton` close.
7. **Two toggle styles, two input styles, two chip styles**: hand-drawn 38x22 switches, 40 px bordered inputs at
   14 px (iOS zooms below 16 px), 24 px chips. -> `Toggle`, `Input`/`CodeInput` (16 px, 48 px), `Chip`.
8. **English strings in a Georgian UI**: the game-invite overlay said "Game Invite / Reject / Accept". Fixed.
9. **Empty / loading / error states are ad hoc**: bare gray text lines, three different skeleton looks, raw error
   strings shown to players. -> `EmptyState`, `ErrorState` (+ `friendlyError`), `Skeleton`/`SkeletonRow`.
10. **Safe-area and keyboard**: bottom chat bar is `fixed` with `env(safe-area-inset-bottom)` but several inputs under
    16 px (zoom on iOS) and overlays do not follow the visual viewport; kit overlays do.
11. **320 px layout**: UNO lobby (`uno-320-2step.png`) renders its room code as a vertical column of single letters and
    the logo overlaps the status dot; Alias create step needs inner scroll (fine) but chips wrap to 3 lines.
    No horizontal page overflow was found in any game at 320 (all `overflowX 0`).
12. **Floating elements over inputs**: fixed bottom chat/emoji bar and the red "დასრულება" pill vs. in-game inputs.
    Fixed: every room has ONE top-left menu button (`DoorButton` -> `ExitMenu` in `ui/RoomDoor.tsx`: home, watchers list,
    privacy, return to lobby, end game (host), leave) and `TableDock` draws 😊 / 💬 into the `DockSlot` that the shared
    `WatchBadge` puts at the right of every room header (`store/roomChrome.ts` links dock, eye and slot). The bottom
    cluster only remains as a fallback for a screen that has no slot.

### Per game (top finding first)

| Game | Findings |
| --- | --- |
| Alias / Vor | 30 small controls; launcher uses its own card style; create-step chip groups 36 px; vor art is strong, keep |
| WWW | launcher OK; room rows copy-pasted; 17 tiny text nodes |
| Lies, Draw, Codenames, Spyfall | identical create sheet, 21-24 small controls, row buttons 26 px; per-game gradient is the only identity (keep) |
| Bunker, Azazel, Gossip | full-screen art launcher is great; "rooms" step has 30 px back button and 11 px sub-header; play/watch cards good |
| Uno, Joker, Checkers, Poker | old lobbies from before the kit: 26/21/16 small controls; UNO 320 px column bug; poker 26 tiny-text nodes |
| Blackout, Who-said | blackout lobby tiny code row; who-said lobby has 10 px help text and "ახალი ოთახი" 36 px button |
| Auction, Trust, Telephone, Guess, Gallery | share one structure (rooms step with 34 px back), art good; code chips and bot buttons < 44 px |
| Ludo, Ballistix, Polar, Toko | game-ish art, tiny sub-labels, 8-11 small controls, "leaderboard" secondary buttons 36 px |
| Skittles, Sensei, Yavela | single-player style launchers; fine on tap size, 9-10 px text under the art |
| Watch party | launcher reached by a different tile style; not in the shared table kit |
| Deathrun, Derby | not reachable from the hub tile list in this audit (canvas games); only the shared dock applies |

## 2. The foundation

Builds on the existing token system (`design/tokens.ts` `T`, three themes in `ThemeProvider`, `check-tokens.mjs`).
Nothing existing was removed or restyled globally; the kit is opt-in.

| File | What |
| --- | --- |
| `client/src/styles/uiTokens.ts` | `UI` (touch 44, control heights, z-layers, type roles, ms), pure helpers `tint`, `stepValue`, `groupNav`, `clampPct`, `friendlyError` (+ `uiTokens.test.ts`) |
| `client/src/styles/kit.css` | `.vmk-*` classes and `--ui-*` variables, scoped to `.vmk` / `.vm-ui`. Uses `--vm-*` theme vars, so all 3 themes work. `prefers-reduced-motion`, focus ring, safe-area built in |
| `client/src/components/ui/kit/` | the primitives (below), `icons.tsx` (40 line icons, 24 px grid, 1.75 stroke), `hooks.ts` |
| `kit/KitShowcase.tsx` | dev only: open `/?uikit` (stripped from production builds) |

Primitives (`import { ... } from '@/components/ui/kit'`):
`Button` (primary / tonal / secondary / ghost / danger, sm md lg, `loading`, `icon`, `block`, `accent`), `IconButton`
(`label` required), `Card` (flat / elevated / glow), `RoomRow`, `Chip`, `FilterChips`, `Badge`, `StatusPill`, `Modal`,
`BottomSheet` (portal, scroll lock, Escape, focus trap and restore, safe-area, follows the on-screen keyboard,
swallows touch events so tab-swipe handlers behind it do not fire), `TopBar`, `SegmentedControl`, `Toggle`,
`NumberStepper`, `Field` + `Input` + `CodeInput` (label, hint, error, aria wiring, 16 px text), `Skeleton`,
`SkeletonRow`, `EmptyState`, `ErrorState`, `Toast`, `ProgressBar`, `Avatar` (+ presence), `Icon`.

### How a game adopts it
1. Pass the game colour once: `<Button accent={ACCENT}>`, `<Modal accent={ACCENT}>`. Every tint (soft fill, border,
   focus ring, gradient) derives from it; the game's art stays as is.
2. Swap a hand-rolled piece for the primitive of the same job, one screen at a time (lobby first):
   back/close -> `TopBar` / `IconButton`; "create" / "join" -> `Button` + `CodeInput`; overlays -> `Modal` /
   `BottomSheet`; rows in lists -> `RoomRow`; empty/error -> `EmptyState` / `ErrorState`; emoji UI glyphs -> `Icon`.
3. Keep `data-testid`s and Georgian copy; run the game's Playwright script.
4. Rules: no new control under 44 px to the finger (use `vmk-hit` on small visuals), body text >= 12 px, hints
   >= 11 px, inputs 16 px, one radius family (8 / 12 / 16 / 20), colours only from `T` / `--vm-*` / the game accent.

## 3. Applied in Phase 1
- **Hub (`GamesTab`)**: launcher is a kit `Modal` (was a hand-built framer overlay); create / join-by-code use
  `Button` + `CodeInput` (48 px, 16 px); all 14 room rows are `RoomRow` + one 44 px action (status pills, players icon,
  readable code); numeric pickers are `Chip`; search field uses line icons and a 44 px clear; tile captions 10 -> 11 px.
- **Shared table kit**: `PrivateToggle` / `PrivacyChip` (+ its sheet), `TableDock` (chat/emoji chips live in the top bar, end / return / privacy are rows of the room menu, 44 px chat inputs, terminate-confirm is a `Modal`, emoji glyphs -> icons), `WatchersSheet`,
  `SpectatorBanner` / `TakeSeatBar`, `TableToasts`, `TableNotice` (host-removed), `PlayerMenu`, `TableWatchRow`,
  bot add / remove / line, and `GameInviteOverlay` (now Georgian, kit buttons).
- Added `data-testid`s: `invite-accept`, `invite-reject`, `watchers-sheet`, `player-menu`.

## 4. Suggested Phase 2 split
1. Card tables A (Alias/Vor, WWW, Lies, Draw, Codenames, Spyfall, Blackout): lobby + results, ~1 day.
2. Card tables B (Uno, Joker, Poker, Checkers, Ludo): lobbies, UNO 320 bug, ~1.5 days.
3. Voice party games (Bunker, Azazel, Gossip, Who-said, Guess-the-player, Trust, Auction): rooms step + lobby, ~1.5 days.
4. Draw/creative (Gallery, Broken phone) and arcade (Ballistix, Polar, Derby, Skittles, Sensei, Yavela): launchers, ~1.5 days.
5. Hub second pass + watch party + results screens + empty/error states everywhere, ~1 day.
