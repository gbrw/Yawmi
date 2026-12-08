import { intIn } from "./activities";
import { ActivityRepository } from "./activity-repository";
import {
  analyze,
  defaultGrowth,
  type Decision,
  type Difficulty,
  type GrowthSettings,
  type Milestone,
  type Recommendation,
  type Series,
} from "./consistency";
import { addDays, isCivilDay } from "./dates";
import { deeds, newActivity } from "./deed-library";
import { DevotionRepository } from "./devotion-repository";
import type { YawmiDatabase } from "./preferences";
import { PrayerRepository } from "./prayer-repository";
import type { PrayerTargets } from "./prayer-times";
import { recommend } from "./recommendations";
import { minimumDay, projectHistory, reviewDay } from "./review-history";

export class ReviewError extends Error {}
const permittedActions = ["accept", "later", "maintain", "suppress"];
const profileTypes = ["easy", "manageable", "difficult"];

export class ReviewRepository {
  private readonly activity: ActivityRepository;
  private readonly prayer: PrayerRepository;
  private readonly devotion: DevotionRepository;

  constructor(private readonly db: YawmiDatabase) {
    this.activity = new ActivityRepository(db);
    this.prayer = new PrayerRepository(db);
    this.devotion = new DevotionRepository(db);
  }

  async settings() {
    return (await this.db.growthSettings.get("growth")) ?? defaultGrowth;
  }

  async saveSettings(settings: GrowthSettings) {
    if (
      !intIn(settings.eligibleDays, 7, 60) ||
      !intIn(settings.percent, 70, 100) ||
      !intIn(settings.cooldownDays, 7, 90) ||
      !intIn(settings.maxCommitments, 1, 30) ||
      !intIn(settings.reviewDay, 0, 6) ||
      !intIn(settings.reviewMinute, 0, 1439) ||
      !["limited", "usual", "open"].includes(settings.capacity) ||
      typeof settings.motivation !== "boolean" ||
      typeof settings.charityGrowth !== "boolean"
    ) {
      throw new ReviewError("راجع حدود التوصيات وموعد المراجعة الأسبوعية.");
    }
    await this.db.growthSettings.put({ ...settings, id: "growth" });
  }

  async difficulty(id: string, difficulty: Difficulty | null) {
    if (
      id.length === 0 ||
      id.length > 100 ||
      (difficulty !== null && !profileTypes.includes(difficulty))
    ) {
      throw new ReviewError("درجة الصعوبة غير صالحة.");
    }
    if (difficulty === null) await this.db.growthProfiles.delete(id);
    else await this.db.growthProfiles.put({ id, difficulty });
  }

  async reflect(week: string, notes: string, now = Date.now()) {
    if (!isCivilDay(week) || week > reviewDay(now) || notes.length > 5000) {
      throw new ReviewError("تحقّق من تاريخ الأسبوع وطول التأمّل.");
    }
    await this.db.weeklyReviews.put({
      week,
      notes: notes.trim(),
      updatedAt: now,
    });
  }

  async rememberMilestones(milestones: Milestone[]) {
    if (!milestones.length) return;
    await this.db.transaction("rw", this.db.milestones, async () => {
      const current = await this.db.milestones.bulkGet(
        milestones.map((item) => item.id),
      );
      const additions = milestones.filter((_, i) => !current[i]);
      if (additions.length) await this.db.milestones.bulkAdd(additions);
    });
  }

  async snapshot(now = Date.now()) {
    return this.db.transaction("r", this.tables, () => this.readSnapshot(now));
  }

  async report(now = Date.now()) {
    return this.db.transaction("r", this.tables, () =>
      this.readSnapshot(now, true),
    );
  }

  async decide(id: string, decision: Decision, now = Date.now()) {
    if (!permittedActions.includes(decision))
      throw new ReviewError("الإجراء غير صالح.");
    return this.db.transaction("rw", this.tables, async () => {
      const existing = await this.db.recommendationHistory.get(id);
      if (existing) return existing;
      const snapshot = await this.readSnapshot(now);
      const proposal = snapshot.proposal;
      if (!proposal || proposal.id !== id)
        throw new ReviewError("تغيّرت التوصية. راجع الاقتراح الحالي.");
      const effectiveDay =
        decision === "accept"
          ? await this.apply(proposal, snapshot.series, now)
          : null;
      const record = {
        id,
        series: proposal.series,
        decision,
        day: snapshot.today,
        effectiveDay,
        action: proposal.action.type,
        decidedAt: now,
      };
      await this.db.recommendationHistory.add(record);
      return record;
    });
  }

  private async readSnapshot(now: number, includeToday = false) {
    const today = reviewDay(now);
    const yesterday = addDays(today, -1);
    const through = includeToday ? today : yesterday;
    const [
      settings,
      profiles,
      decisions,
      milestones,
      reflections,
      prayerSettings,
      prayerTargets,
      prayerRecords,
      fridayChoices,
      azkarRecords,
      quranRecords,
      quranGoals,
      fridayRecords,
      activityVersions,
      activeAgenda,
    ] = await Promise.all([
      this.settings(),
      this.db.growthProfiles.toArray(),
      this.db.recommendationHistory.toArray(),
      this.db.milestones.toArray(),
      this.db.weeklyReviews.orderBy("week").reverse().toArray(),
      this.prayer.settings(),
      this.db.prayerTargets.orderBy("effectiveDay").toArray(),
      this.db.prayerRecords.where("day").belowOrEqual(through).toArray(),
      this.db.fridayChoices.toArray(),
      this.db.azkarDays.where("day").belowOrEqual(through).toArray(),
      this.db.quranDays.where("day").belowOrEqual(through).toArray(),
      this.db.quranGoals.orderBy("effectiveDay").toArray(),
      this.db.fridayDevotion.where("day").belowOrEqual(through).toArray(),
      this.db.activityVersions.orderBy("effectiveDay").toArray(),
      this.activity.plan(yesterday, addDays(today, 5)),
    ]);
    const firstActivityDay = minimumDay(
      activityVersions.map((item) =>
        item.effectiveDay > item.startDay ? item.effectiveDay : item.startDay,
      ),
    );
    const activityDays =
      firstActivityDay && firstActivityDay <= through
        ? (await this.activity.plan(firstActivityDay, through, "history")).days
        : [];
    const { series, obligatoryDays } = projectHistory({
      today,
      now,
      includeToday,
      prayerSettings,
      prayerTargets,
      prayerRecords,
      fridayChoices,
      azkarRecords,
      quranRecords,
      quranGoals,
      fridayRecords,
      activityVersions,
      activityDays,
      yesterdayItems: activeAgenda.days[0]?.items ?? [],
    });
    const commitments = new Set(
      activeAgenda.days
        .slice(1)
        .flatMap((day) =>
          day.items
            .filter(
              (item) =>
                item.definition.lifecycle === "active" &&
                !["paused", "exempt", "notApplicable", "moved"].includes(
                  item.state,
                ),
            )
            .map((item) => item.definition.id),
        ),
    ).size;
    const proposal = includeToday
      ? null
      : recommend({
          today,
          series,
          settings,
          profiles,
          decisions,
          obligatoryDays,
          commitments,
          canActivate: !activityVersions.some(
            (item) => item.templateId === "dua",
          ),
        });
    const earned = series.flatMap(
      (item) =>
        analyze(
          includeToday
            ? { ...item, days: item.days.filter((entry) => entry.day < today) }
            : item,
        ).achievements,
    );
    const notSaved = earned.filter(
      (item) => !milestones.some((saved) => saved.id === item.id),
    );
    return {
      today,
      settings,
      profiles,
      proposal,
      decisionToday: decisions.some((item) => item.day === today),
      series,
      commitments,
      reflections,
      milestones: [...milestones, ...notSaved],
      notSaved,
      targetVersions: { prayerTargets, quranGoals, activityVersions },
    };
  }

  private async apply(proposal: Recommendation, series: Series[], now: number) {
    const tomorrow = addDays(reviewDay(now), 1);
    const action = proposal.action;
    switch (action.type) {
      case "keep":
        return null;
      case "prayer": {
        const targets = await this.prayer.targets(tomorrow);
        await this.prayer.saveSettings(
          await this.prayer.settings(),
          { ...targets, [action.field]: action.target } as PrayerTargets,
          now,
        );
        break;
      }
      case "quran":
        await this.devotion.saveReadingGoal(action.goal, now);
        break;
      case "activate": {
        const template = deeds.find((item) => item.id === action.template);
        if (!template) throw new ReviewError("تعذّر العثور على العمل الصالح.");
        await this.activity.saveDefinition(
          {
            ...newActivity("deed", tomorrow),
            ...template.details,
            name: template.name,
          },
          { now, templateId: template.id, prospective: true },
        );
        break;
      }
      case "activity":
      case "frequency": {
        const item = series.find((item) => item.id === proposal.series);
        const current = item?.activity;
        if (!item || !current) throw new ReviewError("تعذّر العثور على النشاط.");
        const lastCompleted = item.days.findLast(
          (entry) => entry.status === "completed",
        )?.day;
        const change =
          action.type === "activity"
            ? { target: action.target }
            : {
                recurrence: {
                  type: "interval",
                  interval: action.interval,
                } as const,
                startDay: [
                  tomorrow,
                  lastCompleted
                    ? addDays(lastCompleted, action.interval)
                    : tomorrow,
                ]
                  .sort()
                  .at(-1)!,
              };
        await this.activity.saveDefinition(
          { ...current, ...change },
          { id: current.id, now, prospective: true },
        );
      }
    }
    return tomorrow;
  }

  private get tables() {
    return [
      this.db.growthSettings,
      this.db.growthProfiles,
      this.db.recommendationHistory,
      this.db.milestones,
      this.db.weeklyReviews,
      this.db.prayerSettings,
      this.db.prayerTargets,
      this.db.prayerRecords,
      this.db.fridayChoices,
      this.db.azkarDays,
      this.db.quranDays,
      this.db.quranGoals,
      this.db.fridayDevotion,
      this.db.devotionPreferences,
      this.db.activities,
      this.db.activityRecords,
      this.db.activityVersions,
      this.db.plannerSettings,
      this.db.hijriAdjustments,
    ] as const;
  }
}
