import { addDays, baghdadDate, isCivilDay, isFriday } from "./dates";
import type { YawmiDatabase } from "./preferences";
import {
  defaultPrayerSettings,
  defaultPrayerTargets,
  duhaTargets,
  fridayTargets,
  validatePrayerSettings,
  witrTargets,
  type FridayChoice,
  type PrayerSettings,
  type PrayerTargets,
} from "./prayer-times";
import { prayerPlan, type PrayerEntry, type PrayerSlot } from "./prayers";

export class PrayerInputError extends Error {}

const entryStatuses = [
  "unrecorded",
  "completed",
  "partial",
  "missed",
  "exempt",
  "postponed",
];

export class PrayerRepository {
  constructor(private readonly db: YawmiDatabase) {}

  async settings(): Promise<PrayerSettings> {
    return (
      (await this.db.prayerSettings.get("prayers")) ?? defaultPrayerSettings
    );
  }

  async targets(day: string): Promise<PrayerTargets> {
    return (
      (await this.db.prayerTargets
        .where("effectiveDay")
        .belowOrEqual(day)
        .last()) ?? defaultPrayerTargets
    );
  }

  async friday(day: string): Promise<FridayChoice> {
    return (await this.db.fridayChoices.get(day))?.choice ?? "dhuhr";
  }

  async day(day: string) {
    return this.db.transaction("r", this.tables, async () => {
      const [settings, targets, friday, records] = await Promise.all([
        this.settings(),
        this.targets(day),
        this.friday(day),
        this.db.prayerRecords.where("day").equals(day).toArray(),
      ]);
      return {
        settings,
        friday,
        items: prayerPlan(day, settings, targets, friday),
        records,
      };
    });
  }

  async saveSettings(
    settings: PrayerSettings,
    targets: PrayerTargets,
    now = Date.now(),
  ) {
    if (!validatePrayerSettings(settings)) {
      throw new PrayerInputError(
        "راجع التعديلات وهوامش الضحى. يجب أن تبقى المواقيت مرتبة، وأن يبقى وقت الجمعة بين الشروق والعصر.",
      );
    }
    if (
      !duhaTargets.includes(targets.duha) ||
      !witrTargets.includes(targets.witr) ||
      !fridayTargets.includes(targets.fridayBefore) ||
      !fridayTargets.includes(targets.fridayAfter)
    ) {
      throw new PrayerInputError("اختر عدد الركعات من الخيارات المتاحة.");
    }
    const effectiveDay = addDays(baghdadDate(new Date(now)).key, 1);
    await this.db.transaction(
      "rw",
      [this.db.prayerSettings, this.db.prayerTargets],
      async () => {
        await this.db.prayerSettings.put({
          id: "prayers",
          adjustments: settings.adjustments,
          leapFallback: settings.leapFallback,
          fridayMinute: settings.fridayMinute,
          duhaAfterSunrise: settings.duhaAfterSunrise,
          duhaBeforeDhuhr: settings.duhaBeforeDhuhr,
        });
        const previous = await this.targets(addDays(effectiveDay, -1));
        if (
          targets.duha === previous.duha &&
          targets.witr === previous.witr &&
          targets.fridayBefore === previous.fridayBefore &&
          targets.fridayAfter === previous.fridayAfter
        ) {
          await this.db.prayerTargets.delete(effectiveDay);
        } else {
          await this.db.prayerTargets.put({ ...targets, effectiveDay });
        }
      },
    );
    return effectiveDay;
  }

  async chooseFriday(day: string, choice: FridayChoice, now = Date.now()) {
    this.verifyRecordDay(day, now);
    if (!isFriday(day) || (choice !== "dhuhr" && choice !== "jumuah")) {
      throw new PrayerInputError("يتاح هذا الاختيار ليوم الجمعة فقط.");
    }
    await this.db.transaction(
      "rw",
      [this.db.fridayChoices, this.db.prayerRecords],
      async () => {
        if ((await this.friday(day)) === choice) return;
        const records = await this.db.prayerRecords
          .where("day")
          .equals(day)
          .toArray();
        if (
          records.some((record) =>
            ["midday", "friday-before", "friday-after"].includes(record.slot),
          )
        ) {
          throw new PrayerInputError(
            "أزل تسجيل صلاة الظهر أو الجمعة ونوافلها قبل تغيير الاختيار.",
          );
        }
        await this.db.fridayChoices.put({ day, choice });
      },
    );
  }

  async save(
    day: string,
    slot: PrayerSlot,
    entry: PrayerEntry,
    now = Date.now(),
    expectedUpdatedAt?: number | null,
  ) {
    this.verifyRecordDay(day, now);
    await this.db.transaction("rw", this.tables, async () => {
      const item = prayerPlan(
        day,
        await this.settings(),
        await this.targets(day),
        await this.friday(day),
      ).find((item) => item.slot === slot);
      if (
        !item ||
        !entryStatuses.includes(entry.status) ||
        typeof entry.notes !== "string" ||
        entry.notes.length > 1000
      ) {
        throw new PrayerInputError("تحقّق من الصلاة والحالة وطول الملاحظة.");
      }
      const current = await this.db.prayerRecords.get([day, slot]);
      if (
        expectedUpdatedAt !== undefined &&
        expectedUpdatedAt !== (current?.updatedAt ?? null)
      ) {
        throw new PrayerInputError("تغيّر التسجيل. حاول مرة أخرى.");
      }
      if (entry.status === "unrecorded") {
        await this.db.prayerRecords.delete([day, slot]);
        return;
      }
      const target = current?.target ?? item.target;
      const performed =
        entry.status === "completed" || entry.status === "partial";
      if (performed) {
        const actual = entry.actual ?? 0;
        const at = entry.performedAt ?? NaN;
        if (
          !Number.isInteger(actual) ||
          actual < 1 ||
          actual > 99 ||
          (entry.status === "completed" &&
            (actual < target ||
              (item.group === "obligatory" && actual !== target))) ||
          (entry.status === "partial" && actual >= target)
        ) {
          throw new PrayerInputError(
            "أدخل عدد ركعات يناسب حالة التسجيل والهدف المعروض.",
          );
        }
        const date = new Date(at);
        const actualDay = Number.isFinite(+date) ? baghdadDate(date).key : "";
        if (
          at > now ||
          (actualDay !== day &&
            !(slot === "witr" && actualDay === addDays(day, 1)))
        ) {
          throw new PrayerInputError("أدخل وقت أداء صحيحًا بتوقيت بغداد.");
        }
        // Preserve historical corrections even if the personal schedule has since changed.
        if (
          slot === "witr" &&
          actualDay !== day &&
          at !== current?.performedAt &&
          (item.until === null || at >= item.until)
        ) {
          throw new PrayerInputError(
            "يتطلب تسجيل وتر اليوم السابق وقتًا قبل الفجر وموعد فجر متاحًا.",
          );
        }
      }
      await this.db.prayerRecords.put({
        day,
        slot,
        status: entry.status,
        target,
        actual: performed ? entry.actual : null,
        performedAt: performed ? entry.performedAt : null,
        updatedAt: now,
        notes: entry.notes.trim(),
      });
    });
  }

  private get tables() {
    return [
      this.db.prayerSettings,
      this.db.prayerTargets,
      this.db.fridayChoices,
      this.db.prayerRecords,
    ] as const;
  }

  private verifyRecordDay(day: string, now: number) {
    if (!isCivilDay(day) || day > baghdadDate(new Date(now)).key) {
      throw new PrayerInputError("اختر اليوم أو تاريخًا سابقًا صالحًا.");
    }
  }
}
