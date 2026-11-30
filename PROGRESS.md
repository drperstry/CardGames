# Majlis Cards — Progress & To-Do

This file is the single source of truth for what is done and what comes next.
Every development run (manual or scheduled every 3 hours) must:
1. Read this file and `README.md` first (and `docs/rules/<game>.md` for the game you touch).
2. Pick the highest-priority unchecked items, finish them completely with tests.
3. Run `npm run typecheck && npm run lint && npm test` — all green.
4. If you touched UI, bundle it: `npx expo export --platform android` (and optionally web + Playwright screenshots to eyeball the result).
5. Update this file: tick items with the date, add a changelog entry, re-prioritize, list known issues.
6. Commit and push to `claude/card-games-multiplayer-ployuo` only.

Legend: `[x]` done · `[~]` partial · `[ ]` not started · **P0** highest priority

---

## Roadmap

### Foundation
- [x] Expo SDK 58 + TypeScript + Expo Router (`src/app`), iOS/Android config & permissions — 2026-11-23
- [x] Seeded RNG, card model, generic `GameEngine` interface (`src/engine`) — 2026-11-23
- [x] Jest (plain Node, babel-preset-expo) for engine + networking — 2026-11-23
- [x] GitHub Actions CI: typecheck + tests — 2026-11-23
- [x] Web target (react-native-web) for quick visual checks — 2026-11-23
- [x] ESLint 9 flat config (`eslint-config-expo`) in CI and the run checklist — 2026-11-23
- [x] Persisted settings: name, language, relay URL, Baloot house rules (`expo-sqlite/kv-store`, localStorage on web) — 2026-11-23
- [x] Setup guide (`docs/SETUP.md`) and deployment guide (`docs/DEPLOYMENT.md`) — 2026-11-23
- [x] EAS build profiles (`eas.json`: development / preview APK / production), `expo-dev-client`, `EXPO_PUBLIC_RELAY_URL` — 2026-11-23
- [x] Sound effects (expo-audio): deal, card, trick sweep, your-turn chime, round end — synthesized in-repo, toggle on home screen; mic/background audio permissions disabled — 2026-11-23 (volume/feel still to be checked on a device)

### Games
- [x] **Baloot (Saudi)** engine — 2026-11-23 (see `docs/rules/baloot.md`)
  - [x] Deal 3+2, buyer card, 3/2 completion, anticlockwise, dealer rotates right
  - [x] Bidding: Hokum / Sun / Ashkal / pass, overcall lap, round 2 suits, redeal
  - [x] Double / Three / Four / Qahwa, locked play, Sun 100-rule
  - [x] Play obligations (follow, trump, over-trump, third-hand Ekka rule)
  - [x] Projects Sira/50/100/400 + comparison; Baloot incl. swallow rule
  - [x] Scoring: pagat rounding & tie-breaks, Khasara, Kaboot, ×multipliers, 152, Qahwa win
  - [x] Real-table cheating & catching (any card playable, secret violation log, accuse naming who / which card / which cheat type during play or on the summary, exact match = catch = catching team takes the round, false accusation = accused team takes it; bots catch only on visible proof) — 2026-11-23
  - [x] House-rule toggles in the lobby: real-table mode, doubling, buyer leads first — 2026-11-23
  - [ ] P2 More house rules: Ashkal in round 2 (Riyadh), Kawesh redeal, 3rd bidding round on an Ace (first lead: dealer-right vs buyer; Ashkal in round 2 (Riyadh); Kawesh redeal; 3rd round on Ace)
  - [x] "Sawa" (claim remaining tricks) + "Ekka" call — 2026-11-29: on lead from trick 2; checked against the real hands (claimer must win every trick vs any defence, partner cooperates, locked doubles respected); good claim plays out & scores normally (Kaboot possible), wrong claim = round to the opponents Khasara-style; bots claim only when certain; confirm sheet showing the hand, summary banner, "Ekka!" toast. 14 tests. See docs/rules/baloot.md § Sawa
  - [ ] P2 Owner to confirm the wrong-Sawa penalty (we use "round to opponents"; one source lets opponents choose to play on instead)
  - [ ] P2 Let the declaring player choose which projects to declare (currently best combination auto-picked)
  - [x] Timeline of the round (who bid what) + full match score sheet ("النشرة") — 2026-11-29: per-round buyer/contract/×/marks (💥 Kaboot, ✖ Khasara, ✋ Sawa, 🚨 cheat), points + running totals, tap a round for its bid timeline; opens from the score bar or the summary. Own bid shown by the hand during bidding
- [x] **Tarneeb** (Levant) — 2026-11-23 (see `docs/rules/tarneeb.md`): 7–13 auction with permanent passes, declarer names trump and leads, follow-suit play, pagat/Jawaker scoring (Kaboot 16, 13-bid ±26/−16), target 31/41/51/61, house rules (dealer must bid, double on failed 13), heuristic bot, table UI. 21 tests.
  - [x] Egyptian variant (suit bids ♣<♦<♥<♠<NT, passing not final, double ×2, redouble ×4 house rule), Lebanese one-bid auction, No trump for the declarer, pagat throw-ins (worthless hand / 10+ of a suit) — 2026-11-30: lobby variant & auction pickers + toggles, two-step bid pad (tricks → denomination), double/redouble buttons, contract pill with NT/×2, throw-in note & notice; bot bids suits/NT, doubles, throws in. 24 tests. See docs/rules/tarneeb.md § Variants
  - [ ] P2 Owner to choose: Jawaker "Tarneeb Masrawy" (different suit order, Dakak) as an option? NT scoring? — docs/rules/tarneeb.md § Open questions
  - [ ] P2 Tarneeb score sheet (per-hand history exists)
  - [ ] P2 Real-table cheating mode (revokes) shared with Baloot
  - [ ] P2 Smarter bot: card counting, partner-aware bidding
- [x] **Trix (Kingdoms)** — 2026-11-23 (see `docs/rules/trix.md`): 7♥ owner starts, 4 kingdoms × 5 contracts, King of Hearts / Queens / Diamonds / Collections / Trix layout, exposing (doubling) with exact pagat scoring, early deal end, partners variant, heart-lead restriction, bot, table UI with layout view. 16 tests incl. zero-sum 20-deal games.
  - [x] Trix Complex (Jawaker: kingdom = Complex + Trix, all penalties at once, −500 vs +500), throw-in on four 2s and forced penalty discard (pagat) as house rules — 2026-11-30: settings toggles, contract picker shows the kingdom's contracts, penalty legend in the top bar, throw-in prompt + "threw in" notice, bot picks Complex vs Trix by how good this hand is relative to an average hand. 19 tests
  - [ ] P2 Owner to confirm Complex scoring details (Q♦ counts −35, trick penalty stacks) — see docs/rules/trix.md § Open questions
  - [ ] P3 pagat's "combine two or more contracts" Complex; Trix score sheet (per-deal history exists in the engine)
- [x] **400 (أربعمية)** (Lebanon/Syria) — 2026-11-29 (see `docs/rules/fourhundred.md`): hearts always trump, one round of individual bids 2–13 (no passing, dealer last), total ≥ 11 or throw-in and the deal passes right, rising minimum bid at 30/40/50, per-player scoring table (Jawaker default; pagat Lebanese table incl. 13 = game as house rule; 5/6 at face value on 30+), win at 41/44 with a positive partner, both-qualify tie-break. Bot (individual trick estimate, dealer saves the deal when close, protects partner's tricks). Table UI with bid pad showing each bid's points, live won/bid bubbles, redeal notice, per-player score sheet. 31 tests.
  - [ ] P1 Owner to confirm the open questions in `docs/rules/fourhundred.md` (10–13 values, rising total)
  - [ ] P2 Syrian 41 base table (bids from 1, 7+ doubled); no-court-card redeal; claim remaining tricks
- [x] **Basra (باصرة)** — 2026-11-29 (see `docs/rules/basra.md`): 4 players in partnerships; deal 4+4 floor with jacks/7♦ buried, three hands per deal; match & sum captures (largest set auto-taken, ties by points), jack sweeps, 7♦ komi sweeps with basra on ≤ 10, basra 10, last cards to last capturer, 30 for 27+ cards with 26–26 carry-over, J/A 1 · 2♣ 2 · 10♦ 3, first to 101 (higher wins on a double finish). House rules: target 101/121, komi on/off, jack-on-lone-jack double basra. Bot tracks unseen cards and avoids leaving basra chances (wins 190/200 vs. a naive player). Table UI: floor with capture preview highlighting, capture sweep toward the capturer, BASRA banner + haptic, team piles/basra stars, pack count, per-deal score sheet. 34 tests.
  - [x] 2-player Basra (head to head; Jawaker's only form, pagat "two or four players") — 2026-11-30: "Players" option (4 teams / 2 head to head), 4 cards each → six hands per deal, same scoring; table shows the opponent across with You/Opponent chips and summary columns; winner by name. 7 tests
  - [ ] P2 3-player Basra (no source says how the majority works with three piles — docs/rules/basra.md § open questions); Lebanese scoring table as a house rule
  - [ ] P3 Let the player choose between different capture sets when it matters
- [x] **Spades (سبيدز)** — 2026-11-29 (see `docs/rules/spades.md`; pagat + Bicycle agree on the core game): clockwise deal/bid/play, bids 1–13 or Nil, spades can't be led until broken, 10/trick + 1/bag, set −10/trick, Nil ±100 (failed Nil's tricks are bags, don't help partner), 10 bags −100 with carry-over, 500 target (300/200), both over → higher wins, tie plays on. House rules: target, Nil on/off, bag penalty on/off. Bot: tuned trick estimate, Nil bids, covers a Nil partner, attacks an opponent's Nil, ducks to avoid bags, tries to set. Table UI with bid pad (Nil + points), team bid/tricks line, spades-broken note, bags 🎒 in the score chips, per-team deal breakdown. 28 tests.
  - [x] Blind Nil (pagat; house rule, off by default) — 2026-11-29: side 100+ behind keeps cards face down until it bids Blind Nil (±200) or looks; no Blind Double Nil; 2-card exchange with partner (partners-only visibility, ★ marks); bot gambles only when 200+ behind. 6 tests
  - [ ] P2 Optional −200 loss, 10-for-200 / Boston; Blind Nil sub-variants (50/100 values, no exchange)
  - [ ] P2 Bot card tracking (reuse the Baloot tracker idea)
- [x] **Hearts (هارتس)** — 2026-11-29 (see `docs/rules/hearts.md`; pagat + Bicycle): clockwise deal/play, simultaneous 3-card pass left/right/across/keep, 2♣ leads, hearts can't be led until broken, hearts 1 · Q♠ 13, shooting the moon, to 100 and lowest wins (tie for lowest plays on). House rules where the sources differ: no points on the first trick (on), Q♠ breaks hearts (off), moon = others +26 / shooter −26, target 100/50. Bot passes dangerous spades/high hearts/short suits, ducks, dumps the queen, stops moon shots (1.8 pts/hand vs 7.6–10.6 for random players). Table UI with pass picker, ★ received cards, points-taken bubbles, moon banner, per-hand score sheet. 30 tests.
  - [x] Shooter's choice moon rule (pagat) — 2026-11-29: `moonChoice` phase after the last trick; bot picks the winning / safest option. 4 tests
  - [ ] P2 Omnibus J♦ −10; Black Maria / partnership variants
  - [ ] P2 Bot card tracking (voids, who can still take the queen)
- [ ] **Leekha (ليخة)** — ON HOLD for rules: only Jawaker documents it and contradicts itself (teams vs individual, who wins at 101); see `docs/research/leekha.md` for a proposal (thin variant of the Hearts engine) the owner should confirm
- [ ] **Estimation** — BLOCKED on rules: sources conflict on core rules; see `docs/research/estimation.md` for a proposal the owner should confirm
- [ ] **Kout Bo 4 / Bo 6** — rules partly unclear (joker leads); see `docs/research/kout.md`. Bo 6 also needs a 6-seat table layout: King of Hearts, Queens, Diamonds, Slaps (Ltoosh), Trix; complex variant
- [x] **Hand (هاند)** (rummy, Levant/Gulf) — 2026-11-30 (see `docs/rules/hand.md`; pagat main rules, Jawaker Saudi differences as house rules, all also listed by pagat as variations): 106 cards with per-copy ids, 14 each + 15 to the dealer's right who opens with a discard, indicator card (suit aces wild / jokers as natural aces; ace indicator → jokers wild; joker indicator buried), runs & groups with one wild per meld, 51 opening (61/71/91, rising opening), taking the discard only into a new meld (atomic `take`), lay-offs, wild exchanges (incl. two-plus-wild groups), keep-a-card & no going out on the first turn, going out in one turn below 51, exhausted stock = no score, −30 / −60 full hand ×2, unopened 100/200, worst-of-round deals next with pagat tie rule, 7 (or 5) rounds, lowest wins, ties play on. Bot: exact meld partition over subsets (bitmask DP), takes discards only when they meld, opens ASAP, swaps wilds, lays off, discards the least connected card. Table UI: opponents strip, meld area on the felt (tap a meld to lay off / exchange, fitting melds glow), stock/discard/indicator with wild legend, staging bar for openings (value vs. needed), take mode, sort by suit/rank, joker face + ★ wild badge, event ticker, round result with leftover cards and score sheet. 31 tests.
  - [ ] P1 Owner to answer the open questions in `docs/rules/hand.md` (Jawaker Saudi scoring wording, both jokers in one meld, rising opening scope)
  - [x] 2 and 3 players (pagat: "2, 3 or 4 players playing as individuals", no rule changes) — 2026-11-30: "Players" option above the rule-set presets; opponents strip and score sheet size to the table. 8 tests
  - [ ] P2 Partnership Hand (pagat); optional four-pairs redeal; unopened lay-off-out below 51; Egyptian full-hand bonuses
  - [ ] P2 Smarter Hand bot: hold back melds for a full hand, avoid feeding the next player, track discards
- [x] **Shayeb (الشايب)** (Arab Old Maid) — 2026-11-30 (see `docs/rules/shayeb.md`; Jawaker "El Shayeb" + pagat Old Maid / Turkish Papaz Kaçtı agree on the core game): 49 cards (K♠ K♦ K♣ out, K♥ = the Shayeb), deal one at a time from the dealer's right (13/12/12/12), opening pair throw (simultaneous phase; each player throws or keeps, house rule auto pairs), draw one face-down card **by position** from the previous player still holding cards, throw or keep pairs, out = safe, last holder of K♥ loses. Players arrange their own fan (swap two cards / shuffle) at any time — a new engine `isSideAction` hook keeps these from restarting anyone's turn clock (no stalling); drawn cards go to a random place in your fan. Scoring: Jawaker placement 300/150/75/25 over 3/5/7 rounds (default 5) or pagat penalty points to 3/5/7. Bot throws pairs, draws blind. Table UI: the giver's face-down fan in the middle (tap to lift, tap again to take), flying card, "You took…/…took your…" banner with Shayeb drama (red/green + haptics), pairs pile, pair glow and 👴 on K♥ in your fan, medals/scores on seats, round summary with 🥇🥈🥉👴. 28 tests (27 engine + 1 session)
  - [ ] P2 Owner to answer `docs/rules/shayeb.md` § Open questions (who deals next, top-score ties, 2–3 players)
  - [ ] P3 Shayeb for 2–3 players (pagat: any number) once scoring is decided
- [ ] P2 Kout Bo 6
- [ ] P3 Konkan (Arab sources only describe it loosely — needs rules research; pagat has only Mexican Conquian), Solitaire

### Platform
- [x] Game registry (`src/games/registry.ts`) + table view registry (`src/ui/tables.tsx`); generic lobby (`src/ui/GameLobby.tsx`) and `/table` route — adding a game = engine + bot + table view + 2 registry lines — 2026-11-23
- [x] Shared table pieces (`src/ui/table/shared.tsx`): seat badges, trick area, lingering last trick, score chips — 2026-11-23
- [x] Variable player counts — 2026-11-30: `GameDef.seatsFor(config)` sizes the host's table from the match rules (`seatsFor()` helper; a full table turns extra joiners away), `GameDef.teamsFor(config)` / `hasTeams()` decides the waiting room's Us/Them tags (fixes Hearts and Hand showing team tags). Used by Basra (2/4) and Hand (2/3/4). 2 session tests

### Multiplayer
- [x] Host-authoritative `HostSession`: seats, reconnect tokens, bots fill open/disconnected seats, per-seat views — 2026-11-23
- [x] Versioned JSON protocol + input validation (`src/net/protocol.ts`) — 2026-11-23
- [x] Internet relay server (`server/relay.js`, room codes, heartbeat) + client/host transports, integration-tested — 2026-11-23
- [ ] **P0 Local WiFi hosting** (needs device testing: `react-native-tcp-socket` 6.4.3 and `react-native-zeroconf` 0.17.7 don't declare new-architecture support for RN 0.88 — verify in a dev build before adopting, or write an Expo module): phone runs a TCP/WebSocket server (react-native-tcp-socket) and advertises `_majliscards._tcp` via mDNS (react-native-zeroconf); clients discover & join. Needs dev build + config plugin. Reuse `HostSession.attach()` with a socket-backed `Connection`.
- [ ] **P0 Bluetooth**: Android Nearby Connections / iOS Multipeer Connectivity via an Expo native module (or BLE GATT with react-native-ble-plx + peripheral lib). Message framing + MTU chunking.
- [x] Auto-reconnect in `TableClient` (backoff, reclaims seat by token, "Reconnecting…" banner with retry) — 2026-11-23
- [x] Relay hardening: `/healthz`, per-connection rate limits, room cap, graceful shutdown; Dockerfile + fly.toml — 2026-11-23
- [x] Seat picking / team arrangement / kick in the waiting room — 2026-11-29: tap an open seat to move (keeps your reconnect token), host swaps players (⇄) and removes them (✕; mid-game a bot takes over for good); joiners now see the waiting room too. 4 tests
- [x] Turn timer in simultaneous phases: on timeout the host now plays for **every** stalling human at once (was one at a time, restarting the clock); client actions the engine accepts but that don't structurally equal a listed action (a Hearts pass in any card order) are no longer rejected — 2026-11-29. 2 tests
- [ ] P1 Host migration on host disconnect (today the room closes when the host leaves)
- [ ] P1 Actually deploy the relay and put its `wss://` URL in `eas.json` (needs the owner's hosting account)
- [ ] P2 Mixed tables (LAN/BT peers + relay peers on one host), spectators
- [x] Quick chat: preset phrases (Arabic/English) + emoji, bubbles for everyone at the table — 2026-11-23
- [ ] P2 Bots react with emotes (e.g. after a Kaboot or a caught cheat)

### UI / UX
- [x] Home, game picker, Baloot lobby (bots / host / join), host waiting room with room code — 2026-11-23
- [x] Table: oval felt, seat badges w/ turn glow, dealer chip, bid bubbles, buyer card, trick layout, tap-to-select / tap-again-to-play, haptics, project/Baloot toasts, round summary sheet — 2026-11-23
- [x] English + Arabic strings, language toggle — 2026-11-23
- [x] RTL layout when Arabic is active (root `direction`, no restart); seats stay physical, hand fans stay left-to-right — 2026-11-23
- [ ] P1 Card play animation from hand to table and trick collection sweep toward winner (Reanimated shared transitions)
- [x] Online turn timer: host auto-plays the bot move on timeout; countdown pill (setting off/20/30/45/60s) — 2026-11-23
- [x] **Turn timer on every table** (bots too) — 2026-11-26: off/10/15/20/30/45/60 s; shrinking bar under the active seat; big clock above your hand (red + "Hurry!" + haptic in the last 5 s); host announces auto-played moves ("time's up" notice)
- [x] **Match settings sheet** before every bot/hosted game — 2026-11-26: turn timer, bot speed (fast/normal/slow), and the game's rules (Baloot house rules, Tarneeb target & variants, Trix match length 1–4 kingdoms + variants); ⚙️ at the table shows the host's settings to all players (sent in `welcome`)
- [ ] P1 Landscape / tablet layout
- [x] Engine `isSideAction` hook: side actions (e.g. rearranging your own cards) never restart the turn clock — 2026-11-30. 1 session test
- [ ] P2 Home tiles show "2/4" and "2–4" players; consider a player-count filter on the home screen
- [ ] P2 Card back & table themes, large-card accessibility mode, reduced-motion support
- [ ] P2 Custom fonts (e.g. an Arabic display font) and app icon/splash art

- [x] **Visual overhaul** — 2026-11-23: Cairo font (Arabic + Latin) via a weight-aware `Text`; gradient backdrop with suit watermark; springy `GameButton`s; gradient avatars with pulsing turn ring (bots 🤖); wooden-rim felt table; redesigned cards (court-card frames, ace ring, patterned back, selection glow); cards fly in from the player's side; colourful game tiles with floating card hero; lobby headers per game; confetti on wins
- [x] Arabic completeness — 2026-11-23: every UI string translated (incl. "Online", settings, waiting room), bot names localized with Arabic-Indic digits, Gulf card names for screen readers (إكة، شايب، بنت، ولد · سبيت، هاص، ديمن، شيريا)
- [x] Card dealing animation (cards rise into the hand one by one) and finished tricks sweep toward the winner — 2026-11-26 (sweep timing to be checked on a device)
- [ ] P2 Landscape/tablet layout; reduced-motion setting

### AI
- [x] Baloot heuristic bot (bid strength, boss-card leads, feeding partner, cheap wins) — 2026-11-23
- [x] Baloot card tracking (`src/games/baloot/tracker.ts`: voids, outstanding cards/trumps, safe winners vs. players still to act) — 2026-11-29: stops pulling trumps once opponents are out, cashes only un-ruffable winners, leads into partner's void, feeds partner only when safe. +11% points vs. the old bot over 1000 paired deals (old bot kept as level `easy`)
- [x] Shared trick-game tracker (`src/engine/tracker.ts`: outstanding cards, voids, ruff risk, "secure against later opponents", partner-ruff leads) + Tarneeb bot uses it — 2026-11-29: +0.12 ± 0.05 pts/deal vs the old play over 3000 paired deals (old play = level `easy`). Tried on Spades too: no measurable gain (−0.07 ± 0.20), so not adopted there
- [ ] P1 Partner signalling and smarter doubling for Baloot; use the tracker in the 400 / Trix bots and find Spades improvements that actually measure positive (bag avoidance, Nil defence)
- [ ] P2 Expose bot level (easy/normal) in match settings (engine side exists for Baloot)
- [ ] P2 Difficulty levels (easy/normal/hard), Monte-Carlo sampling for hard

---

## Known issues
- Shayeb: checked in the web build at phone size in English and Arabic (opening throw, drawing from a bot, the draw banner, round summary). The swap/shuffle of your own fan, the flying-card animation and the Shayeb red/green banner were only glanced at on web — check them on a device; swapping is tap-two-cards (no drag yet).
- Two-player Basra and 2/3-player Hand were checked in the web build at phone size (Basra: a full deal played to the summary in English and Arabic; Hand: 3-player table and settings). Check on a device, and check a hosted online 2-seat table with a real second phone.
- Two-player Basra score chip says "Rival" (short) because "Opponent" made the chips wrap into two rows at 390 px; the summary uses "Opponent".
- Hand: checked in the web build at phone size (English + Arabic) by playing turns; taking the discard / staging an opening / wild exchange were checked via tests and the client-side validation shares the engine's meld code — check the interactions on a device. With many melds late in a round the felt scrolls; check it reads well on a short phone. The turn clock pill (bottom 262) can sit over the pile row's centre.
- Tarneeb: the throw-in note, a doubled/NT contract pill and the summary title (×2, NT) were checked via tests only; the Egyptian bid pad and the lobby were checked at phone size in English and Arabic. Check on a device.
- Tarneeb Egyptian: bots double rarely (≈1 hand in 300) because bot contracts are conservative; tune if it feels too tame.
- Trix throw-in prompt/notice only checked via tests (a four-2s hand is rare in the web build); check on a device.
- Turn clock pill moved from 214 px to 262 px above the bottom so it sits on the felt rim instead of covering status lines; checked on web for Spades, Hearts, Baloot, Basra at 390×844 — check on a short phone (e.g. 667 px tall) that it doesn't cover the bottom seat area.
- Spades Blind Nil: a human whose turn timer runs out at the face-down prompt is played by the bot logic (Blind Nil only if 200+ behind, otherwise "look"). Hearts moon choice on timeout also uses the bot's choice.
- Hearts moon-choice buttons were only checked via tests + lobby/settings screenshots (reaching a real moon shot in the web build isn't practical); check on a device.
- Hearts' pass is the first simultaneous phase: the timer bar shows on every seat that hasn't passed; check on a device that this reads clearly. The pass picker lifts selected cards; on very narrow phones the 13-card fan overlaps heavily (same as other games).
- Spades is played clockwise (next = seat + 3) while the other games go anticlockwise; the shared table/timer code is direction-agnostic, but check on a device that the deal animation and turn glow read naturally.
- App identifiers in `app.json` (`com.majlis.cards`) and the relay URL in `eas.json` are placeholders — see docs/DEPLOYMENT.md.
- Local WiFi/Bluetooth are not implemented yet; the lobby shows a note. Online play needs `npm run server` reachable from phones (default `ws://localhost:8787` only works on simulators/web).
- Basra capture-sweep and basra-banner timing only checked on web; confirm on a device.
- Failed-Sawa summary lists projects per team in the "Projects" row while the total goes to the winners (same convention as a caught cheat) — could confuse; consider showing them under the winning team.
- Round-summary labels are now centred (natural alignment) instead of hard-left so they read correctly in Arabic; check on a device.
- Web switches are forced LTR (react-native-web's Switch breaks under RTL); native switches follow the platform.
- `jest-expo` / `@react-native/jest-preset` are installed but unused (tests run in plain Node); component tests are future work.

## Changelog
- **2026-11-30 — Run 22 (Shayeb):** Ninth game, Shayeb (الشايب), the Arab Old Maid: rules from Jawaker and pagat (Old Maid, Turkish Papaz Kaçtı) — they agree on the core game, so no hold; both scorings offered (placement 300/150/75/25, penalty points). Real-table touches: you draw blind by position from your neighbour's fan, and you can rearrange or shuffle your own fan at any time; the host session's new side-action hook keeps that from restarting turn clocks. Konkan researched briefly: Arab sources are too thin, left at P3. EN + AR. Checked at phone size in English and Arabic (web), Android bundle exports. 404 tests.
- **2026-11-30 — Run 21 (player counts):** Platform support for games with other player counts: the host sizes the table from the match rules and the waiting room only shows team tags for partnership games (fixed for Hearts and Hand). Two-player Basra — Jawaker describes Basra only as a two-player game, pagat as "two or four" — with six hands per deal and unchanged scoring, You/Opponent labels and the opponent seated across. Hand for 2 or 3 players (pagat). Three-player Basra left as an open question (no source for the majority rule). EN + AR. Checked at phone size in English and Arabic (web, a full 2-player Basra deal played), Android bundle exports. 376 tests.
- **2026-11-30 — Run 20 (Hand):** Eighth game, Hand (هاند) rummy: researched on pagat and Jawaker. pagat's Levant rules are complete and consistent; the Saudi differences (jokers-only wilds, rising opening, low ace 1, 5 rounds) are all pagat-listed variations, so they are house rules with a one-tap "Saudi" preset. The places where Jawaker is unclear are written up as open questions. Engine with 106 distinct cards and atomic take-the-discard, meld/lay-off/exchange validation shared with the UI, pagat scoring and dealer rule; bot with an exact meld search (≈2 ms per decision); new rummy table layout; EN + AR; 31 tests. Checked at phone size in English and Arabic (web), Android bundle exports. 359 tests.
- **2026-11-30 — Run 19 (Tarneeb variants):** Rules from pagat (Jawaker's different Egyptian rules written up as an open question). Egyptian Tarneeb with suit/No-trump bids, non-final passes, double and redouble (pagat's 10♥-doubled example tested exactly); Lebanese one-bid auction; No trump in the classic game; pagat throw-ins. Bot handles all of them. Lobby rule pickers, Egyptian bid pad, NT trump button, ×2/×4 display, throw-in note, EN + AR. Only the rules relevant to the chosen variant are sent to the table. Checked at phone size in English and Arabic (web), Android bundle exports. 328 tests.
- **2026-11-30 — Run 18 (Trix Complex):** Trix Complex variant researched (Jawaker; pagat's same-name variant is different and documented as such): kingdoms of Complex + Trix, 8-deal match, Complex scores K♥/queens/diamonds/tricks together with doubling. pagat house rules: throw-in on four 2s (new `throwIn` phase, redeal keeps the owner), forced penalty discard. Bot handles all three. UI: settings toggles (EN + AR), contract picker from the view, penalty legend, throw-in prompt and notice. Fixed an Arabic bidi problem in the legend (minus signs flipping) by wording it without signs. Checked at phone size in English and Arabic (web), Android bundle exports. 304 tests.
- **2026-11-29 — Run 17 (Blind Nil, moon choice, card-counting Tarneeb):** Leekha researched — sources conflict on core rules, written up in docs/research/leekha.md and put on hold. Shared trick-game card tracker with 6 tests; Tarneeb's bot uses it (small measured gain; Spades tried and rejected for lack of gain). Spades Blind Nil house rule (face-down hand, ±200, 2-card exchange) with UI, EN + AR and 6 tests. Hearts shooter's-choice moon rule with UI and 4 tests. Turn clock no longer covers status text. Checked at phone size in English and Arabic (web), Android bundle exports. 287 tests.
- **2026-11-29 — Run 16 (Hearts):** Seventh game, Hearts: rules checked on pagat and Bicycle (differences made house rules), engine with the app's first simultaneous phase (the pass), bot, 30 tests, table UI with pass picker and score sheet, lobby, home tile, English + Arabic (new `tf()` for `{placeholder}` strings). Host session: timeout plays for all pending humans; order-insensitive action validation via the engine. Checked at phone size in English and Arabic (web), Android bundle exports. 270 tests.
- **2026-11-29 — Run 15 (Spades):** Sixth game, Spades: rules checked on pagat and Bicycle, engine (first clockwise game in the app), bot tuned on 400 self-play deals, 28 tests, table UI, lobby, home tile, house rules, English + Arabic. Checked at phone size in English and Arabic (web), Android bundle exports. 238 tests.
- **2026-11-29 — Run 14 (smarter bot + score sheet):** Baloot bot counts cards (voids, outstanding trumps, safe winners) — +11% points over the old bot on identical deals. Match score sheet (النشرة) with per-round bid timeline; own bid shown during bidding. Fixed every modal rendering LTR in Arabic (new `AppModal`), web switches under RTL, Trix waiting-room team tags. Checked at phone size in English and Arabic (web), Android bundle exports. 210 tests.
- **2026-11-29 — Run 13 (Sawa + waiting room):** Baloot Sawa claim (researched in Arabic sources; exhaustive claim check with memo + node budget, cheap sufficient test first) and Ekka call; bots claim only certain Sawas. Waiting room for host and joiners with seat picking, host swap/kick, protocol `sit`/`started`/`kicked`; loopback close now ordered after in-flight messages. Checked at phone size in English and Arabic (Sawa sheet & summary; two-browser host/guest over the local relay). 203 tests.
- **2026-11-29 — Run 12 (Basra):** Fifth game, Basra: researched (pagat incl. regional variants, Jawaker), engine, card-counting bot, 34 tests, table UI with capture preview / sweep / basra banner, lobby + home tile, house rules, English + Arabic; checked at phone size in both languages. 185 tests.
- **2026-11-29 — Run 11 (400):** Fourth game, 400 (أربعمية): researched (pagat, Jawaker, Wikipedia; conflicts documented as house rules + open questions), engine, bot, 31 tests, table UI, lobby, home tile, house-rule sheet and in-game rules summary, English + Arabic. 151 tests.
- **2026-11-26 — Run 10:** Deal-in animation for hands, trick sweep toward the winner. Scheduled task instructions refreshed (rules-conflict policy, visual checks, native-module caution).
- **2026-11-26 — Run 9 (timer & match settings):** Turn timer for all tables with seat bars, your-turn clock and timeout notice; pre-game match settings sheet (timer, bot speed, rules, Trix match length); in-game ⚙️ rules view for everyone. 120 tests.
- **2026-11-23 — Run 8 (look & feel + Arabic):** Full visual redesign (fonts, gradients, cards, avatars, table, buttons, animations, confetti) and Arabic translation completed across every screen.
- **2026-11-23 — Run 7:** Arabic RTL layout; quick chat & emotes; sound effects; expo-doctor 20/20 (splash plugin, Jest 30); Estimation and Kout researched but on hold for rules decisions (docs/research/).
- **2026-11-23 — Run 6 (Trix + turn timer):** Third game, Trix (Kingdoms), with engine, bot, 16 tests, table UI and house rules. Online turn timer with host auto-play. 116 tests total.
- **2026-11-23 — Run 5 (Tarneeb):** Second game: Tarneeb engine, bot, 21 tests, table UI and lobby with house rules. Refactored to a game registry, generic lobby/table route and shared table components. 98 tests total.
- **2026-11-23 — Run 4 (setup & deployment):** Setup and deployment guides; EAS profiles; relay made production-ready (health check, rate limits, Docker, Fly.io); auto-reconnect for online players; persisted settings and lobby house-rule toggles; ESLint added to CI. 77 tests.
- **2026-11-23 — Run 3 (user request: exact cheat claims):** Accusations now name the exact offence: who → which of their cards (trick #) → what they did (didn't follow suit / didn't trump / didn't over-trump / led trump in a locked double). The engine classifies every illegal play; only an exact match of play and type counts as a catch. Only plausible options are offered. Bots name the exact play and only accuse with proof. Three-step catch picker in the UI; summary shows the claim. 75 tests.
- **2026-11-23 — Run 2 (user request: cheating & catching):** Baloot "real-table mode" (default on). Engine records illegal plays secretly; `accuse` action for any player against an opponent during play or in the round-summary review window; penalty scoring for correct/false accusations incl. multipliers, projects and Baloot; match end deferred until after review. Bots stay honest and catch provable revokes / failures to trump via new `HostSession` bot interrupts. UI: red-bordered warning on rule-breaking cards, 🚨 Catch button with opponent picker, cheat banner with revealed cards. 12 new tests (73 total).
- **2026-11-23 — Run 1 (bootstrap):** Expo app scaffold with iOS/Android network & Bluetooth permissions. Full Saudi Baloot engine researched from pagat + Jawaker (bidding with overcalls/Ashkal, doubling to Qahwa, Hokum obligations incl. Ekka rule, projects & Baloot, exact rounding/tie-break scoring, Kaboot) with 56 rule tests and 12 full bot-vs-bot matches checked for invariants. Host-authoritative session, protocol, internet relay with integration test. Polished table UI with Arabic/English, verified via Android bundle + web screenshots; fixed timers being cancelled by state updates. CI added. Scheduled task runs every 3 hours.
