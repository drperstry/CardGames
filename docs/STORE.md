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
- Store descriptions must stay accurate. Don't list Estimation or Kout until they ship (both show "Coming soon"), and don't advertise Wi-Fi or Bluetooth play yet.
- When local Wi-Fi or Bluetooth play lands, add its permissions and usage strings (both languages via `locales/*.json`) and update the privacy policy and data-safety answers.
