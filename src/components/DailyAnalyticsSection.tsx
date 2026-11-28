import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  Minus,
  Sun,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { StudyFile } from '../types';
import {
  DailyStudyStats,
  SessionProgressSummary,
  StudyStreakStats,
  formatCompactMinutesPersian,
  formatDurationPersian,
  formatSignedPercentLabel,
} from '../utils/studyStatsEngine';

interface DailyAnalyticsSectionProps {
  dailyStats: DailyStudyStats;
  studyStreak: StudyStreakStats;
  dailyGoalMinutes: number;
  dailyGoalPercent: number;
  todayCompletedTasksCount: number;
  dueReviewsCountToday?: number;
  canGoPrevDay: boolean;
  canGoNextDay: boolean;
  onPrevDay: () => void;
  onNextDay: () => void;
  onResetToday: () => void;
  onOpenReviewPlan?: () => void;
  onUpdateDailyGoal: (minutes: number) => void;
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
  SessionProgressKpiCard: React.FC<{ progress: SessionProgressSummary; className?: string }>;
  StudyStreakCard: React.FC<{ streak: StudyStreakStats; className?: string }>;
}

const DAILY_GOAL_PRESETS = [120, 180, 240, 360, 480];
const DONUT_SHADE_CLASSES = [
  { stroke: 'stroke-neutral-900 dark:stroke-white', dot: 'bg-neutral-900 dark:bg-white' },
  { stroke: 'stroke-neutral-700 dark:stroke-neutral-300', dot: 'bg-neutral-700 dark:bg-neutral-300' },
  { stroke: 'stroke-neutral-500 dark:stroke-neutral-400', dot: 'bg-neutral-500 dark:bg-neutral-400' },
  { stroke: 'stroke-neutral-400 dark:stroke-neutral-600', dot: 'bg-neutral-400 dark:bg-neutral-600' },
  { stroke: 'stroke-neutral-300 dark:stroke-neutral-700', dot: 'bg-neutral-300 dark:bg-neutral-700' },
];

type ChartBaselineMode = 'none' | 'yesterday' | 'avg7';
type BreakdownMode = 'subjects' | 'categories';

function getProgressToneClass(direction: SessionProgressSummary['direction']): string {
  if (direction === 'up') return 'text-emerald-600 dark:text-emerald-400';
  if (direction === 'down') return 'text-amber-600 dark:text-amber-400';
  return 'text-neutral-900 dark:text-neutral-100';
}

export const DailyAnalyticsSection: React.FC<DailyAnalyticsSectionProps> = ({
  dailyStats,
  studyStreak,
  dailyGoalMinutes,
  dailyGoalPercent,
  todayCompletedTasksCount,
  dueReviewsCountToday = 0,
  canGoPrevDay,
  canGoNextDay,
  onPrevDay,
  onNextDay,
  onResetToday,
  onOpenReviewPlan,
  onUpdateDailyGoal,
  onOpenFileAtPage,
  SessionProgressKpiCard,
  StudyStreakCard,
}) => {
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [activeHourIdx, setActiveHourIdx] = useState<number | null>(null);
  const [chartBaseline, setChartBaseline] = useState<ChartBaselineMode>('yesterday');
  const [breakdownMode, setBreakdownMode] = useState<BreakdownMode>('subjects');
  const [hoveredDonutKey, setHoveredDonutKey] = useState<string | null>(null);
  const [timelineOrder, setTimelineOrder] = useState<'desc' | 'asc'>('desc');
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'file'>('all');

  const remainingToGoalMinutes = Math.max(0, dailyGoalMinutes - dailyStats.totalMinutes);
  const surplusMinutes = Math.max(0, dailyStats.totalMinutes - dailyGoalMinutes);
  const dayLabelWord = dailyStats.isToday ? 'امروز' : 'این روز';

  const hasBaselineData = useMemo(() => {
    const hasYest = dailyStats.hourlyDistribution.some((h) => h.yesterdayMinutes > 0);
    const hasAvg7 = dailyStats.hourlyDistribution.some((h) => h.sevenDayAvgMinutes > 0);
    return { hasYest, hasAvg7 };
  }, [dailyStats.hourlyDistribution]);

  const effectiveBaseline: ChartBaselineMode =
    chartBaseline === 'yesterday' && !hasBaselineData.hasYest
      ? hasBaselineData.hasAvg7
        ? 'avg7'
        : 'none'
      : chartBaseline === 'avg7' && !hasBaselineData.hasAvg7
        ? 'none'
        : chartBaseline;

  const maxHourMinutes = useMemo(() => {
    const peak = dailyStats.hourlyDistribution.reduce((m, h) => {
      const baseVal =
        effectiveBaseline === 'yesterday'
          ? h.yesterdayMinutes
          : effectiveBaseline === 'avg7'
            ? h.sevenDayAvgMinutes
            : 0;
      return Math.max(m, h.minutes, baseVal);
    }, 0);
    if (peak <= 0) return 60;
    return Math.max(30, Math.ceil(peak / 15) * 15);
  }, [dailyStats.hourlyDistribution, effectiveBaseline]);

  const activeHourPoint =
    activeHourIdx !== null && dailyStats.hourlyDistribution[activeHourIdx]
      ? dailyStats.hourlyDistribution[activeHourIdx]
      : null;

  const activeHoursCount = useMemo(
    () => dailyStats.hourlyDistribution.filter((h) => h.minutes > 0).length,
    [dailyStats.hourlyDistribution]
  );

  const hasMixedSources = useMemo(() => {
    const hasFile = dailyStats.todayTimeline.some((item) => item.sourceType === 'file');
    const hasNotes = dailyStats.todayTimeline.some(
      (item) => item.sourceType === 'note' || item.sourceType === 'sticky'
    );
    return hasFile && hasNotes;
  }, [dailyStats.todayTimeline]);

  const visibleTimeline = useMemo(() => {
    const base =
      timelineFilter === 'file'
        ? dailyStats.todayTimeline.filter((item) => item.sourceType === 'file')
        : dailyStats.todayTimeline;
    return timelineOrder === 'desc' ? [...base].reverse() : base;
  }, [dailyStats.todayTimeline, timelineFilter, timelineOrder]);

  const maxTimelineMinutes = useMemo(
    () => dailyStats.todayTimeline.reduce((m, item) => Math.max(m, item.durationMinutes), 1),
    [dailyStats.todayTimeline]
  );

  const canToggleCategories = dailyStats.categoryShares.length > 1;
  const activeBreakdownMode: BreakdownMode =
    breakdownMode === 'categories' && canToggleCategories ? 'categories' : 'subjects';

  // Monochrome SVG Donut segments for selected day's subject or category distribution
  const donutSegments = useMemo(() => {
    const sourceList =
      activeBreakdownMode === 'categories'
        ? dailyStats.categoryShares.map((c) => ({
            key: c.categoryId,
            title: c.name,
            minutes: c.minutes,
            sharePercent: c.sharePercent,
          }))
        : dailyStats.subjectShares.map((s) => ({
            key: s.key,
            title: s.title,
            minutes: s.minutes,
            sharePercent: s.sharePercent,
          }));

    if (sourceList.length === 0 || dailyStats.totalMinutes <= 0) return [];

    const topFour = sourceList.slice(0, 4);
    const rest = sourceList.slice(4);
    const grouped =
      rest.length > 0
        ? [
            ...topFour,
            {
              key: '__other__',
              title: activeBreakdownMode === 'categories' ? 'سایر دسته‌ها' : 'سایر درس‌ها',
              minutes: rest.reduce((acc, r) => acc + r.minutes, 0),
              sharePercent: rest.reduce((acc, r) => acc + r.sharePercent, 0),
            },
          ]
        : topFour;

    const total = grouped.reduce((acc, item) => acc + item.minutes, 0) || 1;
    const radius = 40;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return grouped.map((item, idx) => {
      const fraction = item.minutes / total;
      const dashLength = fraction * circumference;
      const dashOffset = -cumulative * circumference;
      cumulative += fraction;
      const shade = DONUT_SHADE_CLASSES[idx % DONUT_SHADE_CLASSES.length];
      return {
        key: item.key,
        title: item.title,
        minutes: item.minutes,
        sharePercent: Math.max(1, Math.round(fraction * 100)),
        strokeClass: shade.stroke,
        dotClass: shade.dot,
        dashArray: `${dashLength} ${circumference}`,
        dashOffset,
      };
    });
  }, [activeBreakdownMode, dailyStats.categoryShares, dailyStats.subjectShares, dailyStats.totalMinutes]);

  const activeDonutSegment = useMemo(
    () => donutSegments.find((seg) => seg.key === hoveredDonutKey) || null,
    [donutSegments, hoveredDonutKey]
  );

  const sourceTotalMinutes =
    dailyStats.sourceBreakdown.fileMinutes +
    dailyStats.sourceBreakdown.noteMinutes +
    dailyStats.sourceBreakdown.stickyMinutes;

  return (
    <div className="space-y-5">
      {/* Daily Date Navigator Bar */}
      <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.08),0_2px_8px_-2px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-neutral-100/90 dark:bg-neutral-800 p-1 rounded-2xl">
            <button
              type="button"
              onClick={onPrevDay}
              disabled={!canGoPrevDay}
              aria-label="روز قبل"
              title="روز قبل"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                canGoPrevDay
                  ? 'text-neutral-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-white cursor-pointer'
                  : 'text-neutral-300 dark:text-neutral-600 cursor-not-allowed'
              }`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">روز قبل</span>
            </button>

            <div className="px-3 py-1 flex items-center gap-2 text-xs font-extrabold text-neutral-900 dark:text-neutral-100 whitespace-nowrap tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
              <span>{dailyStats.isToday ? `امروز · ${dailyStats.dateLabel}` : dailyStats.dateLabel}</span>
            </div>

            <button
              type="button"
              onClick={onNextDay}
              disabled={!canGoNextDay}
              aria-label="روز بعد"
              title="روز بعد"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                canGoNextDay
                  ? 'text-neutral-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-white cursor-pointer'
                  : 'text-neutral-300 dark:text-neutral-600 cursor-not-allowed'
              }`}
            >
              <span className="hidden sm:inline">روز بعد</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          {!dailyStats.isToday && (
            <button
              type="button"
              onClick={onResetToday}
              className="px-3 py-1.5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-bold hover:bg-neutral-800 dark:hover:bg-neutral-200 whitespace-nowrap cursor-pointer transition-colors"
            >
              بازگشت به امروز
            </button>
          )}
        </div>
      </div>

      {/* Top 4-Column KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* KPI 1: Total Study Time + Daily Goal + Yesterday Comparison */}
        <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                {dailyStats.isToday ? 'کل زمان مطالعه امروز' : 'کل زمان مطالعه این روز'}
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                {formatDurationPersian(dailyStats.totalMinutes)}
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="space-y-2">
            <div
              className="w-full h-3.5 p-0.5 bg-neutral-100 dark:bg-neutral-800 rounded-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] overflow-hidden"
              role="progressbar"
              aria-label="پیشرفت هدف مطالعه روزانه"
              aria-valuenow={dailyGoalPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  dailyGoalPercent >= 100 ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-neutral-900 dark:bg-white'
                }`}
                style={{
                  width:
                    dailyStats.totalMinutes > 0
                      ? `${Math.max(4, dailyGoalPercent)}%`
                      : '0%',
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
              <span className="text-neutral-500 dark:text-neutral-400 truncate">
                {dailyGoalPercent >= 100
                  ? surplusMinutes > 0
                    ? `هدف تکمیل شد (+${formatDurationPersian(surplusMinutes)})`
                    : 'هدف روزانه تکمیل شد'
                  : `مانده تا هدف: ${formatDurationPersian(remainingToGoalMinutes)}`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-bold ${
                    dailyGoalPercent >= 100 ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {dailyGoalPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingGoal((prev) => !prev)}
                  className="text-neutral-400 dark:text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 font-medium cursor-pointer transition-colors"
                >
                  {isEditingGoal ? 'بستن' : 'تغییر هدف'}
                </button>
              </div>
            </div>

            {isEditingGoal && (
              <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                {DAILY_GOAL_PRESETS.map((presetMins) => {
                  const isSelected = dailyGoalMinutes === presetMins;
                  const hrs = presetMins / 60;
                  return (
                    <button
                      key={presetMins}
                      type="button"
                      onClick={() => {
                        onUpdateDailyGoal(presetMins);
                        setIsEditingGoal(false);
                      }}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold tabular-nums cursor-pointer ios-spring-btn ${
                        isSelected
                          ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                      }`}
                    >
                      {hrs} ساعت
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onUpdateDailyGoal(dailyGoalMinutes - 30)}
                  className="px-2 py-1 rounded-xl text-[11px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 tabular-nums cursor-pointer"
                  title="30 دقیقه کمتر"
                >
                  -30د
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateDailyGoal(dailyGoalMinutes + 30)}
                  className="px-2 py-1 rounded-xl text-[11px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 tabular-nums cursor-pointer"
                  title="30 دقیقه بیشتر"
                >
                  +30د
                </button>
              </div>
            )}

            {!isEditingGoal && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                <span className="truncate">
                  {dailyStats.yesterdayMinutes > 0
                    ? `روز قبل: ${formatDurationPersian(dailyStats.yesterdayMinutes)}`
                    : `هدف روزانه: ${formatDurationPersian(dailyGoalMinutes)}`}
                </span>
                {dailyStats.yesterdayDeltaPercent !== null && (
                  <span
                    dir="ltr"
                    className={`font-extrabold shrink-0 ${
                      dailyStats.yesterdayDirection === 'up'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : dailyStats.yesterdayDirection === 'down'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {formatSignedPercentLabel(dailyStats.yesterdayDeltaPercent)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* KPI 2: Sessions, Focus Depth & Pages Read */}
        <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
                {dailyStats.isToday ? 'نشست‌ها و عمق تمرکز امروز' : 'نشست‌ها و عمق تمرکز'}
              </span>
              <div className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1.5">
                {dailyStats.sessionCount} نشست
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
          </div>

          <div className="space-y-1 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
            <div className="truncate">
              {dailyStats.sessionCount > 0
                ? `میانگین: ${formatDurationPersian(dailyStats.averageSessionMinutes)} · عمیق (+45د): ${dailyStats.deepSessionsCount}`
                : `در ${dayLabelWord} نشستی ثبت نشده است`}
            </div>
            <div className="truncate text-neutral-500 dark:text-neutral-400">
              {dailyStats.netPagesProgressed > 0
                ? `پیشروی جزوه: +${dailyStats.netPagesProgressed} صفحه (${dailyStats.progressedFilesCount} فایل)`
                : dailyStats.pomodoroFocusCountToday > 0
                  ? `پومودورو تمرکز: ${dailyStats.pomodoroFocusCountToday} دور (${formatDurationPersian(dailyStats.pomodoroFocusMinutesToday)})`
                  : dailyStats.longestSessionMinutes > 0
                    ? `طولانی‌ترین نشست: ${formatDurationPersian(dailyStats.longestSessionMinutes)}`
                    : 'حداقل بالای 5 دقیقه مطالعه برای ثبت'}
            </div>
          </div>
        </div>

        {/* KPI 3: Session Progress vs Previous Session */}
        <SessionProgressKpiCard progress={dailyStats.sessionProgress} />

        {/* KPI 4: Study Streak */}
        <StudyStreakCard streak={studyStreak} />
      </div>

      {/* Executive Daily Rhythm & Efficiency Strip (Single-elevation, hairline dividers — no nested card boxes) */}
      <section
        aria-label="خلاصه ریتم و بازده روز"
        className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x divide-neutral-100 dark:divide-neutral-800 tabular-nums">
          {/* Metric 1: Study Span & Pure Focus Density */}
          <div className="lg:pl-5 min-w-0 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                بازه حضور و تمرکز خالص
              </span>
              {dailyStats.focusDensityPercent > 0 && (
                <span className="text-[11px] font-extrabold text-neutral-900 dark:text-neutral-100">
                  {dailyStats.focusDensityPercent}% خالص
                </span>
              )}
            </div>
            <div className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100">
              {dailyStats.firstSessionTimeLabel && dailyStats.lastSessionTimeLabel ? (
                <span dir="ltr" className="inline-block">
                  {dailyStats.firstSessionTimeLabel} → {dailyStats.lastSessionTimeLabel}
                </span>
              ) : (
                '—'
              )}
            </div>
            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 leading-relaxed">
              {dailyStats.activeWindowMinutes > 0
                ? dailyStats.averageBreakMinutes > 0
                  ? `بازه ${formatCompactMinutesPersian(dailyStats.activeWindowMinutes)} · میانگین وقفه ${dailyStats.averageBreakMinutes}د`
                  : `بازه فعالیت: ${formatDurationPersian(dailyStats.activeWindowMinutes)}`
                : 'پس از اولین نشست محاسبه می‌شود'}
            </span>
          </div>

          {/* Metric 2: Benchmark vs Yesterday */}
          <div className="lg:px-5 min-w-0 flex flex-col justify-between gap-2">
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              مقایسه با روز قبل
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-neutral-400 dark:text-neutral-500">روز قبل:</span>
              {dailyStats.yesterdayDeltaPercent !== null ? (
                <>
                  <span
                    dir="ltr"
                    className={`text-sm font-extrabold ${
                      dailyStats.yesterdayDirection === 'up'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : dailyStats.yesterdayDirection === 'down'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-neutral-900 dark:text-neutral-100'
                    }`}
                  >
                    {formatSignedPercentLabel(dailyStats.yesterdayDeltaPercent)}
                  </span>
                  {dailyStats.yesterdayDirection === 'up' ? (
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : dailyStats.yesterdayDirection === 'down' ? (
                    <TrendingDown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <Minus className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
                  )}
                </>
              ) : (
                <span className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100">—</span>
              )}
            </div>
            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 leading-relaxed">
              {dailyStats.yesterdayMinutes > 0
                ? `مطالعه روز قبل: ${formatDurationPersian(dailyStats.yesterdayMinutes)}`
                : 'بدون مطالعه در روز قبل'}
            </span>
          </div>

          {/* Metric 3: Study Source Composition (PDF vs Note Cards vs Sticky Notes) */}
          <div className="lg:px-5 min-w-0 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                ترکیب منابع مطالعه
              </span>
              {sourceTotalMinutes > 0 && (
                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                  {dailyStats.subjectShares.length} مورد
                </span>
              )}
            </div>

            {sourceTotalMinutes > 0 ? (
              <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden flex">
                {dailyStats.sourceBreakdown.fileMinutes > 0 && (
                  <div
                    className="h-full bg-neutral-900 dark:bg-white"
                    style={{
                      width: `${(dailyStats.sourceBreakdown.fileMinutes / sourceTotalMinutes) * 100}%`,
                    }}
                    title={`جزوه: ${formatDurationPersian(dailyStats.sourceBreakdown.fileMinutes)}`}
                  />
                )}
                {dailyStats.sourceBreakdown.noteMinutes > 0 && (
                  <div
                    className="h-full bg-neutral-500 dark:bg-neutral-400"
                    style={{
                      width: `${(dailyStats.sourceBreakdown.noteMinutes / sourceTotalMinutes) * 100}%`,
                    }}
                    title={`کارت یادداشت: ${formatDurationPersian(dailyStats.sourceBreakdown.noteMinutes)}`}
                  />
                )}
                {dailyStats.sourceBreakdown.stickyMinutes > 0 && (
                  <div
                    className="h-full bg-neutral-300 dark:bg-neutral-600"
                    style={{
                      width: `${(dailyStats.sourceBreakdown.stickyMinutes / sourceTotalMinutes) * 100}%`,
                    }}
                    title={`استیکی نوت: ${formatDurationPersian(dailyStats.sourceBreakdown.stickyMinutes)}`}
                  />
                )}
              </div>
            ) : (
              <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full" />
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-neutral-900 dark:bg-white" />
                جزوه {formatCompactMinutesPersian(dailyStats.sourceBreakdown.fileMinutes)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-neutral-500 dark:bg-neutral-400" />
                یادداشت {formatCompactMinutesPersian(dailyStats.sourceBreakdown.noteMinutes)}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                استیکی {formatCompactMinutesPersian(dailyStats.sourceBreakdown.stickyMinutes)}
              </span>
            </div>
          </div>

          {/* Metric 4: Daily Outputs, Pages & Spaced Repetition Reviews */}
          <div className="lg:pr-5 min-w-0 flex flex-col justify-between gap-2">
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              خروجی و مرورهای {dayLabelWord}
            </span>
            <div className="text-sm font-extrabold text-neutral-900 dark:text-neutral-100 truncate">
              {dailyStats.todayStickyNotesCount} یادداشت · {todayCompletedTasksCount} کار
              {dailyStats.netPagesProgressed > 0
                ? ` · +${dailyStats.netPagesProgressed} صفحه`
                : ''}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400 dark:text-neutral-500">
              {dailyStats.isToday && dueReviewsCountToday > 0 && onOpenReviewPlan ? (
                <button
                  type="button"
                  onClick={onOpenReviewPlan}
                  className="text-neutral-900 dark:text-neutral-100 font-bold hover:underline cursor-pointer truncate"
                >
                  {dueReviewsCountToday} یادداشت در نوبت مرور امروز ←
                </button>
              ) : (
                <span className="leading-relaxed">
                  {dailyStats.isToday
                    ? 'تمام مرورهای نوبتی انجام شده است'
                    : `برنامه یادداشت و کارهای ${dayLabelWord}`}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 24-Hour Focus Distribution Chart + Baseline Overlay + Circadian Summary */}
      <section
        aria-label="توزیع ساعتی مطالعه"
        className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sun className="w-4 h-4 text-neutral-800 dark:text-neutral-200 shrink-0" />
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                {dailyStats.isToday
                  ? 'توزیع ساعتی مطالعه امروز (24 ساعت)'
                  : `توزیع ساعتی مطالعه (${dailyStats.dateLabel})`}
              </h2>
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 tabular-nums">
              {activeHourPoint ? (
                <>
                  ساعت {activeHourPoint.rangeLabel} ·{' '}
                  {activeHourPoint.minutes > 0
                    ? `${formatDurationPersian(activeHourPoint.minutes)} (${activeHourPoint.sessionCount} نشست)`
                    : 'بدون مطالعه'}
                  {activeHourPoint.topSubjects.length > 0 &&
                    ` · ${activeHourPoint.topSubjects.join('، ')}`}
                  {effectiveBaseline === 'yesterday' &&
                    activeHourPoint.yesterdayMinutes > 0 &&
                    ` · روز قبل: ${formatCompactMinutesPersian(activeHourPoint.yesterdayMinutes)}`}
                  {effectiveBaseline === 'avg7' &&
                    activeHourPoint.sevenDayAvgMinutes > 0 &&
                    ` · میانگین 7 روز: ${formatCompactMinutesPersian(activeHourPoint.sevenDayAvgMinutes)}`}
                </>
              ) : dailyStats.peakHour ? (
                `اوج تمرکز در ساعت ${dailyStats.peakHour.rangeLabel} (${formatDurationPersian(dailyStats.peakHour.minutes)})${
                  dailyStats.peakHour.topSubjects.length > 0
                    ? ` · ${dailyStats.peakHour.topSubjects[0]}`
                    : ''
                }`
              ) : (
                'برای مشاهده جزئیات و درس‌های هر ساعت، نشانگر را روی ستون‌ها ببرید'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(hasBaselineData.hasYest || hasBaselineData.hasAvg7) && (
              <div
                role="group"
                aria-label="مبنای مقایسه ساعتی"
                className="inline-flex items-center gap-0.5 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => setChartBaseline('none')}
                  className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    effectiveBaseline === 'none'
                      ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  فقط {dayLabelWord}
                </button>
                {hasBaselineData.hasYest && (
                  <button
                    type="button"
                    onClick={() => setChartBaseline('yesterday')}
                    className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      effectiveBaseline === 'yesterday'
                        ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    مقایسه با روز قبل
                  </button>
                )}
                {hasBaselineData.hasAvg7 && (
                  <button
                    type="button"
                    onClick={() => setChartBaseline('avg7')}
                    className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      effectiveBaseline === 'avg7'
                        ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    میانگین 7 روز
                  </button>
                )}
              </div>
            )}

            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums whitespace-nowrap">
              {activeHoursCount > 0 ? `${activeHoursCount} ساعت فعال` : '00:00 تا 24:00'}
            </span>
          </div>
        </div>

        {/* 24-Hour Vertical Bar Chart (00 left -> 24 right) */}
        <div className="w-full" dir="ltr">
          <div className="relative h-36 sm:h-40 pt-5 border-b border-neutral-200/80 dark:border-neutral-800">
            {/* Subtle Horizontal Reference Gridlines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-5 bottom-0 flex flex-col justify-between"
            >
              <div className="border-t border-dashed border-neutral-200/70 dark:border-neutral-700/70 relative">
                <span className="absolute -top-3.5 left-0 text-[9px] text-neutral-400 dark:text-neutral-500 tabular-nums bg-white/90 dark:bg-neutral-900/90 pr-1">
                  {formatCompactMinutesPersian(maxHourMinutes)}
                </span>
              </div>
              <div className="border-t border-dashed border-neutral-100 dark:border-neutral-800 relative">
                <span className="absolute -top-3.5 left-0 text-[9px] text-neutral-300 dark:text-neutral-600 tabular-nums bg-white/90 dark:bg-neutral-900/90 pr-1">
                  {formatCompactMinutesPersian(Math.round(maxHourMinutes / 2))}
                </span>
              </div>
              <div />
            </div>

            <div className="relative z-10 h-full flex items-end gap-1 sm:gap-1.5">
              {dailyStats.hourlyDistribution.map((pt, idx) => {
                const heightPct =
                  pt.minutes > 0 ? Math.max(8, Math.round((pt.minutes / maxHourMinutes) * 100)) : 2;
                const baselineMinutes =
                  effectiveBaseline === 'yesterday'
                    ? pt.yesterdayMinutes
                    : effectiveBaseline === 'avg7'
                      ? pt.sevenDayAvgMinutes
                      : 0;
                const baselinePct =
                  baselineMinutes > 0
                    ? Math.max(6, Math.round((baselineMinutes / maxHourMinutes) * 100))
                    : 0;
                const isSelected = activeHourIdx === idx;

                return (
                  <button
                    key={pt.hour}
                    type="button"
                    onMouseEnter={() => setActiveHourIdx(idx)}
                    onFocus={() => setActiveHourIdx(idx)}
                    onMouseLeave={() => setActiveHourIdx(null)}
                    onClick={() => setActiveHourIdx((prev) => (prev === idx ? null : idx))}
                    aria-label={`ساعت ${pt.rangeLabel}: ${formatDurationPersian(pt.minutes)}`}
                    title={`${pt.rangeLabel} · ${formatDurationPersian(pt.minutes)}${
                      baselineMinutes > 0 ? ` (مبنا: ${formatDurationPersian(baselineMinutes)})` : ''
                    }`}
                    className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                  >
                    {pt.minutes > 0 && (
                      <span
                        className={`mb-1 text-[9px] tabular-nums transition-opacity whitespace-nowrap relative z-20 ${
                          isSelected || pt.isPeak
                            ? 'opacity-100 font-bold text-neutral-900 dark:text-white'
                            : 'opacity-0 group-hover:opacity-100 font-medium text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        {formatCompactMinutesPersian(pt.minutes)}
                      </span>
                    )}

                    <div className="relative w-full flex-1 flex items-end">
                      {baselinePct > 0 && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 rounded-t-md bg-neutral-200/80 dark:bg-neutral-700/60 transition-all duration-200"
                          style={{ height: `${baselinePct}%` }}
                        />
                      )}
                      <div
                        className={`relative z-10 w-full rounded-t-md transition-all duration-200 ${
                          pt.minutes === 0
                            ? baselinePct > 0
                              ? 'bg-transparent'
                              : 'bg-neutral-100 dark:bg-neutral-800'
                            : isSelected || pt.isPeak
                              ? 'bg-neutral-900 dark:bg-white'
                              : 'bg-neutral-500 dark:bg-neutral-500 group-hover:bg-neutral-800 dark:group-hover:bg-neutral-300'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative h-5 mt-1.5 text-[10px] text-neutral-400 dark:text-neutral-500 tabular-nums select-none">
            <span className="absolute left-0 top-0">00:00</span>
            <span className="absolute left-1/4 -translate-x-1/2 top-0">06:00</span>
            <span className="absolute left-1/2 -translate-x-1/2 top-0">12:00</span>
            <span className="absolute left-3/4 -translate-x-1/2 top-0">18:00</span>
            <span className="absolute right-0 top-0">24:00</span>
          </div>

          {effectiveBaseline !== 'none' && (
            <div className="flex items-center justify-end gap-4 pt-1 text-[10px] text-neutral-400 dark:text-neutral-500" dir="rtl">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-neutral-900 dark:bg-white" />
                <span>{dayLabelWord}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-neutral-200 dark:bg-neutral-700" />
                <span>{effectiveBaseline === 'yesterday' ? 'روز قبل' : 'میانگین 7 روز اخیر'}</span>
              </span>
            </div>
          )}
        </div>

        {/* 4-Period Circadian Summary Strip — ordered left-to-right (0-6, 6-12, 12-18, 18-24) to match the 24h chart above */}
        <div
          dir="ltr"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-neutral-100 dark:border-neutral-800 tabular-nums"
        >
          {(['night', 'morning', 'afternoon', 'evening'] as const)
            .map((key) => dailyStats.timeOfDayDistribution.find((s) => s.key === key))
            .filter((slot): slot is NonNullable<typeof slot> => Boolean(slot))
            .map((slot) => (
              <div key={slot.key} dir="rtl" className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={slot.isPeak ? 'font-extrabold text-neutral-900 dark:text-white' : 'font-semibold text-neutral-600 dark:text-neutral-300'}>
                    {slot.label}{' '}
                    <span className="text-[10px] font-normal text-neutral-400 dark:text-neutral-500">({slot.rangeLabel})</span>
                  </span>
                  <span className={slot.isPeak ? 'font-bold text-neutral-900 dark:text-white' : 'text-neutral-500 dark:text-neutral-400'}>
                    {slot.minutes > 0 ? formatCompactMinutesPersian(slot.minutes) : '0د'}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      slot.isPeak ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-400 dark:bg-neutral-600'
                    }`}
                    style={{
                      width: slot.minutes > 0 ? `${Math.max(5, slot.sharePercent)}%` : '0%',
                    }}
                  />
                </div>
              </div>
            ))}
        </div>
      </section>

      {/* 2-Column Row: Subject/Category Share (Interactive Donut + Bars) & Chronological Session + Break Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Subject / Category Share with Interactive Monochrome Donut */}
        <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col gap-4 max-h-[540px] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                {activeBreakdownMode === 'categories'
                  ? `سهم دسته‌بندی‌ها در ${dayLabelWord}`
                  : `سهم هر درس از مطالعه ${dayLabelWord}`}
              </h2>
              {dailyStats.subjectShares.length > 0 && (
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                  {activeBreakdownMode === 'categories'
                    ? `${dailyStats.categoryShares.length} دسته`
                    : `${dailyStats.subjectShares.length} درس`}
                </span>
              )}
            </div>

            {canToggleCategories && (
              <div className="inline-flex items-center gap-0.5 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setBreakdownMode('subjects');
                    setHoveredDonutKey(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    activeBreakdownMode === 'subjects'
                      ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  درس‌ها
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBreakdownMode('categories');
                    setHoveredDonutKey(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    activeBreakdownMode === 'categories'
                      ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  دسته‌بندی‌ها
                </button>
              </div>
            )}
          </div>

          {dailyStats.subjectShares.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-100/70 dark:bg-neutral-800/60 rounded-2xl my-auto">
              با باز کردن و مطالعه جزوه، کارت یادداشت یا استیکی نوت (بیش از 5 دقیقه)، سهم هر درس در اینجا نمایش داده می‌شود.
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col gap-4">
              {/* Interactive Minimalist Donut Ring + Legend Summary */}
              {donutSegments.length > 0 && (
                <div className="flex flex-col sm:flex-row items-center gap-5 pb-4 border-b border-neutral-100 dark:border-neutral-800 shrink-0">
                  <div className="relative w-28 h-28 shrink-0">
                    <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        fill="none"
                        className="stroke-neutral-100 dark:stroke-neutral-800"
                        strokeWidth="12"
                      />
                      {donutSegments.map((seg) => {
                        const isDimmed =
                          hoveredDonutKey !== null && hoveredDonutKey !== seg.key;
                        return (
                          <circle
                            key={seg.key}
                            cx="50"
                            cy="50"
                            r="40"
                            fill="none"
                            strokeWidth={hoveredDonutKey === seg.key ? '14' : '12'}
                            strokeDasharray={seg.dashArray}
                            strokeDashoffset={seg.dashOffset}
                            strokeLinecap="butt"
                            opacity={isDimmed ? 0.35 : 1}
                            className={`${seg.strokeClass} transition-opacity duration-150 cursor-pointer`}
                            onMouseEnter={() => setHoveredDonutKey(seg.key)}
                            onMouseLeave={() => setHoveredDonutKey(null)}
                          />
                        );
                      })}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2 tabular-nums">
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate max-w-[74px]">
                        {activeDonutSegment ? activeDonutSegment.title : `مجموع ${dayLabelWord}`}
                      </span>
                      <span className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100 mt-0.5">
                        {activeDonutSegment
                          ? `${formatCompactMinutesPersian(activeDonutSegment.minutes)} · ${activeDonutSegment.sharePercent}%`
                          : formatCompactMinutesPersian(dailyStats.totalMinutes)}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-1.5 tabular-nums">
                    {donutSegments.map((seg) => {
                      const isActive = hoveredDonutKey === seg.key;
                      return (
                        <button
                          key={seg.key}
                          type="button"
                          onMouseEnter={() => setHoveredDonutKey(seg.key)}
                          onMouseLeave={() => setHoveredDonutKey(null)}
                          onClick={() =>
                            setHoveredDonutKey((prev) => (prev === seg.key ? null : seg.key))
                          }
                          className={`w-full flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-neutral-100 dark:bg-neutral-800'
                              : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dotClass}`}
                            />
                            <span className="font-semibold text-neutral-700 dark:text-neutral-200 truncate">
                              {seg.title}
                            </span>
                          </div>
                          <span className="text-neutral-500 dark:text-neutral-400 shrink-0">
                            {formatCompactMinutesPersian(seg.minutes)} · {seg.sharePercent}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Detailed Scrollable Subject / Category Breakdown */}
              <div className="flex-1 min-h-0 overflow-y-auto custom-column-scroll [scrollbar-gutter:stable] pl-2 space-y-4">
                {activeBreakdownMode === 'categories'
                  ? dailyStats.categoryShares.map((cat) => (
                      <div key={cat.categoryId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-xs sm:text-[13px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-neutral-900 dark:text-neutral-100 truncate">{cat.name}</span>
                            <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0 tabular-nums">
                              · {cat.fileCount} منبع · {cat.sessionCount} نشست
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums text-xs">
                            <span className="font-bold text-neutral-900 dark:text-neutral-100">
                              {formatDurationPersian(cat.minutes)}
                            </span>
                            <span className="text-neutral-400 dark:text-neutral-500">·</span>
                            <span className="font-semibold text-neutral-600 dark:text-neutral-400 w-9 text-left">
                              {cat.sharePercent}%
                            </span>
                          </div>
                        </div>

                        <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-neutral-900 dark:bg-white rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(3, cat.sharePercent))}%` }}
                          />
                        </div>
                      </div>
                    ))
                  : dailyStats.subjectShares.map((item) => (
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
                              <span className="font-bold text-neutral-900 dark:text-neutral-100 truncate">
                                {item.title}
                              </span>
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

                        {item.sessionProgress && (
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                            <span className="truncate">
                              {item.sessionCount} نشست
                              {item.sessionProgress.detailLabel
                                ? ` · ${item.sessionProgress.detailLabel}`
                                : ''}
                            </span>
                            <span
                              dir="ltr"
                              className={`font-extrabold shrink-0 ${getProgressToneClass(
                                item.sessionProgress.direction
                              )}`}
                              title={item.sessionProgress.detailLabel}
                            >
                              پیشرفت: {item.sessionProgress.percentLabel}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
              </div>
            </div>
          )}
        </section>

        {/* Chronological Study Session & Break Timeline */}
        <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 flex flex-col gap-4 max-h-[540px] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
                تایم‌لاین نشست‌های {dayLabelWord}
              </h2>
              {visibleTimeline.length > 0 && (
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                  {visibleTimeline.length} مورد
                </span>
              )}
            </div>

            {dailyStats.todayTimeline.length > 0 && (
              <div className="flex items-center gap-1.5">
                {hasMixedSources && (
                  <div className="inline-flex items-center gap-0.5 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTimelineFilter('all')}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                        timelineFilter === 'all'
                          ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                      }`}
                    >
                      همه
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimelineFilter('file')}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                        timelineFilter === 'file'
                          ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-xs'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                      }`}
                    >
                      فایل‌ها
                    </button>
                  </div>
                )}

                {dailyStats.todayTimeline.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTimelineOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                    className="px-2.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200/80 dark:hover:bg-neutral-700 text-[11px] font-bold text-neutral-700 dark:text-neutral-200 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {timelineOrder === 'desc' ? 'جدیدترین بالا' : 'قدیمی‌ترین بالا'}
                  </button>
                )}
              </div>
            )}
          </div>

          {visibleTimeline.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400 bg-neutral-100/70 dark:bg-neutral-800/60 rounded-2xl my-auto">
              در {dayLabelWord} هنوز نشست مطالعه‌ای ثبت نشده است. با مطالعه فایل‌ها یا یادداشت‌ها (بیش از 5 دقیقه)، زمان دقیق شروع و پایان هر نشست اینجا ثبت می‌شود.
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto custom-column-scroll [scrollbar-gutter:stable] pl-2.5 py-0.5">
              <div className="relative pr-6 space-y-3.5">
                <div
                  aria-hidden="true"
                  className="absolute right-[7px] top-2 bottom-2 w-px bg-neutral-200 dark:bg-neutral-800"
                />

                {visibleTimeline.map((item) => {
                  const durationBarPct = Math.max(
                    12,
                    Math.round((item.durationMinutes / maxTimelineMinutes) * 100)
                  );
                  return (
                    <React.Fragment key={item.id}>
                      {timelineOrder === 'asc' && item.gapBeforeMinutes !== null && (
                        <div className="relative text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums py-0.5">
                          <span
                            aria-hidden="true"
                            className="absolute -right-[19px] top-2 w-1.5 h-1.5 rounded-full bg-neutral-300 dark:bg-neutral-600 ring-4 ring-white dark:ring-neutral-900"
                          />
                          <span>
                            فاصله تا نشست بعدی: {formatDurationPersian(item.gapBeforeMinutes)}
                          </span>
                        </div>
                      )}

                      <div className="relative flex items-start justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800 last:border-b-0 last:pb-0">
                        <span
                          aria-hidden="true"
                          className={`absolute -right-[21px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white dark:ring-neutral-900 ${
                            item.isDeep ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-400 dark:bg-neutral-600'
                          }`}
                        />

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {onOpenFileAtPage && item.file ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenFileAtPage(item.file!, item.file!.currentPage || 1)
                                }
                                className="text-xs sm:text-[13px] font-bold text-neutral-900 dark:text-neutral-100 hover:underline truncate cursor-pointer text-right"
                              >
                                {item.title}
                              </button>
                            ) : (
                              <span className="text-xs sm:text-[13px] font-bold text-neutral-900 dark:text-neutral-100 truncate">
                                {item.title}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                            <span dir="ltr" className="font-semibold text-neutral-600 dark:text-neutral-300">
                              {item.startTimeLabel} – {item.endTimeLabel}
                            </span>
                            {item.categoryName && (
                              <>
                                <span>·</span>
                                <span>{item.categoryName}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>
                              {item.sourceType === 'file'
                                ? 'مطالعه جزوه'
                                : item.sourceType === 'note'
                                  ? 'کارت یادداشت'
                                  : 'استیکی نوت'}
                            </span>
                            {item.isDeep && (
                              <>
                                <span>·</span>
                                <span className="text-neutral-700 dark:text-neutral-200 font-semibold">تمرکز عمیق</span>
                              </>
                            )}
                            {timelineOrder === 'desc' && item.gapBeforeMinutes !== null && (
                              <>
                                <span>·</span>
                                <span>بعد از {item.gapBeforeMinutes}د وقفه</span>
                              </>
                            )}
                          </div>

                          {/* Subtle Proportional Duration Indicator */}
                          <div className="w-full max-w-[180px] h-1 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                item.isDeep ? 'bg-neutral-900 dark:bg-white' : 'bg-neutral-400 dark:bg-neutral-600'
                              }`}
                              style={{ width: `${durationBarPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="text-left shrink-0 tabular-nums space-y-0.5">
                          <div className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100">
                            {formatDurationPersian(item.durationMinutes)}
                          </div>
                          {item.progressSummary && (
                            <div
                              className="text-[11px] flex items-center justify-end gap-1"
                              title={item.progressSummary.detailLabel}
                            >
                              <span className="text-neutral-400 dark:text-neutral-500">
                                {item.progressSummary.detailLabel}
                              </span>
                              <span
                                dir="ltr"
                                className={`font-extrabold ${getProgressToneClass(
                                  item.progressSummary.direction
                                )}`}
                              >
                                {item.progressSummary.percentLabel}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
