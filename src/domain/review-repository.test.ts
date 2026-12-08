import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActivityRepository } from "./activity-repository";
import { addDays, localInstant } from "./dates";
import { newActivity } from "./deed-library";
import { YawmiDatabase } from "./preferences";
import { PrayerRepository } from "./prayer-repository";
import type { PrayerRecord, PrayerSlot } from "./prayers";
import { ReviewRepository } from "./review-repository";

const today = "2026-12-07";
const now = localInstant(today, 12 * 60);
const tomorrow = addDays(today, 1);
let db: YawmiDatabase;
let repo: ReviewRepository;

beforeEach(() => {
  db = new YawmiDatabase("review-test");
  repo = new ReviewRepository(db);
});
afterEach(async () => {
  await db.delete();
});

async function seedPrayerHistory(includeDuha = true) {
  const slots: [PrayerSlot, number][] = [
    ["fajr", 2],
    ["midday", 4],
    ["asr", 4],
    ["maghrib", 3],
    ["isha", 4],
  ];
  if (includeDuha) slots.push(["duha", 2]);
  const records: PrayerRecord[] = [];
  for (let offset = -14; offset < 0; offset++) {
    const day = addDays(today, offset);
    for (const [slot, target] of slots)
      records.push({
        day,
        slot,
        target,
        actual: target,
        status: "completed",
        notes: "",
        updatedAt: localInstant(day, 1260),
        performedAt: localInstant(day, 1260),
      });
  }
  await db.prayerRecords.bulkPut(records);
}

describe("local weekly review and target decisions", () => {
  it("preserves earlier database data on migration and persists private weekly reflections", async () => {
    const previous = new Dexie(db.name);
    previous.version(4).stores({
      plannerSettings: "id",
      activityRecords: "id, day, displayDay, [activityId+displayDay]",
    });
    await previous
      .table("plannerSettings")
      .put({ id: "planner", wake: 390, quran: 1230, hijriAdjustment: 0 });
    previous.close();
    const empty = await repo.snapshot(now);
    expect(empty.series).toEqual([]);
    expect(empty.proposal).toBeNull();
    expect(db.verno).toBe(7);
    expect(await db.plannerSettings.get("planner")).toMatchObject({
      quran: 1230,
    });
    await repo.reflect("2026-12-06", "هدفي للأسبوع المقبل", now);
    expect((await repo.snapshot(now)).reflections[0]).toMatchObject({
      notes: "هدفي للأسبوع المقبل",
    });
  });

  it("accepts a prayer goal transactionally, applies it tomorrow, and retains historical targets and milestones", async () => {
    await seedPrayerHistory();
    const before = await repo.snapshot(now);
    const proposal = before.proposal!;
    expect(proposal).toMatchObject({
      series: "prayer:duha",
      action: { target: 4 },
    });
    await repo.rememberMilestones(before.notSaved);
    const [decision, duplicate] = await Promise.all([
      repo.decide(proposal.id, "accept", now),
      repo.decide(proposal.id, "accept", now),
    ]);
    expect(decision).toEqual(duplicate);
    expect(decision.effectiveDay).toBe(tomorrow);
    const prayer = new PrayerRepository(db);
    expect((await prayer.targets(today)).duha).toBe(2);
    expect((await prayer.targets(tomorrow)).duha).toBe(4);
    expect(
      (await prayer.day(addDays(today, -1))).records.find(
        (record) => record.slot === "duha",
      )?.target,
    ).toBe(2);
    const later = await repo.snapshot(localInstant(tomorrow, 720));
    expect(later.notSaved).toEqual([]);
    expect(later.milestones).toContainEqual(
      expect.objectContaining({ series: "prayer:duha", length: 14 }),
    );
    expect(await db.recommendationHistory.count()).toBe(1);
  });

  it("refuses stale decisions after a prerequisite changes", async () => {
    await seedPrayerHistory();
    const proposal = (await repo.snapshot(now)).proposal!;
    await repo.saveSettings({
      ...(await repo.settings()),
      capacity: "limited",
    });
    await expect(repo.decide(proposal.id, "accept", now)).rejects.toThrow();
    expect(await db.prayerTargets.count()).toBe(0);
    expect(await db.recommendationHistory.count()).toBe(0);
  });

  it("counts a moved occurrence once and does not treat paused or exempt repetitions as eligible", async () => {
    const activity = new ActivityRepository(db);
    const start = addDays(today, -6);
    const first = await activity.saveDefinition(
      { ...newActivity("task", start), name: "عمل" },
      { now: localInstant(start, 700) },
    );
    const destination = addDays(today, -3);
    await activity.move(
      first,
      start,
      start,
      destination,
      null,
      localInstant(start, 700),
    );
    await activity.saveEntry(
      first,
      start,
      destination,
      {
        status: "completed",
        actual: 1,
        notes: "",
        checked: [],
        performedAt: localInstant(destination, 700),
      },
      localInstant(destination, 700),
    );
    const habit = await activity.saveDefinition(
      { ...newActivity("habit", destination), name: "عادة" },
      { now: localInstant(destination, 700) },
    );
    await activity.saveEntry(
      habit,
      destination,
      destination,
      {
        status: "exempt",
        actual: null,
        notes: "",
        checked: [],
        performedAt: null,
      },
      localInstant(destination, 700),
    );
    await activity.lifecycle(
      habit,
      "paused",
      localInstant(addDays(today, -2), 700),
    );
    const record = await repo.snapshot(now);
    expect(record.series.find((item) => item.id === first)?.days).toEqual([
      expect.objectContaining({
        day: start,
        status: "completed",
        rescheduled: true,
      }),
    ]);
    expect(
      record.series
        .find((item) => item.id === habit)
        ?.days.map((item) => item.status),
    ).toEqual(["exempt", "paused", "paused"]);
  });
  it("preserves a pending learning goal while pausing its schedule from today", async () => {
    await seedPrayerHistory(false);
    const activity = new ActivityRepository(db);
    const start = addDays(today, -14);
    const learning = await activity.saveDefinition(
      {
        ...newActivity("deed", start),
        name: "طلب العلم",
        unit: "دقيقة",
        target: 10,
        minimum: 5,
      },
      { now: localInstant(start, 720), templateId: "learning" },
    );
    for (let i = -14; i < 0; i++) {
      const day = addDays(today, i);
      const time = localInstant(day, 720);
      await activity.saveEntry(
        learning,
        day,
        day,
        {
          status: "completed",
          actual: 10,
          performedAt: time,
          checked: [],
          notes: "",
        },
        time,
      );
    }
    const proposal = (await repo.snapshot(now)).proposal!;
    expect(proposal.action).toEqual({ type: "activity", target: 11 });
    await repo.decide(proposal.id, "accept", now);
    await activity.lifecycle(learning, "paused", now);
    expect((await activity.plan(today)).days[0]?.items[0]).toMatchObject({
      state: "paused",
      definition: { target: 10 },
    });
    expect((await activity.plan(tomorrow)).days[0]?.items[0]).toMatchObject({
      state: "paused",
      definition: { target: 11 },
    });
    expect((await activity.plan(start)).days[0]?.items[0]).toMatchObject({
      state: "completed",
      definition: { target: 10 },
    });
  });
});
