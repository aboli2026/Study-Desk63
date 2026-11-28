import React, { useState, useMemo } from 'react';
import {
  SessionProgressSummary,
  WeeklyDayPoint,
  formatCompactMinutesPersian,
  formatDurationPersian,
} from '../utils/studyStatsEngine';

interface StudyLineChartProps {
  points: WeeklyDayPoint[];
  sessionProgress?: SessionProgressSummary;
}

export const StudyLineChart: React.FC<StudyLineChartProps> = ({
  points,
  sessionProgress,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const maxMinutes = useMemo(() => {
    const peak = points.reduce((m, p) => Math.max(m, p.minutes), 0);
    if (peak <= 0) return 60;
    // Nice clean upper bound
    if (peak <= 30) return 30;
    if (peak <= 60) return 60;
    return Math.ceil(peak / 30) * 30;
  }, [points]);

  const padTopPct = 18;
  const padBottomPct = 10;
  const plotHeightPct = 100 - padTopPct - padBottomPct;

  const coords = useMemo(() => {
    const total = Math.max(1, points.length);
    return points.map((pt, idx) => {
      const xPct = ((idx + 0.5) / total) * 100;
      const yPct = padTopPct + (1 - pt.minutes / maxMinutes) * plotHeightPct;
      return { xPct, yPct, pt };
    });
  }, [points, maxMinutes, plotHeightPct]);

  const polylinePoints = coords
    .map((c) => `${c.xPct.toFixed(3)},${c.yPct.toFixed(3)}`)
    .join(' ');

  const areaPath = useMemo(() => {
    if (coords.length === 0) return '';
    const first = coords[0];
    const last = coords[coords.length - 1];
    const baseLineY = padTopPct + plotHeightPct;
    const lineSegments = coords
      .map((c) => `L ${c.xPct.toFixed(3)} ${c.yPct.toFixed(3)}`)
      .join(' ');
    return `M ${first.xPct.toFixed(3)} ${baseLineY} ${lineSegments} L ${last.xPct.toFixed(3)} ${baseLineY} Z`;
  }, [coords, plotHeightPct]);

  const activePoint =
    selectedIdx !== null && coords[selectedIdx] ? coords[selectedIdx] : null;

  return (
    <section
      aria-label="نمودار خطی روند مطالعه 7 روز اخیر"
      className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
            روند زمان مطالعه 7 روز اخیر
          </h2>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
            بر اساس نشست‌های مطالعه ثبت‌شده در هر روز
          </p>
        </div>

        {activePoint ? (
          <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-100 tabular-nums bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-xl">
            <span>{activePoint.pt.weekdayLabel}</span>
            <span className="mx-1.5 text-neutral-400 dark:text-neutral-500">·</span>
            <span>{formatDurationPersian(activePoint.pt.minutes)}</span>
            <span className="mx-1.5 text-neutral-400 dark:text-neutral-500">·</span>
            <span className="text-neutral-500 dark:text-neutral-400">{activePoint.pt.sessionCount} نشست</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
            {sessionProgress && sessionProgress.direction !== 'none' && (
              <div
                className="inline-flex items-center gap-1.5 bg-neutral-100/80 dark:bg-neutral-800 px-2.5 py-1 rounded-xl text-[11px]"
                title={sessionProgress.detailLabel}
              >
                <span className="text-neutral-500 dark:text-neutral-400 font-medium">پیشرفت نسبت به نشست قبلی:</span>
                <span
                  dir="ltr"
                  className={`font-extrabold ${
                    sessionProgress.direction === 'up'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : sessionProgress.direction === 'down'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-neutral-900 dark:text-neutral-100'
                  }`}
                >
                  {sessionProgress.percentLabel}
                </span>
              </div>
            )}
            <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
              سقف محور: {formatDurationPersian(maxMinutes)}
            </span>
          </div>
        )}
      </div>

      {/* Crisp Monochrome Line Chart aligned 1:1 with the 7 day columns */}
      <div className="w-full" dir="ltr">
        <div className="relative w-full h-44 sm:h-48">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full overflow-visible text-neutral-900 dark:text-white"
            role="img"
            aria-label="روند مطالعه هفت روز اخیر"
          >
            <defs>
              <linearGradient id="studyLineArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.14" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0.00" />
              </linearGradient>
            </defs>

            {/* Subtle Horizontal Gridlines (0%, 50%, 100%) */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padTopPct + (1 - ratio) * plotHeightPct;
              return (
                <line
                  key={ratio}
                  x1={0}
                  y1={y}
                  x2={100}
                  y2={y}
                  className={ratio === 0 ? 'stroke-neutral-200 dark:stroke-neutral-700' : 'stroke-neutral-100 dark:stroke-neutral-800'}
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}

            {/* Subtle Vertical Guide for Active Day */}
            {activePoint && (
              <line
                x1={activePoint.xPct}
                y1={activePoint.yPct}
                x2={activePoint.xPct}
                y2={padTopPct + plotHeightPct}
                className="stroke-neutral-300 dark:stroke-neutral-600"
                strokeWidth="1"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {/* Area Fill */}
            {areaPath && <path d={areaPath} fill="url(#studyLineArea)" />}

            {/* Main Line */}
            {polylinePoints && (
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={polylinePoints}
              />
            )}
          </svg>

          {/* Interactive Column Hit Areas, Value Labels & Crisp Circular Nodes */}
          {coords.map((c, idx) => {
            const isSelected = selectedIdx === idx;
            const isToday = c.pt.isToday;
            const colWidthPct = 100 / Math.max(1, coords.length);

            return (
              <React.Fragment key={c.pt.dayKey}>
                <button
                  type="button"
                  aria-label={`${c.pt.weekdayLabel} ${c.pt.dateLabel}: ${formatDurationPersian(c.pt.minutes)}`}
                  onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onMouseLeave={() => setSelectedIdx(null)}
                  className="absolute top-0 bottom-0 cursor-pointer focus:outline-none"
                  style={{
                    left: `${idx * colWidthPct}%`,
                    width: `${colWidthPct}%`,
                  }}
                />

                {c.pt.minutes > 0 && (
                  <span
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] text-[10px] tabular-nums whitespace-nowrap ${
                      isSelected || isToday
                        ? 'font-bold text-neutral-900 dark:text-white'
                        : 'font-semibold text-neutral-500 dark:text-neutral-400'
                    }`}
                    style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
                  >
                    {formatCompactMinutesPersian(c.pt.minutes)}
                  </span>
                )}

                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 ${
                    isSelected
                      ? 'w-3 h-3 bg-neutral-900 dark:bg-white border-2 border-neutral-900 dark:border-white scale-110'
                      : isToday
                        ? 'w-2.5 h-2.5 bg-neutral-900 dark:bg-white border-2 border-neutral-900 dark:border-white'
                        : 'w-2 h-2 bg-white dark:bg-neutral-900 border-2 border-neutral-900 dark:border-white'
                  }`}
                  style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
                />
              </React.Fragment>
            );
          })}
        </div>

        {/* Crisp HTML X-Axis Labels aligned 1:1 with the 7 columns */}
        <div className="grid grid-cols-7 pt-2">
          {points.map((pt, idx) => {
            const isSelected = selectedIdx === idx;
            return (
              <button
                key={pt.dayKey}
                type="button"
                onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
                onMouseEnter={() => setSelectedIdx(idx)}
                onMouseLeave={() => setSelectedIdx(null)}
                className={`flex flex-col items-center py-1 px-0.5 rounded-lg transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-neutral-100 dark:bg-neutral-800'
                    : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                }`}
              >
                <span
                  className={`text-[11px] truncate max-w-full ${
                    pt.isToday || isSelected
                      ? 'font-bold text-neutral-900 dark:text-white'
                      : 'font-medium text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {pt.weekdayShort}
                </span>
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500 tabular-nums truncate max-w-full mt-0.5">
                  {pt.dateLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
