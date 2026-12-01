#!/usr/bin/env node
/**
 * Draft store screenshots from the web build (phone portrait, 1320×2868 = App Store 6.9" and fine
 * for Google Play), English and Arabic. Final submissions should be captured on a device or
 * simulator; these are for layout/copy review.
 *
 * Usage: serve the web export (e.g. `npx expo serve`), then
 *   node scripts/store-screenshots.js http://localhost:8081 store-screenshots
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = process.argv[2] || 'http://localhost:8081';
const out = path.resolve(process.argv[3] || 'store-screenshots');

async function shoot(lang) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3 });
  const dir = path.join(out, lang);
  fs.mkdirSync(dir, { recursive: true });
  const name = lang === 'ar' ? 'سالم' : 'Sam';
  await p.goto(base + '/robots.txt');
  await p.evaluate(([l, n]) => localStorage.setItem('majlis.settings.v1', JSON.stringify({ lang: l, name: n, turnSeconds: 30, botSpeed: 'slow' })), [lang, name]);
  const snap = async (n) => p.screenshot({ path: path.join(dir, `${n}.png`) });
  await p.goto(base + '/');
  await p.waitForTimeout(2500);
  await snap('1-home');
  for (const [i, game] of [['2', 'baloot'], ['3', 'hokm'], ['4', 'basra']]) {
    await p.goto(`${base}/${game}`);
    await p.waitForTimeout(1500);
    await p.getByText(lang === 'ar' ? 'العب مع الكمبيوتر' : 'Play with bots').first().click();
    await p.waitForTimeout(800);
    await p.getByText(lang === 'ar' ? 'ابدأ اللعب' : 'Start game').first().click();
    await p.waitForTimeout(6000);
    await snap(`${i}-${game}`);
  }
  await b.close();
  console.log('wrote', dir);
}

(async () => {
  await shoot('en');
  await shoot('ar');
})();
