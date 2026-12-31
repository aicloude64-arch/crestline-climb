import { Capacitor, SystemBars } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Gem,
  Settings,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { DailyModalTab, DailyRewardModal } from './components/DailyRewardModal';
import { EndModal } from './components/EndModal';
import { GarageModal } from './components/GarageModal';
import { HudOverlay } from './components/HudOverlay';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsHubModal } from './components/SettingsHubModal';
import { TelegramFeedModal } from './components/TelegramFeedModal';
import { TitleLockup } from './components/TitleLockup';
import { TrophyRoomModal } from './components/TrophyRoomModal';
import { UpdateModal } from './components/UpdateModal';
import {
  claimAchievementReward,
  getHydratedAchievements,
  getNewlyUnlockedAchievements,
  getReadyAchievementsCount,
  getUnlockedAchievementsCount,
} from './game/achievements';
import {
  getAdsRuntimeState,
  initializeAds,
  isAndroidAdMobSupported,
  maybeShowGameOverInterstitial,
  openAdPrivacyOptions,
  showRewardedAd,
  type AdsRuntimeState,
} from './game/ads';
import { SoundEngine } from './game/audio';
import {
  COINS_PER_DIAMOND,
  DEFAULT_CUSTOMIZATIONS,
  getNewlyDistanceUnlockedStages,
  getUpgradeCost,
  isStageUnlocked,
  MAX_UPGRADE_LEVEL,
  STAGES,
  VEHICLES,
} from './game/catalog';
import {
  applyDailyRewardClaim,
  applyDailyRewardDoubleClaim,
  canDoubleDailyRewardToday,
  getDailyRewardStatus,
  getLocalDateKey,
  getTodayClaimedDailyReward,
} from './game/dailyRewards';
import { HillClimbEngine } from './game/engine';
import { loadGhost } from './game/ghost';
import {
  applyRunToDailyQuests,
  claimDailyQuestReward,
  getHydratedDailyQuests,
  getReadyQuestsCount,
} from './game/quests';
import { DEFAULT_AUDIO_SETTINGS, loadSave, sanitizeDriverName, writeSave } from './game/storage';
import {
  fetchTelegramRelayStatus,
  getPublicChannelUrl,
  hasRelayEndpoint,
  ScoreSubmissionResult,
  shareScoreCard,
  submitScoreToTelegram,
  TelegramRelayStatus,
} from './game/telegramLeaderboard';
import {
  AchievementSpec,
  AudioSettings,
  DailyQuestSpec,
  DailyRewardSpec,
  GameState,
  HudSnapshot,
  RunSummary,
  SaveData,
  StageId,
  UpgradeKey,
  VehicleCustomization,
  VehicleId,
} from './game/types';
import {
  applyStagedOtaUpdate,
  checkForAppUpdate,
  CURRENT_APP_BUILD,
  CURRENT_APP_VERSION,
  downloadAndStageOtaUpdate,
  getEffectiveAppVersionInfo,
  markNativeAppReady,
  OtaBundleState,
  RemoteReleaseInfo,
  UpdateCheckResult,
} from './game/updates';
import { useOnlineStatus } from './game/usePWAInstall';

const INITIAL_HUD: HudSnapshot = {
  distance: 0,
  bestDistance: 0,
  speedKmh: 0,
  fuelRatio: 1,
  runCoins: 0,
  totalCoins: 0,
  stuntBonus: 0,
  flipsCount: 0,
  rpmRatio: 0,
  airtimeActive: false,
  wheelieActive: false,
  lowFuel: false,
  gasHeld: false,
  brakeHeld: false,
  liftCharge: 1,
  liftReady: true,
  liftHeld: false,
  nitroActive: false,
  nitroReady: true,
  nitroCharge: 1,
  nitroBoostRatio: 0,
  nitroCooldownSeconds: 0,
  comboMultiplier: 1,
  comboTimerRatio: 0,
  magnetSeconds: 0,
  hasShield: false,
  inMud: false,
  headlightsOn: false,
  timeOfDayLabel: 'Day',
  ghostDeltaMeters: null,
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  return navigator.maxTouchPoints > 0 && window.innerWidth <= 1024;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HillClimbEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [garageOpen, setGarageOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [trophyOpen, setTrophyOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [returnToSettings, setReturnToSettings] = useState(false);
  const [audioOpen, setAudioOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [effectiveVersionInfo, setEffectiveVersionInfo] = useState<{
    version: string;
    build: number;
    isOtaBundle: boolean;
  }>({
    version: CURRENT_APP_VERSION,
    build: CURRENT_APP_BUILD,
    isOtaBundle: false,
  });
  const [otaState, setOtaState] = useState<OtaBundleState>({
    phase: 'idle',
    percent: 0,
    stagedVersion: null,
  });
  const [dailyTab, setDailyTab] = useState<DailyModalTab>('quests');
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());
  const [justClaimedLogin, setJustClaimedLogin] = useState<DailyRewardSpec | null>(null);
  const [justDoubledDaily, setJustDoubledDaily] = useState<DailyRewardSpec | null>(null);
  const [justClaimedQuest, setJustClaimedQuest] = useState<DailyQuestSpec | null>(null);
  const [justClaimedTrophy, setJustClaimedTrophy] = useState<AchievementSpec | null>(null);
  const [runCompletedQuests, setRunCompletedQuests] = useState<DailyQuestSpec[]>([]);
  const [runUnlockedTrophies, setRunUnlockedTrophies] = useState<AchievementSpec[]>([]);
  const [runUnlockedStages, setRunUnlockedStages] = useState<StageId[]>([]);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const isOnline = useOnlineStatus();

  // Android-only AdMob runtime state (always unsupported/hidden on Web/PWA)
  const adsSupported = isAndroidAdMobSupported();
  const [adsState, setAdsState] = useState<AdsRuntimeState>(() => getAdsRuntimeState());
  const [runCoinsDoubled, setRunCoinsDoubled] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const [runAdMessage, setRunAdMessage] = useState<string | null>(null);
  const [dailyAdMessage, setDailyAdMessage] = useState<string | null>(null);

  // Telegram Public Score Channel Relay State
  const [relayStatus, setRelayStatus] = useState<TelegramRelayStatus>(() => ({
    configured: false,
    channelUrl: getPublicChannelUrl(null),
    relayEndpointAvailable: hasRelayEndpoint(),
  }));
  const [postingScore, setPostingScore] = useState(false);
  const [scorePostResult, setScorePostResult] = useState<ScoreSubmissionResult | null>(null);

  useEffect(() => {
    const updateTouch = () => setIsTouchDevice(detectTouchDevice());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', updateTouch);
    window.addEventListener('resize', updateTouch);
    window.addEventListener('touchstart', () => setIsTouchDevice(true), { once: true, passive: true });
    return () => {
      mq?.removeEventListener?.('change', updateTouch);
      window.removeEventListener('resize', updateTouch);
    };
  }, []);

  useEffect(() => {
    const syncDate = () => {
      const next = getLocalDateKey();
      setTodayKey((prev) => (prev === next ? prev : next));
    };
    const interval = window.setInterval(syncDate, 60_000);
    window.addEventListener('focus', syncDate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncDate);
    };
  }, []);

  // Refs for input tracking outside React render cycle
  const keyGasRef = useRef(false);
  const keyBrakeRef = useRef(false);
  const pointerGasRef = useRef(false);
  const pointerBrakeRef = useRef(false);
  const gameStateRef = useRef<GameState>('TITLE_MENU');
  const garageOpenRef = useRef(false);
  const dailyOpenRef = useRef(false);
  const trophyOpenRef = useRef(false);
  const leaderboardOpenRef = useRef(false);
  const settingsOpenRef = useRef(false);
  const returnToSettingsRef = useRef(false);
  const audioOpenRef = useRef(false);
  const updateOpenRef = useRef(false);
  const saveRef = useRef(save);
  const dailyQuestsRef = useRef(save.dailyQuests);
  const gameOverCountRef = useRef(0);
  const rewardedShownThisRunRef = useRef(false);
  const interstitialHandledForRunRef = useRef(false);
  const adBusyRef = useRef(false);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);
  useEffect(() => {
    garageOpenRef.current = garageOpen;
  }, [garageOpen]);
  useEffect(() => {
    dailyOpenRef.current = dailyOpen;
  }, [dailyOpen]);
  useEffect(() => {
    trophyOpenRef.current = trophyOpen;
  }, [trophyOpen]);
  useEffect(() => {
    leaderboardOpenRef.current = leaderboardOpen;
  }, [leaderboardOpen]);
  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);
  useEffect(() => {
    returnToSettingsRef.current = returnToSettings;
  }, [returnToSettings]);
  useEffect(() => {
    audioOpenRef.current = audioOpen;
  }, [audioOpen]);
  useEffect(() => {
    updateOpenRef.current = updateOpen;
  }, [updateOpen]);

  const otaBusyRef = useRef(false);

  const stageOtaUpdate = useCallback(async (remote: RemoteReleaseInfo, applyNow: boolean) => {
    if (!Capacitor.isNativePlatform() || otaBusyRef.current) return;
    otaBusyRef.current = true;
    setOtaState({ phase: 'downloading', percent: 0, stagedVersion: null });
    try {
      const outcome = await downloadAndStageOtaUpdate(remote, {
        applyNow,
        onProgress: (percent) => {
          setOtaState((prev) =>
            prev.phase === 'downloading' ? { ...prev, percent } : prev
          );
        },
      });
      if (outcome.ok) {
        setOtaState({
          phase: applyNow ? 'applying' : 'staged',
          percent: 100,
          stagedVersion: outcome.stagedVersion,
        });
      } else {
        setOtaState({
          phase: 'error',
          percent: 0,
          stagedVersion: null,
          errorMessage: outcome.errorMessage,
        });
      }
    } finally {
      otaBusyRef.current = false;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const hideNativeBars = () => {
      if (Capacitor.isNativePlatform()) {
        void SystemBars.hide().catch(() => {});
      }
    };
    hideNativeBars();
    window.addEventListener('focus', hideNativeBars);
    const onVisChange = () => {
      if (!document.hidden) hideNativeBars();
    };
    document.addEventListener('visibilitychange', onVisChange);

    void markNativeAppReady();
    void getEffectiveAppVersionInfo().then((info) => {
      if (!cancelled) setEffectiveVersionInfo(info);
    });

    setUpdateChecking(true);
    checkForAppUpdate({ force: false })
      .then((res) => {
        if (cancelled) return;
        setUpdateResult(res);
        if (Capacitor.isNativePlatform() && res.otaAvailable && res.remote) {
          void stageOtaUpdate(res.remote, false);
        }
      })
      .finally(() => {
        if (!cancelled) setUpdateChecking(false);
      });
    return () => {
      cancelled = true;
      window.removeEventListener('focus', hideNativeBars);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [stageOtaUpdate]);

  // Check Telegram public channel relay configuration on startup
  useEffect(() => {
    let cancelled = false;
    fetchTelegramRelayStatus().then((status) => {
      if (!cancelled) setRelayStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize Google UMP consent + AdMob on Android only (no-op on Web/PWA)
  useEffect(() => {
    if (!adsSupported) return;
    let cancelled = false;
    void initializeAds().then((state) => {
      if (!cancelled) setAdsState(state);
    });
    return () => {
      cancelled = true;
    };
  }, [adsSupported]);

  useEffect(() => {
    saveRef.current = save;
    dailyQuestsRef.current = save.dailyQuests;
  }, [save]);

  const syncEngineInputs = useCallback(() => {
    engineRef.current?.setInputs(
      keyGasRef.current || pointerGasRef.current,
      keyBrakeRef.current || pointerBrakeRef.current
    );
  }, []);

  const clearHeldInputs = useCallback(() => {
    keyGasRef.current = false;
    keyBrakeRef.current = false;
    pointerGasRef.current = false;
    pointerBrakeRef.current = false;
    engineRef.current?.setInputs(false, false);
    engineRef.current?.setLiftHeld(false);
    engineRef.current?.setNitroHeld(false);
  }, []);

  // Persist save changes locally and sync engine/audio configuration
  useEffect(() => {
    writeSave(save);
    engineRef.current?.configure({
      stageId: save.selectedStage,
      vehicleId: save.selectedVehicle,
      upgrades: save.upgrades[save.selectedVehicle],
      customization: save.customizations[save.selectedVehicle],
      bestDistance: save.bestDistances[save.selectedStage] ?? 0,
      totalCoins: save.coins,
      hapticsEnabled: save.hapticsEnabled,
      ghostEnabled: save.ghostEnabled,
    });
    soundRef.current?.setMuted(save.muted);
    soundRef.current?.setAudioSettings(save.audioSettings);
  }, [save]);

  // Mount isolated Canvas simulation loop once
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const sound = new SoundEngine();
    sound.setMuted(save.muted);
    sound.setAudioSettings(save.audioSettings);
    soundRef.current = sound;

    const engine = new HillClimbEngine(canvas, sound, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onGameOver: (summary) => {
        clearHeldInputs();
        gameOverCountRef.current += 1;
        rewardedShownThisRunRef.current = false;
        interstitialHandledForRunRef.current = false;
        setRunCoinsDoubled(false);
        setRunAdMessage(null);

        const key = getLocalDateKey();
        setTodayKey(key);
        const { newlyCompleted } = applyRunToDailyQuests(dailyQuestsRef.current, summary, key);
        const prevSnap = saveRef.current;
        const nextTotalDistance = prevSnap.careerStats.totalDistance + summary.distance;
        const newlyUnlockedStages = getNewlyDistanceUnlockedStages(
          prevSnap.unlockedStages,
          prevSnap.careerStats.totalDistance,
          nextTotalDistance
        );
        const mergedUnlockedStages =
          newlyUnlockedStages.length > 0
            ? Array.from(new Set([...prevSnap.unlockedStages, ...newlyUnlockedStages]))
            : prevSnap.unlockedStages;
        const previewNextSave: SaveData = {
          ...prevSnap,
          unlockedStages: mergedUnlockedStages,
          careerStats: {
            totalDistance: nextTotalDistance,
            totalFlips: prevSnap.careerStats.totalFlips + summary.flips,
          },
        };
        const newlyUnlocked = getNewlyUnlockedAchievements(prevSnap, previewNextSave);
        setRunCompletedQuests(newlyCompleted);
        setRunUnlockedTrophies(newlyUnlocked);
        setRunUnlockedStages(newlyUnlockedStages);
        setRunSummary(summary);
        setGameState('GAME_OVER');

        // Auto-post new stage records >= 25m to the public Telegram channel when live relay is active
        if (
          prevSnap.telegramAutoPost &&
          summary.isNewRecord &&
          summary.distance >= 25 &&
          hasRelayEndpoint()
        ) {
          setPostingScore(true);
          void submitScoreToTelegram({
            driverName: prevSnap.driverName,
            stageId: summary.stageId,
            vehicleId: summary.vehicleId,
            distance: summary.distance,
            flips: summary.flips,
            maxCombo: summary.maxCombo,
            isNewRecord: true,
          })
            .then((res) => {
              if (res.ok) setScorePostResult(res);
            })
            .finally(() => {
              setPostingScore(false);
            });
        }

        setSave((prev) => {
          const nextBest = Math.max(prev.bestDistances[summary.stageId] ?? 0, summary.distance);
          const updatedQuests = applyRunToDailyQuests(prev.dailyQuests, summary, key).nextState;
          const prevDist = prev.careerStats.totalDistance;
          const nextDist = prevDist + summary.distance;
          const earnedStageUnlocks = getNewlyDistanceUnlockedStages(
            prev.unlockedStages,
            prevDist,
            nextDist
          );
          const nextUnlockedStages =
            earnedStageUnlocks.length > 0
              ? Array.from(new Set([...prev.unlockedStages, ...earnedStageUnlocks]))
              : prev.unlockedStages;
          return {
            ...prev,
            coins: prev.coins + summary.totalEarned,
            unlockedStages: nextUnlockedStages,
            bestDistances: {
              ...prev.bestDistances,
              [summary.stageId]: nextBest,
            },
            dailyQuests: updatedQuests,
            careerStats: {
              totalDistance: nextDist,
              totalFlips: prev.careerStats.totalFlips + summary.flips,
            },
          };
        });
      },
    });

    engine.configure({
      stageId: save.selectedStage,
      vehicleId: save.selectedVehicle,
      upgrades: save.upgrades[save.selectedVehicle],
      customization: save.customizations[save.selectedVehicle],
      bestDistance: save.bestDistances[save.selectedStage] ?? 0,
      totalCoins: save.coins,
      hapticsEnabled: save.hapticsEnabled,
      ghostEnabled: save.ghostEnabled,
    });

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      engine.resize(rect.width, rect.height, dpr);
    };

    handleResize();
    engine.startLoop();
    engineRef.current = engine;

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStartRun = useCallback(() => {
    setGarageOpen(false);
    setDailyOpen(false);
    setTrophyOpen(false);
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    setReturnToSettings(false);
    setAudioOpen(false);
    setUpdateOpen(false);
    setJustClaimedLogin(null);
    setJustDoubledDaily(null);
    setJustClaimedQuest(null);
    setJustClaimedTrophy(null);
    setRunCompletedQuests([]);
    setRunUnlockedTrophies([]);
    setRunUnlockedStages([]);
    setRunCoinsDoubled(false);
    setRunAdMessage(null);
    setDailyAdMessage(null);
    setRunSummary(null);
    setScorePostResult(null);
    setPostingScore(false);
    clearHeldInputs();
    setGameState('PLAYING');
    engineRef.current?.startRun();
  }, [clearHeldInputs]);

  const leaveGameOverWithAdCheck = useCallback((nextAction: () => void) => {
    if (adBusyRef.current) return;
    if (
      gameStateRef.current !== 'GAME_OVER' ||
      !adsSupported ||
      interstitialHandledForRunRef.current
    ) {
      nextAction();
      return;
    }

    interstitialHandledForRunRef.current = true;
    adBusyRef.current = true;
    setAdBusy(true);
    void maybeShowGameOverInterstitial({
      gameOverCount: gameOverCountRef.current,
      rewardedShownThisRun: rewardedShownThisRunRef.current,
    })
      .catch(() => false)
      .finally(() => {
        adBusyRef.current = false;
        setAdBusy(false);
        nextAction();
      });
  }, [adsSupported]);

  const handleRestartFromModal = useCallback(() => {
    leaveGameOverWithAdCheck(handleStartRun);
  }, [handleStartRun, leaveGameOverWithAdCheck]);

  const handleStartStageRun = useCallback(
    (targetStage: StageId) => {
      if (
        isStageUnlocked(
          saveRef.current.unlockedStages,
          saveRef.current.careerStats.totalDistance,
          targetStage
        )
      ) {
        setSave((prev) => ({ ...prev, selectedStage: targetStage }));
        engineRef.current?.configure({
          stageId: targetStage,
          vehicleId: saveRef.current.selectedVehicle,
          upgrades: saveRef.current.upgrades[saveRef.current.selectedVehicle],
          customization: saveRef.current.customizations[saveRef.current.selectedVehicle],
          bestDistance: saveRef.current.bestDistances[targetStage] ?? 0,
          totalCoins: saveRef.current.coins,
          hapticsEnabled: saveRef.current.hapticsEnabled,
          ghostEnabled: saveRef.current.ghostEnabled,
        });
      }
      handleStartRun();
    },
    [handleStartRun]
  );

  const handlePause = useCallback(() => {
    if (gameStateRef.current !== 'PLAYING') return;
    clearHeldInputs();
    setGameState('PAUSED');
    engineRef.current?.setState('PAUSED');
  }, [clearHeldInputs]);

  const handleResume = useCallback(() => {
    if (gameStateRef.current !== 'PAUSED') return;
    clearHeldInputs();
    setTrophyOpen(false);
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    setReturnToSettings(false);
    setAudioOpen(false);
    setUpdateOpen(false);
    setGameState('PLAYING');
    engineRef.current?.setState('PLAYING');
  }, [clearHeldInputs]);

  const handleBackToTitle = useCallback(() => {
    clearHeldInputs();
    setRunSummary(null);
    setRunCompletedQuests([]);
    setRunUnlockedTrophies([]);
    setRunUnlockedStages([]);
    setRunCoinsDoubled(false);
    setRunAdMessage(null);
    setGarageOpen(false);
    setDailyOpen(false);
    setTrophyOpen(false);
    setLeaderboardOpen(false);
    setSettingsOpen(false);
    setReturnToSettings(false);
    setAudioOpen(false);
    setUpdateOpen(false);
    setJustClaimedLogin(null);
    setJustDoubledDaily(null);
    setJustClaimedQuest(null);
    setJustClaimedTrophy(null);
    setDailyAdMessage(null);
    setGameState('TITLE_MENU');
    engineRef.current?.setState('TITLE_MENU');
  }, [clearHeldInputs]);

  const handleBackToTitleFromModal = useCallback(() => {
    leaveGameOverWithAdCheck(handleBackToTitle);
  }, [handleBackToTitle, leaveGameOverWithAdCheck]);

  const handleOpenGarageFromEndModal = useCallback(() => {
    leaveGameOverWithAdCheck(() => setGarageOpen(true));
  }, [leaveGameOverWithAdCheck]);

  const handleToggleMute = useCallback(() => {
    setSave((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const handleToggleHaptics = useCallback(() => {
    setSave((prev) => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }));
  }, []);

  const handleToggleGhost = useCallback(() => {
    setSave((prev) => ({ ...prev, ghostEnabled: !prev.ghostEnabled }));
  }, []);

  const handleUpdateAudioSettings = useCallback((nextSettings: AudioSettings) => {
    setSave((prev) => ({ ...prev, audioSettings: nextSettings }));
  }, []);

  const handleResetAudioSettings = useCallback(() => {
    setSave((prev) => ({
      ...prev,
      muted: false,
      audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
      hapticsEnabled: true,
      ghostEnabled: true,
    }));
  }, []);

  const handleChangeDriverName = useCallback((name: string) => {
    const clean = sanitizeDriverName(name, 'Trail Driver');
    setSave((prev) => ({ ...prev, driverName: clean }));
  }, []);

  const handleToggleAutoPost = useCallback(() => {
    setSave((prev) => ({ ...prev, telegramAutoPost: !prev.telegramAutoPost }));
  }, []);

  const handlePostBestScore = useCallback(async (targetStage: StageId) => {
    const current = saveRef.current;
    const best = current.bestDistances[targetStage] ?? 0;
    const ghostVehicle = loadGhost(targetStage)?.vehicleId ?? current.selectedVehicle;
    return submitScoreToTelegram({
      driverName: current.driverName,
      stageId: targetStage,
      vehicleId: ghostVehicle,
      distance: best,
      flips: 0,
      maxCombo: 1,
      isNewRecord: true,
    });
  }, []);

  const handlePostCurrentRun = useCallback(async () => {
    if (!runSummary) return;
    setPostingScore(true);
    const payload = {
      driverName: saveRef.current.driverName,
      stageId: runSummary.stageId,
      vehicleId: runSummary.vehicleId,
      distance: runSummary.distance,
      flips: runSummary.flips,
      maxCombo: runSummary.maxCombo,
      isNewRecord: runSummary.isNewRecord,
    };
    const canPostToChannel = relayStatus.relayEndpointAvailable && relayStatus.configured;
    const res = canPostToChannel
      ? await submitScoreToTelegram(payload)
      : await shareScoreCard(payload);
    setScorePostResult(res);
    setPostingScore(false);
  }, [relayStatus.configured, relayStatus.relayEndpointAvailable, runSummary]);

  const handleOpenDailyHub = useCallback((initialTab: DailyModalTab, fromSettings = false) => {
    setTodayKey(getLocalDateKey());
    setJustClaimedLogin(null);
    setJustDoubledDaily(null);
    setJustClaimedQuest(null);
    setDailyAdMessage(null);
    setDailyTab(initialTab);
    setReturnToSettings(fromSettings);
    if (fromSettings) setSettingsOpen(false);
    setDailyOpen(true);
  }, []);

  const handleClaimDailyReward = useCallback(() => {
    const key = getLocalDateKey();
    setTodayKey(key);
    const result = applyDailyRewardClaim(save, key);
    if (!result) return;
    setSave(result.nextSave);
    setJustClaimedLogin(result.claimed);
    setDailyAdMessage(null);
    soundRef.current?.playStunt();
  }, [save]);

  const handleDoubleRunCoins = useCallback(async () => {
    if (!adsSupported || adBusyRef.current || !runSummary || runSummary.totalEarned <= 0 || runCoinsDoubled) {
      return;
    }
    adBusyRef.current = true;
    setAdBusy(true);
    setRunAdMessage(null);
    try {
      const result = await showRewardedAd('double_run');
      setAdsState(getAdsRuntimeState());
      if (result.rewarded) {
        rewardedShownThisRunRef.current = true;
        setRunCoinsDoubled(true);
        setSave((prev) => ({
          ...prev,
          coins: prev.coins + runSummary.totalEarned,
        }));
        soundRef.current?.playStunt();
        setRunAdMessage(`+${runSummary.totalEarned.toLocaleString()} bonus coins added!`);
      } else if (result.reason === 'offline') {
        setRunAdMessage('Offline — ads are unavailable right now.');
      } else if (result.reason === 'dismissed') {
        setRunAdMessage('Watch the full ad to earn 2x coins.');
      } else {
        setRunAdMessage('Ad could not load. Try again or continue.');
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  }, [adsSupported, runCoinsDoubled, runSummary]);

  const handleDoubleDailyReward = useCallback(async () => {
    const key = getLocalDateKey();
    if (!adsSupported || adBusyRef.current || !canDoubleDailyRewardToday(saveRef.current.dailyReward, key)) {
      return;
    }
    adBusyRef.current = true;
    setAdBusy(true);
    setDailyAdMessage(null);
    try {
      const result = await showRewardedAd('double_daily');
      setAdsState(getAdsRuntimeState());
      if (result.rewarded) {
        let doubledSpec: DailyRewardSpec | null = null;
        setSave((prev) => {
          const applied = applyDailyRewardDoubleClaim(prev, key);
          if (!applied) return prev;
          doubledSpec = applied.doubled;
          return applied.nextSave;
        });
        if (doubledSpec) {
          setJustDoubledDaily(doubledSpec);
          soundRef.current?.playStunt();
        }
      } else if (result.reason === 'offline') {
        setDailyAdMessage('Offline — ads are unavailable right now.');
      } else if (result.reason === 'dismissed') {
        setDailyAdMessage('Watch the full ad to double today’s reward.');
      } else {
        setDailyAdMessage('Ad could not load. Please try again later.');
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  }, [adsSupported]);

  const handleOpenAdPrivacy = useCallback(() => {
    if (!adsSupported) return;
    void openAdPrivacyOptions().then(setAdsState);
  }, [adsSupported]);

  const handleClaimQuest = useCallback(
    (questId: string) => {
      const key = getLocalDateKey();
      setTodayKey(key);
      const result = claimDailyQuestReward(save, questId, key);
      if (!result) return;
      setSave(result.nextSave);
      setJustClaimedQuest(result.claimedSpec);
      soundRef.current?.playStunt();
    },
    [save]
  );

  const handleOpenTrophies = useCallback((fromSettings = false) => {
    setJustClaimedTrophy(null);
    setReturnToSettings(fromSettings);
    if (fromSettings) setSettingsOpen(false);
    setTrophyOpen(true);
  }, []);

  const handleOpenAudio = useCallback((fromSettings = false) => {
    setReturnToSettings(fromSettings);
    if (fromSettings) setSettingsOpen(false);
    setAudioOpen(true);
  }, []);

  const handleOpenLeaderboard = useCallback((fromSettings = false) => {
    setReturnToSettings(fromSettings);
    if (fromSettings) setSettingsOpen(false);
    setLeaderboardOpen(true);
  }, []);

  const handleCloseLeaderboard = useCallback(() => {
    setLeaderboardOpen(false);
    if (returnToSettingsRef.current) {
      setReturnToSettings(false);
      setSettingsOpen(true);
    }
  }, []);

  const handleCloseAudio = useCallback(() => {
    setAudioOpen(false);
    if (returnToSettingsRef.current) {
      setReturnToSettings(false);
      setSettingsOpen(true);
    }
  }, []);

  const handleCloseDaily = useCallback(() => {
    setDailyOpen(false);
    setJustClaimedLogin(null);
    setJustDoubledDaily(null);
    setJustClaimedQuest(null);
    setDailyAdMessage(null);
    if (returnToSettingsRef.current) {
      setReturnToSettings(false);
      setSettingsOpen(true);
    }
  }, []);

  const handleCloseTrophy = useCallback(() => {
    setTrophyOpen(false);
    setJustClaimedTrophy(null);
    if (returnToSettingsRef.current) {
      setReturnToSettings(false);
      setSettingsOpen(true);
    }
  }, []);

  const handleClaimTrophy = useCallback(
    (achievementId: string) => {
      const result = claimAchievementReward(save, achievementId);
      if (!result) return;
      setSave(result.nextSave);
      setJustClaimedTrophy(result.claimedSpec);
      soundRef.current?.playStunt();
    },
    [save]
  );

  // Closes the top popup, or pauses/resumes the run. Returns false if there was nothing to do.
  const closeTopLayer = useCallback((): boolean => {
    if (updateOpenRef.current) {
      setUpdateOpen(false);
    } else if (leaderboardOpenRef.current) {
      handleCloseLeaderboard();
    } else if (audioOpenRef.current) {
      handleCloseAudio();
    } else if (trophyOpenRef.current) {
      handleCloseTrophy();
    } else if (dailyOpenRef.current) {
      handleCloseDaily();
    } else if (settingsOpenRef.current) {
      setSettingsOpen(false);
    } else if (garageOpenRef.current) {
      setGarageOpen(false);
    } else if (gameStateRef.current === 'PLAYING') {
      handlePause();
    } else if (gameStateRef.current === 'PAUSED') {
      handleResume();
    } else {
      return false;
    }
    return true;
  }, [handleCloseLeaderboard, handleCloseAudio, handleCloseTrophy, handleCloseDaily, handlePause, handleResume]);

  // Android hardware back button / back gesture
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('App')) return;
    const listener = CapacitorApp.addListener('backButton', () => {
      if (closeTopLayer()) return;
      if (gameStateRef.current === 'GAME_OVER') {
        handleBackToTitleFromModal();
      } else {
        void CapacitorApp.exitApp();
      }
    });
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, [closeTopLayer, handleBackToTitleFromModal]);

  // Keyboard controls + blur safety
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (isTyping && e.code !== 'Escape') {
        return;
      }

      if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        closeTopLayer();
        return;
      }

      if (
        garageOpenRef.current ||
        dailyOpenRef.current ||
        trophyOpenRef.current ||
        leaderboardOpenRef.current ||
        settingsOpenRef.current ||
        audioOpenRef.current ||
        updateOpenRef.current
      ) {
        return;
      }

      if (e.code === 'Enter' || e.code === 'Space') {
        if (gameStateRef.current === 'TITLE_MENU') {
          e.preventDefault();
          handleStartRun();
          return;
        }
        if (gameStateRef.current === 'GAME_OVER') {
          e.preventDefault();
          handleRestartFromModal();
          return;
        }
      }

      if (
        e.code === 'KeyR' &&
        (gameStateRef.current === 'PLAYING' ||
          gameStateRef.current === 'PAUSED' ||
          gameStateRef.current === 'GAME_OVER')
      ) {
        e.preventDefault();
        if (gameStateRef.current === 'GAME_OVER') {
          handleRestartFromModal();
        } else {
          handleStartRun();
        }
        return;
      }

      if (gameStateRef.current === 'PLAYING') {
        if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault();
          keyGasRef.current = true;
          syncEngineInputs();
        } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault();
          keyBrakeRef.current = true;
          syncEngineInputs();
        } else if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
          e.preventDefault();
          if (!e.repeat) {
            engineRef.current?.setLiftHeld(true);
          }
        } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyN') {
          e.preventDefault();
          if (!e.repeat) {
            engineRef.current?.setNitroHeld(true);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keyGasRef.current = false;
        syncEngineInputs();
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keyBrakeRef.current = false;
        syncEngineInputs();
      } else if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
        engineRef.current?.setLiftHeld(false);
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyN') {
        engineRef.current?.setNitroHeld(false);
      }
    };

    const onBlur = () => {
      clearHeldInputs();
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearHeldInputs();
        if (gameStateRef.current === 'PLAYING') {
          handlePause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [closeTopLayer, 
    clearHeldInputs,
    handleCloseAudio,
    handleCloseDaily,
    handleCloseLeaderboard,
    handleCloseTrophy,
    handlePause,
    handleRestartFromModal,
    handleResume,
    handleStartRun,
    handleToggleMute,
    syncEngineInputs,
  ]);

  // Garage mutations
  const handleSelectVehicle = (id: VehicleId) => {
    setSave((prev) => ({ ...prev, selectedVehicle: id }));
  };

  const handleUnlockVehicle = (id: VehicleId) => {
    const cost = VEHICLES[id].unlockCost;
    setSave((prev) => {
      if (prev.unlockedVehicles.includes(id) || prev.diamonds < cost) return prev;
      return {
        ...prev,
        diamonds: prev.diamonds - cost,
        unlockedVehicles: [...prev.unlockedVehicles, id],
        selectedVehicle: id,
      };
    });
  };

  const handleSelectStage = (id: StageId) => {
    setSave((prev) => ({ ...prev, selectedStage: id }));
  };

  const handleUnlockStage = (id: StageId) => {
    const spec = STAGES[id];
    if (typeof spec.unlockDistance === 'number') return;
    const cost = spec.unlockCost;
    setSave((prev) => {
      if (prev.unlockedStages.includes(id) || prev.diamonds < cost) return prev;
      return {
        ...prev,
        diamonds: prev.diamonds - cost,
        unlockedStages: [...prev.unlockedStages, id],
        selectedStage: id,
      };
    });
  };

  const handleConvertCoinsToDiamonds = (diamondAmount: number) => {
    const amount = Math.floor(diamondAmount);
    if (amount <= 0) return;
    const coinCost = amount * COINS_PER_DIAMOND;
    if (saveRef.current.coins < coinCost) return;
    setSave((prev) => {
      if (prev.coins < coinCost) return prev;
      return {
        ...prev,
        coins: prev.coins - coinCost,
        diamonds: prev.diamonds + amount,
      };
    });
    soundRef.current?.playCoin();
  };

  const handleUpgrade = (key: UpgradeKey) => {
    setSave((prev) => {
      const vid = prev.selectedVehicle;
      const curLevel = prev.upgrades[vid][key];
      if (curLevel >= MAX_UPGRADE_LEVEL) return prev;
      const cost = getUpgradeCost(key, curLevel);
      if (prev.coins < cost) return prev;
      return {
        ...prev,
        coins: prev.coins - cost,
        upgrades: {
          ...prev.upgrades,
          [vid]: {
            ...prev.upgrades[vid],
            [key]: curLevel + 1,
          },
        },
      };
    });
  };

  const handleUpgradeWithFreePart = (key: UpgradeKey) => {
    const vid = save.selectedVehicle;
    const curLevel = save.upgrades[vid][key];
    if (save.freeParts <= 0 || curLevel >= MAX_UPGRADE_LEVEL) return;
    setSave((prev) => {
      const v = prev.selectedVehicle;
      const lvl = prev.upgrades[v][key];
      if (prev.freeParts <= 0 || lvl >= MAX_UPGRADE_LEVEL) return prev;
      return {
        ...prev,
        freeParts: prev.freeParts - 1,
        upgrades: {
          ...prev.upgrades,
          [v]: {
            ...prev.upgrades[v],
            [key]: lvl + 1,
          },
        },
      };
    });
    soundRef.current?.playFuel();
  };

  const handleUpdateCustomization = (
    vehicleId: VehicleId,
    patch: Partial<VehicleCustomization>
  ) => {
    setSave((prev) => ({
      ...prev,
      customizations: {
        ...prev.customizations,
        [vehicleId]: {
          ...prev.customizations[vehicleId],
          ...patch,
        },
      },
    }));
  };

  const handleResetCustomization = (vehicleId: VehicleId) => {
    setSave((prev) => ({
      ...prev,
      customizations: {
        ...prev.customizations,
        [vehicleId]: { ...DEFAULT_CUSTOMIZATIONS[vehicleId] },
      },
    }));
  };

  const handleCheckUpdates = useCallback(
    async (force = true) => {
      setUpdateChecking(true);
      try {
        const res = await checkForAppUpdate({ force });
        setUpdateResult(res);
        if (Capacitor.isNativePlatform() && res.otaAvailable && res.remote && otaState.phase === 'idle') {
          void stageOtaUpdate(res.remote, false);
        }
      } finally {
        setUpdateChecking(false);
      }
    },
    [otaState.phase, stageOtaUpdate]
  );

  const handleDownloadAndApplyOta = useCallback(
    (applyNow: boolean) => {
      const remote = updateResult?.remote;
      if (!remote) return;
      void stageOtaUpdate(remote, applyNow);
    },
    [stageOtaUpdate, updateResult]
  );

  const handleRestartToApplyOta = useCallback(() => {
    setOtaState((prev) => ({ ...prev, phase: 'applying' }));
    void applyStagedOtaUpdate();
  }, []);

  const handleOpenUpdates = useCallback(() => {
    setUpdateOpen(true);
    if (!updateResult || updateResult.status === 'error') {
      void handleCheckUpdates(true);
    }
  }, [handleCheckUpdates, updateResult]);

  const currentStage = STAGES[save.selectedStage];
  const currentVehicle = VEHICLES[save.selectedVehicle];
  const stageBest = save.bestDistances[save.selectedStage] ?? 0;
  const dailyStatus = getDailyRewardStatus(save.dailyReward, todayKey);
  const canDoubleDailyToday = canDoubleDailyRewardToday(save.dailyReward, todayKey);
  const todayClaimedDailyReward = getTodayClaimedDailyReward(save.dailyReward, todayKey);
  const dailyQuests = getHydratedDailyQuests(save.dailyQuests, todayKey);
  const readyQuestsCount = getReadyQuestsCount(save.dailyQuests, todayKey);
  const completedQuestsCount = dailyQuests.filter((q) => q.completed).length;
  const achievements = getHydratedAchievements(save);
  const readyTrophiesCount = getReadyAchievementsCount(save);
  const unlockedTrophiesCount = getUnlockedAchievementsCount(save);
  const totalSettingsReadyCount =
    readyQuestsCount + (dailyStatus.canClaimToday ? 1 : 0) + readyTrophiesCount;

  const showNativeUpdateReady =
    Capacitor.isNativePlatform() && Boolean(updateResult?.updateAvailable);

  const anyModalOpen =
    garageOpen ||
    dailyOpen ||
    trophyOpen ||
    leaderboardOpen ||
    settingsOpen ||
    audioOpen ||
    updateOpen;

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-slate-950 select-none">
      {/* Isolated Canvas Playfield */}
      <div ref={containerRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>

      {/* TITLE SCREEN OVERLAY */}
      {gameState === 'TITLE_MENU' && !anyModalOpen && (
        <div
          className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-6 md:p-8 short:p-2.5"
          style={{
            paddingLeft: 'max(0.75rem, var(--safe-left))',
            paddingRight: 'max(0.75rem, var(--safe-right))',
            paddingTop: 'max(0.65rem, var(--safe-top))',
            paddingBottom: 'max(0.65rem, var(--safe-bottom))',
          }}
        >
          <div className="relative flex flex-col gap-1.5 short:gap-1">
            {/* Top-right Install & Gear Settings Hub */}
            <div className="pointer-events-auto absolute right-0 top-0 z-10 flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenUpdates}
                aria-label={showNativeUpdateReady ? 'Update available' : 'Install and updates'}
                className={`flex h-9 sm:h-11 short:h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 sm:px-3 text-xs sm:text-sm short:text-xs font-bold shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  showNativeUpdateReady
                    ? 'border-emerald-400 bg-emerald-950/90 text-emerald-200 hover:bg-emerald-900'
                    : 'border-slate-700 bg-slate-950/90 text-slate-100 hover:bg-slate-800'
                }`}
              >
                <Download
                  className={`h-4 w-4 ${showNativeUpdateReady ? 'text-emerald-300' : 'text-amber-400'}`}
                  aria-hidden="true"
                />
                <span className="hidden min-[520px]:inline">
                  {showNativeUpdateReady ? 'Update Ready' : 'Install / App'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label={
                  totalSettingsReadyCount > 0
                    ? `Settings and rewards (${totalSettingsReadyCount} ready to claim)`
                    : 'Settings and rewards'
                }
                className={`relative flex h-9 w-9 sm:h-11 sm:w-11 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border shadow-lg transition-all duration-150 hover:scale-[1.04] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  totalSettingsReadyCount > 0
                    ? 'border-emerald-400/90 bg-emerald-950/90 text-emerald-200 hover:bg-emerald-900'
                    : 'border-slate-700 bg-slate-950/90 text-slate-100 hover:border-amber-400/70 hover:bg-slate-800'
                }`}
              >
                <Settings
                  className={`h-5 w-5 transition-transform duration-300 hover:rotate-45 ${
                    totalSettingsReadyCount > 0 ? 'text-emerald-300' : 'text-amber-400'
                  }`}
                  aria-hidden="true"
                />
                {totalSettingsReadyCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-slate-950 bg-emerald-400 px-1 font-mono text-[10px] font-extrabold text-slate-950 shadow"
                  >
                    {totalSettingsReadyCount}
                  </span>
                )}
              </button>
            </div>

            <div className="pointer-events-auto max-w-4xl pr-24 min-[520px]:pr-48">
              <TitleLockup />

              <div className="mt-2 sm:mt-3 short:mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm short:text-xs font-semibold text-white drop-shadow-[0_2px_4px_rgba(2,6,23,0.85)]">
                <span>{currentVehicle.name}</span>
                <span className="text-slate-200">{currentStage.name}</span>
                <span className="tabular-nums">Best {stageBest}m</span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {save.coins.toLocaleString()} coins
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-cyan-300 tabular-nums">
                  <Gem className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{save.diamonds.toLocaleString()}</span>
                </span>
                {save.freeParts > 0 && (
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {save.freeParts} free {save.freeParts === 1 ? 'part' : 'parts'}
                  </span>
                )}
              </div>

              <div className="mt-3 sm:mt-4 short:mt-2 flex flex-wrap items-center gap-2 sm:gap-2.5 short:gap-1.5">
                <button
                  type="button"
                  onClick={handleStartRun}
                  className="whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-5 py-2 sm:px-6 sm:py-2.5 short:px-4 short:py-1.5 font-display text-xl sm:text-2xl short:text-lg font-extrabold tracking-wide text-slate-950 shadow-xl transition-transform duration-150 hover:scale-[1.02] hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  Drive Now
                </button>
                <button
                  type="button"
                  onClick={() => setGarageOpen(true)}
                  className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2 sm:px-4 sm:py-2.5 short:px-3 short:py-1.5 text-xs sm:text-sm short:text-xs font-bold text-white shadow-lg transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <Wrench className="h-4 w-4 text-amber-400" />
                  <span>Garage & Stages</span>
                </button>
                <PWAInstallButton />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <p className="rounded-lg bg-slate-950/80 px-3 py-1.5 short:py-1 text-[11px] sm:text-xs font-medium text-slate-200 shadow">
              {isTouchDevice
                ? 'Tap Brake, Nitro, Lift & Gas pedals to climb hills and pull stunts'
                : 'D / Right Gas · A / Left Brake · Shift / N Nitro · Space / W Lift · Esc / P Pause'}
            </p>
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 px-3 py-1.5 short:py-1 text-[11px] sm:text-xs font-semibold text-amber-300 shadow">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Offline Mode</span>
              </span>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE PLAY HUD */}
      {gameState === 'PLAYING' && (
        <HudOverlay
          hud={hud}
          muted={save.muted}
          isTouchDevice={isTouchDevice}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onGasChange={(held) => {
            pointerGasRef.current = held;
            syncEngineInputs();
          }}
          onBrakeChange={(held) => {
            pointerBrakeRef.current = held;
            syncEngineInputs();
          }}
          onLiftChange={(held) => {
            engineRef.current?.setLiftHeld(held);
          }}
          onNitroChange={(held) => {
            engineRef.current?.setNitroHeld(held);
          }}
        />
      )}

      {/* PAUSE & GAME OVER MODALS */}
      {(gameState === 'PAUSED' || gameState === 'GAME_OVER') && !anyModalOpen && (
        <EndModal
          mode={gameState}
          summary={runSummary}
          stageId={save.selectedStage}
          vehicleId={save.selectedVehicle}
          isTouchDevice={isTouchDevice}
          readyQuestsCount={readyQuestsCount}
          completedQuests={runCompletedQuests}
          readyTrophiesCount={readyTrophiesCount}
          unlockedTrophies={runUnlockedTrophies}
          unlockedStages={runUnlockedStages}
          showDoubleCoinsAd={adsSupported && Boolean(runSummary && runSummary.totalEarned > 0)}
          doubleCoinsClaimed={runCoinsDoubled}
          doubleCoinsBusy={adBusy}
          adMessage={runAdMessage}
          onWatchDoubleCoinsAd={() => void handleDoubleRunCoins()}
          relayEndpointAvailable={relayStatus.relayEndpointAvailable}
          relayConfigured={relayStatus.configured}
          onResume={handleResume}
          onRestart={handleRestartFromModal}
          onOpenGarage={handleOpenGarageFromEndModal}
          onOpenQuests={() => handleOpenDailyHub('quests', false)}
          onOpenTrophies={() => handleOpenTrophies(false)}
          onOpenChannel={() => handleOpenLeaderboard(false)}
          onPostRunScore={() => void handlePostCurrentRun()}
          postingScore={postingScore}
          scorePostResult={scorePostResult}
          onOpenAudio={() => handleOpenAudio(false)}
          onBackToTitle={handleBackToTitleFromModal}
        />
      )}

      {/* GARAGE & STAGES MODAL */}
      {garageOpen && (
        <GarageModal
          save={save}
          onClose={() => setGarageOpen(false)}
          onSelectVehicle={handleSelectVehicle}
          onUnlockVehicle={handleUnlockVehicle}
          onSelectStage={handleSelectStage}
          onUnlockStage={handleUnlockStage}
          onConvertCoinsToDiamonds={handleConvertCoinsToDiamonds}
          onUpgrade={handleUpgrade}
          onUpgradeWithFreePart={handleUpgradeWithFreePart}
          onUpdateCustomization={handleUpdateCustomization}
          onResetCustomization={handleResetCustomization}
          onStartDrive={handleStartRun}
        />
      )}

      {/* PUBLIC TELEGRAM SCORE CHANNEL & RECORDS MODAL */}
      {leaderboardOpen && (
        <TelegramFeedModal
          initialStageId={save.selectedStage}
          driverName={save.driverName}
          telegramAutoPost={save.telegramAutoPost}
          ghostEnabled={save.ghostEnabled}
          selectedVehicle={save.selectedVehicle}
          localBestDistances={save.bestDistances}
          relayStatus={relayStatus}
          onChangeDriverName={handleChangeDriverName}
          onToggleAutoPost={handleToggleAutoPost}
          onToggleGhost={handleToggleGhost}
          onPostBestScore={handlePostBestScore}
          backLabel={returnToSettings ? 'Back to settings' : undefined}
          onClose={handleCloseLeaderboard}
          onStartDrive={handleStartStageRun}
        />
      )}

      {/* GEAR SETTINGS & REWARDS HUB MODAL */}
      {settingsOpen && (
        <SettingsHubModal
          coins={save.coins}
          diamonds={save.diamonds}
          muted={save.muted}
          readyQuestsCount={readyQuestsCount}
          completedQuestsCount={completedQuestsCount}
          totalQuestsCount={dailyQuests.length}
          loginStatus={dailyStatus}
          readyTrophiesCount={readyTrophiesCount}
          unlockedTrophiesCount={unlockedTrophiesCount}
          totalTrophiesCount={achievements.length}
          scoreChannelLive={relayStatus.relayEndpointAvailable && relayStatus.configured}
          showAdPrivacyOptions={adsSupported && adsState.privacyOptionsRequired}
          onOpenAdPrivacy={handleOpenAdPrivacy}
          onToggleMute={handleToggleMute}
          onOpenAudio={() => handleOpenAudio(true)}
          onOpenQuests={() => handleOpenDailyHub('quests', true)}
          onOpenDailyLogin={() => handleOpenDailyHub('login', true)}
          onOpenTrophies={() => handleOpenTrophies(true)}
          onOpenScoreChannel={() => handleOpenLeaderboard(true)}
          onBack={() => setSettingsOpen(false)}
        />
      )}

      {/* DAILY QUESTS & LOGIN REWARDS MODAL */}
      {dailyOpen && (
        <DailyRewardModal
          initialTab={dailyTab}
          save={save}
          loginStatus={dailyStatus}
          quests={dailyQuests}
          justClaimedLogin={justClaimedLogin}
          justDoubledDaily={justDoubledDaily}
          justClaimedQuest={justClaimedQuest}
          showDoubleDailyAd={adsSupported}
          canDoubleToday={canDoubleDailyToday}
          todayClaimedReward={todayClaimedDailyReward}
          doubleDailyBusy={adBusy}
          adMessage={dailyAdMessage}
          onWatchDoubleDailyAd={() => void handleDoubleDailyReward()}
          onClaimLogin={handleClaimDailyReward}
          onClaimQuest={handleClaimQuest}
          backLabel={returnToSettings ? 'Back to settings' : undefined}
          onClose={handleCloseDaily}
          onOpenGarage={() => {
            setDailyOpen(false);
            setReturnToSettings(false);
            setJustClaimedLogin(null);
            setJustDoubledDaily(null);
            setJustClaimedQuest(null);
            setDailyAdMessage(null);
            setGarageOpen(true);
          }}
          onStartDrive={handleStartRun}
        />
      )}

      {/* ACHIEVEMENTS TROPHY ROOM MODAL */}
      {trophyOpen && (
        <TrophyRoomModal
          save={save}
          achievements={achievements}
          justClaimed={justClaimedTrophy}
          onClaim={handleClaimTrophy}
          onOpenGarage={() => {
            setTrophyOpen(false);
            setReturnToSettings(false);
            setJustClaimedTrophy(null);
            setGarageOpen(true);
          }}
          onStartDrive={handleStartRun}
          backLabel={returnToSettings ? 'Back to settings' : undefined}
          onClose={handleCloseTrophy}
        />
      )}

      {/* AUDIO & FEEL SETTINGS MODAL */}
      {audioOpen && (
        <AudioSettingsModal
          settings={save.audioSettings}
          muted={save.muted}
          hapticsEnabled={save.hapticsEnabled}
          ghostEnabled={save.ghostEnabled}
          onChange={handleUpdateAudioSettings}
          onToggleMute={handleToggleMute}
          onToggleHaptics={handleToggleHaptics}
          onToggleGhost={handleToggleGhost}
          onReset={handleResetAudioSettings}
          onPreviewEngine={() => soundRef.current?.playEnginePreview()}
          onPreviewSuspension={() => soundRef.current?.playSuspensionSqueak(0.75, true)}
          onPreviewCoin={() => soundRef.current?.playCoin()}
          onPreviewMusic={() => soundRef.current?.playMusicPreview()}
          backLabel={returnToSettings ? 'Back to settings' : undefined}
          onClose={handleCloseAudio}
        />
      )}

      {/* IN-APP OTA & APK UPDATE CHECK MODAL */}
      {updateOpen && (
        <UpdateModal
          result={updateResult}
          checking={updateChecking}
          otaState={otaState}
          effectiveVersion={effectiveVersionInfo.version}
          effectiveBuild={effectiveVersionInfo.build}
          isOtaBundle={effectiveVersionInfo.isOtaBundle}
          onDownloadAndApplyOta={handleDownloadAndApplyOta}
          onRestartToApplyOta={handleRestartToApplyOta}
          onCheckAgain={() => void handleCheckUpdates(true)}
          onClose={() => setUpdateOpen(false)}
        />
      )}
    </div>
  );
}
