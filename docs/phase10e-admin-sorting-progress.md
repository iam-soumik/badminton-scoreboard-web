# Phase 10E — Admin sorting and availability progress

Date: 15 December 2026. Baseline: `749d7ca0f98104be3f8a7510c9b624eae27b0372` (Phase 10D), clean Git working tree at inspection. Latest baseline: 532 application tests, including the audio initialization follow-up and neutral Test Audio wording.

## Implementation

- Inspected the real Admin Panel device listener, existing `audioPanelState` eligibility logic, confirmed account directory, user registration/request and device registration data, and tournament list/configuration records. The existing 120,000 ms heartbeat classification and 10-second local display clock are preserved; no heartbeat scheduling or backend verification changes.
- Added a shared, presentation-only `adminSorting.js` utility. Normalize native Firestore Timestamp, timestamp-like records, Date, finite epoch milliseconds and explicitly zoned legacy ISO timestamps. Missing/invalid values sort last within a category; same timestamps resolve by stable document ID. Source arrays are never mutated.
- Audio: verified assigned output first, eligible recent Primary, eligible recent Projectors, other eligible, then ineligible. Existing `eligible`, `canAssign`, reasons, Pull and assignment checks remain unchanged. Stale heartbeats are still advisory, even for idle or paused matches.
- Devices: verified current Primary first (same card predicate); recent heartbeat, stale/missing heartbeat, then confirmed disabled-account devices in the ordinary group. Projectors are grouped separately with equivalent availability ordering; existing card controls/search filters retained. Authority-release history is not treated as current device/account revocation.
- Users: merge existing approved users and requests by UID, group already-loaded devices in memory, prioritize pending requests by request time, enabled accounts with recent device heartbeat, other enabled accounts, then disabled/rejected. Account modification timestamps can order within a group but never establish online status. Associated devices sort by availability and newest recorded device activity.
- Tournaments: active ID first, then latest existing `updatedAt`/`createdAt`. The already-loaded list reorders when the active pointer changes; existing list load/refresh behavior and configuration transaction checks are unchanged.

## Validation

- 17 new tests: 13 sorting/eligibility/legacy timestamp regressions and four actual rendered component paths (Audio, Devices, Users, Tournament Management) with isolated I/O. Existing targeted 50 tests passed before adding the new tests; final broader targeted run 70/70 passed (including the three shared account-directory tests).
- Full `npm test`: **549 passed**, 0 failed, 0 skipped (532 prior tests preserved).
- Production build passed: Vite 7.3.8, 164 modules; CSS 45.54 kB (9.97 kB gzip), JS 867.19 kB (271.10 kB gzip). Existing chunk-size warning. Local `npm run verify:production` passed; ESLint passed.
- `git diff --check` and `git diff --cached --check`: passed (existing Windows line ending normalization warnings only).
- Sorting only uses existing data: no added Firestore reads/writes/listeners, polling, heartbeat or per-record lookup operations. Actual component render tests forbid Firebase operations during sorting and re-render. No production access or browser automation; manual device/account list and responsive acceptance remain pending. No deployment, commit, push or Phase 11 work.

## Extended scope - last activity and application-level deletion

Resumed from the staged 549-test sorting baseline at HEAD 749d7ca0f98104be3f8a7510c9b624eae27b0372; repository access verified. Existing staged changes were retained, not reimplemented.

- Device cards now show local-time last recorded activity and relative age from the existing heartbeat, registration and confirmed Pull fields. User cards aggregate those same device events by UID using the already-loaded Admin dataset; no account update/approval timestamp is called a login or last activity. Missing dates show unavailable; account creation is displayed only when recorded. Stale/missing heartbeat is explicitly not verified disconnection.
- Both Delete actions share one native confirmation dialog with the existing Admin card styling (the repository had native confirmation prompts but no reusable custom confirmation modal). It displays selected identity, email, mode or roles/status/device count, activity and consequences; Cancel/Escape do not mutate, red Delete triggers one guarded transaction, and the result is reported above the cards.
- Implemented device registration tombstones and account-level tombstones, with a Deleted filter and hidden ordinary/audio assignment rows. User account deletion revokes every associated device through the single existing authorization record and retains a matching account-management audit entry. Pending/rejected registration tombstones cannot be approved or resubmitted. No Firebase Authentication account is deleted.
- Recovery protection is deliberately conservative: eligible standalone device deletion is limited to verifiable never-Primary standby/projector registration-shaped records. Primary/authority-history, Active, Admin-owned, missing/legacy records, assigned audio, unresolved/prepared/live/paused/finished-match state, and unresolved mandatory Pull/handover cannot be deleted. Eligible approved user deletion is restricted to verifiable app-approved Viewer accounts with no referee revocation history and matching approved registration evidence; Referee, former Referee, legacy/unverified and Admin users are blocked. Pending/rejected users without approved accounts can be tombstoned. An already disabled Viewer with the legacy generic revocation marker is also blocked because former scoring access cannot be excluded from that marker.
- No additional listeners, polling, heartbeat, scoring-time writes, per-record activity queries, or migration required. All deletion verification is on-demand, transaction-based and independently rule-enforced. Existing scoring, audio, tournament history and recovery journal contents remain unchanged.
- Validation: 559 application tests (549 retained + 10); focused 14 tests; baseline Firestore suite 18/18; isolated deletion tests 2/2 including real Auth re-login, retained tombstones, unauthorized operations and assignment races; Phase 8B device/audio integration 1/1 and Phase 10 readiness 1/1. The 22-match lifecycle (754 rallies), final production build, local production verification, ESLint and Git diff validation also passed. All emulators use only demo-badminton-security-tests and local ports. Initial invocation required an isolated XDG_CONFIG_HOME for Firebase CLI; separate fresh emulators avoid legacy fixture collection-count interference.
- No deployment, production data access, commit, push, or Phase 11. Prior synchronization issue is separate and was not investigated or changed here.

## 15 December 2026 - deletion eligibility correction (supersedes the conservative eligibility paragraph above)

- Removed Admin ownership and global match-status interlocks from standalone device deletion; current device, Primary, audio assignment, Active devices, unknown ownership and unreconciled recovery remain protected. Unrelated never-Primary Standby/Projector devices can be deleted during live, paused or finished matches and handover.
- Added owner-initiated Retire this device on the original browser's Standby menu. Requires verified device, online session, exclusive recovery lock, no in-memory pending work, and a durable journal inspection with exact acknowledged baseline checks. Former Primary retirement additionally requires a confirmed successor Pull if an authority exists, or idle/no match if no successor exists. Retirement permanently closes that registration and does not discard journals. Admin deletion remains a separate single-confirmation operation.
- Same-UID Admin devices require prior retirement because Firestore knows the authenticated UID but cannot distinguish the active browser from an old registration. Different Admin-owned devices that satisfy the never-Primary/assignment checks are eligible. Inaccessible devices with unverified history remain blocked.
- Added prospective device-registration counter on newly managed account approvals; creation and closure update it atomically with the device document. Tracked Referee and former Referee users can be deleted once all registrations are closed, no assignments remain, and proper approval is verified. Legacy referee-history accounts without a complete tracked registry remain disabled-only unless trusted provisioning can establish their history; no blind client migration. Existing Viewer eligibility remains.
- Added Retired filter/labels; ordinary audio and mode assignment reject retired registrations. Existing Deleted filter, single Delete modal, account Disable action, activity and sorting remain intact.
- Five additional application tests (564 total); targeted suite 19/19. Full verification results recorded in the report. No extra continuous operations, scoring-time writes, services, dependencies, deployment or production data changes.

Final corrected validation: 564/564 application tests, 19/19 targeted tests, final 18/18 security tests and 2/2 isolated deletion integration tests, Phase 8B and Phase 10 readiness each 1/1, lifecycle 1/1 (22 matches, 754 rallies), local production build/verification, ESLint and Git checks all passed. The final eligibility changes have not been deployed; browser/device acceptance and coordinated future client/rules rollout remain pending. The report documents the UID/browser trust boundary and legacy-account limitation.

## Production closure - 15 December 2026

**Phase 10E: CLOSED (production deployment and acceptance confirmed by the project owner).**

The project owner reported successful deployment of the updated Firestore rules and Firebase Hosting, and **all 27 of 27 production manual acceptance checks passed**. No manual checks remain pending for Phase 10E. Individual checklist wording, timestamps and per-check artifacts were not supplied with the acceptance statement; this records the owner's aggregate acceptance rather than inventing or independently claiming 27 test executions.

| Accepted production release | Value |
| --- | --- |
| Version | 0.9.0 |
| Build ID | 10fe0e1d-8a34-46bc-96ba-88dd1e0d799e |
| Git commit | f0830ca16d4bcf34b82d75914c896e1f693020b7 |
| Application regression | 564/564 passed |
| Security and integration | 23/23 passed |
| Production manual acceptance | 27/27 passed |
| Firestore rules and Hosting | Successfully deployed (owner confirmation) |

The local Git HEAD and dist/version.json were inspected and match the accepted commit/version/build ID; the manifest identifies a clean production build. Existing local validation logs corroborate the application baseline and the 23 security/integration checks (18 rules + 2 deletion scenarios + 1 Phase 8B + 1 readiness + 1 lifecycle). No production request, deployment, commit, push or data modification was performed in this closure task. The previously modified .firebase/hosting.ZGlzdA.cache was left untouched.

The historical manual-pending/deployment-pending wording above describes the earlier implementation state and is superseded by this closure. Phase 10C's separate synchronization concern was independently investigated against this release and **reproduced**; see [Phase 10C synchronization investigation](phase10c-synchronization-investigation-report.md). Phase 10E acceptance is closed, but this separate tournament-operation defect remains open pending approval of a correction. Phase 11 has not started.
