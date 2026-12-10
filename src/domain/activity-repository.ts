import {
  defaultPlanner,
  intIn,
  occurrence,
  occurrenceId,
  occurs,
  prioritizeFasts,
  sortActivities,
  validAnchor,
  validDraft,
  type ActivityDraft,
  type ActivityVersion,
  type Anchor,
  type Completion,
  type Occurrence,
  type PlannerSettings,
  type SchedulingContext,
} from "./activities";
import { addDays, baghdadDate, isCivilDay } from "./dates";
import { defaultDevotion } from "./devotion-schedule";
import type { YawmiDatabase } from "./preferences";
import { defaultPrayerSettings } from "./prayer-times";

export class ActivityError extends Error {}
export type ActivityEntry = {
  status: Completion | null;
  actual: number | null;
  checked: string[];
  notes: string;
  performedAt: number | null;
};
const dateAt = (now: number) => baghdadDate(new Date(now)).key;
const mutableStatuses = [
  null,
  "completed",
  "partial",
  "missed",
  "exempt",
  "postponed",
];

function latestById(versions: ActivityVersion[], day: string) {
  const latest = new Map<string, ActivityVersion>();
  for (const version of versions) {
    if (version.effectiveDay <= day) latest.set(version.id, version);
  }
  return latest;
}

export class ActivityRepository {
  constructor(private readonly db: YawmiDatabase) {}

  private get planTables() {
    return [
      this.db.activityVersions,
      this.db.activityRecords,
      this.db.plannerSettings,
      this.db.hijriAdjustments,
      this.db.prayerSettings,
      this.db.devotionPreferences,
      this.db.fridayChoices,
    ] as const;
  }

  async settings() {
    return (await this.db.plannerSettings.get("planner")) ?? defaultPlanner;
  }

  async saveSettings(settings: PlannerSettings, now = Date.now()) {
    if (
      !intIn(settings.wake, 0, 1439) ||
      !intIn(settings.quran, 0, 1439) ||
      !intIn(settings.hijriAdjustment, -2, 2)
    ) {
      throw new ActivityError("راجع مواقيت الجدول وقيمة تعديل التاريخ الهجري.");
    }
    await this.db.transaction(
      "rw",
      [this.db.plannerSettings, this.db.hijriAdjustments],
      async () => {
        const previous = await this.settings();
        if (previous.hijriAdjustment !== settings.hijriAdjustment) {
          await this.db.hijriAdjustments.put({
            day: dateAt(now),
            adjustment: settings.hijriAdjustment,
          });
        }
        await this.db.plannerSettings.put({
          id: "planner",
          wake: settings.wake,
          quran: settings.quran,
          hijriAdjustment: settings.hijriAdjustment,
        });
      },
    );
  }

  async definitions() {
    return this.db.transaction(
      "r",
      [this.db.activities, this.db.activityVersions],
      async () => {
        const definitions = await this.db.activities.toArray();
        const versions = await this.db.activityVersions.bulkGet(
          definitions.map((item) => [item.id, item.currentSince]),
        );
        return versions
          .filter((version): version is ActivityVersion => Boolean(version))
          .sort(
            (a, b) =>
              a.order - b.order ||
              b.priority - a.priority ||
              a.name.localeCompare(b.name, "ar"),
          );
      },
    );
  }

  async saveDefinition(
    draft: ActivityDraft,
    options: {
      id?: string;
      templateId?: string;
      now?: number;
      prospective?: boolean;
    } = {},
  ) {
    const now = options.now ?? Date.now();
    if (!validDraft(draft))
      throw new ActivityError(
        "تحقّق من الاسم والهدف والتكرار والوقت وأطوال النصوص.",
      );
    return this.db.transaction(
      "rw",
      [this.db.activities, this.db.activityVersions],
      async () => {
        const existing = options.id
          ? await this.db.activities.get(options.id)
          : undefined;
        if (options.id && !existing)
          throw new ActivityError("تعذّر العثور على النشاط.");
        if (
          !existing &&
          options.templateId &&
          (await this.db.activities
            .where("templateId")
            .equals(options.templateId)
            .first())
        ) {
          throw new ActivityError("هذا العمل موجود في قائمتك.");
        }
        const previous =
          existing &&
          (await this.db.activityVersions.get([
            existing.id,
            existing.currentSince,
          ]));
        const id = existing?.id ?? crypto.randomUUID();
        const effectiveDay = options.prospective
          ? addDays(dateAt(now), 1)
          : existing
            ? dateAt(now)
            : [draft.startDay, dateAt(now)].sort()[0]!;
        if (existing && existing.currentSince > effectiveDay) {
          await this.db.activityVersions.delete([
            existing.id,
            existing.currentSince,
          ]);
        }
        const templateId = existing?.templateId ?? options.templateId ?? null;
        const version: ActivityVersion = {
          ...draft,
          name: draft.name.trim(),
          category: draft.category.trim(),
          unit: draft.unit.trim(),
          id,
          effectiveDay,
          templateId,
          lifecycle: previous?.lifecycle ?? "active",
        };
        await this.db.activityVersions.put(version);
        await this.db.activities.put({
          id,
          currentSince: effectiveDay,
          templateId,
        });
        return id;
      },
    );
  }

  async lifecycle(
    id: string,
    lifecycle: ActivityVersion["lifecycle"],
    now = Date.now(),
  ) {
    if (!["active", "paused", "archived"].includes(lifecycle))
      throw new ActivityError("حالة النشاط غير صالحة.");
    await this.db.transaction(
      "rw",
      [this.db.activities, this.db.activityVersions],
      async () => {
        const definition = await this.db.activities.get(id);
        const current =
          definition &&
          (await this.db.activityVersions.get([id, definition.currentSince]));
        if (!definition || !current)
          throw new ActivityError("تعذّر العثور على النشاط.");
        const effectiveDay = dateAt(now);
        const future = current.effectiveDay > effectiveDay;
        const effective = future
          ? await this.db.activityVersions
              .where("id")
              .equals(id)
              .filter((version) => version.effectiveDay <= effectiveDay)
              .last()
          : current;
        if (
          effective?.lifecycle === lifecycle &&
          current.lifecycle === lifecycle
        )
          return;
        if (effective)
          await this.db.activityVersions.put({
            ...effective,
            effectiveDay,
            lifecycle,
          });
        if (future)
          await this.db.activityVersions.put({ ...current, lifecycle });
        else
          await this.db.activities.put({
            ...definition,
            currentSince: effectiveDay,
          });
      },
    );
  }

  async plan(
    first: string,
    last = first,
    mode: "agenda" | "history" = "agenda",
  ) {
    if (
      !isCivilDay(first) ||
      !isCivilDay(last) ||
      last < first ||
      (mode === "agenda" &&
        Date.parse(last) - Date.parse(first) > 6 * 86_400_000)
    ) {
      throw new ActivityError("اختر يومًا أو أسبوعًا صالحًا.");
    }
    return this.db.transaction("r", this.planTables, async () => {
      const [
        settings,
        devotion,
        prayer,
        fridayChoices,
        versions,
        byDay,
        byDisplayDay,
        hijriChanges,
      ] = await Promise.all([
        this.settings(),
        this.db.devotionPreferences.get("devotion"),
        this.db.prayerSettings.get("prayers"),
        this.db.fridayChoices
          .where("day")
          .between(addDays(first, -1), addDays(last, 2), true, true)
          .toArray(),
        this.db.activityVersions
          .where("effectiveDay")
          .belowOrEqual(last)
          .toArray(),
        this.db.activityRecords
          .where("day")
          .between(first, last, true, true)
          .toArray(),
        this.db.activityRecords
          .where("displayDay")
          .between(first, last, true, true)
          .toArray(),
        this.db.hijriAdjustments.where("day").belowOrEqual(last).toArray(),
      ]);
      const context: SchedulingContext = {
        planner: settings,
        devotion: devotion ?? defaultDevotion,
        prayer: prayer ?? defaultPrayerSettings,
        friday: Object.fromEntries(
          fridayChoices.map((item) => [item.day, item.choice]),
        ),
      };
      const groupBy = (rows: typeof byDay, key: "day" | "displayDay") => {
        const grouped = new Map<string, typeof byDay>();
        for (const row of rows) {
          const entries = grouped.get(row[key]) ?? [];
          entries.push(row);
          grouped.set(row[key], entries);
        }
        return grouped;
      };
      const sourceRows = groupBy(byDay, "day");
      const visualRows = groupBy(byDisplayDay, "displayDay");
      const days = [];
      for (let day = first; day <= last; day = addDays(day, 1)) {
        const adjustment =
          hijriChanges.findLast((item) => item.day <= day)?.adjustment ?? 0;
        const dayContext = {
          ...context,
          planner: { ...settings, hijriAdjustment: adjustment },
        };
        const activeVersions = latestById(versions, day);
        const records = new Map(
          [...(sourceRows.get(day) ?? []), ...(visualRows.get(day) ?? [])].map(
            (row) => [row.id, row],
          ),
        );
        const incoming = new Set(
          [...records.values()]
            .filter((row) => row.displayDay === day && row.day !== day)
            .map((row) => row.activityId),
        );
        const rows: Occurrence[] = [];
        for (const version of activeVersions.values()) {
          if (
            version.lifecycle !== "archived" &&
            occurs(version.recurrence, version.startDay, day, adjustment) &&
            !incoming.has(version.id) &&
            !records.has(occurrenceId(version.id, day))
          ) {
            rows.push(
              occurrence(
                version,
                day,
                dayContext,
                undefined,
                false,
                mode === "agenda",
              ),
            );
          }
        }
        for (const record of records.values()) {
          const lifecycle = activeVersions.get(record.activityId)?.lifecycle;
          const pending = record.displayDay === day && !record.status;
          if (
            pending &&
            lifecycle === "archived" &&
            !record.checked.length &&
            !record.notes
          )
            continue;
          const snapshot =
            pending && lifecycle === "paused"
              ? { ...record.snapshot, lifecycle }
              : record.snapshot;
          rows.push(
            occurrence(
              snapshot,
              record.day,
              dayContext,
              record,
              record.displayDay !== day,
              mode === "agenda",
            ),
          );
        }
        const eligibleRows = prioritizeFasts(rows);
        days.push({
          day,
          items:
            mode === "agenda" ? sortActivities(eligibleRows) : eligibleRows,
        });
      }
      return { days, context };
    });
  }

  async saveEntry(
    id: string,
    day: string,
    displayDay: string,
    input: ActivityEntry,
    now = Date.now(),
    expectedUpdatedAt?: number | null,
  ) {
    if (displayDay > dateAt(now))
      throw new ActivityError("يمكن تسجيل اليوم أو يوم سابق.");
    await this.db.transaction("rw", this.planTables, async () => {
      const item = await this.findOccurrence(id, day, displayDay);
      const { definition: version, record } = item;
      if (
        expectedUpdatedAt !== undefined &&
        expectedUpdatedAt !== (record?.updatedAt ?? null)
      ) {
        throw new ActivityError("تغيّر التسجيل. حاول مرة أخرى.");
      }
      const performed =
        input.status === "completed" || input.status === "partial";
      const actual = input.actual ?? NaN;
      const timestamp = new Date(input.performedAt ?? NaN);
      const actualDay = Number.isFinite(+timestamp) ? dateAt(+timestamp) : "";
      const previousAnchorDay =
        item.at !== null &&
        dateAt(item.at) < displayDay &&
        dateAt(item.at) === actualDay &&
        +timestamp >= item.at;
      const inWindow =
        item.at !== null &&
        item.until !== null &&
        +timestamp >= item.at &&
        +timestamp < item.until;
      if (
        !mutableStatuses.includes(input.status) ||
        input.notes.length > 1000 ||
        new Set(input.checked).size !== input.checked.length ||
        !input.checked.every((id) =>
          version.checklist.some((entry) => entry.id === id),
        ) ||
        (performed &&
          (!Number.isFinite(+timestamp) ||
            +timestamp > now ||
            (actualDay !== displayDay &&
              !inWindow &&
              !previousAnchorDay &&
              +timestamp !== record?.performedAt) ||
            !Number.isFinite(actual) ||
            actual < 0 ||
            actual > 100000 ||
            (input.status === "completed" &&
              (actual < version.target ||
                input.checked.length !== version.checklist.length)) ||
            (input.status === "partial" &&
              actual >= version.target &&
              input.checked.length === version.checklist.length)))
      ) {
        throw new ActivityError("راجع وقت الأداء والكمية والبنود قبل الحفظ.");
      }
      if (
        input.status === null &&
        !input.checked.length &&
        !input.notes.trim() &&
        (!record || (record.displayDay === day && !record.override))
      ) {
        await this.db.activityRecords.delete(item.id);
        return;
      }
      await this.db.activityRecords.put({
        id: item.id,
        activityId: version.id,
        day,
        displayDay,
        override: record?.override ?? null,
        snapshot: version,
        status: input.status,
        actual: performed ? input.actual : null,
        checked: input.checked,
        notes: input.notes.trim(),
        performedAt: performed ? input.performedAt : null,
        updatedAt: now,
      });
    });
  }

  async move(
    id: string,
    day: string,
    currentDay: string,
    destination: string,
    anchor: Anchor | null,
    now = Date.now(),
  ) {
    if (
      !isCivilDay(destination) ||
      destination < dateAt(now) ||
      !validAnchor(anchor)
    ) {
      throw new ActivityError("اختر موعدًا صالحًا اليوم أو في المستقبل.");
    }
    await this.db.transaction("rw", this.planTables, async () => {
      const item = await this.findOccurrence(id, day, currentDay);
      if (
        item.state === "completed" ||
        item.state === "partial" ||
        item.definition.fasting
      ) {
        throw new ActivityError(
          "يمكن نقل نشاط غير مؤدّى من الأنشطة غير المرتبطة بالصيام.",
        );
      }
      const target = await this.plan(destination);
      if (
        target.days[0]?.items.some(
          (row) =>
            row.id !== item.id &&
            row.definition.id === id &&
            row.state !== "moved",
        )
      ) {
        throw new ActivityError("لهذا النشاط موعد مستقل في اليوم المختار.");
      }
      if (
        destination === currentDay &&
        !anchor &&
        !item.record?.override &&
        item.state !== "postponed"
      )
        return;
      await this.db.activityRecords.put({
        id: item.id,
        activityId: id,
        day,
        displayDay: destination,
        override: anchor,
        snapshot: item.definition,
        status: null,
        actual: null,
        checked: item.record?.checked ?? [],
        notes: item.record?.notes ?? "",
        performedAt: null,
        updatedAt: now,
      });
    });
  }

  private async findOccurrence(id: string, day: string, displayDay: string) {
    const plan = await this.plan(displayDay);
    const item = plan.days[0]?.items.find(
      (row) => row.id === occurrenceId(id, day),
    );
    if (
      !item ||
      item.state === "moved" ||
      item.state === "paused" ||
      item.state === "notApplicable"
    ) {
      throw new ActivityError("هذا النشاط غير متاح للتسجيل في اليوم المختار.");
    }
    return item;
  }
}
