#!/usr/bin/env node
/**
 * Store-policy guard (runs in CI): fails when the app config or dependencies drift away from what the
 * App Store / Google Play listings and privacy declarations say. Update docs/STORE.md and the privacy
 * manifest / data-safety answers *together* with any change this script flags.
 *
 *   node scripts/store-check.js
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const deps = Object.keys({ ...pkg.dependencies });
const problems = [];
const fail = (msg) => problems.push(msg);

// ── Permissions: only what the app uses (privacy policy + store answers depend on it) ──
const ALLOWED_ANDROID = new Set(['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.VIBRATE']);
for (const p of app.android?.permissions ?? []) if (!ALLOWED_ANDROID.has(p)) fail(`android permission not declared in the privacy policy: ${p}`);
for (const p of ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.RECORD_AUDIO']) {
  if (!(app.android?.blockedPermissions ?? []).includes(p)) fail(`android.blockedPermissions should block ${p}`);
}
const usage = Object.keys(app.ios?.infoPlist ?? {}).filter((k) => /UsageDescription$/.test(k));
if (usage.length) fail(`iOS asks for permissions (${usage.join(', ')}) — update the privacy policy and STORE.md first`);

// ── Transport security ──
const ats = app.ios?.infoPlist?.NSAppTransportSecurity;
if (!ats || ats.NSAllowsArbitraryLoads !== false) fail('ios.infoPlist.NSAppTransportSecurity.NSAllowsArbitraryLoads must be false');
if (app.android?.usesCleartextTraffic) fail('android.usesCleartextTraffic must not be enabled');

// ── App Store Connect requirements ──
if (app.ios?.config?.usesNonExemptEncryption !== false) fail('ios.config.usesNonExemptEncryption must be set (false: HTTPS/WSS only)');
const pm = app.ios?.privacyManifests;
if (!pm || pm.NSPrivacyTracking !== false || !Array.isArray(pm.NSPrivacyAccessedAPITypes)) fail('ios.privacyManifests missing or declares tracking');
if (!/^\d+\.\d+\.\d+$/.test(app.version)) fail(`version "${app.version}" is not x.y.z`);

// ── Icon: 1024×1024 PNG without alpha (App Store rejects transparency) ──
const icon = fs.readFileSync(path.join(root, app.icon));
const w = icon.readUInt32BE(16), h = icon.readUInt32BE(20), colorType = icon[25];
if (w !== 1024 || h !== 1024) fail(`icon must be 1024×1024 (is ${w}×${h})`);
if (colorType === 4 || colorType === 6) fail('icon has an alpha channel — App Store rejects transparent icons');

// ── Payments, ads, tracking ──
// Digital goods (coins, chips, unlocks, subscriptions) must use Apple In-App Purchase / Google Play
// Billing; card-payment SDKs are only allowed for physical goods. Ads or tracking SDKs would change the
// privacy manifest ("no tracking") and the data-safety answers.
const FORBIDDEN = [
  [/^@stripe\/stripe-react-native$|^react-native-paypal|^@paypal\/|braintree|razorpay|^react-native-payments$/, 'card-payment SDK (digital goods must use store billing)'],
  [/google-mobile-ads|admob|^react-native-fbads|applovin|unity-ads|ironsource/i, 'ads SDK (update the privacy manifest + data safety first)'],
  [/^expo-tracking-transparency$|appsflyer|adjust|branch|amplitude|mixpanel|segment|firebase.*analytics|facebook/i, 'tracking/analytics SDK (privacy manifest says no tracking)'],
];
for (const d of deps) for (const [re, why] of FORBIDDEN) if (re.test(d)) fail(`dependency ${d}: ${why}`);
const IAP = deps.filter((d) => /^(react-native-iap|expo-iap|react-native-purchases)$/.test(d));
if (IAP.length && !fs.existsSync(path.join(root, 'docs/PAYMENTS.md'))) fail(`in-app purchases (${IAP.join(', ')}) need docs/PAYMENTS.md (products, server-side receipt validation, restore purchases)`);

// ── No external purchase links in the app (App Store 3.1.1 / 3.1.3) ──
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '__tests__' ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
for (const f of walk(path.join(root, 'src')).filter((f) => /\.(ts|tsx)$/.test(f))) {
  const src = fs.readFileSync(f, 'utf8');
  if (/https?:\/\/[^'"`\s]*(checkout|pay(ment)?|donate|buy|patreon|ko-fi|paypal\.me)/i.test(src)) fail(`${path.relative(root, f)}: external purchase/donation link`);
  if (/['"`]http:\/\/(?!localhost)/.test(src)) fail(`${path.relative(root, f)}: plain http:// URL`);
}

if (problems.length) {
  console.error('store-check: problems found:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('store-check: app config, permissions, transport security, icon, payments/ads/tracking — OK');
