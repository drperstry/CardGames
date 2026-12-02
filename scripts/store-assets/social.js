#!/usr/bin/env node
/**
 * Social media posts (1080×1080: Instagram, Facebook, X) from the raw store captures, EN + AR:
 * caption beside a framed phone screenshot. Stories/Reels/TikTok covers can use the Google Play
 * phone screenshots (1080×1920) as they are.
 *
 *   node scripts/store-assets/social.js store-assets/.raw store-assets/social
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const raw = path.resolve(process.argv[2] || 'store-assets/.raw');
const out = path.resolve(process.argv[3] || 'store-assets/social');

const POSTS = [
  { key: '1-home', en: ['Ten majlis card games', 'in one app'], ar: ['عشر ألعاب ورق', 'في تطبيق واحد'] },
  { key: '2-baloot', en: ['Saudi Baloot', 'with real rules'], ar: ['بلوت سعودي', 'بقوانينه'] },
  { key: '3-online', en: ['Your majlis,', 'online'], ar: ['مجلسك', 'أونلاين'] },
  { key: '4-hokm', en: ['Bots that', 'count cards'], ar: ['كمبيوتر', 'يحسب الورق'] },
];
const TAG = {
  en: 'Baloot · Tarneeb · Trix · 400 · Basra · Hokm · Spades · Hearts · Hand · Shayeb',
  ar: 'بلوت · طرنيب · تركس · أربعمية · باصرة · حكم · سبيدز · هارتس · هاند · الشايب',
};
const NAME = { en: 'Majlis Cards', ar: 'مجلس الورق' };
const FOOT = { en: 'iPhone · Android · Web', ar: 'آيفون · أندرويد · الويب' };

const b64 = (f) => fs.readFileSync(f).toString('base64');
const font = (w) => `data:font/ttf;base64,${b64(path.join(root, `node_modules/@expo-google-fonts/cairo/${w}/Cairo_${w}.ttf`))}`;
const CSS = `@font-face{font-family:CairoB;src:url('${font('900Black')}')}@font-face{font-family:CairoS;src:url('${font('700Bold')}')}html,body{margin:0}`;

function post(img, lines, lang) {
  const rtl = lang === 'ar';
  const icon = `data:image/png;base64,${b64(path.join(root, 'public/icon-512.png'))}`;
  const shot = `data:image/png;base64,${b64(img)}`;
  return `<div style="width:1080px;height:1080px;position:relative;overflow:hidden;direction:${rtl ? 'rtl' : 'ltr'};
      background:radial-gradient(circle at ${rtl ? '75%' : '25%'} 35%,#1F7A5A,#11553F 50%,#0B3D2E 85%)">
    <div style="position:absolute;inset:0;opacity:.06;font-size:96px;color:#fff;line-height:1.6;word-spacing:50px;text-align:center;font-family:DejaVu Sans,sans-serif">${'♠ ♥ ♦ ♣ '.repeat(30)}</div>
    <div style="position:absolute;top:84px;${rtl ? 'right' : 'left'}:72px;width:520px">
      <div style="display:flex;align-items:center;gap:18px"><img src="${icon}" style="width:84px;height:84px;border-radius:20px">
        <div style="font-family:CairoB;font-size:40px;color:#F2C14E">${NAME[lang]}</div></div>
      <div style="font-family:CairoB;font-size:${rtl ? 88 : 80}px;line-height:1.15;color:#F6E7B4;margin-top:56px">${lines.join('<br>')}</div>
      <div style="font-family:CairoS;font-size:28px;line-height:1.6;color:#D8E8E0;margin-top:34px">${TAG[lang]}</div>
      <div style="font-family:CairoS;font-size:26px;color:#F2C14E;margin-top:34px">${FOOT[lang]}</div>
    </div>
    <div style="position:absolute;top:70px;${rtl ? 'left' : 'right'}:64px;padding:12px;border-radius:52px;
        background:linear-gradient(160deg,#2b2f2e,#0b0e0d);box-shadow:0 26px 60px rgba(0,0,0,.5),inset 0 0 0 3px rgba(212,160,23,.55)">
      <img src="${shot}" style="display:block;width:396px;height:860px;border-radius:42px">
    </div>
  </div>`;
}

(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  let n = 0;
  for (const lang of ['en', 'ar']) {
    fs.mkdirSync(path.join(out, lang), { recursive: true });
    for (const [i, def] of POSTS.entries()) {
      const img = path.join(raw, 'iphone', lang, `${def.key}.png`);
      if (!fs.existsSync(img)) continue;
      await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${post(img, def[lang], lang)}</body></html>`);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(100);
      await p.screenshot({ path: path.join(out, lang, `post-${i + 1}-${def.key.replace(/^\d-/, '')}.jpg`), type: 'jpeg', quality: 90 });
      n++;
    }
  }
  await browser.close();
  console.log(`social: ${n} posts → ${path.relative(root, out)}`);
})();
