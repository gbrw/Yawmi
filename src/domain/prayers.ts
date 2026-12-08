import { addDays, isFriday } from "./dates";
import {
  prayerTimes,
  type FridayChoice,
  type PrayerSettings,
  type PrayerTargets,
} from "./prayer-times";

export const slots = [
  "fajr-sunnah",
  "fajr",
  "duha",
  "dhuhr-before-first",
  "dhuhr-before-second",
  "friday-before",
  "midday",
  "dhuhr-after",
  "friday-after",
  "asr",
  "maghrib",
  "maghrib-sunnah",
  "isha",
  "isha-sunnah",
  "witr",
] as const;

export type PrayerSlot = (typeof slots)[number];
export type PrayerGroup = "obligatory" | "sunnah" | "duha" | "witr";
export type PrayerStatus =
  "completed" | "partial" | "missed" | "exempt" | "postponed";
export interface PrayerItem {
  slot: PrayerSlot;
  name: string;
  group: PrayerGroup;
  target: number;
  at: number | null;
  until: number | null;
}

export interface PrayerRecord {
  day: string;
  slot: PrayerSlot;
  status: PrayerStatus;
  target: number;
  actual: number | null;
  performedAt: number | null;
  updatedAt: number;
  notes: string;
}

export interface PrayerEntry {
  status: PrayerStatus | "unrecorded";
  actual: number | null;
  performedAt: number | null;
  notes: string;
}

export function prayerPlan(
  day: string,
  settings: PrayerSettings,
  targets: PrayerTargets,
  choice: FridayChoice,
  includeTimes = true,
): PrayerItem[] {
  const times = includeTimes ? prayerTimes(day, settings, choice) : undefined;
  const next = includeTimes
    ? prayerTimes(addDays(day, 1), settings, "dhuhr")
    : undefined;
  const friday = isFriday(day);
  const jumuah = friday && choice === "jumuah";
  const minute = 60_000;
  const item = (
    slot: PrayerSlot,
    name: string,
    group: PrayerGroup,
    target: number,
    at?: number,
    until?: number,
  ): PrayerItem => ({
    slot,
    name,
    group,
    target,
    at: at ?? null,
    until: until ?? null,
  });
  const sunnah = (slot: PrayerSlot, name: string, at?: number, target = 2) =>
    item(slot, name, "sunnah", target, at);

  return [
    sunnah("fajr-sunnah", "سنة الفجر", times?.fajr),
    item("fajr", "فرض الفجر", "obligatory", 2, times?.fajr),
    item(
      "duha",
      "صلاة الضحى",
      "duha",
      targets.duha,
      times && times.sunrise + settings.duhaAfterSunrise * minute,
      times && times.dhuhr - settings.duhaBeforeDhuhr * minute,
    ),
    ...(!friday
      ? [
          sunnah(
            "dhuhr-before-first",
            "سنة الظهر القبلية الأولى",
            times?.dhuhr,
          ),
          sunnah(
            "dhuhr-before-second",
            "سنة الظهر القبلية الثانية",
            times?.dhuhr,
          ),
        ]
      : []),
    ...(jumuah && targets.fridayBefore
      ? [
          sunnah(
            "friday-before",
            "نافلة قبل الجمعة",
            times?.midday,
            targets.fridayBefore,
          ),
        ]
      : []),
    item(
      "midday",
      jumuah ? "صلاة الجمعة" : "فرض الظهر",
      "obligatory",
      jumuah ? 2 : 4,
      times?.midday,
    ),
    ...(!friday
      ? [sunnah("dhuhr-after", "سنة الظهر البعدية", times?.dhuhr)]
      : []),
    ...(jumuah && targets.fridayAfter
      ? [
          sunnah(
            "friday-after",
            "سنة الجمعة البعدية",
            times?.midday,
            targets.fridayAfter,
          ),
        ]
      : []),
    item("asr", "فرض العصر", "obligatory", 4, times?.asr),
    item("maghrib", "فرض المغرب", "obligatory", 3, times?.maghrib),
    sunnah("maghrib-sunnah", "سنة المغرب", times?.maghrib),
    item("isha", "فرض العشاء", "obligatory", 4, times?.isha),
    sunnah("isha-sunnah", "سنة العشاء", times?.isha),
    item("witr", "الشفع والوتر", "witr", targets.witr, times?.isha, next?.fajr),
  ];
}

export function prayerProgress(
  items: PrayerItem[],
  records: PrayerRecord[],
  required: boolean,
) {
  const group = items.filter(
    (item) => (item.group === "obligatory") === required,
  );
  const eligible = group.filter(
    (item) =>
      !records.some(
        (record) => record.slot === item.slot && record.status === "exempt",
      ),
  );
  return {
    completed: eligible.filter((item) =>
      records.some(
        (record) => record.slot === item.slot && record.status === "completed",
      ),
    ).length,
    total: eligible.length,
  };
}
