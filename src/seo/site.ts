import type { Metadata } from 'expo-router/server';

/**
 * Search/social metadata for the static web build. Pages are rendered in English (the stored
 * language applies after load), so titles carry the Arabic game names too for Arabic searches.
 *
 * Set EXPO_PUBLIC_SITE_URL (e.g. https://cards.example.com, no trailing slash) when building the
 * website: canonical links, Open Graph URLs and the sitemap need the real domain. Without it the
 * pages still get titles/descriptions but no absolute URLs.
 */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '');
export const SITE_NAME = 'Majlis Cards — مجلس الورق';
const OG_IMAGE = '/og-image.png';

const abs = (path: string) => (SITE_URL ? `${SITE_URL}${path}` : path);

export interface PageInfo {
  path: string;
  title: string;
  description: string;
  /** Pages that only make sense inside a session (the live table) stay out of search results. */
  noindex?: boolean;
}

export function pageMetadata({ path, title, description, noindex }: PageInfo): Metadata {
  const image = { url: abs(OG_IMAGE), width: 1200, height: 630, alt: 'Majlis Cards — مجلس الورق' };
  return {
    title,
    description,
    applicationName: 'Majlis Cards',
    robots: noindex ? { index: false, follow: true } : { index: true, follow: true },
    ...(SITE_URL ? { alternates: { canonical: abs(path) } } : {}),
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
      locale: 'en_US',
      alternateLocale: ['ar_SA'],
      images: [image],
      ...(SITE_URL ? { url: abs(path) } : {}),
    },
    twitter: { card: 'summary_large_image', title, description, images: [{ url: image.url, alt: image.alt }] },
    appleWebApp: { title: 'Majlis Cards', statusBarStyle: 'black-translucent' },
    formatDetection: { telephone: false },
  };
}

/** Per-game search copy (kept factual: only rules the app implements). */
export const GAME_PAGES: Record<string, { name: string; ar: string; description: string }> = {
  baloot: {
    name: 'Baloot',
    ar: 'بلوت',
    description:
      'Play Saudi Baloot (بلوت) with friends online or against bots: Hokum, Sun and Ashkal bidding, doubling to Qahwa, projects (Sira, 50, 100, 400) and Baloot, Sawa, and real-table cheat catching. Arabic & English.',
  },
  tarneeb: {
    name: 'Tarneeb',
    ar: 'طرنيب',
    description:
      'Play Tarneeb (طرنيب) online with friends or bots: classic Levant rules plus Egyptian and Lebanese auctions, No-trump, doubling, Kaboot and score sheets. Arabic & English.',
  },
  trix: {
    name: 'Trix',
    ar: 'تركس',
    description:
      'Play Trix (تركس) Kingdoms with friends or bots: King of Hearts, Queens, Diamonds, Collections and Trix, doubling, partners and the Complex variant. Arabic & English.',
  },
  fourhundred: {
    name: '400',
    ar: 'أربعمية',
    description:
      'Play 400 (أربعمية), the Lebanese and Syrian partnership trick game, online or against bots: individual bids, hearts trump, rising minimum bids and both common scoring tables.',
  },
  basra: {
    name: 'Basra',
    ar: 'باصرة',
    description:
      'Play Basra (باصرة), the fishing card game, head to head or in teams: captures by matching and sums, jack sweeps, the 7♦, basras worth 10 and first to 101.',
  },
  spades: {
    name: 'Spades',
    ar: 'سبيدز',
    description:
      'Play partnership Spades (سبيدز) online or against bots: bids and Nil, Blind Nil, bags and the 10-bag penalty, games to 500, 300 or 200.',
  },
  hearts: {
    name: 'Hearts',
    ar: 'هارتس',
    description:
      'Play Hearts (هارتس) with friends or bots: the three-card pass, breaking hearts, the Queen of Spades and shooting the moon, with house-rule options.',
  },
  hand: {
    name: 'Hand',
    ar: 'هاند',
    description:
      'Play Hand (هاند), the Levant and Gulf rummy, for 2–4 players: 106 cards with jokers, indicator wilds, 51 to open, lay-offs and wild exchanges, plus a Saudi rules preset.',
  },
  shayeb: {
    name: 'Shayeb',
    ar: 'الشايب',
    description:
      'Play Shayeb (الشايب), the Arab Old Maid: draw blind from your neighbour, throw pairs, and don’t be left holding the King of Hearts. Online or against bots.',
  },
  hokm: {
    name: 'Hokm',
    ar: 'حكم',
    description:
      'Play Hokm (حكم) for 4 in teams or 2 head to head: the ace draw for the Hakem, trump from five cards, first to seven tricks, kot and Hakem kot scoring.',
  },
};

export function gamePage(id: string): PageInfo {
  const g = GAME_PAGES[id];
  return { path: `/${id}`, title: `${g.name} (${g.ar}) — play online | Majlis Cards`, description: g.description };
}

export const gameMetadata = (id: string): Metadata => pageMetadata(gamePage(id));

export const PRIVACY_PAGE: PageInfo = {
  path: '/privacy',
  title: 'Privacy policy | Majlis Cards',
  description: 'Majlis Cards has no accounts, ads, analytics or tracking. What the app stores on your device and what is sent when you play online.',
};

export const TABLE_PAGE: PageInfo = { path: '/table', title: 'Card table | Majlis Cards', description: 'A live Majlis Cards game table.', noindex: true };

export const HOME_PAGE: PageInfo = {
  path: '/',
  title: 'Majlis Cards (مجلس الورق) — Baloot, Tarneeb, Trix & more card games online',
  description:
    'Play Arabic and classic card games with friends online or against bots: Baloot, Tarneeb, Trix, 400, Basra, Hokm, Spades, Hearts, Hand and Shayeb. Official rules, Arabic and English.',
};

/** Paths listed in the sitemap (the live table and Expo's route index are left out). */
export const INDEXED_PATHS = ['/', ...Object.keys(GAME_PAGES).map((id) => `/${id}`), '/privacy'];
