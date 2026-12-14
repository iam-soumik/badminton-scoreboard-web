# Phase 8 execution checkpoint

Started 2026-12-14. Baseline HEAD `8952d80`; repository initially clean (status, working/index diffs, untracked list checked); preceding Phase 4C commits preserved. User reports production smoke passed; no production connection made here. All tests use isolated `demo-badminton-security-tests` with Auth 19099 and Firestore 18080, or explicit in-memory fixtures. No browser, deployment, commits, pushes or paid services.

## Scenario register

Each entry tracks objective/configuration, expected outcome, actual evidence and remaining work. Update at each batch completion. Raw metrics will be saved under `docs/phase8-metrics/`. Status refers only to executed evidence, not browser behavior.

| ID | Objective/configuration | Expected | Status / actual / remaining |
|---|---|---|---|
| B1 | Baseline clean repository, docs, 381 app + 18 rules + lifecycle | 400 tests | PASS: app 381/381, rules 18/18, lifecycle 1/1 (22 matches) all passed. |
| B2 | Instrument test-only SDK and size/latency metrics | Observations separated from quota estimates | PASS: Vite test-only SDK facade counts actual adapter transaction attempts/reads/committed writes and verified deliveries. `normal15.json` confirms observations. No runtime hooks added. |
| B3 | Normal 15 and normal 21 sensitivity, 16 + 8 teams | 22 completed each, correct history/results | PASS: 22 normal15 and 22 normal21 matches, 1,106 and 1,508 rallies. All bracket checkpoints complete. |
| B4 | Maximum 15/21, all 22 matches each | 123/177 effective rallies per match | FIXED—RETEST PASSED: emulator heap resource failure, isolated max15 Outdoor and Semi-indoor + max21 Outdoor/Semi-indoor all pass; 2,706 and 3,894 rallies. |
| B5 | Independent 1/5/10/20 device populations | Correct roles, live/projection security and listener cleanup | PASS: 1/5/10/20 authenticated SDK clients, all converged, listener cleanup. |
| B6 | Rapid score/Undo, delayed acknowledgements, retry | Coalesced current state, bounded queue | PASS: delayed and retry pressure, 10 enqueues to 2 actual live calls, stale refusal; 4 focused app stress tests passed. |
| B7 | Idle and soak, heartbeat/cache/cleanup | No excess polling, stable resource behavior | PASS (SDK scope): 120s paused idle, 90s modeled live heartbeat, 107 starts/stops; 30-minute soak NOT STARTED. |
| B8 | Offline recovery and reconnect, conflicts | No loss within documented bounds or unsafe publication | PASS: three actual network cycles and offline completion; unresolved authority conflict retained. |
| B9 | Repeated Primary handover, Pull, stale epoch | 20 safely fenced cycles where practical | PASS: 20 handovers (10 live/10 paused), one old Primary offline, competing assignments, mandatory Pull fences. |
| B10 | Audio and security pressure | Exclusive assignment and denied unauthorized operations | PASS: 13 direct rule denials, ineligible audio denied, 9 audio operations, exclusive callback-level playback evidence. |
| B11 | Sizes, bandwidth and Spark quota | Explicit uncertainty and operating recommendation | PASS (estimated model): 16 workload/population rows, daily/reset/combined/monthly sensitivity; actual production quotas NOT STARTED. |
| B12 | Final regression and reports | Actual test counts and readiness | PASS: 385 app, 18 rules, 1 lifecycle, 8 standalone stress command tests; build/lint pass; diff checks final below. |

Baseline documentation reviewed: Phase 4A security, Phase 4B management and progress, Phase 4C progress, multi-browser progress; existing lifecycle, rules and synchronization adapters inspected. Earlier lifecycle uses two tournament brackets but only one maximal match; new workloads must exercise every match, not reuse that number as full maximum evidence. Browser-specific IndexedDB, audible playback and physical connection tests remain out of scope.


### B4 checkpoint — FAIL (emulator resource failure; recovery underway)
Maximum 15 outdoor completed all 15 matches (1,845 rallies, 484 live calls, 16 saves, 1 delete; checkpoint max15-16-initial.json). Subsequent run failed with ABORTED transaction lock timeout; emulator log records java.lang.OutOfMemoryError: Java heap space during rules-context JSON generation. No evidence of scoring/rules regression. Retest in separate emulator instances, burst size 24 (explicitly accelerated), with larger test JVM heap; no rules/runtime modification.

### B4 retest checkpoint — FIXED—RETEST PASSED (max15 split workload)
The 16-team checkpoint plus an isolated 8-team retest completed 22/22 matches, 2,706 effective rallies (123 per match), with full histories and results. Original emulator heap failure retained above. Max21 and normal21 remain in progress. The split runs do not independently test cross-tournament switching; normal15 and baseline lifecycle do.

### B6/B7 deterministic targeted checkpoint — PASS
Four new tests in src/utils/phase8Stress.test.js: 15/21 maximal histories with Undo/recompletion; 40 rapid scoring events plus Undo/rescore under delayed acknowledgement (two writes); 100 cache lease cycles bounded to two inactive entries, 300 starts/stops. All 4 passed. Actual emulator device pressure remains pending.

### B4 max21 outdoor checkpoint — PASS
15/15 matches, 2,655 effective rallies, 364 accelerated live calls, maximum estimated private 191,908 bytes, result 72,944 bytes, recovery JSON 133,937 bytes. Retest 8-team underway.

### B4 maximum workload completion — FIXED—RETEST PASSED
All 22 matches in both maximum workloads completed (15: 2706 effective rallies; 21: 3894), on separate isolated emulator instances after the initial max15 resource failure. Max21 Outdoor 15 and Semi-indoor 7 both passed. Full normal21 run in progress. Size analysis script added; figures provisional until all checkpoints arrive.

### B3 normal21 outdoor — PASS
15/15 matches, 1,020 effective rallies, 1,094 live write calls, 16 saves, 1 delete. Semi-indoor running. Final app regression 385/385 PASS, lint PASS, production build PASS (existing 765 kB JS chunk warning).

### B3 all normal workloads — PASS
Both normal15 and normal21 16/8-team checkpoints completed. Split normal21 runs used fresh emulators, so switch isolation evidenced by normal15 and baseline lifecycle. B5–B10 IN PROGRESS: 20 independent authenticated SDK clients, actual 120s pause idle plus modeled 90s live heartbeat, contention/recovery/audio/role checks.

### B5/B7 device population and real paused idle checkpoint — PASS
1, 5, 10, 20 independent SDK accounts and devices all converged after last acknowledged scoring write (20/17/11/30ms respectively); 8/28/55/107 adapter listeners. Twelve expected security denials, zero listener errors. Paused elapsed 120,071ms with 107 listeners, 0 new direct reads, tx attempts, writes or deliveries. 1 cache entry. No React/browser timers mounted. Modeled live heartbeat now in progress.

### B5–B10 combined device run — PASS (SDK scope)
Complete device test PASS 1/1, 254.2 s, 1/5/10/20 clients. B6 10 enqueue events → 2 live calls, 694ms convergence, retry 243ms, stale revision blocked. B7 real paused 120,071ms no writes/reads/deliveries; modeled live 90,118ms exactly 2 heartbeat writes; 107/107 listeners stopped, 0 remaining, no errors; 30-minute real soak NOT STARTED. B8 actual three disconnect/reconnect cycles, offline completion 43 rallies saved, authority conflict record retained. B9 20/20 alternating live/paused handovers including one offline old Primary; competing assignment one accepted/one rejected, exactly one owner, stale and pre-confirm fencing. B10 13 expected direct denials, ineligible Active audio rejected, 9 assignment/transfer/disable operations, 2 projected audio callbacks without other projector callbacks in rapid pressure window. No physical audio/React/IndexedDB testing. Device details in devices.json. B11 PASS planning model 16 rows, measured SDK vs estimated quota/outbound separated; no production measurement. B12 final rules/lifecycle rerunning.

### B12 final Firebase rules — PASS
18/18 security tests (exit 0), including active Primary revocation requires handover and role restoration fresh assignment. Lifecycle integration rerun in progress. Standalone max15 Outdoor retest planned afterward to close the initial single-process emulator failure with a clean test result.

### B12 final lifecycle — PASS
1/1 (22 matches, 754 rallies, 845 live calls, 23 saves, 1 delete, 848 public snapshots; test 84.5 s). Existing 381 application plus 18 security plus lifecycle = 400 preserved; expanded app 385 + 18 + 1 = 404. Additional SDK stress commands tracked separately. Isolated Outdoor max15 standalone retest in progress.

### B4 standalone Outdoor max15 retest — FIXED—RETEST PASSED
15/15 matches, 1,845 effective rallies, 304 live calls, 16 result saves, 1 result delete, 61135ms bracket time; isolated test 1/1, zero failed transactions or remaining listeners. Original failed combined run and its 15-match checkpoint preserved; all final 16/8 bracket counts green. Quota model regenerated from final metrics.

### Final verdict — PASS within tested scope, production readiness conditional
381 prior app + 18 rules + 1 lifecycle preserved. 385 app + 18 rules + 1 lifecycle = 404; 8 additional completed stress tests = 412 final successful test executions (targeted four not double-counted). Initial combined max15 failure explicitly retained. Build/lint PASS, both git diff checks PASS; no production app changes. 30-minute soak, mounted browser UI/IndexedDB/audio, actual production quota measurements NOT STARTED per scope/practical constraint. No deployment/commit/push/Phase 9.
