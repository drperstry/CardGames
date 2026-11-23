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
- [ ] P2 Sound effects (expo-audio): deal, card play, trick collect, Baloot call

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
  - [ ] P1 Explicit "Ekka" call + "Sawa" (claim remaining tricks) as in real play
  - [ ] P2 Let the declaring player choose which projects to declare (currently best combination auto-picked)
  - [ ] P2 Timeline of the round (who bid what) + full match score sheet ("النشرة") screen
- [ ] **P0 Tarneeb** (Levant): bid 7–13, bidder names trump, 41 target — next game to add
- [ ] P1 Trix (Kingdoms): King of Hearts, Queens, Diamonds, Slaps (Ltoosh), Trix; complex variant
- [ ] P2 Hand / Hand Saudi (Rummy family), Estimation, Kout Bo 6, 400 (Lebanon)
- [ ] P3 Basra, Spades, Hearts, Konkan, Solitaire

### Multiplayer
- [x] Host-authoritative `HostSession`: seats, reconnect tokens, bots fill open/disconnected seats, per-seat views — 2026-11-23
- [x] Versioned JSON protocol + input validation (`src/net/protocol.ts`) — 2026-11-23
- [x] Internet relay server (`server/relay.js`, room codes, heartbeat) + client/host transports, integration-tested — 2026-11-23
- [ ] **P0 Local WiFi hosting**: phone runs a TCP/WebSocket server (react-native-tcp-socket) and advertises `_majliscards._tcp` via mDNS (react-native-zeroconf); clients discover & join. Needs dev build + config plugin. Reuse `HostSession.attach()` with a socket-backed `Connection`.
- [ ] **P0 Bluetooth**: Android Nearby Connections / iOS Multipeer Connectivity via an Expo native module (or BLE GATT with react-native-ble-plx + peripheral lib). Message framing + MTU chunking.
- [x] Auto-reconnect in `TableClient` (backoff, reclaims seat by token, "Reconnecting…" banner with retry) — 2026-11-23
- [x] Relay hardening: `/healthz`, per-connection rate limits, room cap, graceful shutdown; Dockerfile + fly.toml — 2026-11-23
- [ ] P1 Seat picking / team selection in host lobby; kick; host migration on host disconnect
- [ ] P1 Actually deploy the relay and put its `wss://` URL in `eas.json` (needs the owner's hosting account)
- [ ] P2 Mixed tables (LAN/BT peers + relay peers on one host), spectators
- [ ] P2 Chat & emotes UI (protocol already supports `chat`/`emote`)

### UI / UX
- [x] Home, game picker, Baloot lobby (bots / host / join), host waiting room with room code — 2026-11-23
- [x] Table: oval felt, seat badges w/ turn glow, dealer chip, bid bubbles, buyer card, trick layout, tap-to-select / tap-again-to-play, haptics, project/Baloot toasts, round summary sheet — 2026-11-23
- [x] English + Arabic strings, language toggle — 2026-11-23
- [ ] P1 Full RTL layout when Arabic is active (I18nManager + mirrored seats)
- [ ] P1 Card play animation from hand to table and trick collection sweep toward winner (Reanimated shared transitions)
- [ ] P1 Turn timer ring on the active seat; auto-play on timeout (online)
- [ ] P1 Landscape / tablet layout
- [ ] P2 Card back & table themes, large-card accessibility mode, reduced-motion support
- [ ] P2 Custom fonts (e.g. an Arabic display font) and app icon/splash art

### AI
- [x] Baloot heuristic bot (bid strength, boss-card leads, feeding partner, cheap wins) — 2026-11-23
- [ ] P1 Card tracking (voids, remaining trumps) and partner signalling; smarter doubling
- [ ] P2 Difficulty levels (easy/normal/hard), Monte-Carlo sampling for hard

---

## Known issues
- App identifiers in `app.json` (`com.majlis.cards`) and the relay URL in `eas.json` are placeholders — see docs/DEPLOYMENT.md.
- Local WiFi/Bluetooth are not implemented yet; the lobby shows a note. Online play needs `npm run server` reachable from phones (default `ws://localhost:8787` only works on simulators/web).
- The Hokum bidder's own bid bubble is not shown near their hand (only opponents' bubbles).
- `jest-expo` / `@react-native/jest-preset` are installed but unused (tests run in plain Node); component tests are future work.

## Changelog
- **2026-11-23 — Run 4 (setup & deployment):** Setup and deployment guides; EAS profiles; relay made production-ready (health check, rate limits, Docker, Fly.io); auto-reconnect for online players; persisted settings and lobby house-rule toggles; ESLint added to CI. 77 tests.
- **2026-11-23 — Run 3 (user request: exact cheat claims):** Accusations now name the exact offence: who → which of their cards (trick #) → what they did (didn't follow suit / didn't trump / didn't over-trump / led trump in a locked double). The engine classifies every illegal play; only an exact match of play and type counts as a catch. Only plausible options are offered. Bots name the exact play and only accuse with proof. Three-step catch picker in the UI; summary shows the claim. 75 tests.
- **2026-11-23 — Run 2 (user request: cheating & catching):** Baloot "real-table mode" (default on). Engine records illegal plays secretly; `accuse` action for any player against an opponent during play or in the round-summary review window; penalty scoring for correct/false accusations incl. multipliers, projects and Baloot; match end deferred until after review. Bots stay honest and catch provable revokes / failures to trump via new `HostSession` bot interrupts. UI: red-bordered warning on rule-breaking cards, 🚨 Catch button with opponent picker, cheat banner with revealed cards. 12 new tests (73 total).
- **2026-11-23 — Run 1 (bootstrap):** Expo app scaffold with iOS/Android network & Bluetooth permissions. Full Saudi Baloot engine researched from pagat + Jawaker (bidding with overcalls/Ashkal, doubling to Qahwa, Hokum obligations incl. Ekka rule, projects & Baloot, exact rounding/tie-break scoring, Kaboot) with 56 rule tests and 12 full bot-vs-bot matches checked for invariants. Host-authoritative session, protocol, internet relay with integration test. Polished table UI with Arabic/English, verified via Android bundle + web screenshots; fixed timers being cancelled by state updates. CI added. Scheduled task runs every 3 hours.
