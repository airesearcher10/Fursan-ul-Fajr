# فرسان الفجر — Fursan-ul-Fajr v2.0

اردو، RTL، موبائل دوست نجی عبادات ٹریکر۔

## Deployment
Serve the repository root as static files over HTTPS. No database, Node server or build step required. Open index.html. The service worker caches the app shell after an online visit. Installability varies by browser.

## Features
Daily prayer states, Quran and dhikr, fasting, custom habits, calendar, 7/30/90-day reports, JSON backup and CSV export. Additional modules: AlAdhan prayer times or manual schedule, foreground reminders, qada balance and daily target, Quran reading plan, ethical reflection, Ramadan tracking, and private mentoring notes.

## Privacy and limitations
Data stays in localStorage on the current browser. No cloud sync, account authentication, shared groups, mentor dashboard, background notifications or adhan playback. Prayer-time requests send city/country and calculation preferences to AlAdhan, not worship logs. Verify times with a trusted local timetable. Foreground reminders assume the device clock matches the selected city's time. JSON and CSV exports are unencrypted. Legacy v1 JSON can be imported. Spiritual merit is not calculated.

## Verification
JavaScript syntax, legacy import, qada and Quran plan calculations, unrecorded prayer report and all nine view render functions were tested using a DOM stub. Real-browser interactions, live AlAdhan connectivity, HTTPS installation and offline behavior require deployment testing.
