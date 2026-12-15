# Phase 10 — Final Tournament Readiness and Operational Safeguards

**15 December 2026 | Baseline `50e55bb` (Phase 9A); 463 app tests and 18 security tests.** Implementation and automated validation complete. Production readiness is **not yet approved**: dependency security remediation and consolidated manual acceptance remain open.

## Delivered functionality

**Admin Panel → Readiness** is an advisory dark-theme responsive dashboard, using the approved account permissions supplied by App and the existing Admin route (not device mode as authorization). Referee-only and Viewer-only have no readiness tab or component content. Pending/unapproved users cannot mount the Admin screen. Admin+Referee gets actual authorized features only. Existing staff history reads and Firestore rules remain unchanged. No new route, role or override.

| Check | Behavior |
|---|---|
| Active tournament and configuration | Verified active pointer/config via existing provider. Validate ID/name, supported 15/21 format, team count/start-round capacity. Missing active tournament is blocking; cached or failed verification is unknown. |
| Team and match setup | Counts only from successful current-tournament server scans. Detect malformed IDs, missing required players, duplicate player pairs, invalid teams/round/label/slot, same team twice in a round, foreign scope, configured match format, duplicate Final. Incomplete registration or not-yet-configured future rounds may be warnings; an intentional incomplete bracket is not automatically invalid. |
| Dependencies and progression | Reuse `getRoundWinnerTeams`, `getFinalParticipants`, `getFinalConflict`, `isMatchCompleted`, `getActiveTournamentRound`, `getConfirmedPrematchOptions` and their actual Phase 7/eligibility helpers. Confirm dependencies from previous round incl. supported automatic advancement, Final SF1/SF2 slot order, counts of configured/completed (including byes)/advanced/pending and current eligible matches. No forced construction of future rounds. Missing advancement winner is flagged for review. |
| Permanent results | Scan canonical `matchResults` and public `resultSummaries` in the same tournament path; validate stable identities, duplicate/missing associations, participants/winner/round and canonical-summary agreement. Label-based/legacy document associations remain supported by existing app but cannot establish immutable canonical identity; classify unknown for review. No data repair, delete, write or result recreation. Queries are point-in-time and non-atomic across collections; if a result is being committed and scans disagree, recheck after acknowledgement. |
| Devices and account | Reuse Admin device roster and one existing approved-account directory; verify enabled approved Referee Primary and assignment after any revocation, live authority owner/tournament/epoch, epoch-confirmed Pull using existing helpers. Identify eligible passive Referee Standby, approved Projector and scope-valid audio output. Display recorded heartbeat timestamp and recent/stale/no-record wording without inferring actual online status. |
| Match and sync safety | Existing Admin on-demand private state verifier, existing tournament switching blocker helper and canonical result presence. Live/paused or unacknowledged result means warning, not an invented scoring lock. Missing/failed verification is unknown. Server observations cannot establish unsent points/remote IndexedDB state; that check is always explicitly unknown until operators physically inspect their own device (dashboard does not remotely read recovery). |
| Overall | Ready/Warning/Blocking issue/Manual confirmation required/Unable to verify with reason and corrective action. Blocking issue takes precedence; critical unknowns prevent misleading overall Ready. Remote recovery and physical checks remain separately visible even after locally checking boxes. This advisory never controls Scoreboard or a result write. |
| Manual checklist | All 16 requested physical confirmations; no automatic checks, no cloud writes. User-initiated save only, local project/account/tournament/build scoped key. Reset between event days or changed conditions; error fallback to current view only. Not shared across devices. |
| Quota reference | Phase 8B estimates and officially documented daily limits; no actual usage counters, no credential/API or billing plan changes. Project IAM authorization required for linked Console. |

Run Readiness Check is explicit, disabled when existing Admin device/lock/active tournament/roster verification is unavailable. The existing `Refresh match status` control also remains. New tab does not trigger an automatic private live read; readiness invokes the existing `refreshLive` one-shot on click. Duplicate rapid readiness clicks are deduplicated. Superseded/unmounted/changed-scope reads cannot publish; key includes account, tournament, relevant config, server-verification conditions and authority signature (not heartbeat). Last successful time is the client timestamp of completed server verification, not a server-clock proof. Failed scan drops counts/check data and labels old timestamp stale. No polling; no recurring quota measurement.

### Important limitations found and design choices

- Existing `TournamentManagementScreen` computes `PREQF` for **32** teams (capacity 16 teams). SUPER32 itself is supported by current round helpers. Readiness reports inconsistent count/start-round capacity as blocking rather than hiding it; no configuration/scoring changes were made. The target 16/8 formats derive correct PREQF/QF. Correct this pre-existing configuration mapping separately if running 32-team tournaments; no requirement to pre-create all 15/7 later matches. Nonfinal automatic advancements without recorded winner data may require review; the existing Final resolver and selectable-match helper remain authoritative.
- Physical availability, speaker initialization, actual approved build on remote devices, remote pending work and local recovery cannot be remotely established. Checklist is self-reported, deliberately separate. No new app-wide readiness gate or automatic quota restriction. On-demand results are point-in-time only; no live-state comparison across simultaneous writes. In particular, use scans after a result has settled.
- Existing Phase 9 safe update gate still treats Admin management as operationally unsafe for updates; readiness does not add a new safe-update route. No new state mutation operation is needed for read-only scan. Existing App account and active-tournament watcher reconciliation remains unchanged, including browser focus/online checks.
- The app has no billing telemetry. January reset window separation is conditional on the Phase 8 assumed times; not proven by dates alone. Existing large-bundle size advisory remains, and connected audit/remediation is not done. No browser or physical acceptance performed.

## Source changes

| File | Change |
|---|---|
| `src/App.jsx` | Pass existing approved-account permissions to AdminPanel. |
| `src/pages/AdminPanel.jsx` and `.css` | Add guarded Readiness tab, existing account/device/live verifier inputs and responsive matte status/card/checklist/estimate design. Suppress that tab's automatic private status read; explicit verification only. |
| `src/components/TournamentReadiness.jsx` | Dashboard, checks and navigation to existing authorized screens, manual checklist, quota reference. |
| `src/utils/tournamentReadiness.js` | Pure advisory configuration, result, roster, authority, audio, sync, availability and classification validators reusing existing policy helpers. |
| `src/utils/readinessVerification.js` | Scoped explicit one-shot collection scans + existing match verification + final active-pointer verification; reject cached/pending/failure/foreign scope; cancel obsolete results. Drop full canonical rally history and compact live metadata. |
| `src/utils/readinessPlanning.js` | Local-only scoped checklist and Phase 8B estimate constants. |
| `src/utils/guideContent.js` | Four new role/mode-filtered readiness and emergency topics (42 total); existing Guide search/print/context filtering preserved. |
| `src/utils/phase10Readiness.test.js` | 25 new targeted pure policy, verifier, checklist, actual React SSR and preservation tests. |
| `security-tests/phase10-readiness.spec.mjs` | Additional isolated Firebase SDK read/authorization/identity/scope integration; mocks local user tokens as in existing security suite. |

No changes to `firestore.rules`, `firebase.json`, dependency manifests, scoring engine, Redux, result persistence, recovery, authority helpers, audio assignments, Phase 7 providers, Standby policy, Projector, version checker or security policies. Documents: this report, progress, day operation guide, emergency contingency plan, final rehearsal checklist; measured artifacts in `docs/phase10-metrics/`. Full manual testing deliberately deferred.

## Firestore impact and subscription comparison

| Resource | Phase 9A before | Phase 10 after |
|---|---|---|
| Session account/device + active tournament pointer/config | Existing subscriptions and lifecycle | Unchanged, reused |
| Admin roster/account directory | One device roster watch and one shared account directory watch | Unchanged, no per-device queries |
| Admin private live | On-demand one-shot via existing verifier; finite tab/authority/action/focus triggers as implemented | Existing behavior on existing tabs; Readiness entry does **not** add live read; explicit check uses same one-shot verifier, no continuous listener |
| Phase 7 shared teams/matches/results cache | Leases only on consuming screens, Primary Prematch gating | Unchanged; Readiness does not lease or invalidate cache. Prior cache from closed screens is stale and not accepted as authoritative. |
| Primary / Active / Projector / Standby | Existing private/public subscribers per policy; ordinary Standby passive, recovery exception retained | Unchanged; no new rally deliveries, heartbeat, extra per-rally writes or listeners |
| Readiness server scan | Not present | Explicit user click only: 4 read-only collection queries (`teams`, `tournamentMatches`, `resultSummaries`, `matchResults`), one existing `live/current` read and final `appConfig/activeTournament` read. Server confirmation required. No subscriptions. |
| Checklist / search / quota guidance | No operational write | Local storage and static content only; zero Firestore operations |

Expected incremental direct document work per check: `max(1,T) + max(1,M) + max(1,S) + max(1,R) + 2` where T=teams, M=configured matches, S=result summaries, R=canonical results. Empty-query minimum considered. For fully populated outdoor 16/15/15/15 ≈63 reads and semi-indoor 8/7/7/7 ≈31 reads, ignoring security-rule dependent reads, retries, reconnects, index billing or any already-existing background operations. At first-round only, 16/8/0/0 ≈28 and 8/4/0/0 ≈16. Canonical full-doc reads are necessary for detecting orphaned records and cross-checking immutable result identity under existing schema; SDK collection query downloads histories, then readiness retains only compact fields, not a separate watch or long-lived history cache. Do not run scans repeatedly during play. No changes to Phase 8B estimate model; this scan is additional if performed and must be budgeted. No cloud billing measurement claimed.

## Quota outlook

Official [Firestore usage and limits](https://firebase.google.com/docs/firestore/quotas) and [monitoring](https://firebase.google.com/docs/firestore/monitor-usage) verified 15 December 2026. Eligible free database: 50,000 reads/day; 20,000 writes/day; 20,000 deletes/day; reset around midnight Pacific, January approximate 13:30 IST. Usage Console access requires Google Cloud project IAM, not simply app Admin. Projector + Primary + passive Standby + Admin workload as modeled in Phase 8B:

| Scenario | Estimated reads | Share of free read allowance |
|---|---:|---:|
| Outdoor normal 15-point | 21,896 | 43.8% |
| Outdoor maximum 15-point | 41,168 | 82.3% |
| Semi-indoor normal 15-point | 12,162 | 24.3% |
| Semi-indoor maximum 15-point | 21,068 | 42.1% |

Expected dates January 1–2 and January 2, 2027. Modeled IST times Jan 1 18:00–Jan 2 02:00 and Jan 2 18:00–23:00 fall in separate quota windows assuming normal approximate reset. Confirm actual schedule and reset. If shared, conservative sum of independent estimates: 34,058 normal, 62,236 maximum (over limit). Other project usage, reconnects/recovery, 21-point override, extra live display sessions, readiness scans and prior reads affect availability. Never bypass safeguards to reduce reads. See day operation guide and emergency contingency plan for manual backup and safe response if Firestore becomes unavailable.

## Actual validation

| Command / scope | Result |
|---|---|
| `node --test src/utils/phase10Readiness.test.js` | 25/25 passed; final focused suite includes same tests |
| `node --test src/utils/phase10Readiness.test.js src/utils/tournamentDataCache.test.js src/utils/phase8bOptimization.test.js src/utils/phase9Version.test.js src/utils/phase9aGuide.test.js` | 140/140 passed — included in full suite |
| `npm test` | **488/488 passed** (463 previous + 25 new), 0 failures/skips |
| `npm run test:rules` | 18/18 passed |
| `npm run test:lifecycle` | 1/1 passed, 22 matches |
| `firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase8b-optimization.spec.mjs"` | 1/1 passed |
| Same isolated emulator command with `security-tests/phase10-readiness.spec.mjs` | 1/1 passed (rerun after final compact-live refinement) |
| Distinct tests executed (no focused/repeated double count) | **509 passed** (488 app + 18 security + 3 integration) |
| `npm run build` | Passed, 160 modules; 853.31 kB JS (266.50 kB gzip), 44.40 kB CSS (9.75 kB gzip); existing large chunk advisory remains |
| `npm run verify:production` | Passed, locally verified static production manifest/artifacts; no deployment or network connection to production |
| `npm run lint` | Passed, including new specs |
| `git diff --check`, `git diff --cached --check` | Passed (line-ending advisories only if Git reports them) |

All integration runs used isolated local Auth/Firestore Emulators (`demo-badminton-security-tests`, configured localhost ports); no writes against actual Firebase. New Phase 10 scan test exercised actual SDK server-confirmed query documents, canonical identity/summary, exclusion of other tournament documents, Viewer denial of private results, existing Referee history access, client role guard before any readiness reads and final pointer mismatch failure. Rules/lifecycle/modes ran during implementation; final refinements were confined to readiness; the scan was rerun after compact-live refinement, and final role/target-bracket changes were covered by the full focused/application suites. No changes to earlier scoring/security implementation. No prior expensive stress workloads were repeated.

Measured lifecycle: 22 matches, 754 scoring rallies, 845 live write calls, 23 result saves and one result delete; 848 public snapshots. Outdoor 15 and indoor 7 matches; max private 133,656 bytes, public 2,055 bytes. Four-device Phase 8B focused run: 2 handovers, 0 ordinary Standby callbacks, 2 recovery exception callbacks; observed rally-window private 5 and public 6 deliveries, Admin reads 0, Standby reads 0 (SDK callback timing can differ; not a billing assertion). Listener starts/stops 9/9, active at end 0, errors 0. Concurrent Primary ownership exactly one, revocation confirmed. No claim that one physical rally always causes one callback. See separate measured `phase10-metrics/` JSON; previously tracked Phase 8 metrics restored from Git baseline after the test-generated artifact was copied.

## Remaining production readiness

1. **Release blocker:** prior Phase 9 full connected npm audit could not reach advisory endpoint; vulnerability counts remain unknown. Remediate reviewed dependency issues in separate connected release-security task, verify actual graph and rerun required validation. No audit claim, dependency upgrades, network exposure of dev server or deployment in Phase 10.
2. **Manual acceptance:** consolidated browser and physical-device tests, actual Admin Readiness screen on mobile/desktop, role/mode revocation and switch, physical checklist, real network interruption/handover, speaker, display, actual guide print, result acknowledgement and recommended 30-minute continuous operational soak. `final-tournament-rehearsal-checklist.md` items are explicitly unchecked; not executed.
3. Confirm actual tournament times, quota reset and existing project usage with authorized Console access. Confirm four essential devices, approved builds, stable power and manual backups. Avoid unnecessary refreshes/Active viewers. Obtain explicit release and deploy approval after blockers cleared.

**Verdict: PHASE 10 IMPLEMENTED — ADVISORY ADMIN READINESS AND OPERATING SAFEGUARDS AUTOMATED VALIDATION PASSED — 509 DISTINCT TESTS PASSED — PRODUCTION RELEASE NOT YET APPROVED.**

No browser automation, Computer Use, screenshot, production tournament creation, production Firebase access/change, deployment, commit/push, Blaze activation, scoring logic changes or dependency upgrade.
