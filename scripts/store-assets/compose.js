#!/usr/bin/env node
/**
 * Step 2 of the store screenshots: frames the raw captures (capture.js) with a caption on the brand
 * background, at every size the stores ask for, in English and Arabic. Also writes the Arabic Play
 * feature graphic, the Play hi-res icon and an overview sheet.
 *
 *   node scripts/store-assets/compose.js store-assets/.raw store-assets
 *
 * Output (JPEG, no transparency — accepted by both stores):
 *   app-store/<lang>/iphone-6.9/NN-name.jpg   1320×2868  (App Store 6.9" display, required)
 *   app-store/<lang>/ipad-13/NN-name.jpg      2064×2752  (App Store 13" iPad, required with tablet support)
 *   google-play/<lang>/phone/NN-name.jpg      1080×1920
 *   google-play/<lang>/tablet/NN-name.jpg     1536×2048  (7" and 10" tablet slots)
 *   google-play/feature-graphic-<lang>.png    1024×500
 *   google-play/icon-512.png                  512×512
 *   overview.jpg                              all iPhone screenshots on one sheet (review)
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const raw = path.resolve(process.argv[2] || 'store-assets/.raw');
const out = path.resolve(process.argv[3] || 'store-assets');

const font = (w) => 'data:font/ttf;base64,' + fs.readFileSync(path.join(root, `node_modules/@expo-google-fonts/cairo/${w}/Cairo_${w}.ttf`)).toString('base64');
const CSS = `
@font-face { font-family: CairoB; src: url('${font('900Black')}'); }
@font-face { font-family: CairoS; src: url('${font('700Bold')}'); }
html,body{margin:0;padding:0}`;

/** Captions: short, true to the app (only features it has). */
const CAPTIONS = {
  '1-home': {
    en: ['Your majlis card games', 'Baloot, Tarneeb, Trix, 400, Basra, Hokm and more'],
    ar: ['ألعاب ورق المجلس في جوالك', 'بلوت، طرنيب، تركس، أربعمية، باصرة، حكم والمزيد'],
  },
  '2-baloot': {
    en: ['Saudi Baloot, real rules', 'Hokum, Sun, Ashkal, projects and doubling to Qahwa'],
    ar: ['بلوت سعودي بقوانينه', 'حكم، صن، أشكال، مشاريع، ودبل لين القهوة'],
  },
  '3-online': {
    en: ['Play with friends online', 'Share a room code — bots fill any empty seat'],
    ar: ['العب مع ربعك أونلاين', 'شارك رمز الغرفة والكمبيوتر يكمّل الناقص'],
  },
  '4-hokm': {
    en: ['Smart bots that count cards', 'Play any time — with quick chat and emoji'],
    ar: ['كمبيوتر ذكي يحسب الورق', 'العب متى ما تبي، مع دردشة سريعة وإيموجي'],
  },
  '5-basra': {
    en: ['See every capture first', 'Basra, Hand, Shayeb, Spades, Hearts and more'],
    ar: ['شوف الأكلة قبل ما تلعب', 'باصرة، هاند، الشايب، سبيدز، هارتس والمزيد'],
  },
  '6-summary': {
    en: ['Score sheets like on paper', 'Every round and every point, in Arabic and English'],
    ar: ['نشرة مثل نشرة الورق', 'كل جولة وكل نقطة، بالعربي والإنجليزي'],
  },
};

const TARGETS = [
  { store: 'app-store', slot: 'iphone-6.9', source: 'iphone', w: 1320, h: 2868 },
  { store: 'app-store', slot: 'ipad-13', source: 'ipad', w: 2064, h: 2752 },
  { store: 'google-play', slot: 'phone', source: 'iphone', w: 1080, h: 1920 },
  { store: 'google-play', slot: 'tablet', source: 'ipad', w: 1536, h: 2048 },
];

function page({ w, h, img, imgW, imgH, title, sub, rtl }) {
  const tablet = imgW / imgH > 0.6;
  const pad = Math.round(w * 0.06);
  const titleSize = Math.round(w * (tablet ? 0.058 : 0.074));
  const subSize = Math.round(w * (tablet ? 0.03 : 0.038));
  const bezel = Math.round(w * (tablet ? 0.018 : 0.022));
  // The device is fitted under the caption *after* the caption is measured (headlines can wrap).
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
  body{width:${w}px;height:${h}px;overflow:hidden;position:relative;
    background:radial-gradient(circle at 50% 18%,#1F7A5A 0%,#11553F 45%,#0B3D2E 80%);}
  .suits{position:absolute;inset:0;opacity:.06;font-size:${Math.round(w * 0.09)}px;color:#fff;line-height:1.6;word-spacing:${Math.round(w * 0.05)}px;
    text-align:center;overflow:hidden;font-family:DejaVu Sans,sans-serif}
  .cap{position:absolute;left:${pad}px;right:${pad}px;top:${Math.round(pad * 0.9)}px;text-align:center;direction:${rtl ? 'rtl' : 'ltr'}}
  h1{margin:0;font-family:CairoB;font-weight:900;font-size:${titleSize}px;line-height:1.2;color:#F6E7B4;text-wrap:balance;text-shadow:0 ${Math.round(w * 0.003)}px ${Math.round(w * 0.012)}px rgba(0,0,0,.35)}
  p{margin:${Math.round(subSize * 0.35)}px 0 0;font-family:CairoS;font-size:${subSize}px;line-height:1.4;color:#D8E8E0;text-wrap:balance}
  .device{position:absolute;left:50%;transform:translateX(-50%);padding:${bezel}px;
    background:linear-gradient(160deg,#2b2f2e,#0b0e0d);box-shadow:0 ${Math.round(w * 0.02)}px ${Math.round(w * 0.05)}px rgba(0,0,0,.45),inset 0 0 0 ${Math.max(2, Math.round(w * 0.002))}px rgba(212,160,23,.55)}
  .device img{display:block}
  </style></head><body>
  <div class="suits">${'♠ ♥ ♦ ♣ '.repeat(60)}</div>
  <div class="cap"><h1>${title}</h1><p>${sub}</p></div>
  <div class="device"><img src="file://${img}"></div>
  <script>
    document.fonts.ready.then(() => {
      const cap = document.querySelector('.cap').getBoundingClientRect();
      const top = Math.round(cap.bottom + ${pad} * 0.7);
      const maxW = ${w} - ${pad} * 2 - ${bezel} * 2, maxH = ${h} - top - ${pad} * 0.8 - ${bezel} * 2;
      const k = Math.min(maxW / ${imgW}, maxH / ${imgH});
      const sw = Math.round(${imgW} * k), sh = Math.round(${imgH} * k), r = Math.round(sw * ${tablet ? 0.035 : 0.11});
      const dev = document.querySelector('.device'), im = dev.querySelector('img');
      Object.assign(im.style, { width: sw + 'px', height: sh + 'px', borderRadius: r + 'px' });
      Object.assign(dev.style, { top: top + 'px', borderRadius: (r + ${bezel}) + 'px' });
      window.__ready = true;
    });
  </script>
  </body></html>`;
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'store-compose-'));
  const p = await browser.newPage();
  const made = [];
  for (const t of TARGETS) {
    for (const lang of ['en', 'ar']) {
      const srcDir = path.join(raw, t.source, lang);
      if (!fs.existsSync(srcDir)) continue;
      const dest = path.join(out, t.store, lang, t.slot);
      fs.mkdirSync(dest, { recursive: true });
      for (const f of fs.readdirSync(srcDir).filter((f) => f.endsWith('.png')).sort()) {
        const key = f.replace(/\.png$/, '');
        const cap = CAPTIONS[key]?.[lang];
        if (!cap) continue;
        const img = path.join(srcDir, f);
        const { w: imgW, h: imgH } = pngSize(img);
        const html = path.join(tmp, `${t.slot}-${lang}-${key}.html`);
        fs.writeFileSync(html, page({ w: t.w, h: t.h, img, imgW, imgH, title: cap[0], sub: cap[1], rtl: lang === 'ar' }));
        await p.setViewportSize({ width: t.w, height: t.h });
        await p.goto('file://' + html);
        await p.waitForFunction(() => window.__ready === true);
        await p.waitForTimeout(80);
        const file = path.join(dest, `0${key}.jpg`);
        await p.screenshot({ path: file, type: 'jpeg', quality: 90 });
        made.push(file);
      }
    }
  }

  // Google Play: hi-res icon and an Arabic feature graphic (the English one is assets/store/feature-graphic.png).
  const gp = path.join(out, 'google-play');
  fs.mkdirSync(gp, { recursive: true });
  fs.copyFileSync(path.join(root, 'public/icon-512.png'), path.join(gp, 'icon-512.png'));
  fs.copyFileSync(path.join(root, 'assets/store/feature-graphic.png'), path.join(gp, 'feature-graphic-en.png'));
  const fanImg = path.join(root, 'public/icon-maskable-512.png');
  const fg = path.join(tmp, 'fg-ar.html');
  fs.writeFileSync(fg, `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
    body{width:1024px;height:500px;display:flex;align-items:center;gap:48px;padding:0 64px;box-sizing:border-box;direction:rtl;
      background:radial-gradient(circle at 75% 40%,#1F7A5A,#0B3D2E 75%)}
    img{width:330px;height:330px;border-radius:72px;box-shadow:0 18px 40px rgba(0,0,0,.4)}
    h1{margin:0;font-family:CairoB;font-size:86px;line-height:1.1;color:#F2C14E}
    h2{margin:6px 0 0;font-family:CairoB;font-size:46px;color:#F6E7B4}
    p{margin:12px 0 0;font-family:CairoS;font-size:27px;color:#D8E8E0;line-height:1.5}</style></head><body>
    <img src="file://${fanImg}"><div><h1>مجلس الورق</h1><h2>Majlis Cards</h2>
    <p>بلوت · طرنيب · تركس · أربعمية · باصرة · حكم<br>سبيدز · هارتس · هاند · الشايب</p></div></body></html>`);
  await p.setViewportSize({ width: 1024, height: 500 });
  await p.goto('file://' + fg);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(120);
  await p.screenshot({ path: path.join(gp, 'feature-graphic-ar.png') });

  // Overview sheet: every iPhone screenshot, English row then Arabic row.
  const rows = ['en', 'ar'].map((lang) => {
    const dir = path.join(out, 'app-store', lang, 'iphone-6.9');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort().map((f) => path.join(dir, f)) : [];
  });
  const cols = Math.max(...rows.map((r) => r.length), 1);
  const tw = 300, th = Math.round((300 * 2868) / 1320), gap = 24;
  const ow = cols * tw + (cols + 1) * gap, oh = 2 * th + 3 * gap + 80;
  const ov = path.join(tmp, 'overview.html');
  fs.writeFileSync(ov, `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
    body{width:${ow}px;height:${oh}px;background:#0B3D2E;font-family:CairoS;color:#F6E7B4}
    .t{padding:${gap}px ${gap}px 0;font-size:30px}
    .r{display:flex;gap:${gap}px;padding:${gap}px ${gap}px 0}
    img{width:${tw}px;height:${th}px;border-radius:12px}</style></head><body>
    <div class="t">Majlis Cards — App Store screenshots (iPhone 6.9″): English · العربية</div>
    ${rows.map((r) => `<div class="r">${r.map((f) => `<img src="file://${f}">`).join('')}</div>`).join('')}
    </body></html>`);
  await p.setViewportSize({ width: ow, height: oh });
  await p.goto('file://' + ov);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(out, 'overview.jpg'), type: 'jpeg', quality: 85 });

  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`compose: ${made.length} screenshots, feature graphics, icon, overview → ${path.relative(root, out)}`);
})();
