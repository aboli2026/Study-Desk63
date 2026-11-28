import React, { useMemo, useState, useEffect, startTransition } from 'react';
import {
  Award,
  BarChart2,
  BookOpen,
  Calendar,
  CalendarCheck,
  Check,
  Clock,
  Download,
  Flame,
  Minus,
  Search,
  Sun,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import {
  ActiveStudyTarget,
  FileCategory,
  PomodoroSession,
  StudyFile,
  StudyTask,
  extractTimestampFromAny,
  toEnglishDigits,
} from '../types';
import { getAllTasksFromStorage } from '../utils/fileStorage';
import {
  CategoryShareItem,
  HeatmapDayCell,
  SessionProgressSummary,
  StudyProgressEntry,
  StudyStreakStats,
  SubjectShareItem,
  WeeklyTrendPoint,
  cleanLessonTitle,
  computeDailyStudyStats,
  computeOverallStudyStats,
  computeStudyStreak,
  computeWeeklyStudyStats,
  formatCompactMinutesPersian,
  formatDurationPersian,
  formatSignedPercentLabel,
  getSessionTimestampMs,
  isStudySession,
  loadStudyProgressHistory,
  toLocalDayKey,
} from '../utils/studyStatsEngine';
import { StudyLineChart } from './StudyLineChart';
import { ReviewPlanTab } from './ReviewPlanTab';
import { DailyAnalyticsSection } from './DailyAnalyticsSection';
import {
  computeStickyReviewPlan,
  loadStickyReviewRecords,
} from '../utils/reviewPlanEngine';

interface AnalyticsViewProps {
  sessions: PomodoroSession[];
  files: StudyFile[];
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
  onActiveStudyTargetChange?: (target: ActiveStudyTarget | null) => void;
}

type MainAnalyticsTab = 'stats' | 'plan';
type StatsPeriod = 'daily' | 'weekly' | 'all';

const DAILY_GOAL_STORAGE_KEY = 'study_daily_goal_minutes';
const DEFAULT_DAILY_GOAL_MINUTES = 240; // 4 hours

function loadDailyGoalMinutes(): number {
  try {
    const raw = localStorage.getItem(DAILY_GOAL_STORAGE_KEY);
    if (!raw) return DEFAULT_DAILY_GOAL_MINUTES;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 1440) {
      return Math.round(parsed);
    }
    return DEFAULT_DAILY_GOAL_MINUTES;
  } catch {
    return DEFAULT_DAILY_GOAL_MINUTES;
  }
}

function loadCategoriesFromStorage(): FileCategory[] {
  try {
    const raw = localStorage.getItem('study_file_categories');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getProgressToneClass(direction: SessionProgressSummary['direction']): string {
  if (direction === 'up') return 'text-emerald-600 dark:text-emerald-400';
  if (direction === 'down') return 'text-amber-600 dark:text-amber-400';
  return 'text-neutral-900 dark:text-neutral-100';
}

const SessionProgressInlineBadge: React.FC<{
  progress?: SessionProgressSummary;
  label?: string;
  className?: string;
}> = ({ progress, label = 'پیشرفت نسبت به نشست قبلی', className = '' }) => {
  if (!progress) return null;
  return (
    <div
      className={`inline-flex items-center gap-1.5 bg-neutral-100/80 dark:bg-neutral-800 px-2.5 py-1 rounded-xl text-[11px] tabular-nums ${className}`}
      title={progress.detailLabel}
    >
      <span className="text-neutral-500 dark:text-neutral-400 font-medium whitespace-nowrap">{label}:</span>
      <span
        dir="ltr"
        className={`font-extrabold ${getProgressToneClass(progress.direction)}`}
      >
        {progress.percentLabel}
      </span>
    </div>
  );
};

const SessionProgressKpiCard: React.FC<{
  progress: SessionProgressSummary;
  className?: string;
}> = ({ progress, className = '' }) => {
  const iconWrapClass =
    progress.direction === 'up'
      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
      : progress.direction === 'down'
        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200';

  return (
    <div
      className={`bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3 ${className}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
            پیشرفت نسبت به نشست قبلی
          </span>
          <div
            dir="ltr"
            className={`text-xl sm:text-2xl font-extrabold tabular-nums mt-1.5 text-right ${getProgressToneClass(
              progress.direction
            )}`}
          >
            {progress.percentLabel}
          </div>
        </div>
        <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${iconWrapClass}`}>
          {progress.direction === 'up' ? (
            <TrendingUp className="w-5 h-5" />
          ) : progress.direction === 'down' ? (
            <TrendingDown className="w-5 h-5" />
          ) : (
            <Minus className="w-5 h-5" />
          )}
        </div>
      </div>

      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block truncate tabular-nums">
        {progress.detailLabel}
      </span>
    </div>
  );
};

const StudyStreakCard: React.FC<{
  streak: StudyStreakStats;
  className?: string;
}> = ({ streak, className = '' }) => {
  const statusText = streak.studiedToday
    ? 'امروز ثبت شد'
    : streak.currentStreak > 0
      ? 'امروز هنوز ثبت نشده'
      : 'امروز شروع کنید';

  return (
    <div
      className={`bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3 ${className}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
            روزهای مطالعه پیاپی
          </span>
          <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
            {streak.currentStreak} روز
          </div>
        </div>
        <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
          <Flame className="w-5 h-5" />
        </div>
      </div>

      <div className="space-y-2">
        <div
          className="grid grid-cols-7 gap-1.5"
          aria-label="وضعیت مطالعه هفته جاری از شنبه تا جمعه"
        >
          {streak.recentSevenDays.map((day) => {
            const tileStyle = day.studied
              ? day.isToday
                ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 ring-2 ring-neutral-900/25 dark:ring-white/30'
                : 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
              : day.isToday
                ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-100 ring-1 ring-neutral-400 dark:ring-neutral-500'
                : day.isFuture
                  ? 'bg-neutral-50 dark:bg-neutral-800/40 text-neutral-300 dark:text-neutral-600'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500';

            return (
              <div
                key={day.dayKey}
                title={`${day.weekdayLabel} ${day.dateLabel}${day.studied ? ' · مطالعه ثبت شده' : ''}`}
                aria-label={`${day.weekdayLabel} ${day.dateLabel}${day.studied ? '، مطالعه ثبت شده' : day.isFuture ? '، پیش‌رو' : '، بدون مطالعه'}`}
                className={`h-7 rounded-xl flex items-center justify-center text-[11px] font-bold transition-colors ${tileStyle}`}
              >
                {day.weekdayShort}
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
          <span className="truncate">{statusText}</span>
          {streak.longestStreak > 0 && (
            <span className="shrink-0">
              بیشترین رکورد: {streak.longestStreak} روز
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

const OverallWeeklyTrendChart: React.FC<{
  points: WeeklyTrendPoint[];
  recentFourWeeksMinutes: number;
  previousFourWeeksMinutes: number;
  fourWeekDeltaPercent: number | null;
  sessionProgress?: SessionProgressSummary;
}> = ({
  points,
  recentFourWeeksMinutes,
  previousFourWeeksMinutes,
  fourWeekDeltaPercent,
  sessionProgress,
}) => {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const maxMinutes = useMemo(() => {
    const peak = points.reduce((m, p) => Math.max(m, p.minutes), 0);
    if (peak <= 0) return 120;
    return Math.ceil(peak / 60) * 60;
  }, [points]);

  const activePoint =
    activeIdx !== null && points[activeIdx] ? points[activeIdx] : null;

  const avgWeeklyMinutes = useMemo(() => {
    const nonZero = points.filter((p) => p.minutes > 0);
    if (nonZero.length === 0) return 0;
    return Math.round(nonZero.reduce((acc, p) => acc + p.minutes, 0) / nonZero.length);
  }, [points]);

  const avgLineBottomPct =
    avgWeeklyMinutes > 0 ? Math.min(96, Math.round((avgWeeklyMinutes / maxMinutes) * 100)) : 0;

  return (
    <section
      aria-label="روند مطالعه 12 هفته اخیر"
      className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            روند مطالعه 12 هفته اخیر
          </h2>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
            {activePoint
              ? `${activePoint.rangeLabel} · ${formatDurationPersian(activePoint.minutes)} (${activePoint.sessionCount} نشست در ${activePoint.activeDays} روز)`
              : avgWeeklyMinutes > 0
                ? `میانگین هفته‌های فعال: ${formatDurationPersian(avgWeeklyMinutes)}`
                : 'مقایسه حجم مطالعه هفتگی در ۳ ماه گذشته'}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5 text-left tabular-nums">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              ۴ هفته اخیر: {formatDurationPersian(recentFourWeeksMinutes)}
            </div>
            {fourWeekDeltaPercent !== null && (
              <span
                dir="ltr"
                className={`text-xs font-extrabold px-2 py-0.5 rounded-lg bg-neutral-100/80 dark:bg-neutral-800 ${
                  fourWeekDeltaPercent > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : fourWeekDeltaPercent < 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-neutral-900 dark:text-neutral-100'
                }`}
              >
                {formatSignedPercentLabel(fourWeekDeltaPercent)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 text-[11px] text-neutral-400 dark:text-neutral-500">
            {sessionProgress && sessionProgress.direction !== 'none' && (
              <SessionProgressInlineBadge progress={sessionProgress} />
            )}
            <span>
              {fourWeekDeltaPercent !== null
                ? fourWeekDeltaPercent > 0
                  ? `${fourWeekDeltaPercent}% رشد نسبت به ۴ هفته قبل`
                  : fourWeekDeltaPercent < 0
                    ? `${Math.abs(fourWeekDeltaPercent)}% کمتر از ۴ هفته قبل`
                    : 'برابر با ۴ هفته قبل'
                : previousFourWeeksMinutes === 0 && recentFourWeeksMinutes > 0
                  ? 'شروع روند ۴ هفته اخیر'
                  : 'برای جزئیات روی هر ستون بروید'}
            </span>
          </div>
        </div>
      </div>

      {/* 12-Week Vertical Bar Chart (oldest left -> current week right) */}
      <div className="w-full" dir="ltr">
        <div className="relative h-36 sm:h-40 pt-5 border-b border-neutral-200/80 dark:border-neutral-800 flex items-end gap-1.5 sm:gap-2">
          {avgLineBottomPct > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-neutral-300 dark:border-neutral-700"
              style={{ bottom: `${avgLineBottomPct}%` }}
            />
          )}

          {points.map((pt, idx) => {
            const heightPct =
              pt.minutes > 0 ? Math.max(6, Math.round((pt.minutes / maxMinutes) * 100)) : 2;
            const isSelected = activeIdx === idx;
            return (
              <button
                key={pt.weekKey}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onFocus={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx((prev) => (prev === idx ? null : idx))}
                aria-label={`${pt.rangeLabel}: ${formatDurationPersian(pt.minutes)}`}
                title={`${pt.rangeLabel} · ${formatDurationPersian(pt.minutes)}`}
                className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
              >
                {pt.minutes > 0 && (
                  <span
                    className={`mb-1 text-[9px] sm:text-[10px] tabular-nums transition-opacity ${
                      isSelected || pt.isCurrentWeek
                        ? 'opacity-100 font-bold text-neutral-900 dark:text-white'
                        : 'opacity-0 group-hover:opacity-100 font-medium text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {formatCompactMinutesPersian(pt.minutes)}
                  </span>
                )}
                <div
                  className={`w-full rounded-t-lg transition-all duration-200 ${
                    pt.minutes === 0
                      ? 'bg-neutral-100 dark:bg-neutral-800'
                      : isSelected || pt.isCurrentWeek
                        ? 'bg-neutral-900 dark:bg-white'
                        : 'bg-neutral-400 dark:bg-neutral-600 group-hover:bg-neutral-700 dark:group-hover:bg-neutral-400'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 text-[10px] text-neutral-400 dark:text-neutral-500 tabular-nums">
          <span>{points[0]?.shortLabel || ''}</span>
          <span className="hidden sm:inline">{points[4]?.shortLabel || ''}</span>
          <span className="hidden sm:inline">{points[8]?.shortLabel || ''}</span>
          <span className="font-bold text-neutral-700 dark:text-neutral-200">این هفته</span>
        </div>
      </div>
    </section>
  );
};

type SubjectSortOption = 'minutes' | 'recent' | 'sessions';

const SubjectShareList: React.FC<{
  title: string;
  items: SubjectShareItem[];
  emptyMessage: string;
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
  showDetailedMeta?: boolean;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  totalItemsCount?: number;
  categoryOptions?: CategoryShareItem[];
  selectedCategoryId?: string;
  onCategoryChange?: (categoryId: string) => void;
  sortBy?: SubjectSortOption;
  onSortChange?: (sort: SubjectSortOption) => void;
}> = ({
  title,
  items,
  emptyMessage,
  onOpenFileAtPage,
  showDetailedMeta = false,
  searchQuery = '',
  onSearchChange,
  totalItemsCount,
  categoryOptions,
  selectedCategoryId = 'all',
  onCategoryChange,
  sortBy = 'minutes',
  onSortChange,
}) => {
  const effectiveTotal = totalItemsCount ?? items.length;
  const isFiltered = Boolean(searchQuery.trim()) || selectedCategoryId !== 'all';

  return (
    <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{title}</h2>
          {effectiveTotal > 0 && (
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
              {isFiltered ? `${items.length} از ${effectiveTotal} درس` : `${effectiveTotal} درس`}
            </span>
          )}
        </div>

        {effectiveTotal > 0 && (onSearchChange || onCategoryChange || onSortChange) && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {onCategoryChange && categoryOptions && categoryOptions.length > 1 && (
              <select
                value={selectedCategoryId}
                onChange={(e) => onCategoryChange(e.target.value)}
                aria-label="فیلتر بر اساس دسته‌بندی"
                className="h-8 px-2.5 rounded-xl bg-neutral-100/90 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200 dark:border dark:border-neutral-700/70 focus:outline-none focus:ring-2 focus:ring-neutral-900/15 dark:focus:ring-white/20 cursor-pointer"
              >
                <option value="all">همه دسته‌ها</option>
                {categoryOptions.map((cat) => (
                  <option key={cat.categoryId} value={cat.categoryId}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}

            {onSortChange && effectiveTotal > 1 && (
              <select
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SubjectSortOption)}
                aria-label="مرتب‌سازی درس‌ها"
                className="h-8 px-2.5 rounded-xl bg-neutral-100/90 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200 dark:border dark:border-neutral-700/70 focus:outline-none focus:ring-2 focus:ring-neutral-900/15 dark:focus:ring-white/20 cursor-pointer"
              >
                <option value="minutes">بیشترین زمان</option>
                <option value="recent">جدیدترین مطالعه</option>
                <option value="sessions">بیشترین نشست</option>
              </select>
            )}

            {onSearchChange && effectiveTotal > 3 && (
              <div className="relative flex-1 sm:flex-initial sm:w-48">
                <Search className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="جستجوی درس..."
                  aria-label="جستجوی درس"
                  className="w-full h-8 pr-8 pl-7 rounded-xl bg-neutral-100/90 dark:bg-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 dark:border dark:border-neutral-700/70 focus:outline-none focus:ring-2 focus:ring-neutral-900/15 dark:focus:ring-white/20 transition-shadow"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="پاک کردن جستجو"
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-100/70 dark:bg-neutral-800/60 rounded-2xl">
          {isFiltered ? 'درسی مطابق با فیلتر یا جستجوی شما یافت نشد.' : emptyMessage}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const hasPages = Boolean(item.file?.pageCount && item.file.pageCount > 0);
            const currentPage = item.file?.currentPage || 1;

            return (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs sm:text-[13px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {onOpenFileAtPage && item.file ? (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenFileAtPage(item.file!, item.file!.currentPage || 1)
                        }
                        className="font-bold text-neutral-900 dark:text-neutral-100 hover:underline truncate cursor-pointer text-right"
                      >
                        {item.title}
                      </button>
                    ) : (
                      <span className="font-bold text-neutral-900 dark:text-neutral-100 truncate">{item.title}</span>
                    )}
                    {item.categoryName && (
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0 hidden sm:inline">
                        · {item.categoryName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums text-xs">
                    <span className="font-bold text-neutral-900 dark:text-neutral-100">
                      {formatDurationPersian(item.minutes)}
                    </span>
                    <span className="text-neutral-400 dark:text-neutral-500">·</span>
                    <span className="font-semibold text-neutral-600 dark:text-neutral-400 w-9 text-left">
                      {item.sharePercent}%
                    </span>
                  </div>
                </div>

                <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(3, item.sharePercent))}%` }}
                  />
                </div>

                {(showDetailedMeta || item.sessionProgress) && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                      {showDetailedMeta ? (
                        <>
                          <span>{item.sessionCount} نشست</span>
                          {item.lastStudiedLabel && (
                            <>
                              <span>·</span>
                              <span>آخرین مطالعه: {item.lastStudiedLabel}</span>
                            </>
                          )}
                          {hasPages && (
                            <>
                              <span>·</span>
                              <span>
                                صفحه {currentPage} از {item.file!.pageCount}
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <span>{item.sessionCount} نشست</span>
                          {item.sessionProgress?.detailLabel && (
                            <>
                              <span>·</span>
                              <span className="truncate">{item.sessionProgress.detailLabel}</span>
                            </>
                          )}
                        </>
                      )}
                    </div>

                    {item.sessionProgress && (
                      <div
                        className="inline-flex items-center gap-1.5 bg-neutral-100/80 dark:bg-neutral-800 px-2 py-0.5 rounded-lg shrink-0"
                        title={item.sessionProgress.detailLabel}
                      >
                        <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                          پیشرفت نسبت به نشست قبلی:
                        </span>
                        <span
                          dir="ltr"
                          className={`font-extrabold ${getProgressToneClass(
                            item.sessionProgress.direction
                          )}`}
                        >
                          {item.sessionProgress.percentLabel}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  sessions,
  files,
  onOpenFileAtPage,
  onActiveStudyTargetChange,
}) => {
  const [activeTab, setActiveTab] = useState<MainAnalyticsTab>('stats');
  const [hasVisitedPlan, setHasVisitedPlan] = useState(false);
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('daily');
  const [dailyOffsetDays, setDailyOffsetDays] = useState<number>(0);
  const [categories, setCategories] = useState<FileCategory[]>(() =>
    loadCategoriesFromStorage()
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(() =>
    loadDailyGoalMinutes()
  );
  const [tasks, setTasks] = useState<StudyTask[]>(() => getAllTasksFromStorage());
  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<HeatmapDayCell | null>(null);
  const [subjectQuery, setSubjectQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [subjectSortBy, setSubjectSortBy] = useState<SubjectSortOption>('minutes');
  const [exportSuccess, setExportSuccess] = useState(false);
  const [progressHistory, setProgressHistory] = useState<StudyProgressEntry[]>(() =>
    loadStudyProgressHistory()
  );
  const [reviewRecords, setReviewRecords] = useState(() => loadStickyReviewRecords());

  useEffect(() => {
    const syncCategories = () => {
      setCategories(loadCategoriesFromStorage());
      setDailyGoalMinutes(loadDailyGoalMinutes());
      setProgressHistory(loadStudyProgressHistory());
      setTasks(getAllTasksFromStorage());
      setReviewRecords(loadStickyReviewRecords());
    };
    const syncProgress = () => {
      setProgressHistory(loadStudyProgressHistory());
    };
    const syncTasks = () => {
      setTasks(getAllTasksFromStorage());
    };
    window.addEventListener('study_files_updated', syncCategories);
    window.addEventListener('study_workspace_data_restored', syncCategories);
    window.addEventListener('study_progress_history_updated', syncProgress);
    window.addEventListener('study_tasks_updated', syncTasks);
    window.addEventListener('storage', syncCategories);
    return () => {
      window.removeEventListener('study_files_updated', syncCategories);
      window.removeEventListener('study_workspace_data_restored', syncCategories);
      window.removeEventListener('study_progress_history_updated', syncProgress);
      window.removeEventListener('study_tasks_updated', syncTasks);
      window.removeEventListener('storage', syncCategories);
    };
  }, []);

  const updateDailyGoal = (nextMinutes: number) => {
    const clamped = Math.max(30, Math.min(960, Math.round(nextMinutes)));
    setDailyGoalMinutes(clamped);
    try {
      localStorage.setItem(DAILY_GOAL_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  };

  const selectedDailyDate = useMemo(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + dailyOffsetDays);
    return d;
  }, [dailyOffsetDays]);

  const dailyStats = useMemo(
    () =>
      computeDailyStudyStats(sessions, files, categories, selectedDailyDate, progressHistory),
    [sessions, files, categories, selectedDailyDate, progressHistory]
  );

  const weeklyStats = useMemo(
    () => computeWeeklyStudyStats(sessions, files, categories, new Date(), progressHistory),
    [sessions, files, categories, progressHistory]
  );

  const overallStats = useMemo(
    () =>
      computeOverallStudyStats(
        sessions,
        files,
        categories,
        dailyGoalMinutes,
        new Date(),
        progressHistory
      ),
    [sessions, files, categories, dailyGoalMinutes, progressHistory]
  );

  const filteredOverallSubjects = useMemo(() => {
    const q = subjectQuery.trim().toLowerCase();
    const list = overallStats.subjectShares.filter((item) => {
      if (selectedCategoryId !== 'all') {
        const itemCatId = item.categoryId || '__uncategorized__';
        if (itemCatId !== selectedCategoryId) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.categoryName && item.categoryName.toLowerCase().includes(q))
      );
    });

    if (subjectSortBy === 'recent') {
      return [...list].sort(
        (a, b) => (b.lastStudiedMs || 0) - (a.lastStudiedMs || 0) || b.minutes - a.minutes
      );
    }
    if (subjectSortBy === 'sessions') {
      return [...list].sort(
        (a, b) => b.sessionCount - a.sessionCount || b.minutes - a.minutes
      );
    }
    return list;
  }, [overallStats.subjectShares, subjectQuery, selectedCategoryId, subjectSortBy]);

  const handleExportOverallCsv = () => {
    const valid = sessions
      .filter((s) => isStudySession(s) && getSessionTimestampMs(s) > 0)
      .sort((a, b) => getSessionTimestampMs(b) - getSessionTimestampMs(a));

    const escapeCsv = (val: string | number) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const dateFmt = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeFmt = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const rows: string[] = [
      ['تاریخ', 'ساعت', 'عنوان درس', 'مدت (دقیقه)', 'نوع ثبت'].map(escapeCsv).join(','),
    ];

    for (const s of valid) {
      const ms = getSessionTimestampMs(s);
      const d = new Date(ms);
      const title = s.fileName ? cleanLessonTitle(s.fileName) : 'مطالعه آزاد و یادداشت';
      const sourceLabel =
        s.source === 'note' || s.type === 'note-study'
          ? 'کارت یادداشت'
          : s.source === 'sticky' || s.type === 'sticky-study'
            ? 'استیکی نوت'
            : 'مطالعه جزوه';
      rows.push(
        [
          toEnglishDigits(dateFmt.format(d)),
          toEnglishDigits(timeFmt.format(d)),
          title,
          Math.round(s.durationMinutes),
          sourceLabel,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    const blob = new Blob(['\uFEFF' + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `study-report-${toLocalDayKey(new Date())}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setExportSuccess(true);
    window.setTimeout(() => setExportSuccess(false), 2500);
  };

  const studyStreak = useMemo(
    () => computeStudyStreak(sessions, new Date()),
    [sessions]
  );

  const dailyGoalPercent = useMemo(() => {
    if (dailyGoalMinutes <= 0) return 0;
    return Math.min(100, Math.round((dailyStats.totalMinutes / dailyGoalMinutes) * 100));
  }, [dailyStats.totalMinutes, dailyGoalMinutes]);

  const selectedDayCompletedTasksCount = useMemo(() => {
    const targetKey = toLocalDayKey(selectedDailyDate);
    let count = 0;
    for (const task of tasks) {
      if (!task.completed) continue;
      const ts = extractTimestampFromAny(task.id, task.completedTimestamp || task.completedAt);
      if (ts > 0 && toLocalDayKey(new Date(ts)) === targetKey) {
        count += 1;
      }
    }
    return count;
  }, [tasks, selectedDailyDate]);

  const dueReviewsCountToday = useMemo(() => {
    if (dailyOffsetDays !== 0) return 0;
    return computeStickyReviewPlan(sessions, files, categories, reviewRecords, new Date()).todayDue
      .length;
  }, [dailyOffsetDays, sessions, files, categories, reviewRecords]);

  return (
    <div
      className="flex-1 flex flex-col h-full bg-neutral-100/80 dark:bg-neutral-950 overflow-hidden select-none font-sans"
      dir="rtl"
    >
      {/* Top Bar with Clear, Immediately Recognizable Main Tabs */}
      <header className="bg-white dark:bg-neutral-900 dark:border-b dark:border-neutral-800 shadow-[0_8px_24px_-4px_rgba(0,0,0,0.08),0_2px_8px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.45)] relative z-10 px-4 sm:px-8 py-4 shrink-0">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 flex items-center justify-center shadow-md shrink-0">
              <BarChart2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold text-neutral-900 dark:text-neutral-100 tracking-tight whitespace-nowrap">
                تحلیل عملکرد
              </h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 whitespace-nowrap truncate">
                {activeTab === 'stats'
                  ? statsPeriod === 'daily'
                    ? dailyStats.dateLabel
                    : statsPeriod === 'weekly'
                      ? weeklyStats.dateRangeLabel
                      : overallStats.dateRangeLabel
                  : 'مرور یادداشت‌های چسبان (1 روز، 3 روز و 1 هفته بعد)'}
              </p>
            </div>
          </div>

          {/* Primary Top-Level Tabs: آمار مطالعه | برنامه دوره */}
          <nav
            role="tablist"
            aria-label="بخش‌های تحلیل عملکرد"
            className="flex items-center gap-1.5 p-1.5 bg-neutral-100/90 dark:bg-neutral-800 rounded-2xl w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stats'}
              onClick={() => setActiveTab('stats')}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 dark:focus-visible:ring-white/25 ${
                activeTab === 'stats'
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-white/80 dark:hover:bg-neutral-700/70'
              }`}
            >
              <BarChart2 className="w-4 h-4 shrink-0" />
              <span>آمار مطالعه</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'plan'}
              onClick={() => {
                setHasVisitedPlan(true);
                startTransition(() => setActiveTab('plan'));
              }}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 dark:focus-visible:ring-white/25 ${
                activeTab === 'plan'
                  ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-white/80 dark:hover:bg-neutral-700/70'
              }`}
            >
              <CalendarCheck className="w-4 h-4 shrink-0" />
              <span>برنامه دوره</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 custom-column-scroll">
        <div className="max-w-5xl mx-auto space-y-5">
          <div className={activeTab === 'stats' ? 'space-y-5' : 'hidden'}>
              {/* Clean Daily / Weekly / All Toggle Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 min-h-[42px]">
                <div
                  role="group"
                  aria-label="بازه زمانی آمار مطالعه"
                  className="inline-grid grid-cols-3 items-center gap-1 p-1.5 bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-2xl shadow-[0_8px_22px_-4px_rgba(0,0,0,0.09),0_2px_6px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_8px_22px_-4px_rgba(0,0,0,0.45)]"
                >
                  <button
                    type="button"
                    aria-pressed={statsPeriod === 'daily'}
                    onClick={() => setStatsPeriod('daily')}
                    className={`w-full px-4 py-1.5 rounded-xl text-xs font-bold text-center whitespace-nowrap cursor-pointer ios-spring-btn ${
                      statsPeriod === 'daily'
                        ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    روزانه
                  </button>
                  <button
                    type="button"
                    aria-pressed={statsPeriod === 'weekly'}
                    onClick={() => setStatsPeriod('weekly')}
                    className={`w-full px-4 py-1.5 rounded-xl text-xs font-bold text-center whitespace-nowrap cursor-pointer ios-spring-btn ${
                      statsPeriod === 'weekly'
                        ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    هفتگی
                  </button>
                  <button
                    type="button"
                    aria-pressed={statsPeriod === 'all'}
                    onClick={() => setStatsPeriod('all')}
                    className={`w-full px-4 py-1.5 rounded-xl text-xs font-bold text-center whitespace-nowrap cursor-pointer ios-spring-btn ${
                      statsPeriod === 'all'
                        ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    کل
                  </button>
                </div>

                {statsPeriod === 'all' && overallStats.sessionCount > 0 && (
                  <button
                    type="button"
                    onClick={handleExportOverallCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-200 hover:text-neutral-950 dark:hover:text-white shadow-[0_8px_22px_-4px_rgba(0,0,0,0.09),0_2px_6px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_8px_22px_-4px_rgba(0,0,0,0.45)] cursor-pointer ios-spring-btn"
                  >
                    {exportSuccess ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-300">گزارش CSV ذخیره شد</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>خروجی گزارش (CSV)</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* DAILY VIEW */}
              {statsPeriod === 'daily' && (
                <DailyAnalyticsSection
                  dailyStats={dailyStats}
                  studyStreak={studyStreak}
                  dailyGoalMinutes={dailyGoalMinutes}
                  dailyGoalPercent={dailyGoalPercent}
                  todayCompletedTasksCount={selectedDayCompletedTasksCount}
                  dueReviewsCountToday={dueReviewsCountToday}
                  canGoPrevDay={dailyOffsetDays > -90}
                  canGoNextDay={dailyOffsetDays < 0}
                  onPrevDay={() => setDailyOffsetDays((d) => Math.max(-90, d - 1))}
                  onNextDay={() => setDailyOffsetDays((d) => Math.min(0, d + 1))}
                  onResetToday={() => setDailyOffsetDays(0)}
                  onOpenReviewPlan={() => {
                    setHasVisitedPlan(true);
                    startTransition(() => setActiveTab('plan'));
                  }}
                  onUpdateDailyGoal={updateDailyGoal}
                  onOpenFileAtPage={onOpenFileAtPage}
                  SessionProgressKpiCard={SessionProgressKpiCard}
                  StudyStreakCard={StudyStreakCard}
                />
              )}

              {/* WEEKLY VIEW */}
              {statsPeriod === 'weekly' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                    <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                          کل زمان مطالعه 7 روز اخیر
                        </span>
                        <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                          {formatDurationPersian(weeklyStats.totalMinutes)}
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-1.5 tabular-nums">
                          در {weeklyStats.sessionCount} نشست مطالعه
                        </span>
                      </div>
                      <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5" />
                      </div>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                          مقایسه با هفته قبل
                        </span>
                        <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5 flex flex-wrap items-center gap-1.5">
                          {weeklyStats.comparison.deltaPercent !== null && (
                            <span
                              dir="ltr"
                              className={
                                weeklyStats.comparison.direction === 'up'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : weeklyStats.comparison.direction === 'down'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-neutral-900 dark:text-neutral-100'
                              }
                            >
                              {formatSignedPercentLabel(
                                weeklyStats.comparison.direction === 'down'
                                  ? -weeklyStats.comparison.deltaPercent
                                  : weeklyStats.comparison.deltaPercent
                              )}
                            </span>
                          )}
                          <span className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
                            {weeklyStats.comparison.deltaPercent !== null
                              ? weeklyStats.comparison.direction === 'up'
                                ? 'بیشتر از هفته قبل'
                                : weeklyStats.comparison.direction === 'down'
                                  ? 'کمتر از هفته قبل'
                                  : 'برابر با هفته قبل'
                              : weeklyStats.comparison.summaryLabel}
                          </span>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-1.5 tabular-nums">
                          هفته قبل: {formatDurationPersian(weeklyStats.comparison.previousMinutes)}
                        </span>
                      </div>
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          weeklyStats.comparison.direction === 'up'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                            : weeklyStats.comparison.direction === 'down'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        {weeklyStats.comparison.direction === 'up' ? (
                          <TrendingUp className="w-5 h-5" />
                        ) : weeklyStats.comparison.direction === 'down' ? (
                          <TrendingDown className="w-5 h-5" />
                        ) : (
                          <Minus className="w-5 h-5" />
                        )}
                      </div>
                    </div>

                    <SessionProgressKpiCard progress={weeklyStats.sessionProgress} />

                    <StudyStreakCard streak={studyStreak} />
                  </div>

                  <StudyLineChart
                    points={weeklyStats.dailyPoints}
                    sessionProgress={weeklyStats.sessionProgress}
                  />

                  <SubjectShareList
                    title="سهم هر درس در این هفته"
                    items={weeklyStats.subjectShares}
                    emptyMessage="در 7 روز اخیر هنوز نشست مطالعه‌ای برای درس‌ها ثبت نشده است."
                    onOpenFileAtPage={onOpenFileAtPage}
                  />
                </div>
              )}

              {/* ALL-TIME & RECORDS VIEW */}
              {statsPeriod === 'all' && (
                <div className="space-y-5">
                  {/* Top 4-column Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                    <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                            مجموع کل زمان مطالعه
                          </span>
                          <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                            {formatDurationPersian(overallStats.totalMinutes)}
                          </div>
                        </div>
                        <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                          <Clock className="w-5 h-5" />
                        </div>
                      </div>
                      <div className="space-y-1 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                        <div className="truncate">
                          {overallStats.sessionCount > 0
                            ? `${overallStats.sessionCount} نشست · ${overallStats.activeDaysCount} روز فعال`
                            : 'هنوز نشست مطالعه‌ای ثبت نشده است'}
                        </div>
                        {overallStats.sessionCount > 0 && (
                          <div className="truncate text-neutral-500 dark:text-neutral-400">
                            {overallStats.goalMetDaysCount} روز تحقق هدف روزانه
                            {overallStats.totalStickyNotesCount > 0
                              ? ` · ${overallStats.totalStickyNotesCount} یادداشت فعال`
                              : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                            میانگین و پایداری مطالعه
                          </span>
                          <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                            {formatDurationPersian(overallStats.averageDailyMinutes)}
                          </div>
                        </div>
                        <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                          <Calendar className="w-5 h-5" />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-300"
                            style={{
                              width:
                                overallStats.consistencyPercent > 0
                                  ? `${Math.max(4, overallStats.consistencyPercent)}%`
                                  : '0%',
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                          <span className="truncate">
                            {overallStats.sessionCount > 0
                              ? `میانگین نشست: ${formatDurationPersian(overallStats.averageSessionMinutes)}`
                              : 'پس از ثبت مطالعه محاسبه می‌شود'}
                          </span>
                          {overallStats.totalSpanDays > 0 && (
                            <span className="shrink-0 font-semibold text-neutral-600 dark:text-neutral-300">
                              پایداری {overallStats.consistencyPercent}%
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <SessionProgressKpiCard progress={overallStats.sessionProgress} />

                    <StudyStreakCard streak={studyStreak} />
                  </div>

                  {/* Personal Records Showcase (6 Practical Records) */}
                  <section aria-labelledby="heading-all-records" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <div className="flex items-baseline gap-2">
                        <h2
                          id="heading-all-records"
                          className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100"
                        >
                          رکوردهای مطالعه
                        </h2>
                        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          بهترین عملکردهای ثبت‌شده در کل دوره
                        </span>
                      </div>
                      <SessionProgressInlineBadge progress={overallStats.sessionProgress} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                      {/* Record 1: Best Single Day */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              رکورد مطالعه روزانه
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                              {overallStats.bestDay
                                ? formatDurationPersian(overallStats.bestDay.minutes)
                                : '0 دقیقه'}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <Trophy className="w-4 h-4" />
                          </div>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate">
                          {overallStats.bestDay
                            ? `${overallStats.bestDay.weekdayLabel} ${overallStats.bestDay.dateLabel} · ${overallStats.bestDay.sessionCount} نشست`
                            : 'هنوز نشستی ثبت نشده است'}
                        </span>
                      </div>

                      {/* Record 2: Best Single Week */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              رکورد مطالعه هفتگی
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                              {overallStats.bestWeek
                                ? formatDurationPersian(overallStats.bestWeek.minutes)
                                : '0 دقیقه'}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <Award className="w-4 h-4" />
                          </div>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate">
                          {overallStats.bestWeek
                            ? `${overallStats.bestWeek.rangeLabel} · ${overallStats.bestWeek.activeDays} روز`
                            : 'هنوز هفته‌ای ثبت نشده است'}
                        </span>
                      </div>

                      {/* Record 3: Longest Single Session */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              طولانی‌ترین نشست
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                              {overallStats.longestSession
                                ? formatDurationPersian(overallStats.longestSession.minutes)
                                : '0 دقیقه'}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <Zap className="w-4 h-4" />
                          </div>
                        </div>
                        {overallStats.longestSession ? (
                          overallStats.longestSession.file && onOpenFileAtPage ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenFileAtPage(
                                  overallStats.longestSession!.file!,
                                  overallStats.longestSession!.file!.currentPage || 1
                                )
                              }
                              className="text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:underline tabular-nums truncate text-right cursor-pointer"
                            >
                              {overallStats.longestSession.title} ·{' '}
                              {overallStats.longestSession.dateLabel}
                            </button>
                          ) : (
                            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate">
                              {overallStats.longestSession.title} ·{' '}
                              {overallStats.longestSession.dateLabel}
                            </span>
                          )
                        ) : (
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                            هنوز نشستی ثبت نشده است
                          </span>
                        )}
                      </div>

                      {/* Record 4: Longest Streak */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              رکورد مطالعه پیاپی
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                              {overallStats.longestStreak} روز
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <Flame className="w-4 h-4" />
                          </div>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate">
                          {overallStats.longestStreakRangeLabel || 'هنوز زنجیره‌ای ثبت نشده است'}
                        </span>
                      </div>

                      {/* Record 5: Top Studied Subject */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              پرمطالعه‌ترین درس
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 truncate mt-1.5">
                              {overallStats.topSubject ? (
                                overallStats.topSubject.file && onOpenFileAtPage ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onOpenFileAtPage(
                                        overallStats.topSubject!.file!,
                                        overallStats.topSubject!.file!.currentPage || 1
                                      )
                                    }
                                    className="hover:underline text-right truncate max-w-full cursor-pointer"
                                  >
                                    {overallStats.topSubject.title}
                                  </button>
                                ) : (
                                  overallStats.topSubject.title
                                )
                              ) : (
                                '—'
                              )}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <BookOpen className="w-4 h-4" />
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                          <span className="truncate">
                            {overallStats.topSubject
                              ? `${formatDurationPersian(overallStats.topSubject.minutes)} · ${overallStats.topSubject.sharePercent}% از کل (${overallStats.topSubject.sessionCount} نشست)`
                              : 'هنوز درسی مطالعه نشده است'}
                          </span>
                          {overallStats.topSubject?.sessionProgress && (
                            <span
                              dir="ltr"
                              className={`font-extrabold shrink-0 ${getProgressToneClass(
                                overallStats.topSubject.sessionProgress.direction
                              )}`}
                              title={overallStats.topSubject.sessionProgress.detailLabel}
                            >
                              {overallStats.topSubject.sessionProgress.percentLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Record 6: Most Productive Weekday */}
                      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                              پربازده‌ترین روز هفته
                            </span>
                            <div className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-neutral-100 mt-1.5">
                              {overallStats.peakWeekday
                                ? overallStats.peakWeekday.weekdayLabel
                                : '—'}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                            <Target className="w-4 h-4" />
                          </div>
                        </div>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate">
                          {overallStats.peakWeekday
                            ? `${formatDurationPersian(overallStats.peakWeekday.minutes)} مجموع · ${overallStats.peakWeekday.sessionCount} نشست`
                            : 'هنوز الگوی هفتگی شکل نگرفته است'}
                        </span>
                      </div>
                    </div>
                  </section>

                  {/* 2-Column Activity Patterns: 12-Week Heatmap & Weekday Distribution */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    {/* 12-Week Activity Heatmap */}
                    <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            نقشه فعالیت 12 هفته اخیر
                          </h2>
                          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5 tabular-nums">
                            {selectedHeatmapCell
                              ? `${selectedHeatmapCell.weekdayLabel} ${selectedHeatmapCell.dateLabel} · ${
                                  selectedHeatmapCell.minutes > 0
                                    ? `${formatDurationPersian(selectedHeatmapCell.minutes)} (${selectedHeatmapCell.sessionCount} نشست)`
                                    : 'بدون مطالعه'
                                }`
                              : 'برای مشاهده جزئیات، نشانگر را روی هر روز ببرید'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].map((weekdayShort, rowIdx) => (
                          <div
                            key={weekdayShort}
                            className="grid grid-cols-[16px_repeat(12,minmax(0,1fr))] items-center gap-1 sm:gap-1.5"
                          >
                            <span className="text-[10px] font-bold text-neutral-400 dark:text-neutral-500 text-center">
                              {weekdayShort}
                            </span>
                            {overallStats.heatmapWeeks.map((week) => {
                              const cell = week.days[rowIdx];
                              const isSelected = selectedHeatmapCell?.dayKey === cell.dayKey;

                              let levelClass = 'bg-neutral-100 dark:bg-neutral-800';
                              if (cell.isFuture) {
                                levelClass = 'bg-neutral-50 dark:bg-neutral-900/40 border border-dashed border-neutral-200/80 dark:border-neutral-800';
                              } else if (cell.level === 1) {
                                levelClass = 'bg-neutral-300 dark:bg-neutral-700';
                              } else if (cell.level === 2) {
                                levelClass = 'bg-neutral-500 dark:bg-neutral-500';
                              } else if (cell.level === 3) {
                                levelClass = 'bg-neutral-700 dark:bg-neutral-300';
                              } else if (cell.level === 4) {
                                levelClass = 'bg-neutral-900 dark:bg-white';
                              }

                              return (
                                <button
                                  key={cell.dayKey}
                                  type="button"
                                  disabled={cell.isFuture}
                                  onMouseEnter={() => {
                                    if (!cell.isFuture) setSelectedHeatmapCell(cell);
                                  }}
                                  onFocus={() => {
                                    if (!cell.isFuture) setSelectedHeatmapCell(cell);
                                  }}
                                  onClick={() => {
                                    if (!cell.isFuture) {
                                      setSelectedHeatmapCell((prev) =>
                                        prev?.dayKey === cell.dayKey ? null : cell
                                      );
                                    }
                                  }}
                                  title={`${cell.weekdayLabel} ${cell.dateLabel}${
                                    cell.isFuture
                                      ? ' · پیش‌رو'
                                      : cell.minutes > 0
                                        ? ` · ${formatDurationPersian(cell.minutes)} (${cell.sessionCount} نشست)`
                                        : ' · بدون مطالعه'
                                  }`}
                                  aria-label={`${cell.weekdayLabel} ${cell.dateLabel}`}
                                  className={`w-full aspect-square rounded-[5px] transition-all ${levelClass} ${
                                    cell.isFuture ? 'cursor-default' : 'cursor-pointer hover:scale-105'
                                  } ${cell.isToday && !isSelected ? 'ring-1 ring-neutral-900/45 dark:ring-white/50' : ''} ${
                                    isSelected ? 'ring-2 ring-neutral-900 dark:ring-white ring-offset-1 dark:ring-offset-neutral-900' : ''
                                  }`}
                                />
                              );
                            })}
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                        <span>
                          {overallStats.heatmapWeeks[0]?.days[0]?.dateLabel
                            ? `از ${overallStats.heatmapWeeks[0].days[0].dateLabel} تا امروز`
                            : '12 هفته گذشته'}
                        </span>
                        <div className="flex items-center gap-1" aria-label="راهنمای شدت مطالعه">
                          <span>کم</span>
                          <span className="w-2.5 h-2.5 rounded-[3px] bg-neutral-100 dark:bg-neutral-800 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-[3px] bg-neutral-300 dark:bg-neutral-700 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-[3px] bg-neutral-500 dark:bg-neutral-500 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-[3px] bg-neutral-700 dark:bg-neutral-300 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-[3px] bg-neutral-900 dark:bg-white inline-block" />
                          <span>زیاد</span>
                        </div>
                      </div>
                    </section>

                    {/* Weekday Distribution (Saturday -> Friday) */}
                    <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                          الگوی مطالعه در روزهای هفته
                        </h2>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                          مجموع کل از شنبه تا جمعه
                        </span>
                      </div>

                      <div className="space-y-2.5 my-auto">
                        {overallStats.weekdayDistribution.map((day) => (
                          <div
                            key={day.dayIndex}
                            className="grid grid-cols-[64px_1fr_auto] items-center gap-3 text-xs"
                          >
                            <span
                              className={`truncate ${
                                day.isPeak
                                  ? 'font-extrabold text-neutral-900 dark:text-white'
                                  : 'font-semibold text-neutral-600 dark:text-neutral-300'
                              }`}
                            >
                              {day.weekdayLabel}
                            </span>

                            <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  day.isPeak ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-500 dark:bg-neutral-500'
                                }`}
                                style={{
                                  width:
                                    day.minutes > 0
                                      ? `${Math.max(4, day.sharePercent)}%`
                                      : '0%',
                                }}
                              />
                            </div>

                            <span
                              className={`tabular-nums text-[11px] text-left min-w-[82px] ${
                                day.isPeak
                                  ? 'font-bold text-neutral-900 dark:text-white'
                                  : 'font-medium text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {day.minutes > 0
                                ? formatDurationPersian(day.minutes)
                                : '0 دقیقه'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>

                  {/* 12-Week Weekly Volume Trend */}
                  <OverallWeeklyTrendChart
                    points={overallStats.weeklyTrend}
                    recentFourWeeksMinutes={overallStats.recentFourWeeksMinutes}
                    previousFourWeeksMinutes={overallStats.previousFourWeeksMinutes}
                    fourWeekDeltaPercent={overallStats.fourWeekDeltaPercent}
                    sessionProgress={overallStats.sessionProgress}
                  />

                  {/* 2-Column Time-of-Day Peak & Focus Quality / Category Breakdown */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    {/* Time of Day Peak Focus */}
                    <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                            ساعات طلایی تمرکز در شبانه‌روز
                          </h2>
                          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5 tabular-nums">
                            {overallStats.peakTimeOfDay
                              ? `اوج تمرکز شما: ${overallStats.peakTimeOfDay.label} (${overallStats.peakTimeOfDay.rangeLabel})`
                              : 'توزیع زمان مطالعه بر اساس ساعت شروع نشست'}
                          </p>
                        </div>
                        <div className="w-9 h-9 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
                          <Sun className="w-4 h-4" />
                        </div>
                      </div>

                      <div className="space-y-3 my-auto">
                        {overallStats.timeOfDayDistribution.map((slot) => (
                          <div key={slot.key} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={
                                    slot.isPeak
                                      ? 'font-extrabold text-neutral-900 dark:text-white'
                                      : 'font-semibold text-neutral-700 dark:text-neutral-300'
                                  }
                                >
                                  {slot.label}
                                </span>
                                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                                  ({slot.rangeLabel})
                                </span>
                              </div>
                              <div className="text-[11px] shrink-0">
                                <span
                                  className={
                                    slot.isPeak
                                      ? 'font-bold text-neutral-900 dark:text-white'
                                      : 'font-medium text-neutral-600 dark:text-neutral-400'
                                  }
                                >
                                  {slot.minutes > 0
                                    ? formatDurationPersian(slot.minutes)
                                    : '0 دقیقه'}
                                </span>
                                {slot.sessionCount > 0 && (
                                  <span className="text-neutral-400 dark:text-neutral-500">
                                    {' '}· {slot.sessionCount} نشست
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  slot.isPeak ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-400 dark:bg-neutral-600'
                                }`}
                                style={{
                                  width:
                                    slot.minutes > 0
                                      ? `${Math.max(4, slot.sharePercent)}%`
                                      : '0%',
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Focus Depth, Reading Coverage & Categories */}
                    <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                          کیفیت تمرکز و پوشش دروس
                        </h2>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                          {overallStats.studiedFilesCount} عنوان مطالعه شده
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 tabular-nums">
                        <div className="bg-neutral-100/75 dark:bg-neutral-800/80 rounded-2xl p-3.5">
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 block">
                            میانه مدت نشست
                          </span>
                          <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 mt-1 block">
                            {formatDurationPersian(overallStats.medianSessionMinutes)}
                          </span>
                        </div>
                        <div className="bg-neutral-100/75 dark:bg-neutral-800/80 rounded-2xl p-3.5">
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 block">
                            نشست‌های عمیق (+45د)
                          </span>
                          <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 mt-1 block">
                            {overallStats.deepSessionsCount} نشست
                            {overallStats.sessionCount > 0 && (
                              <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mr-1">
                                ({Math.round((overallStats.deepSessionsCount / overallStats.sessionCount) * 100)}%)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="bg-neutral-100/75 dark:bg-neutral-800/80 rounded-2xl p-3.5">
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 block">
                            فایل‌های مطالعه‌شده
                          </span>
                          <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 mt-1 block">
                            {overallStats.totalLibraryFilesCount > 0
                              ? `${overallStats.studiedFilesCount} از ${overallStats.totalLibraryFilesCount}`
                              : `${overallStats.studiedFilesCount} عنوان`}
                          </span>
                        </div>
                        <div className="bg-neutral-100/75 dark:bg-neutral-800/80 rounded-2xl p-3.5">
                          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 block">
                            {overallStats.totalPagesAvailable > 0
                              ? 'پیشرفت کل صفحات'
                              : 'یادداشت‌های چسبان'}
                          </span>
                          <div className="flex items-baseline justify-between gap-2 mt-1">
                            <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100">
                              {overallStats.totalPagesAvailable > 0
                                ? `${overallStats.totalPagesRead} از ${overallStats.totalPagesAvailable}`
                                : `${overallStats.totalStickyNotesCount} یادداشت`}
                            </span>
                            {overallStats.totalPagesAvailable > 0 ? (
                              <span
                                dir="ltr"
                                className={`text-xs font-extrabold ${getProgressToneClass(
                                  overallStats.sessionProgress.direction
                                )}`}
                                title={overallStats.sessionProgress.detailLabel}
                              >
                                {overallStats.sessionProgress.direction !== 'none'
                                  ? overallStats.sessionProgress.percentLabel
                                  : `${Math.round((overallStats.totalPagesRead / overallStats.totalPagesAvailable) * 100)}%`}
                              </span>
                            ) : (
                              overallStats.sessionProgress.direction !== 'none' && (
                                <span
                                  dir="ltr"
                                  className={`text-xs font-extrabold ${getProgressToneClass(
                                    overallStats.sessionProgress.direction
                                  )}`}
                                >
                                  {overallStats.sessionProgress.percentLabel}
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      </div>

                      {overallStats.categoryShares.length > 0 && (
                        <div className="space-y-2 pt-1 border-t border-neutral-100 dark:border-neutral-800">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                              سهم دسته‌بندی‌ها
                            </span>
                            {selectedCategoryId !== 'all' && (
                              <button
                                type="button"
                                onClick={() => setSelectedCategoryId('all')}
                                className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer transition-colors"
                              >
                                نمایش همه
                              </button>
                            )}
                          </div>
                          <div className="space-y-2">
                            {overallStats.categoryShares.slice(0, 4).map((cat) => {
                              const isActiveCat = selectedCategoryId === cat.categoryId;
                              return (
                                <button
                                  key={cat.categoryId}
                                  type="button"
                                  onClick={() =>
                                    setSelectedCategoryId((prev) =>
                                      prev === cat.categoryId ? 'all' : cat.categoryId
                                    )
                                  }
                                  className={`w-full text-right space-y-1 rounded-xl px-2 py-1 -mx-2 transition-colors cursor-pointer ${
                                    isActiveCat
                                      ? 'bg-neutral-100 dark:bg-neutral-800'
                                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                    <span className="font-bold text-neutral-800 dark:text-neutral-200 truncate">
                                      {cat.name}
                                    </span>
                                    <span className="text-neutral-500 dark:text-neutral-400 shrink-0">
                                      {formatDurationPersian(cat.minutes)} · {cat.sharePercent}%
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-neutral-900 dark:bg-white rounded-full"
                                      style={{
                                        width: `${Math.min(100, Math.max(4, cat.sharePercent))}%`,
                                      }}
                                    />
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </section>
                  </div>

                  <SubjectShareList
                    title="سهم هر درس از کل زمان مطالعه"
                    items={filteredOverallSubjects}
                    totalItemsCount={overallStats.subjectShares.length}
                    searchQuery={subjectQuery}
                    onSearchChange={setSubjectQuery}
                    categoryOptions={overallStats.categoryShares}
                    selectedCategoryId={selectedCategoryId}
                    onCategoryChange={setSelectedCategoryId}
                    sortBy={subjectSortBy}
                    onSortChange={setSubjectSortBy}
                    showDetailedMeta
                    emptyMessage="با ثبت اولین نشست مطالعه، سهم هر درس در کل زمان در اینجا نمایش داده می‌شود."
                    onOpenFileAtPage={onOpenFileAtPage}
                  />
                </div>
              )}
          </div>

          {(hasVisitedPlan || activeTab === 'plan') && (
            <div className={activeTab === 'plan' ? 'block' : 'hidden'}>
              <ReviewPlanTab
                sessions={sessions}
                files={files}
                categories={categories}
                isActive={activeTab === 'plan'}
                onOpenFileAtPage={onOpenFileAtPage}
                onActiveStudyTargetChange={onActiveStudyTargetChange}
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
