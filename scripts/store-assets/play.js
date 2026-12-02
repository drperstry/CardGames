/**
 * Shared helpers for driving the web build like a player (store screenshots and preview videos).
 * The web build renders the same React Native screens as the iOS/Android apps.
 */
const T = {
  en: { bots: 'Play with bots', start: 'Start game', host: 'Host online table', open: 'Open table', turn: 'Your turn', chat: 'Quick chat', name: 'Sam', hokum: 'Hokum', pass: 'Pass' },
  ar: { bots: 'العب مع الكمبيوتر', start: 'ابدأ اللعب', host: 'استضف طاولة أونلاين', open: 'افتح الطاولة', turn: 'دورك', chat: 'دردشة سريعة', name: 'سالم', hokum: 'حكم', pass: 'بس' },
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
async function playOneCard(p, t, pause = 120) {
  for (const c of await playableCards(p)) {
    await p.mouse.click(c.box.x + 10, c.box.y + 20);
    await sleep(pause);
    await p.mouse.click(c.box.x + 10, c.box.y + 20);
    await sleep(350);
    if (!(await bodyText(p)).includes(t.turn)) return true;
  }
  return false;
}

async function startBots(p, base, t, game) {
  await p.goto(`${base}/${game}`);
  await p.getByText(t.bots).first().waitFor();
  await p.getByText(t.bots).first().click();
  await p.getByText(t.start).first().click();
  await sleep(1500);
}

/** Hakem: pick a trump (the trump buttons are single suit symbols). */
async function pickTrumpIfAsked(p) {
  const suits = p.locator('[role="button"][aria-label]').filter({ hasText: /^[♠♥♦♣]$/ });
  if (await suits.count()) {
    await suits.first().click();
    return true;
  }
  return false;
}

/** Fresh player settings for a capture (no turn timer, sound off). */
async function setPlayer(p, base, lang, extra = {}) {
  await p.goto(`${base}/robots.txt`);
  await p.evaluate(
    ([l, n, x]) => localStorage.setItem('majlis.settings.v1', JSON.stringify({ lang: l, name: n, turnSeconds: 0, botSpeed: 'normal', sound: false, ...x })),
    [lang, T[lang].name, extra],
  );
}

module.exports = { T, CARD_LABEL, sleep, until, bodyText, playableCards, playOneCard, startBots, pickTrumpIfAsked, setPlayer };
