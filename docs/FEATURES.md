# Majlis Cards — feature overview

Snapshot of everything the app does, as of 2026-12-01 (run 28). Details, dates and the backlog live in
[PROGRESS.md](../PROGRESS.md); the rules for each game, with sources, are in `docs/rules/`.

## Games (10 playable)

| Game | Players | Highlights | Rules |
|---|---|---|---|
| **Baloot** (بلوت) | 4 (teams) | Full Saudi rules: Hokum/Sun/Ashkal bidding with overcalls, doubling to Qahwa, projects + Baloot, exact scoring, Kaboot, Sawa claim, Ekka call; real-table mode (cheat & catch); Kawesh / round-2 Ashkal house rules; card-counting bot (2 levels); match score sheet | [baloot.md](rules/baloot.md) |
| **Tarneeb** (طرنيب) | 4 (teams) | Classic, Egyptian (suit bids, double/redouble) and Lebanese one-bid auctions, No-trump, throw-ins; card-counting bot (2 levels); score sheet | [tarneeb.md](rules/tarneeb.md) |
| **Trix** (تركس) | 4 (solo or partners) | Kingdoms with the five contracts, doubling, Trix Complex, four-2s throw-in, forced discard; per-kingdom score sheet | [trix.md](rules/trix.md) |
| **400** (أربعمية) | 4 (teams) | Individual bids, rising minimum, Jawaker/pagat scoring tables, throw-in redeal; card-counting bot (2 levels) | [fourhundred.md](rules/fourhundred.md) |
| **Basra** (باصرة) | 2 or 4 | Match/sum captures, jack sweeps, 7♦ komi, basra 10, majority bonus; capture preview and sweep animation | [basra.md](rules/basra.md) |
| **Spades** (سبيدز) | 4 (teams) | Nil, Blind Nil with exchange, bags, 500/300/200 targets | [spades.md](rules/spades.md) |
| **Hearts** (هارتس) | 4 | Simultaneous pass, moon (incl. shooter's choice), house rules | [hearts.md](rules/hearts.md) |
| **Hand** (هاند) | 2–4 | 106-card rummy, indicator wilds, openings 51+, lay-offs, wild exchange, Saudi preset; exact meld-search bot | [hand.md](rules/hand.md) |
| **Shayeb** (الشايب) | 4 | Old Maid with blind draws by position, rearranging your fan, two scorings | [shayeb.md](rules/shayeb.md) |
| **Hokm** (حكم) | 2 or 4 | Ace draw for the Hakem, 5-4-4 deal with trump pause, kot scoring; head-to-head with discards and the keep-or-take-next draw | [hokm.md](rules/hokm.md) |

On hold until the owner decides the rules (research written up in `docs/research/`): **Estimation**,
**Kout**, **Leekha**. Konkan needs more research.

## Playing
- **Bots** fill every empty seat, and take over a seat whose player drops out of an online game. Bot speed (fast/normal/slow) and, where supported, bot skill (easy/strong).
- **Match settings** before every game: turn timer (off–60 s), bot speed, the game's house rules. The ⚙️ button at the table shows everyone the host's settings.
- **Turn timer** on every table: a bar on the active seat and a large clock on your turn (red, haptic and "Hurry!" in the last 5 s). If time runs out, the host plays for you and tells everyone.
- **Score sheets** for every game, with each round's details.
- **Quick chat** with preset phrases (Arabic/English) and emoji bubbles.
- **Feel:** dealing and trick-sweep animations, haptics, synthesized sound effects (toggle on the home screen), confetti, and the Cairo font.
- **Languages:** English and Arabic throughout, with a full right-to-left layout. Card hands always fan left to right. Minus signs stay in front of numbers in Arabic.

## Multiplayer
- **Host-authoritative table** (`HostSession`): the host's phone runs the game; every player receives only their own view. All input is validated.
- **Internet relay** (`server/relay.js`): room codes, a waiting room with seat picking, team arrangement and kick, automatic reconnection (players reclaim their seat with a token), and host link recovery (the room is held 90 s while the host reconnects).
- **Not built yet:** local Wi-Fi and Bluetooth play. Both need native modules that must be verified on a device first. Their permissions were removed until then (see SECURITY.md).

## Website
- Static, pre-rendered pages for home, every game and the privacy policy, with full SEO metadata, a sitemap and robots.txt, a PWA manifest and an Open Graph image. Same game as the app (docs/WEB.md).

## Engineering
- Pure TypeScript engines under `src/games/<game>/`, with seeded shuffles and no I/O. 477 Jest tests cover the rules, bots, sessions, relay and security.
- Expo SDK 58 with Expo Router. EAS profiles: development, preview APK and production. CI runs typecheck and tests.
- Each run's checklist: `npx tsc --noEmit`, `npx expo lint`, `npx jest`, an Android export, and phone-size web screenshots in English and Arabic.
