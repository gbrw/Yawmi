import "fake-indexeddb/auto";
import Dexie from "dexie";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import quranIndex from "../data/quran-index.json";
import { azkar, azkarGroups, azkarReview } from "./azkar";
import { localInstant } from "./dates";
import { DevotionRepository } from "./devotion-repository";
import {
  defaultDevotion,
  devotionTimes,
  fridaySchedule,
} from "./devotion-schedule";
import { YawmiDatabase } from "./preferences";
import { defaultPrayerSettings, prayerTimes } from "./prayer-times";
import {
  alKahf,
  pages,
  parseQuran,
  readingAmount,
  verseCount,
  versesRead,
} from "./quran";

const friday = "2026-12-04";
const now = localInstant(friday, 17 * 60);
const saturday = "2026-12-05";
let database: YawmiDatabase;
let repo: DevotionRepository;

beforeEach(() => {
  database = new YawmiDatabase("devotion-test");
  repo = new DevotionRepository(database);
});
afterEach(async () => {
  await database.delete();
});

describe("offline worship sources", () => {
  it("preserves the pinned Tanzil download byte for byte and indexes Al-Kahf", () => {
    const raw = readFileSync(
      new URL("../../public/sources/quran-uthmani.txt", import.meta.url),
    );
    expect(createHash("sha256").update(raw).digest("hex")).toBe(
      quranIndex.textSha256,
    );
    const verses = parseQuran(raw.toString("utf-8"));
    expect(verses).toHaveLength(6236);
    expect(verses[0]).toMatchObject({
      surah: 1,
      number: 1,
      text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ",
    });
    expect(verses[alKahf.start]).toMatchObject({ surah: 18, number: 1 });
    expect(verses[alKahf.end - 1]).toMatchObject({ surah: 18, number: 110 });
    expect(pages).toHaveLength(604);
  });
  it("keeps cited counters separate from unreviewed source entries", () => {
    expect(azkarReview.bedtime).toHaveLength(0);
    expect(azkarReview.morning.length).toBeGreaterThan(0);
    expect(azkarReview.evening.length).toBeGreaterThan(0);
    for (const group of azkarGroups) {
      expect(new Set(azkar[group].map((item) => item.id)).size).toBe(
        azkar[group].length,
      );
      for (const entry of azkar[group]) {
        expect(entry.count).toBeGreaterThan(0);
        expect(entry.reference.url).toMatch(/^https:\/\/sunnah\.com\//);
        expect(
          entry.text || entry.quranSurahs || entry.quranVerse,
        ).toBeTruthy();
      }
    }
  });
});

describe("local histories and settings", () => {
  it("migrates a version 2 prayer database without changing its records", async () => {
    const previous = new Dexie(database.name);
    previous.version(1).stores({ preferences: "id" });
    previous.version(2).stores({
      prayerRecords: "[day+slot], day",
      prayerSettings: "id",
      prayerTargets: "effectiveDay",
      fridayChoices: "day",
    });
    const prayer = {
      day: friday,
      slot: "fajr",
      notes: "ملاحظة سابقة",
      status: "completed",
    };
    await previous.table("prayerRecords").put(prayer);
    previous.close();
    expect((await repo.overview(friday)).reading).toMatchObject({
      day: friday,
      coverage: [],
    });
    expect(await database.prayerRecords.get([friday, "fajr"])).toEqual(prayer);
    expect(database.verno).toBe(7);
  });

  it("keeps counters across repository connections, auto-advances, and reverses the last tap", async () => {
    const first = azkar.morning[0]!;
    for (let i = 0; i < first.count; i++)
      await repo.count(friday, "morning", first.id, now);
    await expect(repo.count(friday, "morning", first.id, now)).resolves.toBe(
      false,
    );
    database.close();
    database = new YawmiDatabase(database.name);
    repo = new DevotionRepository(database);
    expect(await repo.azkarDay(friday, "morning")).toMatchObject({
      active: 1,
      counts: { [first.id]: first.count },
    });
    await repo.azkarUndo(friday, "morning", now);
    expect(await repo.azkarDay(friday, "morning")).toMatchObject({
      active: 0,
      counts: { [first.id]: first.count - 1 },
    });
    expect((await repo.azkarDay(friday, "evening")).counts).toEqual({});
  });

  it("records a group automatically only after all repetitions and undoes completion", async () => {
    for (const item of azkar.bedtime) {
      for (let i = 0; i < item.count; i++)
        await repo.count(friday, "bedtime", item.id, now);
    }
    expect((await repo.azkarDay(friday, "bedtime")).completedAt).toBe(now);
    await repo.azkarUndo(friday, "bedtime", now);
    expect((await repo.azkarDay(friday, "bedtime")).completedAt).toBeNull();
  });

  it("deduplicates reading sessions, merges overlapped ranges, and preserves cursor and bookmarks", async () => {
    const id = randomUUID();
    await Promise.all([
      repo.saveReading(id, [0, 4], 2, now),
      repo.saveReading(id, [0, 4], 2, now),
    ]);
    await repo.saveReading(randomUUID(), [3, 7], 1, now + 1);
    await repo.bookmark(3, true, now);
    const state = await repo.reader(friday);
    expect(state.daily).toMatchObject({
      coverage: [[0, 7]],
      minutes: 3,
      completedAt: now + 1,
    });
    expect(state.position).toBe(7);
    expect(state.bookmarks).toMatchObject([{ position: 3 }]);
    expect(versesRead(state.cycle?.coverage ?? [])).toBe(7);
  });

  it("snapshots day targets, counts only covered pages, and keeps minutes separate", async () => {
    await repo.saveReading(randomUUID(), [0, 7], 0, now);
    await repo.saveWorshipSetup(
      defaultDevotion,
      { unit: "pages", target: 1 },
      now,
    );
    expect((await repo.readingDay(friday)).goal).toEqual({
      unit: "verses",
      target: 5,
    });
    const tomorrow = localInstant(saturday, 17 * 60);
    await repo.saveReading(randomUUID(), [0, 4], 0, tomorrow);
    expect(readingAmount(await repo.readingDay(saturday))).toBe(0);
    await repo.saveReading(randomUUID(), [4, 7], 0, tomorrow);
    expect(readingAmount(await repo.readingDay(saturday))).toBe(1);
    await repo.saveReadingGoal({ unit: "minutes", target: 3 }, tomorrow);
    await repo.saveReading(
      randomUUID(),
      null,
      3,
      localInstant("2026-12-06", 17 * 60),
    );
    expect(await repo.readingDay("2026-12-06")).toMatchObject({
      minutes: 3,
      coverage: [],
      completedAt: expect.any(Number),
    });
    await expect(
      repo.saveWorshipSetup(
        { ...defaultDevotion, bedtimeMinute: 900 },
        { unit: "pages", target: 0 },
        now,
      ),
    ).rejects.toThrow();
    expect((await repo.preferences()).bedtimeMinute).toBe(
      defaultDevotion.bedtimeMinute,
    );
  });

  it("preserves a completed Khatmah when another is started", async () => {
    await repo.saveReading(randomUUID(), [0, verseCount - 1], 0, now);
    await expect(repo.startKhatmah(now)).rejects.toThrow();
    await repo.saveReading(randomUUID(), [verseCount - 1, verseCount], 0, now);
    await repo.startKhatmah(now);
    expect(await repo.reader(friday)).toMatchObject({
      completed: 1,
      position: 0,
      cycle: { id: 2, coverage: [] },
    });
  });

  it("derives Friday completion from full Al-Kahf reading or manual records and uses authoritative relative times", async () => {
    const adjustments = {
      ...defaultPrayerSettings.adjustments,
      asr: 3,
      maghrib: -6,
    };
    const settings = { ...defaultPrayerSettings, adjustments };
    const times = prayerTimes(friday, settings, "dhuhr")!;
    const schedule = fridaySchedule(friday, settings, defaultDevotion);
    expect(schedule.reminders.map((item) => item.at)).toEqual([
      localInstant(friday, 480),
      times.asr,
      times.maghrib - 3_600_000,
      times.maghrib - 900_000,
    ]);
    expect(devotionTimes(friday, settings, defaultDevotion)).toEqual({
      morning: times.fajr,
      evening: times.asr,
      bedtime: localInstant(friday, 1340),
    });
    await repo.saveReading(
      randomUUID(),
      [alKahf.start, alKahf.end - 1],
      0,
      now,
    );
    expect((await repo.fridayHistory(friday))[0]?.kahfFromReading).toBe(false);
    await repo.saveReading(randomUUID(), [alKahf.end - 1, alKahf.end], 0, now);
    await repo.markFriday(friday, "supplicationAt", true, now);
    await repo.markFriday(friday, "supplicationAt", true, now + 100);
    expect((await repo.fridayHistory(saturday))[0]).toMatchObject({
      kahfFromReading: true,
      supplicationAt: now,
    });
    await repo.markFriday(friday, "supplicationAt", false, now);
    expect((await repo.fridayHistory(friday))[0]?.supplicationAt).toBeNull();
  });
});

it("lets the daily checkbox override reading completion without changing recorded verses", async () => {
  await repo.saveReading(randomUUID(), [0, 5], 0, now);
  await repo.checkDevotion(friday, "quran", false, now);
  expect(await repo.readingDay(friday)).toMatchObject({
    checked: false,
    coverage: [[0, 5]],
    completedAt: now,
  });
  await repo.checkDevotion(friday, "quran", true, now);
  expect(await repo.readingDay(friday)).toMatchObject({
    checked: true,
    coverage: [[0, 5]],
  });
  await repo.saveReading(randomUUID(), [alKahf.start, alKahf.end], 0, now);
  await repo.markFriday(friday, "kahfAt", false, now);
  expect((await repo.fridayHistory(friday))[0]).toMatchObject({
    kahfDone: false,
    kahfFromReading: true,
  });
});

it("preserves old counter completions and can expand today's counter without losing counts", async () => {
  const previous = azkar.bedtime.slice(0, 7);
  const counts = Object.fromEntries(
    previous.map(({ id, count }) => [id, count]),
  );
  await database.azkarDays.put({
    day: friday,
    group: "bedtime",
    counts,
    active: 6,
    undo: [],
    sourceVersion: 1,
    completedAt: now,
  });
  expect(await repo.azkarDay(friday, "bedtime")).toMatchObject({
    sourceVersion: 1,
    completedAt: now,
    counts,
  });
  await repo.upgradeAzkarToday(friday, "bedtime", now);
  expect(await repo.azkarDay(friday, "bedtime")).toMatchObject({
    sourceVersion: 2,
    completedAt: null,
    active: 7,
    counts,
  });
});
