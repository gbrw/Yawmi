import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActivityRepository } from "./activity-repository";
import { azkar } from "./azkar";
import { countAzkarText } from "./azkar-library";
import { BackupRepository } from "./backup-repository";
import { backupTables } from "./backup-schema";
import { localInstant } from "./dates";
import { newActivity } from "./deed-library";
import { DevotionRepository } from "./devotion-repository";
import { PreferencesRepository, YawmiDatabase } from "./preferences";
import { PrayerRepository } from "./prayer-repository";
import { ReviewRepository } from "./review-repository";

const day = "2026-12-04";
const now = localInstant(day, 1300);
const file = (value: unknown) =>
  new File([JSON.stringify(value)], "yawmi-backup.json", {
    type: "application/json",
  });
let database: YawmiDatabase;
let repository: BackupRepository;
let preferences: PreferencesRepository;

beforeEach(() => {
  database = new YawmiDatabase("backup-test");
  repository = new BackupRepository(database);
  preferences = new PreferencesRepository(database);
});
afterEach(async () => {
  await database.delete();
});

async function populate() {
  const prayer = new PrayerRepository(database);
  const devotion = new DevotionRepository(database);
  const activity = new ActivityRepository(database);
  const reviews = new ReviewRepository(database);
  await preferences.update({ theme: "dark" });
  const targets = await prayer.targets(day);
  await prayer.saveSettings(
    await prayer.settings(),
    { ...targets, duha: 4 },
    now,
  );
  await prayer.chooseFriday(day, "jumuah", now);
  await prayer.save(
    day,
    "midday",
    { status: "completed", actual: 2, performedAt: now, notes: "سجل الجمعة" },
    now,
  );
  await devotion.count(day, "morning", azkar.morning[0]!.id, now);
  await countAzkarText(database, "waking", 0, 1, now);
  await devotion.saveWorshipSetup(
    await devotion.preferences(),
    { unit: "minutes", target: 5 },
    now,
  );
  await devotion.saveReading(crypto.randomUUID(), [3, 10], 8, now);
  await devotion.bookmark(3, true, now);
  await devotion.markFriday(day, "kahfAt", true, now);
  const draft = {
    ...newActivity("habit", day),
    name: "تنظيم الوقت",
    checklist: [{ id: crypto.randomUUID(), label: "خطوة" }],
  };
  const id = await activity.saveDefinition(draft, { now });
  await activity.saveEntry(
    id,
    day,
    day,
    {
      status: "completed",
      actual: 1,
      performedAt: now,
      checked: [draft.checklist[0]!.id],
      notes: "",
    },
    now,
  );
  await activity.saveSettings(
    { ...(await activity.settings()), hijriAdjustment: 1 },
    now,
  );
  await reviews.saveSettings(await reviews.settings());
  await reviews.difficulty(id, "manageable");
  await reviews.reflect("2026-11-29", "تأمّل خاص", now);
}

describe("versioned local backups", () => {
  it("covers every current user table and restores the same values after reset", async () => {
    expect(new Set(backupTables)).toEqual(
      new Set(database.tables.map((table) => table.name)),
    );
    await populate();
    const content = JSON.parse(await repository.exportFile(now));
    const handle = file(content);
    expect(await repository.preview(handle)).toMatchObject({
      databaseVersion: 8,
      createdAt: now,
      inventory: {
        prayers: 1,
        azkar: 1,
        quran: 1,
        friday: 1,
        activities: 1,
        activityHistory: 1,
        reviews: 1,
      },
    });
    await repository.reset("حذف بيانات يومي");
    expect(await database.quranSessions.count()).toBe(0);
    expect((await preferences.read()).theme).toBe("system");
    await repository.restore(handle, "replace");
    expect(JSON.parse(await repository.exportFile(now))).toEqual(content);
    expect((await preferences.read()).theme).toBe("dark");
  });

  it("rejects incompatible, duplicated, inconsistent and dangling records before changing current storage", async () => {
    await populate();
    const initial = JSON.parse(await repository.exportFile(now));
    const invalid = [
      { ...initial, version: 999 },
      { ...initial, sources: { ...initial.sources, prayer: "incorrect" } },
      {
        ...initial,
        data: {
          ...initial.data,
          prayerRecords: [
            ...initial.data.prayerRecords,
            ...initial.data.prayerRecords,
          ],
        },
      },
      { ...initial, data: { ...initial.data, activities: [] } },
      {
        ...initial,
        data: {
          ...initial.data,
          quranDays: [{ ...initial.data.quranDays[0], minutes: 1 }],
        },
      },
      {
        ...initial,
        data: {
          ...initial.data,
          weeklyReviews: [{ week: "2027-02-29", notes: "", updatedAt: now }],
        },
      },
      {
        ...initial,
        data: {
          ...initial.data,
          quranSessions: [{ ...initial.data.quranSessions[0], cycleId: 500 }],
        },
      },
    ];
    for (const entry of invalid) {
      await expect(repository.preview(file(entry))).rejects.toThrow();
      await expect(
        repository.restore(file(entry), "replace"),
      ).rejects.toThrow();
    }
    await expect(repository.reset("حذف يومي")).rejects.toThrow();
    expect(JSON.parse(await repository.exportFile(now))).toEqual(initial);
  });

  it("rolls back every replacement when a later table write aborts", async () => {
    await populate();
    const next = JSON.parse(await repository.exportFile(now));
    await preferences.update({ theme: "light" });
    await new ReviewRepository(database).reflect(
      "2026-11-29",
      "النص الحالي",
      now,
    );
    const failLate = () => {
      throw new Error("simulated write failure");
    };
    database.weeklyReviews.hook("creating", failLate);
    try {
      await expect(repository.restore(file(next), "replace")).rejects.toThrow(
        "simulated write failure",
      );
    } finally {
      database.weeklyReviews.hook("creating").unsubscribe(failLate);
    }
    expect((await preferences.read()).theme).toBe("light");
    expect((await database.weeklyReviews.get("2026-11-29"))?.notes).toBe(
      "النص الحالي",
    );
    expect(await database.quranSessions.count()).toBe(1);
  });
});
