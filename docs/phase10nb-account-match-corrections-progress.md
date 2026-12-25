# Phase 10N-B — Account and match corrections progress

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
