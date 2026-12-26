# Phase 10N-E completion report

## Working tree integrity · 26 December 2026

**Source and test inventory verified. Technical release gates remain open.** The checkout was on dev at `9afc910` (10N-D), two commits ahead of local origin/dev via `d2d191f` (10N-C), with `0a50b90` (10N-B) as the earlier implementation baseline. No staged changes, tracked deletions or stash entries were present. Before this report the only unstaged tracked differences were the six B3 source/test paths below and the traceability matrix. Both B3 documents were untracked. A clean checkout of HEAD alone would omit this work. Preserve these files together when preparing the release candidate.

At the closing check those nine pre-existing files had become staged. The index matched their working copies, with no unstaged tracked differences. This investigation issued no staging commands. The new report remained untracked. Staged and unstaged Git whitespace checks passed.

Compared working-file Git hashes for the 29 source, test and rules paths changed by 10N-B and the six changed by 10N-D (32 distinct paths). All matched the latest applicable commit except ScoreboardScreen and ScoreboardLayout, which matched the approved B3 versions. No missing or overwritten implementation or regression test was identified.

| Scope | Evidence in the working tree |
|---|---|
| B1 | LoginScreen, MainMenu, passwordReset, public and profile cases in inlineValidation.test.js and the password change case in device.bootstrap.spec.mjs |
| B2 | Both matchCancellation modules, liveStateWriter, durableRecovery, scoringEngine, publicProjections, firestore.rules, matchCancellation.test.js and phase10nb-cancellation.spec.mjs |
| B4 | PrematchPanel, CenterPanel, MatchReview, startReview, ScoreboardScreen, review and dismissal tests in inlineValidation and matchCancellation |
| 10N-D | MatchReview, startReview, ScoreboardScreen, phase10nd-screen.mjs fixture, 13 cases in phase10ndContinuation.test.js and phase10nd-continuation.spec.mjs |
| B3 | Shared slot selection, both team panels with stable team/slot keys and no page-level name comparisons. The original six display cases register alongside seven earlier cases. Freeze unchanged. |

Recovered Git blob prefixes matched the actual files. Under `src/pages`, ProjectorView.jsx matched `3d603ffb52` and ScoreboardScreen.jsx matched `98237d1d80`. Under `src/components`, ScoreboardLayout.jsx matched `9d61f2fb81`, LeftTeamPanel.jsx `7f23928e0f`, RightTeamPanel.jsx `11487d869d` and phase10cMobileScoreboard.test.js `d22850dabd`. The approved matrix matched `d15ca84a1b`.

**Cause of earlier loss unknown.** The available reflog shows commits through 10N-D. No reachable commit introducing the six B3 tests or stash recording their removal was found. Local blobs establish content, not the operation or actor responsible for its absence. No source was restored or modified in this check.

## Historical documentation differences

Four older documents lack B3 updates found in local Git objects. The current [frozen matrix](phase10nc-requirement-traceability-matrix.md) and [B3 report](phase10nb3-limited-name-correction-report.md) retain the approved decision. The differences below compare the working files with the identified blobs. No historical document was overwritten.

| File under docs | Blob | Missing or stale material |
|---|---|---|
| phase10nb-account-match-corrections-progress.md | `b9c7248f42` | +8/−2 at lines 3 and 8. Final decision, historical heading and removal of the pending B3 approval task. |
| phase10nb-account-match-corrections-report.md | `47f5acfee8` | +4/−0 after line 2. Intermediate supplementary display decision. Its blocked wording predates final deferral. |
| phase10nc-requirement-verification-report.md | `ab64ff3d18` | +11/−1 at lines 5 and 9. Final disposition, 309-row counts, evidence and historical labeling of 10N-D counts. |
| phase10nd-audit-remediation-progress.md | `0a4dc6e6f5` | +12/−3 at lines 7, 37 and 40. Freeze checkpoint, completed scope approval, device rehearsal and 750 replacing 744. |

Safest recovery is to compare just these hunks against the latest working files before release packaging. Carry forward the final freeze, keep earlier evidence explicitly historical and link the intermediate report to the final decision. Avoid replacing complete files or reintroducing the old approval request.

## Required inventory

Counted application registrations with an in-memory node:test substitute that collects generated cases without executing test bodies. Counted individual top-level test declarations across 17 emulator specs. No full regression was run.

| Category | Required |
|---|---:|
| Application across 52 files, including the six B3 cases | 712 |
| Current rules emulator | 37 |
| Archived pre-10H rules compatibility | 1 |
| Independent 10N-E additions found | 0 |
| Total | **750** |

The two phase8-devices and phase8-tournaments supplemental workloads are excluded. Targeted executions and temporary probes add no inventory. These counts do not establish a passing release run.

## Independent technical investigation

Used local Auth and Firestore emulators with demo-badminton-security-tests and current rules SHA-256 `F9CCDB1774C87B5AEF3498A95F60681B509BE49D32ABD48EE8871FEAD24E09CC`. No production access or rule changes.

- **10H-05 / O-01 reproduced.** The existing direct schedule/delete case in phase10h-integrity.spec.mjs failed at the exactly-one-commit assertion. Both writes returned permission denied. The emulator reported a service call error for the schedule's existsAfter on teams/D at rules line 449 and the deletion's exists on matchManagement/revision at line 320. Each reads the other batch's write target. These diagnostics do not establish a production cause. The rest of this case did not execute.
- **Application controls.** A separate temporary probe used two authenticated demo clients and fresh four-team tournaments. Scheduling first blocked deletion (4 teams, 1 match). Deleting first blocked scheduling (3 teams, 0 matches). One concurrent run scheduled successfully and denied deletion (4 teams, 1 match). Server reads verified roster and reference guards in all three. This does not clear the failed direct-write case. Serialize registration edits and scheduling pending investigation or explicit risk disposition. After a rejection verify both records and guards before retrying.
- **O-02 passed once.** The existing real Auth onboarding case in user.management.spec.mjs passed, including concurrent same-role approvals, one successful approval and one already-approved response, and seven total audit entries across the scenario. This does not measure repeated cross-client contention or prove the historical timing issue resolved.
- **O-03 clock sensitivity confirmed.** An in-memory two-game run with a pause, game break and state hydration gave 30 seconds with a stable clock. Moving the clock forward one hour before Game 2 yielded 3,630 seconds. Moving it backward one hour yielded −3,570 in buildMatchResultPayload while the Scoreboard clamped elapsed time to zero and displayed a dash. The engine records wall-clock timestamps, and utility.js computes their difference without the display clamp. This is a reproducible discrepancy. The original incident still needs its timestamps, pause and device timeline. No historical result was changed.

**Release remains NO-GO.** Resolve or explicitly disposition the concurrency and timing risks, then complete a clean consolidated run, manual and physical device acceptance, artifact verification, coordinated rules and Hosting compatibility checks and tournament rehearsal. The integrity check does not close the independent technical issues.
