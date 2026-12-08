import { describe, expect, it } from "vitest";
import {
  analyze,
  comparison,
  defaultGrowth,
  reviewDue,
  reviewPeriod,
  type Evidence,
  type Series,
} from "./consistency";
import { addDays, localInstant } from "./dates";
import { recommend } from "./recommendations";

const today = "2026-12-07";
const daily = (length: number, value: Evidence["status"] = "completed") =>
  Array.from({ length }, (_, i) => ({
    day: addDays(today, i - length),
    status: value,
  }));
const duha: Series = {
  id: "prayer:duha",
  title: "صلاة الضحى",
  group: "duha",
  target: 2,
  days: daily(14),
};
const obligatoryDays: Series[] = [
  "fajr",
  "midday",
  "asr",
  "maghrib",
  "isha",
].map((id) => ({
  id: `prayer:${id}`,
  title: id,
  group: "obligatory",
  days: daily(14),
}));
const input: Parameters<typeof recommend>[0] = {
  today,
  series: [duha, ...obligatoryDays],
  settings: defaultGrowth,
  profiles: [],
  decisions: [],
  obligatoryDays,
  commitments: 0,
  canActivate: true,
};

describe("eligible-day consistency", () => {
  it("skips ineligible days, preserves unknown records, and records recovery and dated milestones", () => {
    const days = daily(13);
    days[2]!.status = "paused";
    days[4]!.status = "exempt";
    days[5]!.status = "notApplicable";
    days[11]!.status = "unrecorded";
    const data = analyze({ ...duha, days });
    expect(data).toMatchObject({
      current: 1,
      longest: 8,
      recovering: true,
      lifetime: { completed: 9, unrecorded: 1, missed: 0, eligible: 10 },
    });
    expect(data.achievements).toEqual([
      expect.objectContaining({ length: 7, day: days[9]!.day }),
    ]);
    expect(data.recent.eligible).toBe(7);
  });

  it("uses the recorded target for each observation, including after a change", () => {
    const first = {
      day: "2026-12-01",
      status: "completed",
      actual: 4,
      target: 4,
    } as const;
    const next = {
      day: "2026-12-02",
      status: "partial",
      actual: 4,
      target: 8,
    } as const;
    expect(
      analyze({ ...duha, target: 8, days: [first, next] }).lifetime,
    ).toMatchObject({ completed: 1, partial: 1, achievement: 0.75 });
  });

  it("compares equal elapsed portions of weeks and uses the Baghdad review schedule", () => {
    const open = reviewPeriod(today, today, 0);
    expect(open).toMatchObject({
      start: "2026-12-06",
      through: "2026-12-06",
      elapsed: 1,
      previousThrough: "2026-11-29",
      complete: false,
    });
    expect(comparison([duha], "duha", open)).toMatchObject({
      current: { completed: 1 },
      previous: { completed: 1 },
    });
    const closed = reviewPeriod(today, addDays(today, -7), 0);
    expect(closed).toMatchObject({ elapsed: 7, complete: true });
    const settings = { ...defaultGrowth, reviewDay: 1, reviewMinute: 600 };
    expect(reviewDue(today, settings, localInstant(today, 599))).toMatchObject({
      reminderDay: today,
      reminderAt: localInstant(today, 600),
    });
    expect(reviewDue(today, settings, localInstant(today, 600)).week).toBe(
      "2026-11-30",
    );
  });
  it("finds the prior week with eligible dates when the intervening week was paused", () => {
    const dates = daily(21);
    for (const entry of dates) {
      if (entry.day >= "2026-11-29" && entry.day <= "2026-12-05")
        entry.status = "paused";
    }
    const period = reviewPeriod(today, today, 0);
    expect(
      comparison([{ ...duha, days: dates }], "duha", period),
    ).toMatchObject({
      current: { completed: 1 },
      previous: { completed: 1 },
      previousStart: "2026-11-22",
    });
  });
});

describe("deterministic recommendations", () => {
  it("offers one step after 14 eligible days and honors pending versions, thresholds and recovery", () => {
    expect(recommend(input)).toMatchObject({
      series: duha.id,
      direction: "grow",
      action: { type: "prayer", target: 4 },
    });
    expect(
      recommend({ ...input, settings: { ...defaultGrowth, eligibleDays: 15 } }),
    ).toBeNull();
    expect(
      recommend({ ...input, series: [{ ...duha, pending: true }] }),
    ).toBeNull();
    const resumed = daily(15);
    resumed[13]!.status = "missed";
    expect(
      recommend({ ...input, series: [{ ...duha, days: resumed }] })?.direction,
    ).toBe("keep");
    expect(
      recommend({
        ...input,
        series: [{ ...duha, changeDay: addDays(today, -5) }],
      }),
    ).toBeNull();
  });

  it("prioritizes obligatory prayer and does not classify a missing record as a missed prayer", () => {
    const troubled = { ...obligatoryDays[0]!, days: daily(14) };
    troubled.days.at(-1)!.status = "missed";
    expect(
      recommend({
        ...input,
        obligatoryDays: [troubled, ...obligatoryDays.slice(1)],
      }),
    ).toMatchObject({
      series: troubled.id,
      reason: "obligatory",
      action: { type: "keep" },
    });
    troubled.days.at(-1)!.status = "unrecorded";
    expect(
      recommend({
        ...input,
        obligatoryDays: [troubled, ...obligatoryDays.slice(1)],
      }),
    ).toBeNull();
  });

  it("honors suppression, postponement, cooldown and user capacity", () => {
    const decision = {
      id: "prior",
      series: duha.id,
      day: addDays(today, -2),
      action: "prayer",
      effectiveDay: null,
      decidedAt: 1,
    } as const;
    for (const action of ["suppress", "later", "maintain"] as const) {
      expect(
        recommend({ ...input, decisions: [{ ...decision, decision: action }] }),
      ).toBeNull();
    }
    expect(
      recommend({
        ...input,
        decisions: [{ ...decision, series: "quran", decision: "accept" }],
      }),
    ).toBeNull();
    expect(
      recommend({
        ...input,
        settings: { ...defaultGrowth, capacity: "limited" },
      })?.direction,
    ).toBe("keep");
  });

  it("offers a smaller optional target using reports of difficulty and explicit setbacks", () => {
    const hard = { ...duha, target: 4, days: daily(14, "partial") };
    const suggestion = recommend({
      ...input,
      series: [hard],
      profiles: [{ id: duha.id, difficulty: "difficult" }],
    });
    expect(suggestion).toMatchObject({
      direction: "reduce",
      reason: "simplify",
      action: { target: 2 },
    });
    expect(
      recommend({
        ...input,
        series: [{ ...hard, days: daily(14, "unrecorded") }],
        profiles: [{ id: duha.id, difficulty: "difficult" }],
      }),
    ).toBeNull();
  });
});
