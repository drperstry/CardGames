# Security & performance review — 2026-12-01 (run 28)

Scope: the internet relay (`server/`), the table protocol and host session (`src/net/`), app permissions
and configuration (`app.json`, `eas.json`), dependencies, and the speed of the game logic, bots and UI.
Each fix has a regression test in `src/net/__tests__/security.test.ts`.

## Fixed

| # | Severity | Issue | Fix |
|---|---|---|---|
| 1 | **Critical** (DoS) | Any client could crash the whole relay process (every room) with one frame over the size limit: `ws` emits `error` on the socket and nothing listened for it. | `error` handlers on every socket, on the WebSocket server and for HTTP client errors. A bad frame now closes only that socket (code 1009). |
| 2 | **Critical** (DoS) | A host-resume token of a different byte length (e.g. `é…`) made `crypto.timingSafeEqual` throw inside the upgrade handler, crashing the relay. | `sameSecret()` compares UTF-8 buffers after checking their lengths, so it never throws. |
| 3 | High | No per-address limits: one machine could open thousands of rooms (up to `MAX_ROOMS`) or brute-force room codes. | Per-address caps: 32 open sockets and 60 new sockets a minute (configurable via `MAX_CONN_PER_IP` and `CONN_PER_MIN_PER_IP`). `TRUST_PROXY=1` (set in `fly.toml`) reads `Fly-Client-IP`. The per-address table is swept every 20 s. |
| 4 | High (cheating) | A player could send `hello` twice on one connection and hold two seats, receiving both hands (e.g. their partner's). | A repeated `hello` from a seated connection only re-sends its own welcome and state. |
| 5 | Medium | Reconnect tokens and game seeds used `Math.random` (predictable). | `secureToken()` / `secureSeed()` (`src/net/secrets.ts`) use Web Crypto on web/Node and `expo-crypto` on iOS/Android. |
| 6 | Medium | While the host was away, the relay could buffer 200 × 64 KB per room (≈12.8 MB, × 5000 rooms). | At most 256 KB buffered per room; oldest frames are dropped first. Players may send at most 8 KB per frame. |
| 7 | Medium (spoofing) | Names and chat could contain bidi overrides and control characters (reversed text, impersonating another player). | `cleanText()` strips them. Empty chat is dropped. |
| 8 | Medium | A non-integer `preferredSeat` (e.g. 0.5) reached `seats[0.5]` and threw inside the host's message handler. | `preferredSeat` must be an integer, the token is capped at 64 characters, `seq`/`at` must be finite, and `action` must be an object. |
| 9 | Low | A player could flood chat and emotes to the whole table (up to the relay's 20 messages/s). | Per-connection limit on the host: a burst of 5, then one per second. |
| 10 | Low | Room codes used `Math.random`. | `crypto.randomInt`. |
| 11 | Privacy / store review | The app requested Bluetooth, **precise location**, nearby-Wi-Fi, Wi-Fi state and multicast permissions (and iOS Bluetooth/local-network prompts) for features that don't exist yet. | Removed. Android keeps INTERNET, ACCESS_NETWORK_STATE and VIBRATE (MODIFY_AUDIO_SETTINGS comes from expo-audio). Location, microphone and storage are blocked via `blockedPermissions`. **Re-add exactly what the LAN/Bluetooth work needs when it lands.** |
| 12 | Medium (deps) | `npm audit`: minimatch ReDoS (GHSA-g3hv-75wg-m249) via `@expo/fingerprint` (build tooling). | npm `overrides` to minimatch ^11.0.10. `@expo/fingerprint` was re-checked and still works. `npm audit --omit=dev` reports **0 vulnerabilities**. |
| 13 | Medium (deps) | Expo Doctor: missing `expo-asset` peer dependency (crash risk outside Expo Go); patch updates pending within SDK 58. | Installed, and `expo install --fix` run. Expo Doctor passes 20/20. |
| 14 | Low (supply chain) | The relay's Docker image ran `npm install` without a lockfile. | `server/package-lock.json` added; the Dockerfile uses `npm ci --ignore-scripts`. Relay audit: 0 vulnerabilities. |
| 15 | Low | The relay-URL setting accepted any string (e.g. `http://`, `javascript:`). | `cleanRelayUrl()` keeps only `ws://` / `wss://` URLs without a query. |
| 16 | High (transport) | iOS App Transport Security came out of the template as `NSAllowsArbitraryLoads: true` (plain HTTP/WS to any host). | `NSAllowsArbitraryLoads: false`, `NSAllowsLocalNetworking: true` (development / LAN relays only). |
| 17 | Medium | The relay-URL setting accepted `ws://` to internet hosts, so game traffic and reconnect tokens could travel unencrypted. | Release builds accept `ws://` only for localhost, `*.local` and private IP ranges; otherwise `wss://`. The setting is folded under "Advanced". |
| 18 | Medium (lifecycle) | Android back / iOS back swipe / browser back left the table without closing it: bots kept playing in the background and a hosted room stayed open for the other players. | The table closes on unmount; native back asks "Leave the game?"; the iOS edge swipe is off on the table. |

Store-policy guard: `npm run check:store` (CI) enforces the permission allowlist, ATS, export compliance, the privacy manifest, an opaque 1024 px icon, and no payment/ads/tracking SDKs or external purchase links. See docs/STORE.md § Payments.

## Code review fixes (2026-12-02)
| # | Severity | Issue | Fix |
|---|---|---|---|
| R1 | High (cheating) | Every deal came from a 32-bit match seed (mulberry32). An online player could brute-force it from their own first hand and then know every hand for the rest of the match. | Real tables use a 128-bit secret seed from the CSPRNG (`secureGameSeed`). String seeds drive sfc32 (128-bit state) via `createRng`/`mixSeed`. Numeric seeds still use mulberry32 exactly as before (tests and replays). The seed never appears in a view. |
| R2 | High (fairness) | A player in the waiting room could make moves before the host pressed Start (seat 0 is "on turn" in the initial state). | `action` messages are rejected until the game starts. |
| R3 | Medium | After leaving a table, closing the seats in `dispose()` made them bot-controlled and re-armed the bot timer, so the abandoned game kept playing in the background. | A `disposed` flag stops timers, bots and messages. |
| R4 | Medium | Starting another table while a hosted room was still waiting for its code closed the *new* table ("Relay closed"). | The host-room error path only tears down its own relay; a superseded room resolves to `null` and the lobby doesn't navigate. |
| R5 | Low (UX) | When the host closed the room, or the code was wrong or the room full, players saw "Reconnecting…" for about 40 s. | Relay close codes reach `TableClient`; 4000/4001/4004/4005 end the session at once with a clear EN/AR message. |
| R6 | Low (memory) | The relay's away-host buffer cap counted UTF-16 characters, not bytes (Arabic text is 2 bytes per character). | `Buffer.byteLength`. |

Regression tests: `src/net/__tests__/review-fixes.test.ts`. Three of them fail on the old code.

Also checked, no change needed:
- No game view contains the shuffle seed, other players' hands or the stock (seed check across all 10 games, plus per-game view tests).
- Deep links (`majliscards://`) read no parameters, so they can't change the relay or join a room.
- There is no `eval`, `dangerouslySetInnerHTML` or HTML rendering of player text, and no secrets in the repository.
- Production builds use `wss://`. `ws://localhost` appears only in the development profile.

## Remaining (accepted, documented)
- **Dev-only advisories:** Jest 30's own `glob` / `minimatch@9` (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249). They run only in the test runner on our own files. The only fix npm offers downgrades Jest to 29 (breaking). Revisit when Jest ships an update.
- **The host can see every hand.** It is authoritative by design; an untrusted host is out of scope (see PROGRESS "true host migration").
- **The resume token travels in the relay URL's query string.** It is encrypted over `wss://`, but proxy access logs may record it. It is only useful for 90 s after a drop and only for that room.
- **No relay authentication.** Anyone with a room code can ask to join, and the host decides (kick is available). Rate limits make guessing codes impractical (31⁵ ≈ 28.6 M codes at 60 tries/min per address).

## Performance
Measured with bot-vs-bot matches (3 seeds per game) on Node:

| | avg | worst |
|---|---|---|
| Bot decision, any game | ≤ 0.16 ms | 1.9 ms (Hand meld search) |
| `engine.apply` | ≤ 0.03 ms | 2.2 ms (Baloot round end) |
| All seats' views | ≤ 0.02 ms | 2.8 ms |
| Largest view message | — | 11 KB (Baloot, full match) |

There is no performance issue in the game logic: even 10× slower on a low-end phone stays under one frame.
Changes made:
- **Turn-timer bars** no longer re-render every seat badge 5 times a second; only the seat on turn ticks. The countdown hook nobody used was removed.
- **Relay frame limit** raised to 256 KB for host frames (state with match history; 11 KB today, so ample headroom for long matches). Player frames stay limited to 8 KB.

Not measured: rendering on real devices (needs a dev build on a phone). Cards are memoized, and animations run in Reanimated worklets.
