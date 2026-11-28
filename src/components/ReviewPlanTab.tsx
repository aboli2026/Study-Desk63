import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Clock,
  Copy,
  Image as ImageIcon,
  RotateCcw,
  X,
  ZoomIn,
} from 'lucide-react';
import { ActiveStudyTarget, FileCategory, PomodoroSession, StudyFile } from '../types';
import {
  StickyPlanItem,
  StickyReviewRecord,
  computeStickyReviewPlan,
  getStickyCreatedDateLabel,
  loadStickyReviewRecords,
  markStickyReviewed,
  postponeStickyReview,
  requestStickyRepeat,
  saveStickyReviewRecords,
} from '../utils/reviewPlanEngine';
import { htmlToCleanPlainText, normalizeStickyContentToHtml } from '../utils/richPaste';
import { playMinimalDingSound } from '../utils/pomodoroAudio';
import { ImageZoomLightbox } from './ImageZoomLightbox';

interface ReviewPlanTabProps {
  sessions: PomodoroSession[];
  files: StudyFile[];
  categories: FileCategory[];
  isActive?: boolean;
  onOpenFileAtPage?: (file: StudyFile, pageNumber: number) => void;
  onActiveStudyTargetChange?: (target: ActiveStudyTarget | null) => void;
}

const INITIAL_COLUMN_BATCH = 16;
const COLUMN_BATCH_STEP = 20;

export const ReviewPlanTab: React.FC<ReviewPlanTabProps> = ({
  sessions,
  files,
  categories,
  isActive = true,
  onOpenFileAtPage,
  onActiveStudyTargetChange,
}) => {
  const [records, setRecords] = useState<Record<string, StickyReviewRecord>>(() =>
    loadStickyReviewRecords()
  );
  const [viewingItemKey, setViewingItemKey] = useState<string | null>(null);
  const [readerFontSize, setReaderFontSize] = useState<'normal' | 'large' | 'huge'>('large');
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
    title?: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [animatingKeys, setAnimatingKeys] = useState<Record<string, boolean>>({});
  const [todayVisibleLimit, setTodayVisibleLimit] = useState(INITIAL_COLUMN_BATCH);
  const [newVisibleLimit, setNewVisibleLimit] = useState(INITIAL_COLUMN_BATCH);
  const animationTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      animationTimersRef.current.forEach((id) => window.clearTimeout(id));
      animationTimersRef.current = [];
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const syncRecords = () => setRecords(loadStickyReviewRecords());
    window.addEventListener('study_workspace_data_restored', syncRecords);
    window.addEventListener('storage', syncRecords);
    return () => {
      window.removeEventListener('study_workspace_data_restored', syncRecords);
      window.removeEventListener('storage', syncRecords);
    };
  }, []);

  const plan = useMemo(
    () => computeStickyReviewPlan(sessions, files, categories, records, new Date()),
    [sessions, files, categories, records]
  );

  const visibleTodayItems = useMemo(
    () => plan.todayDue.slice(0, todayVisibleLimit),
    [plan.todayDue, todayVisibleLimit]
  );

  const visibleNewItems = useMemo(
    () => plan.newItems.slice(0, newVisibleLimit),
    [plan.newItems, newVisibleLimit]
  );

  const allVisibleItems = useMemo(() => {
    const map = new Map<string, StickyPlanItem>();
    for (const item of plan.todayDue) map.set(item.key, item);
    for (const item of plan.newItems) map.set(item.key, item);
    for (const day of plan.upcomingDays) {
      for (const item of day.items) map.set(item.key, item);
    }
    return map;
  }, [plan]);

  const viewingItem = viewingItemKey ? allVisibleItems.get(viewingItemKey) || null : null;

  const viewingItemDetails = useMemo(() => {
    if (!viewingItem) return null;
    const content = viewingItem.sticky.content || '';
    return {
      createdDateLabel:
        viewingItem.createdDateLabel || getStickyCreatedDateLabel(viewingItem.sticky),
      rawHtml: normalizeStickyContentToHtml(content),
      plainText: htmlToCleanPlainText(content),
    };
  }, [viewingItem]);

  useEffect(() => {
    if (!onActiveStudyTargetChange) return;
    if (isActive && viewingItem) {
      onActiveStudyTargetChange({
        key: `sticky:${viewingItem.sticky.id}`,
        kind: 'sticky',
        title: viewingItem.title || viewingItem.fileName,
        fileName: viewingItem.fileName,
      });
    } else {
      onActiveStudyTargetChange(null);
    }
  }, [isActive, viewingItem, onActiveStudyTargetChange]);

  useEffect(() => {
    return () => {
      onActiveStudyTargetChange?.(null);
    };
  }, [onActiveStudyTargetChange]);

  useEffect(() => {
    if (!isActive || (!lightboxState && !viewingItemKey)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxState) {
        setLightboxState(null);
      } else if (viewingItemKey) {
        setViewingItemKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, lightboxState, viewingItemKey]);

  const handleOpenItem = useCallback((item: StickyPlanItem) => {
    setViewingItemKey(item.key);
  }, []);

  const handleReviewed = useCallback(
    (item: StickyPlanItem) => {
      setAnimatingKeys((prev) => {
        if (prev[item.key]) return prev;
        return { ...prev, [item.key]: true };
      });

      playMinimalDingSound(0.6);

      setViewingItemKey((prev) => (prev === item.key ? null : prev));

      const timerId = window.setTimeout(() => {
        setRecords((prevRecords) => {
          const { nextRecords, isCompleted, scheduledDays } = markStickyReviewed(
            prevRecords,
            item.key,
            new Date()
          );
          saveStickyReviewRecords(nextRecords);
          showToast(
            isCompleted
              ? 'مرور یک‌هفته‌ای کامل شد و این یادداشت از صف مرور خارج گردید'
              : scheduledDays === 1
              ? 'ثبت شد · مرور اول برای 1 روز بعد (فردا) تنظیم شد'
              : scheduledDays === 3
              ? 'مرور اول انجام شد · مرور دوم برای 3 روز دیگر تنظیم شد'
              : 'مرور دوم انجام شد · مرور سوم (نهایی) برای یک هفته بعد تنظیم شد'
          );
          return nextRecords;
        });
        setAnimatingKeys((prev) => {
          const next = { ...prev };
          delete next[item.key];
          return next;
        });
      }, 480);

      animationTimersRef.current.push(timerId);
    },
    [showToast]
  );

  const handlePostpone = useCallback(
    (item: StickyPlanItem) => {
      setRecords((prevRecords) => {
        const { nextRecords, targetLabel } = postponeStickyReview(
          prevRecords,
          item.key,
          new Date()
        );
        saveStickyReviewRecords(nextRecords);
        showToast(`به ${targetLabel} منتقل شد`);
        return nextRecords;
      });
      setViewingItemKey((prev) => (prev === item.key ? null : prev));
    },
    [showToast]
  );

  const handleNeedsRepeat = useCallback(
    (item: StickyPlanItem) => {
      setRecords((prevRecords) => {
        const { nextRecords, movedTo } = requestStickyRepeat(
          prevRecords,
          item.key,
          item.bucket,
          new Date()
        );
        saveStickyReviewRecords(nextRecords);
        showToast(
          movedTo === 'today'
            ? 'به «امروز باید مرور کنی» اضافه شد'
            : 'مرور نهایی برای فردا نگه داشته شد'
        );
        return nextRecords;
      });
      setViewingItemKey((prev) => (prev === item.key ? null : prev));
    },
    [showToast]
  );

  const handleCopyText = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      showToast('متن یادداشت کپی شد');
    });
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      const isEco = document.documentElement.classList.contains('eco-mode');
      el.scrollIntoView({ behavior: isEco ? 'auto' : 'smooth', block: 'start' });
    }
  };

  if (plan.totalNotesCount === 0) {
    return (
      <section className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] p-8 sm:p-10 text-center">
        <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
          هنوز یادداشت چسبانی ثبت نشده است
        </h2>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 max-w-md mx-auto leading-relaxed">
          با افزودن یادداشت چسبان روی صفحات کتاب‌ها، برنامه مرور سبک (1 روز بعد، 3 روز بعد و 1 هفته بعد) اینجا آماده می‌شود.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Instant At-a-Glance Overview of the 3 Sections */}
      <nav
        aria-label="خلاصه بخش‌های برنامه دوره"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
      >
        <button
          type="button"
          onClick={() => scrollToSection('review-section-today')}
          className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] dark:hover:border-neutral-700 p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
            1. امروز باید مرور کنی
          </span>
          <div className="text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1">
            {plan.todayDue.length} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-0.5">
            یادداشت‌های سررسیدشده
          </span>
        </button>

        <button
          type="button"
          onClick={() => scrollToSection('review-section-new')}
          className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] dark:hover:border-neutral-700 p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
            2. مطالب جدید
          </span>
          <div className="text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1">
            {plan.newItems.length} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-0.5">
            در انتظار اولین مرور
          </span>
        </button>

        <button
          type="button"
          onClick={() => scrollToSection('review-section-upcoming')}
          className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.09),0_3px_10px_-2px_rgba(0,0,0,0.05)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] hover:shadow-[0_16px_34px_-4px_rgba(0,0,0,0.13),0_6px_14px_-2px_rgba(0,0,0,0.07)] dark:hover:border-neutral-700 p-4 sm:p-5 text-right ios-spring-card cursor-pointer"
        >
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 block">
            3. پیش‌نمای هفته آینده
          </span>
          <div className="text-xl font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums mt-1">
            {plan.upcomingTotalCount} یادداشت
          </div>
          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 block mt-0.5">
            برنامه 7 روز آینده
          </span>
        </button>
      </nav>

      {/* SECTION 1 & 2 SIDE BY SIDE: امروز باید مرور کنی | مطالب جدید */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* SECTION 1: امروز باید مرور کنی */}
        <section
          id="review-section-today"
          aria-labelledby="heading-review-today"
          className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-[0_14px_34px_-4px_rgba(0,0,0,0.13),0_4px_12px_-2px_rgba(0,0,0,0.08)] dark:shadow-[0_14px_34px_-4px_rgba(0,0,0,0.45)] flex flex-col max-h-[460px] lg:h-[460px] min-w-0 overflow-hidden"
        >
          <div className="flex items-baseline justify-between gap-3 pb-3 shrink-0">
            <div className="min-w-0">
              <h2 id="heading-review-today" className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100">
                امروز باید مرور کنی
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                یادداشت‌هایی که تاریخ مرورشان رسیده است
              </p>
            </div>
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
              {plan.todayDue.length} مورد
            </span>
          </div>

          <div
            onScroll={(e) => {
              if (todayVisibleLimit >= plan.todayDue.length) return;
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
                setTodayVisibleLimit((prev) => prev + COLUMN_BATCH_STEP);
              }
            }}
            className="flex-1 min-h-0 overflow-y-auto space-y-2 p-2 sm:p-2.5 bg-neutral-100/75 dark:bg-neutral-950/70 rounded-2xl custom-column-scroll"
          >
            {plan.todayDue.length === 0 ? (
              <div className="h-full min-h-[180px] flex items-center justify-center text-center text-xs text-neutral-500 dark:text-neutral-400 p-6">
                امروز یادداشت سررسیدشده‌ای برای مرور نداری.
              </div>
            ) : (
              <>
                {visibleTodayItems.map((item) => (
                  <StickyPlanRow
                    key={item.key}
                    item={item}
                    compact
                    isAnimating={Boolean(animatingKeys[item.key])}
                    onOpen={handleOpenItem}
                    onReviewed={handleReviewed}
                    onPostpone={handlePostpone}
                    onNeedsRepeat={handleNeedsRepeat}
                  />
                ))}
                {todayVisibleLimit < plan.todayDue.length && (
                  <button
                    type="button"
                    onClick={() => setTodayVisibleLimit((prev) => prev + COLUMN_BATCH_STEP)}
                    className="w-full py-2 rounded-xl text-[11px] font-bold text-neutral-600 dark:text-neutral-300 bg-white/80 dark:bg-neutral-800 hover:bg-white dark:hover:bg-neutral-700 transition-colors cursor-pointer tabular-nums"
                  >
                    نمایش بیشتر ({plan.todayDue.length - todayVisibleLimit} مورد باقی‌مانده)
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {/* SECTION 2: مطالب جدید */}
        <section
          id="review-section-new"
          aria-labelledby="heading-review-new"
          className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl p-4 sm:p-5 shadow-[0_14px_34px_-4px_rgba(0,0,0,0.13),0_4px_12px_-2px_rgba(0,0,0,0.08)] dark:shadow-[0_14px_34px_-4px_rgba(0,0,0,0.45)] flex flex-col max-h-[460px] lg:h-[460px] min-w-0 overflow-hidden"
        >
          <div className="flex items-baseline justify-between gap-3 pb-3 shrink-0">
            <div className="min-w-0">
              <h2 id="heading-review-new" className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100">
                مطالب جدید
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                یادداشت‌هایی که هنوز اولین مرورشان انجام نشده است
              </p>
            </div>
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
              {plan.newItems.length} مورد
            </span>
          </div>

          <div
            onScroll={(e) => {
              if (newVisibleLimit >= plan.newItems.length) return;
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
                setNewVisibleLimit((prev) => prev + COLUMN_BATCH_STEP);
              }
            }}
            className="flex-1 min-h-0 overflow-y-auto space-y-2 p-2 sm:p-2.5 bg-neutral-100/75 dark:bg-neutral-950/70 rounded-2xl custom-column-scroll"
          >
            {plan.newItems.length === 0 ? (
              <div className="h-full min-h-[180px] flex items-center justify-center text-center text-xs text-neutral-500 dark:text-neutral-400 p-6">
                همه یادداشت‌های چسبان دست‌کم یک بار مرور یا زمان‌بندی شده‌اند.
              </div>
            ) : (
              <>
                {visibleNewItems.map((item) => (
                  <StickyPlanRow
                    key={item.key}
                    item={item}
                    compact
                    isAnimating={Boolean(animatingKeys[item.key])}
                    onOpen={handleOpenItem}
                    onReviewed={handleReviewed}
                    onPostpone={handlePostpone}
                    onNeedsRepeat={handleNeedsRepeat}
                  />
                ))}
                {newVisibleLimit < plan.newItems.length && (
                  <button
                    type="button"
                    onClick={() => setNewVisibleLimit((prev) => prev + COLUMN_BATCH_STEP)}
                    className="w-full py-2 rounded-xl text-[11px] font-bold text-neutral-600 dark:text-neutral-300 bg-white/80 dark:bg-neutral-800 hover:bg-white dark:hover:bg-neutral-700 transition-colors cursor-pointer tabular-nums"
                  >
                    نمایش بیشتر ({plan.newItems.length - newVisibleLimit} مورد باقی‌مانده)
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      </div>

      {/* SECTION 3: پیش‌نمای هفته آینده */}
      <section
        id="review-section-upcoming"
        aria-labelledby="heading-review-upcoming"
        className="space-y-3"
      >
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <div>
            <h2 id="heading-review-upcoming" className="text-sm sm:text-base font-extrabold text-neutral-900 dark:text-neutral-100">
              پیش‌نمای هفته آینده
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              یادداشت‌هایی که در 7 روز آینده باید مرور شوند، گروه‌بندی‌شده بر اساس روز
            </p>
          </div>
          <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
            {plan.upcomingTotalCount} مورد
          </span>
        </div>

        {plan.upcomingDays.length === 0 ? (
          <div className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_10px_26px_-4px_rgba(0,0,0,0.08),0_3px_10px_-2px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.45)] px-5 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            در 7 روز آینده یادداشتی زمان‌بندی نشده است. با زدن «مرور کردم» یا «به تعویق بنداز»، برنامه روزهای آینده اینجا شکل می‌گیرد.
          </div>
        ) : (
          <div className="space-y-3.5">
            {plan.upcomingDays.map((day) => (
              <div
                key={day.dayKey}
                className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_30px_-4px_rgba(0,0,0,0.45)] overflow-hidden"
              >
                <div className="px-5 py-3 bg-neutral-100/65 dark:bg-neutral-800/75 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="font-extrabold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                      {day.relativeLabel}
                    </span>
                    <span className="text-neutral-400 dark:text-neutral-500" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-neutral-500 dark:text-neutral-400 truncate">{day.dateLabel}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                    {day.items.length} یادداشت
                  </span>
                </div>

                <div className="divide-y divide-neutral-100/80 dark:divide-neutral-800">
                  {day.items.map((item) => (
                    <StickyPlanRow
                      key={item.key}
                      item={item}
                      isAnimating={Boolean(animatingKeys[item.key])}
                      onOpen={handleOpenItem}
                      onReviewed={handleReviewed}
                      onPostpone={handlePostpone}
                      onNeedsRepeat={handleNeedsRepeat}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {plan.completedCount > 0 && (
          <p className="text-[11px] text-neutral-400 dark:text-neutral-500 text-center pt-1 tabular-nums">
            {plan.completedCount} یادداشت دوره 1 روزه، 3 روزه و 1 هفته‌ای خود را کامل کرده‌اند.
          </p>
        )}
      </section>

      {/* Clean Sticky Note Reader Modal */}
      {viewingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/60 dark:bg-black/75 backdrop-blur-2xs flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto animate-in fade-in duration-150"
            onClick={() => setViewingItemKey(null)}
            dir="rtl"
          >
            <div
              className="bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 rounded-3xl max-w-xl w-full p-4 sm:p-5 shadow-[0_24px_60px_-8px_rgba(0,0,0,0.28)] dark:shadow-[0_24px_60px_-8px_rgba(0,0,0,0.65)] flex flex-col max-h-[min(85vh,700px)] overflow-hidden my-auto shrink-0 animate-ios-modal select-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 shrink-0 gap-3">
                <div className="flex items-center gap-2 min-w-0 text-xs text-neutral-600 dark:text-neutral-400">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0 shadow-2xs"
                    style={{ backgroundColor: viewingItem.color }}
                  />
                  <span className="font-bold text-neutral-900 dark:text-neutral-100 truncate">
                    {viewingItem.fileName}
                  </span>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-600">
                    ·
                  </span>
                  <span className="shrink-0 tabular-nums">
                    صفحه {viewingItem.pageNumber}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-0.5 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl text-xs font-bold text-neutral-600 dark:text-neutral-400">
                    {(['normal', 'large', 'huge'] as const).map((sz, i) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setReaderFontSize(sz)}
                        className={`px-2 py-1 rounded-lg transition-colors cursor-pointer text-xs ${
                          readerFontSize === sz
                            ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-2xs font-extrabold'
                            : 'hover:text-neutral-900 dark:hover:text-neutral-100'
                        }`}
                      >
                        {i === 0 ? 'A' : i === 1 ? 'A+' : 'A++'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewingItemKey(null)}
                    className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    title="بستن (Esc)"
                    aria-label="بستن"
                  >
                    <X className="w-4 h-4 stroke-[2.25]" />
                  </button>
                </div>
              </div>

              <div
                className="overflow-y-auto flex-1 min-h-0 space-y-3 pl-1 pr-0.5 custom-column-scroll select-text mt-2"
                dir="rtl"
              >
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-black text-neutral-950 dark:text-neutral-100 leading-snug text-right">
                    {viewingItem.title}
                  </h3>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-1.5">
                    <span className="font-bold text-red-600 dark:text-red-400">مرور بعدی: {viewingItem.nextReviewDateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {viewingItem.reviewStepNumber === 1
                        ? 'ثبت اولیه (بعدی: 1 روز بعد)'
                        : viewingItem.reviewStepNumber === 2
                        ? 'مرور اول (1 روزه)'
                        : viewingItem.reviewStepNumber === 3
                        ? 'مرور دوم (3 روزه)'
                        : 'مرور سوم (1 هفته‌ای · نهایی)'}
                    </span>
                    {viewingItemDetails?.createdDateLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>ساخته‌شده در {viewingItemDetails.createdDateLabel}</span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  className="px-4 py-3.5 sm:px-5 sm:py-4 rounded-2xl select-text flex flex-col justify-start items-start text-right w-full shadow-[0_8px_22px_-4px_rgba(0,0,0,0.10)]"
                  style={{ backgroundColor: viewingItem.color, color: '#000000' }}
                  dir="rtl"
                >
                  {(() => {
                    const rawHtml = viewingItemDetails?.rawHtml || '';
                    const images =
                      viewingItem.sticky.images && viewingItem.sticky.images.length > 0
                        ? viewingItem.sticky.images
                        : viewingItem.sticky.imageUrl
                        ? [viewingItem.sticky.imageUrl]
                        : [];

                    return (
                      <>
                        {rawHtml ? (
                          <div
                            dangerouslySetInnerHTML={{ __html: rawHtml }}
                            className={`study-rich-content font-sans text-right w-full break-words text-neutral-950 ${
                              viewingItem.sticky.isBold ? 'font-bold' : 'font-medium'
                            } ${
                              readerFontSize === 'normal'
                                ? 'text-[14px] sm:text-[15px] leading-[1.8]'
                                : readerFontSize === 'large'
                                ? 'text-[16px] sm:text-[17px] leading-[2.0]'
                                : 'text-[18px] sm:text-[20px] leading-[2.2]'
                            }`}
                            dir="rtl"
                            style={{ color: '#000000' }}
                          />
                        ) : (
                          <div
                            className={`whitespace-pre-wrap font-sans text-right w-full break-words text-neutral-950 ${
                              viewingItem.sticky.isBold ? 'font-bold' : 'font-medium'
                            } ${
                              readerFontSize === 'normal'
                                ? 'text-[14px] sm:text-[15px] leading-[1.8]'
                                : readerFontSize === 'large'
                                ? 'text-[16px] sm:text-[17px] leading-[2.0]'
                                : 'text-[18px] sm:text-[20px] leading-[2.2]'
                            }`}
                            dir="rtl"
                            style={{ color: '#000000' }}
                          >
                            {viewingItemDetails?.plainText || (
                              <span className="text-neutral-500 italic">بدون متن</span>
                            )}
                          </div>
                        )}

                        {images.length > 0 && (
                          <div className="mt-4 pt-3.5 w-full">
                            <div className="text-xs font-bold mb-2 opacity-80 flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>تصاویر ضمیمه ({images.length})</span>
                            </div>
                            <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 custom-column-scroll">
                              {images.map((img, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxState({
                                      images,
                                      index: idx,
                                      title: viewingItem.title,
                                    });
                                  }}
                                  className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-white/80 group shadow-xs shrink-0 cursor-pointer hover:ring-2 hover:ring-black/40 transition-all select-none"
                                >
                                  <img
                                    src={img}
                                    alt={`تصویر ${idx + 1}`}
                                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 pointer-events-none"
                                    loading="lazy"
                                  />
                                  <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <ZoomIn className="w-4 h-4 drop-shadow-xs" />
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="pt-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0 mt-3">
                <div className="flex items-center gap-1.5">
                  {onOpenFileAtPage && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetFile = viewingItem.file;
                        const targetPage = viewingItem.pageNumber;
                        setViewingItemKey(null);
                        onOpenFileAtPage(targetFile, targetPage);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-spring-btn"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-neutral-600 dark:text-neutral-300" />
                      <span>مشاهده در کتاب</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(
                        viewingItemDetails?.plainText ||
                          htmlToCleanPlainText(viewingItem.sticky.content || '')
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>کپی</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleNeedsRepeat(viewingItem)}
                    className="px-3 py-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-800/70 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    دوباره لازم است
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePostpone(viewingItem)}
                    className="px-3 py-1.5 text-xs font-bold text-neutral-800 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl cursor-pointer whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    به تعویق بنداز
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewed(viewingItem)}
                    className="px-3.5 py-1.5 text-xs font-bold text-white dark:text-neutral-950 bg-neutral-900 dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-xl cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ios-spring-btn"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>مرور کردم</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {lightboxState && (
        <ImageZoomLightbox
          isOpen={Boolean(lightboxState)}
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          title={lightboxState.title}
          onClose={() => setLightboxState(null)}
        />
      )}

      {toastMessage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[10000] px-4 py-2 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-bold shadow-lg whitespace-nowrap">
            {toastMessage}
          </div>,
          document.body
        )}
    </div>
  );
};

interface StickyPlanRowProps {
  item: StickyPlanItem;
  compact?: boolean;
  isAnimating: boolean;
  onOpen: (item: StickyPlanItem) => void;
  onReviewed: (item: StickyPlanItem) => void;
  onPostpone: (item: StickyPlanItem) => void;
  onNeedsRepeat: (item: StickyPlanItem) => void;
}

const StickyPlanRow: React.FC<StickyPlanRowProps> = React.memo(({
  item,
  compact = false,
  isAnimating,
  onOpen,
  onReviewed,
  onPostpone,
  onNeedsRepeat,
}) => {
  return (
    <article
      className={`task-card-contain relative overflow-hidden flex flex-col transition-[transform,box-shadow,background-color] duration-200 ${
        compact
          ? `rounded-2xl px-3.5 py-2.5 gap-2 ${
              isAnimating
                ? 'bg-neutral-900 dark:bg-neutral-100 shadow-xl scale-[0.99]'
                : 'bg-white dark:bg-neutral-900 dark:border dark:border-neutral-800 shadow-[0_4px_14px_-3px_rgba(0,0,0,0.07),0_1px_4px_0_rgba(0,0,0,0.04)] dark:shadow-[0_4px_14px_-3px_rgba(0,0,0,0.4)] hover:shadow-[0_10px_22px_-4px_rgba(0,0,0,0.12),0_3px_8px_-2px_rgba(0,0,0,0.06)] dark:hover:border-neutral-700 hover:-translate-y-0.5'
            }`
          : `px-4 sm:px-5 py-4 lg:flex-row lg:items-center justify-between gap-3.5 ${
              isAnimating ? 'bg-neutral-900 dark:bg-neutral-100 scale-[0.99]' : 'hover:bg-neutral-50/60 dark:hover:bg-neutral-800/50'
            }`
      }`}
    >
      {/* Sliding Black Overlay Animation (matches Tasks completion sweep) */}
      <div
        className={`absolute inset-0 bg-neutral-900 dark:bg-neutral-100 transition-transform duration-500 ease-out pointer-events-none z-0 ${
          isAnimating ? 'translate-x-0' : 'translate-x-full'
        }`}
      />

      {/* Clickable Note Summary */}
      <button
        type="button"
        disabled={isAnimating}
        onClick={() => onOpen(item)}
        className="relative z-10 flex-1 min-w-0 text-right cursor-pointer group focus-visible:outline-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-sm shrink-0 shadow-2xs"
            style={{ backgroundColor: item.color }}
            aria-hidden="true"
          />
          <h3
            className={`${compact ? 'text-[13px]' : 'text-sm'} font-bold truncate transition-colors duration-300 ${
              isAnimating
                ? 'text-white dark:text-neutral-950 line-through opacity-90'
                : 'text-neutral-900 dark:text-neutral-100 group-hover:underline'
            }`}
          >
            {item.title}
          </h3>
        </div>

        <p
          className={`${
            compact
              ? 'text-[11px] mt-0.5 truncate'
              : 'text-xs mt-1 line-clamp-2 leading-relaxed'
          } transition-colors duration-300 ${
            isAnimating ? 'text-neutral-300 dark:text-neutral-600 opacity-80' : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          {item.previewText}
        </p>

        <div
          className={`${
            compact
              ? 'mt-1 text-[10px] truncate'
              : 'mt-2 text-[11px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5'
          } tabular-nums transition-colors duration-300 ${
            isAnimating ? 'text-neutral-400 dark:text-neutral-500' : 'text-neutral-500 dark:text-neutral-400'
          }`}
        >
          <span>{item.fileName}</span>
          <span aria-hidden="true" className="mx-1">·</span>
          <span>صفحه {item.pageNumber}</span>
          <span aria-hidden="true" className="mx-1">·</span>
          <span
            className={`font-bold transition-colors duration-300 ${
              isAnimating ? 'text-red-400 dark:text-red-600' : 'text-red-600 dark:text-red-400'
            }`}
          >
            مرور بعدی: {item.nextReviewDateLabel}
          </span>
          <span aria-hidden="true" className="mx-1">·</span>
          <span>
            {item.reviewStepNumber === 1
              ? 'جدید (بعدی: 1 روز بعد)'
              : item.reviewStepNumber === 2
              ? 'مرور اول · 1 روزه'
              : item.reviewStepNumber === 3
              ? 'مرور دوم · 3 روزه'
              : 'مرور سوم · 1 هفته‌ای (نهایی)'}
          </span>
        </div>
      </button>

      {/* Three Clear Actions: مرور کردم | به تعویق بنداز | دوباره لازم است */}
      <div
        className={`relative z-10 flex items-center shrink-0 flex-wrap ${
          compact ? 'gap-1.5' : 'gap-2 sm:flex-nowrap'
        }`}
      >
        <button
          type="button"
          disabled={isAnimating}
          onClick={() => onReviewed(item)}
          className={`${
            compact
              ? 'px-2.5 py-1 rounded-lg text-[11px] gap-1'
              : 'px-3.5 py-2 rounded-xl text-xs gap-1.5'
          } font-bold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/25 dark:focus-visible:ring-white/25 ${
            isAnimating
              ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white'
              : 'bg-neutral-900 dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-950'
          }`}
        >
          <Check className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} stroke-[2.5]`} />
          <span>مرور کردم</span>
        </button>

        <button
          type="button"
          disabled={isAnimating}
          onClick={() => onPostpone(item)}
          className={`${
            compact
              ? 'px-2.5 py-1 rounded-lg text-[11px] gap-1'
              : 'px-3 py-2 rounded-xl text-xs gap-1.5'
          } font-bold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 dark:focus-visible:ring-white/20 ${
            isAnimating
              ? 'bg-neutral-800 dark:bg-neutral-200 text-neutral-400 dark:text-neutral-600'
              : 'bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200'
          }`}
        >
          <Clock
            className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
              isAnimating ? 'text-neutral-400 dark:text-neutral-600' : 'text-neutral-500 dark:text-neutral-400'
            }`}
          />
          <span>به تعویق بنداز</span>
        </button>

        <button
          type="button"
          disabled={isAnimating}
          onClick={() => onNeedsRepeat(item)}
          className={`${
            compact
              ? 'px-2.5 py-1 rounded-lg text-[11px] gap-1'
              : 'px-3 py-2 rounded-xl text-xs gap-1.5'
          } font-bold inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer ios-spring-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20 dark:focus-visible:ring-white/20 ${
            isAnimating
              ? 'bg-neutral-800 dark:bg-neutral-200 text-neutral-400 dark:text-neutral-600'
              : 'bg-neutral-50 dark:bg-neutral-800/70 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
          }`}
        >
          <RotateCcw
            className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} ${
              isAnimating ? 'text-neutral-400 dark:text-neutral-600' : 'text-neutral-500 dark:text-neutral-400'
            }`}
          />
          <span>دوباره لازم است</span>
        </button>
      </div>
    </article>
  );
});
