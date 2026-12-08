import { describe, expect, it } from "vitest";
import data from "../data/ramadi.json";
import { addDays, localInstant, timeInput } from "./dates";
import {
  defaultPrayerSettings,
  defaultPrayerTargets,
  nextPrayer,
  prayerTimes,
  sourceMinutes,
  validatePrayerSettings,
} from "./prayer-times";
import { prayerPlan } from "./prayers";

describe("Ramadi timetable and scheduling", () => {
  it("covers each valid date once and preserves workbook values in 24-hour order", () => {
    let count = 0;
    for (let day = "2021-01-01"; day < "2022-01-01"; day = addDays(day, 1)) {
      const row = sourceMinutes(day, null);
      expect(row).toHaveLength(6);
      expect(
        row?.every(
          (value, i) =>
            Number.isInteger(value) &&
            value >= 0 &&
            value < 1440 &&
            (!i || value > row[i - 1]!),
        ),
      ).toBe(true);
      count++;
    }
    expect(Object.keys(data.days)).toHaveLength(count);
    expect(sourceMinutes("2021-01-01", null)).toEqual([
      343, 430, 736, 895, 1034, 1114,
    ]);
    expect(sourceMinutes("2050-12-31", null)).toEqual(data.days["12-31"]);
    expect(sourceMinutes("2024-04-31", null)).toBeUndefined();
  });

  it("requires a deliberate choice for the February padding row", () => {
    expect(sourceMinutes("2024-02-29", null)).toBeUndefined();
    expect(sourceMinutes("2024-02-29", "02-28")).toEqual(data.days["02-28"]);
    expect(sourceMinutes("2024-02-29", "03-01")).toEqual(data.days["03-01"]);
    expect(
      prayerPlan(
        "2024-02-28",
        defaultPrayerSettings,
        defaultPrayerTargets,
        "dhuhr",
      ).at(-1)?.until,
    ).toBeNull();
  });

  it("uses Baghdad instants and independent adjustments and rejects broken windows", () => {
    const settings = {
      ...defaultPrayerSettings,
      adjustments: {
        ...defaultPrayerSettings.adjustments,
        fajr: -5,
        sunrise: 7,
        dhuhr: 4,
      },
    };
    expect(validatePrayerSettings(settings)).toBe(true);
    expect(prayerTimes("2026-01-01", settings, "dhuhr")?.fajr).toBe(
      Date.parse("2026-01-01T02:38:00Z"),
    );
    expect(timeInput(localInstant("2026-01-01", 0))).toBe("00:00");
    expect(
      validatePrayerSettings({
        ...settings,
        adjustments: { ...settings.adjustments, fajr: 60, sunrise: -60 },
      }),
    ).toBe(false);
    expect(
      validatePrayerSettings({
        ...settings,
        duhaAfterSunrise: 180,
        duhaBeforeDhuhr: 180,
      }),
    ).toBe(false);
  });

  it("keeps 34 ordinary target rak’ahs and recomputes the Duha and overnight Witr windows", () => {
    const day = "2026-12-31";
    const settings = {
      ...defaultPrayerSettings,
      duhaAfterSunrise: 25,
      duhaBeforeDhuhr: 22,
    };
    const plan = prayerPlan(day, settings, defaultPrayerTargets, "dhuhr");
    expect(plan.reduce((sum, row) => sum + row.target, 0)).toBe(34);
    expect(
      plan
        .filter((row) => row.group === "obligatory")
        .reduce((sum, row) => sum + row.target, 0),
    ).toBe(17);
    expect(plan.find((row) => row.slot === "duha")).toMatchObject({
      at: localInstant(day, data.days["12-31"][1]! + 25),
      until: localInstant(day, data.days["12-31"][2]! - 22),
    });
    const tomorrowFajr = localInstant("2027-01-01", data.days["01-01"][0]!);
    expect(plan.at(-1)).toMatchObject({ slot: "witr", until: tomorrowFajr });
    expect(
      nextPrayer(localInstant(day, 23 * 60), day, settings, "dhuhr"),
    ).toEqual({ name: "الفجر", at: tomorrowFajr });
  });

  it("uses one required midday slot on Friday and never adds ordinary Dhuhr Sunnah", () => {
    const day = "2026-12-04";
    const settings = { ...defaultPrayerSettings, fridayMinute: 785 };
    const targets = {
      ...defaultPrayerTargets,
      fridayBefore: 2,
      fridayAfter: 4,
    } as const;
    const jumuah = prayerPlan(day, settings, targets, "jumuah");
    const dhuhr = prayerPlan(day, settings, targets, "dhuhr");
    expect(jumuah.filter((row) => row.group === "obligatory")).toHaveLength(5);
    expect(jumuah.find((row) => row.slot === "midday")).toMatchObject({
      name: "صلاة الجمعة",
      target: 2,
      at: localInstant(day, 785),
    });
    expect(
      jumuah
        .filter((row) => row.slot.startsWith("friday"))
        .map((row) => row.target),
    ).toEqual([2, 4]);
    expect(dhuhr.find((row) => row.slot === "midday")).toMatchObject({
      name: "فرض الظهر",
      target: 4,
    });
    expect(
      dhuhr.some(
        (row) => row.slot.startsWith("dhuhr") || row.slot.startsWith("friday"),
      ),
    ).toBe(false);
  });
});
