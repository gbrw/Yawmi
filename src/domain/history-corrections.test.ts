import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { azkar } from "./azkar";
import { localInstant } from "./dates";
import { DevotionRepository } from "./devotion-repository";
import { YawmiDatabase } from "./preferences";
import {
  calendarPeriods,
  periodBounds,
  stepPeriod,
  trendPeriods,
} from "./reports";

let db: YawmiDatabase;
let repo: DevotionRepository;
const day = "2026-12-04";
const now = localInstant(day, 19 * 60);
const later = localInstant("2026-12-08", 19 * 60);

beforeEach(() => {
  db = new YawmiDatabase("history-test");
  repo = new DevotionRepository(db);
});
afterEach(async () => {
  await db.delete();
});

describe("historical corrections", () => {
  it("migrates v5 Quran sessions to their original Khatmah without changing history", async () => {
    const id = crypto.randomUUID();
    const previous = new Dexie(db.name);
    previous.version(5).stores({
      quranSessions: "id, day",
      quranCycles: "id",
      quranDays: "day",
    });
    await previous.table("quranCycles").put({
      id: 1,
      coverage: [
        [0, 4],
        [8, 10],
      ],
      startedAt: now,
      completedAt: null,
    });
    await previous.table("quranDays").put({
      day,
      coverage: [[0, 4]],
      minutes: 2,
      goal: { unit: "verses", target: 5 },
      completedAt: null,
    });
    await previous
      .table("quranSessions")
      .put({ id, day, range: [0, 4], minutes: 2, recordedAt: now });
    previous.close();
    const snapshot = (await repo.readingHistory(day)).sessions[0];
    expect(snapshot).toMatchObject({ id, cycleId: 1 });
    expect((await repo.reader(day)).cycle?.coverage).toEqual([
      [0, 4],
      [8, 10],
    ]);
    await repo.correctReading(
      day,
      id,
      { range: [0, 6], minutes: 4 },
      snapshot,
      later,
    );
    expect((await repo.reader(day)).cycle?.coverage).toEqual([
      [0, 6],
      [8, 10],
    ]);
    expect((await repo.readingDay(day)).completedAt).toBe(later);
  });

  it("rebuilds daily coverage after editing or deleting a session and keeps original goals", async () => {
    const id = crypto.randomUUID();
    await repo.saveReading(id, [0, 6], 8, now);
    await repo.saveReading(crypto.randomUUID(), [3, 9], 1, now);
    await repo.saveReadingGoal({ unit: "minutes", target: 30 }, now);
    const original = (await repo.readingHistory(day)).sessions.find(
      (item) => item.id === id,
    )!;
    await repo.correctReading(
      day,
      id,
      { range: [0, 2], minutes: 5 },
      original,
      later,
    );
    await expect(
      repo.correctReading(day, id, null, original, later),
    ).rejects.toThrow();
    expect(await repo.readingDay(day)).toMatchObject({
      goal: { unit: "verses", target: 5 },
      minutes: 6,
      coverage: [
        [0, 2],
        [3, 9],
      ],
      completedAt: now,
    });
    const changed = (await repo.readingHistory(day)).sessions.find(
      (item) => item.id === id,
    )!;
    await repo.correctReading(day, id, null, changed, later);
    expect((await repo.readingDay(day)).coverage).toEqual([[3, 9]]);
    expect((await repo.reader(day)).cycle?.coverage).toEqual([[3, 9]]);
  });

  it("keeps the original day and recalculates Azkar completion after editing counts", async () => {
    const group = "morning";
    const counts = Object.fromEntries(
      azkar[group].map((item) => [item.id, item.count]),
    );
    await repo.correctAzkar(day, group, counts, {}, later);
    expect((await repo.azkarDay(day, group)).completedAt).toBe(later);
    const changed = { ...counts, [azkar[group][0]!.id]: 0 };
    await expect(
      repo.correctAzkar(day, group, changed, {}, later),
    ).rejects.toThrow();
    await repo.correctAzkar(day, group, changed, counts, later);
    expect(await repo.azkarDay(day, group)).toMatchObject({
      day,
      completedAt: null,
      active: 0,
      undo: [],
    });
  });
});

describe("report calendar ranges", () => {
  it("handles weekday starts, short months and leap years", () => {
    expect(periodBounds("2026-12-05", "week", 1)).toEqual({
      start: "2026-11-30",
      last: "2026-12-06",
    });
    expect(periodBounds("2028-02-29", "month", 0)).toEqual({
      start: "2028-02-01",
      last: "2028-02-29",
    });
    expect(stepPeriod("2026-01-31", "month", 1, 0)).toBe("2026-02-01");
    const year = periodBounds("2028-02-29", "year", 0);
    expect(calendarPeriods("year", year.start, year.last)).toHaveLength(12);
    expect(trendPeriods("month", "2028-02-01", "2028-02-29").at(-1)).toEqual({
      start: "2028-02-29",
      last: "2028-02-29",
    });
  });
});
