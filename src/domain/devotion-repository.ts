import { azkarItems, azkarSource, emptyAzkar, type AzkarGroup } from "./azkar";
import { addDays, baghdadDate, isCivilDay, isFriday } from "./dates";
import {
  defaultDevotion,
  fridayKahfChecked,
  latestFriday,
  type DevotionPreferences,
} from "./devotion-schedule";
import type { QuranSession, YawmiDatabase } from "./preferences";
import { defaultPrayerSettings } from "./prayer-times";
import {
  alKahf,
  defaultReadingGoal,
  goalLimits,
  mergeRanges,
  rangeCovered,
  readingAmount,
  verseCount,
  subtractRanges,
  type QuranCycle,
  type QuranDay,
  type ReadingGoal,
  type VerseRange,
} from "./quran";

function integer(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}
function validReading(range: VerseRange | null, minutes: number) {
  return (
    integer(minutes, 0, 1440) &&
    (!!range || minutes > 0) &&
    (!range ||
      (integer(range[0], 0, verseCount - 1) &&
        integer(range[1], range[0] + 1, verseCount)))
  );
}

function today(now: number) {
  return baghdadDate(new Date(now)).key;
}
function validDay(day: string, now: number) {
  if (!isCivilDay(day) || day > today(now))
    throw new Error("Invalid worship day");
}

export class DevotionRepository {
  constructor(private readonly db: YawmiDatabase) {}

  async preferences() {
    return (
      (await this.db.devotionPreferences.get("devotion")) ?? defaultDevotion
    );
  }

  async savePreferences(input: DevotionPreferences) {
    if (
      !["standard", "large", "extra"].includes(input.azkarTextSize) ||
      typeof input.azkarHaptics !== "boolean" ||
      !integer(input.bedtimeMinute, 0, 1439) ||
      !integer(input.fridayMorning, 0, 719) ||
      input.fridayEnabled.length !== 4 ||
      !input.fridayEnabled.every((value) => typeof value === "boolean") ||
      input.fridayOffsets.length !== 2 ||
      !input.fridayOffsets.every((value) => integer(value, 1, 120)) ||
      input.fridayOffsets[0] <= input.fridayOffsets[1]
    ) {
      throw new Error("Invalid devotion preferences");
    }
    await this.db.devotionPreferences.put({ ...input, id: "devotion" });
  }

  async azkarDay(day: string, group: AzkarGroup) {
    return (
      (await this.db.azkarDays.get([day, group])) ?? emptyAzkar(day, group)
    );
  }

  async upgradeAzkarToday(day: string, group: AzkarGroup, now = Date.now()) {
    if (day !== baghdadDate(new Date(now)).key) return;
    await this.db.transaction("rw", this.db.azkarDays, async () => {
      const state = await this.azkarDay(day, group);
      if (state.sourceVersion === azkarSource.version) return;
      const items = azkarItems(group);
      const active = items.findIndex(
        (item) => (state.counts[item.id] ?? 0) < item.count,
      );
      await this.db.azkarDays.put({
        ...state,
        sourceVersion: azkarSource.version,
        active: active < 0 ? items.length - 1 : active,
        completedAt: active < 0 ? state.completedAt : null,
      });
    });
  }

  async count(
    day: string,
    group: AzkarGroup,
    itemId: string,
    now = Date.now(),
  ) {
    validDay(day, now);
    return this.db.transaction("rw", this.db.azkarDays, async () => {
      const state = await this.azkarDay(day, group);
      const items = azkarItems(group, state.sourceVersion);
      const item = items[state.active];
      if (!item || item.id !== itemId || state.completedAt !== null)
        return false;
      const value = (state.counts[itemId] ?? 0) + 1;
      if (value > item.count) return false;
      state.counts[itemId] = value;
      state.undo = [...state.undo.slice(-19), itemId];
      if (value === item.count) {
        const incomplete = items.findIndex(
          (entry, i) =>
            i > state.active && (state.counts[entry.id] ?? 0) < entry.count,
        );
        const earlier = items.findIndex(
          (entry) => (state.counts[entry.id] ?? 0) < entry.count,
        );
        if (earlier < 0) state.completedAt = now;
        else state.active = incomplete >= 0 ? incomplete : earlier;
      }
      await this.db.azkarDays.put(state);
      return true;
    });
  }

  async correctAzkar(
    day: string,
    group: AzkarGroup,
    counts: Record<string, number>,
    expected: Record<string, number>,
    now = Date.now(),
  ) {
    validDay(day, now);
    await this.db.transaction("rw", this.db.azkarDays, async () => {
      const state = await this.azkarDay(day, group);
      const items = azkarItems(group, state.sourceVersion);
      if (
        Object.keys(counts).length !== items.length ||
        items.some((item) => !integer(counts[item.id] ?? -1, 0, item.count))
      ) {
        throw new Error("Invalid Azkar counts");
      }
      if (
        items.some(
          (item) => (state.counts[item.id] ?? 0) !== (expected[item.id] ?? 0),
        )
      ) {
        throw new Error("Azkar progress changed");
      }
      const incomplete = items.findIndex(
        (item) => counts[item.id]! < item.count,
      );
      await this.db.azkarDays.put({
        ...state,
        counts,
        undo: [],
        active: incomplete < 0 ? items.length - 1 : incomplete,
        completedAt: incomplete < 0 ? (state.completedAt ?? now) : null,
      });
    });
  }

  async azkarMove(
    day: string,
    group: AzkarGroup,
    step: -1 | 1,
    now = Date.now(),
  ) {
    validDay(day, now);
    await this.db.transaction("rw", this.db.azkarDays, async () => {
      const state = await this.azkarDay(day, group);
      state.active = Math.max(
        0,
        Math.min(
          azkarItems(group, state.sourceVersion).length - 1,
          state.active + step,
        ),
      );
      await this.db.azkarDays.put(state);
    });
  }

  async azkarUndo(day: string, group: AzkarGroup, now = Date.now()) {
    validDay(day, now);
    await this.db.transaction("rw", this.db.azkarDays, async () => {
      const state = await this.azkarDay(day, group);
      const id = state.undo.pop();
      if (!id) return;
      const index = azkarItems(group, state.sourceVersion).findIndex(
        (item) => item.id === id,
      );
      if (index < 0 || !state.counts[id]) return;
      state.counts[id]--;
      state.active = index;
      state.completedAt = null;
      await this.db.azkarDays.put(state);
    });
  }

  async readingGoal(day: string): Promise<ReadingGoal> {
    const version = await this.db.quranGoals
      .where("effectiveDay")
      .belowOrEqual(day)
      .last();
    return version
      ? { unit: version.unit, target: version.target }
      : defaultReadingGoal;
  }

  async saveReadingGoal(goal: ReadingGoal, now = Date.now()) {
    if (
      !Object.hasOwn(goalLimits, goal.unit) ||
      !integer(goal.target, 1, goalLimits[goal.unit])
    )
      throw new Error("Invalid reading goal");
    const day = today(now);
    const effectiveDay = addDays(day, 1);
    await this.db.transaction("rw", this.db.quranGoals, async () => {
      const current = await this.readingGoal(day);
      if (current.unit === goal.unit && current.target === goal.target)
        await this.db.quranGoals.delete(effectiveDay);
      else
        await this.db.quranGoals.put({
          unit: goal.unit,
          target: goal.target,
          effectiveDay,
        });
    });
    return effectiveDay;
  }

  async saveWorshipSetup(
    preferences: DevotionPreferences,
    goal: ReadingGoal,
    now = Date.now(),
  ) {
    await this.db.transaction(
      "rw",
      [this.db.devotionPreferences, this.db.quranGoals],
      async () => {
        await this.savePreferences(preferences);
        await this.saveReadingGoal(goal, now);
      },
    );
  }

  async readingDay(day: string): Promise<QuranDay> {
    return (
      (await this.db.quranDays.get(day)) ?? {
        day,
        coverage: [],
        minutes: 0,
        completedAt: null,
        goal: await this.readingGoal(day),
      }
    );
  }

  async reader(day: string) {
    return this.db.transaction(
      "r",
      [
        this.db.quranDays,
        this.db.quranGoals,
        this.db.quranCursor,
        this.db.quranBookmarks,
        this.db.quranCycles,
      ],
      async () => {
        const [daily, history, cursor, bookmarks, active, completed] =
          await Promise.all([
            this.readingDay(day),
            this.db.quranDays.orderBy("day").reverse().limit(60).toArray(),
            this.db.quranCursor.get("reader"),
            this.db.quranBookmarks.toArray(),
            this.db.quranCycles.orderBy("id").last(),
            this.db.quranCycles
              .filter((cycle) => cycle.completedAt !== null)
              .count(),
          ]);
        return {
          daily,
          history,
          position: cursor?.position ?? 0,
          bookmarks,
          cycle: active,
          completed,
        };
      },
    );
  }

  async saveReading(
    id: string,
    range: VerseRange | null,
    minutes: number,
    now = Date.now(),
  ) {
    if (
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
      !validReading(range, minutes)
    ) {
      throw new Error("Invalid reading session");
    }
    const day = today(now);
    return this.db.transaction(
      "rw",
      [
        this.db.quranDays,
        this.db.quranGoals,
        this.db.quranSessions,
        this.db.quranCursor,
        this.db.quranCycles,
      ],
      async () => {
        if (await this.db.quranSessions.get(id)) return;
        const daily = await this.readingDay(day);
        if (daily.minutes + minutes > 1440)
          throw new Error("Invalid daily reading duration");
        let cycleId: number | null = null;
        if (range) {
          daily.coverage = mergeRanges([...daily.coverage, range]);
          const cycle = (await this.db.quranCycles.orderBy("id").last()) ?? {
            id: 1,
            coverage: [],
            completedAt: null,
            startedAt: now,
          };
          if (cycle.completedAt === null) {
            cycleId = cycle.id;
            cycle.coverage = mergeRanges([...cycle.coverage, range]);
            if (rangeCovered(cycle.coverage, 0, verseCount))
              cycle.completedAt = now;
            await this.db.quranCycles.put(cycle);
          }
          await this.db.quranCursor.put({
            id: "reader",
            position: Math.min(range[1], verseCount - 1),
          });
        }
        daily.minutes += minutes;
        if (readingAmount(daily) >= daily.goal.target)
          daily.completedAt ??= now;
        await this.db.quranDays.put(daily);
        await this.db.quranSessions.add({
          id,
          day,
          range,
          minutes,
          recordedAt: now,
          cycleId,
        });
      },
    );
  }

  async readingHistory(day: string) {
    const [stored, goal, sessions] = await this.db.transaction(
      "r",
      [this.db.quranSessions, this.db.quranDays, this.db.quranGoals],
      () =>
        Promise.all([
          this.db.quranDays.get(day),
          this.readingGoal(day),
          this.db.quranSessions.where("day").equals(day).toArray(),
        ]),
    );
    return {
      daily: stored ?? {
        day,
        coverage: [],
        minutes: 0,
        completedAt: null,
        goal,
      },
      sessions: sessions.sort(
        (a, b) => a.recordedAt - b.recordedAt || a.id.localeCompare(b.id),
      ),
    };
  }

  async correctReading(
    day: string,
    id: string,
    change: { range: VerseRange | null; minutes: number } | null,
    expected?: QuranSession,
    now = Date.now(),
  ) {
    validDay(day, now);
    if (
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
      (change && !validReading(change.range, change.minutes))
    ) {
      throw new Error("Invalid reading correction");
    }
    await this.db.transaction(
      "rw",
      [
        this.db.quranSessions,
        this.db.quranDays,
        this.db.quranGoals,
        this.db.quranCycles,
      ],
      async () => {
        const current = await this.db.quranSessions.get(id);
        if (
          (current && current.day !== day) ||
          JSON.stringify(current) !== JSON.stringify(expected) ||
          (!change && !current)
        ) {
          throw new Error("Reading session changed");
        }
        let revisedCycle: QuranCycle | undefined;
        if (current?.cycleId != null) {
          const cycle = await this.db.quranCycles.get(current.cycleId);
          if (!cycle) throw new Error("Missing Khatmah");
          const entries = await this.db.quranSessions
            .where("cycleId")
            .equals(cycle.id)
            .toArray();
          const attributed = mergeRanges(
            entries.flatMap((entry) => (entry.range ? [entry.range] : [])),
          );
          const preserved = subtractRanges(cycle.coverage, attributed);
          const coverage = mergeRanges([
            ...preserved,
            ...entries.flatMap((entry) =>
              entry.id !== id && entry.range ? [entry.range] : [],
            ),
            ...(change?.range ? [change.range] : []),
          ]);
          revisedCycle = {
            ...cycle,
            coverage,
            completedAt: rangeCovered(coverage, 0, verseCount)
              ? (cycle.completedAt ?? now)
              : null,
          };
        }
        const daily = await this.readingDay(day);
        if (change)
          await this.db.quranSessions.put({
            id,
            day,
            ...change,
            recordedAt: current?.recordedAt ?? now,
            cycleId: current?.cycleId ?? null,
          });
        else await this.db.quranSessions.delete(id);
        const sessions = await this.db.quranSessions
          .where("day")
          .equals(day)
          .toArray();
        if (sessions.length) {
          daily.coverage = mergeRanges(
            sessions.flatMap((entry) => (entry.range ? [entry.range] : [])),
          );
          daily.minutes = sessions.reduce(
            (sum, entry) => sum + entry.minutes,
            0,
          );
          if (daily.minutes > 1440)
            throw new Error("Invalid daily reading duration");
          daily.completedAt =
            readingAmount(daily) >= daily.goal.target
              ? (daily.completedAt ?? now)
              : null;
          await this.db.quranDays.put(daily);
        } else if (daily.checked === true) {
          await this.db.quranDays.put({
            ...daily,
            coverage: [],
            minutes: 0,
            completedAt: null,
          });
        } else await this.db.quranDays.delete(day);
        if (revisedCycle) await this.db.quranCycles.put(revisedCycle);
      },
    );
  }

  async savePosition(position: number) {
    if (!integer(position, 0, verseCount - 1))
      throw new Error("Invalid reading position");
    await this.db.quranCursor.put({ id: "reader", position });
  }

  async bookmark(position: number, enabled: boolean, now = Date.now()) {
    if (!integer(position, 0, verseCount - 1))
      throw new Error("Invalid bookmark");
    if (enabled) await this.db.quranBookmarks.put({ position, createdAt: now });
    else await this.db.quranBookmarks.delete(position);
  }

  async startKhatmah(now = Date.now()) {
    await this.db.transaction(
      "rw",
      [this.db.quranCycles, this.db.quranCursor],
      async () => {
        const last = await this.db.quranCycles.orderBy("id").last();
        if (last?.completedAt == null)
          throw new Error("Current Khatmah is incomplete");
        await this.db.quranCycles.add({
          id: last.id + 1,
          coverage: [],
          startedAt: now,
          completedAt: null,
        });
        await this.db.quranCursor.put({ id: "reader", position: 0 });
      },
    );
  }

  async checkDevotion(
    day: string,
    group: AzkarGroup | "quran",
    checked: boolean,
    now = Date.now(),
  ) {
    validDay(day, now);
    if (group === "quran") {
      await this.db.transaction(
        "rw",
        [this.db.quranDays, this.db.quranGoals],
        async () => {
          const row = await this.readingDay(day);
          if (!checked && !row.minutes && !row.coverage.length) {
            await this.db.quranDays.delete(day);
          } else {
            await this.db.quranDays.put({ ...row, checked });
          }
        },
      );
      return;
    }
    await this.db.transaction("rw", this.db.azkarDays, async () => {
      const row = await this.azkarDay(day, group);
      if (!checked && !Object.values(row.counts).some((count) => count > 0)) {
        await this.db.azkarDays.delete([day, group]);
      } else {
        await this.db.azkarDays.put({ ...row, checked });
      }
    });
  }

  async overview(day: string) {
    return this.db.transaction(
      "r",
      [
        this.db.devotionPreferences,
        this.db.azkarDays,
        this.db.quranDays,
        this.db.quranGoals,
        this.db.prayerSettings,
      ],
      async () => {
        const [preferences, azkar, reading, prayer] = await Promise.all([
          this.preferences(),
          this.db.azkarDays.where("day").equals(day).toArray(),
          this.readingDay(day),
          this.db.prayerSettings.get("prayers"),
        ]);
        return {
          preferences,
          azkar,
          reading,
          prayer: prayer ?? defaultPrayerSettings,
        };
      },
    );
  }

  async fridayHistory(day: string) {
    const last = latestFriday(day);
    const dates = Array.from({ length: 8 }, (_, i) => addDays(last, -7 * i));
    return this.db.transaction(
      "r",
      [this.db.fridayDevotion, this.db.quranDays],
      async () => {
        const [records, readings] = await Promise.all([
          this.db.fridayDevotion.bulkGet(dates),
          this.db.quranDays.bulkGet(dates),
        ]);
        return dates.map((date, i) => {
          const record = records[i];
          const kahfFromReading = rangeCovered(
            readings[i]?.coverage ?? [],
            alKahf.start,
            alKahf.end,
          );
          return {
            day: date,
            kahfAt: record?.kahfAt ?? null,
            supplicationAt: record?.supplicationAt ?? null,
            kahfFromReading,
            kahfDone: fridayKahfChecked(record, kahfFromReading),
          };
        });
      },
    );
  }

  async markFriday(
    day: string,
    activity: "kahfAt" | "supplicationAt",
    enabled: boolean,
    now = Date.now(),
  ) {
    validDay(day, now);
    if (!isFriday(day)) throw new Error("Invalid Friday record");
    await this.db.transaction("rw", this.db.fridayDevotion, async () => {
      const record = (await this.db.fridayDevotion.get(day)) ?? {
        day,
        kahfAt: null,
        supplicationAt: null,
      };
      record[activity] = enabled ? (record[activity] ?? now) : null;
      if (activity === "kahfAt") record.kahfChecked = enabled;
      if (
        record.kahfAt === null &&
        record.supplicationAt === null &&
        record.kahfChecked === undefined
      )
        await this.db.fridayDevotion.delete(day);
      else await this.db.fridayDevotion.put(record);
    });
  }
}
