# Website (web build) — SEO & hosting

The same Expo Router app is exported as a **static website**: every route is pre-rendered to its own HTML
file (`web.output: "static"` in app.json), so search engines and link previews see real content and
metadata before any JavaScript runs.

## Build
```bash
EXPO_PUBLIC_SITE_URL=https://your-domain.example npm run build:web   # → dist/
npx expo serve                                                       # local check on :8081
```
`npm run build:web` runs `expo export --platform web`, then `scripts/web-seo.js`, which:
- writes `robots.txt` (allows everything except `/table` and Expo's `/_sitemap` page) and, with
  `EXPO_PUBLIC_SITE_URL`, `sitemap.xml` (home, the 10 game pages, `/privacy`);
- **fails the build** if an indexable page is missing a title, a meta description (50+ chars),
  `og:image`, an h1, the viewport tag or `lang`, or (with the site URL) a canonical link.

Without `EXPO_PUBLIC_SITE_URL` the pages still have titles and descriptions, but no canonical or
`og:url` links and no sitemap. Always set it for production.

## What every page has
- `generateMetadata()` per route (`src/seo/site.ts`). Each page has a unique English title with the Arabic name (e.g. "Baloot (بلوت) — play online | Majlis Cards"), a description of the rules the app actually implements, a canonical link, Open Graph and Twitter cards (`/og-image.png`, 1200×630), and `robots`. `/table` and the 404 page are `noindex`.
- `src/app/+html.tsx`: `lang`/`dir`, viewport with `viewport-fit=cover`, theme colour, web manifest, apple-touch-icon, a JSON-LD `WebApplication` record, and a dark first-paint background.
- Crawlable structure: an h1 on each page, game tiles as real `<a href>` links, a privacy link in the home footer, and a decorative watermark hidden with `aria-hidden`.
- PWA basics: `public/manifest.webmanifest` with 192, 512 and maskable icons.
- Language: pages are pre-rendered in English. A saved or browser Arabic preference applies right after hydration (without React hydration errors), and `<html lang dir>` follows the in-app language.
- Fonts: the Cairo fonts are inlined via expo-font static extraction with `font-display: swap`. Only four weights load (400/700/800/900).

## Lighthouse (local static host with gzip, 2026-12-01)
| | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Mobile (home / game / privacy) | 44 / 59 / 61 | 100 | 100 | 100 |
| Desktop | 91 | 100 | 100 | 100 |

Mobile performance is limited by JavaScript start-up (React Native Web, Reanimated for the table
animations, Expo Router): about 520 KB gzipped, with about 1 s of total blocking time on Lighthouse's 4× CPU
throttle. Content is pre-rendered, so it shows before the scripts finish. Already removed:
gesture-handler from the root (−270 KB), two font weights (−190 KB), and the entry animation that hid the game tiles.
Next steps if mobile scores matter: lazy-load Reanimated-heavy table code, and use WOFF2 fonts on web.

## Hosting requirements
Any static host works (Netlify, Vercel, Cloudflare Pages, S3+CloudFront, Expo Hosting):
- **Clean URLs:** serve `/baloot` from `baloot/index.html` and `/privacy` from `privacy.html` (the canonical URLs have no trailing slash or `.html`).
- **404:** serve `+not-found.html` with status 404 for unknown paths. **Don't** rewrite everything to `/` (SPA mode), or every bad URL becomes a duplicate of the home page.
- **Compression:** gzip or brotli for HTML, JS, JSON, XML and the manifest.
- **Caching:** `/_expo/static/*` and `/assets/*` are content-hashed (`Cache-Control: public, max-age=31536000, immutable`). Give HTML a short or no cache.
- **Security headers (recommended):** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. If you add a CSP, allow `connect-src` to your relay's `wss://` origin and `'unsafe-inline'` styles (react-native-web injects styles).
- After launch, submit `https://<domain>/sitemap.xml` in Google Search Console and Bing Webmaster Tools.

## Regenerating brand art
`node assets/brand/render.js` re-renders the app icons, splash, favicon, web icons, OG image and Play
feature graphic from one SVG description (uses the pre-installed Playwright Chromium).
