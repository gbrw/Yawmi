import { addDays, isFriday, localInstant } from "./dates";
import { prayerTimes, type PrayerSettings } from "./prayer-times";

export interface DevotionPreferences {
  id: "devotion";
  azkarTextSize: "standard" | "large" | "extra";
  azkarHaptics: boolean;
  bedtimeMinute: number;
  fridayMorning: number;
  fridayOffsets: [number, number];
  fridayEnabled: [boolean, boolean, boolean, boolean];
}

export const defaultDevotion: DevotionPreferences = {
  id: "devotion",
  azkarTextSize: "standard",
  azkarHaptics: false,
  bedtimeMinute: 22 * 60 + 30,
  fridayMorning: 8 * 60,
  fridayOffsets: [60, 15],
  fridayEnabled: [true, true, true, true],
};

export interface FridayRecord {
  day: string;
  kahfAt: number | null;
  kahfChecked?: boolean | undefined;
  supplicationAt: number | null;
}

export function devotionChecked(record?: {
  checked?: boolean | undefined;
  completedAt: number | null;
}) {
  return record?.checked ?? record?.completedAt != null;
}

export function fridayKahfChecked(
  record: FridayRecord | undefined,
  fromReading: boolean,
) {
  return record?.kahfChecked ?? (record?.kahfAt != null || fromReading);
}

export function latestFriday(day: string) {
  let candidate = day;
  while (!isFriday(candidate)) candidate = addDays(candidate, -1);
  return candidate;
}

export function devotionTimes(
  day: string,
  prayer: PrayerSettings,
  preferences: DevotionPreferences,
) {
  const prayers = prayerTimes(day, prayer, "dhuhr");
  return {
    morning: prayers?.fajr,
    evening: prayers?.asr,
    bedtime: localInstant(day, preferences.bedtimeMinute - 10),
  };
}

export function fridaySchedule(
  day: string,
  prayer: PrayerSettings,
  preferences: DevotionPreferences,
) {
  const times = prayerTimes(day, prayer, "dhuhr");
  const beforeMaghrib = (offset: number) => {
    if (!times) return null;
    const at = times.maghrib - offset * 60_000;
    return at >= times.asr ? at : null;
  };
  return {
    asr: times?.asr,
    maghrib: times?.maghrib,
    reminders: [
      {
        title: "قراءة سورة الكهف صباحًا",
        at: localInstant(day, preferences.fridayMorning),
      },
      { title: "بداية وقت التذكير بالدعاء", at: times?.asr ?? null },
      {
        title: "التذكير الأول قبل المغرب",
        at: beforeMaghrib(preferences.fridayOffsets[0]),
      },
      {
        title: "التذكير الثاني قبل المغرب",
        at: beforeMaghrib(preferences.fridayOffsets[1]),
      },
    ].map((reminder, index) => ({
      ...reminder,
      enabled: preferences.fridayEnabled[index],
    })),
  };
}
