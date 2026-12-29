# Rang Arrow

A colorful, 100% offline arrow-sliding mobile puzzle game wrapped in a lightweight Android WebView shell ready for AdMob.

## Features
- **3 Game Modes**: Classic (unlimited seeded levels with 3 hearts & stars), Time Rush (60-second sprint with best score tracking), and Zen (no hearts, no timer).
- **Guaranteed Solvable Levels**: Every level is generated deterministically from a seeded PRNG and verified by a simulation solver. Every 10th level uses a shaped board (heart, star, diamond).
- **Juice & Skins**: High-DPI HTML5 Canvas 2D arrows with snake-exit trails, bump-and-bounce feedback, combo callouts, confetti bursts, Level 1 finger tutorial, and 4 unlockable skins (Rainbow, Neon Glow, Candy Stripes, Gold).
- **Audio & Haptics**: Procedural Web Audio API sound effects, optional soft pentatonic music loop (off by default), and vibration toggles.
- **Offline Persistence**: All progress, stars, coins, skins, daily 7-day reward streak, and settings are saved under `localStorage` key `"arw_save_v1"`.
- **100% Offline**: Zero CDN scripts, fonts, remote images, analytics, or network requests. The Android wrapper also blocks any non-local host inside the WebView.

## Where `window.GameBridge` Is Used
- **`app/src/main/assets/web/bridge.js`**: Defines the `window.GameBridge` contract, listens for `gamebridge:banner` to update `--ad-h`, adapts the native Android `@JavascriptInterface` (`_AndroidBridge`), falls back to a browser preview mock when opened outside Android, and enforces interstitial gating rules (`adsEnabled`, `firstInterstitialLevel`, `interstitialEvery`, `interstitialMinGapSec`, never after a rewarded ad).
- **`app/src/main/assets/web/game.js`**:
  - Calls `RangAds.showBannerOnce()` when Home first appears.
  - Calls `RangAds.maybeShowInterstitialAfterWin(level)` only after tapping **NEXT** on the Win screen.
  - Calls `RangAds.watchRewarded()` for **Hint**, **Rocket**, **Revive**, and **Double Coins** (all "watch ad" buttons hide automatically when `config.adsEnabled` is `false`).
  - Handles `gamebridge:back` (closes modal → goes back → opens "Exit game?" dialog on Home whose **Yes** calls `GameBridge.exitApp()`).
  - Handles `gamebridge:pause`, `gamebridge:resume`, and `visibilitychange`.
- **`app/src/main/java/com/example/AdBridge.kt`**: Native Unity Ads SDK v4.16.6 controller (`BannerView`, Interstitial, and Rewarded). Reads public Unity Ads identifiers from `BuildConfig` configured in `app/build.gradle.kts`.

## Unity Ads Setup
Configured in `app/build.gradle.kts` (`defaultConfig` `buildConfigField`):
- `UNITY_GAME_ID`: `800562135`
- `UNITY_BANNER_PLACEMENT`: `BP_Banner_Android`
- `UNITY_INTERSTITIAL_PLACEMENT`: `BP_Interstitial_Android`
- `UNITY_REWARDED_PLACEMENT`: `BP_Rewarded_Android`
- `UNITY_TEST_MODE`: `false` (live mode; set to `true` while testing on your own device)

## Changing Settings in Config
Edit **`app/src/main/assets/web/config.js`** to tune:
- `GAME_NAME`, `VERSION`, and `PRIVACY_URL`
- `COLORS` (background gradient, board card, arrow palette)
- `DIFFICULTY` table (grid sizes, arrow counts, lengths, bendiness, and `SHAPES`)
- `COINS` (starting coins, win rewards, Hint/Rocket/Revive prices)
- `DAILY_REWARDS` (7-day streak payouts)
- `SKINS` (names, descriptions, prices, preview colors)
- `AD_DEFAULTS` (`adsEnabled`, `interstitialEvery`, `interstitialMinGapSec`, `firstInterstitialLevel`) — overridden at runtime by `window.GameBridge.config` in `AdBridge.kt`.
