import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { localInstant } from "./dates";
import { YawmiDatabase, PreferencesRepository } from "./preferences";
import { PrayerRepository } from "./prayer-repository";
import { defaultPrayerSettings, defaultPrayerTargets } from "./prayer-times";
import { prayerProgress, type PrayerEntry } from "./prayers";

let db: YawmiDatabase;
let repo: PrayerRepository;
const friday = "2026-12-04";
const today = "2026-12-05";
const now = localInstant(today, 22 * 60);
const performedAt = localInstant(friday, 15 * 60);
const complete: PrayerEntry = {
  status: "completed",
  actual: 2,
  performedAt,
  notes: "ملاحظة",
};

beforeEach(() => {
  db = new YawmiDatabase("prayer-test");
  repo = new PrayerRepository(db);
});
afterEach(async () => {
  await db.delete();
});

describe("prayer records", () => {
  it("migrates an existing version 1 database while preserving appearance settings", async () => {
    const previous = new Dexie(db.name);
    previous.version(1).stores({ preferences: "id" });
    await previous
      .table("preferences")
      .put({ id: "preferences", theme: "dark", textSize: "large" });
    previous.close();
    expect(await new PreferencesRepository(db).read()).toEqual({
      theme: "dark",
      textSize: "large",
    });
    expect((await repo.day(today)).records).toEqual([]);
    expect(db.verno).toBe(7);
  });

  it("records Friday as the single midday slot and guards recorded variant changes", async () => {
    await repo.chooseFriday(friday, "jumuah", now);
    await repo.save(friday, "midday", complete, now);
    await expect(repo.chooseFriday(friday, "dhuhr", now)).rejects.toThrow();
    const { items, records } = await repo.day(friday);
    expect(records).toMatchObject([
      {
        slot: "midday",
        status: "completed",
        actual: 2,
        performedAt,
        notes: "ملاحظة",
      },
    ]);
    expect(prayerProgress(items, records, true)).toEqual({
      completed: 1,
      total: 5,
    });
    expect(prayerProgress(items, records, false).completed).toBe(0);
    await repo.save(
      friday,
      "midday",
      { ...complete, status: "unrecorded" },
      now,
    );
    await repo.chooseFriday(friday, "dhuhr", now);
    expect((await repo.day(friday)).records).toEqual([]);
  });

  it("stores partial records, supports historical correction and excludes exemptions", async () => {
    await repo.save(friday, "midday", { ...complete, status: "partial" }, now);
    await repo.save(
      friday,
      "fajr",
      { status: "exempt", actual: null, performedAt: null, notes: "" },
      now,
    );
    const first = await repo.day(friday);
    expect(prayerProgress(first.items, first.records, true)).toEqual({
      completed: 0,
      total: 4,
    });
    await repo.save(
      friday,
      "midday",
      { ...complete, actual: 4, notes: "تصحيح" },
      now,
    );
    const corrected = (await repo.day(friday)).records.filter(
      (row) => row.slot === "midday",
    );
    expect(corrected).toMatchObject([
      { status: "completed", target: 4, actual: 4, notes: "تصحيح" },
    ]);
  });

  it("attributes after-midnight Witr to the prior day and rejects post-Fajr or unresolved times", async () => {
    await repo.save(
      friday,
      "witr",
      { ...complete, actual: 3, performedAt: localInstant(today, 60) },
      now,
    );
    expect((await repo.day(friday)).records[0]).toMatchObject({
      day: friday,
      slot: "witr",
    });
    expect((await repo.day(today)).records).toEqual([]);
    await expect(
      repo.save(
        friday,
        "witr",
        { ...complete, actual: 3, performedAt: localInstant(today, 7 * 60) },
        now,
      ),
    ).rejects.toThrow();
    await expect(
      repo.save(
        "2024-02-28",
        "witr",
        { ...complete, actual: 3, performedAt: localInstant("2024-02-29", 60) },
        now,
      ),
    ).rejects.toThrow();
  });

  it("versions personal targets prospectively and rolls back invalid settings", async () => {
    await repo.saveSettings(
      defaultPrayerSettings,
      { ...defaultPrayerTargets, duha: 4, witr: 5 },
      now,
    );
    expect((await repo.targets(today)).duha).toBe(2);
    expect((await repo.targets("2026-12-06")).duha).toBe(4);
    await expect(
      repo.saveSettings(
        { ...defaultPrayerSettings, fridayMinute: 1439 },
        defaultPrayerTargets,
        now,
      ),
    ).rejects.toThrow();
    expect((await repo.targets("2026-12-06")).witr).toBe(5);
    await repo.saveSettings(defaultPrayerSettings, defaultPrayerTargets, now);
    expect((await repo.targets("2026-12-06")).duha).toBe(2);
  });
});
