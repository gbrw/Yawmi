import type { ActivityVersion, Occurrence } from "./activities";
import { azkarGroups, azkarItems, azkarLabels, type AzkarDay } from "./azkar";
import type { Evidence, Series } from "./consistency";
import { addDays, baghdadDate, isFriday } from "./dates";
import {
  devotionChecked,
  fridayKahfChecked,
  type FridayRecord,
} from "./devotion-schedule";
import {
  defaultPrayerTargets,
  prayerTimes,
  type FridayChoice,
  type PrayerSettings,
  type PrayerTargets,
} from "./prayer-times";
import { prayerPlan, type PrayerRecord } from "./prayers";
import {
  alKahf,
  defaultReadingGoal,
  rangeCovered,
  readingAmount,
  readingUnits,
  type QuranDay,
  type ReadingGoal,
} from "./quran";

interface Dated {
  day: string;
}
function keyed<T extends Dated>(items: T[]) {
  return new Map(items.map((item) => [item.day, item]));
}
function grouped<T extends Dated>(items: T[]) {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const entries = result.get(item.day) ?? [];
    entries.push(item);
    result.set(item.day, entries);
  }
  return result;
}

export function minimumDay(days: string[]) {
  return days.reduce<string | undefined>(
    (earliest, day) => (!earliest || day < earliest ? day : earliest),
    undefined,
  );
}

interface History {
  today: string;
  now: number;
  includeToday?: boolean;
  prayerSettings: PrayerSettings;
  prayerTargets: (PrayerTargets & { effectiveDay: string })[];
  prayerRecords: PrayerRecord[];
  fridayChoices: { day: string; choice: FridayChoice }[];
  azkarRecords: AzkarDay[];
  quranRecords: QuranDay[];
  quranGoals: (ReadingGoal & { effectiveDay: string })[];
  fridayRecords: FridayRecord[];
  activityVersions: ActivityVersion[];
  activityDays: { day: string; items: Occurrence[] }[];
  yesterdayItems: Occurrence[];
}

const windowStart = (items: Dated[]) =>
  minimumDay(items.map((item) => item.day));

export function projectHistory(input: History) {
  const { today, now } = input;
  const yesterday = addDays(today, -1);
  const through = input.includeToday ? today : yesterday;
  const map = new Map<string, Series>();
  const append = (item: Omit<Series, "days">, evidence: Evidence) => {
    const existing = map.get(item.id);
    if (existing) existing.days.push(evidence);
    else map.set(item.id, { ...item, days: [evidence] });
  };

  const experiencedAzkar = input.azkarRecords.filter(
    (record) =>
      devotionChecked(record) ||
      Object.values(record.counts).some((value) => value > 0),
  );
  const prayerStart = windowStart(input.prayerRecords);
  const azkarStart = windowStart(experiencedAzkar);
  const quranStart = windowStart(input.quranRecords);
  const fridayStart = windowStart([
    ...input.fridayRecords,
    ...input.quranRecords.filter(
      (item) =>
        isFriday(item.day) &&
        item.coverage.some(
          ([start, end]) => start < alKahf.end && end > alKahf.start,
        ),
    ),
  ]);
  const first = minimumDay(
    [prayerStart, azkarStart, quranStart, fridayStart].filter(
      (date): date is string => !!date,
    ),
  );
  const prayers = grouped(input.prayerRecords);
  const choices = keyed(input.fridayChoices);
  const readings = keyed(input.quranRecords);
  const azkarDays = grouped(experiencedAzkar);
  const fridays = keyed(input.fridayRecords);
  const openWitr = prayerTimes(today, input.prayerSettings, "dhuhr")?.fajr;
  for (let day = first ?? today; day <= through; day = addDays(day, 1)) {
    const prayerTarget =
      input.prayerTargets.findLast((version) => version.effectiveDay <= day) ??
      defaultPrayerTargets;
    if (prayerStart && day >= prayerStart) {
      const records = prayers.get(day) ?? [];
      for (const slot of prayerPlan(
        day,
        input.prayerSettings,
        prayerTarget,
        choices.get(day)?.choice ?? "dhuhr",
        false,
      )) {
        const record = records.find((row) => row.slot === slot.slot);
        if (
          slot.slot === "witr" &&
          day === yesterday &&
          !record &&
          (openWitr === undefined || now < openWitr)
        )
          continue;
        append(
          {
            id: `prayer:${slot.slot}`,
            group: slot.group,
            title: slot.slot === "midday" ? "الظهر أو الجمعة" : slot.name,
          },
          {
            day,
            status: record?.status ?? "unrecorded",
            target: record?.target ?? slot.target,
            unit: "ركعة",
            ...(record?.actual != null ? { actual: record.actual } : {}),
          },
        );
      }
    }
    if (azkarStart && day >= azkarStart) {
      for (const group of azkarGroups) {
        const record = azkarDays.get(day)?.find((item) => item.group === group);
        const items = azkarItems(group, record?.sourceVersion);
        const actual =
          record &&
          items.reduce(
            (total, item) => total + (record.counts[item.id] ?? 0),
            0,
          );
        append(
          { id: `azkar:${group}`, group: "azkar", title: azkarLabels[group] },
          {
            day,
            status: record
              ? devotionChecked(record)
                ? "completed"
                : actual
                  ? "partial"
                  : "unrecorded"
              : "unrecorded",
            target: items.reduce((total, item) => total + item.count, 0),
            unit: "تكرار",
            ...(actual !== undefined ? { actual } : {}),
          },
        );
      }
    }
    const reading = readings.get(day);
    if (quranStart && day >= quranStart) {
      const goal =
        reading?.goal ??
        input.quranGoals.findLast((version) => version.effectiveDay <= day) ??
        defaultReadingGoal;
      append(
        { id: "quran", group: "quran", title: "ورد القرآن" },
        {
          day,
          status: reading
            ? devotionChecked(reading)
              ? "completed"
              : readingAmount(reading) > 0
                ? "partial"
                : "unrecorded"
            : "unrecorded",
          target: goal.target,
          unit: readingUnits[goal.unit],
          ...(reading ? { actual: readingAmount(reading) } : {}),
        },
      );
    }
    if (fridayStart && day >= fridayStart && isFriday(day)) {
      const record = fridays.get(day);
      const covered = (reading?.coverage ?? []).reduce(
        (sum, [start, end]) =>
          sum +
          Math.max(
            0,
            Math.min(end, alKahf.end) - Math.max(start, alKahf.start),
          ),
        0,
      );
      const kahf = fridayKahfChecked(
        record,
        rangeCovered(reading?.coverage ?? [], alKahf.start, alKahf.end),
      );
      append(
        { id: "friday:kahf", group: "friday", title: "قراءة سورة الكهف" },
        {
          day,
          status: kahf ? "completed" : covered ? "partial" : "unrecorded",
          target: alKahf.end - alKahf.start,
          unit: "آية",
          ...(covered ? { actual: covered } : {}),
        },
      );
      append(
        { id: "friday:dua", group: "friday", title: "دعاء الجمعة" },
        {
          day,
          status: record?.supplicationAt != null ? "completed" : "unrecorded",
        },
      );
    }
  }

  const yesterdayWindows = new Map(
    input.yesterdayItems.map((item) => [item.id, item]),
  );
  for (const date of input.activityDays) {
    for (const item of date.items) {
      if (item.day !== date.day) continue; // one recurring occurrence is credited to its original day
      const record = item.record;
      const moved = item.state === "moved";
      const prior =
        item.day === yesterday && !record?.status
          ? yesterdayWindows.get(item.id)
          : undefined;
      if (prior?.until != null && prior.until > now) continue;
      const status =
        item.state === "moved"
          ? record?.status && record.displayDay <= through
            ? record.status
            : "postponed"
          : item.state;
      append(
        {
          id: item.definition.id,
          title: item.definition.name,
          group: item.definition.kind,
        },
        {
          day: date.day,
          status,
          target: item.definition.target,
          unit: item.definition.unit,
          ...(record?.actual != null && status !== "postponed"
            ? { actual: record.actual }
            : {}),
          ...(moved ? { rescheduled: true } : {}),
        },
      );
    }
  }

  const alternate = (item: Series, effectiveDay: string | undefined) => {
    if (effectiveDay) item.changeDay = effectiveDay;
  };
  const resolve = <T extends { effectiveDay: string }>(
    versions: T[],
    select: (item: T) => string | number,
    initial: string | number,
  ) => {
    let previous = initial;
    let change: string | undefined;
    let pending = false;
    for (const version of versions) {
      const key = select(version);
      if (key === previous) continue;
      if (version.effectiveDay > today) {
        pending = true;
        continue;
      }
      change = version.effectiveDay;
      previous = key;
    }
    return { change, pending };
  };
  for (const slot of ["duha", "witr"] as const) {
    const item = map.get(`prayer:${slot}`);
    if (!item) continue;
    const { change, pending } = resolve(
      input.prayerTargets,
      (target) => target[slot],
      defaultPrayerTargets[slot],
    );
    item.target = (input.prayerTargets.findLast(
      (version) => version.effectiveDay <= today,
    ) ?? defaultPrayerTargets)[slot];
    item.pending = pending;
    alternate(item, change);
  }
  const quran = map.get("quran");
  if (quran) {
    const { change, pending } = resolve(
      input.quranGoals,
      (goal) => `${goal.unit}:${goal.target}`,
      `${defaultReadingGoal.unit}:${defaultReadingGoal.target}`,
    );
    const current =
      input.quranGoals.findLast((version) => version.effectiveDay <= today) ??
      defaultReadingGoal;
    quran.quranGoal = { unit: current.unit, target: current.target };
    quran.pending = pending;
    alternate(quran, change);
  }

  const versions = new Map<string, ActivityVersion[]>();
  for (const version of input.activityVersions) {
    const list = versions.get(version.id) ?? [];
    list.push(version);
    versions.set(version.id, list);
  }
  for (const [id, history] of versions) {
    const current = history.findLast(
      (version) => version.effectiveDay <= today,
    );
    if (!current) continue;
    const series = map.get(id) ?? {
      id,
      title: current.name,
      group: current.kind,
      days: [],
    };
    const { change, pending } = resolve(
      history,
      (version) =>
        JSON.stringify([version.unit, version.target, version.recurrence]),
      "",
    );
    series.title = current.name;
    series.activity = current;
    series.pending = pending;
    alternate(series, change);
    map.set(id, series);
  }

  const series = [...map.values()].sort(
    (a, b) => priority(a) - priority(b) || a.id.localeCompare(b.id),
  );
  // Build the required-prayer gate even when one of the five has never been recorded.
  const obligatoryDays = (
    ["fajr", "midday", "asr", "maghrib", "isha"] as const
  ).map(
    (slot) =>
      map.get(`prayer:${slot}`) ?? {
        id: `prayer:${slot}`,
        title: "",
        group: "obligatory" as const,
        days: [],
      },
  );
  return { series, obligatoryDays };
}

function priority(series: Series) {
  switch (series.group) {
    case "obligatory":
      return 0;
    case "duha":
      return 1;
    case "witr":
      return 2;
    case "quran":
      return 3;
    default:
      return 4;
  }
}

export function reviewDay(now: number) {
  return baghdadDate(new Date(now)).key;
}
