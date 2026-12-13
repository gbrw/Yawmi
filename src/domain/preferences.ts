import type { AzkarTally } from "./azkar-library";
import Dexie, { type EntityTable } from "dexie";

import type {
  ActivityDefinition,
  ActivityRecord,
  ActivityVersion,
  PlannerSettings,
} from "./activities";
import type {
  DecisionRecord,
  GrowthProfile,
  GrowthSettings,
  Milestone,
  Reflection,
} from "./consistency";
import type { AzkarDay, AzkarGroup } from "./azkar";
import type {
  DevotionPreferences,
  FridayRecord as FridayDevotionRecord,
} from "./devotion-schedule";
import {
  rangeCovered,
  type QuranCycle,
  type QuranDay,
  type ReadingGoal,
  type VerseRange,
} from "./quran";
import type { PrayerRecord } from "./prayers";
import type {
  FridayChoice,
  PrayerSettings,
  PrayerTargets,
} from "./prayer-times";

interface PrayerSettingsRecord extends PrayerSettings {
  id: "prayers";
}
interface TargetVersion extends PrayerTargets {
  effectiveDay: string;
}
interface FridayRecord {
  day: string;
  choice: FridayChoice;
}

export interface QuranSession {
  id: string;
  day: string;
  range: VerseRange | null;
  minutes: number;
  recordedAt: number;
  cycleId: number | null;
}
interface ReadingGoalVersion extends ReadingGoal {
  effectiveDay: string;
}
interface QuranCursor {
  id: "reader";
  position: number;
}
interface QuranBookmark {
  position: number;
  createdAt: number;
}

import type { PushPreferences } from "./push-preferences";

export const schemaVersion = 8;
export const themes = ["system", "light", "dark"] as const;
export const textSizes = ["standard", "large"] as const;
export type Theme = (typeof themes)[number];
export type TextSize = (typeof textSizes)[number];

export interface Preferences {
  theme: Theme;
  textSize: TextSize;
}

interface PreferenceRecord extends Preferences {
  id: "preferences";
}

export const defaultPreferences: Readonly<Preferences> = {
  theme: "system",
  textSize: "standard",
};

export class YawmiDatabase extends Dexie {
  declare preferences: EntityTable<PreferenceRecord, "id">;

  declare prayerSettings: EntityTable<PrayerSettingsRecord, "id">;
  declare prayerTargets: EntityTable<TargetVersion, "effectiveDay">;
  declare fridayChoices: EntityTable<FridayRecord, "day">;
  declare prayerRecords: Dexie.Table<
    PrayerRecord,
    [string, PrayerRecord["slot"]]
  >;

  declare azkarTallies: Dexie.Table<AzkarTally, [string, string, number]>;
  declare azkarDays: Dexie.Table<AzkarDay, [string, AzkarGroup]>;
  declare devotionPreferences: EntityTable<DevotionPreferences, "id">;
  declare quranDays: EntityTable<QuranDay, "day">;
  declare quranGoals: EntityTable<ReadingGoalVersion, "effectiveDay">;
  declare quranCursor: EntityTable<QuranCursor, "id">;
  declare quranBookmarks: EntityTable<QuranBookmark, "position">;
  declare quranCycles: EntityTable<QuranCycle, "id">;
  declare quranSessions: EntityTable<QuranSession, "id">;
  declare fridayDevotion: EntityTable<FridayDevotionRecord, "day">;

  declare activities: EntityTable<ActivityDefinition, "id">;
  declare activityVersions: Dexie.Table<ActivityVersion, [string, string]>;
  declare activityRecords: EntityTable<ActivityRecord, "id">;
  declare plannerSettings: EntityTable<PlannerSettings, "id">;
  declare hijriAdjustments: EntityTable<
    { day: string; adjustment: number },
    "day"
  >;

  declare growthSettings: EntityTable<GrowthSettings, "id">;
  declare growthProfiles: EntityTable<GrowthProfile, "id">;
  declare recommendationHistory: EntityTable<DecisionRecord, "id">;
  declare milestones: EntityTable<Milestone, "id">;
  declare weeklyReviews: EntityTable<Reflection, "week">;

  declare notificationPreferences: EntityTable<PushPreferences, "id">;

  constructor(name = "yawmi") {
    super(name);
    this.version(1).stores({ preferences: "id" });
    this.version(2).stores({
      prayerSettings: "id",
      prayerTargets: "effectiveDay",
      fridayChoices: "day",
      prayerRecords: "[day+slot], day",
    });
    this.version(3).stores({
      azkarDays: "[day+group], day",
      devotionPreferences: "id",
      quranDays: "day",
      quranGoals: "effectiveDay",
      quranCursor: "id",
      quranBookmarks: "position",
      quranCycles: "id",
      quranSessions: "id, day",
      fridayDevotion: "day",
    });
    this.version(4).stores({
      activities: "id, &templateId",
      activityVersions: "[id+effectiveDay], effectiveDay, id",
      activityRecords: "id, day, displayDay, [activityId+displayDay]",
      plannerSettings: "id",
      hijriAdjustments: "day",
    });
    this.version(5).stores({
      growthSettings: "id",
      growthProfiles: "id",
      recommendationHistory: "id, series, day",
      milestones: "id, series",
      weeklyReviews: "week",
    });
    this.version(6)
      .stores({ quranSessions: "id, day, cycleId" })
      .upgrade(async (transaction) => {
        const cycles = await transaction
          .table<QuranCycle, number>("quranCycles")
          .orderBy("id")
          .toArray();
        await transaction
          .table<QuranSession, string>("quranSessions")
          .toCollection()
          .modify((session) => {
            const range = session.range;
            const matches = range
              ? cycles.filter(
                  (cycle) =>
                    cycle.startedAt <= session.recordedAt &&
                    (cycle.completedAt === null ||
                      cycle.completedAt >= session.recordedAt) &&
                    rangeCovered(cycle.coverage, range[0], range[1]),
                )
              : [];
            session.cycleId = matches.length === 1 ? matches[0]!.id : null;
          });
      });
    this.version(7).stores({ notificationPreferences: "id" });
    this.version(schemaVersion).stores({
      azkarTallies: "[day+group+entry], [day+group]",
    });
  }
}

export class PreferencesRepository {
  constructor(private readonly database: YawmiDatabase) {}

  async read(): Promise<Preferences> {
    const record = await this.database.preferences.get("preferences");
    if (!record) return { ...defaultPreferences };
    const { theme, textSize } = record;
    return this.validate({ theme, textSize });
  }

  async update(change: Partial<Preferences>): Promise<Preferences> {
    return this.database.transaction(
      "rw",
      this.database.preferences,
      async () => {
        const next = this.validate({ ...(await this.read()), ...change });
        await this.database.preferences.put({ id: "preferences", ...next });
        return next;
      },
    );
  }

  private validate({ theme, textSize }: Preferences): Preferences {
    if (!themes.includes(theme) || !textSizes.includes(textSize)) {
      throw new TypeError("Invalid appearance preferences");
    }
    return { theme, textSize };
  }
}
