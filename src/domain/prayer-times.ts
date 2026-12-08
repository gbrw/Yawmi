import data from "../data/ramadi.json";
import { addDays, isCivilDay, isFriday, localInstant } from "./dates";

export const events = [
  "fajr",
  "sunrise",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
] as const;
export type Event = (typeof events)[number];
export const eventLabels: Record<Event, string> = {
  fajr: "الفجر",
  sunrise: "الشروق",
  dhuhr: "الظهر",
  asr: "العصر",
  maghrib: "المغرب",
  isha: "العشاء",
};
export type LeapFallback = "02-28" | "03-01" | null;
export type FridayChoice = "dhuhr" | "jumuah";

export interface PrayerSettings {
  adjustments: Record<Event, number>;
  leapFallback: LeapFallback;
  fridayMinute: number | null;
  duhaAfterSunrise: number;
  duhaBeforeDhuhr: number;
}

export const duhaTargets = [2, 4, 6, 8] as const;
export const witrTargets = [1, 3, 5, 7] as const;
export const fridayTargets = [0, 2, 4, 6, 8] as const;
export interface PrayerTargets {
  duha: (typeof duhaTargets)[number];
  witr: (typeof witrTargets)[number];
  fridayBefore: (typeof fridayTargets)[number];
  fridayAfter: (typeof fridayTargets)[number];
}

export const defaultPrayerSettings: PrayerSettings = {
  adjustments: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  leapFallback: null,
  fridayMinute: null,
  duhaAfterSunrise: 20,
  duhaBeforeDhuhr: 15,
};
export const defaultPrayerTargets: PrayerTargets = {
  duha: 2,
  witr: 3,
  fridayBefore: 0,
  fridayAfter: 0,
};

const sourceDays: Record<string, readonly number[]> = data.days;
export const timetableSource = data.source;

export function sourceMinutes(day: string, fallback: LeapFallback) {
  if (!isCivilDay(day)) return undefined;
  const key = day.slice(5);
  return sourceDays[key === "02-29" ? (fallback ?? "") : key];
}

function minuteInRange(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function validatePrayerSettings(settings: PrayerSettings) {
  if (
    !events.every((event) =>
      minuteInRange(settings.adjustments[event], -60, 60),
    ) ||
    ![null, "02-28", "03-01"].includes(settings.leapFallback) ||
    !minuteInRange(settings.duhaAfterSunrise, 15, 180) ||
    !minuteInRange(settings.duhaBeforeDhuhr, 10, 180) ||
    (settings.fridayMinute !== null &&
      !minuteInRange(settings.fridayMinute, 0, 1439))
  )
    return false;

  return Object.values(sourceDays).every((row) => {
    const adjusted = Object.fromEntries(
      events.map((event, i) => [event, row[i]! + settings.adjustments[event]]),
    ) as Record<Event, number>;
    return (
      events.every((event, i) => {
        const previous = events[i - 1];
        return (
          minuteInRange(adjusted[event], 0, 1439) &&
          (!previous || adjusted[previous] < adjusted[event])
        );
      }) &&
      adjusted.sunrise + settings.duhaAfterSunrise <
        adjusted.dhuhr - settings.duhaBeforeDhuhr &&
      (settings.fridayMinute === null ||
        (settings.fridayMinute > adjusted.sunrise &&
          settings.fridayMinute < adjusted.asr))
    );
  });
}

export function prayerTimes(
  day: string,
  settings: PrayerSettings,
  friday: FridayChoice,
) {
  const row = sourceMinutes(day, settings.leapFallback);
  if (!row) return undefined;
  const times = Object.fromEntries(
    events.map((event, i) => [
      event,
      localInstant(day, row[i]! + settings.adjustments[event]),
    ]),
  ) as Record<Event, number>;
  const jumuah = isFriday(day) && friday === "jumuah";
  return {
    ...times,
    midday:
      jumuah && settings.fridayMinute !== null
        ? localInstant(day, settings.fridayMinute)
        : times.dhuhr,
    jumuah,
  };
}

export function nextPrayer(
  now: number,
  day: string,
  settings: PrayerSettings,
  todayFriday: FridayChoice,
) {
  const today = prayerTimes(day, settings, todayFriday);
  if (!today) return undefined;
  const upcoming = [
    { name: "الفجر", at: today.fajr },
    { name: today.jumuah ? "الجمعة" : "الظهر", at: today.midday },
    { name: "العصر", at: today.asr },
    { name: "المغرب", at: today.maghrib },
    { name: "العشاء", at: today.isha },
  ].find(({ at }) => at > now);
  if (upcoming) return upcoming;
  const tomorrow = prayerTimes(addDays(day, 1), settings, "dhuhr");
  return tomorrow && { name: "الفجر", at: tomorrow.fajr };
}
