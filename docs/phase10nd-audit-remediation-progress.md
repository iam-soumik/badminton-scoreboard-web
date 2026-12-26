# Phase 10N-D remediation progress

26 December 2026 · [Detailed report and 37-row extraction](phase10nd-audit-remediation-report.md) · [309-row matrix](phase10nc-requirement-traceability-matrix.md)

**Remediation and reporting complete. Tournament release remains NO-GO.** No P0 regression is outstanding in the reviewed scope.

## Recovery checkpoint

Resumed in `D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web` on `dev`, HEAD `d2d191f3198b0ed9161aa081c633cd26cc2bd611`, one commit ahead of the local tracking reference. At resume eight changes were staged. There were no unstaged or untracked files. The six implementation and test files below, the updated matrix and the new remediation report were present. The staged work was preserved.

- [x] Checked `src/pages/ScoreboardScreen.jsx`, `src/utils/startReview.js` and `src/components/MatchReview.jsx`. The earlier queue, fresh bracket and connected-dialog requirements blocked a legitimate continuation. The local exception is limited to an existing ready Game 2 or 3 session and its saved attempt. Review, ownership, confirmed Pull, epoch and journal checks still apply. No additional routine reads, writes, subscriptions, polling or heartbeats were introduced.
- [x] Checked `src/utils/phase10ndContinuation.test.js`, `security-tests/phase10nd-screen.mjs` and `security-tests/phase10nd-continuation.spec.mjs` against the retained logs. No application or test changes were necessary on resume.
- [x] Verified the existing matrix and report against the original 309 IDs and descriptions. All 37 extracted checks retain both classifications in the report. Split the live and paused B3 assessments. Added this progress document and subsequent checkpoints in [10N-C](phase10nc-requirement-verification-report.md) and [10N-B](phase10nb-account-match-corrections-progress.md).

## Execution and reconciliation

| Retained log under `%TEMP%` | Evidence | Applicability |
|---|---|---|
| `phase10nd-parent.log` | 11/11, zero failures or skips | Earlier subset. Two further cases covered elapsed time and failed transport. |
| `phase10nd-focused.log` | 232/232, zero failures or skips | Includes the final 13 new application cases. All runtime files, the parent harness and application tests predate this log. |
| `phase10nd-emulator.log` | 1/1, zero failures or skips, exit 0 | Postdates the final integration fixture. Confirmed cancellation, corrected restart, offline Games 2 and 3 and reconnect in a 21-point match. Three starts, 43 rallies, two completed games and one fresh score announcement. |

The staged emulator test was extended after the application selection. It is a separate entry point and its final execution covers that change. The parent count is not additive. The retained ESLint and MJS syntax checks applied to the final source. Git checks cover staged and unstaged diffs and a separate whitespace check covers the new progress file. No repeated application run, emulator run or build on resume.

**Current counts** — 176 verified, 110 manual pending, 4 automated pending, 3 partial, 7 unimplemented, 5 blocked, 2 deferred, 2 superseded and 0 regressions. The 18 verified changes comprise B2E-04, B2E-05, B2E-08, B2E-09, B2E-10, B2E-23, B2R-01, B2R-02, B4A-07, B4A-08, B4A-09, B4P-04, B4P-05, B4P-06, B4P-07, X-08, X-18 and X-25.

| Open category | Exact IDs and scope |
|---|---|
| Automated evidence | 10H-05 and O-01 cover one registration versus scheduling race. O-02 covers concurrent approval timing. O-03 covers the historical duration anomaly. A controlled timer pass does not explain that incident. |
| Partial | B3-02 existing team edit, B3-07 completed participation restriction, B3-10 duplicate-name validation |
| Unimplemented | B3-03 scheduled, B3-04 cancelled, B3-11 live displays, B3-12 current history, B3-14 scoring race, B3-15 completion race, B3-16 correction rules |
| Blocked | B3-01 standalone unassigned player, B3-05 ongoing, B3-06 paused, B3-08 identity preservation, B3-09 substitution prevention |

## Decisions and release checklist

- [ ] **P1 registration.** Investigate 10H-05/O-01 or obtain a documented decision on residual risk and a serialized registration process before concurrent use. Keep O-02 and O-03 open. Preapprove accounts and collect the original duration timeline.
- [ ] **P1 B3 scope.** Obtain owner approval for the tournament boundary. Recommend draft verification before registration and roster review before scheduling. A separately approved first correction feature could cover one Admin-controlled unreferenced slot with trusted same-person evidence, unchanged partner, guarded revision and server checks. Keep referenced cases locked. Decide whether participation follows a slot or an individual. No scope reduction or identity migration is approved by this recommendation.
- [ ] **P1 field acceptance.** Rehearse 15 and 21 points with an actual Primary, secondary tab and Projector. Disconnect after Game 1 starts, change positions, dismiss, reopen and confirm both later games. Check 0–0 rows, timer, Undo, prior results, offline cancellation refusal, local saves, reconnect, retry and stale-owner refusal. Test browser termination and verified restore in isolation. Check actual IndexedDB and handover before and after an uncertain cancellation.
- [ ] Verify portrait, landscape and desktop dialog focus, scrolling and reachability. Check B1 inbox and reauthentication, role guidance, Bluetooth, available voices, no replay and venue readiness. Preserve 10M's existing 12/12 acceptance.
- [ ] **P1 release validation.** Once approved application changes are final, run one clean consolidated inventory. Expect **744** cases, 706 application and 38 emulator including one archived compatibility case. Keep archived rules and current rules evidence separate. Historical 730 across runs and supplemental 2/2 do not replace this gate. Recheck Firebase exception conditions and the 9 January 2027 review date.
- [ ] Rebuild and verify the finalized artifact. Confirm the target, installed versions, live rules, mixed-version rehearsal and compatible rollback package. Obtain separate release approval. Resolve pending work before downtime. Release protective B2 rules before Hosting and refresh every client. Preserve cancellation markers and recovery during rollback. No release or production changes occurred here.
