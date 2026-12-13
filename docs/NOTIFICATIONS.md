# Web Push

Yawmi sends real encrypted Web Push through a separate Cloudflare Worker. The installed PWA receives push events in its service worker and displays them through the browser notification API. The app needs to open periodically to renew a rolling 14-day schedule.

## Local development

Use Node 22.12+ and install the locked dependencies. These commands run Wrangler against its local emulator and do not provision resources.

```sh
npm ci
node scripts/generate-push-keys.mjs worker/.dev.vars http://localhost:4173 mailto:you@example.com
npm run push:migrate:local
npm run push:dev
```

In a separate terminal, start a production preview. Vite's regular dev mode does not install the service worker.

```sh
export VITE_PUSH_API=http://localhost:8787
npm run build
npm run preview
```

Use the same scheme, host and port for `APP_ORIGIN` as the frontend. If using `http://127.0.0.1:4173`, generate or set `APP_ORIGIN` to that exact origin. The build adds only the configured Worker origin to the Pages Content Security Policy. With no `VITE_PUSH_API`, the default notification route is enabled only on the exact production Yawmi origin. The app still works locally and accepts reminder preferences.

Wrangler's scheduled handler can be invoked locally at `/__scheduled?cron=*+*+*+*+*` when started with `--test-scheduled`. Vitest exercises the Worker API against SQLite using the D1 migration and verifies the encrypted request separately. A local Worker can still contact an actual push provider if you register a real browser subscription and invoke the scheduled handler. Use the browser and device you intend to test.

## Authorized Cloudflare configuration

Perform the following only when external deployment and the free-tier Cloudflare resources have been approved.

1. Create a D1 database in the intended account. Set its real ID in a deployment copy of `worker/wrangler.toml` and set `APP_ORIGIN` to the frontend HTTPS origin. For the current Workers static-assets deployment this is `https://yawmi.gha22c1043.workers.dev`, with no trailing slash or hash. Set `VAPID_SUBJECT` to a reachable contact.
2. Generate production keys in a private location with `scripts/generate-push-keys.mjs`. Keep the VAPID key pair stable for that Worker. Add `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY` and `RATE_LIMIT_SECRET` through `wrangler secret put <NAME> --config worker/wrangler.toml` or the Cloudflare dashboard. The Worker exposes only the VAPID public key through the allowed-origin API. Never publish the key file.
3. Apply the migration to the approved database with `wrangler d1 migrations apply yawmi-push --remote --config worker/wrangler.toml`. Deploy the Worker with `wrangler deploy --config worker/wrangler.toml`. The configured Cron Trigger runs once per minute.
4. The current production frontend uses the public origins in `src/domain/push-deployment.ts`. For another frontend origin, set the build variable `VITE_PUSH_API` to its push Worker HTTPS origin without a trailing slash, then rebuild and publish `dist`. In Workers Builds, add this variable under the build settings rather than runtime bindings. Keep the notification Worker separate from the Worker serving the static frontend.
5. On iOS 16.4 or newer, add the app to the Home Screen from Safari. Open it from its icon. In **الإعدادات → الإشعارات** enable push and accept the iOS permission dialog. Configure a reminder and queue a test notification. With network access, check that the test arrives with the app closed and screen locked. Tap it and verify that the app opens. To test a personal activity, tap a scheduled notification and verify its specific record view.

Focus settings, permission, connectivity and push provider queues affect delivery. Cron claims due jobs at minute granularity. A queued test acknowledgment is not proof of delivery. No exact delivery time is guaranteed. After 14 days without a successful app sync, future reminders have to be regenerated from local data. Changes made offline reach the Worker when the app next has connectivity.

## Data and delivery policy

- The device sends its browser push subscription, a cryptographically random registration ID and bearer capability, UTC due times and opaque reminder IDs. The Worker stores only the capability digest. A separate device-local salt prevents deriving an activity ID from the server's job identifiers. The Worker receives no activity titles, display routes, notes, histories, goals or quantities. The service worker reads reminder names from local IndexedDB for display. A generic label is used if local metadata is unavailable.
- Capabilities can be rotated without exposing a key in the UI. The client persists pending rotation before making the request so it can recover after a lost response. Device handles, capabilities and link mappings are kept in a separate local IndexedDB database excluded from backups.
- Endpoint validation limits delivery to supported Apple, Google and Mozilla Web Push origins over HTTPS. Registration attempts are rate-limited by a short-lived HMAC of the Cloudflare client IP. Other writes have per-device limits. Credentials are required for schedule updates, inspection, rotation, test and revocation.
- D1 schedule replacement uses a revision compare-and-swap in a single transaction. Cron leases up to twelve due jobs per invocation and retries transient errors with bounded backoff. Invalid subscriptions (404/410) are removed. Terminal reminder identifiers are retained briefly, and Web Push topics and browser tags limit duplicate displays if a delivery acknowledgment is lost. Expired jobs are cleaned after roughly two days; registrations expire after 90 days without renewal or when their browser subscription expires.
- Quiet hours use Baghdad wall time and can cross midnight. Enabled prayer reminders bypass quiet hours by default, with an explicit opt-out. A test request is user-initiated and is not subject to quiet hours. Local notes are never placed in lock-screen notification bodies.
- Disabling push removes the browser subscription and revokes the server registration. Offline revocation is retried when the app next connects. Backup restoration transfers reminder preferences, while activation remains device-specific. A data reset disables push on this device.
