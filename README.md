# Majlis Cards

Cross-platform (iOS + Android) multiplayer card games — Baloot first, then Tarneeb, Trix, 400, Basra, Spades, Hearts, Hand, Shayeb, Hokm, Estimation, Kout and more — playable with bots, over local WiFi, Bluetooth, or the internet.

**Guides:** [Setup (development)](docs/SETUP.md) · [Deployment (relay + app stores)](docs/DEPLOYMENT.md) · [Baloot rules](docs/rules/baloot.md) · [400 rules](docs/rules/fourhundred.md) · [Basra rules](docs/rules/basra.md) · [Spades rules](docs/rules/spades.md) · [Hearts rules](docs/rules/hearts.md) · [Hand rules](docs/rules/hand.md) · [Shayeb rules](docs/rules/shayeb.md) · [Hokm rules](docs/rules/hokm.md) · [Feature overview](docs/FEATURES.md) · [Security & performance](docs/SECURITY.md) · [Store publishing](docs/STORE.md) · [Website & SEO](docs/WEB.md) · [Progress & to-do](PROGRESS.md)

## Stack
- **Expo SDK 58 / React Native 0.88 / TypeScript**, Expo Router (`src/app`), Reanimated for animation.
- Native networking modules (TCP, mDNS, Bluetooth) need a **development build** (`npx expo run:ios|android` or `eas build --profile development`); Expo Go only runs bot/online play.

## Architecture
```
src/
  engine/        Generic, pure TS: cards, seeded RNG, GameEngine interface
  games/<game>/  Pure rules engine per game + bots + __tests__ (no React imports)
  net/           Protocol, host-authoritative session, transports (local, relay WS, LAN, BLE)
  ui/            Reusable components (Card, Hand, Table, ScoreSheet)
  i18n/          English + Arabic strings (RTL)
  app/           Expo Router screens
server/          Node WebSocket relay for internet rooms (room codes)
docs/rules/      Researched rules per game, with sources
PROGRESS.md      To-do list and progress log (read this first)
```

### Principles
- **Engines are pure and deterministic**: `apply(state, action) → newState`, throw on illegal moves, seeded RNG owned by the host. Every rule has a unit test.
- **Host-authoritative**: the host device (or bot-only local game) runs the engine; clients only send intents and receive their own seat's view (hidden hands are never sent).
- **Transports are swappable**: the session layer doesn't care whether a seat is a bot, local, LAN, Bluetooth or internet.

## Commands
```bash
npm install          # .npmrc sets legacy-peer-deps
npm start            # Expo dev server
npm test             # Jest (engine + protocol tests)
npm run typecheck
npm run lint         # ESLint (eslint-config-expo)
npm run server       # internet relay on :8787
```
