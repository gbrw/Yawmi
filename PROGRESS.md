# Project progress

## Production follow-up · 2026-12-10

- Published the PWA on Cloudflare Workers with static assets and deployed a separate Web Push Worker with D1 and minute Cron. Preserved the GitHub build path and scoped the production push origin to the deployed app.
- Verified production device registration and revocation, the trusted-origin key endpoint, and rejection of a foreign origin. Resolved a transport failure and verified that Apple accepted test deliveries. The owner reported that notifications were working after the compact-payload and display-test update. Physical Safari coverage beyond that report remains unverified.
- Confirmed that the user's reminder schedule is stored on the server alongside successful test delivery outcomes. The last push change passed 59 Vitest tests, six targeted Chromium checks, TypeScript, lint, formatting and production build.

## Phase 8 local release checks · v0.8.0

- Isolated the per-second prayer countdown from timeline rendering. Display clocks pause in a hidden document and refresh immediately when visible. The Quran reader loads its own font CSS, with the reader and font still precached for offline use.
- Made the notification click choose one navigation path. A delayed route lookup can no longer override navigation to a different screen. Unknown or expired links open Today.
- Reused the global Pages security headers in production preview so the browser tests exercise the CSP. Tested RTL, keyboard navigation and skip focus, labelled countdown, offline use and local notification behavior in Chromium.
- Rechecked workbook and Quran source hashes. The original XLSX and bundled Quran text match the documented sources. Eight sampled text/background token pairs measured between 5.80:1 and 15.37:1 across both themes.

| Phase 8 verification                              | Result                                                                                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript, ESLint, Prettier and production build | Passed. Workbox precached 40 entries                                                                                                                               |
| Vitest                                            | 59 passed across 12 test files                                                                                                                                     |
| Playwright                                        | 42 passed across two Chromium iPhone viewport profiles                                                                                                             |
| Full npm audit                                    | Zero known vulnerabilities reported                                                                                                                                |
| Configured build and local Worker                 | Passed. Configured CSP allowed only self and the selected loopback Worker. The workerd/D1 smoke confirmed registration, sync, rotation, revoke and cascade cleanup |

Physical iPhone, VoiceOver and provider delivery with the screen locked remain unverified. An approved HTTPS environment and access to an iPhone are required for those checks. No external deployment or Cloudflare provisioning occurred. The physical-device procedure is documented in README.md and docs/NOTIFICATIONS.md.

## Phase 7 complete locally · v0.7.0

- Added independent reminders for prayers, worship, Friday activities, the weekly review, tasks, habits and activated good deeds. Schedules derive from the authoritative timetable and Baghdad time. Quiet hours allow prayer reminders by default, and the app refreshes its 14-day schedule when records change or it reopens online.
- Added the Worker, D1 migration and minute Cron configuration. The Worker uses authenticated device credentials, revisioned schedule updates, leased delivery, retries, expired subscription cleanup, and encrypted Web Push with VAPID. The Worker receives delivery times and opaque IDs. Activity details and deep-link mappings stay on the device.
- Added Arabic settings for installation, permission, test, rotation and deactivation. Dexie v7 stores portable reminder preferences. Device credentials and subscription mappings are excluded from backups.
- Documented local setup, Cloudflare deployment commands, and iOS requirements in `docs/NOTIFICATIONS.md`.

| Phase 7 verification                                          | Result                                                                                                                                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strict TypeScript, ESLint, Prettier and Vite production build | Passed                                                                                                                                                   |
| Vitest                                                        | 59 passed across 12 suites                                                                                                                               |
| Playwright                                                    | 38 passed across two Chromium iPhone viewport profiles, including local reminder options and a synthetic push through the service worker                 |
| Local Cloudflare runtime                                      | Applied the D1 migration and verified Worker registration, schedule sync, rotation, invalidation of the old credential and revocation in workerd with D1 |
| Full npm audit                                                | Zero known vulnerabilities reported                                                                                                                      |

Real push provider delivery and a physical iPhone with the application closed or screen locked still need verification. Cloudflare resources have not been created. Phase 8 approval followed the Phase 7 review.

## Phase 6 complete · v0.6.0

- Added daily, weekly, monthly and yearly reports with date, category and activity filters. Added accessible calendars and trends, dated target versions, actual-versus-target values, personal milestones and separate excluded and unrecorded states.
- Added date-specific historical links for prayers, activities, Azkar, Quran and Friday. Azkar correction recalculates completion. Quran edits recalculate daily totals and the associated Khatmah in a transaction. Dexie v6 associates legacy sessions with recoverable Khatmah references and retains unmatched historical cycle coverage.
- Added versioned plaintext JSON backup, preview of affected data, explicit replacement confirmation, strict validation of source versions and data relationships, atomic restore, and a separate phrase-confirmed local reset. Added storage eviction guidance and source and license links in settings.
- Fixed an intermittent initial read in Quran history by issuing the three snapshot reads together. The view also provides a retry if storage is temporarily unavailable.

| Phase 6 verification                                          | Result                                                                                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Strict TypeScript, ESLint, Prettier and Vite production build | Passed                                                                                                                                     |
| Vitest                                                        | 51 passed, including round-trip backup, invalid relationships, atomic rollback, legacy Quran migration and period boundaries               |
| Playwright                                                    | 34 passed across two Chromium iPhone viewport profiles, including real file download, preview, restore, reset and editing a historical day |
| Targeted Quran history repeat                                 | 6 consecutive passes on the large iPhone viewport after the read change                                                                    |
| Full npm audit                                                | Zero known vulnerabilities reported                                                                                                        |

Physical iPhone verification and external deployment remain pending. Phase 7 approval followed the Phase 6 review.

## Phase 5 complete · v0.5.0

- Added independent 7-, 14- and 30-eligible-day histories, streaks, 30-day calendars, recovery messages and dated personal milestones from 7 through 365 days. Unrecorded eligible days are distinguished from explicit misses; paused, exempt and inapplicable days are excluded.
- Added one explainable on-device recommendation with required-prayer priority, quantity and cooldown checks, optional simplification and explicit decisions. Accepted changes start the next Baghdad day. Earlier records use their original goals and activation waits for an explicit decision.
- Added a weekly review with category-level completion and comparable elapsed dates from the previous eligible week, recorded setbacks, previous reflections and private notes. Review weekday, time, growth criteria, perceived difficulty, available capacity and motivation can be adjusted in settings.
- Migrated Dexie to v5 while preserving older data. Decision and approved target changes share one transaction and reject stale candidates.

| Phase 5 verification                                          | Result                                                                                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Strict TypeScript, ESLint, Prettier and Vite production build | Passed                                                                                                                                        |
| Vitest                                                        | 44 passed, including eligibility, dated milestones, cooldowns, interrupted streaks, equal review periods, migration and prospective decisions |
| Playwright                                                    | 28 passed across two Chromium iPhone viewport profiles, including local approval, preserved old targets and offline reflections               |
| Full npm audit                                                | Zero known vulnerabilities reported                                                                                                           |

Weekly review scheduling is local; Web Push remains in Phase 7. Physical iPhone verification and external deployment remain pending. Phase 6 approval followed the Phase 5 review.

## Phase 4 complete · v0.4.0

- Added offline task, habit and optional deed creation, editing, archiving and restoration, with daily and Sunday–Saturday weekly views, filters, priority, duration, ordering, subtasks and measurements.
- Added local recurrence for one-off dates, daily, weekly selections, monthly dates, adjusted Hijri days and custom day intervals. Schedules use fixed times, relative anchors, optional windows, local reminder offsets, and overnight attribution.
- Added 13 optional deed templates and custom deeds. Activating a template requires saving it explicitly. Optional fasting avoids conflicting active slots, Eid, Tashriq and separate voluntary fasting in Ramadan.
- Unified prayer, Azkar, Quran, Friday and personal activity rows chronologically. Added quick entries and independent progress by domain. Past unrecorded activities are distinguished from explicitly missed ones.
- Added Dexie v4 dated definitions, Hijri adjustments and occurrence snapshots. Atomic rescheduling preserves one record and the original schedule marker. Completed or partial activities keep their quantities, target and checklist history.
- Added wake, Quran and Hijri schedule settings. Bedtime remains a shared scheduling anchor. Activity reminders are stored and displayed locally. Push delivery remains Phase 7.

| Phase 4 verification                                          | Result                                                                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Strict TypeScript, ESLint, Prettier and Vite production build | Passed                                                                                                                                                 |
| Vitest                                                        | 31 passed, including recurrence, fasting dates, v3 migration, lifecycle changes and historical records                                                 |
| Playwright                                                    | 24 passed across two Chromium iPhone viewport profiles, including offline quick add and checklist, rescheduling and optional deed activation and pause |
| Full npm audit                                                | Zero known vulnerabilities reported                                                                                                                    |

Physical iPhone installation and behavior remain unverified and no external deployment was performed. Phase 5 approval followed the Phase 4 review.

## Phase 3 complete · v0.3.0

- Reviewed the proposed MIT-licensed Azkar source and shipped 18 sourced counter items for morning, evening and bedtime, including four Quran-derived items. Flagged 46 upstream rows for additional review before inclusion.
- Added large counters, persistent progress, automatic advancement and completion, previous/next navigation, undo and configurable text size. Optional vibration is available when the browser exposes it.
- Bundled the original Tanzil Uthmani text and its notice, with a validated index of 6,236 verses, 114 surahs and 604 pages. Added offline navigation, daily goals by pages/verses/minutes, reading history, bookmarks, saved position, Al-Kahf access and Khatmah tracking.
- Added a Friday program, Al-Kahf and supplication check-ins, historical Friday selection, aggregate completion for the latest eight Fridays and configurable reminder schedules derived from the local timetable.
- Migrated Dexie to v3 and verified that version 2 prayer data survives. New Quran goals take effect the next Baghdad day. Quran, Azkar and Friday screens are loaded on demand from precached assets.

| Phase 3 verification                                          | Result                                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Verbatim Quran hash and regenerated navigation index          | Passed                                                                                                                         |
| Strict TypeScript, ESLint, Prettier and Vite production build | Passed                                                                                                                         |
| Vitest                                                        | 24 passed                                                                                                                      |
| Playwright                                                    | 18 passed across two Chromium iPhone viewport profiles, including offline Quran reading, Azkar resume/undo and Friday settings |
| Full npm audit                                                | Zero known vulnerabilities reported                                                                                            |

Friday reminders are currently displayed in the application. Web Push delivery remains scheduled for Phase 7. Automated target-growth recommendations remain scheduled for Phase 5. No external deployment was performed and physical iPhone behavior remains unverified. Phase 4 approval followed the Phase 3 review.

## Phase 2 complete · v0.2.0

- Extracted 365 dates and 2,190 prayer and sunrise values from the supplied Ramadi workbook. The regenerated JSON matched the bundle and the workbook checksum was unchanged. February 29 is a duplicate padding row in the 2021 source. The app only uses neighboring data when the user selects a leap-day fallback.
- Added the Baghdad timetable, live next-prayer countdown, prayer timeline, and separate obligatory and voluntary progress in Today.
- Added a local daily and historical prayer log for each prayer slot. Records store actual time, rak’ahs, notes and explicit status. Missing records remain distinguishable from explicitly missed prayers.
- Implemented sunrise/Dhuhr margins for Duha and Isha-to-next-Fajr for Witr. The after-midnight shortcut opens the previous worship day.
- Added a per-Friday Jumuah/Dhuhr choice using one midday slot. Friday Sunnah targets start disabled, and ordinary Dhuhr Sunnah entries are omitted on Fridays.
- Added prayer settings, a versioned Dexie upgrade from Phase 1, and effective-dated personal targets. Minute changes apply immediately to displayed schedules. New targets apply from the next Baghdad day.

| Phase 2 verification                                     | Result                                                                                                          |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Regenerate and compare timetable against bundled JSON    | Passed                                                                                                          |
| Strict TypeScript, ESLint, Prettier and production build | Passed                                                                                                          |
| Vitest                                                   | 15 passed including migration, Friday, leap-day settings, Duha, Witr and historical correction                  |
| Playwright with two iPhone viewport profiles in Chromium | 12 passed including Friday correction, leap-day settings, prospective target changes and offline Witr recording |

Physical iPhone Safari and installed Home Screen behavior remain unverified. No external deployment or cloud provisioning was performed. Phase 3 approval followed the Phase 2 review.

## Phase 1 complete

- Created an isolated project at `/workspace/yawmi` after inspecting the workspace.
- Documented project requirements, phased acceptance, client and data architecture, content provenance, Web Push design and recommendation rules.
- Built the five-tab Arabic RTL shell, responsive Tailwind styling, local IBM Plex Sans Arabic, Lucide icons, accessible installation sheet and home-screen assets. The home view displays Gregorian and estimated Hijri dates in Baghdad.
- Implemented system, light and dark modes and two text sizes. Preferences are persisted through a validated repository and a versioned Dexie schema with transactional updates.
- Added a standalone manifest, Workbox precaching, an update prompt and Cloudflare Pages security-header configuration.
- Opened the attached XLSX read-only, identified its single worksheet and verified its SHA-256 stayed unchanged. Cell extraction and source validation are Phase 2 work.

## Executed verification

| Check                                     | Result                                                                                                                                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict check, ESLint, Prettier | Passed                                                                                                                                                                                                                                      |
| Vitest                                    | 5 passed across two suites. Covers Baghdad midnight and leap day, Arabic dates, preference persistence, concurrent writes and rollback                                                                                                      |
| Vite production build                     | Passed. Workbox generated the service worker and precached 18 assets                                                                                                                                                                        |
| Playwright                                | 6 passed in headless Chromium with small and large iPhone viewport profiles. Covers RTL navigation, browser history, touch target heights, keyboard dialog behavior, theme persistence, standalone manifest, offline reload and local fonts |
| Full npm audit                            | 0 vulnerabilities after scoping a patched glob override to Workbox's build dependency                                                                                                                                                       |

## Remaining and approval

At the Phase 1 review, physical iPhone and deployment work remained pending and Phase 2 awaited approval.

The shell uses hash navigation and estimated Umm al-Qura dates. The build-only glob override should be revisited when Workbox updates its upstream dependency.
