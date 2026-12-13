import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActivityRepository } from "./activity-repository";
import { BackupRepository } from "./backup-repository";
import { localInstant } from "./dates";
import { newActivity } from "./deed-library";
import { YawmiDatabase } from "./preferences";
import { PrayerRepository } from "./prayer-repository";
import { prayerTimes } from "./prayer-times";
import {
  compileReminders,
  pushPlan,
  quietAllows,
  selectReminders,
} from "./push-planner";
import { defaultPush, type PushPreferences } from "./push-preferences";
import { minuteMs } from "./push-protocol";

const day = "2026-12-11";
const noon = localInstant(day, 720);
let db: YawmiDatabase;
beforeEach(() => {
  db = new YawmiDatabase("notices-test");
});
afterEach(async () => {
  await db.delete();
});

describe("local notification schedules", () => {
  it("uses Baghdad quiet hours across midnight and bypasses them for enabled prayers by default", () => {
    const quiet = { ...defaultPush.quiet, enabled: true };
    expect(quietAllows(localInstant(day, 23 * 60), false, quiet)).toBe(false);
    expect(quietAllows(localInstant(day, 4 * 60), true, quiet)).toBe(true);
    expect(
      quietAllows(localInstant(day, 4 * 60), true, {
        ...quiet,
        allowPrayers: false,
      }),
    ).toBe(false);
    expect(quietAllows(localInstant(day, 6 * 60), false, quiet)).toBe(true);
  });

  it("uses distinct stable and secret-salted IDs and sends no route in the server job subset", async () => {
    const item = {
      key: "identifier",
      due: noon,
      route: "#worship/2026-12-11",
      prayer: true,
    };
    expect(selectReminders([item, item], defaultPush, noon).items).toHaveLength(
      1,
    );
    const [a] = await compileReminders([item], "first");
    const [b] = await compileReminders([item], "second");
    expect(a?.id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a?.id).not.toBe(b?.id);
    expect(await compileReminders([item], "first")).toEqual([a]);
  });

  it("recalculates prayer, Friday and task reminders with two offsets and skips completed work", async () => {
    const repo = new PrayerRepository(db);
    const agenda = new ActivityRepository(db);
    const now = localInstant(day, 1);
    const prefs: PushPreferences = {
      ...defaultPush,
      rules: {
        "prayer:jumuah": { enabled: true, atTime: true, before: 10 },
        "prayer:midday": { enabled: true, atTime: true, before: null },
      },
    };
    await db.notificationPreferences.put(prefs);
    const prayer = await repo.settings();
    await repo.saveSettings(
      {
        ...prayer,
        fridayMinute: 780,
        adjustments: { ...prayer.adjustments, maghrib: 5 },
      },
      await repo.targets(day),
      now,
    );
    await repo.chooseFriday(day, "jumuah", now);
    const activity = await agenda.saveDefinition(
      {
        ...newActivity("task", day),
        name: "خاص",
        start: { type: "dhuhr", offset: 30 },
        reminder: { enabled: true, offset: 15, atTime: true },
      },
      { now },
    );
    const first = (await pushPlan(db, now)).items;
    expect(
      first
        .filter((item) => item.key === `prayer:jumuah:${day}`)
        .map((item) => item.due),
    ).toEqual([localInstant(day, 770), localInstant(day, 780)]);
    expect(first.some((item) => item.key === `prayer:midday:${day}`)).toBe(
      false,
    );
    const maghrib = prayerTimes(day, await repo.settings(), "jumuah")!.maghrib;
    expect(first.find((item) => item.key === `friday:2:${day}`)?.due).toBe(
      maghrib - 60 * minuteMs,
    );
    const actions = first.filter((item) => item.key.startsWith(activity));
    expect(actions.map((item) => item.due)).toEqual([
      localInstant(day, 795),
      localInstant(day, 810),
    ]);
    expect(actions[0]?.route).toContain("#tasks/");
    expect(actions[0]?.title).toBe("خاص");
    expect(
      first.find((item) => item.key === `prayer:jumuah:${day}`)?.title,
    ).toBe("صلاة الجمعة");
    await agenda.saveEntry(
      activity,
      day,
      day,
      {
        status: "completed",
        actual: 1,
        checked: [],
        notes: "",
        performedAt: noon,
      },
      noon,
    );
    expect(
      (await pushPlan(db, noon)).items.some((item) =>
        item.key.startsWith(activity),
      ),
    ).toBe(false);
  });

  it("restores version 6 backups without browser credentials while preserving portable preferences in version 7", async () => {
    const repo = new BackupRepository(db);
    await db.notificationPreferences.put({
      ...defaultPush,
      quiet: { ...defaultPush.quiet, enabled: true },
    });
    const backup = JSON.parse(await repo.exportFile(noon));
    expect(backup.data.notificationPreferences).toHaveLength(1);
    expect(Object.keys(backup.data)).not.toContain("device");
    backup.databaseVersion = 6;
    delete backup.data.notificationPreferences;
    await repo.restore(
      new File([JSON.stringify(backup)], "old.json"),
      "replace",
    );
    expect(await db.notificationPreferences.count()).toBe(0);
  });
});
