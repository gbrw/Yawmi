import {
  addDays,
  baghdadDate,
  isCivilDay,
  localInstant,
  timeZone,
} from "./dates";
import {
  events,
  prayerTimes,
  type FridayChoice,
  type PrayerSettings,
} from "./prayer-times";
import type { DevotionPreferences } from "./devotion-schedule";

export const kinds = { task: "مهمة", habit: "عادة", deed: "عمل صالح" } as const;
export type Kind = keyof typeof kinds;
export const categoryOptions = ["شخصي", "عمل", "تعلّم", "صحة"];
export const calendarAnchors = ["wake", "bedtime"] as const;
export type Anchor =
  | { type: "fixed"; minute: number }
  | {
      type: (typeof calendarAnchors)[number] | (typeof events)[number];
      offset: number;
    };
export type Recurrence =
  | { type: "once" | "daily" }
  | { type: "weekly"; days: number[] }
  | { type: "monthly" | "hijri"; days: number[] }
  | { type: "interval"; interval: number };
export type Completion =
  "completed" | "partial" | "missed" | "exempt" | "postponed";
export type ActivityState =
  Completion | "unrecorded" | "paused" | "notApplicable" | "moved";
export const statusNames: Record<ActivityState, string> = {
  completed: "تمّ",
  partial: "تمّ جزئيًا",
  missed: "فات",
  exempt: "معفى",
  postponed: "مؤجّل",
  paused: "متوقف",
  notApplicable: "غير منطبق",
  unrecorded: "غير مسجّل",
  moved: "أُعيدت الجدولة",
};

export interface ChecklistItem {
  id: string;
  label: string;
}
export interface ActivityDraft {
  kind: Kind;
  name: string;
  category: string;
  description: string;
  notes: string;
  unit: string;
  target: number;
  minimum: number;
  priority: 0 | 1 | 2;
  order: number;
  duration: number;
  checklist: ChecklistItem[];
  recurrence: Recurrence;
  startDay: string;
  start: Anchor | null;
  end: Anchor | null;
  reminder: { enabled: boolean; offset: number; atTime?: boolean | undefined };
  fasting: boolean;
}
export interface ActivityVersion extends ActivityDraft {
  id: string;
  effectiveDay: string;
  lifecycle: "active" | "paused" | "archived";
  templateId: string | null;
}
export interface ActivityDefinition {
  id: string;
  currentSince: string;
  templateId: string | null;
}
export interface ActivityRecord {
  id: string;
  activityId: string;
  day: string;
  displayDay: string;
  override: Anchor | null;
  status: Completion | null;
  actual: number | null;
  checked: string[];
  notes: string;
  performedAt: number | null;
  updatedAt: number;
  snapshot: ActivityVersion;
}
export interface Occurrence {
  id: string;
  day: string;
  displayDay: string;
  definition: ActivityVersion;
  at: number | null;
  until: number | null;
  reminderAt: number | null;
  state: ActivityState;
  reason:
    | "fastDate"
    | "ramadanFast"
    | "duplicateFast"
    | "unknownTime"
    | "invalidWindow"
    | null;
  record?: ActivityRecord;
}
export interface PlannerSettings {
  id: "planner";
  wake: number;
  quran: number;
  hijriAdjustment: number;
}
export const defaultPlanner: PlannerSettings = {
  id: "planner",
  wake: 6 * 60 + 30,
  quran: 20 * 60,
  hijriAdjustment: 0,
};

export interface SchedulingContext {
  prayer: PrayerSettings;
  devotion: DevotionPreferences;
  planner: PlannerSettings;
  friday: Record<string, FridayChoice>;
}
export function occurrenceId(id: string, day: string) {
  return `${id}:${day}`;
}
export function weekdayNumber(day: string) {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

const hijriNumeric = new Intl.DateTimeFormat(
  "en-u-ca-islamic-umalqura-nu-latn",
  {
    timeZone,
    month: "numeric",
    day: "numeric",
  },
);
export function adjustedHijri(day: string, adjustment: number) {
  const civilDay = addDays(day, adjustment);
  const date = new Date(`${civilDay}T12:00:00Z`);
  const parts = hijriNumeric.formatToParts(date);
  return {
    day: Number(parts.find((part) => part.type === "day")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    label: baghdadDate(date).hijri,
  };
}
function prohibitedHijriFast(hijri: { month: number; day: number }) {
  return (
    (hijri.month === 10 && hijri.day === 1) ||
    (hijri.month === 12 && hijri.day >= 10 && hijri.day <= 13)
  );
}

export function prohibitedFast(day: string, adjustment: number) {
  return prohibitedHijriFast(adjustedHijri(day, adjustment));
}

export function occurs(
  rule: Recurrence,
  start: string,
  day: string,
  adjustment: number,
) {
  if (day < start) return false;
  switch (rule.type) {
    case "once":
      return day === start;
    case "daily":
      return true;
    case "weekly":
      return rule.days.includes(weekdayNumber(day));
    case "monthly":
      return rule.days.includes(Number(day.slice(8)));
    case "hijri":
      return rule.days.includes(adjustedHijri(day, adjustment).day);
    case "interval":
      return (
        ((Date.parse(day) - Date.parse(start)) / 86_400_000) % rule.interval ===
        0
      );
  }
}

function anchorTime(
  anchor: Anchor,
  day: string,
  context: SchedulingContext,
): number | null {
  if (anchor.type === "fixed") return localInstant(day, anchor.minute);
  if (anchor.type === "wake")
    return localInstant(day, context.planner.wake + anchor.offset);
  if (anchor.type === "bedtime")
    return localInstant(day, context.devotion.bedtimeMinute + anchor.offset);
  const times = prayerTimes(
    day,
    context.prayer,
    context.friday[day] ?? "dhuhr",
  );
  if (!times) return null;
  return (
    (anchor.type === "dhuhr" ? times.midday : times[anchor.type]) +
    anchor.offset * 60_000
  );
}

export function occurrence(
  version: ActivityVersion,
  day: string,
  context: SchedulingContext,
  record?: ActivityRecord,
  source = false,
  includeTimes = true,
): Occurrence {
  const displayDay = source ? day : (record?.displayDay ?? day);
  const schedule =
    record?.override && !source ? record.override : version.start;
  const start = version.fasting
    ? ({ type: "fajr", offset: 0 } as const)
    : schedule;
  const end = version.fasting
    ? ({ type: "maghrib", offset: 0 } as const)
    : record?.override && !source
      ? null
      : version.end;
  const at =
    includeTimes && start ? anchorTime(start, displayDay, context) : null;
  let until = includeTimes && end ? anchorTime(end, displayDay, context) : null;
  if (at !== null && until !== null && until < at && end)
    until = anchorTime(end, addDays(displayDay, 1), context);
  const fastingDate = version.fasting
    ? adjustedHijri(displayDay, context.planner.hijriAdjustment)
    : null;
  const restriction =
    fastingDate?.month === 9
      ? "ramadanFast"
      : fastingDate && prohibitedHijriFast(fastingDate)
        ? "fastDate"
        : null;
  const reason =
    restriction ??
    (at !== null && until !== null && (until <= at || until - at > 86_400_000)
      ? "invalidWindow"
      : includeTimes && ((start && at === null) || (end && until === null))
        ? "unknownTime"
        : null);
  const state = source
    ? "moved"
    : (record?.status ??
      (version.lifecycle === "paused"
        ? "paused"
        : restriction
          ? "notApplicable"
          : "unrecorded"));
  return {
    id: occurrenceId(version.id, day),
    definition: version,
    day,
    displayDay,
    at,
    until,
    reason,
    state,
    ...(record ? { record } : {}),
    reminderAt:
      reason ||
      state !== "unrecorded" ||
      !version.reminder.enabled ||
      at === null
        ? null
        : at - version.reminder.offset * 60_000,
  };
}

export function prioritizeFasts(rows: Occurrence[]) {
  const fasting = rows.filter(
    (row) =>
      row.definition.fasting &&
      row.state !== "moved" &&
      row.state !== "paused" &&
      row.state !== "exempt" &&
      row.reason !== "fastDate" &&
      row.reason !== "ramadanFast",
  );
  fasting.sort(
    (a, b) =>
      Number(Boolean(b.record?.status)) - Number(Boolean(a.record?.status)) ||
      a.definition.order - b.definition.order ||
      a.id.localeCompare(b.id),
  );
  const scheduled = new Set(
    fasting
      .slice(1)
      .filter((row) => !row.record?.status)
      .map((row) => row.id),
  );
  return rows.map((row) =>
    scheduled.has(row.id)
      ? {
          ...row,
          state: "notApplicable" as const,
          reason: "duplicateFast" as const,
          reminderAt: null,
        }
      : row,
  );
}

export function sortActivities(rows: Occurrence[]) {
  return [...rows].sort(
    (a, b) =>
      (a.at ?? Infinity) - (b.at ?? Infinity) ||
      a.definition.order - b.definition.order ||
      b.definition.priority - a.definition.priority ||
      a.id.localeCompare(b.id),
  );
}

export function intIn(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}
export function validAnchor(anchor: Anchor | null): boolean {
  if (!anchor) return true;
  if (anchor.type === "fixed") return intIn(anchor.minute, 0, 1439);
  return (
    ([...events, ...calendarAnchors] as string[]).includes(anchor.type) &&
    intIn(anchor.offset, -720, 720)
  );
}
export function validDraft(draft: ActivityDraft) {
  const { recurrence: rule, checklist } = draft;
  const recurrence =
    rule.type === "once" ||
    rule.type === "daily" ||
    (rule.type === "interval" && intIn(rule.interval, 1, 365)) ||
    ("days" in rule &&
      rule.days.length > 0 &&
      rule.days.every((day) =>
        rule.type === "weekly"
          ? intIn(day, 0, 6)
          : intIn(day, 1, rule.type === "hijri" ? 30 : 31),
      ));
  return (
    Object.hasOwn(kinds, draft.kind) &&
    !!draft.name.trim() &&
    draft.name.length <= 100 &&
    !!draft.category.trim() &&
    draft.category.length <= 40 &&
    draft.description.length <= 1000 &&
    draft.notes.length <= 1000 &&
    !!draft.unit.trim() &&
    draft.unit.length <= 32 &&
    Number.isFinite(draft.target) &&
    draft.target > 0 &&
    draft.target <= 10000 &&
    Number.isFinite(draft.minimum) &&
    draft.minimum >= 0 &&
    draft.minimum <= draft.target &&
    intIn(draft.priority, 0, 2) &&
    intIn(draft.order, -999, 999) &&
    intIn(draft.duration, 0, 1440) &&
    isCivilDay(draft.startDay) &&
    recurrence &&
    validAnchor(draft.start) &&
    validAnchor(draft.end) &&
    (!draft.end || !!draft.start) &&
    checklist.length <= 30 &&
    new Set(checklist.map((item) => item.id)).size === checklist.length &&
    checklist.every(
      (item) => !!item.id && !!item.label.trim() && item.label.length <= 100,
    ) &&
    typeof draft.reminder.enabled === "boolean" &&
    (draft.reminder.atTime === undefined ||
      typeof draft.reminder.atTime === "boolean") &&
    intIn(draft.reminder.offset, 0, 1440) &&
    (!draft.fasting || draft.kind === "deed")
  );
}
