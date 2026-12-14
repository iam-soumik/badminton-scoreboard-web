# Phase 8 — Stress testing and production readiness report

**Status: emulator workload, SDK stress and regression validation PASS; production readiness conditional on quota monitoring and deferred manual/long-soak checks.**

Date: 14 December 2026. Baseline HEAD `8952d80` (Phase 4C deployed and smoke-tested per user, not independently accessed here). No deployment, production Firebase connection, data change, billing upgrade, commits or push. No browser automation, computer use, screenshot or physical-device tests. Test-only code, docs and npm scripts added; no changes to scoring, security rules, authority, audio, recovery, application listeners, heartbeats or UI.

## 1. Environment and methodology

- Firebase project `demo-badminton-security-tests`, loopback Firestore `127.0.0.1:18080`, Auth `127.0.0.1:19099`, `firebase.test.json`. Development-only Vite SSR loads actual application adapters using explicit `VITE_USE_FIREBASE_EMULATOR=true` and `VITE_USE_FIREBASE_TEST_EMULATOR=true`; independent named SDK apps and unique password-authenticated fixture accounts/devices. Trusted emulator-only REST seeds the approved account documents; all tournament/scoring/device/result operations are authenticated and checked against existing rules. Test-only guard checks project and emulator variables; hardened after tournament runs to verify SDK host/SSL and Auth emulator config. No admin production SDK credentials.
- Actual scoring engine, match creation, Pull, result persistence, live projection, transaction, audio assignment and recovery helpers; finite accelerated workloads, not browser clicks or wall-clock gameplay. Independent devices use the actual Firebase SDK and distinct identities. Handover adapter mirrors AdminPanel atomic data path; not the mounted UI handler. Storage injection models recovery journal, not real browser IndexedDB durability. Audio playback is callback-level, not speakers.
- Test-only SDK facade measures direct document gets, query returned document/minimum counts, transaction read attempts and retries, committed sets/updates/deletes, distinct server-confirmed document deliveries, listener starts/stops, estimated document payloads and timing. It does not count exact HTTP messages, transport retries, security-dependent read billing, index entries or physical network bytes. Listener snapshots deduplicated by document contents; metadata-only callbacks are not counted as additional deliveries. Removed query entries and rule-dependent reads can be billed differently. Seeded trust records not included in SDK metrics.
- `docs/phase8-metrics/`: durable per-tournament checkpoints, complete normal15 run, separate runs following emulator resource failure, device checkpoint/final metrics, quota-model JSON. Metric latency measured locally on the test host, not Firebase production RTT or human perception.

## 2. Tournament workload outcomes

Normal matches use deterministic varied straight-game and three-game sequences, deuce-adjacent games, pause/resume and Undo/recompletion; default tournament format 15, explicit 21-point match overrides for sensitivity. Max matches reach cap in all three games (21–20 or 30–29), including third-game court change, alternating game winners, correct advance of eligible round, championship and winner. Actual stored history compared with scoring state, each game initial state present, court state decodable, private history not exposed via public result/live projections. Completed Undo deletes both result and summary, re-completion re-saves, then New Match. Both normal15 and baseline lifecycle validate switching between two distinct tournaments and preserving records. Split max/normal21 checks each independent bracket, not independent proof of cross-tournament switch.

| Workload | Teams | Matches | Effective rallies | Scoring events incl. rescoring | Live sync calls | Result saves / deletes | Public callbacks | Elapsed s | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| normal15 | 16 | 15 | 750 | 752 | 824 | 16 / 1 | 826 | 78.0 | PASS |
| normal15 | 8 | 7 | 356 | 358 | 392 | 8 / 1 | 394 | 37.6 | PASS |
| max15 | 16 | 15 | 1845 | 1847 | 304 | 16 / 1 | 306 | 61.1 | PASS |
| max15 | 8 | 7 | 861 | 863 | 144 | 8 / 1 | 146 | 31.4 | PASS |
| normal21 | 16 | 15 | 1020 | 1022 | 1094 | 16 / 1 | 1096 | 116.7 | PASS |
| normal21 | 8 | 7 | 488 | 490 | 524 | 8 / 1 | 526 | 62.5 | PASS |
| max21 | 16 | 15 | 2655 | 2657 | 364 | 16 / 1 | 366 | 90.3 | PASS |
| max21 | 8 | 7 | 1239 | 1241 | 172 | 8 / 1 | 174 | 48.5 | PASS |

Total **88 matches, 9,214 effective rallies, 3,818 live sync calls, 96 result saves and eight result deletes** (separate projected summary saves/deletes). Max15 2,706 and max21 3,894 effective rallies, exactly 123/177 per match. Maximum tests accelerated (burst size 24 in the final completed runs). Original max15 Outdoor checkpoint used burst 12, preserved separately. Normal paced one enqueue/drain per effective rally. No failed transaction/retry at completed checkpoints.

### SDK operation counts by completed tournament

| Workload | Teams | Direct reads | Query read count | Transaction reads | Transaction calls / attempts | Committed doc writes | Doc deletes | Verified live deliveries |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| normal15 | 16 | 33 | 215 | 1758 | 862 / 862 | 1738 | 2 | 826 |
| normal15 | 8 | 19 | 55 | 843 | 412 / 412 | 831 | 2 | 394 |
| max15 | 16 | 33 | 215 | 718 | 342 / 342 | 698 | 2 | 306 |
| max15 | 8 | 17 | 55 | 350 | 166 / 166 | 338 | 2 | 146 |
| normal21 | 16 | 33 | 215 | 2298 | 1132 / 1132 | 2278 | 2 | 1096 |
| normal21 | 8 | 17 | 55 | 1110 | 546 / 546 | 1098 | 2 | 526 |
| max21 | 16 | 33 | 215 | 838 | 402 / 402 | 818 | 2 | 366 |
| max21 | 8 | 17 | 55 | 406 | 194 / 194 | 394 | 2 | 174 |

Normal15 cumulative final validation includes additional tournament switch and two result checks after the per-tournament checkpoint (see normal15.json). Setup and non-rally changes are counted. Query read count includes minimum charge for empty query. The two live writes per committed sync (private + public) are not one billable write. Result save/delete likewise paired. Security-rule accesses, wire repetition, and initial trusted account fixtures are excluded from observed SDK count.

### Latency and payload size measurements

| Workload | Teams | Local scoring p95 / max ms | Live ack p95 / max ms | Public convergence after result ack max ms | Private live KiB (observed max) | Public live KiB (observed max) | Result KiB | Summary KiB | History KiB | Recovery JSON KiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| normal15 | 16 | 0.702 / 1.573 | 156.655 / 839.042 | 0.369 | 62.40 | 2.02 | 24.02 | 0.81 | 23.09 | 41.75 |
| normal15 | 8 | 0.73 / 3.635 | 176.29 / 545.165 | 0.622 | 62.40 | 2.01 | 23.99 | 0.80 | 23.08 | 41.74 |
| max15 | 16 | 1.422 / 28.82 | 346.57 / 487.402 | 0.233 | 131.31 | 2.05 | 49.98 | 0.81 | 49.06 | 91.32 |
| max15 | 8 | 1.499 / 5.997 | 357.642 / 426.114 | 0.418 | 131.29 | 2.04 | 49.97 | 0.80 | 49.06 | 91.31 |
| normal21 | 16 | 0.899 / 2.518 | 185.86 / 568.725 | 0.299 | 83.82 | 2.02 | 32.83 | 0.81 | 31.96 | 58.96 |
| normal21 | 8 | 0.884 / 2.322 | 232.667 / 745.917 | 0.343 | 83.81 | 2.01 | 32.83 | 0.80 | 31.97 | 58.94 |
| max21 | 16 | 2.076 / 47.978 | 463.649 / 835.999 | 0.314 | 187.73 | 2.05 | 71.23 | 0.81 | 70.31 | 130.80 |
| max21 | 8 | 2.001 / 16.062 | 493.247 / 695.938 | 0.462 | 187.72 | 2.04 | 71.23 | 0.80 | 70.31 | 130.79 |

Peak estimated private live document **192,237 bytes (18.3% of 1 MiB)**; app's safe guard 900 KiB. Public payload ~2 KiB. Permanent history/result max ~71 KiB; the largest recovery journal is local JSON, not Firestore. Estimates include document path/field overhead; synthetic paced measurements may omit current audio metadata and approximate Timestamp encodings. A cap-based workload supports comfortable document-size headroom for these synthetic names, not a guarantee for every allowable legacy/custom payload or actual index-entry constraints.

## 3. Incident and recovery

- Initial max15 combined run: completed Outdoor 15/15, then emulator returned `10 ABORTED: Transaction lock timeout`. Firestore emulator log showed `java.lang.OutOfMemoryError: Java heap space` during rules-context JSON serialization (gson); this is a confirmed local emulator resource failure, not a demonstrated application defect. Preserved `max15-16-initial.json` and initial log finding. Remediation: split isolated emulator runs by tournament, test-only `JAVA_TOOL_OPTIONS=-Xmx2560m`, burst 24 for later maximum runs. The remaining seven max15, both max21 and both normal21 completed. Original 15-match max15 evidence retained. A fresh standalone Outdoor retest passed all 15 matches, 1,845 rallies, 304 live calls, zero failed transactions; 61.135s bracket time. The original single-process combined max15 run did not pass in one uninterrupted session, but both standalone tournaments did. No production code changes or rules relaxation.
- No functional scoring/security defect confirmed in the completed tournament workloads. No risk-bearing architecture changes made.

## 4. Listener and Firestore frequency source audit

- `App.jsx`: one own approved-account `onSnapshot`; focus/visibility/online reconciliation is event-driven, one bounded read transaction, not recurring polling. `useDeviceStatus` registration and one own-device watch; `tournament.js` active pointer and configuration watches. No per-rally listener registration there.
- `ScoreboardScreen.jsx`: private live watch depends on tournament/device/recovery lifecycle instead of each rally. Live writer gets device and live document and atomically writes private and public. Recovered write additionally verifies active tournament. `createLatestStateSync` serializes and retains only newest pending snapshot, no timer/poll. One heartbeat write per 90 seconds only for Primary/Active, `tabGranted === true`, `matchStatus === live`; none in paused/idle/finished. No heartbeat cadence change.
- `ProjectorView.jsx`: one public live watch, cleanup on tournament/unmount; no polling, no full rally/Undo history. `AdminPanel.jsx`: one devices collection watch, one live watch, one shared approved-account collection watch (`useAdminAccounts`), no per-device account lookup. 10-second local `setNow` for freshness display, not a Firestore operation. User Management registration-request watch only when opened; account list reused.
- `useTournamentData.js`: one lease per tournament/dataset (`teams`, `tournamentMatches`, `resultSummaries`); compact result records and max two inactive cache entries; release stops watch. `TopBar` and scoreboard timer render local clock, not database traffic. Recovery journal local storage only; local size and state-token checks prevent unsafe overwrite. No production listeners were instrumented or added; direct React effect behavior has not been mounted in this test.

## 5. Quota and recommended operation

See [phase8-firestore-quota-analysis.md](phase8-firestore-quota-analysis.md) for 16 workload/device combinations, isolated SDK observations vs projected daily operations, conservative rule/reconnect allowances, monthly payload and storage estimates, extended/same-quota-day sensitivity and configurable reserves. The user event times are not known precisely; modeled 8h outdoor/5h semi-indoor and 12h/8h sensitivity are assumptions. Jan 2 13:30 IST approximate free quota reset (midnight Pacific PST). Reads, not document size or write quota, are the limiting resource at high populations. Actual Spark usage and billing cannot be observed by emulator tests; verify actual console before event and between rounds.

## 6. Reproduction (Windows CMD, project root)

Use installed Firebase CLI/Java, dependencies and isolated test config. The JVM heap setting is test process only; adapt to available memory. Firebase config cache isolated from production CLI login.

```bat
set XDG_CONFIG_HOME=%TEMP%\firebase-phase8-config
set CI=true
set JAVA_TOOL_OPTIONS=-Xmx2560m
set PHASE8_WORKLOAD=normal15
set PHASE8_TEAM_COUNT=
npm run test:phase8:tournaments
set PHASE8_WORKLOAD=max15
set PHASE8_TEAM_COUNT=16
npm run test:phase8:tournaments
set PHASE8_TEAM_COUNT=8
npm run test:phase8:tournaments
set PHASE8_WORKLOAD=max21
set PHASE8_TEAM_COUNT=16
npm run test:phase8:tournaments
set PHASE8_TEAM_COUNT=8
npm run test:phase8:tournaments
set PHASE8_WORKLOAD=normal21
set PHASE8_TEAM_COUNT=16
npm run test:phase8:tournaments
set PHASE8_TEAM_COUNT=8
npm run test:phase8:tournaments
npm run test:phase8:devices
node security-tests\phase8-quota.mjs
node --test src\utils\phase8Stress.test.js
npm test
npm run test:rules
npm run test:lifecycle
npm run build
npm run lint
git diff --check
git diff --cached --check
```

Do not run overlapping commands that start the same emulator ports; each command shuts down its isolated instances automatically. Running a scenario overwrites its metric file; retain prior checkpoints when comparing regressions. Final counts and device outcome are recorded below.

## 7. Manual acceptance and unresolved evidence boundaries

No manual browser/device tests were performed (explicit restriction). Before tournament day, the operator should verify using their actual authorized phones/tablet/PC/projector and network:

1. Admin, Primary Referee, Active/Standby Referee and Viewer/Projector sign-in, device identity, proper navigation/restriction states, no unauthorized scoring. Keep backup hardware signed in with distinct identity.
2. Fresh tournament: mandatory Pull and confirmation; Prematch selection and first match start at 15 points; repeat 21 override; verify score, receiver/server and court side, match completion, results/history and next match without refresh. Test after refresh and tournament switch, not on live production tournament data without careful planning.
3. Actual IndexedDB persistence after browser refresh/close/reopen, tab lock and mobile backgrounding; offline score/Undo, reconnect and recovery conflict; confirm no automatic release of unresolved recovery data. During an outage, do not attempt concurrent scoring on another Primary until safe handover and verified Pull.
4. Actual speaker initialization, prepared/live/paused audio assignment, transfer and Disable All; verify prior physical speaker stopped, no duplicate/replay on refresh, Pull, handover, offline/reconnect or history restoration. Callback-level eligibility does not prove actual device sound output.
5. Full physical projected display performance, app responsiveness and battery/network behavior; actual UI screen-by-screen idle and navigation listeners; 30-minute (or longer) real continuous soak, including long disconnection and heartbeat timers. The SDK workload has finite accelerated and short real-time idle observations only; no claim of 30-minute endurance or React/IndexedDB runtime proof.
6. Before tournament start and at intervals between rounds, verify actual Spark quota usage and monthly transfer; choose the smallest device roster and track any override to 21 points. Avoid unnecessary tabs, displays and historical views. Confirm quota reset is near 13:30 IST on Jan 2, not midnight IST.

## 8. Independent SDK device / pressure / recovery run — PASS

Command `npm run test:phase8:devices`: 1/1, 254.2 s (including 120-second paused observation and modeled 90-second live heartbeat). 20 independent Firebase apps/accounts/device registrations, actual loopback SDK operations. The population table includes initial setup and four paced rallies per stage (first stage also Start); convergence time observed after last acknowledged write, not end-to-end WAN delay. Admin-only, Viewer, Referee read-only, one Active, one Primary and six assigned Projector devices in final roster; two separate Admin-only accounts. Screen subscriptions are SDK equivalents, not mounted browser screens.

| Concurrent clients | Active listeners | Initial deliveries during stage | Distinct deliveries during stage | Transaction attempts | Expected denied SDK operations | All-client convergence after ack ms |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 8 | 9 | 14 | 5 | 0 | 20 |
| 5 | 28 | 20 | 40 | 9 | 4 | 17 |
| 10 | 55 | 45 | 85 | 10 | 4 | 11 |
| 20 | 107 | 90 | 194 | 15 | 4 | 30 |

- **Idle:** 120,071 ms paused with 107 listeners, zero new direct reads, transaction attempts, writes or deliveries. Cache entries 1. Heap used 94.0 MiB to 50.9 MiB; RSS 212.3 → 111.6 MiB. Node process memory sampling, not browser heap.
- **Heartbeat:** 90,118 ms live window, 2 eligible devices, exactly 2 actual timestamp writes; explicit test-only cadence model based on production condition (no React timer invoked). Static source and paused SDK window show no extra runtime polling introduced.
- **Rapid pressure:** 10 local enqueue operations incl. Undo/re-score, 2 actual live calls, newest history matched confirmed server. Two modeled in-flight/latest slots; local scoring p95 1.473 ms, convergence 694 ms; rejected stale revision (newer-remote-revision); injected acknowledgment error retried 243 ms.
- **Offline:** three actual SDK network-disable/enable cycles with local score/Undo and journal storage injection, guarded resume and acknowledgment; one offline former Primary retained unresolved authority-conflict record and refused publication; entire remaining match finished offline, 43 effective rallies persisted after reconnect; switch blocked before result save then succeeded after result acknowledgment. Total 5 enableNetwork calls. No browser process crash or IndexedDB measured.
- **Handover:** 20/20 cycles, 10 live and 10 paused; epochs 2→21 monotonic, stale former Primary refused each time, target blocked until Pull/confirmation. Handover elapsed 650–1209 ms; median 795 ms (nearest-rank). One cycle old Primary actually offline, with preserved conflict. Concurrent two Admin transactions: 1 accepted, 1 rejected, one Primary and epoch 21→22, 299 ms. Rejection reason not separately captured; final single owner and fence explicitly asserted. Confirmation for main primary uses actual adapter; second SDK uses equivalent fresh server reads, validation and authorized confirmation update.
- **Audio:** assignment to noneligible Active refused; 9 assignment/transfer/disable operations; 2 distinct announcement callbacks following rapid scoring on assigned Projector, zero other Projector announcements in that pressure window; assignment to second Projector did not replay. Primary audio revoked on tested handovers, final disable-all and New Match/tournament safeguards. Prepared-state assignment and real projector projection tested in all tournament workloads. Physical speaker exclusivity and audio browser initialization not measured.
- **Security:** 13 direct expected denial cases (Viewer private live/other account/results; Active unauthorized live write; Viewer result mutation), actual rule-checked scoring authority rejections, expected blocked audio and switch. No rule edits. Role revocation/authorization additionally covered by existing security and application tests; no new multi-client role-disable scenario executed here.
- **SDK totals:** direct reads 75, query read count 58, transaction read attempts 444, committed document writes 265, deletes 0, distinct deliveries 1786. 184 transaction calls / 184 attempts (3 rejected transactions, incl. disallowed audio, concurrent assignment loser, unsaved switch; no additional callback retry). 13 expected denied direct operations. 107 listener starts, 107 stops, 0 remaining, 0 errors. Live writer ack median 200.3 ms/p95 341.574 ms.
- **Cleanup/memory:** 1 inactive cache entry (limit 2), heap used at cleanup 75.8 MiB, RSS 354.8 MiB. RSS increased during further stress/transactions, while used heap below initial idle start; no remaining active tested subscriptions, but short observation is insufficient to establish no long-run leak.

Unexecuted device sub-scenarios: actual production browser login/logout or role changes during UI runtime, browser refresh/tab restoration, physical sound and device disconnection, real 30-minute soak, exact HTTP/WSS frame count, live per-screen React registration and memory profiling. These are not marked passed.

The 88-match bracket workload used one scoring SDK client and one independent Viewer/Projector. The 1/5/10/20-client pressure suite used a separate scored match. A complete 88-match × all population combinations matrix or 30-minute continuous run was not executed; quota extrapolates paced workload demand to larger populations rather than asserting those combinations were directly executed.

## 9. Paced payload and retention sensitivity

Size estimates for every measured local scoring state and preparation/game/New Match/pause/court/Undo transition, regardless of actual coalescing. Counts derived from scenario loops (2 games plus additional third game/court changes, new/preparation and four special transitions), not actual network frames. Data transfer per match depends on client mix and transaction reads; quota document models both.

| Workload | Teams | Sampled local transitions | Mean private KiB/transition | Mean public KiB/transition | Private KiB/match | Public KiB/match | Mean result KiB/match | Retained results KiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| normal15 | 16 | 824 | 27.28 | 1.58 | 1498.66 | 86.97 | 21.10 | 316.43 |
| normal15 | 8 | 392 | 27.56 | 1.57 | 1543.38 | 88.15 | 21.41 | 149.88 |
| max15 | 16 | 1939 | 64.04 | 1.60 | 8278.36 | 207.24 | 49.97 | 749.57 |
| max15 | 8 | 907 | 64.04 | 1.59 | 8297.30 | 206.59 | 49.96 | 349.73 |
| normal21 | 16 | 1094 | 36.81 | 1.58 | 2684.79 | 115.40 | 28.18 | 422.69 |
| normal21 | 8 | 524 | 37.51 | 1.57 | 2807.59 | 117.81 | 28.83 | 201.83 |
| max21 | 16 | 2749 | 91.54 | 1.60 | 16775.79 | 293.99 | 71.22 | 1068.35 |
| max21 | 8 | 1285 | 91.53 | 1.60 | 16802.83 | 292.86 | 71.21 | 498.49 |

## 10. Final automated validation

| Command / suite | Outcome |
|---|---|
| Initial baseline `npm test` | 381/381 PASS |
| Initial Emulator security | 18/18 PASS |
| Initial lifecycle integration | 1/1 PASS |
| Focused `node --test src/utils/phase8Stress.test.js` | 4/4 PASS (also included in full app) |
| Final `npm test` | 385/385 PASS, 0 failures (~11.93 s) |
| Final `npm run test:rules` | 18/18 PASS, 0 failures (~18.95 s) |
| Final `npm run test:lifecycle` | 1/1 PASS, 22 matches, 754 scoring rallies, 845 live calls, 23 result saves, 1 result delete, 848 verified public snapshots; ~84.5 s |
| Phase 8 bracket tests | 7 completed test-command passes: normal15 combined, max15 16/8 individually, max21 16/8 individually, normal21 16/8 individually. Original combined max15 emulator heap failure retained and isolated retests passed. 88 workload matches in final checkpoints, excluding original repeated Outdoor run and existing lifecycle. |
| Phase 8 independent device stress | 1/1 PASS, ~254.2 s, 20 clients and 20 orderly handovers plus assignment race |
| `npm run build` | PASS, 142 modules, CSS 37.80 kB, JavaScript 764.94 kB minified / 237.65 kB gzip. Existing Vite >500 kB chunk warning (already documented Phase 4C). |
| `npm run lint` | PASS, exit 0, including final rerun |
| `git diff --check`, `git diff --cached --check` | PASS, exit 0; CRLF conversion notices are not whitespace errors. |

**Baseline preserved:** all 400 previously passing automated tests (381 app + 18 security + one lifecycle). Expanded baseline 404 passing (385 + 18 + one). Separately 8 new emulator stress test-command passes, combined final successful count **412** without double-counting targeted four or baseline reruns. Initial maximum combined resource failure reported separately, no unexecuted scenario counted.

## 11. Conclusion

**Scoring and tournament lifecycle stress: PASS. SDK multi-device pressure, authority fencing, recovery safeguards, audio controller and security: PASS within executed scopes. No new application defect identified; only isolated emulator Java heap exhaustion fixed operationally. No application/rules/heartbeat/polling changes.**

**Production readiness: conditional.** Normal 15-point workload supports practical small rosters under modeled Spark headroom; 3 core devices estimated 25,449 Outdoor / 14,091 Semi-indoor reads with reserve. All-maximum 15 workload with 3 devices approaches limit (47,130 Outdoor reads); all-maximum 21 with 3 exceeds it (63,168 Outdoor reads). No guarantee for real quota usage; actual usage, 30-minute soak and physical acceptance remain to verify. Do not deploy or commit/push as part of Phase 8. No Phase 9 started.
