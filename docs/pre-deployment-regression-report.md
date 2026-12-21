# Comprehensive pre-deployment regression report

> **Phase 10H update (21 December 2026):** This report is original pre-remediation evidence. Both P1 findings are addressed and rejected by the corrected rules in isolated tests. See [Phase 10H registration integrity report](phase10h-registration-integrity-report.md) for the current conditional deployment recommendation, 625/625 core tests plus 1/1 archived-rules compatibility, four passing supplemental workload runs, trusted migration and compatibility conditions. The older build ID, NO-GO decision and commands below describe the prior candidate only; do not use them to deploy Phase 10H. No production migration/deployment performed.

> **Final release preparation:** [Phase 10H final release checklist](phase10h-final-release-checklist.md) now contains verified artifact SHA-256, focused English/Bengali/Unicode compatibility and read-only backup diagnostic results, exact IAM/CLI/assessment/backup/migration/deployment gates, revised separate five-profile quota estimates and safe interruption plan. 626/626 baseline retained, both audit retries blocked. No production access or modification; CONDITIONAL GO for review only.

Date: 20 December 2026 (IST)
Release decision: **NO-GO — release blocked by reproducible roster integrity/authorization gaps.**
Feature freeze: no application, rules, dependency, scoring, schema or production-data changes were made. No deployment, commit, push, or Phase 11 work.

## 1. Candidate and method

- Repository: D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web.
- Initial tree clean, HEAD b0d002aac5b3e4131756114b5f03a4aad4381f62 (Phase 10G device model enhancement). Verified top-level, status, staged and unstaged diff, untracked files and recent history before work.
- Candidate local built version 0.9.0; build ID e5c533c4-afbe-4a0f-a8ff-6a39e35a073a; built at 20 December 2026, 4:03:26 PM IST; manifest commit as above. Dirty marker reflects diagnostic/report and generated test metrics, not application changes. Not an accepted production release.
- All Firestore operations in this run used the isolated demo-badminton-security-tests project, Auth 127.0.0.1:19099, Firestore 127.0.0.1:18080, firebase.test.json. The runner asserted both emulator endpoints, cleared only demo fixtures between suites and invoked the actual production rules and application helper paths. No live database or production console mutation.
- Existing regression tests not modified or removed. No packages installed, upgraded or added. No new continuous listeners, polling, heartbeat or scoring operations.
- Scope covers existing scoring, tournament setup, live/paused/finished and result synchronization, recovery, history, cache, roles/device management, navigation and presentation. Unit/static checks and independent SDK emulator clients are not equivalent to physical browsers.

## 2. Existing baseline: all 617 tests pass

| Suite | Pass / total | Result |
|---|---:|---|
| Complete application regression (44 test files, npm test) | 588 / 588 | PASS |
| Firestore rules/authentication/device bootstrap/user management (three specs) | 21 / 21 | PASS |
| Phase 10E deletion and retirement | 2 / 2 | PASS |
| Phase 10F swapped scheduled teams | 1 / 1 | PASS |
| Phase 10G tournament switching/editing | 1 / 1 | PASS |
| Phase 10G player/team registration | 1 / 1 | PASS |
| Phase 8B authority, subscriptions, audio and recovery | 1 / 1 | PASS |
| Phase 10 tournament readiness | 1 / 1 | PASS |
| Full 22-match tournament lifecycle | 1 / 1 | PASS |
| **Total required baseline** | **617 / 617** | **PASS, zero failed/skipped/cancelled** |

Core emulator specs were run serially with isolated fixture resets and node --test --test-concurrency=1. The evidence is distinct from the supplemental stress scenarios and the diagnostic below. Passing the existing suite does not establish the absence of unmet security requirements.

### Application-wide evidence and limits

- Phases 1–3: private/public sync, revision and epoch protections, acknowledgement/coalescing/failures, Undo, result dedupe/re-persistence and latest-state durable recovery.
- Phases 4–6: independent tournament config, active selection barriers, correct scheduled participants and both point formats, complete initial/court/service/receiver/rally history, scoring engine, winner progression, historical result retention.
- Phases 7–8: scoped cache and invalidation, optimized subscriber policy, authority Pull/confirmation and handover, audio exclusivity, recovery and quota. The mode suite confirmed six private + six public writes for six paced rallies, zero ordinary Standby callbacks, zero Admin/Standby direct reads, nine listener starts/stops, two handovers and exactly one concurrent successful promotion.
- Phase 9: role/mode-specific menu and help restrictions, readiness controls, deployment identity; application tests exercise accessible routes and restrictions, not all rendered navigation.
- Phase 10A–G: production flags, verified manifest, structural config restrictions, mobile scoreboard component rules, voice/event behavior, last activity, deletion/tombstones and retirement, swapped-team live/result identity, registration, user role changes, actionable restrictions, navigation and model metadata.
- 22-match lifecycle: outdoor 15 matches plus indoor 7; 754 rallies, 845 live publication operations (607 outdoor / 238 indoor), 23 result saves, one Undo result delete, 848 public snapshots. Largest observed private live 133,656 B; public 2,055 B; result 51,040 B; summary 819 B. Isolation and result progression passed.
- Actual browser layout/smoke: local isolated Phase 10C fixture was started but browser route was unavailable; no browser-based geometry/authenticated session acceptance claimed. Existing component/fixture static checks passed. Actual Chrome/Safari mobile rendering, screen wake, audio/Bluetooth/speech, disk-backed IndexedDB and offline/reload behavior, native browser history gestures and physical network transitions need the planned post-approved-deployment physical acceptance. Keep operator recovery journals; do not clear browser data.

## 3. Release blockers — direct Firestore registration integrity

The Phase 10G report already documented that rules cannot query a roster or arbitrary reference collections to verify global counts, uniqueness or participant references. The new isolated diagnostic reproduces the effect using real authorized user accounts, actual application adapters, rules and tournament fixture, not a rules-disabled client. See docs/pre-deployment-registration-reproduction.mjs.

### P1-A: approved Referee (and Admin) can bypass duplicate and capacity validation

- Application saveRegisteredTeam in src/firebase/teamRegistration.js performs roster/guard validation via its transaction and query; normal application calls correctly reject duplicate and capacity violations.
- firestore.rules:277–295 validates individual registration shape and the revision guard, and 608–618 permits correctly shaped new team documents and a matching incremented guard. The guard proves a single change, not global count, normalized pair uniqueness or aggregate roster integrity. A direct, authenticated Referee batch is accepted when the limit is already reached.
- Reproduction: create a fresh two-team tournament, register A and B through approved Admin workflow, reject duplicate/capacity via the normal Referee app, then submit two direct create+revision batches as approved Referee. Four teams are stored, capacity is two, and two records contain the same registered player pair/name A. Viewer create, inactive tournament Referee create, Referee direct update/delete and unauthorized scoring writes remain rejected.
- Consequence: unexpected participants/duplicates can enter Match Creator and undermine configured bracket limits. This is a staff privilege bypass, not unauthenticated external access. The normal UI does not exercise the bypass. Severity P1 under tournament integrity acceptance; likelihood low with honest operators, but deterministic if a client bypasses normal checks.

### P1-B: direct Admin team mutation/deletion bypasses match participant binding

- firestore.rules:613 allows team update/delete simply with admin() and active(t). The normal app transaction denies updates/deletes of participants associated with scheduled or completed matches; the rules do not establish that invariant.
- Reproduction: schedule a real Final A/B; normal Admin update/delete blocked; authorized direct Admin team player update is accepted and getPrematchPayload subsequently resolves changed players. Load and start the match under confirmed Primary; directly mutate A and delete B. Private live snapshot remains byte-for-byte equivalent as a decoded object, but the Prematch payload for that scheduled match becomes unavailable. Restore the fixture roster, finish two games, persist a real result through the normal authority/result adapter; direct Admin rename/delete of the winning roster record succeeds. The stored permanent result remains unchanged but its winning roster reference is missing.
- Consequence: scheduled roster integrity can change, and missing references can stop preparation/reselection or bracket operations. No claim that persisted points, all historic result snapshots or live announcements are corrupted by this experiment. Direct non-Primary live mutation, Primary self-promotion and result mutation are still denied. Active/Projector live snapshot is not itself modified by the team deletion. An affected operator could have difficulty obtaining a valid Prematch or advancing the tournament. This is independent of the Phase 10F swapped-team fix.
- Both are reproducible on the current candidate rules; not merely a UI or emulator timeout artifact. The production deployment state was not queried/assumed to match these candidate rules.

### Smallest safe correction and decision

Do not ship this candidate. An application-only fix cannot close direct Firestore writes. A rules-only unconditional denial of all Referee create or all Admin roster edits would undo Phase 10G requirements and existing allowed unrelated roster operations. Firestore rules cannot scan the entire collection. A complete correction needs a bounded canonical registration invariant (trusted count and normalized pair uniqueness), transactionally maintained reference/lock evidence for scheduled/live/completed participants and reliable handling of legacy/untracked records. The exact schema, bounded write/read cost, migration/reconciliation of existing data and rollout must be designed and approved separately. Avoid treating missing legacy guard data as proof of safety. Then test direct batches, concurrent registration/deletion/schedule, all roles, legacy fixtures, and full protected lifecycle. No schema/backfill, speculative security change or partial correction was attempted under this feature freeze and the supplied migration approval gate.

Temporary operational mitigation if continuing to use an existing release: limit staff access, verify roster counts and scheduled names, avoid participant changes after scheduling and report suspicious changes. These are not security enforcement, nor a waiver or reason to approve this deployment.

## 4. Additional stress validation (separate from 617)

The initial supplemental optimized full 16+8 normal15 run hit an emulator ABORTED transaction lock timeout at approximately 185 seconds; the isolated fixture cleanup also returned HTTP 409 lock timeout. It did not finish and the following cases in that runner were not executed. There is no proof of a production application defect from this timeout; nor is the optimized 16+8 run claimed passed. The required 22-match lifecycle passed independently. Fresh isolated per-workload emulator instances completed the following seven-match/eight-team representative optimized scenarios.

| Format and workload | Result | Effective rallies | Live publication calls | Largest private doc (B) | Largest result (B) | p95 local/ack ms |
|---|---|---:|---:|---:|---:|---:|
| 15 normal | PASS | 356 | 392 | 63,623 | 24,569 | 0.699 / 149.656 |
| 21 normal | PASS | 488 | 524 | 85,484 | 33,613 | 0.834 / 189.077 |
| 15 maximum length | PASS | 861 | 144 | 134,119 | 51,173 | 1.201 / 333.812 |
| 21 maximum length | PASS | 1,239 | 172 | 191,899 | 72,935 | 1.923 / 520.590 |

Max workloads were deliberately accelerated/coalesced, not a paced production billing measurement. Largest observed public doc 2,091 B; summary 819 B. Largest private doc about 18.3% of 1 MiB, results about 7%. Four stress runs showed zero ordinary Standby callbacks and zero active listeners after cleanup. Latencies represent local emulator and SDK timings, not a remote or physical device SLO.

Optional twenty-client test: PASS, one test, 254.8 s. Populations 1/5/10/20, 20 authority handovers, 3 offline cycles, 9 audio transfers, 13 expected security denials, one concurrent assignment success and one rejection, retained conflict and offline match completion. 120 s paused-adapter idle: zero reads/writes/deliveries; 90 s modeled heartbeat: 2 eligible devices / 2 writes. 107 listener starts/stops and zero remaining; 0 listener errors; 70 acknowledgement samples, median 176.721 ms, p95 444.774 ms. At 20 clients, convergence after acknowledgement 16 ms. The older mixed-mode stress fixture intentionally attaches extra watches (including Standby); the counts are not the current Phase 8B normal runtime subscription policy. Idle is modeled, not browser timer measurement. Memory samples are not a physical UI leak proof. No repeat requested.

## 5. Firestore quota and performance assessment

Firestore Spark no-cost daily allowance: 50,000 document reads, 20,000 writes, 20,000 deletes for one eligible database. Resets around midnight Pacific time; in January approximate 1:30 PM IST. Confirm actual quota boundary/usage; January 1–2 outdoors and January 2 indoors may share part of a quota day, not simply two Indian calendar days. Sources: https://firebase.google.com/docs/firestore/quotas and https://firebase.google.com/docs/firestore/pricing .

Forecast for four-device operational setup (Primary, Admin, Standby, Projector), no routine live Admin/clean Standby watch. Conservative workload-specific projection uses normal paced publication counts rather than accelerated max observed coalescing; 15 outdoor/7 indoor, 2 document writes per live publish. 2 writer transaction reads, up to 10 rule-dependent reads, 2 live observer deliveries plus 2 dependent listener reads, 5 reads per live heartbeat, 10% retry/reconnect margin, one 2,500 read reserve per quota day, setup and explicit management allowances of 1,000/600 reads per tournament and 320/200 active-primary heartbeat operations; not actual invoiced reads. Prior usage, result/Undo/management operations and index/query billing can vary. Same-day column removes duplicate reserve.

| Scenario | Outdoor reads / writes | Indoor reads / writes | Combined one quota day reads / writes |
|---|---:|---:|---:|
| Observed 22-match lifecycle profile | 17,804 / 1,678 | 9,356 / 760 | 24,660 / 2,438 |
| Normal 15 | 22,996 / 2,268 | 12,840 / 1,156 | 33,336 / 3,424 |
| Maximum 15 | 42,268 / 4,458 | 21,728 / 2,166 | **61,496 / 6,624** |
| Maximum 21 | **56,489 / 6,074** | 28,346 / 2,918 | **82,335 / 8,992** |

Normal estimate within allowance; extreme scenarios cannot be guaranteed on Spark, even separate quota days for outdoor maximum 21. Deletion counts are bounded explicit operations (one result Undo delete in lifecycle; no ordinary per-rally delete); no bulk deletion. Device additional Active or Projector may add thousands of reads: maximum 15 outdoor extra Active modeled ~6,154, extra Projector ~4,394. No new operations introduced here. Phase 10G model metadata is zero extra display reads from existing dataset; existing device enrichment is conditional one metadata update on initialization, not every heartbeat, scoring event or render. Tournament and registration guards, deletion and retirement use explicit reads/transactions only (see existing Phase 10E/G reports for operation breakdown); document read effects of rules and retry/cache behavior are included conservatively rather than claimed as emulator billing.

Quota action: preserve optimized device policy; use one projector, idle Standby, avoid extra Active viewers; avoid repeated Admin refreshes or unnecessary handovers; review usage before/between rounds; plan reset boundary and an operator-approved contingency if nearing quota (particularly 21-point overrides, long deuce matches and shared Pacific day). Do not change scoring or silently disable recovery to save quota. No change to billing plan authorized. Actual production quota usage not read.

## 6. Dependency security audit

Commands executed: npm audit --omit=dev --json --fetch-retries=0 --fetch-timeout=30000 and npm audit --json --fetch-retries=0 --fetch-timeout=30000. Both exited 1: registry.npmjs.org/-/npm/v1/security/advisories/bulk unreachable; npm also could not write the default log directory. Fresh connected vulnerability counts are **UNKNOWN**, not zero. Rerun both with network access before release; no npm audit fix or dependency churn.

Existing Phase 10A temporary dependency exception remains time-limited to the January tournaments (review 9 January 2027). Prior connected production report recorded four high package entries, with transitive Node gRPC advisories. Current lockfile unchanged, SHA256 DBB93D62C4E945C389D1FD7057FAEF41013A477DDC5B3F2E4439D66ACAF8716B. Firebase 12.9.0 / @firebase/firestore 4.11.0; no new dependency installed. Audited actual rendered production browser graph: 175 modules, 171 rendered, zero external imports, no @grpc/grpc-js, @grpc/proto-loader, protobufjs or compat bundle; WebChannel browser modules present. Independent in-memory graph build matched the candidate JS byte-for-byte after only build manifest ID/time normalization (SHA256 29b9ec8df16323bf85d09690af3d14b9efd330e90bfea42a63f116a5c44e7654). This supports the previous browser exposure assessment, not a new complete vulnerability audit; check new advisories too. See https://github.com/grpc/grpc-node/security/advisories and https://github.com/grpc/grpc-node/releases . No credentials or secrets copied to reports; Firebase public client identifiers are not administrative keys.

## 7. Local production artifact and source quality

| Check | Result |
|---|---|
| npm run lint | PASS (final check recorded below) |
| npm run build, both emulator flags false | PASS |
| npm run verify:production | PASS, actual project badminton-tournament-nasibpur, environment production, no emulator configuration |
| Browser bundle exposure graph | PASS within scope above |
| Git diff/whitespace check | Final check recorded below |
| Browser authenticated smoke/actual geometry | BLOCKED — unavailable browser route; manual after approved deployment |
| Connected npm audit (both) | BLOCKED |

Assets: index-RuRU4n4Y.js (~914 KB uncompressed), index-BXUgrr-u.css; current dist/version.json references the local verified candidate. No production deploy. Candidate should be rebuilt and verified after blocker remediation/review; don't deploy this dist. Local artifact validation does not prove production Hosting cache or installed PWA behavior.

## 8. Release gate, commands and rollback

**NO-GO** even though 617/617 pass. Release-blocking P1-A/P1-B directly violate roster/participant integrity. Fresh npm audit, an approved quota contingency and the remaining representative device acceptance also require attention. Physical acceptance is scheduled after an explicitly approved deployment, not claimed as done here. Do not automatically deploy, modify production data, commit, push or start Phase 11. Only a narrowly approved security remediation and validation is recommended; no additional feature enhancement.

If and only if the blocker is corrected, any migration/reconciliation is separately approved and verified, the final tests/audit pass (or documented exception is explicitly accepted), quota plan reviewed and deployment is approved, use these commands from Windows Command Prompt (cmd.exe), not PowerShell:

    cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
    git status --short
    npm audit --omit=dev
    npm audit
    set "VITE_USE_FIREBASE_EMULATOR=false"
    set "VITE_USE_FIREBASE_TEST_EMULATOR=false"
    npm run build
    npm run verify:production
    firebase deploy --only firestore:rules --project badminton-tournament-nasibpur
    firebase deploy --only hosting --project badminton-tournament-nasibpur

Both rules and Hosting are needed for the current unreleased Phase 10G registration/tournament/device metadata contract, assuming the last accepted deployment predates Phase 10G. Confirm actual production releases/versions first; do not infer them from repository history. Record and back up the actual previous Hosting release and currently active rules, verify cross-version compatibility and any approved migration, then rules first, then Hosting. If changes after this report require a different order or migration, re-evaluate instead of blindly applying these commands. Stop on any error; verify release ID, project, artifact version and rules behavior before physical acceptance. Avoid switching during a match or pending recovery. Manual checks include all 27 Phase 10E checks, both scoring formats/swap/reference correctness, permissions/registration and assignment, navigation and mobile model identification, audio assignment/actual playback, recovery/handover and switching.

Rollback: Firebase Console > Hosting > Release history > previous verified release > Roll back (https://firebase.google.com/docs/hosting/manage-hosting-resources#roll-back). Do not attempt blind rollback to an older rule set: a legacy rule set may deny newly enriched device metadata/deletion, swapped teams or current schemas. Prefer retaining compatible secure rules while rolling Hosting back when verified. Only if prior exact rules are backed up, compatible with existing documents/old frontend and approved for security, place them in a separately reviewed temporary Firebase config and deploy only those rules. For example, conditional CMD commands after substituting the verified archived rules file:

    copy /y D:\path\to\verified-previous-firestore.rules "%TEMP%\rollback-firestore.rules"
    echo {"firestore":{"rules":"rollback-firestore.rules"}} > "%TEMP%\rollback-firebase.json"
    firebase deploy --config "%TEMP%\rollback-firebase.json" --only firestore:rules --project badminton-tournament-nasibpur

Run those only when approved and the previous exact deployed rules version is verified; the placeholder path is intentionally not an assumed backup. Record the resulting rules release. Avoid rolling back to older rules that reintroduce corrected swap/deletion vulnerabilities. Hosting rollback doesn't revert Firestore data or local recovery; do not wipe journals or merge conflicting states. If rollback compatibility cannot be established, pause tournament operations and seek explicit corrective approval. No automatic production data rollback.

## 9. Modified files and evidence

New documents: docs/pre-deployment-regression-progress.md, docs/pre-deployment-regression-report.md and isolated diagnostic docs/pre-deployment-registration-reproduction.mjs. No application source, Firestore rules, dependencies, schemas or production records changed. Runtime build output is ignored. Stress-run metrics changed tracked/generated files temporarily; the original clean versions are preserved and current measurements are recorded above, with raw logs and generated metrics retained privately in the local temp evidence directory. Baseline counters remain unaltered. Final reproduction and Git checks below.

### Final diagnostic confirmation

Executed again on a fresh isolated emulator after extending the inactive tournament fixture to use an actual existing registration. Exact reproduction command (from the repository root):

    firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node docs/pre-deployment-registration-reproduction.mjs"

Completed successfully as a diagnostic, meaning the expected vulnerabilities were reproduced; not counted as a security test passing. The negative assertions also confirmed both inactive-tournament Admin edit and delete were denied on an existing document. Output:

    REGISTRATION_EXPOSURE {"denied":{"viewerCreate":true,"refereeInactiveCreate":true,"refereeEdit":true,"refereeDelete":true,"adminInactiveEdit":true,"adminInactiveDelete":true,"nonPrimaryLiveWrite":true,"selfPromotion":true,"nonPrimaryResultWrite":true},"directReferee":{"configuredCapacity":2,"actualTeams":4,"duplicatePairs":2},"scheduledAdminMutation":{"accepted":true,"prematchParticipantsChanged":true},"liveAdminMutation":{"accepted":true,"deletedScheduledTeam":true,"liveStateUnchanged":true,"prematchOptionUnavailable":true},"completedAdminMutation":{"accepted":true,"winnerRosterDeleted":true,"permanentResultUnchanged":true}}

### Final repository verification

Final npm run lint: exit 0. Repeat local artifact verification: exit 0, same candidate manifest and assets. Tracked generated metrics restored to HEAD contents after copying current evidence to the local temp directory; no user changes existed initially. Git diff --check, git diff --cached --check and git diff HEAD --check returned 0 (Git emitted only LF/CRLF conversion notices for restored metric files). Final tracked diff and staged diff empty, HEAD unchanged. New standalone diagnostic and both reports also checked for whitespace/conflict markers. Raw evidence files retained in local TEMP/predeployment-20261220 (including metrics subfolder); temporary logs are not committed or included in Hosting. No new test counted toward 617.
