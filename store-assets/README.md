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

### Videos
| Slot | File | Spec |
|---|---|---|
| App Store app preview, iPhone 6.9" (optional, up to 3 per language) | `app-store/<en|ar>/app-preview-iphone-6.9.mp4` | 886×1920, 26.4 s, 30 fps, H.264 High@4.0, stereo AAC 48 kHz |
| Google Play promo video | `google-play/promo-video-<en|ar>.mp4` | 1920×1080, 26.4 s. Upload to YouTube (public or unlisted, **ads off**, not age-restricted) and paste the URL into Play Console |

Each video has four captioned clips joined with dissolves: the home screen, Baloot bidding, a Hokm trick with an emoji, and a Basra capture. Apple's default poster frame (5 s) falls in the move into the Baloot lobby. In App Store Connect, set the poster frame to about 9–10 s (the Baloot table with the buyer card).

- **Captured from the web build, not a device.** Apple asks for app previews "captured on device". The footage is the same UI, but if review objects, re-record on the iOS Simulator: `xcrun simctl io booted recordVideo preview.mov` while playing, then scale to 886×1920 and add the captions (`scripts/store-assets/video.js` shows the ffmpeg steps).
- **Bitrate:** the preview is about 5 Mbps. Apple's spec gives 10–12 Mbps as a *target*, and the footage is mostly still, so even near-lossless encoding stays lower. It isn't padded with artificial noise.
- **Audio:** a silent stereo AAC track, because Apple requires an audio track. Replace it with a soundtrack you own the rights to if you want sound.

### Social media
`social/<en|ar>/post-*.jpg` (1080×1080) with ready-to-post captions and hashtags in `social/captions.md`. Stories can use the Play phone screenshots (1080×1920), and video posts the promo video.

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

## Regenerate
```bash
npx expo export --platform web && npx serve dist -l 8081   # or: npx expo serve
npm run server                                              # local relay, for the online-room shot
npm run store:assets                                        # capture + compose (≈10 min)
node scripts/store-assets/video.js http://localhost:8081 store-assets   # preview + promo videos (≈10 min, needs ffmpeg)
node scripts/store-assets/social.js store-assets/.raw store-assets/social
```
`scripts/store-assets/capture.js` plays real games and saves raw screens to `store-assets/.raw/`
(git-ignored). `scripts/store-assets/compose.js` frames them, writes every size above, the Arabic
feature graphic, the 512 px icon and `overview.jpg`. Captions live in `compose.js`.
The English feature graphic and the icons come from `node assets/brand/render.js`.
