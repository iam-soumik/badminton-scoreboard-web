# Phase 9 deployment reliability progress — 15 December 2026

## Completed

- Recovered clean baseline `540ac26` and reviewed Phase 7 `e1414abf270b3a12308a14b75b23cd03823cab85`, Phase 8B provider/listeners, auth/device/authority, rally sync, result acknowledgements, recovery and audio state, existing offline worker, package and Hosting configuration.
- Added package release `0.9.0`, production build UUID, UTC timestamp, Git commit/dirty status, manifest and UI identity; safe static check on startup/resume/reconnect/interval/manual. No new Firestore operations, scoring changes, heartbeat changes or rules changes.
- Added fail-closed local update interlock and existing async operation leases, explicit confirmation/fresh manifest/durable check/final safety check; administration and unverified Primary states conservatively blocked. Preserved recovery journal/schema, output audio authorization and Phase 7 cache leases, ordinary Standby and Admin Phase 8B optimization.
- Added Hosting cache policy, offline worker network navigation and cached shell fallback, safe preload/entry failure guidance, local production verifier and explicit emulator build rejection. No forced activation/reload or recovery clearing.
- Added 56 Phase 9 tests and extended existing shell/actual Standby render fixtures; all previous tests retained. Added `docs/deployment-and-rollback-guide.md`, `docs/phase9-deployment-reliability-report.md`, and final Phase 9 emulator measurements under `docs/phase9-metrics/`. Restored previous Phase 8 metrics generated over by its test to original committed bytes.

## Actual validation

| Validation | Result |
| --- | --- |
| Phase 9 targeted | 56/56 pass |
| Combined Phase 9 / Phase 7 / Phase 8B / durable recovery targeted | 160/160 pass (subset of application) |
| Full application | 449/449 pass (393 preserved + 56 new) |
| Isolated Firebase security suite | 18/18 pass, final rerun |
| Isolated full tournament lifecycle | 1/1 pass, final rerun, 22 matches / 754 rallies / 845 live write calls / 23 saves / 1 delete |
| Isolated Phase 8B focused modes | 1/1 pass, final rerun, rally window 6 private / 6 public / 0 Admin / 0 Standby; 9 listener starts / 9 stops, 0 active at end |
| Production build | Pass; 784.79 kB minified JS (244.50 kB gzip), existing >500 kB warning retained |
| Intended production artifact verifier | Pass, `badminton-tournament-nasibpur`, `dist`, no test-emulator markers; build UUID `7b579baf-cef0-49d1-b097-4c7836299263`, timestamp `2026-12-15T05:20:40.612Z`, dirty true |
| Production build with emulator flag | Correctly rejected, exit 1 |
| ESLint | Pass |
| `git diff --check` / `git diff --cached --check` | Both pass |
| `npm audit` and `npm audit --omit=dev` | Both failed: registry advisory endpoint unavailable; complete counts unknown. Known applicable version advisories documented; no unverified upgrade. |
| Actual UI/browser/physical/remote Hosting checks | Deferred, not performed |

## Remaining gates

- Connected dependency audit (both production and dev), safe compatible patches and full revalidation, including known Vite, protobufjs and Rollup advisories; don't expose affected Vite development server to network until patched.
- Manual multi-device acceptance including live/paused, pending results, Pull/confirmation, failed asset/recovery, offline/online, worker activation, rollback, actual CDN headers and role-specific UI. See guide. No production deployment yet.

No deployment, commit or push. No production Firebase data or rules changed. Phase 9A and Phase 10 not started.
