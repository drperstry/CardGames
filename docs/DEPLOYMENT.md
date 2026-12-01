# Deployment guide

Shipping Majlis Cards has two parts:

1. **The relay server** (for online tables) — a tiny Node WebSocket service.
2. **The mobile apps** — built and submitted with **EAS** (Expo Application Services).

Local WiFi / Bluetooth play (in progress) needs no server at all.

---

## Part 1 — Relay server

The relay pairs a host phone with players by room code and forwards messages. It stores
nothing on disk and runs no game logic. It lives in `server/` and is self-contained
(`server/package.json`, `server/Dockerfile`).

**Important:** rooms are kept in memory, so run **exactly one instance**. Don't autoscale it
horizontally and don't let the platform stop idle machines, or open rooms will vanish.
One small instance handles thousands of tables.

| Setting | Value |
|---|---|
| Port | `$PORT` (default `8787`) |
| Health check | `GET /healthz` → `{"ok":true,"rooms":N,"clients":N}` |
| Protocol | WebSocket upgrade on any path; clients need **TLS (`wss://`)** in production |
| Optional env | `MAX_ROOMS` (default 5000), `HOST_GRACE_MS` (default 90000), `MAX_CONN_PER_IP` (open sockets per address, default 32), `CONN_PER_MIN_PER_IP` (new sockets per address per minute, default 60), `TRUST_PROXY=1` (take the address from `Fly-Client-IP`, else the last `X-Forwarded-For` entry — set it **only** behind a proxy that overwrites those headers; `fly.toml` sets it) |

Built-in protections: 64 KB max frame, 12 players per room, per-connection rate limiting,
ping/pong heartbeat that drops dead connections every 20s, graceful shutdown on SIGTERM.

Host link recovery: if a host's connection drops without leaving (network switch, app sent to the
background), the relay keeps the room for `HOST_GRACE_MS`. Players stay connected and see "Host
disconnected — waiting…", their messages are buffered (up to 200 per room), and the host's app
reconnects automatically with the room's secret token (only the host gets it). A host that leaves
on purpose closes the room at once. Rooms live in memory, so a relay restart still ends every game —
run one instance (or sticky sessions by room code) and deploy outside peak hours.

### Option A — Fly.io (config included)

```bash
cd server
# edit fly.toml: set a unique `app` name (and region; `jed` = Jeddah)
fly auth login
fly launch --copy-config --no-deploy
fly deploy
fly status && curl https://<your-app>.fly.dev/healthz
```

Your relay URL is `wss://<your-app>.fly.dev`. The included `fly.toml` keeps one machine always
running and checks `/healthz`.

### Option B — Any Docker host (Render, Railway, a VPS…)

```bash
cd server
docker build -t majlis-relay .
docker run -d --restart unless-stopped -p 8787:8787 --name majlis-relay majlis-relay
```

Put it behind TLS. With a VPS, use a reverse proxy that supports WebSockets, e.g. Caddy:

```
relay.example.com {
  reverse_proxy localhost:8787
}
```

On Render/Railway: create a web service from the `server/` folder's Dockerfile, set the
health-check path to `/healthz`, and keep the instance count at 1.

### Option C — Plain Node (no Docker)

```bash
cd server && npm install --omit=dev && PORT=8787 node relay.js
```

Run it under a process manager (systemd, pm2) behind a TLS reverse proxy.

---

## Part 2 — Mobile apps with EAS

### One-time setup

1. Create a free Expo account at expo.dev.
2. **Change the app identifiers** in `app.json` to ones you own (they're placeholders now):
   - `expo.ios.bundleIdentifier` (e.g. `com.yourcompany.majliscards`)
   - `expo.android.package` (same style)
   - optionally `expo.name` and `expo.slug`
3. Link the project:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init        # writes the EAS projectId into app.json
   ```
4. **Point builds at your relay** — in `eas.json`, replace `wss://majlis-cards-relay.fly.dev` in
   the `preview` and `production` profiles with your relay URL. It is baked into the app as
   `EXPO_PUBLIC_RELAY_URL` (public by design; never put secrets in `EXPO_PUBLIC_` variables).
   Players can still override it in the lobby's *Relay server* field.

### Build profiles (`eas.json`)

| Profile | Use | Output |
|---|---|---|
| `development` | daily development with the dev client | internal install, dev menu |
| `preview` | testers / friends | Android **APK** (direct install), iOS ad-hoc |
| `production` | app stores | Android **AAB**, iOS App Store build; build numbers auto-increment |

```bash
# Testers
npx eas-cli@latest build --profile preview --platform android   # share the APK link
npx eas-cli@latest device:create                                # register iPhones for ad-hoc
npx eas-cli@latest build --profile preview --platform ios

# Stores
npx eas-cli@latest build --profile production --platform all
```

EAS manages signing for you (Android keystore, iOS certificates and profiles). Accept the prompts
the first time.

### Submitting to the stores

Accounts needed: **Apple Developer Program** (paid yearly) and **Google Play Console** (one-time fee).

```bash
npx eas-cli@latest submit --platform ios --latest       # to App Store Connect / TestFlight
npx eas-cli@latest submit --platform android --latest   # to Google Play
```

- Android: Google may require the very first upload of a new app to be done by hand in Play Console;
  after that, `eas submit` works (it will ask for a Google service-account key).
- iOS: builds land in TestFlight first; promote to release in App Store Connect.

### Store listing checklist

- [ ] App identifiers changed from the placeholders
- [ ] Icon, splash and adaptive icon replaced with final art (`assets/`)
- [ ] Privacy policy URL (the app stores a player name and settings on the device; the relay only
      forwards game messages and stores nothing)
- [ ] Permission explanations match `app.json` (local network, Bluetooth). Remove Bluetooth/location
      permissions from `app.json` if you ship before nearby play is ready — stores reject unused permissions
- [ ] Arabic and English store descriptions and screenshots
- [ ] Content rating questionnaire: card game, no real-money gambling
- [ ] Relay deployed with `wss://` and its URL in `eas.json`

### Over-the-air updates (optional)

JavaScript-only fixes can ship without a store review using EAS Update. To enable it:

```bash
npx expo install expo-updates
npx eas-cli@latest update:configure
# rebuild the apps once, then for each JS change:
npx eas-cli@latest update --channel production --message "Fix scoring display"
```

Native changes (new native modules, permissions, `app.json` plugins) always need a new store build.
See the EAS Update docs for runtime-version policies before enabling.

---

## Part 3 — CI

`.github/workflows/ci.yml` runs on every push: `npm ci` → typecheck → lint → tests. Keep it green;
it's the gate for both the relay and the app logic.

## Release checklist

1. `npm run typecheck && npm run lint && npm test`
2. Bump `expo.version` in `app.json` for user-visible releases
3. Deploy relay changes first (it's backward compatible within protocol v1; bump `PROTOCOL_VERSION`
   in `src/net/protocol.ts` for breaking changes so old apps get a clear "update required" error)
4. `eas build --profile production --platform all`
5. Test the builds via TestFlight / internal testing track
6. `eas submit`, then release in the store consoles
