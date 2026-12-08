# يومي | Yawmi

Arabic-first local PWA for a personal daily routine. The local schedule, reports and backups work offline, with optional Web Push for the installed PWA. All personal data is stored on the device. See [ROADMAP.md](ROADMAP.md) and [PROGRESS.md](PROGRESS.md).

## Development

Use Node.js 22.12+ or 24 LTS.

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Verify with `npm run check`, `npm test` and `npm run build`. Install a Playwright browser with `npx playwright install chromium` and run `npm run test:e2e`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use a compatible system Chromium.

## Installation and deployment

Test the service worker with `npm run build` and `npm run preview`. A physical iPhone needs a reachable HTTPS origin. In Safari open the app, use Share → Add to Home Screen, then launch from its icon. Open the installed app online once so its static assets can be cached. Local privacy mode and storage eviction can affect persistence.

When deployment is explicitly authorized, Cloudflare Pages can build with `npm run build` and publish `dist`. The security headers are in `public/_headers`. Push infrastructure requires a separately configured Worker and D1 binding. See [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md).

## Physical iPhone release verification

On iOS 16.4 or newer, install from Safari over HTTPS and open from the Home Screen. Verify Arabic layout, tap targets and scrolling near the notch and home indicator. Check VoiceOver reading order, light and dark appearance, and larger text. Give the first launch time to cache the app. Then enable Airplane Mode, relaunch and record an activity. Reopen the app and confirm the record persisted. When installing an update over an existing copy, verify that its historical records are still present.

On an authorized HTTPS deployment with Web Push configured, test from **الإعدادات → الإشعارات** with network access and the screen locked. Test a scheduled activity separately by tapping its notification and verifying the relevant record opens. Record the iOS version, installation mode and actual outcome in [PROGRESS.md](PROGRESS.md).

## Prayer tracking

The **اليوم** tab shows the next prayer and today's schedule. Use **العبادات** to open a historical day, record or correct a prayer, or choose Friday prayer for a specific Friday. After midnight and before Fajr, **تسجيل وتر الليلة الماضية** opens the prior worship day. Recording uses Baghdad time. **الإعدادات** contains prayer-minute adjustments, Friday time, leap-day policy and personal targets. New targets take effect the following Baghdad day. The source and extraction procedure are documented in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Azkar, Quran and Friday

The **اليوم** and **العبادات** tabs link to Azkar, Quran and the Friday program. Azkar counters automatically advance and save after each tap. The Quran reader records a selected passage or an explicitly entered duration. It saves a resume position and bookmarks, and tracks each Khatmah separately. Configure reading targets and Friday reminder times in **الإعدادات**. Friday reminders appear as a local schedule and can be delivered through Web Push when configured.

## Tasks, habits and optional good deeds

Add a task or habit from **اليوم** or **المهام**. **المهام** has a daily view, a Sunday–Saturday weekly view, and a management view with filters, pause, resume, editing and archive. Open an activity to record its measurement and checklist, postpone it, or reschedule it. The archive removes an activity from the live schedule and retains its historical records.

Open **مكتبة الأعمال الصالحة** from **اليوم** or **العبادات**. The library offers optional templates and a custom form. Templates enter the schedule when saved and can be paused independently. Dates use Baghdad civil time. In settings the local Hijri date can be adjusted by up to two days. Voluntary fasting follows that calendar, excludes Eid and Tashriq dates, avoids a separate optional fast during Ramadan, and displays only one planned fast on an overlapping day.

A reminder offset previews the local reminder time. Enabling notifications on a configured build sends it through Web Push.

## Weekly review and consistency

Open **التقارير** for the weekly review. Choose a week, compare recorded completion with the preceding period, see items with recorded setbacks and save a reflection on the device. The consistency section displays each activity’s streaks, personal milestones and recent calendar. **الإعدادات** controls the review schedule, growth criteria, difficulty, capacity and motivational messages. When a recommendation includes a change, approval applies it to future dates beginning the next Baghdad day.

## Notifications

Open **الإعدادات → الإشعارات** to configure prayer and devotional reminders, quiet hours, permissions and test delivery. Personal reminder offsets are in each activity’s editor. Browser delivery on iPhone requires a Home Screen install and network access. See [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) for running the emulator and the separate authorized Cloudflare setup.

## Reports and historical corrections

Use **التقارير → الفترات والسجل** for day, week, month and year views. Select a category or activity to see its independent trend, calendar, recorded quantities, targets and milestones. Open a day’s records to correct prayers, tasks and optional activities, update Azkar counts, edit Quran sessions or update a Friday check-in. Current periods show the evidence available so far.

## Backups

Open **الإعدادات → النسخ الاحتياطي والبيانات**. **تصدير نسخة JSON** downloads a full local backup including settings, histories, target versions, notes and reflections. Save it somewhere private. Browser storage can be cleared or evicted. Files are plaintext, so they can be read by anyone with access.

To restore, select **معاينة نسخة واستعادتها**, choose the original JSON file and review its inventory. Explicitly confirm replacement of all current local data, then select **استعادة النسخة**. Validation checks the supported format, version, corpus hashes, field values, uniqueness and references. If validation or the replacement transaction fails, current data is retained. Backups up to 64 MiB are supported.

For a local reset, export a backup first if desired, then use **حذف البيانات المحلية** and enter the shown confirmation phrase. Reset restores default preferences and retains the app and its bundled offline sources.
