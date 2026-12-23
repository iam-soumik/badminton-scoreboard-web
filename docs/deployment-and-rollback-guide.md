# Deployment and rollback guide (Phase 9)

**Status:** local verification only. Do not deploy until Phase 9 manual acceptance and the dependency audit/remediation gate are completed. This guide contains future operator commands; none of the production commands were executed during Phase 9.

## 1. Release identity

- Edit `package.json` (and synchronize its lockfile version) when deliberately changing the human release number. The initial Phase 9 release number is `0.9.0`; it follows the phase number, not a previously published semver policy.
- The build plugin emits `dist/version.json` and injects the same metadata into the running app: release version, random UUID, UTC build timestamp, Git commit (when available), dirty-working-tree indicator (or unknown), production environment and Firebase project ID. Each build, including repeated builds from the same dirty checkout, receives a new UUID. Use the UUID to identify an exact build; Git commit alone does not identify an uncommitted build.
- Login and Home show the short identity; Admin has detailed identity and Check for updates. Development mode does not fetch the manifest. A different UUID means a different deployment, including a rollback to an older release.

## 2. Preconditions (Windows Command Prompt)

Prefer a maintenance window between completed matches, with the result acknowledged and all pending local recovery resolved. Do not clear browser storage or unregister service workers as a routine deployment procedure. Confirm all devices are ready and nobody is scoring, paused, transferring authority or clearing a legacy audio assignment. Ensure the release's Git state is intentional. Keep the previous Hosting release available in release history; if needed, archive the exact local `dist` outside the next build directory.

From **CMD** (not PowerShell):

```bat
cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
set VITE_USE_FIREBASE_EMULATOR=
set VITE_USE_FIREBASE_TEST_EMULATOR=
set NODE_ENV=
git status --short
npm ci
npm audit
npm audit --omit=dev
npm test
npm run test:rules
npm run test:lifecycle
npm run lint
git diff --check
git diff --cached --check
npm run build
npm run verify:production
type dist\version.json
```

Execute each command separately; stop on an unexpected nonzero exit. Production build rejects the emulator flags and cannot produce a production manifest in a nonproduction mode. `npm run verify:production` checks `.firebaserc`, `firebase.json`, `dist`, SPA rewrite, cache header policy, exact manifest shape and embedded identity, asset references/hash naming, shell-worker allowlist and obvious emulator/private-key contamination. Firebase Web SDK config is public client configuration, not a service-account key. This is a local artifact check, not an inspection of remote Hosting or a general secret scanner. Rebuild if any source/config/lockfile changes after verification. Do not deploy stale `dist`.

**Dependency gate:** both audit endpoints failed in the Phase 9 environment; see the report. Resolve applicable advisories with compatible, reviewed versions in a network-enabled environment, rerun audits, review `package-lock.json`, and repeat all tests and the build. Do not use `npm audit fix --force`. Do not expose the vulnerable Vite development server through `--host` or a network-bound host until patched. Static Hosting does not run the Vite development server.

## 3. Explicit Hosting-only deployment (future, operator action)

Only after approval, confirm the signed-in Firebase CLI account has access to the intended project and verify that `badminton-tournament-nasibpur` has the expected Hosting site. Do not select another Google account/project by accident.

```bat
firebase login
firebase projects:list
firebase hosting:sites:list --project badminton-tournament-nasibpur
npm run build
npm run verify:production
firebase deploy --only hosting --project badminton-tournament-nasibpur
```

Target: `https://badminton-tournament-nasibpur.web.app/`. The deploy command is Hosting-only; it must not deploy Firestore rules, functions or data. Preserve exact manifest and Hosting release ID in change records. Never use a generic `firebase deploy` for this application release.

After an approved deployment, verify the public `version.json` is JSON, matches the just-built version and UUID, and is `Cache-Control: no-store`; verify `/`, `/index.html`, a SPA navigation and `/recovery-sw.js` revalidate, and the exact `/assets/<hash>.js` and CSS return immutable caching. Example (replace actual filenames):

```bat
curl -I https://badminton-tournament-nasibpur.web.app/
curl -I https://badminton-tournament-nasibpur.web.app/index.html
curl -i https://badminton-tournament-nasibpur.web.app/version.json
curl -I https://badminton-tournament-nasibpur.web.app/recovery-sw.js
curl -I https://badminton-tournament-nasibpur.web.app/assets/ACTUAL_HASHED_FILE.js
```

Remote cache headers were **not** verified during this phase. Hosting header patterns are evaluated against the request path before SPA rewrites; broad revalidation first, specific overrides last. See https://firebase.google.com/docs/hosting/full-config#headers.

## 4. Update workflow for operators

- The running app periodically checks the same-origin static manifest on visible startup, return to foreground/focus, reconnect, a 15-minute visible interval, or manual Check for updates. Automatic requests are throttled to 60 seconds; manual checks to 5 seconds; in-flight checks are deduplicated. No Firestore activity is introduced by the feature.
- A different build opens a small notice with current/available build and Later/Update now. Later dismisses that exact build for the session. An unavailable manifest, offline connection, unexpected response or failed check never triggers navigation. An update requires explicit confirmation, fresh manifest validation, read-only durable local recovery inspection and a synchronous final check. The app never automatically reloads.
- Primary: remain on Scoreboard, finish live/paused match, wait for durable live-state and result acknowledgement, resolve any recovery, and ensure mandatory Pull/confirmation/authority are valid. Do not force a Primary update from Home or Projector. A verified fresh tournament can update from idle Scoreboard after the normal Primary initialization; if no authority or no verified tournament, resolve configuration first or arrange safe demotion.
- Active or Projector: verify the displayed match is idle/finished with server-confirmed state; wait for any audio activity to finish. Return to Scoreboard or Projector display to verify the match state when needed.
- Standby: no new live-score or bracket subscription. A verified ordinary Standby can update on Home (or its passive Standby Scoreboard), subject to recovery and lock checks. This does not assert that another device has no live match. Unresolved local recovery blocks the update even across account/tournament scopes on the browser.
- Admin: complete or leave all operation screens and return to Home in Standby, or follow the applicable Primary/display procedure for a different device mode. Outstanding mutation leases survive navigation until the request settles. There is no added continuous Admin live-state subscription. A sign-out/login operation also blocks until settled.
- If assets fail before the app loads, the loading fallback advises keeping the session and not clearing data; the interlock cannot run until the app is available. If runtime preload fails while the app is running, the same safe, user-confirmed update/retry path is offered. On cache or manifest failure keep the existing app open. Recheck later; do not use repeated refreshes as a recovery strategy.

## 5. Offline shell / multiple builds

The generated service worker retains the exact allowlisted versioned shell and assets, never Firebase document/auth traffic or the version manifest. It revalidates navigation online and falls back to its own cached shell offline. Update navigation carries `appUpdate=<build UUID>` to bypass a pre-Phase-9 worker's exact-root cache-first behavior. The worker uses normal activation, not `skipWaiting` or `clients.claim`, and existing recovery storage is untouched. Old and new tabs can coexist temporarily. An old worker can retain the prior offline shell until the new worker activates after old controlled tabs close; offline reload may therefore restore the old shell. An already-open older app may continue using its loaded assets; do not assume the new Hosting release serves every older hashed URL. Schedule updates between matches, retain rollback releases, and do not evict browser caches or close an active match just to force worker activation. Verify this with independent sessions after approval.

## 6. Rollback

If a deployed version is unsuitable, stop new matches at a safe boundary, preserve all recovery records, finish/acknowledge current result and arrange safe device transitions. In Firebase Console > Hosting > Release history, identify the previous known-good release and use its Roll back action (see https://firebase.google.com/docs/hosting/manage-hosting-resources#roll-back-a-release). Confirm the Hosting site/project and release identity. This restores Hosting files/configuration only, not Firestore data or rules. Do not roll back rules or database documents incidentally. If the older release includes a valid Phase 9 manifest, clients detect its different UUID despite the older release number. A pre-Phase-9 release lacks the manifest; detection is unavailable and an operator-managed safe refresh is necessary. Apps introduced before Phase 9 cannot show the new update warning until refreshed safely.

Recheck the public release manifest (if provided), cache headers and safe app behavior after rollback. Do not delete local offline copies. Test compatibility with already persisted data before choosing older code; Hosting rollback is not a data/schema migration.

## 7. Deferred manual acceptance (not yet performed)

- Independent Login, Admin, Primary, Active, Standby and Projector sessions on desktop and mobile: version labels, wrapping, manual check, Later, same-version dirty builds and release rollback.
- Deploy first and second candidate to an isolated approved test Hosting environment, not production; verify headers, stale assets, different UUID detection, offline/failure/reconnect, throttling and ordinary service-worker activation with multiple tabs. Confirm no background automatic reload.
- Primary: start a 15-point and 21-point match; score, pause, resume, Undo, fail/retry live sync and result save/delete; ensure update remains unavailable until fully resolved. Confirm no interruption when candidate changes while the confirmation request is pending.
- Authority handover, mandatory Pull and confirmation, idle/finished match, new match and tournament switch; verify full history and local journal remain intact. Verify other active scoring sessions are not reloaded.
- Standby passive and recovery exception, Admin operations and local playback across tabs, Projector current announcements and no replay after an approved update; observe listener/HTTP patterns without extra database activity.
- Intentional offline journal conflict, denied storage, duplicate-device tab lock and signed-out recovery state; confirm the interlock fails closed. Do not reset IndexedDB to test recovery.
