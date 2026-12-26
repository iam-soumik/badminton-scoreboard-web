# Phase 10N-C verification report

26 December 2026 · [Requirement traceability matrix](phase10nc-requirement-traceability-matrix.md) · [Updated B progress](phase10nb-account-match-corrections-progress.md)

## Subsequent 10N-D verification · 26 December 2026

**X-18 is closed locally. Tournament release remains NO-GO.** The corrected review allows an already authorized Primary to confirm Games 2 and 3 offline. Starting Game 1, restarting a cancelled fixture and cancelling a match still require online verification. The [remediation report](phase10nd-audit-remediation-report.md) lists all 37 extracted rows with their prior and current status. The [progress checklist](phase10nd-audit-remediation-progress.md) records the outstanding release gates.

Seventeen automated evidence gaps and X-18 moved to verified. The current 309 rows comprise 176 verified, 110 manual pending, 4 automated pending, 3 partial, 7 unimplemented, 5 blocked, 2 deferred, 2 superseded and zero outstanding regressions. The four automated rows are 10H-05 and O-01 for one contention incident, O-02 for approval timing and O-03 for the reported duration. X-08 verifies the timer contract only. B3 remains subject to scope approval.

The 232/232 focused application and 1/1 emulator results support this update. The expected consolidated inventory is 744. Neither these focused results nor the earlier 730 unique cases constitute a clean consolidated execution. The original findings, counts, line references and pre-fix comparison below remain the historical 10N-C record.

## Original 10N-C decision

**NO-GO for release or advancement to Phase 11. The requested feature set is incomplete.** B3 has no new player correction flow. B4 now prevents a previously possible offline transition between games. B1, B2 and B4 exist locally, with outstanding acceptance and test gaps. No deployment was attempted.

| Scope | Finding | What remains |
|---|---|---|
| B1 · Password reset | Implemented locally. 10 verified, 5 manual, 1 deferred | Inbox, actual reauthentication and device/recovery continuity. Admin reset remains explicitly deferred. |
| B2 · Safe cancellation | Implemented locally. 49 verified, 16 manual, 8 automated pending, 1 superseded | Complete denial and parent-handler checks, interruption, mixed-version and venue rehearsal. Release the rules before Hosting. |
| B3 · Player correction | 1 existing protection verified, 3 partial, 7 absent, 5 blocked | Decide identity and scope. No new editing path or migration. No approval to treat B3 as deferred was found. |
| B4 · Start review | Implemented for all three games and restarts. 8 verified, 33 manual, 7 automated pending | Check real layouts and end-to-end behavior. Resolve the separate offline regression X-18. |

| Classification | Checks |
|---|---:|
| VERIFIED | 158 |
| IMPLEMENTED — MANUAL ACCEPTANCE PENDING | 110 |
| IMPLEMENTED — AUTOMATED VERIFICATION PENDING | 21 |
| PARTIALLY IMPLEMENTED | 3 |
| NOT IMPLEMENTED | 7 |
| BLOCKED | 5 |
| DEFERRED | 2 |
| SUPERSEDED | 2 |
| REGRESSION DETECTED | 1 |
| **Total** | **309** |

The unit is one matrix row, including separate boundaries, overlapping cross-phase checks and eight observations. Counts reconcile to 119 checks through 10N-A, 154 B checks, 28 cross-phase checks and 8 observations. These are neither test totals nor 309 independent defects. Each row takes one principal status. A missing automated check takes priority over pending physical acceptance. Verified means the stated local property has matching source and execution evidence or, for documentation and absence of additional calls, direct inspection of the relevant paths with supporting tests. No phase inherits blanket approval.

## Snapshot and evidence

| Item | Observed |
|---|---|
| Repository | `D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web` |
| Branch and HEAD | `dev` tracking local `origin/dev`, `0a50b902c1422ce2053d4d02f13322a2417d7cf9`. No fetch. |
| Before audit | Clean. No staged, unstaged or untracked changes. Only the three requested documentation paths changed during the audit. |
| Latest local production manifest | `dist/version.json`, 0.9.0, Build ID `caa8a726-0c22-495b-a2e0-77befe00e39a`, 2026-12-25T10:57:30.029Z, project `badminton-tournament-nasibpur` |
| Provenance | Manifest names `9a808eee7253465166a900a4310e0dab87b48af6` with `dirty=true`. Consistent with precommit B work. The manifest cannot establish byte equivalence to HEAD. Latest deployed Build ID and active rules are unknown. |
| Artifact check | Read-only `node scripts/verify-production.mjs` passed locally during this audit for `index-DSxqqRFQ.js` and `index-NDWbiYxp.css`. B build log records the existing large bundle warning. No rebuild. |
| Rules | Local `firestore.rules` SHA-256 `F9CCDB1774C87B5AEF3498A95F60681B509BE49D32ABD48EE8871FEAD24E09CC`. B2 changes since 10H at `b5fac77` need coordinated deployment. Compare published rules to include any earlier outstanding changes. |

I reviewed the phase progress and reports under `docs/phase10*`, including the 10C reproduction, 10G restriction matrix, 10H checklist, 10M acceptance inventory and B implementation record, along with the operating and rollout guidance. I checked the current code, rules, assertions and available local logs against the final requirements. Historical deployment statements, including the owner's 10E confirmation, do not identify today's production release.

### Execution record and applicability

Paths below are local under `%TEMP%`. Logs can expire and are outside Git. The earlier [B report](phase10nb-account-match-corrections-report.md#validation-and-release) provides the retained narrative.

| Evidence | Finding |
|---|---|
| B1 baseline | `phase10nb-application.log` ends 679/679. B1 inventory 679 + 36 = **715** including 712 previous cases. The integrity retry remains disclosed below. |
| Latest required inventory | **730 unique cases** = 693 application + 37 emulator. B added 11 cancellation/review unit cases, 3 JSX cases and 1 emulator case after B1. |
| Application | `phase10nb2-consolidated/app.txt` shows **691/693**. The Standby mock lacked restartSetup and the Prematch mock lacked onStartGame. The updated adapters in `src/utils/phase8bOptimization.test.js` and `src/utils/tournamentDataCache.test.js` passed **45/45** in `adapters.txt`, including both named failures. This covers 693 unique cases across runs. There is no clean single 693-case pass in these logs. `phase10nb2-focused.log` has 156 passes, overlapping the inventory. |
| Emulator | `phase10nb-final-1798198469191/status.txt` records 14 zero exits. Individual logs total **37/37**, including 36 current-path cases and one pre-10H initialization case. The lifecycle recorded 22 matches, 754 scoring rallies, 845 live writes, 23 result saves, one result deletion and 848 public snapshots. The SDK fixture bypasses React controls. |
| Rule provenance | The retained final directory's rules file matches the archived `9fe420e:firestore.rules` Git blob `c61827ff5118ca3952e2d383db9197465ec1a1c6`. Archived compatibility ran last. The cancellation log shows evaluated lines 94–104, 139–145 and 795–804 consistent with current cancellation rules. The saved copy cannot independently authenticate the exact rules bytes for earlier runs. Preserve a separate rules hash per run before release. |
| Supplemental | `phase10l-validation-20261222-210316/phase8-devices-retry.log` and `phase8-tournaments.log` each show 1/1 and exit 0. Device pressure initially hit a file-open error. **2/2 historical** pressure and optimized normal15, unchanged specs, excluded from 730. No current stress result. |
| Audit-only probes | In memory using Node, actual engine and cancellation helper, live and paused 2–2 both returned idle 0–0. The handler comparison below exercised four Game 2/3 and connectivity combinations. No files, database or browser used by these probes beyond reading source. They do not increase the required inventory. |

B changed runtime and rules after the 715 baseline, so 715 alone cannot clear this build. The latest split-run results remain useful evidence for the tested paths. No later runtime commit was found. **Require a consolidated regression on the final release candidate before release** given X-18, missing integrated checks and provenance limits. Record the exact app and rules revision and keep archived compatibility separate. Documentation-only changes do not invalidate previous passes. No complete suite, stress run, browser automation or production check was repeated here.

## Release blockers and observations

### X-18 · Offline continuation regressed at game boundaries

At `9a808ee:src/pages/ScoreboardScreen.jsx:911-914`, an authorized canScore path dispatched startMatch for the next game. The current `src/components/CenterPanel.jsx:128-136` still offers Start Game, but `src/pages/ScoreboardScreen.jsx:932-969` now requires connectivity, a verified remote baseline and a synchronized queue before opening or confirming review. `src/utils/liveMatchListener.js:8-11` does not itself require connectivity for an already ready Primary.

I loaded the prior and current handler bodies from Git and disk into a local Node harness. The real engine produced waiting Game 2 and Game 3 states after alternating physical-side wins in a 15-point fixture. The harness supplied an owning Primary, confirmed epoch, saved journal, matching verified cache and empty queue. Only navigator.onLine varied. Dispatch and dialog setters were observed with stand-ins.

| Waiting state | Prior handler | Current handler online | Current handler offline |
|---|---|---|---|
| Game 2 | Dispatch in both cases | Review opens, no immediate start | No review or start |
| Game 3 | Dispatch in both cases | Review opens, no immediate start | No review or start |

The new confirmation itself is required. The lost capability is progressing to the next game during an outage. Normal local rallies within an already started game remain separately gated. No loss of saved rallies was demonstrated. The B report advises waiting for sync. I found no explicit supersession of offline continuity in the supplied requirements. Treat the narrower behavior as a regression pending a decision on the authorized offline policy. Verify that decision through the full screen with a connection loss and reconnect, preserving confirmation, recovery and authority checks.

### Other unresolved evidence

- **10H-05 / O-01.** `phase10nb-validation/initial-integrity.log` records zero successful writers where exactly one was expected in `security-tests/phase10h-integrity.spec.mjs:100-137`. The earlier report describes rule service-call errors. Both later integrity tests passed. The failure showed both operations rejected, with no evidence of an unsafe double commit. Establish cause and repeatability before relying on contention behavior.
- **O-02.** The 10L `user.management.log` recorded “Registration is no longer pending.” The concurrent approval assertion expects one approval and one idempotent acknowledgement. The retry and latest B run each passed 4/4. `src/firebase/userManagement.js:37-43` retains both the idempotent branch and rejection. Timing sensitivity remains open. No unauthorized grant was established.
- **O-03.** The abnormal duration report lacks a reproducible fixture. `src/logic/scoringEngine.js:288,426-449` uses wall-clock endpoints. `src/components/ScoreboardLayout.jsx:43-57` ticks only when live and clamps negative display time. `src/utils/utility.js:413-417` calculates whole seconds from end minus start without pause subtraction or the same clamp. Pauses, breaks or different device clocks can affect the result. Obtain original timestamps, handover sequence and displayed versus stored seconds before assigning a cause.
- **Non-blocking by themselves.** Browser voice inventory varies. The legacy voice URI fallback, lack of a separate direction arrow, historical pressure retry and bundle size warning do not establish new defects. The Admin reset deferral and both superseded policies have no implementation debt under this scope. Actual speaker, viewport and deployment acceptance remain release gates.

## Detailed findings

### Earlier phases and cross-phase behavior

- **10C, 10E and 10F.** The portrait reversal remains scoped to the lower Scoreboard panel, including read-only Scoreboard routing. The dedicated Projector has its own layout. The [10C report](phase10c-mobile-scoreboard-layout-report.md) records 40 fixture checks and the later actual 412 × 924 emulator application. The [10E closure](phase10e-admin-sorting-report.md) records 27/27 aggregate production checks with no itemized artifacts. Sorting, separate Projectors and account restrictions remain in the source. Heartbeat recency informs availability and warnings. Owner retirement and administrative deletion remain distinct. The swap changes names, IDs and player arrays together. Rules accept either scheduled order and preserve started participant identity. The swap emulator spec passed. Recheck with B4 on physical devices.
- **10G–10I.** Shared messages and navigation guards, additive Admin and Referee permissions, device model fallbacks and inline field visibility remain active. The 10G operation matrix still needs a role walkthrough. The roster guard checks capacity, normalized unordered pairs, revision, proof and participant references. Shared individual names across different pairs remain allowed. Match Creator removes occupied IDs by round except the current edit. The participant race remains open.
- **10J–10K.** Scoped local storage and exclusive Web Locks coordinate initialization. Existing scoped identities may be inspected without lock support. New unsafe allocation fails closed. A separate session lock gates scoring, audio and the 90-second live Primary/Active heartbeat. Clearing site storage or using a different origin is outside the persistence guarantee. Home and Scoreboard expose promotion, explicit Pull, review, confirmation and retry. The authority epoch fences old publications even when an offline client cannot yet observe demotion.
- **10L, 10N and 10N-A.** Only stored “on” enables playback. Default ON was superseded. The preference omits tournament, match and mode from its key. Browser activation remains separate. Local muting, scope changes and freshness checks suppress obsolete announcements. Passive Standby has no ordinary live watch. Explicit public display and unresolved recovery are separate cases. Admin Devices retains guarded legacy cleanup. It cannot change local mute. Legacy assignment helpers still exist, but the Admin tab list, routes, readiness and role-filtered guide expose no replacement central panel.
- **Voice and speech.** Browser-supplied English voices are grouped by locale, deduplicated by URI or fallback identity, and labelled Local or Network only when known. No gender is inferred. Missing choices fall back without discarding the saved selection. The browser may itself use network voices. No external TTS integration or new Firestore preference operations were found. Test Audio says “This is a test announcement. Audio is working correctly.” Activation says “Audio initialized.” Nonterminal service changes say “Service over.” then serving-side score first, without names. Start and winner events use their own wording. Tests at `src/utils/audioManagement.test.js:280-303` assert numeric scores through game and match point and terminal winner wording. They do not require literal “game point” or “match point” speech. No spoken Deuce suffix is expected.
- **10M.** Preserve the [operator’s 12/12 PASS on 22 December](phase10m-history-score-orientation-report.md#manual-acceptance-closure-22-december-2026-ist) including the mobile and desktop heading check. Git comparison from `0fb103d` found no changes to rallyHistory, MatchHistoryView, utility or historyScoreOrientation tests. The scoring engine diff carries the cancellation marker into New Match. Pull now validates a supplied marker. Neither changes the historical row calculation. SF1 rally 48 retains canonical A=5, B=2 while B-left renders 2–5. Legacy ambiguity remains labelled A/B. Both thresholds, Undo, filters, completed results and refresh/Pull remain covered. **No evidence invalidates those 12 findings.** Cancel/restart and the new confirmation screens were outside that acceptance.
- **Cross-phase X-01–28.** The engine retains the 15 and 21 targets, two-point margin, caps 21 and 30, deciding changes at 8 and 11, rotation, receiver selection, Undo, pause/resume and game boundaries. The lifecycle and application scenarios cover result acknowledgement, New Match, tournament switch guards, round eligibility, winner progression and Final. Projector, standby, version safety, authority, readiness and guide paths remain present. The lifecycle alone cannot test modal flow, actual disconnects or physical output. X-18 is the one demonstrated later behavior loss.

### B1 · Self-service reset

Login and approved Home use the shared Auth-only reset helper. The signed-in path requires matching verified UID and email, confirms the recipient and rechecks the session. The public path normalizes missing and disabled accounts while retaining network, format and rate-limit feedback. Locks prevent simultaneous requests. The Auth emulator changed a password, rejected the old password and compared UID, application approval and device registration. No reset-path Firestore operation, app password storage or token store was found. The request cannot approve or restore a restricted account. Real delivery and recovery after reauthentication remain open. Admin-triggered reset is explicitly deferred under the no-backend decision.

### B2 · Cancellation policy and recovery

Current effective score controls eligibility. A historical maximum is superseded. For all allowed rows the game must also be started, live or paused, in Game 1, with no completed game or result, active tournament, eligible Primary Referee, confirmed Pull, owning tab, verified connection, saved journal and no unsafe outstanding work.

| Cases | Expected and observed scope |
|---|---|
| 0–0, 2–2, 3–2, 5–0 | Allowed by the local predicate. The new probe covered 2–2. The other values are in the retained boundary loop. |
| 3–3, 5–1, 6–0 | Denied locally and by direct emulator attempts. |
| Undo 6–0 to 5–0 | Eligible again after synchronization. The emulator saves Undo before cancellation. |
| Games 2/3, completed match | Local negative cases pass. Rules require clean Game 1. Add explicit direct negative cases. |
| Wrong device, obsolete epoch, missing Pull | Emulator denials observed. Browser ownership and offline safety also require the local handler. |
| Pending, offline, result collision | Source guards and journal tests exist. Complete parent-handler and canonical/legacy result and summary collision coverage. |

The destructive action sits below the court. Keep Match dismisses it. Confirmation rechecks the snapshot, records durable intent, waits for flush and enters a transaction. The write replaces the private game and public projection, advances the revision by one, sets `lastCancellationRevision` and rotates preparation. It leaves the fixture, IDs, teams and tournament progression intact. Score, clock, rally and Undo lists and initial entries reset. Projector waits. The owner retains the fixture, must review again and waits for acknowledgement of a fresh start with one 0–0 row. An existing legacy assignment can be cleared in the same write pair.

The writer and journal compare preparation, revision marker and authority. Rules prevent ordinary marker changes and require an exact cancellation transition and restricted restart. The emulator checks missing or reduced markers, stale revision 999, duplicate intent, swapped restart and races with scoring and transfer. This establishes the tested rejection paths. Rules cannot attest browser locks, physical play or human confirmation. The journal test uses substitute storage. A lost acknowledgement must remain locked until Check cancellation verifies the successor, superseding authority/state or an unchanged predecessor eligible for explicit retry. Never discard ambiguous local data.

| Additional operation | Observed or expected cost |
|---|---|
| Successful distinct-key cancellation | 6 SDK transaction reads for pointer, device, private live, schedule and two result keys. 2 writes and 0 retry reads observed. Two preattached test listeners received one changed document each. A shared key would give 5 reads, unmeasured. |
| Outcome or retry | 1 direct server read for a check. Duplicate committed intent measured 6 further reads and zero further writes. A full retry can repeat the reads. |
| Routine work | No new per-rally SDK calls, permanent subscriptions, polling or heartbeat operations found. B4 uses cached data and existing start publication. Rule dependencies include result summaries and companion documents. Coverage and listener counts cannot establish production billing. |

### B3 · Identity limitation

Draft names can be changed before submission. Existing Admin Edit Team can update both names on an unreferenced team while preserving its document ID. Referees can register teams. A standalone unassigned player entity does not exist. No B3 change appears in the registration paths. A two-name array and a team ID cannot distinguish a spelling correction from replacement or prove person-wide completed participation.

Scheduling, live selection, paused play and completed references block ordinary edits. After cancellation the fixture remains selected. No transaction reconciles updated names with the private and public state, current history, pending journal, competing scores or completion. Existing completed snapshots remain protected under current result controls. The suggested team-ID/slot/old-name/revision approach is a proposal only. Decide whether slot semantics suffice or immutable person identity is required before approving any implementation. Retain current restrictions meanwhile.

### B4 · Start review

Start Match and Start Game 2/3 use the same parent review flow. Review shows the tournament, scheduled label and round, physical sides, all players, right-court server and receiver, effective format, tournament and schedule values, winning margin, cap and deciding change. The two marked diagonal positions imply service direction. Match override is labelled when the effective value differs from the tournament. Game 1 uses first-server selection. Later games use the previous winner and current positions.

Back to Edit, Escape and dismissal change review state. The checkbox, submit latch and revalidation protect Confirm & Start. Only confirmed dispatch reaches the engine, which preserves completed sets and the original timer on later starts. No new review-time Firestore calls were found. Helper and JSX tests do not instrument every parent side effect or simultaneous configuration change. Check dismissal against publication, journal, bracket and speech counters. No later-game deferral was found.

## Manual acceptance and release sequence

Use an authorized isolated rehearsal. Record build, rules revision, device, browser, operator, time and evidence for each result.

- [ ] Check 360, 390, 412 and 430 px portrait, landscape and desktop. Measure horizontal overflow, score buttons, court reversal, long labels, modal scroll, zoom, focus return, keyboard, Escape and double taps. These widths are suggested samples.
- [ ] Exercise Admin, Referee, combined and Viewer access, deletion restrictions, failure warnings, Back, inline errors, roster capacity and assigned-team filtering. Check guide links and readiness in each appropriate role.
- [ ] Verify fresh and returning profiles, simultaneous tabs, heartbeat owner, restart, sign-out/in, distinct accounts, promotion, failed Pull, explicit confirmation and old Primary fencing.
- [ ] Verify public and signed-in reset, cancellation, duplicate clicks, actual test inbox, sign-in with changed password and unchanged roles, registration, audio and recovery.
- [ ] Compare physical positions for both formats, swaps, overrides, all games and corrected restart. Dismiss review and verify no start effects. Change authority or setup while open. Rehearse X-18 and the chosen outage policy.
- [ ] Cancel live and paused games at the permitted edge, reject six, Undo, repeat, restart, inspect timer/history and verify no bracket advance. Check Projector, Active and passive Standby.
- [ ] Interrupt before commit and after commit before acknowledgement. Reopen the same browser, reconcile IndexedDB, race scoring and handover, and exercise mixed versions and safe update refusal.
- [ ] Verify default silence, local preferences and actual OS voices, activation, Test Audio, Bluetooth output, service order, terminal winner and no obsolete speech during mute, switch, cancellation or reconnect.

**Before release**, close B3 scope and X-18, resolve or explicitly disposition the open concurrency observations, complete missing checks, run the consolidated candidate inventory and retain hashes. Confirm production target, versions, existing tournament integrity proof and safe recovery state on every device. No migration is authorized here. The 10A exception covers the recorded four high-severity package findings under the owner's conditions only. The lockfile retains Firebase 12.9.0. Require fresh connected audits and confirmation of static Hosting and applicable backend exposure before release. Review the deferred migration **9 January 2027** per [10A progress](phase10a-dependency-security-progress.md). This audit makes no new dependency security determination.

**Deployment requires separate approval.** During downtime reconcile pending scoring, results, recovery and cancellation. Retain a tested compatible rollback package. Publish protective rules first, verify existing documents and authority, then release verified Hosting. Refresh installed and cached clients and compare Build IDs before using cancellation. If rollback is necessary, suspend play and reconcile intents. Keep marker-aware rules, readers, writers and journal handling. A Hosting-only downgrade can strand attempts. Never clear markers or recovery data as a rollback. See [B deployment and rollback](phase10nb-account-match-corrections-report.md#deployment-and-rollback-after-separate-approval).

Only verification documentation changed. No application, automated test, rule, dependency or production data edits, installation, build, migration, deployment, commit, push or subsequent phase work occurred.
