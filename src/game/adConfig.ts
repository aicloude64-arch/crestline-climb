/**
 * Centralized Google AdMob configuration (Android only).
 *
 * Web / PWA builds never load or show ads.
 *
 * ---------------------------------------------------------------------------
 * WHERE TO PUT YOUR REAL PRODUCTION IDs BEFORE PUBLISHING TO GOOGLE PLAY:
 *
 * 1. AdMob App ID (native Android manifest):
 *    Edit `android/app/src/main/AndroidManifest.xml` and replace the value of
 *    `com.google.android.gms.ads.APPLICATION_ID` with your real AdMob App ID
 *    (format: `ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY`).
 *
 * 2. Ad Unit IDs (below in this file):
 *    Replace the 3 official Google test ad unit IDs in `ADMOB_AD_UNIT_IDS`
 *    with your real AdMob Ad Unit IDs
 *    (format: `ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ`).
 *
 * 3. Disable test mode:
 *    Set `ADMOB_USE_TEST_ADS = false` before creating your production APK/AAB.
 * ---------------------------------------------------------------------------
 */

/** Official Google AdMob Android test App ID (mirrors AndroidManifest.xml). */
export const ADMOB_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';

/** Keep `true` while developing/testing so Google serves safe test ads. */
export const ADMOB_USE_TEST_ADS = true;

/** Official Google AdMob Android test Ad Unit IDs. */
export const ADMOB_AD_UNIT_IDS = {
  android: {
    /** Interstitial shown after every 3rd Game Over (never during driving or right after a rewarded ad). */
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    /** Rewarded video on Game Over: double this run's earned coins (once per run). */
    rewardedDoubleRun: 'ca-app-pub-3940256099942544/5224354917',
    /** Rewarded video on Daily Login: double today's daily login reward (once per day). */
    rewardedDoubleDaily: 'ca-app-pub-3940256099942544/5224354917',
  },
} as const;

/** Interstitial frequency: show on every Nth Game Over when eligible. */
export const INTERSTITIAL_GAME_OVER_INTERVAL = 3;

/** Minimum cooldown after any rewarded ad before an interstitial may be shown (ms). */
export const INTERSTITIAL_AFTER_REWARDED_COOLDOWN_MS = 60_000;

/**
 * Native plugin capability version required for OTA web bundles containing AdMob.
 * Old APKs shipped before AdMob was added do not declare this capability and
 * will prompt the user to install the new APK instead of downloading incompatible OTA code.
 */
export const REQUIRED_ADMOB_NATIVE_PLUGIN = 'AdMob' as const;
