# Architecture

## Browser

React screens consume typed repositories. Phase 1 persists a singleton preferences record in a versioned Dexie database. UI changes go through validated writes and apply after persistence. The Arabic shell uses local IBM Plex Sans Arabic, Tailwind semantic tokens and a shadcn-style Radix dialog. Hash routes preserve browser history and work with a single app shell offline. Workbox precaches compiled assets and uses a navigation fallback. Updates remain waiting until the user requests a reload. No personal records are stored in the service worker cache.

Use Baghdad calendar keys (`YYYY-MM-DD`) for worship days and UTC instants for completions and notification times. Keep Gregorian recurrence calculations on civil dates. Treat adjusted Hijri dates as scheduling inputs and record the calendar configuration used. Generate each instance ID from a stable definition ID and intended worship day, accounting for overnight windows. Sunday or other review boundaries should be explicit settings. Timetable assets use recurring month/day keys and minute values. Prayer-relative events resolve anchors on demand so adjustments propagate.

## Phase 2 prayer model

The workbook extraction runs offline at development time and the compiled app bundles the recurring timetable. At runtime, pure functions resolve Baghdad instants from civil-day keys, apply individual minute offsets and construct ordered prayer slots. The light-weight calendar helpers use Intl timezone data. Duha opens after adjusted sunrise plus its margin and closes before adjusted Dhuhr minus its margin. Witr spans adjusted Isha through the following adjusted Fajr. The same prayer list powers Today and the history editor.

Dexie v2 adds a singleton prayer settings record, effective-day target versions, Friday selections keyed by worship day and prayer records uniquely keyed by `[day+slot]`. The Friday/Dhuhr alternative shares the required midday slot. On Fridays the ordinary Dhuhr Sunnah entries are omitted, and configured Friday nafl entries are available when Jumuah is selected. The midday variant is guarded against changes with existing associated records. Existing dates use the target effective on the worship day, with a snapshot on every saved record. Clock settings apply immediately to displayed agendas. Saved performance timestamps stay unchanged.

## Phase 3 devotional records

Dexie v3 adds Azkar progress keyed by day and group. A transaction guards each counter against stale item IDs, advances to an incomplete item and records completion when all counters reach their sourced limits. Undo preserves the most recent twenty taps locally and reopens completed groups when needed. Quran rendering reads a byte-for-byte offline text asset and a separate index for surah, verse and Madani page boundaries.

Quran reading sessions have unique IDs. Each write atomically updates the day goal snapshot, merged verse ranges, reading minutes, position and active Khatmah. Daily verse ranges are a union so repeated verses do not inflate verse or page totals. Pages count only when all their verses are covered on the same day. Duration records are explicit user input. The next-day effective target versions keep earlier history intact. Bookmarks are independent of the resume cursor. Completed Khatmah records persist when starting the next cycle.

Friday history merges explicit local check-ins with full Al-Kahf coverage on the same Baghdad Friday. The Friday UI displays the latest eight dates and accepts earlier Friday dates for review. Reminder plans use a fixed morning time, adjusted Asr, and offsets before adjusted Maghrib. An offset landing outside Asr–Maghrib is shown as unavailable. Phase 3 displays this schedule and persists enable flags. Delivery remains in Phase 7. Daily Azkar context uses adjusted Fajr and Asr, plus ten minutes before the configured bedtime anchor.

## Phase 4 planner and timeline

Dexie v4 stores stable activity identities, dated definition versions, occurrence records and local planner settings. Recurrence is deterministic from the activity definition and Baghdad civil day. Rules cover one-off, daily, selected weekdays, monthly dates, adjusted Hijri dates and custom day intervals. Monthly day 31 simply has no occurrence in a month without a day 31. Sunday starts the weekly task view.

An occurrence is keyed by definition ID and original day. Rescheduling atomically changes its displayed day or time, retaining the source marker and one record. A natural recurrence at a destination selected for a move is detected before writing. Completed and partial records stay attached to their original occurrence. Each saved record snapshots the definition (including its goal and checklist). Edits, pause, resume and archive start a dated version. Archiving hides pending rows and keeps recorded history directly accessible by earlier date and through restore.

Fixed times and prayer, sunrise, wake and bedtime anchors resolve locally. Flexible windows can cross midnight and use the following civil day’s anchor, including for Qiyam. Prayer-relative plans recompute when prayer settings, Friday prayer selection or the explicit leap-day fallback change. Missing source times leave the activity without a timed reminder. An overnight entry remains attributed to the intended activity date.

Voluntary fasts use adjusted Umm al-Qura dates and the timetable’s Fajr–Maghrib interval. The scheduler excludes 1 Shawwal and 10–13 Dhu al-Hijjah, avoids scheduling a separate voluntary fast in Ramadan, and resolves simultaneous planned fasts to a single visible slot by preserving an existing entry first and then applying list order. Changes to the Hijri adjustment create dated versions. The fast flags and templates are personal tracking options and start disabled. No optional template is inserted by migration.

Today merges sorted prayer, Azkar, Quran, Friday and personal rows. Religious and personal progress remain independent. Future reminder delivery can consume the resolved UTC timestamp without sending descriptions, quantities, subtasks or notes.

## Phase 5 consistency history

Dexie v5 adds singleton growth preferences, activity difficulty, recommendation decisions, dated milestones and weekly reflections. A read transaction projects actual evidence from prayer, Quran, Azkar, Friday and activity data. Historical task projection reuses recurrence and fasting rules while skipping runtime schedule calculations for historical rows; the latest overnight windows still use the live timetable. The projection keeps versioned goals separate from the original amount that was recorded. Acceptance and decision persistence share a transaction. See [RECOMMENDATION_ENGINE.md](RECOMMENDATION_ENGINE.md).

## Phase 6 reports and backups

Period reports reuse the history projection for independent worship and personal categories. Day, week, month and calendar-year bounds use civil dates. The ongoing day is included in reporting and excluded from recommendation evidence. Day detail resolves its existing editors from a date-specific route. Report charts use labelled HTML controls and numeric text.

Dexie v6 indexes the Quran session’s Khatmah association. Migration matches previous sessions to stored cycle timestamps and coverage, leaving ambiguous or outside-cycle readings unattached. Corrections atomically rebuild the affected daily snapshot and the associated cycle while retaining the day’s goal and leaving the current reader position alone. New historical sessions count toward their selected civil day as manual entries. Azkar corrections update repetition counts and recompute completion while retaining the pinned reference content.

The portable JSON format has its own version (format 1) and identifies schema version 6 and the pinned content sources. An explicit table allowlist covers every personal table now present. A read transaction captures a consistent snapshot. The preview validates the bounded file, primary-key uniqueness, references, and derived daily Quran totals with strict runtime schemas. The restored source is validated again before one replacement transaction. Static text and timetable assets remain bundled with the app; no push credentials or caches are included. Reset clears the same local tables only after the confirmation phrase is entered.

## Phase 7 push boundary

Dexie v7 adds portable notification preferences. A separate browser database holds device-only capabilities, an opaque ID salt and deep-link lookup. The schedule projection passes UTC instants and salted identifiers to the Worker. Quiet hours and completion checks are computed locally from Baghdad time and the underlying activities. The local service worker maps push clicks through the in-app routing resolver, with Today as the fallback when a link is unavailable.

D1 stores subscriptions, job leases and delivery state. The Worker validates the endpoint and authenticated device before each operation and uses revision-controlled schedule replacement. It encrypts APNs-compatible Web Push with VAPID and manages retries and expiration. The deployment only configures approved origins. See [NOTIFICATIONS.md](NOTIFICATIONS.md).

## Persistence as domains are introduced

| Domain                | Records and keys                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Definitions           | Stable activity IDs with category, anchors, recurrence, timezone, validity, activation and reminder settings                  |
| Instances and history | Unique definition/date keys, eligibility and explicit status, actual amount, completion instant and notes                     |
| Prayer                | Unique prayer slot/date keys, prayer variant and actual rak’ahs, with Friday substitution applied to the required midday slot |
| Azkar and Quran       | Versioned local content IDs, group/date counters, reading sessions, bookmarks and position                                    |
| Goals                 | Goal IDs and uniquely effective-dated versions. Existing scheduled records retain their target                                |
| Review                | Recommendation events, milestones and one reflection per review period                                                        |
| Settings              | Singleton preferences, source settings and local push preferences                                                             |

Add tables through explicit Dexie versions and test migrations with previous data. Multi-record operations use transactions. Compute reports from historical eligibility and targets. Restore validates version, schema, uniqueness and references before a single atomic replacement transaction. Credentials are local secrets and are excluded from portable backups.

## Optional push service

Cloudflare Pages serves static assets. The separately configured Worker accepts validated, authenticated opt-in device operations and stores minimal schedules in D1. UTC cron selects due jobs. Worker claims, retry leases and unique identifiers prevent concurrent duplicate processing. Push payloads use generic Arabic copy and opaque routing identifiers. See NOTIFICATIONS.md for the infrastructure boundaries.
