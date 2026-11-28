import React from 'react';
import {
  CheckCircle2,
  Coffee,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
} from 'lucide-react';
import { PomodoroMode, PomodoroSettings } from '../types';

interface PomodoroViewProps {
  mode: PomodoroMode;
  timeLeft: number;
  isRunning: boolean;
  completedCount: number;
  sessionElapsedSeconds: number;
  settings: PomodoroSettings;
  onSwitchMode: (mode: PomodoroMode) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onFinalizeEarly: () => void;
  onAddTime: (mins: number) => void;
  onUpdateSettings: (settings: PomodoroSettings) => void;
}

export const PomodoroView: React.FC<PomodoroViewProps> = ({
  mode,
  timeLeft,
  isRunning,
  completedCount,
  sessionElapsedSeconds,
  settings,
  onSwitchMode,
  onTogglePlay,
  onReset,
  onFinalizeEarly,
  onAddTime,
  onUpdateSettings,
}) => {
  const totalSecondsForMode =
    (mode === 'focus'
      ? settings.focusDuration
      : mode === 'short-break'
      ? settings.shortBreakDuration
      : settings.longBreakDuration) * 60;

  const safeTotal = Math.max(1, totalSecondsForMode);
  const progress = Math.max(0, Math.min(1, 1 - timeLeft / safeTotal));

  const mins = Math.floor(Math.max(0, timeLeft) / 60);
  const secs = Math.max(0, timeLeft) % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const modeMeta: Record<
    PomodoroMode,
    { label: string; subtitle: string; accent: string; ringClass: string }
  > = {
    focus: {
      label: 'تمرکز عمیق',
      subtitle: 'زمان مطالعه متمرکز بدون حواس‌پرتی',
      accent: 'bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950',
      ringClass: 'stroke-neutral-900 dark:stroke-white',
    },
    'short-break': {
      label: 'استراحت کوتاه',
      subtitle: 'تنفس عمیق و استراحت چشم‌ها',
      accent: 'bg-emerald-600 hover:bg-emerald-500 text-white',
      ringClass: 'stroke-emerald-600 dark:stroke-emerald-400',
    },
    'long-break': {
      label: 'استراحت بلند',
      subtitle: 'بازیابی انرژی پس از یک دوره کامل',
      accent: 'bg-sky-600 hover:bg-sky-500 text-white',
      ringClass: 'stroke-sky-600 dark:stroke-sky-400',
    },
  };

  const currentMeta = modeMeta[mode];

  return (
    <div
      className="flex-1 h-full overflow-y-auto bg-neutral-100/80 dark:bg-neutral-950 p-4 sm:p-6 md:p-8 flex flex-col items-center justify-center select-none"
      dir="rtl"
    >
      <div className="w-full max-w-2xl space-y-5 my-auto">
        {/* Header & Mode Switcher */}
        <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-neutral-900 dark:text-neutral-100">
                تایمر پومودورو
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{currentMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-2xl self-start sm:self-auto">
            {(
              [
                { id: 'focus', label: 'مطالعه' },
                { id: 'short-break', label: 'استراحت کوتاه' },
                { id: 'long-break', label: 'استراحت بلند' },
              ] as { id: PomodoroMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSwitchMode(item.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  mode === item.id
                    ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Main Timer Card */}
        <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-[0_14px_34px_-4px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.07)] dark:shadow-[0_14px_34px_-4px_rgba(0,0,0,0.5)] flex flex-col items-center gap-6">
          <div className="relative w-64 h-64 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 260 260">
              <circle
                cx="130"
                cy="130"
                r={radius}
                fill="none"
                strokeWidth="12"
                className="stroke-neutral-100 dark:stroke-neutral-800"
              />
              <circle
                cx="130"
                cy="130"
                r={radius}
                fill="none"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`${currentMeta.ringClass} transition-[stroke-dashoffset] duration-500 ease-out`}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 mb-1">
                {currentMeta.label}
              </span>
              <div
                dir="ltr"
                className="text-5xl font-black tracking-tight text-neutral-900 dark:text-neutral-100 font-mono tabular-nums"
              >
                {formattedTime}
              </div>
              {sessionElapsedSeconds >= 60 && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
                  {Math.floor(sessionElapsedSeconds / 60)} دقیقه ثبت‌پذیر
                </span>
              )}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onReset}
              className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 flex items-center justify-center cursor-pointer ios-spring-btn"
              title="بازنشانی زمان"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              className={`px-8 h-12 rounded-2xl font-bold text-sm flex items-center gap-2 shadow-lg cursor-pointer ios-spring-btn ${currentMeta.accent}`}
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>توقف موقت</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>شروع</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onAddTime(5)}
              className="h-11 px-3.5 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-xs font-bold flex items-center gap-1 cursor-pointer ios-spring-btn tabular-nums"
              title="افزودن ۵ دقیقه"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>5 دقیقه</span>
            </button>
          </div>

          {sessionElapsedSeconds >= 60 && (
            <button
              type="button"
              onClick={onFinalizeEarly}
              className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>پایان و ثبت نشست تا الان در آمار</span>
            </button>
          )}
        </div>

        {/* Bottom Stats & Quick Duration Presets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-[0_10px_24px_-4px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_24px_-4px_rgba(0,0,0,0.45)] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                  دورهای تکمیل‌شده
                </span>
                <span className="text-lg font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {completedCount} دوره
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.max(1, settings.roundsBeforeLongBreak) }).map((_, i) => {
                const filled = i < (completedCount % settings.roundsBeforeLongBreak);
                return (
                  <span
                    key={i}
                    className={`w-2.5 h-2.5 rounded-full ${
                      filled ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-200 dark:bg-neutral-700'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-[0_10px_24px_-4px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_24px_-4px_rgba(0,0,0,0.45)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex items-center justify-center shrink-0">
                {mode === 'focus' ? (
                  <Sparkles className="w-4 h-4" />
                ) : (
                  <Coffee className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                  مدت تمرکز سریع
                </span>
                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">تغییر پیش‌فرض مطالعه</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {[25, 45, 60].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      focusDuration: d,
                    })
                  }
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                    settings.focusDuration === d
                      ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                      : 'bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
