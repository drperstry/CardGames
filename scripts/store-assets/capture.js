#!/usr/bin/env node
/**
 * Step 1 of the store screenshots: plays real games in the web build (the same React Native UI as
 * the apps) and captures raw screens at App Store sizes, English and Arabic.
 *
 *   npx expo export --platform web && npx expo serve      # web build on :8081
 *   npm run server                                         # local relay (online-room screenshot)
 *   node scripts/store-assets/capture.js http://localhost:8081 store-assets/.raw
 *
 * Raw output: <out>/<device>/<lang>/<n>-<name>.png  (iphone 1320×2868, ipad 2064×2752)
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const base = process.argv[2] || 'http://localhost:8081';
const out = path.resolve(process.argv[3] || 'store-assets/.raw');
const only = process.argv[4]; // optional: iphone | ipad

const DEVICES = {
  // iPhone 6.9" (16/17 Pro Max): 440×956 pt @3x; status bar / Dynamic Island + home indicator insets.
  iphone: { width: 440, height: 956, scale: 3, insets: { top: 62, bottom: 34, left: 0, right: 0 } },
  // iPad Pro 13": 1032×1376 pt @2x.
  ipad: { width: 1032, height: 1376, scale: 2, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
};

const T = {
  en: { bots: 'Play with bots', start: 'Start game', host: 'Host online table', open: 'Open table', turn: 'Your turn', chat: 'Quick chat', name: 'Sam' },
  ar: { bots: 'العب مع الكمبيوتر', start: 'ابدأ اللعب', host: 'استضف طاولة أونلاين', open: 'افتح الطاولة', turn: 'دورك', chat: 'دردشة سريعة', name: 'سالم' },
};
const CARD_LABEL = /of (spades|hearts|diamonds|clubs)|سبيت|هاص|ديمن|شيريا/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(p, test, ms = 30000, step = 250) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await test()) return true;
    await sleep(step);
  }
  return false;
}
const bodyText = (p) => p.evaluate(() => document.body.innerText);

/** Hand cards you can play now (enabled card buttons), left to right. */
async function playableCards(p) {
  const all = await p.$$('[role="button"][aria-label]');
  const out = [];
  for (const el of all) {
    const label = (await el.getAttribute('aria-label')) || '';
    if (!CARD_LABEL.test(label) || (await el.getAttribute('aria-disabled')) === 'true') continue;
    const box = await el.boundingBox();
    if (box) out.push({ el, box });
  }
  return out.sort((a, b) => a.box.x - b.box.x);
}

/** Tap a card twice (select, then play) until it's no longer your turn. */
async function playOneCard(p, t) {
  for (const c of await playableCards(p)) {
    await p.mouse.click(c.box.x + 10, c.box.y + 20);
    await sleep(120);
    await p.mouse.click(c.box.x + 10, c.box.y + 20);
    await sleep(350);
    if (!(await bodyText(p)).includes(t.turn)) return true;
  }
  return false;
}

async function startBots(p, t, game) {
  await p.goto(`${base}/${game}`);
  await p.getByText(t.bots).first().waitFor();
  await p.getByText(t.bots).first().click();
  await p.getByText(t.start).first().click();
  await sleep(1500);
}

/** Hakem: pick the suit we hold most of (the trump buttons are single suit symbols). */
async function pickTrumpIfAsked(p) {
  const suits = p.locator('[role="button"][aria-label]').filter({ hasText: /^[♠♥♦♣]$/ });
  if (await suits.count()) {
    await suits.first().click();
    return true;
  }
  return false;
}

async function capture(deviceName, lang) {
  const dev = DEVICES[deviceName];
  const t = T[lang];
  const dir = path.join(out, deviceName, lang);
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: dev.width, height: dev.height }, deviceScaleFactor: dev.scale });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: dev.insets }).catch(() => {});
  await page.goto(`${base}/robots.txt`);
  await page.evaluate(([l, n]) => localStorage.setItem('majlis.settings.v1', JSON.stringify({ lang: l, name: n, turnSeconds: 0, botSpeed: 'normal', sound: false })), [lang, t.name]);
  const shot = async (name) => {
    await page.screenshot({ path: path.join(dir, `${name}.png`) });
    console.log(`  ${deviceName}/${lang}/${name}`);
  };
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      console.warn(`  ! ${deviceName}/${lang}/${name}: ${e.message.split('\n')[0]}`);
    }
  };

  await step('1-home', async () => {
    await page.goto(`${base}/`);
    await sleep(2500);
    await shot('1-home');
  });

  await step('2-baloot', async () => {
    // Baloot bidding: wait for our bid turn (Pass / Hokum / Sun buttons with the buyer card).
    await startBots(page, t, 'baloot');
    const ok = await until(page, async () => (await bodyText(page)).includes(t.turn) || (await page.getByText(lang === 'ar' ? 'بس' : 'Pass', { exact: true }).count()) > 0, 30000);
    if (!ok) throw new Error('no bidding turn');
    await sleep(600);
    await shot('2-baloot');
  });

  await step('3-online', async () => {
    await page.goto(`${base}/baloot`);
    await page.getByText(t.host).first().waitFor();
    await page.getByText(t.host).first().click();
    await page.getByText(t.open).first().click();
    if (!(await until(page, async () => /\b[A-Z2-9]{5}\b/.test(await bodyText(page)), 15000))) throw new Error('no room code (is the relay running?)');
    await sleep(800);
    await shot('3-online');
  });

  await step('4-hokm + 6-summary', async () => {
    await startBots(page, t, 'hokm');
    let turns = 0;
    let shotTrick = false;
    const end = Date.now() + 150000;
    while (Date.now() < end) {
      const txt = await bodyText(page);
      if (/Next Hakem|الحاكم التالي/.test(txt)) {
        // Hand summary modal (tricks, points, next Hakem).
        await sleep(400);
        await shot('6-summary');
        break;
      }
      if (await pickTrumpIfAsked(page)) {
        await sleep(800);
        continue;
      }
      if (txt.includes(t.turn) && (await playableCards(page)).length) {
        turns++;
        if (!shotTrick && turns >= 3) {
          // A trick in progress: send an emoji to the table and lift a card.
          await page.getByLabel(t.chat).click();
          await sleep(300);
          await page.getByLabel('😎').click();
          await sleep(500);
          const [c] = await playableCards(page);
          if (c) await page.mouse.click(c.box.x + 10, c.box.y + 20);
          await sleep(700);
          await shot('4-hokm');
          shotTrick = true;
          if (c) await page.mouse.click(c.box.x + 10, c.box.y + 20); // play it
          await sleep(400);
          continue;
        }
        await playOneCard(page, t);
      }
      await sleep(250);
    }
  });

  await step('5-basra', async () => {
    await startBots(page, t, 'basra');
    if (!(await until(page, async () => (await bodyText(page)).includes(t.turn) && (await playableCards(page)).length > 0, 40000))) throw new Error('no Basra turn');
    // Lift each card in turn and keep the first that previews a capture (floor cards light up).
    // (Tapping another card moves the selection; only a second tap on the same card plays it.)
    const cards = await playableCards(page);
    let found = false;
    for (const c of cards) {
      await page.mouse.click(c.box.x + 10, c.box.y + 20);
      await sleep(350);
      if (/Takes|Sweep|تاخذ|كنس|تكنس/.test(await bodyText(page))) {
        found = true;
        break;
      }
    }
    if (!found && cards[0]) await page.mouse.click(cards[0].box.x + 10, cards[0].box.y + 20);
    await sleep(500);
    await shot('5-basra');
  });

  await browser.close();
}

(async () => {
  for (const d of Object.keys(DEVICES)) {
    if (only && d !== only) continue;
    for (const lang of ['en', 'ar']) {
      console.log(`${d} ${lang}`);
      await capture(d, lang);
    }
  }
})();
