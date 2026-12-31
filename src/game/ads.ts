import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import type { AdMobRewardItem } from '@capacitor-community/admob';
import {
  ADMOB_AD_UNIT_IDS,
  ADMOB_USE_TEST_ADS,
  INTERSTITIAL_AFTER_REWARDED_COOLDOWN_MS,
  INTERSTITIAL_GAME_OVER_INTERVAL,
  REQUIRED_ADMOB_NATIVE_PLUGIN,
} from './adConfig';

export interface AdsRuntimeState {
  supported: boolean;
  initialized: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

export interface RewardedAdResult {
  rewarded: boolean;
  reason: 'earned' | 'dismissed' | 'unavailable' | 'offline' | 'failed';
}

type AdMobModule = typeof import('@capacitor-community/admob');

let admobModulePromise: Promise<AdMobModule> | null = null;
let initPromise: Promise<AdsRuntimeState> | null = null;
let cachedState: AdsRuntimeState = {
  supported: false,
  initialized: false,
  canRequestAds: false,
  privacyOptionsRequired: false,
};

let interstitialPrepared = false;
let lastRewardedShownAt = 0;

/**
 * True only when running inside a native Android Capacitor shell that has
 * the native AdMob plugin compiled in. Always false on Web/PWA and old APKs.
 */
export function isAndroidAdMobSupported(): boolean {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === 'android' &&
      Capacitor.isPluginAvailable(REQUIRED_ADMOB_NATIVE_PLUGIN)
    );
  } catch {
    return false;
  }
}

export function getAdsRuntimeState(): AdsRuntimeState {
  if (!isAndroidAdMobSupported()) {
    return {
      supported: false,
      initialized: false,
      canRequestAds: false,
      privacyOptionsRequired: false,
    };
  }
  return cachedState;
}

function isOnlineNow(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

async function loadAdMobModule(): Promise<AdMobModule> {
  if (!admobModulePromise) {
    admobModulePromise = import('@capacitor-community/admob');
  }
  return admobModulePromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

async function preloadInterstitialSafe(): Promise<void> {
  if (!isAndroidAdMobSupported() || !cachedState.canRequestAds || !isOnlineNow()) {
    return;
  }
  try {
    const { AdMob } = await loadAdMobModule();
    await withTimeout(
      AdMob.prepareInterstitial({
        adId: ADMOB_AD_UNIT_IDS.android.interstitial,
        isTesting: ADMOB_USE_TEST_ADS,
      }),
      10_000,
      'Interstitial preload'
    );
    interstitialPrepared = true;
  } catch {
    interstitialPrepared = false;
  }
}

/**
 * Runs the Google UMP consent flow (when required by region) and initializes
 * AdMob on Android only. Never throws and safely no-ops on Web/PWA or offline.
 */
export async function initializeAds(): Promise<AdsRuntimeState> {
  if (!isAndroidAdMobSupported()) {
    cachedState = {
      supported: false,
      initialized: false,
      canRequestAds: false,
      privacyOptionsRequired: false,
    };
    return cachedState;
  }

  if (cachedState.initialized && cachedState.canRequestAds) {
    return cachedState;
  }

  if (!isOnlineNow()) {
    cachedState = {
      supported: true,
      initialized: false,
      canRequestAds: false,
      privacyOptionsRequired: cachedState.privacyOptionsRequired,
    };
    return cachedState;
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const { AdMob, AdmobConsentStatus } = await loadAdMobModule();

      let canRequestAds = false;
      let privacyOptionsRequired = false;

      // 1. Google UMP Consent Flow
      try {
        let consentInfo = await withTimeout(
          AdMob.requestConsentInfo(),
          10_000,
          'UMP consent info'
        );

        if (
          consentInfo.isConsentFormAvailable &&
          consentInfo.status === AdmobConsentStatus.REQUIRED
        ) {
          consentInfo = await AdMob.showConsentForm();
        }

        canRequestAds = Boolean(consentInfo.canRequestAds);
        privacyOptionsRequired = consentInfo.privacyOptionsRequirementStatus === 'REQUIRED';
      } catch {
        // Offline or UMP unavailable — do not crash, do not request personalized ads.
        canRequestAds = false;
      }

      if (!canRequestAds) {
        cachedState = {
          supported: true,
          initialized: false,
          canRequestAds: false,
          privacyOptionsRequired,
        };
        return cachedState;
      }

      // 2. Initialize Google Mobile Ads SDK
      await withTimeout(
        AdMob.initialize({
          initializeForTesting: ADMOB_USE_TEST_ADS,
        }),
        10_000,
        'AdMob initialize'
      );

      cachedState = {
        supported: true,
        initialized: true,
        canRequestAds: true,
        privacyOptionsRequired,
      };

      // Preload first interstitial in the background (never blocks gameplay).
      void preloadInterstitialSafe();
      return cachedState;
    } catch {
      cachedState = {
        supported: true,
        initialized: false,
        canRequestAds: false,
        privacyOptionsRequired: cachedState.privacyOptionsRequired,
      };
      return cachedState;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
}

/**
 * Re-opens the Google UMP privacy options form (when required in EEA/UK).
 */
export async function openAdPrivacyOptions(): Promise<AdsRuntimeState> {
  if (!isAndroidAdMobSupported() || !isOnlineNow()) {
    return getAdsRuntimeState();
  }
  try {
    const { AdMob } = await loadAdMobModule();
    await AdMob.showPrivacyOptionsForm();
    const consentInfo = await AdMob.requestConsentInfo();
    cachedState = {
      ...cachedState,
      canRequestAds: Boolean(consentInfo.canRequestAds),
      privacyOptionsRequired: consentInfo.privacyOptionsRequirementStatus === 'REQUIRED',
    };
    if (cachedState.canRequestAds && !cachedState.initialized) {
      return initializeAds();
    }
  } catch {
    // Ignore errors silently so game continues smoothly
  }
  return cachedState;
}

/**
 * Loads and displays a rewarded video ad.
 * Resolves with `{ rewarded: true }` ONLY after the SDK explicitly confirms
 * the reward was earned (via the `Rewarded` event or resolved reward item).
 */
export async function showRewardedAd(
  placement: 'double_run' | 'double_daily'
): Promise<RewardedAdResult> {
  if (!isAndroidAdMobSupported()) {
    return { rewarded: false, reason: 'unavailable' };
  }
  if (!isOnlineNow()) {
    return { rewarded: false, reason: 'offline' };
  }

  const ready = cachedState.initialized && cachedState.canRequestAds
    ? cachedState
    : await initializeAds();

  if (!ready.initialized || !ready.canRequestAds) {
    return { rewarded: false, reason: 'unavailable' };
  }

  const adId =
    placement === 'double_daily'
      ? ADMOB_AD_UNIT_IDS.android.rewardedDoubleDaily
      : ADMOB_AD_UNIT_IDS.android.rewardedDoubleRun;

  const { AdMob, RewardAdPluginEvents } = await loadAdMobModule();

  let rewardEarned = false;
  let showFailed = false;
  const handles: PluginListenerHandle[] = [];

  try {
    await withTimeout(
      AdMob.prepareRewardVideoAd({
        adId,
        isTesting: ADMOB_USE_TEST_ADS,
      }),
      12_000,
      'Rewarded ad load'
    );

    const rewardedHandle = await AdMob.addListener(
      RewardAdPluginEvents.Rewarded,
      (item: AdMobRewardItem) => {
        if (item && typeof item.amount === 'number' && item.amount > 0) {
          rewardEarned = true;
        }
      }
    );
    handles.push(rewardedHandle);

    const failedHandle = await AdMob.addListener(
      RewardAdPluginEvents.FailedToShow,
      () => {
        showFailed = true;
      }
    );
    handles.push(failedHandle);

    let resolveDismissed: (() => void) | null = null;
    const dismissedPromise = new Promise<void>((resolve) => {
      resolveDismissed = resolve;
    });
    const dismissedHandle = await AdMob.addListener(
      RewardAdPluginEvents.Dismissed,
      () => {
        resolveDismissed?.();
      }
    );
    handles.push(dismissedHandle);

    // Wait for showRewardVideoAd() to resolve with the reward item.
    const resultItem = await AdMob.showRewardVideoAd();
    if (resultItem && typeof resultItem.amount === 'number' && resultItem.amount > 0) {
      rewardEarned = true;
    }

    // Give the Dismissed event a brief moment if not yet fired so UI feels crisp.
    await Promise.race([
      dismissedPromise,
      new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
    ]);

    if (showFailed) {
      return { rewarded: false, reason: 'failed' };
    }

    if (rewardEarned) {
      lastRewardedShownAt = Date.now();
      return { rewarded: true, reason: 'earned' };
    }

    return { rewarded: false, reason: 'dismissed' };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (code === 'REWARDED_AD_CANCELLED') {
      return { rewarded: false, reason: 'dismissed' };
    }
    return { rewarded: false, reason: 'failed' };
  } finally {
    for (const handle of handles) {
      try {
        await handle.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * Shows an interstitial ad only if:
 * - Running on Android with AdMob initialized & UMP consent allowing ads
 * - Online
 * - This is every 3rd Game Over
 * - Not right after a rewarded ad
 */
export async function maybeShowGameOverInterstitial(params: {
  gameOverCount: number;
  rewardedShownThisRun: boolean;
}): Promise<boolean> {
  if (!isAndroidAdMobSupported()) return false;
  if (params.rewardedShownThisRun) return false;
  if (params.gameOverCount <= 0 || params.gameOverCount % INTERSTITIAL_GAME_OVER_INTERVAL !== 0) {
    return false;
  }
  if (Date.now() - lastRewardedShownAt < INTERSTITIAL_AFTER_REWARDED_COOLDOWN_MS) {
    return false;
  }
  if (!isOnlineNow()) return false;

  const ready = cachedState.initialized && cachedState.canRequestAds
    ? cachedState
    : await initializeAds();
  if (!ready.initialized || !ready.canRequestAds) return false;

  try {
    const { AdMob, InterstitialAdPluginEvents } = await loadAdMobModule();
    if (!interstitialPrepared) {
      await withTimeout(
        AdMob.prepareInterstitial({
          adId: ADMOB_AD_UNIT_IDS.android.interstitial,
          isTesting: ADMOB_USE_TEST_ADS,
        }),
        8_000,
        'Interstitial load'
      );
      interstitialPrepared = true;
    }

    let resolveClosed: (() => void) | null = null;
    const closedPromise = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });

    const dismissedHandle = await AdMob.addListener(
      InterstitialAdPluginEvents.Dismissed,
      () => resolveClosed?.()
    );
    const failedHandle = await AdMob.addListener(
      InterstitialAdPluginEvents.FailedToShow,
      () => resolveClosed?.()
    );

    try {
      interstitialPrepared = false;
      await AdMob.showInterstitial();
      await Promise.race([
        closedPromise,
        new Promise<void>((resolve) => window.setTimeout(resolve, 15_000)),
      ]);
    } finally {
      try {
        await dismissedHandle.remove();
      } catch {
        // ignore
      }
      try {
        await failedHandle.remove();
      } catch {
        // ignore
      }
    }

    void preloadInterstitialSafe();
    return true;
  } catch {
    interstitialPrepared = false;
    void preloadInterstitialSafe();
    return false;
  }
}
