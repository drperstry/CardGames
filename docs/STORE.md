# Publishing checklist — App Store & Google Play

Status as of 2026-12-01 (run 29). Items marked **Owner** need the account holder; everything else is
done in the repo.

## Done in the app config (`app.json`)
| Requirement | How it's met |
|---|---|
| Original app icon, no transparency (iOS) | `assets/icon.png` 1024×1024 RGB, rendered from `assets/brand/render.js` (original art: three cards on felt). The Expo template placeholders are gone. |
| Android adaptive + themed icon | Foreground inside the 66 % safe zone, felt background, white monochrome (`assets/android-icon-*.png`). |
| Splash screen | `assets/splash-icon.png` on `#0B3D2E` (expo-splash-screen plugin). |
| Export compliance (iOS) | `ios.config.usesNonExemptEncryption: false`: only standard HTTPS/WSS; the CSPRNG for tokens is not encryption. |
| Privacy manifest (iOS) | `ios.privacyManifests`: no tracking, no collected data types; required-reason APIs: UserDefaults `CA92.1`, FileTimestamp `C617.1`, SystemBootTime `35F9.1` (React Native's own list). Expo modules ship their own `PrivacyInfo.xcprivacy`. |
| Permissions only as used | Android: INTERNET, ACCESS_NETWORK_STATE, VIBRATE (+ MODIFY_AUDIO_SETTINGS from expo-audio). Location, microphone and storage are blocked. iOS asks for nothing. |
| iPad | `supportsTablet` + portrait only + `requireFullScreen` (Apple requires all orientations for multitasking; landscape is still a P1 backlog item). |
| Localized app name | `locales/en.json` "Majlis Cards", `locales/ar.json` "مجلس الورق". `CFBundleAllowMixedLocalizations`, plus `supportedLocales` en/ar (store "Languages" field and Android 13+ per-app language). |
| Backups | `android.allowBackup: false` (nothing worth restoring; avoids backup questions). |
| Versioning | `eas.json` uses `appVersionSource: remote` with `autoIncrement` on production. Bump `version` in app.json for each store release. |
| Privacy policy | In the app (home → "Privacy policy") and on the website at `/privacy`, in English and Arabic. |

## Owner
1. **Identity:** replace the placeholder `com.majlis.cards` (iOS `bundleIdentifier`, Android `package`) with an ID you own. It can't be changed after the first upload.
2. **Accounts:** Apple Developer Program and Google Play Console; `bunx`/`npx eas-cli@latest init` to link the EAS project.
3. **Relay:** deploy `server/` (docs/DEPLOYMENT.md) and put its `wss://` URL in `eas.json`. Reviewers must be able to play online, or the listing should say online play needs a room code from a friend.
4. **Website + privacy URL:** host the web build (docs/WEB.md) and enter `https://<your-domain>/privacy` as the privacy policy URL in both consoles. Add a support URL or email.
5. **Screenshots:** `node scripts/store-screenshots.js <served web build> store-screenshots` gives 1320×2868 drafts in English and Arabic for layout review. Capture the final set on a simulator or device: App Store 6.9" iPhone, plus 13" iPad (2064×2752) because tablets are supported; Google Play phone shots and the feature graphic `assets/store/feature-graphic.png` (1024×500).
6. **Build & submit:** `npx eas-cli@latest build --profile production --platform all`, then `eas submit`.

## Store questionnaire answers (match the app as built)
- **Category:** Games › Card (both stores).
- **Age rating:** no violence, no user-generated content beyond preset chat phrases and emoji (there is no free-text chat), no real-money or simulated gambling (no betting, chips or currency). Expected: 4+ (Apple), Everyone / PEGI 3 (IARC).
- **Apple privacy "nutrition label":** Data Not Collected. Player names, moves and chat presets pass through the relay in real time and are not stored. Under Apple's definition that is not collection.
- **Google Play data safety:** no data collected or shared. Data is encrypted in transit (wss). There is no account, so no deletion request flow is needed.
- **Ads:** none. **In-app purchases:** none. **Sign in with Apple:** not required (no login).

## Store listing copy (drafts — check lengths in each console)
**Name (≤30):** Majlis Cards: Baloot & More · مجلس الورق: بلوت وأكثر
**Subtitle, iOS (≤30):** Baloot, Tarneeb, Trix & more · بلوت، طرنيب، تركس والمزيد
**Short description, Play (≤80):** Baloot, Tarneeb, Trix, 400 & more — with friends online or vs bots. Arabic & English.
**Short description, Arabic (≤80):** بلوت وطرنيب وتركس وأربعمية والمزيد — مع ربعك أونلاين أو ضد الكمبيوتر.
**Keywords, iOS (≤100):** baloot,tarneeb,trix,400,basra,hokm,spades,hearts,hand,shayeb,cards,بلوت,طرنيب,تركس

**Full description (EN):**
Majlis Cards brings the card games of the majlis to your phone: Baloot, Tarneeb, Trix, 400, Basra, Hokm, Spades, Hearts, Hand and Shayeb.
• Real rules, researched from the classic rule books and regional variants, with house-rule switches.
• Play with friends online by room code, or against smart bots that count cards.
• Turn timer, score sheets, quick chat and emoji, sound and haptics.
• Fully in Arabic and English, with a right-to-left layout.
No accounts, no ads, no tracking.

**Full description (AR):**
مجلس الورق يجمع ألعاب الورق في جوالك: بلوت، طرنيب، تركس، أربعمية، باصرة، حكم، سبيدز، هارتس، هاند والشايب.
• قوانين حقيقية مع خيارات قوانين الجلسة.
• العب مع ربعك أونلاين برمز الغرفة أو ضد كمبيوتر ذكي.
• مؤقت الدور، النشرة، دردشة سريعة وإيموجي، أصوات واهتزاز.
• بالعربي والإنجليزي بالكامل.
بدون حسابات ولا إعلانات ولا تتبّع.

## Notes
- Store descriptions must stay accurate. Estimation and Kout are hidden from the home screen until they ship (no "coming soon" placeholders, App Review 2.1), and Wi-Fi or Bluetooth play is not advertised.
- When local Wi-Fi or Bluetooth play lands, add its permissions and usage strings (both languages via `locales/*.json`) and update the privacy policy and data-safety answers.

## Payments (policy)
The app has **no payments**: no in-app purchases, subscriptions, ads, tips, real-money play or betting
chips. `npm run check:store` (in CI) fails if a card-payment, ads or tracking SDK is added, or an external
purchase/donation link appears in the app. If monetization is added later:
- **Digital items** (remove ads, extra themes, coins, a "pro" pass) must use Apple In-App Purchase and
  Google Play Billing (e.g. `expo-iap`, `react-native-iap` or RevenueCat), with a **Restore purchases**
  button on iOS. Never link out to a web checkout from the app (App Store 3.1.1 / 3.1.3; Play Payments policy).
- **Validate receipts on a server** (App Store Server API / Google Play Developer API) before granting
  anything that matters online; never trust the client's word, and never put store keys in the app.
- **No real money and no purchasable chips that look like gambling.** Card games with betting or
  buyable virtual currency count as simulated gambling (17+ / restricted in several Gulf countries).
  Real-money gaming needs licences and is out of scope.
- Update the privacy policy, privacy manifest and data-safety answers, and add `docs/PAYMENTS.md`
  (products, prices, server validation, refund handling). The store check requires that file once an
  IAP library is installed.

## CI/CD
- **CI** (`.github/workflows/ci.yml`, every push and PR): typecheck, lint, tests, `check:store`, expo-doctor, and the static website build with its SEO check.
- **Release** (`.github/workflows/release.yml`, run by hand from the Actions tab): the same checks, then an EAS cloud build for iOS, Android or both (`preview` or `production`). With "submit" ticked on production, the build is auto-submitted: App Store Connect (TestFlight) and Google Play **internal testing** as a draft (`eas.json` → `submit.production`).
- **Setup once:** add the `EXPO_TOKEN` repository secret (expo.dev → Access tokens), run `npx eas-cli@latest init` and `npx eas-cli@latest credentials` locally (Apple signing and the Google service-account key are stored by EAS, not in GitHub), then do the first Play upload by hand (Google requires it before API submissions).
