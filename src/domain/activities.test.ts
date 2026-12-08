import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  adjustedHijri,
  defaultPlanner,
  occurrence,
  occurs,
  prohibitedFast,
  type ActivityVersion,
} from "./activities";
import { ActivityRepository } from "./activity-repository";
import { addDays, localInstant } from "./dates";
import { deeds, newActivity } from "./deed-library";
import { defaultDevotion } from "./devotion-schedule";
import { YawmiDatabase } from "./preferences";
import { defaultPrayerSettings, prayerTimes } from "./prayer-times";

const start = "2026-12-06";
const today = "2026-12-07";
const tomorrow = "2026-12-08";
const now = localInstant(today, 12 * 60);
const nextNow = localInstant(tomorrow, 12 * 60);
let db: YawmiDatabase;
let repo: ActivityRepository;

beforeEach(() => {
  db = new YawmiDatabase("activity-test");
  repo = new ActivityRepository(db);
});
afterEach(async () => {
  await db.delete();
});

const context = {
  planner: defaultPlanner,
  devotion: defaultDevotion,
  prayer: defaultPrayerSettings,
  friday: {},
};

describe("activity recurrence and scheduling", () => {
  it("supports one-off, daily, selected weekdays, monthly days and intervals", () => {
    expect(occurs({ type: "once" }, start, start, 0)).toBe(true);
    expect(occurs({ type: "once" }, start, today, 0)).toBe(false);
    expect(occurs({ type: "daily" }, start, today, 0)).toBe(true);
    expect(occurs({ type: "weekly", days: [1, 4] }, start, today, 0)).toBe(
      true,
    );
    expect(occurs({ type: "weekly", days: [1, 4] }, start, tomorrow, 0)).toBe(
      false,
    );
    expect(
      occurs({ type: "monthly", days: [31] }, start, "2026-12-31", 0),
    ).toBe(true);
    expect(
      occurs({ type: "monthly", days: [31] }, start, "2027-02-28", 0),
    ).toBe(false);
    expect(occurs({ type: "interval", interval: 2 }, start, tomorrow, 0)).toBe(
      true,
    );
  });

  it("interprets adjusted Hijri dates across Gregorian midnight and blocks Eid and Tashriq", () => {
    const search = (month: number, day: number) => {
      for (
        let cursor = "2026-01-01";
        cursor < "2027-01-01";
        cursor = addDays(cursor, 1)
      ) {
        const value = adjustedHijri(cursor, 0);
        if (value.month === month && value.day === day) return cursor;
      }
      throw new Error("Date absent");
    };
    const fitr = search(10, 1);
    expect(prohibitedFast(fitr, 0)).toBe(true);
    expect(prohibitedFast(addDays(fitr, -1), 1)).toBe(true);
    expect(prohibitedFast(addDays(fitr, 1), 0)).toBe(false);
    const ramadan = search(9, 14);
    const fasting: ActivityVersion = {
      ...newActivity("deed", ramadan),
      id: "fast",
      effectiveDay: ramadan,
      templateId: null,
      lifecycle: "active",
      name: "صيام",
      fasting: true,
    };
    expect(occurrence(fasting, ramadan, context)).toMatchObject({
      state: "notApplicable",
      reason: "ramadanFast",
    });
    const adha = search(12, 10);
    for (let i = 0; i < 4; i++)
      expect(prohibitedFast(addDays(adha, i), 0)).toBe(true);
    expect(prohibitedFast(addDays(adha, 4), 0)).toBe(false);
    expect(
      occurs(
        { type: "hijri", days: [13, 14, 15] },
        "2026-01-01",
        addDays(adha, 2),
        1,
      ),
    ).toBe(true);
  });

  it("resolves prayer offsets, flexible overnight windows and reminders against current anchors", () => {
    const version: ActivityVersion = {
      ...newActivity("deed", today),
      id: "qiyam",
      effectiveDay: today,
      templateId: null,
      lifecycle: "active",
      name: "قيام الليل",
      start: { type: "isha", offset: 10 },
      end: { type: "fajr", offset: -15 },
      reminder: { enabled: true, offset: 5 },
    };
    const row = occurrence(version, today, context);
    expect(row.at).toBe(
      prayerTimes(today, context.prayer, "dhuhr")!.isha + 600_000,
    );
    expect(row.until).toBe(
      prayerTimes(tomorrow, context.prayer, "dhuhr")!.fajr - 900_000,
    );
    expect(row.reminderAt).toBe(row.at! - 300_000);
    const fallbackDay = "2028-02-29";
    expect(occurrence(version, fallbackDay, context)).toMatchObject({
      at: null,
      reason: "unknownTime",
      reminderAt: null,
    });
  });
});

describe("local planner history", () => {
  it("migrates v3 data and creates no optional deeds automatically", async () => {
    const previous = new Dexie(db.name);
    previous
      .version(3)
      .stores({ quranDays: "day", azkarDays: "[day+group], day" });
    await previous.table("quranDays").put({ day: today, minutes: 7 });
    previous.close();
    expect((await repo.plan(today)).days[0]?.items).toEqual([]);
    expect(await db.quranDays.get(today)).toMatchObject({ minutes: 7 });
    expect(db.verno).toBe(7);
  });

  it("keeps earlier targets, actual timestamps and checklists while editing, pausing and archiving", async () => {
    const draft = {
      ...newActivity("habit", start),
      name: "قراءة",
      unit: "صفحة",
      target: 2,
      checklist: [{ id: "mark", label: "وضع علامة" }],
    };
    const id = await repo.saveDefinition(draft, { now });
    const full = {
      status: "completed",
      actual: 2,
      checked: ["mark"],
      performedAt: now,
      notes: "أنجزت",
    } as const;
    await expect(
      repo.saveEntry(id, today, today, { ...full, checked: [] }, now),
    ).rejects.toThrow();
    await repo.saveEntry(id, today, today, { ...full, checked: ["mark"] }, now);
    await repo.saveDefinition({ ...draft, target: 5 }, { id, now: nextNow });
    await repo.lifecycle(id, "paused", nextNow);
    const plan = await repo.plan(start, tomorrow);
    expect(plan.days[0]?.items[0]?.definition.target).toBe(2);
    expect(plan.days[1]?.items[0]).toMatchObject({
      state: "completed",
      record: { actual: 2, performedAt: now, snapshot: { target: 2 } },
    });
    expect(plan.days[2]?.items[0]).toMatchObject({
      state: "paused",
      definition: { target: 5 },
    });
    await repo.lifecycle(id, "active", nextNow);
    expect((await repo.plan(tomorrow)).days[0]?.items[0]?.state).toBe(
      "unrecorded",
    );
    await repo.lifecycle(id, "archived", nextNow);
    expect((await repo.plan(tomorrow)).days[0]?.items).toEqual([]);
    expect((await repo.plan(today)).days[0]?.items[0]?.state).toBe("completed");
  });

  it("preserves one identity and distinct postponement source across a move", async () => {
    const id = await repo.saveDefinition(
      { ...newActivity("task", today), name: "مذاكرة" },
      { now },
    );
    await repo.move(
      id,
      today,
      today,
      tomorrow,
      { type: "fixed", minute: 650 },
      now,
    );
    expect((await repo.plan(today)).days[0]?.items[0]).toMatchObject({
      state: "moved",
    });
    expect((await repo.plan(tomorrow)).days[0]?.items[0]).toMatchObject({
      day: today,
      displayDay: tomorrow,
      at: localInstant(tomorrow, 650),
    });
    await repo.saveEntry(
      id,
      today,
      tomorrow,
      {
        status: "completed",
        actual: 1,
        checked: [],
        performedAt: nextNow,
        notes: "",
      },
      nextNow,
    );
    expect(await db.activityRecords.count()).toBe(1);
    expect((await repo.plan(tomorrow)).days[0]?.items[0]?.state).toBe(
      "completed",
    );
    const repeat = await repo.saveDefinition(
      { ...newActivity("habit", today), name: "مشي" },
      { now },
    );
    await expect(
      repo.move(repeat, today, today, tomorrow, null, now),
    ).rejects.toThrow();
  });

  it("deduplicates competing optional fasts and versions Hijri adjustments", async () => {
    const template = deeds.find((item) => item.id === "fast-week")!;
    const draft = {
      ...newActivity("deed", start),
      ...template.details,
      name: template.name,
    };
    await repo.saveDefinition(draft, { now, templateId: template.id });
    await expect(
      repo.saveDefinition(draft, { now, templateId: template.id }),
    ).rejects.toThrow();
    await repo.saveDefinition(
      { ...draft, name: "صيام إضافي", order: 10 },
      { now },
    );
    const items = (await repo.plan(today)).days[0]!.items;
    expect(items.filter((item) => item.state === "unrecorded")).toHaveLength(1);
    expect(items.find((item) => item.state === "notApplicable")?.reason).toBe(
      "duplicateFast",
    );
    const oldHijri = adjustedHijri(today, 0).day;
    await repo.saveDefinition(
      {
        ...newActivity("deed", today),
        name: "عمل هجري",
        recurrence: { type: "hijri", days: [oldHijri] },
      },
      { now },
    );
    await repo.saveSettings({ ...defaultPlanner, hijriAdjustment: 1 }, nextNow);
    expect(
      (await repo.plan(today)).days[0]!.items.some(
        (item) => item.definition.name === "عمل هجري",
      ),
    ).toBe(true);
    expect((await repo.settings()).hijriAdjustment).toBe(1);
  });
});
