/**
 * Renders the Majlis Cards brand art (original artwork: a fan of three cards on card-table felt)
 * to every PNG the app stores and the website need. Run: node assets/brand/render.js
 * Uses the pre-installed Playwright Chromium; fonts come from the bundled Cairo package.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const root = path.resolve(__dirname, '..', '..');
// Inline the font (a page from setContent can't load file:// URLs).
const cairo = (w) =>
  'data:font/ttf;base64,' + fs.readFileSync(path.join(root, `node_modules/@expo-google-fonts/cairo/${w}/Cairo_${w}.ttf`)).toString('base64');

const css = `
@font-face { font-family: CairoB; src: url('${cairo('800ExtraBold')}'); }
@font-face { font-family: CairoR; src: url('${cairo('600SemiBold')}'); }
html,body{margin:0;padding:0;background:transparent}
`;

/** One card: rank + suit in the corner, big suit in the middle. */
function card(x, y, rot, rank, suit, red) {
  const c = red ? '#C8102E' : '#14181C';
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <rect x="-150" y="-215" width="300" height="430" rx="34" fill="#FFFDF6" stroke="#D4A017" stroke-width="10"/>
    <rect x="-128" y="-193" width="256" height="386" rx="22" fill="none" stroke="#E9D9A6" stroke-width="3"/>
    <text x="-112" y="-118" font-family="CairoB" font-size="92" fill="${c}">${rank}</text>
    <text x="-108" y="-50" font-family="DejaVu Sans, sans-serif" font-size="70" fill="${c}">${suit}</text>
    <text x="0" y="110" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="230" fill="${c}">${suit}</text>
  </g>`;
}

/** The fan of three cards, centred on (512, 560) in a 1024 box. */
const fan = (mono = false) =>
  mono
    ? `<g fill="#fff">
        <rect x="-150" y="-215" width="300" height="430" rx="34" transform="translate(372 575) rotate(-18)"/>
        <rect x="-150" y="-215" width="300" height="430" rx="34" transform="translate(652 575) rotate(18)"/>
        <rect x="-150" y="-215" width="300" height="430" rx="34" transform="translate(512 535)"/>
      </g>`
    : card(372, 575, -18, 'K', '♥', true) + card(652, 575, 18, 'Q', '♦', true) + card(512, 535, 0, 'A', '♠', false);

const felt = `
  <defs>
    <radialGradient id="felt" cx="50%" cy="42%" r="70%">
      <stop offset="0" stop-color="#1F7A5A"/><stop offset="0.65" stop-color="#11553F"/><stop offset="1" stop-color="#0B3D2E"/>
    </radialGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.35"/></filter>
  </defs>
  <rect width="1024" height="1024" fill="url(#felt)"/>
  <circle cx="512" cy="512" r="455" fill="none" stroke="#D4A017" stroke-opacity="0.35" stroke-width="8"/>`;

const svg = (body, size = 1024, view = '0 0 1024 1024') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view}">${body}</svg>`;

const ART = {
  // Full-bleed square, opaque (iOS rejects transparency in the app icon).
  icon: felt + `<g filter="url(#sh)">${fan()}</g>`,
  // Android adaptive: foreground inside the 66% safe zone, transparent around it.
  foreground: `<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.35"/></filter></defs>
    <g transform="translate(512 512) scale(0.6) translate(-512 -540)" filter="url(#sh)">${fan()}</g>`,
  background: felt,
  monochrome: `<g transform="translate(512 512) scale(0.6) translate(-512 -540)">${fan(true)}</g>`,
  // Splash: the fan alone on the splash background colour.
  splash: `<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.35"/></filter></defs>
    <g transform="translate(512 512) scale(0.8) translate(-512 -540)" filter="url(#sh)">${fan()}</g>`,
  // Web maskable icon: content in the central 80%.
  maskable: felt + `<g transform="translate(512 512) scale(0.78) translate(-512 -540)" filter="url(#sh)">${fan()}</g>`,
};

const og = `<div style="width:1200px;height:630px;display:flex;align-items:center;gap:40px;padding:0 70px;box-sizing:border-box;
  background:radial-gradient(circle at 30% 40%,#1F7A5A,#0B3D2E 75%);font-family:CairoB;color:#F6E7B4">
  ${svg(`<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.4"/></filter></defs><g transform="translate(512 512) scale(0.95) translate(-512 -540)" filter="url(#sh)">${fan()}</g>`, 460)}
  <div style="flex:1">
    <div style="font-size:84px;line-height:1.05">Majlis Cards</div>
    <div style="font-size:72px;line-height:1.3;direction:rtl;text-align:left;color:#F2C14E">مجلس الورق</div>
    <div style="font-family:CairoR;font-size:30px;color:#D8E8E0;margin-top:14px;line-height:1.4">Baloot · Tarneeb · Trix · 400 · Basra · Hokm · Spades · Hearts · Hand · Shayeb</div>
  </div></div>`;

const OUT = [
  ['assets/icon.png', ART.icon, 1024],
  ['assets/android-icon-foreground.png', ART.foreground, 512],
  ['assets/android-icon-background.png', ART.background, 512],
  ['assets/android-icon-monochrome.png', ART.monochrome, 432],
  ['assets/splash-icon.png', ART.splash, 1024],
  ['assets/favicon.png', ART.icon, 48],
  ['public/icon-192.png', ART.icon, 192],
  ['public/icon-512.png', ART.icon, 512],
  ['public/icon-maskable-512.png', ART.maskable, 512],
  ['public/apple-touch-icon.png', ART.icon, 180],
];

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  for (const [file, body, size] of OUT) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>${css}</style>${svg(body, size)}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(100);
    // Foreground, monochrome and splash art keep a transparent background; everything else is opaque.
    const opaque = !/foreground|monochrome|splash/.test(file);
    await p.locator('svg').screenshot({ path: path.join(root, file), omitBackground: !opaque });
    console.log('wrote', file);
  }
  await p.setViewportSize({ width: 1200, height: 630 });
  await p.setContent(`<style>${css}</style>${og}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  await p.screenshot({ path: path.join(root, 'public/og-image.png') });
  console.log('wrote public/og-image.png');
  // Google Play feature graphic (1024×500, no transparency): same layout, scaled.
  fs.mkdirSync(path.join(root, 'assets/store'), { recursive: true });
  await p.setViewportSize({ width: 1024, height: 500 });
  await p.setContent(`<style>${css}</style><div style="transform:scale(${1024 / 1200});transform-origin:0 0;margin-top:${(500 - 630 * (1024 / 1200)) / 2}px">${og}</div>`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  await p.evaluate(() => (document.body.style.background = '#0B3D2E'));
  await p.screenshot({ path: path.join(root, 'assets/store/feature-graphic.png') });
  console.log('wrote assets/store/feature-graphic.png');
  await b.close();
})();
