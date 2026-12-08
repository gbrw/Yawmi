# Consistency and recommendations

Phase 5 computes an independent history for each prayer slot, each Azkar group, the Quran goal, each Friday activity, and each personal activity. It reads the existing local records and requires no runtime service.

## Eligibility and evidence

- A day can be completed, partial, explicitly missed, postponed, unrecorded, paused, exempt or inapplicable. An unrecorded day inside an eligible period appears separately and reduces confirmed completion coverage. It is never recoded as missed. Paused, exempt, inapplicable and non-scheduled days are outside the denominator.
- Default worship series begin at the first locally observed record in their domain. Personal activities follow their effective definition and recurrence. The current Baghdad day is open. Overnight windows from yesterday are left open where they have not closed. Records that already exist are retained.
- Rescheduling preserves the original occurrence. Its final status counts once, on that original occurrence, and its rescheduling remains visible in postponement metrics. This avoids increasing the denominator when moving an activity to another date.
- The last 7, 14 and 30 eligible days each show confirmed completion, missing records, misses and postponements. Trend compares two adjacent seven-eligible-day samples. Actual-to-target comparisons use the individual observation’s recorded target rather than the latest setting. The daily calendar spans 30 civil dates.
- Confirmed completion extends a streak. Eligible days without confirmed completion interrupt it. The longest streak and total completed days use recorded history. Personal milestones at 7, 14, 21, 30, 60, 90, 100 and 365 are saved by activity and threshold after first discovery and retained through later interruptions. They have no religious rank or scientific meaning.

## Deterministic suggestions

- Review explicitly recorded difficulty in obligatory prayers before offering optional growth. Growth requires all five obligatory slots to have seven confirmed eligible days with no evidence gaps and no explicit setbacks. The engine may offer support for the existing goal without modifying it.
- The default optional threshold is 14 eligible days, at least 90 percent completion and 14 days since the last applicable target change or accepted change. Eligibility, threshold and cooldown can be set by the user. A stable candidate order considers difficulty, estimated capacity, active commitments, quantity coverage, trend, postponed occurrences and recovering streaks.
- Suggestions can advance one Duha or Witr step, add a small Quran or learning increment, suggest a less demanding optional quantity, keep a current goal or offer one optional supplication activity. Charity cadence is considered only when explicitly enabled and capacity is open. The new cadence starts at least its proposed interval after the most recent completed occurrence.
- A suggestion quotes its actual evidence and the displayed result is shared by Today and the weekly review. One decision can be recorded per Baghdad day. Postponement gives at least seven days before re-offering, keeping the goal uses the configured cooldown and suppression removes that activity from future suggestions.
- Acceptance revalidates the proposal against the latest data in a Dexie transaction. A successful acceptance writes the decision and new target atomically, effective from tomorrow in Baghdad. Previous target versions and completion snapshots stay intact. Repeated request IDs return the existing decision. A stale candidate never changes a goal.

## Weekly review

The preferred weekday starts a new seven-day review period. The preferred hour controls when the closed period is linked from Today. Open weeks compare only elapsed civil dates with the equivalent portion of the most recent earlier week containing eligible dates for that group. When that week differs by group, the date is shown. Worship, Quran, Azkar, Friday activities, deeds, tasks and habits remain independent. Reflections are stored by the period’s start date. The review time is local and can support delivery in Phase 7.
