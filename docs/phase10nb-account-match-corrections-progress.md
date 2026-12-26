# Phase 10N-B — Account and match corrections progress

## 10N-D verification checkpoint · 26 December 2026

- [x] B4 now permits mandatory review and explicit confirmation of Games 2 and 3 during an outage in an already authorized scoring session. X-18 is closed locally for 15 and 21 points. A new session cannot establish authority from cached data.
- [x] B2 cancellation and the corrected Game 1 restart remain online-only. The emulator verified cancellation, restart, offline play and synchronization in one scenario.
- [x] Reviewed B3 by stage. Existing team editing cannot prove same-person continuity. No B3 implementation, identity migration or new permission was introduced. B1 is unchanged.
- [ ] Obtain owner decisions on B3 and contention risk. Complete real device, storage, speaker and mixed-client checks and a clean consolidated run of the final candidate.

**NO-GO for release.** See [10N-D evidence and remaining requirements](phase10nd-audit-remediation-report.md) and [release checklist](phase10nd-audit-remediation-progress.md). The 10N-C regression below describes the earlier implementation.

## 10N-C verification checkpoint · 26 December 2026

**NO-GO.** The [verification report](phase10nc-requirement-verification-report.md) and [matrix](phase10nc-requirement-traceability-matrix.md) qualify the implementation milestones below at `0a50b90`.

- **B1** is implemented locally. The Auth emulator supports identity and registration continuity. Inbox, reauthentication and physical recovery checks remain open. Admin reset is explicitly deferred.
- **B2** implements current effective score eligibility, durable intent, the mirrored revision and protected restart. The audit also checked live and paused 2–2 locally. Additional direct denial cases, parent workflow, real interruption, mixed clients and rules-first rollout remain open.
- **B3** has no new implementation. The existing unreferenced Admin team editor provides no person identity guarantee. Slot correction remains a proposal. Scheduled, cancelled-but-selected, live and paused fixtures remain protected.
- **B4** covers initial start, restart and Games 2 and 3. The handler comparison confirmed a loss of offline next-game start (X-18). Resolve the outage policy and verify parent side effects, devices and focus before acceptance.

The latest inventory is 730 unique passing cases across runs, including 691/693 initially, 45/45 in the affected files and 37/37 emulator cases. A single clean final run remains outstanding. Historical pressure checks and the 10M operator’s 12/12 remain separate. The final paragraph below describes the earlier B1 baseline and original implementation work.

## B1 — Self-service password reset

- [x] Kept Login → Forgot Password and normalized account-specific responses. Added confirmed Reset Password for the approved, signed-in profile using its verified Auth address.
- [x] Updated How to Use and the tournament-day guide. No Admin-triggered reset, backend, Auth configuration or access changes.
- [x] Targeted application checks passed 76/76. The isolated password-change emulator test passed 1/1. It checked the same UID, approval record and device registration after a real emulator password change.
- [x] Consolidated application run passed 679/679. ESLint, production build and local artifact verification passed. B1 build ID b168b091-7167-4905-9016-fec4cbe4a087.
- [x] Isolated emulator checks passed 36/36 after one unchanged Phase 10H integrity suite retry. Final inventory 715/715 including the prior 712. Git diff and new-file whitespace checks passed.
- [ ] Manual inbox, sign-in and device acceptance remain pending. No production email or deployment.

## B2 — Approved and implemented locally

- [x] Option A supersedes the former historical maximum requirement. Use the current effective Game 1 score sum, at most five. Undo from 6–0 to 5–0 can restore eligibility once fully synchronized. No historical maximum or permanent eligibility lock.
- [x] Implemented a single mirrored cancellation revision, rotated preparation, durable intent, acknowledged restart, waiting view and server-enforced transaction. See the [implementation report](phase10nb-account-match-corrections-report.md).
- [x] Verified six SDK transaction reads, two writes and one delivery to each of two test listeners. Coverage identifies dependent rule paths. Actual production billing is unknown.
- [ ] Obtain manual recovery, mixed-client, Projector and speaker acceptance before a coordinated rules-first and Hosting release.

## B3 — Limited investigation only

- [x] Checked fixed team slots, registration pair integrity, schedule references, live names, current history, immutable results and cache updates.
- [ ] Decide whether correction can apply only to a team slot. Person-wide participation and identity cannot be proved from name strings. No new player IDs, migration, name editing changes or rule changes.

After cancellation the fixture stays selected. Name edits still require separately approved roster, live and journal reconciliation. Preserve completed participation restrictions.

## B4 — Implemented locally

- [x] Verified cached review and acknowledgement before Start Match, corrected restart, Game 2 and Game 3. Back and dismissal preserve setup. No additional Firestore operations for review.
- [x] Focused application checks passed 156/156. Application regression passed 691/693 initially. Two adapter updates passed the affected files 45/45, covering all 693 unique cases.
- [x] Consolidated emulator inventory passed 37/37, including 22 matches and 754 scoring rallies, cancellation and archived compatibility. Final unique coverage across runs reached 730 passing cases, including the 715 baseline.
- [x] ESLint, build, local artifact verification and Git whitespace checks passed. Production bundle verified locally. Build ID caa8a726-0c22-495b-a2e0-77befe00e39a.
- [ ] Verify physical sides, focus, small screens, actual devices and speakers.

The regression baseline is 715 including B1. The earlier Phase 10H competing-writer failure remains intermittent and open. No deployment, production data changes, commit, push or later phase work.
