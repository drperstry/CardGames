# Store assets — Majlis Cards

Everything to fill in the App Store and Google Play listings, in **English and Arabic**. All screenshots
show real gameplay from the app (the web build runs the same React Native UI), framed with a caption.
Regenerate them after UI changes (see the end of this file).

## Upload map

### App Store Connect (per localization: English (U.S.), Arabic)
| Slot | Files | Size |
|---|---|---|
| iPhone 6.9" display (required; also used for smaller iPhones) | `app-store/<en|ar>/iphone-6.9/*.jpg` | 1320×2868 |
| iPad 13" display (required: the app supports iPad) | `app-store/<en|ar>/ipad-13/*.jpg` | 2064×2752 |
| App icon | taken from the build (`assets/icon.png`, 1024×1024, no transparency) | — |
| Name, subtitle, promotional text, keywords, description, what's new | `listing/app-store-<en|ar>.md` | limits checked |

Upload the screenshots in file order (01 → 06). The first three appear in search results.

### Google Play Console (default English, add Arabic translation)
| Slot | Files | Size |
|---|---|---|
| App icon | `google-play/icon-512.png` | 512×512 |
| Feature graphic | `google-play/feature-graphic-<en|ar>.png` | 1024×500 |
| Phone screenshots (2–8) | `google-play/<en|ar>/phone/*.jpg` | 1080×1920 |
| 7-inch and 10-inch tablet screenshots | `google-play/<en|ar>/tablet/*.jpg` | 1536×2048 |
| App name, short and full description, release notes | `listing/google-play-<en|ar>.md` | limits checked |

`overview.jpg` puts all iPhone screenshots on one sheet for review.

## The six screenshots
| # | Screen | Caption (EN) | Caption (AR) |
|---|---|---|---|
| 1 | Home — all games | Your majlis card games | ألعاب ورق المجلس في جوالك |
| 2 | Baloot bidding (buyer card, Pass / Hokum / Sun) | Saudi Baloot, real rules | بلوت سعودي بقوانينه |
| 3 | Online waiting room with the room code | Play with friends online | العب مع ربعك أونلاين |
| 4 | Hokm trick in play, emoji bubble, lifted card | Smart bots that count cards | كمبيوتر ذكي يحسب الورق |
| 5 | Basra with the capture preview | See every capture first | شوف الأكلة قبل ما تلعب |
| 6 | Hand summary (tricks, points, next Hakem) | Score sheets like on paper | نشرة مثل نشرة الورق |

## Store-policy notes
- **Accurate:** every caption describes a feature in the build. No "coming soon" content; Estimation and Kout are not shown. Nearby (Wi-Fi/Bluetooth) play is not promised.
- **No third-party device art or trademarks:** the frame is a plain rounded bezel. No Apple/Google device images, no other games' branding.
- **No pricing or ranking claims** ("free", "#1", "best") in screenshots or names, which both stores restrict.
- **Representative:** screenshots must match the app. Retake them if the UI changes, and before the first submission take one pass on a real device or simulator to confirm nothing differs from the web rendering (fonts, safe areas).
- **Not included:** App Store app preview videos and the Play promo video are optional. Record them on a device with the system screen recorder if wanted (15–30 s, portrait).

## Regenerate
```bash
npx expo export --platform web && npx serve dist -l 8081   # or: npx expo serve
npm run server                                              # local relay, for the online-room shot
npm run store:assets                                        # capture + compose (≈10 min)
```
`scripts/store-assets/capture.js` plays real games and saves raw screens to `store-assets/.raw/`
(git-ignored). `scripts/store-assets/compose.js` frames them, writes every size above, the Arabic
feature graphic, the 512 px icon and `overview.jpg`. Captions live in `compose.js`.
The English feature graphic and the icons come from `node assets/brand/render.js`.
