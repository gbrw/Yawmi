import { ActivityRepository } from "./activity-repository";
import { azkarGroups } from "./azkar";
import { weekdayNumber } from "./activities";
import { defaultGrowth } from "./consistency";
import {
  addDays,
  baghdadDate,
  isFriday,
  localInstant,
  parseClock,
  timeInput,
} from "./dates";
import {
  devotionChecked,
  devotionTimes,
  fridayKahfChecked,
  fridaySchedule,
} from "./devotion-schedule";
import type { YawmiDatabase } from "./preferences";
import { prayerPlan } from "./prayers";
import { defaultPrayerTargets } from "./prayer-times";
import {
  defaultPush,
  defaultRule,
  devotionChannels,
  prayerChannels,
  type PushPreferences,
} from "./push-preferences";
import {
  digest,
  horizonDays,
  maxJobs,
  minuteMs,
  type PushJob,
} from "./push-protocol";
import { alKahf, rangeCovered } from "./quran";

export interface LocalReminder {
  key: string;
  due: number;
  route: string;
  title?: string | undefined;
  prayer: boolean;
}
export interface PlannedReminder extends PushJob {
  route: string;
  title?: string | undefined;
}

export function quietAllows(
  due: number,
  prayer: boolean,
  quiet: PushPreferences["quiet"],
) {
  if (!quiet.enabled || (prayer && quiet.allowPrayers)) return true;
  const minute = parseClock(timeInput(due));
  return quiet.from < quiet.to
    ? minute < quiet.from || minute >= quiet.to
    : minute >= quiet.to && minute < quiet.from;
}

export function selectReminders(
  items: LocalReminder[],
  prefs: PushPreferences,
  now: number,
) {
  const candidates = items
    .filter(
      (item) =>
        item.due >= now - minuteMs &&
        quietAllows(item.due, item.prayer, prefs.quiet),
    )
    .sort(
      (a, b) =>
        a.due - b.due ||
        Number(b.prayer) - Number(a.prayer) ||
        a.key.localeCompare(b.key),
    );
  const distinct = [
    ...new Map(
      candidates.map((item) => [`${item.key}:${item.due}`, item]),
    ).values(),
  ];
  const selected = [
    ...distinct.filter((item) => item.prayer),
    ...distinct.filter((item) => !item.prayer),
  ].slice(0, maxJobs);
  return {
    items: selected.sort((a, b) => a.due - b.due),
    clipped: distinct.length > selected.length,
  };
}

export async function compileReminders(items: LocalReminder[], salt: string) {
  return Promise.all(
    items.map(
      async ({ key, due, route, title }) =>
        ({
          id: await digest(`${salt}:${key}:${due}`),
          due,
          route,
          title,
        }) satisfies PlannedReminder,
    ),
  );
}

export async function pushPlan(db: YawmiDatabase, now = Date.now()) {
  const today = baghdadDate(new Date(now)).key;
  const first = addDays(today, -1);
  const last = addDays(today, horizonDays);
  const schedule = new ActivityRepository(db);
  const [
    preferences,
    plans,
    prayerRecords,
    targets,
    azkarDays,
    readings,
    fridays,
    review,
  ] = await Promise.all([
    db.notificationPreferences.get("push"),
    Promise.all(
      Array.from({ length: 3 }, (_, i) => {
        const start = addDays(first, i * 7);
        const end = addDays(start, 6);
        return schedule.plan(start, end > last ? last : end);
      }),
    ),
    db.prayerRecords.where("day").between(first, last, true, true).toArray(),
    db.prayerTargets.orderBy("effectiveDay").toArray(),
    db.azkarDays.where("day").between(first, last, true, true).toArray(),
    db.quranDays.where("day").between(first, last, true, true).toArray(),
    db.fridayDevotion.where("day").between(first, last, true, true).toArray(),
    db.growthSettings.get("growth"),
  ]);
  const prefs = preferences ?? defaultPush;
  const reminders: LocalReminder[] = [];
  const titles = new Map(
    [...prayerChannels, ...devotionChannels].map(({ key, label }) => [
      key,
      label,
    ]),
  );
  const fridayTitles = [
    "قراءة سورة الكهف",
    "دعاء الجمعة عند العصر",
    "تذكير دعاء الجمعة قبل المغرب",
    "تذكير أخير بدعاء الجمعة",
  ];
  for (const plan of plans) {
    const { prayer, devotion, planner, friday } = plan.context;
    for (const { day, items } of plan.days) {
      const add = (
        key: string,
        at: number,
        route: string,
        religious: boolean,
        title = titles.get(key),
      ) => {
        const due = Math.ceil(at / minuteMs) * minuteMs;
        if (due >= now - minuteMs && due < localInstant(last, 0))
          reminders.push({
            key: `${key}:${day}`,
            route,
            due,
            prayer: religious,
            title,
          });
      };
      const ruled = (
        key: string,
        at: number | null | undefined,
        route: string,
        religious = false,
      ) => {
        const rule = prefs.rules[key] ?? defaultRule;
        if (!rule.enabled || at == null) return;
        if (rule.atTime) add(key, at, route, religious);
        if (rule.before !== null)
          add(key, at - rule.before * minuteMs, route, religious);
      };
      const midday = friday[day] ?? "dhuhr";
      const prayerTargets =
        targets.findLast((item) => item.effectiveDay <= day) ??
        defaultPrayerTargets;
      for (const item of prayerPlan(day, prayer, prayerTargets, midday)) {
        if (
          prayerRecords.some(
            (entry) =>
              entry.day === day &&
              entry.slot === item.slot &&
              ["completed", "exempt"].includes(entry.status),
          )
        )
          continue;
        const slot =
          item.slot === "midday" && midday === "jumuah" ? "jumuah" : item.slot;
        ruled(`prayer:${slot}`, item.at, `#worship/${day}/${item.slot}`, true);
      }
      const times = devotionTimes(day, prayer, devotion);
      for (const group of azkarGroups) {
        if (
          !azkarDays.some(
            (row) =>
              row.day === day && row.group === group && devotionChecked(row),
          )
        )
          ruled(
            `azkar:${group}`,
            times[group],
            `#worship/azkar/${group}/${day}`,
          );
      }
      const reading = readings.find((row) => row.day === day);
      if (!devotionChecked(reading))
        ruled("quran", localInstant(day, planner.quran), "#worship/quran");
      if (isFriday(day)) {
        const recorded = fridays.find((row) => row.day === day);
        const kahf = fridayKahfChecked(
          recorded,
          rangeCovered(reading?.coverage ?? [], alKahf.start, alKahf.end),
        );
        fridaySchedule(day, prayer, devotion).reminders.forEach((item, i) => {
          if (
            item.enabled &&
            item.at != null &&
            (i === 0 ? !kahf : recorded?.supplicationAt == null)
          )
            add(
              `friday:${i}`,
              item.at,
              i === 0 ? "#worship/quran/kahf" : `#worship/friday/${day}`,
              false,
              fridayTitles[i],
            );
        });
      }
      const period = review ?? defaultGrowth;
      if (weekdayNumber(day) === period.reviewDay)
        ruled(
          "review",
          localInstant(day, period.reviewMinute),
          "#reports/review",
        );
      for (const item of items) {
        if (item.reminderAt === null) continue;
        const route =
          item.definition.kind === "deed"
            ? `#worship/deeds/${day}/${item.id}`
            : `#tasks/${day}/${item.id}`;
        add(item.id, item.reminderAt, route, false, item.definition.name);
        if (item.definition.reminder.atTime && item.at !== null)
          add(item.id, item.at, route, false, item.definition.name);
      }
    }
  }
  return selectReminders(reminders, prefs, now);
}
