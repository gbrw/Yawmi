import * as v from "valibot";
import { personalCountLimit, validAzkarEntry } from "./azkar-library";
import { calendarAnchors, kinds, validDraft } from "./activities";
import { azkarItems, azkarGroups, azkarSource } from "./azkar";
import { milestoneDays } from "./consistency";
import { isCivilDay } from "./dates";
import { schemaVersion, textSizes, themes } from "./preferences";
import {
  duhaTargets,
  events,
  fridayTargets,
  timetableSource,
  validatePrayerSettings,
  witrTargets,
} from "./prayer-times";
import { slots } from "./prayers";
import { goalLimits, mergeRanges, readingUnits, verseCount } from "./quran";
import quranIndex from "../data/quran-index.json";

import { validPush } from "./push-preferences";

export const backupFormat = "yawmi-backup";
export const formatVersion = 1;
export const databaseVersion = schemaVersion;
export const backupByteLimit = 64 * 1024 * 1024;
export const dataRevisions = {
  prayer: timetableSource.sha256,
  azkar: azkarSource.version,
  quran: quranIndex.textSha256,
};
const rowLimit = 400_000;
const text = (max: number) => v.pipe(v.string(), v.maxLength(max));
const name = (max: number) =>
  v.pipe(
    v.string(),
    v.maxLength(max),
    v.check((value) => value.trim().length > 0),
  );
const numeric = (lower: number, upper: number) =>
  v.pipe(v.number(), v.minValue(lower), v.maxValue(upper));
const integer = (lower: number, upper: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(lower), v.maxValue(upper));
const day = v.pipe(v.string(), v.check(isCivilDay));
const time = integer(0, Date.UTC(10_000, 0, 1) - 1);
const timestamp = v.nullable(time);
const minute = integer(0, 1439);
const nonzero = v.pipe(
  numeric(0, 100_000),
  v.check((value) => value > 0),
);
const uuid = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i),
);
const identifier = name(300);
const note = text(1000);
const positivity = v.picklist([
  "completed",
  "partial",
  "missed",
  "exempt",
  "postponed",
]);
const range = v.pipe(
  v.tuple([integer(0, verseCount - 1), integer(1, verseCount)]),
  v.check(([a, b]) => a < b),
);
const coverage = v.pipe(
  v.array(range),
  v.maxLength(verseCount),
  v.check((value) => {
    const merged = mergeRanges(value);
    return (
      merged.length === value.length &&
      merged.every(
        ([start, end], i) => start === value[i]![0] && end === value[i]![1],
      )
    );
  }),
);
const rowset = <T extends v.GenericSchema>(schema: T) =>
  v.pipe(v.array(schema), v.maxLength(rowLimit));
const unit = v.picklist(
  Object.keys(readingUnits) as (keyof typeof readingUnits)[],
);
const goalEntries = { unit, target: integer(1, verseCount) };
const validGoal = (value: {
  unit: keyof typeof readingUnits;
  target: number;
}) => value.target <= goalLimits[value.unit];
const goal = v.pipe(
  v.strictObject(goalEntries),
  v.check((value) => validGoal(value)),
);
const anchors = v.variant("type", [
  v.strictObject({ type: v.literal("fixed"), minute }),
  v.strictObject({
    type: v.picklist([...events, ...calendarAnchors]),
    offset: integer(-720, 720),
  }),
]);
const dayNumbers = (min: number, max: number) =>
  v.pipe(
    v.array(integer(min, max)),
    v.minLength(1),
    v.maxLength(max - min + 1),
    v.check((value) => new Set(value).size === value.length),
  );
const recurrence = v.variant("type", [
  v.strictObject({ type: v.picklist(["once", "daily"]) }),
  v.strictObject({ type: v.literal("weekly"), days: dayNumbers(0, 6) }),
  v.strictObject({ type: v.literal("monthly"), days: dayNumbers(1, 31) }),
  v.strictObject({ type: v.literal("hijri"), days: dayNumbers(1, 30) }),
  v.strictObject({ type: v.literal("interval"), interval: integer(1, 365) }),
]);

const templateId = v.nullable(name(100));
const activityVersion = v.pipe(
  v.strictObject({
    id: uuid,
    effectiveDay: day,
    lifecycle: v.picklist(["active", "paused", "archived"]),
    templateId,
    kind: v.picklist(Object.keys(kinds) as (keyof typeof kinds)[]),
    name: name(100),
    category: name(40),
    description: note,
    notes: note,
    unit: name(32),
    target: nonzero,
    minimum: numeric(0, 10000),
    priority: v.picklist([0, 1, 2]),
    order: integer(-999, 999),
    duration: integer(0, 1440),
    checklist: v.pipe(
      v.array(v.strictObject({ id: uuid, label: name(100) })),
      v.maxLength(30),
    ),
    recurrence,
    startDay: day,
    start: v.nullable(anchors),
    end: v.nullable(anchors),
    reminder: v.strictObject({
      enabled: v.boolean(),
      offset: integer(0, 1440),
      atTime: v.optional(v.boolean()),
    }),
    fasting: v.boolean(),
  }),
  v.check((value) => validDraft(value)),
);

const schemas = {
  preferences: rowset(
    v.strictObject({
      id: v.literal("preferences"),
      theme: v.picklist(themes),
      textSize: v.picklist(textSizes),
    }),
  ),
  prayerSettings: rowset(
    v.pipe(
      v.strictObject({
        id: v.literal("prayers"),
        adjustments: v.strictObject({
          fajr: integer(-60, 60),
          sunrise: integer(-60, 60),
          dhuhr: integer(-60, 60),
          asr: integer(-60, 60),
          maghrib: integer(-60, 60),
          isha: integer(-60, 60),
        }),
        leapFallback: v.nullable(v.picklist(["02-28", "03-01"])),
        fridayMinute: v.nullable(minute),
        duhaAfterSunrise: integer(15, 180),
        duhaBeforeDhuhr: integer(10, 180),
      }),
      v.check((value) => validatePrayerSettings(value)),
    ),
  ),
  prayerTargets: rowset(
    v.strictObject({
      effectiveDay: day,
      duha: v.picklist(duhaTargets),
      witr: v.picklist(witrTargets),
      fridayBefore: v.picklist(fridayTargets),
      fridayAfter: v.picklist(fridayTargets),
    }),
  ),
  fridayChoices: rowset(
    v.strictObject({ day, choice: v.picklist(["dhuhr", "jumuah"]) }),
  ),
  prayerRecords: rowset(
    v.pipe(
      v.strictObject({
        day,
        slot: v.picklist(slots),
        status: positivity,
        target: integer(1, 8),
        actual: v.nullable(integer(1, 99)),
        performedAt: timestamp,
        updatedAt: time,
        notes: note,
      }),
      v.check((record) => {
        if (record.status === "completed" || record.status === "partial") {
          return (
            record.actual !== null &&
            record.performedAt !== null &&
            (record.status === "completed"
              ? record.actual >= record.target
              : record.actual < record.target)
          );
        }
        return record.actual === null && record.performedAt === null;
      }),
    ),
  ),
  azkarTallies: v.optional(
    rowset(
      v.pipe(
        v.strictObject({
          day,
          group: name(30),
          entry: integer(0, 126),
          count: integer(1, personalCountLimit),
        }),
        v.check(({ group, entry }) => validAzkarEntry(group, entry)),
      ),
    ),
    [],
  ),
  azkarDays: rowset(
    v.pipe(
      v.strictObject({
        day,
        group: v.picklist(azkarGroups),
        active: integer(0, 100),
        counts: v.record(name(100), integer(0, 100)),
        undo: v.pipe(v.array(name(100)), v.maxLength(20)),
        completedAt: timestamp,
        checked: v.optional(v.boolean()),
        sourceVersion: v.picklist([1, azkarSource.version]),
      }),
      v.check((record) => {
        const items = azkarItems(record.group, record.sourceVersion);
        return (
          record.active < items.length &&
          Object.entries(record.counts).every(([id, value]) =>
            items.some((item) => item.id === id && value <= item.count),
          ) &&
          record.undo.every((id) => items.some((item) => item.id === id)) &&
          (record.completedAt !== null) ===
            items.every((item) => record.counts[item.id] === item.count)
        );
      }),
    ),
  ),
  devotionPreferences: rowset(
    v.pipe(
      v.strictObject({
        id: v.literal("devotion"),
        azkarTextSize: v.picklist(["standard", "large", "extra"]),
        azkarHaptics: v.boolean(),
        bedtimeMinute: minute,
        fridayMorning: integer(0, 719),
        fridayOffsets: v.tuple([integer(1, 120), integer(1, 120)]),
        fridayEnabled: v.tuple([
          v.boolean(),
          v.boolean(),
          v.boolean(),
          v.boolean(),
        ]),
      }),
      v.check((value) => value.fridayOffsets[0] > value.fridayOffsets[1]),
    ),
  ),
  quranDays: rowset(
    v.strictObject({
      day,
      coverage,
      minutes: integer(0, 1440),
      goal,
      completedAt: timestamp,
      checked: v.optional(v.boolean()),
    }),
  ),
  quranGoals: rowset(
    v.pipe(
      v.strictObject({ ...goalEntries, effectiveDay: day }),
      v.check((value) => validGoal(value)),
    ),
  ),
  quranCursor: rowset(
    v.strictObject({
      id: v.literal("reader"),
      position: integer(0, verseCount - 1),
    }),
  ),
  quranBookmarks: rowset(
    v.strictObject({ position: integer(0, verseCount - 1), createdAt: time }),
  ),
  quranCycles: rowset(
    v.strictObject({
      id: integer(1, rowLimit),
      coverage,
      startedAt: time,
      completedAt: timestamp,
    }),
  ),
  quranSessions: rowset(
    v.pipe(
      v.strictObject({
        id: uuid,
        day,
        range: v.nullable(range),
        minutes: integer(0, 1440),
        recordedAt: time,
        cycleId: v.nullable(integer(1, rowLimit)),
      }),
      v.check((value) => !!value.range || value.minutes > 0),
    ),
  ),
  fridayDevotion: rowset(
    v.pipe(
      v.strictObject({
        day,
        kahfAt: timestamp,
        supplicationAt: timestamp,
        kahfChecked: v.optional(v.boolean()),
      }),
      v.check(
        (value) =>
          value.kahfAt !== null ||
          value.supplicationAt !== null ||
          value.kahfChecked !== undefined,
      ),
    ),
  ),
  activities: rowset(
    v.strictObject({ id: uuid, currentSince: day, templateId }),
  ),
  activityVersions: rowset(activityVersion),
  activityRecords: rowset(
    v.pipe(
      v.strictObject({
        id: identifier,
        activityId: uuid,
        day,
        displayDay: day,
        override: v.nullable(anchors),
        status: v.nullable(positivity),
        actual: v.nullable(numeric(0, 100_000)),
        checked: v.pipe(v.array(uuid), v.maxLength(30)),
        notes: note,
        performedAt: timestamp,
        updatedAt: time,
        snapshot: activityVersion,
      }),
      v.check((value) => {
        const checked = new Set(value.checked);
        if (
          checked.size !== value.checked.length ||
          value.checked.some(
            (id) => !value.snapshot.checklist.some((item) => item.id === id),
          )
        )
          return false;
        if (value.status === "completed" || value.status === "partial") {
          if (value.performedAt === null || value.actual === null) return false;
          const complete =
            value.actual >= value.snapshot.target &&
            checked.size === value.snapshot.checklist.length;
          return complete === (value.status === "completed");
        }
        return value.performedAt === null && value.actual === null;
      }),
    ),
  ),
  plannerSettings: rowset(
    v.strictObject({
      id: v.literal("planner"),
      wake: minute,
      quran: minute,
      hijriAdjustment: integer(-2, 2),
    }),
  ),
  hijriAdjustments: rowset(v.strictObject({ day, adjustment: integer(-2, 2) })),
  growthSettings: rowset(
    v.strictObject({
      id: v.literal("growth"),
      eligibleDays: integer(7, 60),
      percent: integer(70, 100),
      cooldownDays: integer(7, 90),
      capacity: v.picklist(["limited", "usual", "open"]),
      maxCommitments: integer(1, 30),
      motivation: v.boolean(),
      charityGrowth: v.boolean(),
      reviewDay: integer(0, 6),
      reviewMinute: minute,
    }),
  ),
  growthProfiles: rowset(
    v.strictObject({
      id: name(100),
      difficulty: v.picklist(["easy", "manageable", "difficult"]),
    }),
  ),
  recommendationHistory: rowset(
    v.strictObject({
      id: identifier,
      series: name(100),
      decision: v.picklist(["accept", "later", "maintain", "suppress"]),
      day,
      action: v.picklist([
        "keep",
        "prayer",
        "quran",
        "activity",
        "frequency",
        "activate",
      ]),
      effectiveDay: v.nullable(day),
      decidedAt: time,
    }),
  ),
  milestones: rowset(
    v.strictObject({
      id: identifier,
      series: name(100),
      title: name(100),
      length: v.picklist(milestoneDays),
      day,
    }),
  ),
  notificationPreferences: v.optional(
    rowset(
      v.pipe(
        v.strictObject({
          id: v.literal("push"),
          rules: v.record(
            name(100),
            v.strictObject({
              enabled: v.boolean(),
              atTime: v.boolean(),
              before: v.nullable(integer(1, 1440)),
            }),
          ),
          quiet: v.strictObject({
            enabled: v.boolean(),
            from: minute,
            to: minute,
            allowPrayers: v.boolean(),
          }),
        }),
        v.check((value) => validPush(value)),
      ),
    ),
    [],
  ),
  weeklyReviews: rowset(
    v.strictObject({ week: day, notes: text(5000), updatedAt: time }),
  ),
};

export const backupTables = Object.keys(schemas) as (keyof typeof schemas)[];
export const backupSchema = v.strictObject({
  format: v.literal(backupFormat),
  version: v.literal(formatVersion),
  databaseVersion: v.picklist([6, 7, databaseVersion]),
  appVersion: text(40),
  createdAt: time,
  sources: v.strictObject({
    prayer: v.literal(dataRevisions.prayer),
    azkar: v.picklist([1, dataRevisions.azkar]),
    quran: v.literal(dataRevisions.quran),
  }),
  data: v.strictObject(schemas),
});
export type Backup = v.InferOutput<typeof backupSchema>;
