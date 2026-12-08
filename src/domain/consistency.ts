import { addDays, localInstant } from "./dates";
import type { ActivityVersion } from "./activities";
import type { ReadingGoal } from "./quran";

export const groups = {
  obligatory: "الصلوات المفروضة",
  sunnah: "السنن",
  duha: "الضحى",
  witr: "الوتر",
  azkar: "الأذكار",
  quran: "القرآن",
  friday: "برنامج الجمعة",
  deed: "الأعمال الصالحة",
  task: "المهام",
  habit: "العادات",
} as const;
export type ReviewGroup = keyof typeof groups;
export type EvidenceStatus =
  | "completed"
  | "partial"
  | "missed"
  | "postponed"
  | "unrecorded"
  | "paused"
  | "exempt"
  | "notApplicable";
export interface Evidence {
  day: string;
  status: EvidenceStatus;
  actual?: number;
  target?: number;
  unit?: string;
  rescheduled?: boolean;
}
export interface Series {
  id: string;
  title: string;
  group: ReviewGroup;
  days: Evidence[];
  changeDay?: string;
  pending?: boolean;
  activity?: ActivityVersion;
  target?: number;
  quranGoal?: ReadingGoal;
}
export const evidenceNames: Record<EvidenceStatus, string> = {
  completed: "مكتمل",
  partial: "جزئي",
  missed: "فات صراحةً",
  postponed: "مؤجّل",
  unrecorded: "غير مسجّل",
  paused: "متوقّف",
  exempt: "معفى",
  notApplicable: "غير منطبق",
};
export const milestoneDays = [7, 14, 21, 30, 60, 90, 100, 365] as const;
export type MilestoneDays = (typeof milestoneDays)[number];
export interface Milestone {
  id: string;
  series: string;
  title: string;
  length: MilestoneDays;
  day: string;
}
export interface GrowthSettings {
  id: "growth";
  eligibleDays: number;
  percent: number;
  cooldownDays: number;
  capacity: "limited" | "usual" | "open";
  maxCommitments: number;
  motivation: boolean;
  charityGrowth: boolean;
  reviewDay: number;
  reviewMinute: number;
}
export const defaultGrowth: GrowthSettings = {
  id: "growth",
  eligibleDays: 14,
  percent: 90,
  cooldownDays: 14,
  capacity: "usual",
  maxCommitments: 8,
  motivation: true,
  charityGrowth: false,
  reviewDay: 0,
  reviewMinute: 19 * 60,
};
export type Difficulty = "easy" | "manageable" | "difficult";
export interface GrowthProfile {
  id: string;
  difficulty: Difficulty;
}
export type Decision = "accept" | "later" | "maintain" | "suppress";
export interface DecisionRecord {
  id: string;
  series: string;
  decision: Decision;
  day: string;
  action: ProposalAction["type"];
  effectiveDay: string | null;
  decidedAt: number;
}
export interface Reflection {
  week: string;
  notes: string;
  updatedAt: number;
}
export type ProposalAction =
  | { type: "keep" }
  | { type: "prayer"; field: "duha" | "witr"; target: number }
  | { type: "quran"; goal: ReadingGoal }
  | { type: "activity"; target: number }
  | { type: "frequency"; interval: number }
  | { type: "activate"; template: string };
export type Reason =
  "obligatory" | "growth" | "recovery" | "simplify" | "capacity" | "activation";
export interface Recommendation {
  id: string;
  series: string;
  title: string;
  action: ProposalAction;
  reason: Reason;
  evidence: Counts;
  window: number;
  direction: "grow" | "reduce" | "keep";
  basis?: string;
}

export function eligible(item: Evidence) {
  return (
    item.status !== "paused" &&
    item.status !== "exempt" &&
    item.status !== "notApplicable"
  );
}

export function counts(items: Evidence[]) {
  const result = {
    eligible: 0,
    completed: 0,
    partial: 0,
    missed: 0,
    postponed: 0,
    unrecorded: 0,
    measured: 0,
    totalRatio: 0,
  };
  for (const item of items) {
    if (!eligible(item)) continue;
    result.eligible++;
    result[
      item.status as
        "completed" | "partial" | "missed" | "postponed" | "unrecorded"
    ]++;
    if (item.rescheduled && item.status !== "postponed") result.postponed++;
    if (
      item.actual !== undefined &&
      item.target !== undefined &&
      item.target > 0
    ) {
      result.measured++;
      result.totalRatio += item.actual / item.target;
    }
  }
  return {
    eligible: result.eligible,
    completed: result.completed,
    partial: result.partial,
    missed: result.missed,
    postponed: result.postponed,
    unrecorded: result.unrecorded,
    achievement: result.measured ? result.totalRatio / result.measured : null,
    rate: result.eligible ? result.completed / result.eligible : null,
  };
}

export type Counts = ReturnType<typeof counts>;

export function analyze(series: Series) {
  const days = series.days.filter(eligible);
  const last = (size: number) => counts(days.slice(-size));
  const recent = last(7);
  const previous = counts(days.slice(-14, -7));
  let current = 0;
  let longest = 0;
  const achievements: Milestone[] = [];
  let recovering = false;
  for (const entry of days) {
    recovering = entry.status === "completed" && current === 0 && longest > 0;
    current = entry.status === "completed" ? current + 1 : 0;
    if (current <= longest) continue;
    longest = current;
    if (milestoneDays.includes(current as MilestoneDays))
      achievements.push({
        id: `${series.id}:${current}`,
        series: series.id,
        title: series.title,
        length: current as MilestoneDays,
        day: entry.day,
      });
  }
  return {
    recent,
    middle: last(14),
    long: last(30),
    lifetime: counts(days),
    current,
    longest,
    achievements,
    recovering,
    trend:
      previous.eligible === 7 && recent.eligible === 7
        ? (recent.rate ?? 0) - (previous.rate ?? 0)
        : null,
  };
}

export function weekBounds(day: string, anchor: number) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const start = addDays(day, -((weekday - anchor + 7) % 7));
  return { start, last: addDays(start, 6) };
}

export function reviewPeriod(today: string, selected: string, anchor: number) {
  const { start, last } = weekBounds(selected, anchor);
  const through = last < today ? last : addDays(today, -1);
  const elapsed = Math.max(
    0,
    Math.round((Date.parse(through) - Date.parse(start)) / 86_400_000) + 1,
  );
  return {
    start,
    last,
    through,
    elapsed,
    previousStart: addDays(start, -7),
    previousThrough: addDays(through, -7),
    complete: last < today,
  };
}

export function comparison(
  series: Series[],
  group: ReviewGroup,
  period: ReturnType<typeof reviewPeriod>,
) {
  const entries = series
    .filter((item) => item.group === group)
    .flatMap((item) => item.days);
  const within = (start: string, end: string) =>
    counts(entries.filter((item) => item.day >= start && item.day <= end));
  let previousStart: string | null = null;
  if (period.elapsed > 0) {
    const boundary = Date.parse(period.start);
    for (const entry of entries) {
      if (entry.day >= period.start || !eligible(entry)) continue;
      const weeksBack = Math.ceil(
        (boundary - Date.parse(entry.day)) / (7 * 86_400_000),
      );
      const start = addDays(period.start, -7 * weeksBack);
      if (
        entry.day <= addDays(start, period.elapsed - 1) &&
        (!previousStart || start > previousStart)
      ) {
        previousStart = start;
      }
    }
  }
  return {
    current: within(period.start, period.through),
    previous: previousStart
      ? within(previousStart, addDays(previousStart, period.elapsed - 1))
      : counts([]),
    previousStart,
  };
}

export function reviewDue(
  today: string,
  settings: GrowthSettings,
  now: number,
) {
  const { start } = weekBounds(today, settings.reviewDay);
  const ready = now >= localInstant(start, settings.reviewMinute);
  const reminderDay = ready ? addDays(start, 7) : start;
  return {
    reminderDay,
    reminderAt: localInstant(reminderDay, settings.reviewMinute),
    week: addDays(start, ready ? -7 : -14),
  };
}
