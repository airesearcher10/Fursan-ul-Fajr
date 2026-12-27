# فرسان الفجر — Fursan-ul-Fajr v2.2.0

اردو، RTL، موبائل دوست نجی عبادات ٹریکر۔ Node.js server foundation with the existing browser-based tracker unchanged.

## Run locally

Requires Node.js 22 or newer. No third-party runtime dependencies.

```sh
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. The server uses the host-provided PORT environment variable when set. GET /api/health returns JSON identifying the Node.js runtime.

## Hostinger deployment

Use the Node.js Web App deployment type (not the PHP/HTML Git integration), connect this repository, select branch main, and retain the existing domain when possible. Recommended settings:

- Framework preset: Other
- Runtime: Node.js 22.x (or 24.x)
- Root directory: repository root
- Package manager: npm
- Build command: npm run build
- Entry file: server.js (app.js and index.js are compatible fallback entry files)
- Start command, if requested: npm start
- PORT: supplied by the hosting runtime; local default 3000

Auto-deployment on main requires an existing configured Node.js hosting connection. A push does not itself convert a static hosting service to Node.js. Serve over HTTPS for service-worker registration. The health endpoint must respond with JSON, not an HTML fallback.

## Features

Daily prayer states, Quran and dhikr, fasting, custom habits, calendar, 7/30/90-day reports, JSON backup and CSV export. Additional modules: AlAdhan prayer times or manual schedule, foreground reminders, qada balance and daily target, Quran reading plan, ethical reflection, Ramadan tracking, and private mentoring notes.

Optional prayer details: first takbir for congregation, pre-prayer Sunnah/voluntary prayer and post-prayer Sunnah where appropriate. Morning/evening adhkar use the existing habit fields; Witr is separate from obligatory totals. Reports include rolling ranges, Monday-based calendar weeks, calendar months and inclusive custom date ranges up to 3660 days, with full-record and selected-window CSV exports. No numeric spiritual score or punishment for missing entries.

## Privacy and migration

The frontend, service worker, manifest and storage key are unchanged. Data stays in localStorage on the current browser and origin; changing domain, protocol or port changes the origin. Export a JSON backup before migration and restore on the new origin if needed. The server serves only the public app assets and a health endpoint; no worship records are transmitted to it.

No cloud sync, database, account authentication, shared groups, mentor dashboard, background notifications or adhan playback yet. Prayer-time requests send city/country and calculation preferences to AlAdhan, not worship logs. Verify times with a trusted local timetable. Foreground reminders assume the device clock matches the selected city's time. JSON and CSV exports are unencrypted. Legacy v1 JSON can be imported; the new optional prayerDetails fields are additive and older aggregate habits are never inferred as specific prayer details. Keep a backup and use a newer build: older software may discard the new optional fields on import or reload. Spiritual merit is not calculated.

## Verification

Run npm test to check HTTP responses, app byte preservation, PWA asset MIME types, the health endpoint, HEAD handling, restricted routes, and rejected write methods. The new server and tests were exercised on Node.js 22 with local asset fixtures; four additional startup tests verify direct execution, module loading, and both fallback entry files. All ten tests passed on Node.js 22 using local asset fixtures. Production HTTP, actual mobile installation, offline behavior and Hostinger deployment require live verification.

## Troubleshooting a 503

Check the latest deployment's build status and runtime logs first. If the startup file is wrong, set it to server.js; app.js and index.js are also valid. Do not set a fixed PORT if the hosting runtime supplies it. No generated output directory is needed. This release removes the main-module-only startup guard, so a hosting launcher can also load the entry using require(). If 503 persists, check plan resource usage and runtime errors before changing more code. Restart only this app first, because stopping all hosting processes also affects other websites.

## Android and Google Play preparation
See [release checklist](docs/PLAY_STORE.md). Android project at android/ uses the same committed web assets in an offline-first local WebView. Its records are separate from the website; transfer with JSON backup. The public privacy policy is at /privacy.html. Build workflow produces an unsigned release AAB and debug APK; final release signing and device testing are mandatory before upload.