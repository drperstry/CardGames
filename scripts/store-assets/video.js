#!/usr/bin/env node
/**
 * Store videos from real gameplay in the web build (same React Native screens as the apps):
 *  - App Store app preview, iPhone 6.9" (886×1920, ≤30 s, 30 fps, H.264 High@4.0 ~11 Mbps,
 *    stereo AAC 256 kbps — Apple requires an audio track), per language;
 *  - Google Play promo video, 1920×1080 (upload to YouTube: public/unlisted, no ads, not
 *    age-restricted; paste the URL into Play Console), per language.
 *
 * Apple asks for footage "captured on device": these are faithful to the app UI, but re-record the
 * App Store preview on the iOS Simulator before submitting if review flags it (store-assets/README.md).
 *
 *   npx expo export --platform web && npx expo serve     # web build on :8081
 *   node scripts/store-assets/video.js http://localhost:8081 store-assets
 *
 * Needs ffmpeg with libx264 on PATH.
 */
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { T, sleep, until, bodyText, playableCards, playOneCard, startBots, pickTrumpIfAsked, setPlayer } = require('./play');

const root = path.resolve(__dirname, '..', '..');
const base = process.argv[2] || 'http://localhost:8081';
const out = path.resolve(process.argv[3] || 'store-assets');
const W = 886, H = 1920; // App Store iPhone 6.9" preview, portrait
const FADE = 0.4; // dissolve between clips

const CAPTIONS = {
  home: { en: 'Ten majlis card games', ar: 'عشر ألعاب ورق من المجلس' },
  baloot: { en: 'Saudi Baloot, real rules', ar: 'بلوت سعودي بقوانينه' },
  hokm: { en: 'Smart bots that count cards', ar: 'كمبيوتر ذكي يحسب الورق' },
  basra: { en: 'See every capture first', ar: 'شوف الأكلة قبل ما تلعب' },
};
const SUBS = {
  en: ['Baloot · Tarneeb · Trix · 400 · Basra · Hokm', 'Spades · Hearts · Hand · Shayeb', 'Online with friends or against bots'],
  ar: ['بلوت · طرنيب · تركس · أربعمية · باصرة · حكم', 'سبيدز · هارتس · هاند · الشايب', 'أونلاين مع ربعك أو ضد الكمبيوتر'],
};

const font = (w) => 'data:font/ttf;base64,' + fs.readFileSync(path.join(root, `node_modules/@expo-google-fonts/cairo/${w}/Cairo_${w}.ttf`)).toString('base64');
const CSS = `@font-face{font-family:CairoB;src:url('${font('900Black')}')}@font-face{font-family:CairoS;src:url('${font('700Bold')}')}html,body{margin:0;padding:0;background:transparent}`;
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const X264 = ['-c:v', 'libx264', '-profile:v', 'high', '-level:v', '4.0', '-pix_fmt', 'yuv420p', '-preset', 'slow'];

/** Record the page with the Chrome screencast while `fn` runs; returns timed JPEG frames. */
async function record(page, fn) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await sleep(150);
  const t0 = Date.now() / 1000;
  await fn();
  const t1 = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  return { frames: frames.filter((f) => f.t >= t0 - 0.2), t0, t1 };
}

/** Frames → constant-30-fps H.264 clip of exactly `secs`, with the caption pill faded in on top. */
function encodeClip({ frames, t0, t1 }, captionPng, secs, file, tmp) {
  // captionPng null: clean footage (the landscape promo adds its own caption beside it).
  const dir = fs.mkdtempSync(path.join(tmp, 'frames-'));
  const list = [];
  frames.forEach((f, i) => {
    const name = path.join(dir, `${String(i).padStart(5, '0')}.jpg`);
    fs.writeFileSync(name, Buffer.from(f.data, 'base64'));
    const next = i + 1 < frames.length ? frames[i + 1].t : t1;
    list.push(`file '${name}'`, `duration ${Math.max(0.001, next - Math.max(f.t, t0)).toFixed(4)}`);
  });
  list.push(`file '${path.join(dir, `${String(frames.length - 1).padStart(5, '0')}.jpg`)}'`);
  fs.writeFileSync(path.join(dir, 'list.txt'), list.join('\n'));
  ffmpeg([
    '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'),
    ...(captionPng ? ['-loop', '1', '-i', captionPng] : []),
    '-filter_complex',
    `[0:v]fps=30,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x0B3D2E,setsar=1` +
      (captionPng ? `[v];[1:v]format=rgba,fade=in:st=0.25:d=0.45:alpha=1[c];[v][c]overlay=(W-w)/2:18:shortest=1,format=yuv420p` : ',format=yuv420p'),
    '-t', String(secs), '-r', '30', ...X264, '-b:v', '11M', '-maxrate', '12M', '-bufsize', '24M', '-an', file,
  ]);
}

/** Join clips with dissolves and add the stereo AAC track Apple requires (silent). */
function join(clips, secs, file, bitrate) {
  const inputs = clips.flatMap((c) => ['-i', c]);
  let chain = '';
  let prev = '[0:v]';
  let offset = 0;
  for (let i = 1; i < clips.length; i++) {
    offset += secs[i - 1] - FADE;
    const label = i === clips.length - 1 ? '[vout]' : `[x${i}]`;
    chain += `${prev}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}${label};`;
    prev = label;
  }
  const total = secs.reduce((a, b) => a + b, 0) - FADE * (clips.length - 1);
  ffmpeg([
    ...inputs, '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-filter_complex', chain.replace(/;$/, ''), '-map', '[vout]', '-map', `${clips.length}:a`,
    '-t', total.toFixed(3), '-r', '30', ...X264, '-b:v', bitrate, '-maxrate', '12M', '-bufsize', '24M',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', file,
  ]);
  return total;
}

async function renderPng(browser, html, w, h, file, transparent = true) {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(100);
  await p.screenshot({ path: file, omitBackground: transparent });
  await p.close();
}

/** Caption pill for the top of the portrait preview (sits in the status-bar area). */
const pill = (text, rtl) =>
  `<div style="width:${W}px;height:150px;display:flex;align-items:flex-start;justify-content:center">
    <div style="margin-top:6px;padding:10px 34px;border-radius:999px;background:rgba(8,30,23,.86);border:3px solid rgba(242,193,78,.75);
      font-family:CairoB;font-size:50px;line-height:1.35;color:#F6E7B4;direction:${rtl ? 'rtl' : 'ltr'};box-shadow:0 8px 24px rgba(0,0,0,.35)">${text}</div></div>`;

/** Landscape promo background (1920×1080): caption panel + device bezel; the clip goes in the bezel. */
function landscape(caption, lang, phone) {
  const rtl = lang === 'ar';
  const icon = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'public/icon-512.png')).toString('base64');
  return `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;
      background:radial-gradient(circle at ${rtl ? '70%' : '30%'} 40%,#1F7A5A,#11553F 45%,#0B3D2E 80%)">
    <div style="position:absolute;top:0;bottom:0;${rtl ? 'right' : 'left'}:120px;width:1000px;display:flex;flex-direction:column;justify-content:center;
        direction:${rtl ? 'rtl' : 'ltr'};text-align:${rtl ? 'right' : 'left'}">
      <div style="display:flex;align-items:center;gap:28px"><img src="${icon}" style="width:120px;height:120px;border-radius:28px">
        <div style="font-family:CairoB;font-size:64px;color:#F2C14E">${rtl ? 'مجلس الورق' : 'Majlis Cards'}</div></div>
      <div style="font-family:CairoB;font-size:96px;line-height:1.15;color:#F6E7B4;margin-top:40px">${caption}</div>
      <div style="font-family:CairoS;font-size:40px;line-height:1.55;color:#D8E8E0;margin-top:28px">${SUBS[lang].join('<br>')}</div>
    </div>
    <div style="position:absolute;left:${phone.x - phone.b}px;top:${phone.y - phone.b}px;width:${phone.w + 2 * phone.b}px;height:${phone.h + 2 * phone.b}px;
      border-radius:${phone.r + phone.b}px;background:linear-gradient(160deg,#2b2f2e,#0b0e0d);box-shadow:0 30px 70px rgba(0,0,0,.5),inset 0 0 0 3px rgba(212,160,23,.55)"></div>
  </div>`;
}

async function clipsFor(browser, lang, tmp) {
  const t = T[lang];
  const page = await browser.newPage({ viewport: { width: W / 2, height: H / 2 }, deviceScaleFactor: 2 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom: 34, left: 0, right: 0 } }).catch(() => {});
  await setPlayer(page, base, lang);
  const clips = [];
  const take = async (key, secs, fn) => {
    const cap = path.join(tmp, `cap-${lang}-${key}.png`);
    await renderPng(browser, pill(CAPTIONS[key][lang], lang === 'ar'), W, 150, cap);
    const rec = await record(page, fn);
    const file = path.join(tmp, `clip-${lang}-${key}.mp4`);
    const clean = path.join(tmp, `clean-${lang}-${key}.mp4`);
    encodeClip(rec, cap, secs, file, tmp);
    encodeClip(rec, null, secs, clean, tmp);
    clips.push({ key, file, clean, secs });
    console.log(`  ${lang}/${key}: ${rec.frames.length} frames`);
  };

  // 1. Home: the game list, scrolled, then into Baloot.
  await page.goto(`${base}/`);
  await sleep(2200);
  await take('home', 4.6, async () => {
    await sleep(1300);
    for (let i = 0; i < 14; i++) {
      await page.mouse.move(W / 4, H / 4);
      await page.mouse.wheel(0, 32);
      await sleep(70);
    }
    await sleep(900);
    for (let i = 0; i < 14; i++) {
      await page.mouse.wheel(0, -32);
      await sleep(40);
    }
    await sleep(600);
  });

  // 2. Baloot: start, the deal, the buyer card and our bid.
  await page.goto(`${base}/baloot`);
  await page.getByText(t.bots).first().waitFor();
  await take('baloot', 8.2, async () => {
    await sleep(500);
    await page.getByText(t.bots).first().click();
    await sleep(900);
    await page.getByText(t.start).first().click();
    const end = Date.now() + 7000;
    await until(page, async () => (await page.getByText(t.pass, { exact: true }).count()) > 0, 6000, 150);
    await sleep(1100);
    const hokum = page.locator('[role="button"]').filter({ hasText: new RegExp(`^${t.hokum}`) });
    if (await hokum.count()) await hokum.first().click();
    else if (await page.getByText(t.pass, { exact: true }).count()) await page.getByText(t.pass, { exact: true }).first().click();
    await sleep(Math.max(0, end - Date.now()));
  });

  // 3. Hokm: tricks against the bots, an emoji to the table.
  await startBots(page, base, t, 'hokm');
  await until(page, async () => (await pickTrumpIfAsked(page)) || (await bodyText(page)).includes(t.turn), 12000);
  await sleep(800);
  await take('hokm', 8.2, async () => {
    const end = Date.now() + 7800;
    let sent = false;
    while (Date.now() < end) {
      if (await pickTrumpIfAsked(page)) {
        await sleep(600);
        continue;
      }
      if ((await bodyText(page)).includes(t.turn) && (await playableCards(page)).length) {
        if (!sent) {
          await page.getByLabel(t.chat).click();
          await sleep(350);
          await page.getByLabel('😎').click();
          sent = true;
          await sleep(500);
        }
        await playOneCard(page, t, 500);
      }
      await sleep(150);
    }
  });

  // 4. Basra: lift a card that captures, then play it.
  await startBots(page, base, t, 'basra');
  await until(page, async () => (await bodyText(page)).includes(t.turn) && (await playableCards(page)).length > 0, 30000);
  await take('basra', 6.6, async () => {
    await sleep(500);
    const cards = await playableCards(page);
    let pick = cards[0];
    for (const c of cards) {
      await page.mouse.click(c.box.x + 10, c.box.y + 20);
      await sleep(450);
      if (/Takes|Sweep|تاخذ|تكنس/.test(await bodyText(page))) {
        pick = c;
        break;
      }
    }
    await sleep(900);
    if (pick) await page.mouse.click(pick.box.x + 10, pick.box.y + 20);
    await sleep(4200);
  });
  await page.close();
  return clips;
}

(async () => {
  const browser = await chromium.launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'store-video-'));
  for (const lang of ['en', 'ar']) {
    console.log(lang);
    const clips = await clipsFor(browser, lang, tmp);

    // App Store app preview (portrait).
    const asDir = path.join(out, 'app-store', lang);
    fs.mkdirSync(asDir, { recursive: true });
    const preview = path.join(asDir, 'app-preview-iphone-6.9.mp4');
    const secs = join(clips.map((c) => c.file), clips.map((c) => c.secs), preview, '11M');
    console.log(`  ${path.relative(root, preview)} (${secs.toFixed(1)} s)`);

    // Google Play promo (landscape): each clip in a bezel beside its caption.
    const phone = { w: 443, h: 960, b: 14, r: 48, y: 60 };
    phone.x = lang === 'ar' ? 200 : 1920 - 200 - phone.w;
    const mask = path.join(tmp, 'mask.png');
    await renderPng(browser, `<div style="width:${phone.w}px;height:${phone.h}px;border-radius:${phone.r}px;background:#fff"></div>`, phone.w, phone.h, mask);
    const wide = [];
    for (const c of clips) {
      const bg = path.join(tmp, `bg-${lang}-${c.key}.png`);
      await renderPng(browser, landscape(CAPTIONS[c.key][lang], lang, phone), 1920, 1080, bg, false);
      const file = path.join(tmp, `wide-${lang}-${c.key}.mp4`);
      ffmpeg([
        '-loop', '1', '-i', bg, '-i', c.clean, '-loop', '1', '-i', mask,
        '-filter_complex',
        `[1:v]scale=${phone.w}:${phone.h},format=rgba[v];[2:v]format=gray,scale=${phone.w}:${phone.h}[m];` +
          `[v][m]alphamerge[vm];[0:v][vm]overlay=${phone.x}:${phone.y}:shortest=1,format=yuv420p`,
        '-t', String(c.secs), '-r', '30', ...X264, '-b:v', '8M', '-an', file,
      ]);
      wide.push(file);
    }
    const gp = path.join(out, 'google-play');
    fs.mkdirSync(gp, { recursive: true });
    const promo = path.join(gp, `promo-video-${lang}.mp4`);
    const s2 = join(wide, clips.map((c) => c.secs), promo, '8M');
    console.log(`  ${path.relative(root, promo)} (${s2.toFixed(1)} s)`);
  }
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
})();
