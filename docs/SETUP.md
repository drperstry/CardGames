# Setup guide (development)

This gets Majlis Cards running on your computer, a phone, and the browser preview.

## 1. Requirements

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22 LTS (20+ works) | `node -v` |
| npm | 10+ | comes with Node |
| Git | any | |
| Phone | iOS 16+ / Android 8+ | for real-device testing |
| Android Studio | latest | only to build/run Android locally |
| Xcode (macOS only) | latest | only to build/run iOS locally |

You do **not** need Android Studio or Xcode if you build in the cloud with EAS (see [DEPLOYMENT.md](./DEPLOYMENT.md)).

## 2. Install

```bash
git clone https://github.com/drperstry/cardgames.git
cd cardgames
git checkout claude/card-games-multiplayer-ployuo
npm install            # .npmrc sets legacy-peer-deps=true; that's expected
cp .env.example .env.local
```

## 3. Check everything works

```bash
npm run typecheck      # TypeScript
npm run lint           # ESLint (eslint-config-expo)
npm test               # Jest: game rules, scoring, bots, networking, relay
```

All three must pass before you commit (CI runs the same).

## 4. Run the app

The app uses native modules (haptics, SQLite storage, and soon local WiFi/Bluetooth), so the
best way to run it is a **development build** — your own version of Expo Go with this app's native code.

### Option A — development build on a device or emulator (recommended)

```bash
npx expo run:android   # needs Android Studio + an emulator or a USB-connected phone
npx expo run:ios       # macOS + Xcode; simulator or a connected iPhone
```

Or build it in the cloud and install it on your phone (no Xcode/Android Studio):

```bash
npx eas-cli@latest build --profile development --platform android   # or ios
```

After the dev build is installed, start the bundler and open the app on the phone:

```bash
npx expo start
```

Rebuild the dev build only when native dependencies or `app.json` plugins/permissions change.
JavaScript changes reload instantly.

### Option B — browser preview (quickest for UI work)

```bash
npx expo start --web
```

Haptics are ignored on web and settings are stored in `localStorage`. Good for layout and game-flow checks;
always confirm on a phone before shipping.

## 5. Play online locally (relay server)

Online tables go through a small relay that only forwards messages (game logic runs on the host's phone).

```bash
npm run server         # relay on ws://0.0.0.0:8787, health check at http://localhost:8787/healthz
```

Point the app at it:
- **Simulator / emulator / web:** `ws://localhost:8787` (the default). Android emulator: use `ws://10.0.2.2:8787`.
- **Real phones on your WiFi:** use your computer's LAN IP, e.g. `ws://192.168.1.20:8787`.
  Set it in `.env.local` (`EXPO_PUBLIC_RELAY_URL=...`, then reload the app) or type it in the
  **Relay server** field in the Baloot lobby (saved on the device).

Then: phone A → *Host online table* → share the 5-letter code → phone B → *Join with code*.
Empty seats are filled by bots when the host presses *Start*.

> Plain `ws://` is for development only. Release builds must use `wss://` (TLS) — see the deployment guide.

## 6. Project layout

```
src/engine/        cards, seeded RNG, GameEngine interface (pure TS)
src/games/baloot/  rules, projects, scoring, engine, bot + __tests__
src/net/           protocol, HostSession, TableClient (auto-reconnect), relay transport, table store
src/settings/      persisted settings (expo-sqlite/kv-store; localStorage on web)
src/ui/            cards, table, theme
src/i18n/          English + Arabic strings
src/app/           Expo Router screens
server/            relay (Node + ws), Dockerfile, fly.toml
docs/rules/        researched rules per game
PROGRESS.md        roadmap, to-do, changelog
```

## 7. Useful commands

| Command | What it does |
|---|---|
| `npx expo install <pkg>` | add a dependency at the SDK-compatible version (always use this instead of `npm i`) |
| `npx expo-doctor` | diagnose dependency/config problems |
| `npx expo export --platform android` | bundle check without a device |
| `npm test -- --watch` | re-run tests on save |

## 8. Troubleshooting

- **`ERESOLVE` peer dependency errors** — make sure `.npmrc` exists (`legacy-peer-deps=true`).
- **Phone can't reach the relay** — same WiFi? Firewall allowing port 8787? Use the LAN IP, not `localhost`.
- **"Room not found"** — the host left or the relay restarted (rooms live in memory). Host a new table.
- **Native module errors in Expo Go** — use a development build (Option A).
- **Changed `.env.local` but nothing happened** — fully reload the app (shake → Reload).
