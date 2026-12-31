import React from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ChevronRight,
  Gem,
  Gift,
  Send,
  Settings,
  SlidersHorizontal,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DailyRewardStatus } from '../game/dailyRewards';

interface SettingsHubModalProps {
  coins: number;
  diamonds: number;
  muted: boolean;
  readyQuestsCount: number;
  completedQuestsCount: number;
  totalQuestsCount: number;
  loginStatus: DailyRewardStatus;
  readyTrophiesCount: number;
  unlockedTrophiesCount: number;
  totalTrophiesCount: number;
  scoreChannelLive: boolean;
  showAdPrivacyOptions?: boolean;
  onOpenAdPrivacy?: () => void;
  onToggleMute: () => void;
  onOpenAudio: () => void;
  onOpenQuests: () => void;
  onOpenDailyLogin: () => void;
  onOpenTrophies: () => void;
  onOpenScoreChannel: () => void;
  onBack: () => void;
}

export const SettingsHubModal: React.FC<SettingsHubModalProps> = ({
  coins,
  diamonds,
  muted,
  readyQuestsCount,
  completedQuestsCount,
  totalQuestsCount,
  loginStatus,
  readyTrophiesCount,
  unlockedTrophiesCount,
  totalTrophiesCount,
  scoreChannelLive,
  showAdPrivacyOptions = false,
  onOpenAdPrivacy,
  onToggleMute,
  onOpenAudio,
  onOpenQuests,
  onOpenDailyLogin,
  onOpenTrophies,
  onOpenScoreChannel,
  onBack,
}) => {
  const loginReady = loginStatus.canClaimToday;
  const totalReady = readyQuestsCount + (loginReady ? 1 : 0) + readyTrophiesCount;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onBack();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-2.5 sm:p-4 short:p-1.5"
      style={{
        paddingLeft: 'max(0.6rem, var(--safe-left))',
        paddingRight: 'max(0.6rem, var(--safe-right))',
        paddingTop: 'max(0.6rem, var(--safe-top))',
        paddingBottom: 'max(0.6rem, var(--safe-bottom))',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Settings and rewards menu"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-900 text-slate-100 shadow-2xl"
      >
        {/* Top Accent Stripe */}
        <div className="h-1 w-full bg-gradient-to-r from-amber-500 via-amber-400 to-orange-500 shrink-0" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5 sm:px-5 sm:py-3 short:py-1.5">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to home screen"
              className="flex h-8 sm:h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-700 bg-slate-950/80 px-2.5 text-xs sm:text-sm font-bold text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <ArrowLeft className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              <span>Back</span>
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden min-[400px]:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-400">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-2xl short:text-lg font-extrabold tracking-wide text-white leading-none truncate">
                  Settings & Rewards
                </h2>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden min-[440px]:flex items-center gap-1.5 font-mono text-xs sm:text-sm font-bold text-amber-300 tabular-nums">
              <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" aria-hidden="true">
                <circle cx="10" cy="10" r="8.5" fill="#FACC15" stroke="#92400E" strokeWidth="2" />
                <circle cx="10" cy="10" r="4.5" fill="#FEF08A" />
              </svg>
              <span>{coins.toLocaleString()}</span>
            </div>
            <div className="hidden min-[440px]:flex items-center gap-1 font-mono text-xs sm:text-sm font-bold text-cyan-300 tabular-nums">
              <Gem className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{diamonds.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onBack}
              aria-label="Close settings menu"
              className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 short:py-2 space-y-3.5 sm:space-y-4 short:space-y-2.5">
          {/* Section 1: Sound & Audio */}
          <section aria-label="Sound and audio controls">
            <p className="mb-1.5 sm:mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Sound & Audio
            </p>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2 sm:gap-2.5">
              {/* Speaker Quick Toggle */}
              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={!muted}
                className={`group flex items-center justify-between gap-3 rounded-xl border p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  muted
                    ? 'border-red-500/45 bg-red-950/30 hover:border-red-400/70 hover:bg-red-950/45'
                    : 'border-emerald-500/50 bg-emerald-950/25 hover:border-emerald-400/80 hover:bg-emerald-950/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      muted
                        ? 'border-red-500/50 bg-red-500/15 text-red-300'
                        : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                    }`}
                    aria-hidden="true"
                  >
                    {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Speaker
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        muted ? 'text-red-300' : 'text-emerald-300'
                      }`}
                    >
                      {muted ? 'Muted · Tap to unmute' : 'Sound On · Tap to mute'}
                    </div>
                  </div>
                </div>

                {/* Switch Indicator */}
                <span
                  aria-hidden="true"
                  className={`relative flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                    muted
                      ? 'border-slate-700 bg-slate-950'
                      : 'border-emerald-400/60 bg-emerald-500/90'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition-transform duration-150 ${
                      muted ? 'translate-x-1' : 'translate-x-6'
                    }`}
                  />
                </span>
              </button>

              {/* Audio Mixer Settings */}
              <button
                type="button"
                onClick={onOpenAudio}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-700/90 bg-slate-950/70 p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 hover:border-amber-400/70 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/45 bg-amber-500/15 text-amber-400 transition-colors group-hover:bg-amber-500/25"
                    aria-hidden="true"
                  >
                    <SlidersHorizontal className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Audio
                    </div>
                    <div className="text-xs font-medium text-slate-400 truncate">
                      Volume, Haptics & Ghost
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className="h-5 w-5 shrink-0 text-slate-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-amber-400"
                  aria-hidden="true"
                />
              </button>
            </div>
          </section>

          {/* Section 2: Rewards & Progress */}
          <section aria-label="Quests, daily login, and trophies">
            <div className="mb-1.5 sm:mb-2 flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Progress & Rewards
              </p>
              {totalReady > 0 && (
                <span className="font-mono text-[11px] font-bold text-emerald-300 tabular-nums">
                  {totalReady} ready to claim
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 min-[460px]:grid-cols-2 min-[640px]:grid-cols-4 gap-2 sm:gap-2.5">
              {/* Quests */}
              <button
                type="button"
                onClick={onOpenQuests}
                className={`group relative flex min-[640px]:flex-col items-center min-[640px]:items-start justify-between gap-2.5 rounded-xl border p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  readyQuestsCount > 0
                    ? 'border-emerald-400/75 bg-emerald-950/35 hover:border-emerald-300 hover:bg-emerald-950/55'
                    : 'border-slate-700/90 bg-slate-950/70 hover:border-amber-400/70 hover:bg-slate-800/80'
                }`}
              >
                <div className="flex w-full min-[640px]:w-full items-center gap-3 min-[640px]:justify-between min-w-0">
                  <span
                    className={`flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border ${
                      readyQuestsCount > 0
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                    }`}
                    aria-hidden="true"
                  >
                    <Target className="h-5 w-5" />
                  </span>
                  <div className="min-[640px]:hidden min-w-0 flex-1">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Quests
                    </div>
                    <div
                      className={`text-xs font-semibold tabular-nums ${
                        readyQuestsCount > 0 ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {readyQuestsCount > 0
                        ? `${readyQuestsCount} ready to claim`
                        : `${completedQuestsCount}/${totalQuestsCount} completed today`}
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                      readyQuestsCount > 0
                        ? 'text-emerald-300'
                        : 'text-slate-500 group-hover:text-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="hidden min-[640px]:block w-full pt-0.5">
                  <div className="font-display text-lg font-extrabold tracking-wide text-white leading-tight">
                    Quests
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
                      readyQuestsCount > 0 ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {readyQuestsCount > 0
                      ? `${readyQuestsCount} Ready`
                      : `${completedQuestsCount}/${totalQuestsCount} Done`}
                  </div>
                </div>
              </button>

              {/* Daily Login */}
              <button
                type="button"
                onClick={onOpenDailyLogin}
                className={`group relative flex min-[640px]:flex-col items-center min-[640px]:items-start justify-between gap-2.5 rounded-xl border p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  loginReady
                    ? 'border-emerald-400/75 bg-emerald-950/35 hover:border-emerald-300 hover:bg-emerald-950/55'
                    : 'border-slate-700/90 bg-slate-950/70 hover:border-amber-400/70 hover:bg-slate-800/80'
                }`}
              >
                <div className="flex w-full items-center gap-3 min-[640px]:justify-between min-w-0">
                  <span
                    className={`flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border ${
                      loginReady
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    }`}
                    aria-hidden="true"
                  >
                    <Gift className="h-5 w-5" />
                  </span>
                  <div className="min-[640px]:hidden min-w-0 flex-1">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Daily Login
                    </div>
                    <div
                      className={`text-xs font-semibold tabular-nums ${
                        loginReady ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {loginReady
                        ? `Day ${loginStatus.activeDay} reward ready!`
                        : `Day ${loginStatus.completedDays} claimed`}
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                      loginReady
                        ? 'text-emerald-300'
                        : 'text-slate-500 group-hover:text-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="hidden min-[640px]:block w-full pt-0.5">
                  <div className="font-display text-lg font-extrabold tracking-wide text-white leading-tight">
                    Daily Login
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
                      loginReady ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {loginReady ? 'Ready!' : `Day ${loginStatus.completedDays}/7`}
                  </div>
                </div>
              </button>

              {/* Trophies */}
              <button
                type="button"
                onClick={onOpenTrophies}
                className={`group relative flex min-[640px]:flex-col items-center min-[640px]:items-start justify-between gap-2.5 rounded-xl border p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  readyTrophiesCount > 0
                    ? 'border-emerald-400/75 bg-emerald-950/35 hover:border-emerald-300 hover:bg-emerald-950/55'
                    : 'border-slate-700/90 bg-slate-950/70 hover:border-amber-400/70 hover:bg-slate-800/80'
                }`}
              >
                <div className="flex w-full items-center gap-3 min-[640px]:justify-between min-w-0">
                  <span
                    className={`flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border ${
                      readyTrophiesCount > 0
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-amber-400/45 bg-amber-500/15 text-amber-300'
                    }`}
                    aria-hidden="true"
                  >
                    <Trophy className="h-5 w-5" />
                  </span>
                  <div className="min-[640px]:hidden min-w-0 flex-1">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Trophies
                    </div>
                    <div
                      className={`text-xs font-semibold tabular-nums ${
                        readyTrophiesCount > 0 ? 'text-emerald-300' : 'text-slate-400'
                      }`}
                    >
                      {readyTrophiesCount > 0
                        ? `${readyTrophiesCount} trophy ready to claim`
                        : `${unlockedTrophiesCount}/${totalTrophiesCount} unlocked`}
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                      readyTrophiesCount > 0
                        ? 'text-emerald-300'
                        : 'text-slate-500 group-hover:text-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="hidden min-[640px]:block w-full pt-0.5">
                  <div className="font-display text-lg font-extrabold tracking-wide text-white leading-tight">
                    Trophies
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
                      readyTrophiesCount > 0 ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {readyTrophiesCount > 0
                      ? `${readyTrophiesCount} Ready`
                      : `${unlockedTrophiesCount}/${totalTrophiesCount}`}
                  </div>
                </div>
              </button>

              {/* Score Channel */}
              <button
                type="button"
                onClick={onOpenScoreChannel}
                className="group relative flex min-[640px]:flex-col items-center min-[640px]:items-start justify-between gap-2.5 rounded-xl border border-slate-700/90 bg-slate-950/70 p-3 sm:p-3.5 short:p-2.5 text-left transition-all duration-150 hover:border-sky-400/70 hover:bg-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <div className="flex w-full items-center gap-3 min-[640px]:justify-between min-w-0">
                  <span
                    className="flex h-10 w-10 short:h-9 short:w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/45 bg-sky-500/15 text-sky-300 transition-colors group-hover:bg-sky-500/25"
                    aria-hidden="true"
                  >
                    <Send className="h-5 w-5" />
                  </span>
                  <div className="min-[640px]:hidden min-w-0 flex-1">
                    <div className="font-display text-lg short:text-base font-extrabold tracking-wide text-white leading-tight">
                      Score Channel
                    </div>
                    <div className={`text-xs font-semibold ${scoreChannelLive ? 'text-sky-300' : 'text-slate-400'}`}>
                      {scoreChannelLive ? 'Live Telegram feed' : 'Share & stage records'}
                    </div>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-sky-400"
                    aria-hidden="true"
                  />
                </div>
                <div className="hidden min-[640px]:block w-full pt-0.5">
                  <div className="font-display text-lg font-extrabold tracking-wide text-white leading-tight">
                    Score Channel
                  </div>
                  <div className={`mt-0.5 font-mono text-xs font-bold ${scoreChannelLive ? 'text-sky-300' : 'text-slate-400'}`}>
                    {scoreChannelLive ? 'Live Feed' : 'Records'}
                  </div>
                </div>
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-3.5 py-2 sm:px-5 sm:py-2.5 short:py-1.5">
          <div className="flex items-center gap-3 min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-slate-400">
              Crestline Climb · Press <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">Esc</kbd> to go back
            </p>
            {showAdPrivacyOptions && onOpenAdPrivacy && (
              <button
                type="button"
                onClick={onOpenAdPrivacy}
                className="whitespace-nowrap rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                Ad Privacy
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-amber-500 px-4 py-1.5 sm:px-5 sm:py-2 text-xs sm:text-sm font-extrabold text-slate-950 shadow transition-colors hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
