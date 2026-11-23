# Majlis Cards — Progress & To-Do

This file is the single source of truth for what is done and what comes next.
Every development run (manual or scheduled every 3 hours) must:
1. Read this file and `README.md` first.
2. Pick the highest-priority unchecked items, finish them completely with tests.
3. Run `npm run typecheck && npm test` (and `npm run lint` once configured) — all green.
4. Update this file: tick items with the date, add a changelog entry, re-prioritize.
5. Commit and push to `claude/card-games-multiplayer-ployuo` only.

Legend: `[x]` done · `[~]` partial / in progress · `[ ]` not started · **P0** highest priority

---

## Roadmap

### Foundation
- [x] Expo (SDK 58) + TypeScript + Expo Router scaffold, iOS/Android config — 2026-11-23
- [x] Seeded RNG + generic card model (`src/engine`) — 2026-11-23
- [x] Jest test harness for pure engine code — 2026-11-23
- [~] Generic `GameEngine` interface (init / legal actions / apply / per-seat view)
- [ ] ESLint config (`npx expo lint`) wired into the run checklist
- [ ] CI workflow (GitHub Actions: typecheck + test)

### Games
- [~] **P0 Baloot (Saudi)** — engine, rules doc, tests, bots, table UI
  - [ ] Dealing (5 + bidding card, then 3/2) counter-clockwise
  - [ ] Bidding: Hokum / Sun / Ashkal / pass, two rounds, redeal
  - [ ] Trick play with full follow / trump / over-trump obligations
  - [ ] Projects: Sira, 50, 100, 400, Baloot + comparison between teams
  - [ ] Scoring: raw→game points, rounding, Khasara, Kaboot, ties
  - [ ] Doubling: Double / Three / Four / Qahwa (Sun 100 restriction)
  - [ ] Game to 152
- [ ] P1 Tarneeb (Levant) — bidding 7–13, trump chosen by winner
- [ ] P1 Trix (Kingdoms) — King of Hearts, Queens, Diamonds, Slaps, Trix
- [ ] P2 Hand / Hand Saudi (Rummy family)
- [ ] P2 Estimation
- [ ] P2 Kout (Kuwait)
- [ ] P2 400 (Lebanon)
- [ ] P3 Basra, Spades, Hearts, Konkan, Solitaire

### Multiplayer
- [ ] P0 Host-authoritative session layer (`src/net/session`): seats, bots fill empty seats, per-seat views
- [ ] P0 Message protocol (versioned JSON) + reconnection with resume token
- [ ] P0 Internet play: WebSocket relay server (`server/`) with room codes
- [ ] P1 Local WiFi: device hosts a TCP/WebSocket server + mDNS/Bonjour discovery (`_majliscards._tcp`) — needs dev build (react-native-tcp-socket, react-native-zeroconf)
- [ ] P1 Bluetooth: BLE (react-native-ble-plx + peripheral) or Nearby Connections (Android) / Multipeer Connectivity (iOS) via Expo config plugin + native module
- [ ] P2 Mixed tables (some seats on LAN/BT, some over internet via host bridge)
- [ ] P2 Spectators

### UI / UX
- [ ] P0 Home, game picker, lobby (create / join by code / nearby), table screen
- [ ] P0 Card component + fan hand with drag/tap-to-play, trick animations (Reanimated)
- [ ] P1 Score sheet (Saudi "qaid" style), round summary, project reveal animation
- [ ] P1 Arabic + English, full RTL
- [ ] P1 Haptics, sounds, turn timer, emotes / quick chat
- [ ] P2 Tablet + landscape layouts, accessibility labels, reduced motion
- [ ] P2 Settings: card back/table themes, house rules toggles

### AI
- [ ] P0 Baloot bot (rule-legal, heuristic: bid strength, partner signals)
- [ ] P2 Difficulty levels, bot "thinking" delay to feel human

---

## Known issues
- None yet.

## Changelog
- **2026-11-23 — Run 1 (bootstrap):** Project scaffold, iOS/Android permissions for local network & Bluetooth, seeded RNG, card model, test harness, this tracker. Scheduled task set up to continue every 3 hours.
