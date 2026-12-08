export const timeZone = "Asia/Baghdad";

const gregorian = new Intl.DateTimeFormat("ar-IQ-u-ca-gregory-nu-arab", {
  timeZone,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const hijri = new Intl.DateTimeFormat("ar-IQ-u-ca-islamic-umalqura-nu-arab", {
  timeZone,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const weekday = new Intl.DateTimeFormat("ar-IQ", { timeZone, weekday: "long" });
const key = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  calendar: "gregory",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function baghdadDate(instant: Date) {
  const parts = key.formatToParts(instant);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value;
  return {
    key: `${part("year")}-${part("month")}-${part("day")}`,
    gregorian: gregorian.format(instant),
    hijri: hijri.format(instant),
    weekday: weekday.format(instant),
  };
}

const clock = new Intl.DateTimeFormat("ar-IQ-u-nu-arab", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});
const inputClock = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const zoneOffset = new Intl.DateTimeFormat("en", {
  timeZone,
  timeZoneName: "longOffset",
});

export function isCivilDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) return false;
  const value = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(+value) && value.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, amount: number) {
  const value = new Date(`${day}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

export function isFriday(day: string) {
  return new Date(`${day}T12:00:00Z`).getUTCDay() === 5;
}

export function localInstant(day: string, minute: number): number {
  const nominal = Date.parse(`${day}T00:00:00Z`) + minute * 60_000;
  const offsetAt = (instant: number) => {
    const zone = zoneOffset
      .formatToParts(instant)
      .find(({ type }) => type === "timeZoneName")?.value;
    if (zone === "GMT") return 0;
    const [, sign, hours, minutes, seconds = "0"] =
      /GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?/.exec(zone ?? "") ?? [];
    return (
      (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) *
      1000 *
      (sign === "-" ? -1 : 1)
    );
  };
  if (!Number.isFinite(nominal)) return NaN;
  const candidate = nominal - offsetAt(nominal);
  return nominal - offsetAt(candidate);
}

export function clockLabel(instant: number) {
  return clock.format(instant);
}

export function timeInput(instant: number) {
  return inputClock.format(instant);
}

export function parseClock(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

export const arabicNumber = new Intl.NumberFormat("ar-IQ-u-nu-arab");
