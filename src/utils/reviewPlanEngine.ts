import {
  FileCategory,
  PomodoroSession,
  StickyNoteItem,
  StudyFile,
  extractTimestampFromAny,
  formatDisplayDate,
} from '../types';
import { htmlToCleanPlainText } from './richPaste';
import { toLocalDayKey } from './studyStatsEngine';

export interface StickyReviewRecord {
  key: string;
  reviewCount: number; // 0 = never reviewed, 1 = 1-day done, 2 = 3-day done, 3+ = completed 7-day cycle
  nextReviewDayKey: string; // YYYY-MM-DD local
  lastReviewedAt?: string;
  completed?: boolean;
}

export interface StickyPlanItem {
  key: string;
  file: StudyFile;
  fileName: string;
  categoryName?: string;
  categoryColor?: string;
  sticky: StickyNoteItem;
  pageNumber: number;
  title: string;
  previewText: string;
  color: string;
  bucket: 'today' | 'new' | 'upcoming' | 'completed';
  reviewStepNumber: number; // 1 = new, 2 = 1-day, 3 = 3-day, 4 = 7-day final
  nextReviewDateLabel: string;
  createdDateLabel: string;
  nextReviewDayKey: string;
}

export interface UpcomingReviewDay {
  dayKey: string;
  relativeLabel: string;
  dateLabel: string;
  items: StickyPlanItem[];
}

export interface StickyReviewPlan {
  totalNotesCount: number;
  todayDue: StickyPlanItem[];
  newItems: StickyPlanItem[];
  upcomingDays: UpcomingReviewDay[];
  upcomingTotalCount: number;
  completedCount: number;
}

const REVIEW_RECORDS_STORAGE_KEY = 'study_sticky_review_records';

export function loadStickyReviewRecords(): Record<string, StickyReviewRecord> {
  try {
    const raw = localStorage.getItem(REVIEW_RECORDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveStickyReviewRecords(records: Record<string, StickyReviewRecord>): void {
  try {
    localStorage.setItem(REVIEW_RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {}
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function dayKeyToDate(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDayKeyPersian(dayKey: string): string {
  const date = dayKeyToDate(dayKey);
  try {
    return new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return dayKey;
  }
}

function getRelativeDayLabel(offsetDays: number): string {
  if (offsetDays === 0) return 'امروز';
  if (offsetDays === 1) return 'فردا';
  if (offsetDays === 2) return 'پس‌فردا';
  return `${offsetDays} روز دیگر`;
}

export function getStickyCreatedDateLabel(sticky: StickyNoteItem): string {
  if (sticky.createdAt) {
    const formatted = formatDisplayDate(sticky.createdAt);
    if (formatted) return formatted;
  }
  const ts = extractTimestampFromAny(sticky.id, sticky.createdAt);
  if (ts > 0) {
    return formatDisplayDate(new Date(ts).toISOString());
  }
  return '';
}

export function markStickyReviewed(
  records: Record<string, StickyReviewRecord>,
  key: string,
  now: Date = new Date()
): {
  nextRecords: Record<string, StickyReviewRecord>;
  isCompleted: boolean;
  scheduledDays: number;
} {
  const prev = records[key];
  const prevCount = prev?.reviewCount ?? 0;
  const nextCount = prevCount + 1;

  // Spaced repetition intervals: 1 day -> 3 days -> 7 days -> completed
  let scheduledDays = 0;
  let isCompleted = false;

  if (nextCount === 1) {
    scheduledDays = 1;
  } else if (nextCount === 2) {
    scheduledDays = 3;
  } else if (nextCount === 3) {
    scheduledDays = 7;
  } else {
    isCompleted = true;
  }

  const nextDayKey = toLocalDayKey(addDays(now, scheduledDays));
  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      key,
      reviewCount: nextCount,
      nextReviewDayKey: nextDayKey,
      lastReviewedAt: now.toISOString(),
      completed: isCompleted,
    },
  };

  return { nextRecords, isCompleted, scheduledDays };
}

export function postponeStickyReview(
  records: Record<string, StickyReviewRecord>,
  key: string,
  now: Date = new Date()
): {
  nextRecords: Record<string, StickyReviewRecord>;
  targetLabel: string;
} {
  const prev = records[key];
  const todayKey = toLocalDayKey(now);
  const baseDate =
    prev?.nextReviewDayKey && prev.nextReviewDayKey > todayKey
      ? dayKeyToDate(prev.nextReviewDayKey)
      : now;

  const targetDate = addDays(baseDate, 1);
  const targetDayKey = toLocalDayKey(targetDate);
  const diffDays = Math.round(
    (targetDate.getTime() - addDays(now, 0).getTime()) / (24 * 60 * 60 * 1000)
  );

  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      key,
      reviewCount: prev?.reviewCount ?? 0,
      nextReviewDayKey: targetDayKey,
      lastReviewedAt: prev?.lastReviewedAt,
      completed: false,
    },
  };

  const targetLabel = diffDays === 1 ? 'فردا' : formatDayKeyPersian(targetDayKey);
  return { nextRecords, targetLabel };
}

export function requestStickyRepeat(
  records: Record<string, StickyReviewRecord>,
  key: string,
  bucket: StickyPlanItem['bucket'],
  now: Date = new Date()
): {
  nextRecords: Record<string, StickyReviewRecord>;
  movedTo: 'today' | 'tomorrow';
} {
  const prev = records[key];
  const movedTo: 'today' | 'tomorrow' = bucket === 'today' ? 'tomorrow' : 'today';
  const targetDayKey = toLocalDayKey(addDays(now, movedTo === 'tomorrow' ? 1 : 0));

  const nextRecords: Record<string, StickyReviewRecord> = {
    ...records,
    [key]: {
      key,
      reviewCount: Math.max(0, (prev?.reviewCount ?? 1) - 1),
      nextReviewDayKey: targetDayKey,
      lastReviewedAt: prev?.lastReviewedAt,
      completed: false,
    },
  };

  return { nextRecords, movedTo };
}

export function computeStickyReviewPlan(
  _sessions: PomodoroSession[],
  files: StudyFile[],
  categories: FileCategory[],
  records: Record<string, StickyReviewRecord>,
  now: Date = new Date()
): StickyReviewPlan {
  const todayKey = toLocalDayKey(now);
  const tomorrowKey = toLocalDayKey(addDays(now, 1));
  const categoryMap = new Map<string, FileCategory>();
  for (const c of categories || []) {
    categoryMap.set(c.id, c);
  }

  const upcomingDayKeys: string[] = [];
  for (let i = 1; i <= 7; i++) {
    upcomingDayKeys.push(toLocalDayKey(addDays(now, i)));
  }
  const upcomingSet = new Set(upcomingDayKeys);

  const todayDue: StickyPlanItem[] = [];
  const newItems: StickyPlanItem[] = [];
  const upcomingBuckets = new Map<string, StickyPlanItem[]>();
  for (const dk of upcomingDayKeys) {
    upcomingBuckets.set(dk, []);
  }

  let totalNotesCount = 0;
  let completedCount = 0;

  for (const file of files || []) {
    const notes = file.stickyNotes || [];
    if (notes.length === 0) continue;

    const cat = file.category ? categoryMap.get(file.category) : undefined;
    const cleanFileName = (file.name || '').replace(/\.pdf$/i, '');

    for (const sticky of notes) {
      totalNotesCount += 1;
      const key = `${file.id}::${sticky.id}`;
      const record = records[key];

      if (record?.completed) {
        completedCount += 1;
        continue;
      }

      const plainText = htmlToCleanPlainText(sticky.content || '');
      const title =
        (sticky.title || '').trim() ||
        (plainText ? plainText.split('\n')[0].slice(0, 48) : `یادداشت صفحه ${sticky.pageNumber}`);
      const previewText = plainText || 'بدون متن';
      const reviewStepNumber = Math.min(4, (record?.reviewCount ?? 0) + 1);

      let bucket: StickyPlanItem['bucket'] = 'new';
      let nextDayKey = tomorrowKey;

      if (!record) {
        bucket = 'new';
        nextDayKey = tomorrowKey;
      } else if (record.nextReviewDayKey <= todayKey) {
        bucket = 'today';
        nextDayKey = todayKey;
      } else if (upcomingSet.has(record.nextReviewDayKey)) {
        bucket = 'upcoming';
        nextDayKey = record.nextReviewDayKey;
      } else {
        bucket = 'upcoming';
        nextDayKey = record.nextReviewDayKey;
      }

      const nextReviewDateLabel =
        bucket === 'today'
          ? 'امروز'
          : bucket === 'new'
          ? 'آماده اولین مرور'
          : formatDayKeyPersian(nextDayKey);

      const item: StickyPlanItem = {
        key,
        file,
        fileName: cleanFileName,
        categoryName: cat?.name,
        categoryColor: cat?.color,
        sticky,
        pageNumber: sticky.pageNumber || 1,
        title,
        previewText,
        color: sticky.color || '#fef08a',
        bucket,
        reviewStepNumber,
        nextReviewDateLabel,
        createdDateLabel: getStickyCreatedDateLabel(sticky),
        nextReviewDayKey: nextDayKey,
      };

      if (bucket === 'today') {
        todayDue.push(item);
      } else if (bucket === 'new') {
        newItems.push(item);
      } else if (upcomingBuckets.has(nextDayKey)) {
        upcomingBuckets.get(nextDayKey)!.push(item);
      }
    }
  }

  const upcomingDays: UpcomingReviewDay[] = [];
  let upcomingTotalCount = 0;

  upcomingDayKeys.forEach((dayKey, idx) => {
    const items = upcomingBuckets.get(dayKey) || [];
    if (items.length > 0) {
      upcomingTotalCount += items.length;
      upcomingDays.push({
        dayKey,
        relativeLabel: getRelativeDayLabel(idx + 1),
        dateLabel: formatDayKeyPersian(dayKey),
        items,
      });
    }
  });

  return {
    totalNotesCount,
    todayDue,
    newItems,
    upcomingDays,
    upcomingTotalCount,
    completedCount,
  };
}
