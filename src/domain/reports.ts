import {
  type ReviewGroup,
  type Series,
  counts,
  weekBounds,
} from "./consistency";
import { addDays } from "./dates";

export const reportPeriods = {
  day: "يومي",
  week: "أسبوعي",
  month: "شهري",
  year: "سنوي",
} as const;
export type ReportPeriod = keyof typeof reportPeriods;
export type DomainFilter = ReviewGroup | "all";

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
function civil(day: string) {
  return new Date(`${day}T12:00:00Z`);
}

export function periodBounds(
  day: string,
  period: ReportPeriod,
  weekDay: number,
) {
  if (period === "week") return weekBounds(day, weekDay);
  if (period === "day") return { start: day, last: day };
  const date = civil(day);
  date.setUTCDate(1);
  if (period === "year") date.setUTCMonth(0);
  const start = dateKey(date);
  date.setUTCMonth(date.getUTCMonth() + (period === "year" ? 12 : 1));
  return { start, last: addDays(dateKey(date), -1) };
}

export function stepPeriod(
  day: string,
  period: ReportPeriod,
  direction: -1 | 1,
  weekDay: number,
) {
  if (period === "day" || period === "week")
    return addDays(day, direction * (period === "week" ? 7 : 1));
  const date = civil(periodBounds(day, period, weekDay).start);
  date.setUTCMonth(
    date.getUTCMonth() + direction * (period === "year" ? 12 : 1),
  );
  return dateKey(date);
}

export function summarize(series: Series[], from: string, through: string) {
  const entries = series.flatMap((item) =>
    item.days.filter((entry) => entry.day >= from && entry.day <= through),
  );
  const excluded = { paused: 0, exempt: 0, notApplicable: 0 };
  for (const entry of entries) {
    if (
      entry.status === "paused" ||
      entry.status === "exempt" ||
      entry.status === "notApplicable"
    )
      excluded[entry.status]++;
  }
  return { ...counts(entries), excluded };
}

export function calendarPeriods(
  period: ReportPeriod,
  start: string,
  last: string,
) {
  const blocks = [];
  for (let day = start; day <= last;) {
    const end = period === "year" ? periodBounds(day, "month", 0).last : day;
    blocks.push({ start: day, last: end });
    day = addDays(end, 1);
  }
  return blocks;
}

export function trendPeriods(
  period: ReportPeriod,
  start: string,
  last: string,
) {
  if (period !== "month") return calendarPeriods(period, start, last);
  const blocks = [];
  for (let day = start; day <= last; day = addDays(day, 7)) {
    const end = addDays(day, 6);
    blocks.push({ start: day, last: end < last ? end : last });
  }
  return blocks;
}
