# Implementation roadmap

| Phase | Scope                                                            | Acceptance                                                                                                                                                                   |
| ----- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Architecture, navigation, visual system, persistence, PWA, tests | Five accessible Arabic RTL tabs, persisted appearance settings, Baghdad date display, install metadata, offline reload and automated checks                                  |
| 2     | Ramadi timetable and prayer tracking                             | Verified workbook extraction, adjustments and leap fallback, independent Sunnah and obligatory tracking, Duha and overnight Witr, Friday substitution, historical correction |
| 3     | Azkar, Quran, Friday program                                     | Reviewed bundled texts with provenance, durable counters and reading position, targets, bookmarks, Khatmah and Friday history                                                |
| 4     | Timeline, tasks, habits, deeds                                   | CRUD, recurrence, subtasks, measurement, lifecycle, eligible fasting dates, prayer-relative scheduling and unified separate progress                                         |
| 5     | Consistency, recommendation, motivation, review                  | Eligible-day metrics and milestones, one explainable recommendation, cooldowns, prospective goal changes and weekly reflection                                               |
| 6     | Reports, history, settings, backup                               | Period filters, charts and grids, distinct record states, corrections, comprehensive settings and validated atomic restore                                                   |
| 7     | Web Push                                                         | Authenticated device lifecycle, D1 schedules, quiet-hour rules, minute Cron, retries, deduplication, deep links and test push                                                |
| 8     | Release readiness                                                | Security and accessibility review, performance and integration checks, real iPhone verification and user-approved deployment                                                 |

Every phase ends with a status report and an explicit user approval gate before the next phase.
