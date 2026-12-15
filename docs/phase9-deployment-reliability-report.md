# Phase 9 — Deployment reliability, application versioning and safe updates

**15 December 2026 — implementation and local verification. Deployment is not approved.**

## 1. Recovered baseline and scope

Clean baseline: `540ac26122d7b71cb4929c08431f5f7f6a96ef59` (Phase 8B). Existing 393 application tests, 18 isolated security tests, 22-match lifecycle and Phase 8B four-device acceptance are preserved. Phase 7 commit `e1414abf270b3a12308a14b75b23cd03823cab85` was reviewed; no replacement of its shared cache or listener policy. No scoring algorithm, Firestore rules, authority/Pull validation, recovery schema, result protocol, audio eligibility or production Firebase data changed. No deployment, commit, push, browser automation, screenshot or physical-device test. Phase 9A and Phase 10 were not started.

## 2. Root changes and source map

| Area | Source and implementation |
| --- | --- |
| Single release identity | `package.json`, `package-lock.json`, `buildVersion.mjs`, `vite.config.js`, `src/utils/appVersion.js`: release 0.9.0, random UUID, UTC build, Git SHA and dirty state, production project/environment. Manifest and JS share one injected object; different UUID detects rollback even with lower semantic version. Development never requests deployed version. |
| Static check and explicit update | `src/utils/versionChecker.js`, `src/components/VersionManager.jsx`, `src/utils/versionContext.js`, `src/components/ApplicationVersion.jsx`, `src/main.jsx`: visible startup/focus/return/online, 15-minute visible interval, 60s automatic/5s manual throttle, dedup, 8s abort, no-store, same-origin, content/shape/project checks; manual confirmation, fresh HTTP verification, durable check, immediate final gate, no automatic reload. Candidate dismissal is session-local. |
| Identity presentation | `src/App.jsx`, `src/pages/LoginScreen.jsx`, `MainMenu.jsx`, `AdminPanel.jsx`, `src/index.css`: compact version footer on Login and Home; detailed Admin build date, commit and dirty flag; explicit Check for updates and notice. Existing authorization/menu logic and sign-out calls preserved. |
| Fail-closed update interlock | `src/utils/updateSafety.js`, `useUpdateGate.js`: synchronous readers for authentication, device/lock, tournament scope and match state; local operation leases survive unmount; each reason is derived from actual local state. No cross-device lock or new Firebase reads. `useDeviceStatus.js` and `src/utils/tournament.js` expose already received state to reject transitions before React commits. |
| Match safety | `src/pages/ScoreboardScreen.jsx`: current Redux match, actual live snapshot verification, private authority epoch, mandatory Pull/confirm, recovery stage and journal, actual live queue status and result status/deletion/in-flight refs; block live/paused, failed/pending, unknown or conflict. Operation leases for authority initialization, Pull, confirmation, result save/delete, Undo, New Match, recovery. `ProjectorView.jsx` uses actual existing public snapshot + speech activity. |
| Management safety | `AdminPanel.jsx`, `UserManagement.jsx`, `TournamentManagementScreen.jsx`, `TournamentSetupScreen.jsx`, `TeamRegistrationScreen.jsx`, `MatchCreatorScreen.jsx`, `LoginScreen.jsx`, `PendingApprovalScreen.jsx`, `MainMenu.jsx`, `OfflineRecoveryScreen.jsx`, `deviceRegistration.js`, `useMatchAudio.js`: wrap existing operations without changing their transactions, inputs, eligibility or writes. Block updates in operation screens; leases remain while request is in flight even if navigating away. `speak.js` supplies local activity notifications only, no extra announcements or network. |
| Durable state | `src/utils/durableRecovery.js`: read-only IndexedDB aggregate scan, in-memory dirty/running/failed/unresolved/in-flight check; no deletion, flush, upload, export or recovery schema change. Unverifiable storage fails closed. |
| Hosting and shell | `firebase.json`, `offlineShellPlugin.mjs`, `index.html`, `main.jsx`: revalidate shell/SPA and worker, immutable hashed JS/CSS, manifest no-store, unchanged SPA rewrite; worker caches only shell and built assets, online navigations network-first, offline fallback, normal worker activation; explicit build query bypasses older worker cache rule. Runtime preload error and static entry-asset error never force reload. |
| Build verification | `src/firebase/projectConfig.js`, `src/firebase/firebase.js`, `scripts/verify-production.mjs`: production configuration remains exactly the former public web SDK config, asserts default project, rejects emulator flags/nonproduction build, checks manifest and compiled identity, path and files, asset references, cache config, worker allowlist, obvious emulator/credential contamination. Local only. |

### Safety behavior and deliberate limits

Primary must open the actual scoreboard, finish or resolve the active match, confirm mandatory Pull and server authority, complete durable and remote live acknowledgement, complete result acknowledgement or deletion/recompletion. Primary Home/Projector alone cannot establish these facts; an unassigned/no-tournament Primary cannot update until safely resolved. Active/Projector need their existing verified match display and no live/paused match; check local speech and manual audio activity. Admin management screens deliberately cannot reload until returning to a safe screen, even if no mutation is currently running (drafts and safety cannot be established). A verified passive Standby can update without a live watch; a recovery exception is never considered ordinary Standby. This is a local interlock, not a distributed global maintenance lock; the operator must coordinate deployment between matches. Unprocessed remote changes in transit cannot be known without new reads, which are prohibited. Existing recovery/tab-lock and authority mechanisms are preserved, not replaced.

Local storage check scans all records in the browser origin only for aggregate unresolved state; no account data is shown or sent. No automatic navigation even if a user clicks Later, a newer release appears, or safety becomes clear. Navigation occurs only after confirmation and revalidation. Failure or changed deployment stays on current app. If a pre-Phase-9 shell is already open, no new code can run until a safe manual update; rolling back to a release without a manifest also requires operator coordination. Old worker offline fallback may retain an earlier shell until normal activation; do not force activation or erase recovery data.

## 3. Phase 7 / 8B subscription comparison

Existing Phase 7 `TournamentDataProvider`, `useTournamentData`, `tournamentDataCache`, `prematchData`, `PrematchPanel`, shared exact-result invalidation and scope isolation unchanged. `ScoreboardScreen` still calls `useTournamentData(activeTournament?.id, ALL_TOURNAMENT_DATA, primaryReady)`; it does not gate on application update status and no passive device acquires the lease. `ActiveTournamentProvider` still uses existing active pointer and current tournament document, with a local latest-state ref for update gating only. `subscribeToLiveMatch` and `shouldWatchScoreboardLive` unchanged. `AdminPanel` keeps existing one-shot live verifier, no rally subscription. No extra role/account listeners, timers for heartbeat, polling, write, or per-rally Firestore operations.

| Display context | Before Phase 9 | After Phase 9 |
| --- | --- | --- |
| Approved account and device | Existing own `appUsers/{uid}`, `devices/{deviceId}`, active pointer/config | Identical; gate reads existing state |
| Primary Scoreboard, before Pull/confirm | Private `tournaments/{id}/live/current`, no Phase 7 data lease until ready | Identical |
| Primary Scoreboard ready | Private live, three shared bracket datasets (teams, tournamentMatches, matchResults) | Identical |
| Ordinary Standby Referee Scoreboard | No live or bracket subscription (mode, tournament and local journal only) | Identical; safe update does not acquire live or bracket |
| Standby recovery exception | Existing conditional private live verification, no Primary bracket lease | Identical; update blocked during unresolved recovery |
| Active Referee Scoreboard | Private live, no Primary bracket lease | Identical |
| Projector / public display | `tournaments/{id}/livePublic/current` when displaying | Identical |
| Admin Panel | Existing Admin directory/devices & one-shot live verification triggered by existing events/actions | Identical; update requires leaving management screen |
| Any production screen | No version-specific subscription or request | Static same-origin `/version.json` HTTP only; default four periodic checks per hour per visible session, triggered checks throttled, explicit confirmation rechecks; zero incremental Firestore reads/writes/deliveries or heartbeat operations |

Targeted `tournamentDataCache.test.js` + `phase8bOptimization.test.js` exercise actual Phase 7 lease through Pull/confirm, demotion/switch, no ordinary Standby watch, no duplicate provider subscriptions, late snapshot suppression, cached data must reverify, selected-match validation without one-off Firestore reads, isolated tournaments, bracket progression, actual Standby JSX render. Old Phase 8B fixture's real Scoreboard render imports new guard helpers; security and cache checks are not mocked away. Existing `durableRecovery.test.js` worker test now checks verified online navigation, offline fallback, manifest bypass and no network mutation or forced worker activation. No extra Firestore requests for version polling; local IDB reads occur on candidate safety verification and confirmation only. Emulator delivery measurements are not literal Spark billing counts.

## 4. Production artifacts and cache policies

Expected production project `badminton-tournament-nasibpur`; intended Hosting URL `https://badminton-tournament-nasibpur.web.app/`; `.firebaserc` default and unchanged public web SDK config verified locally. Build `dist/version.json`, `index.html`, hashed `assets` JS/CSS, `recovery-sw.js`, `vite.svg` only. Build with `VITE_USE_FIREBASE_EMULATOR=true` was rejected (exit 1, expected), then normal build and `npm run verify:production` passed. No real Hosting request/deploy or Firestore production connection. Vite bundle 784.79 kB minified JS (244.50 kB gzip), 39.06 kB CSS (8.71 kB gzip); existing >500 kB chunk warning remains. No change to warning threshold or aggressive lazy loading; splitting Firebase and feature chunks requires separate measurement and testing for caching/asset failure. Current code is primarily one JS entry so a loaded app does not depend on new dynamic feature chunks. Do not assume old hashed URLs remain on the new live release.

| Path | Configuration |
| --- | --- |
| `**` (includes index and SPA rewrite paths) | `no-cache, max-age=0, must-revalidate` |
| `/vite.svg` | `public, max-age=3600` |
| `/assets/**` | `public, max-age=31536000, immutable`; verifier confirms emitted assets are hashed |
| `/version.json` | `no-store, max-age=0`; every check also uses cache-busting query and request no-store |
| `/recovery-sw.js` | `no-cache, max-age=0, must-revalidate`; registration `updateViaCache: none` |

Header order per Firebase Hosting docs: https://firebase.google.com/docs/hosting/full-config#headers. CDN-level headers and service-worker behavior with different tabs need post-approval manual acceptance. Full future deployment/rollback and acceptance steps: `docs/deployment-and-rollback-guide.md`.

## 5. Dependency audit: release blocker

Both `npm audit --json` (all packages) and `npm audit --omit=dev --json` failed (exit 1) because registry.npmjs.org security advisory bulk endpoint could not be reached; retried with a writable temporary npm cache, same failure. Therefore vulnerability counts and complete exposure assessment are **unknown**, not zero. `npm ls --depth=0` verified real installed versions. No new dependencies; only package/lock root release number changed. No forced audit fix or major upgrade. Offline lookup of protobufjs 7.6.6 failed ENOTCACHED; offline tarball pack failed EPERM writing protected npm cache. Vite fully patched 7.3.8 was not in available cache. Do not invent lock integrity or claim updates that could not be resolved/tested.

Independent advisory spot-check of actual locked versions (not a substitute for the full audit):

| Lock / scope | Verified advisory and risk | Action |
| --- | --- | --- |
| `vite@7.3.0` dev | GHSA-p4f5-76q4-ffq7 critical dev-server RCE when exposed to network; affected 7.0.0–7.3.7. GHSA-p9ff-h696-f583 file read affects 7.3.0 too. Static Hosting build does not run Vite dev server. | Do not use `--host`/network binding until updated. Select compatible patched Vite 7.x (at least 7.3.8), verify peer deps/build/tests/audit in connected environment. |
| `protobufjs@7.5.4`, production dependency graph: `firebase@12.9.0` → `@firebase/firestore@4.11.0` → `@grpc/proto-loader@0.7.15` → `protobufjs@^7.2.5` | GHSA-xq3m-2v4x-88gg crafted schema/code generation and GHSA-685m-2w69-288q nested binary recursion; fixes start 7.5.5 and 7.5.6 respectively, later advisory GHSA-j3f2-48v5-ccww includes <=7.6.4. No app feature accepts user protobuf schemas; browser bundle exploitability not established. Lock inclusion does not prove browser execution. | Select latest reviewed compatible 7.x (7.6.6 or later as current audit permits) through the dependency graph; verify actual exposure, lockfile and all tests, no broad forced override. |
| `rollup@4.54.0` dev | GHSA-mw96-cpmx-2vgc affects <4.59.0 in v4; crafted output names/inputs/plugins can write outside output directory. This project uses trusted build inputs/plugins, not user-supplied builds. | Resolve compatible 4.x >=4.59.0; audit and verify build. |

Sources: https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7 ; https://github.com/vitejs/vite/security/advisories/GHSA-p9ff-h696-f583 ; https://github.com/protobufjs/protobuf.js/security/advisories/GHSA-xq3m-2v4x-88gg ; https://github.com/protobufjs/protobuf.js/security/advisories/GHSA-685m-2w69-288q ; https://github.com/protobufjs/protobuf.js/security/advisories/GHSA-j3f2-48v5-ccww ; https://github.com/rollup/rollup/security/advisories/GHSA-mw96-cpmx-2vgc.

Other installed transitive package inventory (not assessed exhaustively): `@grpc/grpc-js@1.9.15` prod, `esbuild@0.27.2`, `minimatch@3.1.2`, `picomatch@4.0.3`, `postcss@8.5.6`, `ajv@6.12.6`, `brace-expansion@1.1.12` dev. Rerun complete connected audits and dependency resolution; review peer requirements, lock diffs and compatibility. Do not deploy until security findings and manual acceptance are resolved.

## 6. Validation (actual)

- New `src/utils/phase9Version.test.js`: 56 passing test cases, including clean/dirty unique IDs, dev/offline, same/new/rollback, malformed manifests, failure/retry/timeout, dedup/throttle/fresh confirmation, explicit consent, no update while unsafe, state changes during verification, actual notice SSR/dismissal, Primary/Active/Standby/Projector, operation leases, durable storage and result/authority restrictions. Modified two existing test fixtures to cover updated worker and import real interlock; no existing tests deleted.
- Focused suite (Phase 9 + Phase 7 cache + Phase 8B + durable recovery): 160/160 passed; included in full application count, not additive.
- Full `npm test`: 449/449, 393 existing + 56 new; no skips/failures.
- `npm run lint`: passed, zero reported warnings/errors.
- Production build + local artifact verifier: passed. Negative emulator flag build rejection: passed.
- Initial isolated `npm run test:rules`: 18/18; `npm run test:lifecycle`: 1/1 (22 matches, 754 rallies, 845 live writes, 23 result saves, 1 delete); focused `phase8b-optimization.spec.mjs`: 1/1, 9 starts/9 stops, 0 active listeners at end, ordinary Standby callbacks 0, Admin/Standby reads 0 in six-delivery rally window, Primary/Projector deliveries 6 each, recovery exception retained. Final rerun after last source refinements: all three isolated suites passed again (18/18 rules, 1/1 lifecycle, 1/1 Phase 8B), with identical rally/write/delivery counts. See `docs/phase9-metrics/lifecycle.json` and `docs/phase9-metrics/phase8b-modes.json`; previous Phase 8 metric artifact restored byte-for-byte.
- No UI/browser/physical-device test, no remote Hosting/CDN header verification. Manual acceptance is deferred; detailed checklist in deployment guide.

## 7. Verdict

Phase 9 implementation is present and local tests/build succeeded. Deployment readiness remains conditional on connected dependency audit/remediation and manual acceptance. Code is not deployed, committed or pushed. No Phase 9A or Phase 10 changes.
