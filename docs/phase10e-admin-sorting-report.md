# Phase 10E — Admin Panel sorting and availability improvements

Date: 15 December 2026. Git baseline: `749d7ca0f98104be3f8a7510c9b624eae27b0372`, Phase 10D. Initial working tree clean. The latest baseline includes 532 application tests (including the 524 Phase 10D tests and eight initialization/reassignment follow-up tests).

## Investigation and actual behavior

| View | Before | After |
| --- | --- | --- |
| Audio | Device collection delivery order (`audioPanelState.rows`) | Confirmed assigned output; eligible recent-heartbeat Primary; eligible recent-heartbeat Projectors; remaining eligible; ineligible. Newest recorded device activity within each class. |
| Devices | Filtered collection delivery order in one grid, with a separate per-device Display assignment control | Verified current Primary; other recent-heartbeat devices; stale/unverified heartbeat devices; confirmed disabled-account devices. Projector cards displayed in their own section, sorted by equivalent availability. Existing individual card controls and filters are unchanged. |
| User Management | Approved account collection order followed by requests without corresponding accounts | Pending approval, newest request first; enabled users with recent device heartbeat; other enabled; disabled/rejected last. All categories use the latest relevant recorded timestamp, never the account's modification time as proof of presence. |
| Associated devices | Device collection delivery order | Devices with recent heartbeat first, then stale/unverified; newest recorded device activity within each group. |
| Tournament Management | Mutating alphabetical sort immediately after list fetch | Active tournament first; others by most recent modification or creation. Re-evaluate using the existing active pointer on render, not a new fetch. |

### Source and timestamp choices

- `src/pages/AdminPanel.jsx` already watches `devices` and maintains its local time with a 10-second interval. Its existing recent-heartbeat threshold is `now - lastHeartbeat < 120000`; it is an advisory, not an online presence guarantee. Same predicate is used for the existing connection filter, summary and handover warning, and for sorting. Only timestamp normalization is shared/defensive now (valid normal Firestore timestamps retain the same meaning). A missing/pending/invalid timestamp is not recent activity. No new timer, heartbeat write or requirement for heartbeat freshness.
- `src/utils/deviceRegistration.js` writes `createdAt` and `lastHeartbeat`. `src/pages/ScoreboardScreen.jsx` updates heartbeat only for authorized Primary/Active devices in a live match and existing Pull confirmation uses `manualPullConfirmedAt` (see supported device update fields in `firestore.rules`). Device activity score takes the latest existing value of these three fields. Administrative authority assignment/release/revocation times are intentionally excluded from device activity, because Admin actions do not establish that the target was online. Device mode/rules are unchanged.
- `src/utils/audioPanelState.js` continues to derive `eligible`, assignment ownership, `canAssign`, reasons and Pull requirements; `AdminAudioSection` sorts its existing rows only. A verified assigned device can be stale and still appears first. An invalid/unverified recorded assignment is not presented as confirmed ownership solely for sorting. Heartbeat freshness has **no** bearing on eligibility, including idle or paused Primary and Projector devices.
- `src/components/AdminDeviceCard.jsx` and the sorter share the exact existing Current Primary card predicate: registered referee permission, Primary mode, matching confirmed authority device ID, tournament and epoch. If the current authority is not verified, a record merely carrying Primary mode is not assumed to be the confirmed owner. Confirmed disabled-account devices (the existing `resolveDeviceAccount` disabled label) sort last. There is no independent current revoked-device flag in the supported device schema; historical `authorityRevokedAt` or `refereeRevokedAt` reflects previous authority/role changes, not necessarily current account/device-wide revocation. Unknown account identity is not fabricated as disabled. Ordinary and Projector groups sort independently; verified Primary remains the first current-owner card if displayed.
- `src/utils/useAdminAccounts.js` provides the existing single approved-account dataset. `src/pages/UserManagement.jsx` uses its existing registration-request listener, and `src/firebase/userManagement.js` writes the existing `requestedAt`, `approvedAt`, `updatedAt`, and `reviewedAt` fields. A pending request is sorted exclusively by `requestedAt`. For the other groups, use the newest existing account update/approval/request time, request review/request time, and already-loaded associated device activity. The availability group is determined **only** by an enabled account having at least one device classified as a recent heartbeat by the existing UI. An account edit, approval, or disabled account's recent device cannot make it appear in the available-enabled group. In-memory association uses UID indexing rather than new per-user/per-device queries; `accountChangeBlock` still receives the original full device array.
- `src/utils/tournamentConfiguration.js` writes `createdAt`/`updatedAt`; `src/utils/tournament.js:listTournaments` already loads the existing list. Sorting uses only those configuration timestamps, not the scheduled event date, document ID generation time, or scoring revisions. Active pointer comes from `useActiveTournament`; sort updates when that pointer changes. Other tournament metadata still follows the existing list fetch on entry and refresh after save, not a new continuous list subscription.

### Determinism and data safety

`src/utils/adminSorting.js` understands actual Firestore Timestamp (`toMillis`, `toDate`, raw seconds/nanoseconds), JavaScript Date, finite millisecond numbers, and explicit-timezone ISO timestamp strings in legacy records. Malformed/throwing timestamp accessors and absent values are handled without inventing dates. Missing timestamps order after known values within their rank. Equal timestamps order by stable document ID/UID using a locale-independent comparison, so normal rerenders do not reshuffle equal records. Sorting decorates a new array, never mutates the input arrays/records, and existing search/mode/connection and status/role filters operate before ordering. Stable React keys preserve same-group card identity. A meaningful change to availability, timestamp, assignment, account status or active ID can legitimately reorder cards.

## Changed files

| File | Purpose |
| --- | --- |
| `src/utils/adminSorting.js` | Shared timestamp normalization, rank/comparator, device/account/tournament selection and sorting |
| `src/components/AdminAudioSection.jsx` | Sorted presentation of existing eligibility rows |
| `src/components/AdminDeviceCard.jsx` | Reuse identical current-Primary card predicate |
| `src/pages/AdminPanel.jsx` | Sorted filtered ordinary/Projector groups; reuse timestamp normalizer |
| `src/pages/UserManagement.jsx` | Sorted merged account/request list and associated device list, in-memory UID index |
| `src/pages/TournamentManagementScreen.jsx` | Render active tournament first, then timestamp-ranked list |
| `src/utils/adminSorting.test.js` | 13 focused tests, including actual Firestore Timestamp objects |
| `src/components/adminSortingViews.test.js` | Four real component render tests with isolated data and forbidden Firebase I/O |
| `docs/phase10e-admin-sorting-progress.md`, this report | Findings and validation |

No change to the audio eligibility helper/transaction, device authority or security rules, application authorization, match scoring, synchronization, recovery, tournament isolation or package manifests. No redesign beyond the requested ordering and separate Projector group.

## Verified automated validation

| Command | Result |
| --- | --- |
| `node --test src/utils/adminSorting.test.js src/components/adminSortingViews.test.js src/components/responsiveManagement.test.js src/utils/audioPanelState.test.js src/utils/deviceAccountIdentity.test.js src/utils/useAdminAccounts.test.js src/utils/phase10Readiness.test.js` | 70 passed, 0 failed |
| `npm test` | **549 passed**, 0 failed, 0 skipped (17 added; all previous 532 preserved) |
| `npm run build` | Passed, Vite 7.3.8, 164 modules, CSS 45.54 kB / 9.97 kB gzip, JS 867.19 kB / 271.10 kB gzip |
| `npm run verify:production` | Passed, local production artifacts (version manifest and assets) |
| `npm run lint` | Passed |
| `git diff --check` and `git diff --cached --check` | Passed |

Nonblocking existing npm `http-proxy`, Vite large chunk and LF/CRLF warnings. Tests validate the real rendered Audio, Devices, Users and Tournament Management routes with isolated snapshots and no backend calls during rendering, existing account-directory subscription regression tests, unchanged eligible/disabled audio actions including idle/paused/live stale heartbeat, updated input reordering, both filters, stable ties and immutability. No actual browser/physical-device or emulator suite was run; this is automated presentation-layer evidence, not a production traffic measurement.

## Firestore and limitations

| Operation | Additional reads | Additional writes | Additional subscriptions |
| --- | ---: | ---: | ---: |
| Audio/device ordering or existing local availability-clock tick | 0 | 0 | 0 |
| User ordering and in-memory associated-device grouping | 0 | 0 | 0 |
| Search/filter or ordinary rerender | 0 | 0 | 0 |
| Active tournament ordering | 0 | 0 | 0 |

The device listener, shared approved-user listener, registration-request listener, existing Admin one-shot live verification and existing tournament list fetch are unchanged. Source inspection and render tests confirm no new Firebase operations, polls, schemas or role/authority writes. Admin's existing last verified live status is not continuous, so audio owner/current Primary pinning follows that verified information and existing refresh controls. Recent heartbeat does not certify the device's physical availability or sound output, particularly for standby, idle/paused Primary, and Projector modes; no extra heartbeat is introduced to make sort order appear fresher. Legacy date labels and missing account statuses remain as originally displayed.

Remaining manual acceptance: check ordering on actual devices with a mixture of recent/stale/missing heartbeats; transfer audio ownership and refresh existing Admin verification; confirm projector section, search filters and user associated-device ordering; approve/disable a test account; switch active tournament and verify its list position. The previously observed Phase 10C sync issue and Phase 10A temporary security exception remain separate release considerations. No production Firebase access, deployment, commit or push. Phase 11 has not been started.

**Verdict:** Phase 10E presentation-only sorting implemented and validated, 549 application tests passing. Physical device/browser acceptance remains pending.

# Extension - User/device deletion and last recorded activity (15 December 2026)

## Scope, activity and interface

Repository root D:/BadminTonScoreBoardWeb/Github/badminton-scoreboard-web was confirmed with git rev-parse. HEAD remains 749d7ca0f98104be3f8a7510c9b624eae27b0372; the ten previously staged sorting files were preserved. The existing 10-second local display tick, heartbeat threshold, availability ranking, current Primary pinning, audio ordering and tournament ordering remain intact. Device activity uses the existing deviceActivityMillis normalizer (heartbeat, device registration and confirmed Pull). Viewer account activity is the latest such event across associated devices, including retained history; administrative account timestamps are not activity. Account creation is shown only if createdAt is recorded; approved/requested dates remain independently labeled. Date/time is browser-local with relative age and an unavailable fallback. Stale/missing heartbeat is explicitly connectivity-unverified.

No reusable custom confirmation modal existed in the inspected application: current confirmations use window.confirm. DeleteConfirmation uses a native modal dialog styled with the existing compact Admin card theme, shared by both actions. A selection opens exactly one dialog; Cancel/Escape only close it. Explicit red Delete is guarded by a synchronous submission lock and disabled buttons while the transaction executes. It shows identity, email, date/time, relevant roles/status/assignment mode or device count, and consequences. Errors and acknowledgement are shown in the Admin status area. No name retyping, multiple confirmations or bulk operation.

## Data model, safety and rules

| Record | New optional fields / status | Effect |
| --- | --- | --- |
| devices/{id} | deleted: true, deletedAt (server time), deletedBy (Admin UID) | Immutable registration tombstone; no physical document removal or ID reuse. Existing mode and identity/history retained. |
| appUsers/{uid} | deleted: true, disabled: true, deletedAt, deletedBy; existing updatedAt, updatedBy, lastAuditId | Immediate server-side denial of protected data/operations for the UID, including all previously registered and new devices. Historical roles are retained, never treated as effective roles. |
| accountManagementAudit/{id} | existing schema with action: delete | Atomic companion record with previous roles/status, actor and time. |
| userRegistrationRequests/{uid} | status: deleted, deletedAt, deletedBy | Retained pending/rejected request tombstone. Original reviewed/requested information remains. No application approval or self-resubmit bypass. |

Existing appUsers authorization is the atomic account-wide device revocation boundary: no fan-out writes. The Admin UI treats all devices associated with a deleted account as deleted even if their device documents are retained unchanged. Confirmed deleted device records are removed from assignment and ordinary device lists, appear under Deleted review, and their existing registration/bootstrap watch revokes UI readiness. Account snapshots revoke effective roles and show the deleted-account status on sign-in. No other person's Firebase Authentication account is deleted by the Web SDK. No Cloud Functions, paid services, backend or credentials added.

Fresh runTransaction reads actor authorization, active pointer/current live state, assigned device records where applicable and target record(s). Firestore rules independently check authorized Admin identity, protected ownership/role, current assignment, valid never-scoring provenance, quiescent live state and Pull-confirmed authority; tombstones are immutable. Device rules deny deleted record heartbeat, promotion, mode changes, audio assignment and physical deletion. Audio and Primary validation use post-transaction authorization/device state, preventing same-batch deletion/assignment inconsistencies. Account rules deny deleted account reactivation and require an atomic matching audit. Pending/rejected deletion is only possible without an existing or post-write approved account. Existing approved-user, tournament, scoring and historical result rules are not broadened.

Conservative eligibility:
- Delete Device: non-Admin-owned, verified owner; exact registration-shaped standby/projector record with recorded creation/heartbeat and no authority/recovery history; never current Primary or audio owner; no prepared/live/paused/finished match or unconfirmed handover. Active devices and legacy/incomplete records are blocked. All of the acting Admin's devices (and other Admin-owned devices) are protected because rules cannot identify the physical browser session.
- Delete User: managed Viewer-only account with matching approved-registration timestamp, no referee-revocation timestamp, no current Primary/audio ownership, and idle, unprepared match state with any existing Primary Pull confirmed. Existing Admin and self deletion are blocked. Referee, former Referee, legacy/unverified, and disabled accounts carrying the ambiguous existing revocation marker are blocked. Pending/rejected registrations without approved accounts may be deleted safely. Existing Disable/Enable actions remain unchanged for eligible non-deleted accounts.
- A stale heartbeat is not evidence of safety. Server verification cannot inspect a disconnected browser's journal, pending local writes or locally retained data. The restricted never-authority/never-referee provenance is the conservative boundary available with the current Spark architecture. Do not clear any browser recovery journal. An unsafe/unverifiable record must be handled through a future trusted recovery/provisioning process rather than a force-delete override.

Device IDs are browser-generated registrations, not independently authenticated Firebase principals. A tombstone permanently blocks that exact registration, including direct update/re-create, heartbeat, promotion and audio assignment; it cannot automatically recover old authority. An approved user credential can still authenticate on another browser or generate a different standby registration, and cached/previously downloaded information is not remotely erased. The current UID-based architecture cannot cryptographically identify physical hardware or revoke a single browser's Firebase Auth token. Account deletion, not device deletion, blocks all protected access for that UID, including fresh registration IDs. These are explicit security limitations, not claims that a server has inspected offline journals.

## Firestore quota and deployment

| Action (one successful transaction attempt) | Explicit document reads | Explicit writes |
| --- | ---: | ---: |
| Display, sorting, filtering, aggregation, local relative time tick | 0 additional | 0 |
| Device deletion | 4 without active tournament; 5-7 with active tournament (actor, pointer, live, up to two assigned devices, target, owner) | 1 |
| Approved user deletion with N associated devices | 4 without active tournament; 5-7 with active tournament (actor, pointer, live, up to two assigned devices, account and registration) | 2 (account and audit), independent of N |
| Pending/rejected registration deletion | Same transaction read envelope | 1 |

Rules-dependent reads (including registration/audit/pointer/authority checks) and existing listener deliveries are additional to this explicit SDK count; rules cache repeated dependent documents within evaluation where applicable. Transaction contention may retry (bounded to 3 attempts), increasing reads. The emulator is not a measurement of billable production usage. No per-user/device activity queries, new continuous listeners, polling, heartbeat, or scoring-time writes; sorting reuses the existing Admin data and time tick. Tombstone changes propagate through existing listeners. No physical delete charges or per-associated-device writes. Other existing authorization/assignment rule lookups enforce post-write deleted status, not an added activity tracker.

No migration or service addition: fields are optional for legacy data, but deletion of uncertain records is blocked. Updated rules must be deployed and validated as part of a coordinated future release before new deletion functionality can succeed; old rules reject new tombstone writes. Old clients still see disabled account status, but may not render new tombstone labels; new rules deny access and assignment regardless of client version. Production verification is local artifact validation only. No Hosting or rules deployment, live data modification, commit/push or Phase 11. Existing Phase 10A and sync release considerations remain separate.

## Extended changes (relative to 549-test sorting baseline)

| Files | Purpose |
| --- | --- |
| src/utils/adminDeletion.js, src/firebase/adminDeletion.js | Activity labels/aggregation, conservative deletion policy and fresh transactional revocation |
| src/components/DeleteConfirmation.jsx, src/components/AdminDeviceCard.jsx, src/components/DeviceAccountIdentity.jsx, src/pages/AdminPanel.jsx, src/pages/AdminPanel.css, src/pages/UserManagement.jsx, src/utils/adminSorting.js, src/utils/deviceAccountIdentity.js | Shared modal, last activity, deleted filter/visibility, identity, sorting and red action buttons |
| firestore.rules, src/firebase/userManagement.js, src/pages/PendingApprovalScreen.jsx, src/utils/accountPolicy.js, src/utils/rolePolicy.js, src/utils/deviceRegistration.js, src/utils/deviceAuthority.js, src/utils/audioManagement.js | Rule-enforced tombstones, onboarding/access denial, device bootstrap/authority/audio guards |
| src/utils/adminDeletion.test.js, src/components/adminSortingViews.test.js, security-tests/phase10e-deletion.spec.mjs, package.json | Regression/adapter/security tests and isolated npm run test:phase10e:deletion command |
| docs/phase10e-admin-sorting-progress.md, this report | Extended progress and implementation evidence |

The previously staged AdminAudioSection.jsx, TournamentManagementScreen.jsx and adminSorting.test.js are retained without duplicating their sorting implementation. No scoring algorithm or recovery journal deletion changes.

## Verification

- Original 549 baseline passed before extending tests. Final application suite: 559 tests, 0 failures (10 added); targeted 14 tests pass including actual rendered views, confirmation callback behavior, activity and safety policy.
- Isolated npm run test:rules: 18 passed. Isolated npm run test:phase10e:deletion: 2 integration tests covering direct Firestore denial and successful deletion, registration tombstones, account protection, active/paused/history/mandatory Pull restrictions, concurrent audio and Primary assignment, same-batch user deletion/audio denial, associated-device revocation, real Auth re-login denial of tournament data, and preservation of historical result. Real authentication still succeeds, but application access is denied.
- Phase 8B device/audio/mode/recovery integration: 1 passed. Phase 10 readiness emulator: 1 passed. Prior test metrics file generated by Phase 8B was restored to its original repository content; prior phase reports were not modified.
- A Firebase CLI configstore permission error was resolved using a temporary XDG_CONFIG_HOME, with the existing local emulator executable and demo project. Running both old and new security tests in one emulator originally exposed a legacy test's absolute collection-count assumption; fresh isolated emulators pass. Emulator denial diagnostics (including rule-expression limits on intentionally forbidden requests) are not successful writes. No credentials or production Firebase were accessed.
- Final application build, production asset verification, ESLint and Git checks passed. Physical/mobile acceptance of the native confirmation dialog remains to be performed; automated component rendering and callbacks passed without backend calls.

### Final validation results

| Command / check | Final result |
| --- | --- |
| npm test | 559 passed, 0 failed, 0 skipped |
| node --test src/utils/adminDeletion.test.js src/components/adminSortingViews.test.js | 14 passed, 0 failed |
| npm run test:rules | 18 passed, 0 failed |
| npm run test:phase10e:deletion | 2 passed, 0 failed, including safe deletion with unrelated confirmed idle Primary and audio owner still assigned |
| Isolated Phase 8B optimization emulator | 1 passed, 0 failed |
| Isolated Phase 10 readiness emulator | 1 passed, 0 failed |
| npm run test:lifecycle | 1 passed, 0 failed; 22 matches (15 + 7), 754 rallies, 23 result saves, 1 expected Undo deletion, preserved both historical result collections |
| npm run build | Passed; 167 modules; JS 879.09 kB (274.51 kB gzip), CSS 45.96 kB (10.06 kB gzip); existing large-chunk warning |
| npm run verify:production | Passed locally; manifest 2399031a-306f-471a-91c3-68ffa0a9bfeb; index-Dt4sRklD.js and index-Es3fW0bA.css |
| npm run lint | Passed |
| git diff --check; git diff --cached --check; git diff HEAD --check | Passed, Windows line-ending normalization warnings only |

Verdict: **Phase 10E extended implementation and automated validation complete within documented conservative eligibility.** Manual browser/mobile acceptance remains pending. No deployment or production data writes. HEAD unchanged; no commit/push. Do not proceed automatically to Phase 11.

## Eligibility correction - 15 December 2026 (current policy)

This section supersedes the original global idle and historical-Primary/Admin-device eligibility policy above. The 559-test extended implementation was preserved, not rebuilt. The original blockers were present in both src/utils/adminDeletion.js and firestore.rules: owner Admin role/same UID checks, neverPrimary registration-shape whitelist, and deletionIdle global match/Pull predicates.

| Record / situation | Corrected eligibility |
| --- | --- |
| Unrelated, never-Primary Standby or Projector (including a different Admin owner) | Eligible after fresh server verification of account, device and assignment state, including during an unrelated match or handover |
| Current Admin session device | Blocked in UI/adapter; same-UID direct request denied unless registration irreversibly retired |
| Other device of same Admin UID | Original browser must first retire its registration; then eligible on another device |
| Current Primary or authority owner, assigned audio | Blocked; safely transfer or remove assignment first |
| Active device | Set Standby first; other eligibility checks still apply |
| Former Primary or ambiguous legacy device | Original device must retire with verified local recovery, assignment removal and server handover check; absent authority requires idle/no match |
| Inaccessible device with uncertain recovery/history, inaccessible same-UID device, unknown/malformed assignment or authorization | Blocked; inactivity or completed result is not proof |
| Tracked approved Referee or former Referee | Eligible only when all device registrations are irreversibly closed, no assignment remains, and approval evidence is verified |
| Legacy Referee / former Referee or ambiguous prior scoring access without tracked registry | Cannot prove complete device inventory in Firestore rules; keep disabled pending trusted provisioning; no unsafe app deletion |
| Managed never-Referee Viewer, unapproved pending/rejected user | Existing eligibility retained; current authority/audio owners blocked |
| Admin user account or current Admin | Always protected |

### Retirement workflow and trust boundary

On the original browser reconnect, remove audio and transfer Primary safely if needed (complete successor Pull), set Standby, reconcile any Local Recovery, close other scoring tabs, return to Tournament menu, select Retire this device and explicitly confirm. The app checks its existing exclusive browser-local recovery lock and update interlock; reads every matching IndexedDB journal across tournaments, validates its scope/key, schema, match identity and exact acknowledged baseline; fails closed on pending live/result/in-flight records, storage failures or malformed keys. No local journal is discarded. The transaction reads the device and owner account, active pointer and public live projection; rules independently check private authority/audio state and handover. A retired device cannot heartbeat, bootstrap, promote, assign audio, rename, or reverse the marker. Its Admin card is visible under Retired for subsequent Delete Device (one red Delete/Cancel dialog); the Delete operation does not ask a second confirmation. The menu retirement confirmation is a separate, irreversible self-service action.

Firestore authenticates the user UID, not physical hardware or individual browser tabs. The original browser verification is application-enforced with the existing Web Lock and recovery store; the server enforces owner-only attestation, immutable epoch-bound retirement and assignment safety. Firestore cannot independently inspect IndexedDB, prove that storage was never cleared, or distinguish two browser clients with the same UID. A malicious or modified owner client could falsely attest to local recovery; the existing trust model cannot cryptographically prevent that without independent device credentials/backend. Admin cannot retire another UID's inaccessible device on their behalf. Do not treat stale heartbeat, completed result or Firebase Auth login as proof of local recovery. A user with revoked registration cannot regain that registration/authority via re-registration; Firebase Auth itself remains UID-based and a still-authorized user may legitimately use a new device registration (new ID, no inherited authority). Never clear local storage to bypass retirement. Application-level account deletion denies all registrations and protected access regardless of device ID; Auth identity is not deleted.

### Rule and schema correction

Device tombstones unchanged; optional immutable retired, retiredBy, retiredAt and retiredEpoch fields bind retirement to owner and recorded authority epoch. Rules require owner-approved Standby, no current Primary/audio ownership, valid active pointer and completed successor Pull if authority history is present (otherwise idle/no match without successor). Admin deletion accepts a valid retirement or verifiable never-Primary registration; same UID requires retirement. Rules reject closure concurrent with assignment to that target through getAfter checks; independently validate counter updates.

Optional appUsers.deviceRegistry is initialized only on new managed approval as {open:0}. An atomic registration increments open and records deviceId/changedAt; direct deletion or owner retirement decrements once. Paired rule checks require exact +/-1 and transition of the matching device; no counter editing, fake zero, bypass creation or reuse of closed IDs. Deleting an already retired device does not decrement twice. Existing legacy appUsers are not assigned a fabricated registry; old clients may approve legacy accounts without the new field, but cannot register a new device on a tracked account without the paired update. No existing production data migration is required; the rules and refreshed client must be released together only after approval. Existing account deletion remains atomic and preserves tournament history.

### Quota (per successful transaction attempt; retries and rule-dependent reads additional)

| Operation | Explicit reads | Explicit writes |
| --- | ---: | ---: |
| New registration (existing device heartbeat unchanged) | 2 instead of 1, device + account | 1 legacy / 2 tracked |
| Owner retirement | 3 without active tournament; 4 with active tournament | 1 legacy / 2 tracked |
| Admin device deletion | 4 without active tournament; 5-7 with active tournament | 1 retired or legacy / 2 tracked open |
| Approved account deletion | 4 without active tournament; 5-7 with active tournament | 2 (account and audit), independent of N |
| Pending/rejected deletion | Same account verification envelope | 1 |

For N tracked scoring registrations, close each explicitly (one retirement or eligible deletion per device, then optional Admin device tombstone); the final user deletion stays 2 writes with no per-device fanout. The additional counter is not touched on heartbeats, ordinary page reads, scoring, result persistence or mode changes. No new continuous listeners, polling, heartbeat operations, per-device activity lookups, or scoring-time writes. Existing listeners receive ordinary changes; no extra service/dependency. Rule-dependent reads and up to three transaction attempts may increase costs. Existing Phase 8B integration confirms listener/scoring behavior; generated metrics file restored to its original content.

### Files modified by this correction (on top of previous Phase 10E working tree)

- firestore.rules; src/firebase/adminDeletion.js, src/firebase/deviceRetirement.js, src/firebase/userManagement.js.
- src/App.jsx, src/pages/MainMenu.jsx, src/pages/AdminPanel.jsx, src/pages/UserManagement.jsx, src/components/AdminDeviceCard.jsx.
- src/utils/adminDeletion.js, src/utils/adminSorting.js, src/utils/audioManagement.js, src/utils/deviceAuthority.js, src/utils/deviceRegistration.js, src/utils/deviceRetirement.js, src/utils/durableRecovery.js.
- src/utils/adminDeletion.test.js, src/utils/deviceRetirement.test.js, src/components/adminSortingViews.test.js, security-tests/phase10e-deletion.spec.mjs.
- docs/phase10e-admin-sorting-progress.md and this report.

All existing Phase 10E files and staged changes preserved. Separate synchronization issue not investigated. No production data access, Hosting/rules deployment, commit, push or Phase 11.

### Corrected implementation - final validation

| Command / check | Result |
| --- | --- |
| npm test | 564 passed, 0 failed, 0 skipped (559 baseline retained + 5) |
| node --test src/utils/adminDeletion.test.js src/utils/deviceRetirement.test.js src/components/adminSortingViews.test.js | 19 passed, 0 failed |
| npm run test:phase10e:deletion (final rules) | 2 passed, 0 failed; covers Admin-owned cleanup, same-UID retirement, inaccessible/known pending recovery blocked, live/paused/handover unrelated deletion, successor Pull protection, tracked Referee/former Referee deletion, counter forgery denial, audio/Primary races and real Auth access denial |
| npm run test:rules (final rules) | 18 passed, 0 failed |
| Isolated Phase 8B optimization emulator | 1 passed, 0 failed; subscription policy, audio, recovery, result and cleanup |
| Isolated Phase 10 readiness emulator (final rules) | 1 passed, 0 failed |
| npm run test:lifecycle | 1 passed, 0 failed; 22 matches (15 + 7), 754 rallies, 23 result saves, 1 expected Undo deletion |
| npm run build | Passed; JS 886.33 kB (276.88 kB gzip), CSS 45.96 kB (10.06 kB gzip); existing large-chunk warning |
| npm run verify:production | Passed locally; manifest 7db9e79a-ca5c-4156-a5d0-00926a2ca492, index-C4zIfKgA.js, index-Es3fW0bA.css |
| npm run lint | Passed |
| git diff --check; git diff --cached --check; git diff HEAD --check | Passed; Windows line-ending notices only |

All security/emulator operations were isolated to demo-badminton-security-tests. Temporary Firebase CLI config used as previously documented. Lifecycle emulator reported a failed hot-reload request during startup when the final assignment-shape guard was edited; the lifecycle run itself passed, and the final direct deletion, rules and readiness suites were then started fresh and passed. Expected permission-denied and expression-limit diagnostics on intentionally denied emulator requests did not allow writes. Phase 8B generated metrics restored to their pre-correction content. No automated production calls, no deployment; physical browser/device acceptance remains required. HEAD unchanged at 749d7ca0f98104be3f8a7510c9b624eae27b0372. Verdict: implementation and automated validation pass within the explicitly documented recovery-attestation/legacy-registry limits; manual acceptance pending.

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
