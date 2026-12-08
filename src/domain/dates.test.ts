import { describe, expect, it } from "vitest";
import { baghdadDate } from "./dates";

describe("Baghdad civil dates", () => {
  it("switches calendar day at Baghdad midnight", () => {
    expect(baghdadDate(new Date("2024-02-28T20:59:59Z")).key).toBe(
      "2024-02-28",
    );
    expect(baghdadDate(new Date("2024-02-28T21:00:00Z")).key).toBe(
      "2024-02-29",
    );
  });

  it("formats both calendars and the Arabic weekday", () => {
    const date = baghdadDate(new Date("2024-03-01T10:30:00Z"));
    expect(date.weekday).toBe("الجمعة");
    expect(date.gregorian).toMatch(/٢٠٢٤/);
    expect(date.hijri).toMatch(/١٤٤٥/);
  });
});
