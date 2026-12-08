import { addDays } from "./dates";
import {
  analyze,
  counts,
  eligible,
  type Counts,
  type DecisionRecord,
  type GrowthProfile,
  type GrowthSettings,
  type ProposalAction,
  type Reason,
  type Recommendation,
  type Series,
} from "./consistency";
import { goalLimits } from "./quran";

interface Evaluation {
  today: string;
  series: Series[];
  settings: GrowthSettings;
  profiles: GrowthProfile[];
  decisions: DecisionRecord[];
  obligatoryDays: Series[];
  commitments: number;
  canActivate: boolean;
}
const allow = (item: Counts, threshold: number) =>
  item.rate !== null && item.rate * 100 >= threshold;
const setbacks = (item: Counts) => item.missed + item.partial + item.postponed;

function quantity(
  item: Series,
  direction: "grow" | "reduce",
): ProposalAction | undefined {
  const sign = direction === "grow" ? 1 : -1;
  if (
    (item.group === "duha" || item.group === "witr") &&
    item.target !== undefined
  ) {
    const field = item.group;
    if (direction === "grow" && field === "witr" && item.target < 3)
      return undefined;
    const target = item.target + sign * 2;
    if (
      target >= (field === "duha" ? 2 : 1) &&
      target <= (field === "duha" ? 8 : 7)
    )
      return { type: "prayer", field, target };
  }
  if (item.quranGoal) {
    const goal = item.quranGoal;
    const step = Math.min(
      goal.unit === "minutes" ? 5 : goal.unit === "verses" ? 3 : 1,
      Math.max(1, Math.floor(goal.target * 0.1)),
    );
    const target = goal.target + sign * step;
    if (target >= 1 && target <= goalLimits[goal.unit])
      return { type: "quran", goal: { ...goal, target } };
  }
  const activity = item.activity;
  if (activity && activity.kind !== "task") {
    if (
      direction === "reduce" &&
      activity.target > Math.max(activity.minimum, 0.01)
    ) {
      const target = Math.max(
        0.01,
        activity.minimum,
        Math.round(activity.target * 0.8 * 100) / 100,
      );
      if (target < activity.target) return { type: "activity", target };
    }
    if (
      direction === "grow" &&
      activity.templateId === "learning" &&
      activity.unit === "دقيقة" &&
      activity.target <= 9995
    ) {
      return {
        type: "activity",
        target:
          activity.target +
          Math.min(5, Math.max(1, Math.floor(activity.target * 0.15))),
      };
    }
    if (
      direction === "grow" &&
      activity.templateId === "charity" &&
      activity.recurrence.type === "interval" &&
      activity.recurrence.interval > 2
    ) {
      return { type: "frequency", interval: activity.recurrence.interval - 1 };
    }
  }
  return undefined;
}

export function recommend(input: Evaluation): Recommendation | null {
  const { today, settings, profiles, decisions } = input;
  if (decisions.some((entry) => entry.day === today)) return null;
  const enabled = (id: string) =>
    !decisions.some(
      (entry) =>
        entry.series === id &&
        (entry.decision === "suppress" ||
          entry.day >
            addDays(
              today,
              -(entry.decision === "later" ? 7 : settings.cooldownDays),
            )),
    );
  const make = (
    item: Series,
    action: ProposalAction,
    direction: Recommendation["direction"],
    reason: Reason,
    evidence: Counts,
    window: number,
    basis?: string,
  ): Recommendation => ({
    id: [today, item.id, action.type, direction, JSON.stringify(action)].join(
      "|",
    ),
    series: item.id,
    title: item.title,
    action,
    reason,
    direction,
    evidence,
    window,
    ...(basis ? { basis } : {}),
  });
  const required = input.obligatoryDays.map((item) => ({
    item,
    summary: analyze(item).recent,
  }));
  const issue = required
    .filter(
      ({ item, summary }) =>
        enabled(item.id) &&
        (summary.missed || summary.partial || summary.postponed),
    )
    .sort(
      (a, b) =>
        setbacks(b.summary) - setbacks(a.summary) ||
        a.item.id.localeCompare(b.item.id),
    )[0];
  if (issue)
    return make(
      issue.item,
      { type: "keep" },
      "keep",
      "obligatory",
      issue.summary,
      7,
    );

  // A missing required record prevents growth without being classified as a missed prayer.
  const readyForGrowth =
    required.length === 5 &&
    required.every(
      ({ summary }) =>
        summary.eligible === 7 &&
        !summary.unrecorded &&
        !setbacks(summary) &&
        allow(summary, settings.percent),
    );
  const noRecentGrowth = !decisions.some(
    (entry) =>
      entry.decision === "accept" &&
      entry.action !== "keep" &&
      entry.day > addDays(today, -settings.cooldownDays),
  );
  const overloaded =
    settings.capacity === "limited" ||
    input.commitments > settings.maxCommitments;
  const options = input.series
    .filter(
      (item) =>
        item.group !== "obligatory" &&
        !item.pending &&
        enabled(item.id) &&
        (!item.activity || item.activity.lifecycle === "active"),
    )
    .map((item) => ({
      item,
      metrics: analyze(item),
      profile: profiles.find((profile) => profile.id === item.id)?.difficulty,
    }));
  const easier = options.find(
    ({ item, metrics, profile }) =>
      quantity(item, "reduce") &&
      metrics.middle.eligible >= 4 &&
      setbacks(metrics.middle) >= 2 &&
      (profile === "difficult" || overloaded) &&
      !allow(metrics.middle, settings.percent),
  );
  if (easier)
    return make(
      easier.item,
      quantity(easier.item, "reduce")!,
      "reduce",
      "simplify",
      easier.metrics.middle,
      14,
    );

  if (readyForGrowth && noRecentGrowth && !overloaded) {
    const eligibleGrowth = options.filter(({ item, metrics, profile }) => {
      const sample = item.days
        .filter(
          (entry) =>
            eligible(entry) && (!item.changeDay || entry.day >= item.changeDay),
        )
        .slice(-settings.eligibleDays);
      const result = counts(sample);
      return (
        result.eligible === settings.eligibleDays &&
        allow(result, settings.percent) &&
        (result.achievement === null || result.achievement >= 0.85) &&
        profile !== "difficult" &&
        !metrics.recovering &&
        metrics.current >= 3 &&
        (metrics.trend ?? 0) >= -0.15 &&
        metrics.recent.postponed === 0 &&
        (!item.changeDay ||
          item.changeDay <= addDays(today, -settings.cooldownDays))
      );
    });
    for (const { item } of eligibleGrowth) {
      if (
        item.activity?.templateId === "charity" &&
        (!settings.charityGrowth || settings.capacity !== "open")
      )
        continue;
      const action = quantity(item, "grow");
      if (action)
        return make(
          item,
          action,
          "grow",
          "growth",
          counts(item.days.filter(eligible).slice(-settings.eligibleDays)),
          settings.eligibleDays,
        );
    }
    const foundation = eligibleGrowth.find(
      ({ item }) =>
        item.group === "quran" ||
        item.group === "duha" ||
        item.group === "witr",
    );
    if (
      input.canActivate &&
      settings.capacity === "open" &&
      input.commitments < settings.maxCommitments &&
      enabled("template:dua") &&
      foundation
    ) {
      return make(
        { ...foundation.item, id: "template:dua", title: "الدعاء" },
        { type: "activate", template: "dua" },
        "grow",
        "activation",
        counts(
          foundation.item.days.filter(eligible).slice(-settings.eligibleDays),
        ),
        settings.eligibleDays,
        foundation.item.title,
      );
    }
  }

  const fallback = options.find(
    ({ metrics }) =>
      metrics.recent.completed >= 2 &&
      (metrics.recovering || (metrics.trend ?? 0) >= 0.2 || overloaded),
  );
  return fallback
    ? make(
        fallback.item,
        { type: "keep" },
        "keep",
        overloaded ? "capacity" : "recovery",
        fallback.metrics.recent,
        7,
      )
    : null;
}

export function motivationalMessage(series: Series[]) {
  const evidence = series.map(analyze);
  if (evidence.some((item) => item.recovering))
    return "أحسنت العودة بعد الانقطاع. أكمل بما يناسب وقتك اليوم.";
  if (
    evidence.some(
      (item) => item.recent.eligible === 7 && item.recent.completed === 7,
    )
  )
    return "حافظت على أحد أهدافك في آخر سبعة أيام مجدولة له. يمكنك الاستمرار بالقدر نفسه.";
  if (evidence.some((item) => (item.trend ?? 0) >= 0.2))
    return "تُظهر سجلاتك تقدّمًا في أحد الأهداف. خذ وقتك لتثبيت ما يناسبك.";
  return "ابدأ اليوم بخطوة صغيرة تستطيع تكرارها.";
}
