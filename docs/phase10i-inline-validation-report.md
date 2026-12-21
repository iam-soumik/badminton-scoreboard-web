# Phase 10I - Application-wide inline validation and Match Creator participant options

Date: 21 December 2026 (IST). Initial baseline: Phase 10H 626 distinct passing cases (592 application tests, 33 core security/integration tests and one archived-rule compatibility test). Scope explicitly approved as presentation and usability; no scoring, Firestore rules, data schema, dependencies, role permissions, recovery, authority or audio logic changes. Supplementary requirement: prevent unavailable same-round participants from being selectable in Match Creator.

## 1. Implementation and restriction matrix audit

Reviewed docs/phase10g-operation-restriction-matrix.md including the Phase 10H integrity additions. Reused existing error and restriction text from application policy and transaction adapters rather than inferring server rule predicates. A denied server operation remains denied; the message presentation is not security enforcement. Native browser confirms and native unload warnings retain their existing behavior and browser-controlled wording.

| Screen/component | Updated presentation and placement |
|---|---|
| LoginScreen | Native invalid fields announce inline instead of browser-only bubbles; registration validator errors mapped to name/email/password/confirmation; field focus, aria-invalid/describedby and preserved form values; Firebase action failures below submit; password reset success green. |
| PendingApprovalScreen | Deleted/disabled/rejected/authorization unavailable red; submit/name, resend, check and sign-out feedback at corresponding actions; pending review informational/success as appropriate. |
| App | Device bootstrap and metadata refresh error feedback; unchanged authorization/loading/routing. |
| MainMenu | Sign-out failure next to sign-out, retirement restrictions and explicit outcome near retirement action. |
| TournamentManagementScreen | Required name below name field; save outcomes below create/update buttons; Make Active results in the selected tournament card (not atop create form); tab/Admin restriction near disabled switch. Initial pointer transaction unchanged. |
| TournamentSetupScreen | Name field feedback, configuration issue, verification restriction and save result near form controls. |
| TeamRegistrationScreen | Field-specific messages from existing registration validator (including incompatible Unicode case, same-player and duplicate pair); existing capacity restriction near Save Team; cache-wide verification reason described by affected actions; delete results/errors inside target card, acknowledged deleted-card result at list heading. One combined Player & Team Registration workflow, not a separate player-only screen. |
| MatchCreatorScreen | Missing match number and participant selection below controls; actionable save restrictions near Save/Add; deletion error inside matching card; completed record protection red; clear stale feedback on form change/refresh. |
| PrematchPanel | Stale selection inline under Select Match, stale/failed cache and round availability reasons kept near dropdown/refresh; cannot bypass Start. |
| ScoreboardScreen, ScoreboardLayout, CenterPanel | Existing screen-wide connectivity, authority, recovery/storage conflicts retained; Pull errors adjacent to Pull/Confirm; Manual Sync and New Match outcome near respective control; result retry and failed synchronization red; recovered local stale-copy warning amber. Unchanged local scoring and result status gates. |
| AdminPanel, AdminDeviceCard | Management/retirement/deletion errors scoped to selected device card; restrictions near scoring/delete controls, mode/role ownership and mandatory Pull reasons red; screen-wide read-only or data-verification status remains discoverable. Successful deletion whose card leaves the selected filter is announced at section level. |
| AdminAudioSection, AudioPlaybackStatus, AudioVoiceSelector | Assignment failure in target row or below Disable all audio; current assignment restriction red; stale heartbeat and fallback voice nonblocking warnings amber, Initialize/Test failure red. |
| UserManagement | Role change, enable/disable, approve/reject/delete errors on corresponding user card; account history load failure adjacent to history action; shared dataset verification and retry remain screen-wide. |
| ResultsScreen, MatchHistoryScreen, MatchHistoryView | Load/retry feedback near viewed tournament selection, stale history scope suppressed, legacy/missing historical states amber and retained; no results or history is information, not an error. |
| TournamentReadiness | Failed explicit scan and blocking/unknown checklist items red; warning details amber, manual/ready states preserved; local checklist-save failure near checklist. |
| OfflineRecoveryScreen | Storage read error screen-wide, storage grant green/denial amber/error red, discard restriction and error near selected recovery record; retained journal safeguards. |
| BackConfirmation, DeleteConfirmation | Existing single confirmation design, warning color for consequences, existing cancel and delete action unchanged. Browser-native confirmation/unload UI not restyled. |
| VersionManager, ApplicationVersion | Blocking update safety reasons adjacent to update actions, version status severity explicit, update failure not duplicated in footer; existing update verification and frequency unchanged. |
| ProjectorView, ActiveTournamentBanner, UserGuideScreen, TopBar, SetPopup and other layout/display components | Reviewed; existing role=alert connection/tournament errors receive shared CSS even where no JSX replacement needed. Ordinary empty/loading/read-only display guidance, result text and guide content remain informational. |

### Shared presentation
src/components/Message.js exports Message, feedback, fieldAttributes and focusField. Severity is set at message source: error (red), warning (amber), success (green), information (blue). Message supplies alert/status semantics, a small non-color-only symbol, screen-reader severity prefix, wrap-safe body and optional ID. Field-specific errors link via aria-invalid and aria-describedby; invalid inputs receive red border plus focus outline. src/index.css contains common tokens and flexible min-width/overflow-wrap rules. Existing role=alert elements also receive shared red text; not all display wrappers are replaced. Nonblocking historical and audio fallback warnings remain amber rather than red.

| Severity | Token |
|---|---|
| Error | #ff9da7 |
| Warning | #ffd080 |
| Success | #91e6b3 |
| Information | #a9d5ff |

Static contrast computation against representative dark backgrounds (#050b14, #111c2d, #151f30, #450a0a, #451a03, #253243, #3d3019) found red 6.50–9.99:1, amber 8.92–13.70:1, green 8.67–13.32:1 and blue 8.35–12.82:1 before any surrounding legacy opacity. Actual browser geometry/accessibility verification is still needed; these are token contrast calculations, not a complete WCAG audit.

Examples:
- Before: "Tournament switching is blocked..." displayed above the unrelated create form. After: red alert under the clicked tournament's Make Active action.
- Before: "Enter both player names" at top of registration view. After: red message below first invalid player field, associated with that field, first-error focus and data retained.
- Before: device deletion or audio assignment failure as neutral message after unrelated cards. After: red error on the device/user/audio row; success green.
- Before: wrong credentials neutral status. After: red operation failure directly under Sign In; password-reset instruction acknowledgement green.

Exceptions: multi-action shared data failures, global connection/authorization loss, durable recovery conflicts, synchronization failures and version notifications can affect the entire screen. They remain banners where useful, with adjacent action/retry feedback or described-by reasons. Native dialog wording/style, OS hardware voice output and system unload prompts are browser-owned. Some existing guards expose only a first verified blocker and unknown Firebase permission-denied causes remain intentionally generic. Feedback may be scoped to a whole card where several actions share a transaction; there is no independent per-button network verification.

## 2. Supplement: Match Creator dropdowns
Changed only src/pages/MatchCreatorScreen.jsx and tests. usedLabels is the existing selected-round match set excluding editingId. Compute occupiedTeamIds from teamAId/teamBId on those records (including completed matches and recorded byes). The candidate pool is the existing round roster or existing previous-round winning teams; the automatic Final uses getFinalParticipants for its designated SF1/SF2 winners. Filter occupied IDs, deduplicate by immutable ID, keep the original team-name sort, and filter the opposite selection from each dropdown. No name-based identity comparison. Match ordering still uses sortTournamentMatches and labels remain existing getMatchLabels.

Editing retains own eligible participants because its match ID is excluded; participants assigned to other matches stay excluded. Invalid/stale draft IDs are never appended as selectable fallback options, and the affected dropdown shows an inline reason and blank selection. Save remains blocked while draft IDs are stale/occupied, missing, duplicate, or cache is unverified. Exhaustion reasons differentiate all assigned, one team remaining, no registered teams, and no previous-round winners. Automatic Final controls remain read-only, with designated winner IDs; direct Final works for two-team configuration. Existing historical/Final conflicts/bye rules remain.

Confirmed cache records are the only input. Existing saveTournamentMatch and cache.expect(tournament.id, "matches", changed.id, changed.expected) are unchanged. Acknowledged but not yet visible edits/delete mark cache stale and block saving; once authoritative snapshot arrives, released participant options return without new listener/query. React recomputes from cache, no manual refresh needed solely for dropdown filtering. Separate active tournament and round isolate IDs; same display names can coexist. Stale concurrent client can still submit an old draft from a race between render and transaction; mutateTournamentMatch already serializes on tournament-local match guard, scans current records and rejects "Team already used in this round." Added transaction fixture asserts exactly one conflicting schedule succeeds; no server rule weakening.

## 3. Validation

New tests: src/components/inlineValidation.test.js (17) and src/utils/finalMatch.test.js (one additional stale-client transaction race), existing suites untouched in meaning. Two existing presentation harnesses (src/utils/tournamentDataCache.test.js and src/utils/pausedMatchControls.test.js) resolve imports relative to the actual JSX module; this is required by the new shared Message import. No original assertions removed or weakened.

- Targeted prior UI/operation suite: 165/165 passed.
- Targeted dropdown/render/Final/cache suite: 116/116 passed; then additional actual mutation/cache expectation scenario added and targeted inline suite 17/17 passed.
- Targeted test-loader correction validation: 55/55 passed.
- Final consolidated application regression: 610/610 passed (592 existing plus 18). The initial candidate full run had 609/610 due to an old test's mocked require resolving ./Message.js from src/utils rather than the component; corrected the harness, not authorization assertions. Subsequent full run passed.
- ESLint: passed after explicit Node process/timer imports in test fixture.
- Production build: passed with both emulator flags false. Existing Vite chunk-size warning (bundle ~928.63 KB minified) remains.
- Artifact verification: passed. Version 0.9.0; build ID b72437e6-20c0-4aec-b73e-590d922c0f21; commit aca22c802d07498419aaad95ddcec469c62788d1; dirty true reflects uncommitted supplementary edits. Production project badminton-tournament-nasibpur; assets index-DP8e8tWt.js, index-CipL4LE9.css. Local candidate, not deployed.
- Geometry: opt-in test can export 320/360/390/412/1280 px actual rendered fixture using existing CSS, no external service. Headless Chrome process could not start (GPU process access error). Isolated in-app browser origin access was declined. No alternate browser/network workaround attempted after that decision. **Actual pixel geometry at these widths unverified.** Pure render/style checks and static contrast pass. Physical acceptance required.
- Security and integration: first broad run used one demo Firestore for all files and passed 29/35. Six failures were in tests that expect isolated global collections, a clean active pointer, or racing writes: 10H participant race (both rejected), phase8 device count, phase8 tournament/8B/22-match lifecycle active-pointer precondition, and user-management global request count. No production data contacted. Retest these files on fresh emulators; results appended below. Do not weaken any rule or test assertion to accommodate fixture contamination. Existing archived pre-10H rule test runs separately only with verified archived rules.

## 4. Manual acceptance checklist (pending)
On desktop and portrait widths 320, 360, 390, 412 CSS px, using only an isolated emulator or authorized post-deployment physical testing:
- Login required values, malformed email, wrong password, registration password confirmation; focus and red border, correction clears message, no data lost. Password reset success green.
- Tournament name invalid; Make Active legitimately blocked by recovery/authority, failure immediately beneath selected card; valid activation green. Test no active pointer and switching with active match; no manual Firestore bypass.
- Team form missing/identical players, incompatible name, duplicate pair, capacity, permission and server failure; field focus, entered data retained, valid team success. Delete/edit protected participants allowed/denied according to existing policy.
- Match Creator: all five team capacities; previously assigned team not listed; identical names treated by ID; choose A and B in both sequences, clear/reselect, edit retains own players, eligible delete or acknowledged edit releases team; stale draft shows red and cannot save; complete QF/SF, byes, auto/direct Final and cross-tournament scope. No new server request for selection alone.
- Admin: account roles/dropdown, disabled action reason in each device/user card; promotion, deletion, confirm/cancel (one modal), audio assignment and initialize/test. Failures red, success green, stale heartbeat amber not automatic offline.
- Live/paused score, result retry, Undo, mandatory Pull/confirm, recovery storage failure, synchronization failure, Projector waiting/connection, result/history Retry, readiness failed scan and manual storage, update-blocked reason near action, browser back/close protection. Ensure no changes to scoring behavior or saved data.
- Long messages (including unbroken strings), no horizontal overflow, visible text/controls at each width; keyboard focus, screen reader announcement, and readable text on dark surfaces. Check existing warnings are amber and neutral informational displays not red.

## 5. Firestore quota and deployment
No new Firebase SDK calls, listeners, polling, heartbeats, scoring-time writes, rules-dependent reads, schema, or dependencies. Existing error handlers and validation only use local values; dropdown filtering and rerender use cache records. Same cache acknowledgement/refresh behavior as before; no query triggered by typing or selecting fields. Firestore read/write/delete delta: **0** caused by Phase 10I presentation and dropdown filtering.

If production really has the accepted compatible Phase 10H rules, **Hosting only** after explicit approval and acceptance; no migration, Firestore rules deployment or new documents needed. Conditional production command from repository root after verifying local exact artifact and safe maintenance window:

    npm run verify:production
    firebase deploy --only hosting --project badminton-tournament-nasibpur

Do not execute these deploy commands in this task. Retain existing Phase 10H secure rules and recovery journals. Roll back via Firebase Console > Hosting > Release history > verified previous compatible Phase 10H release (not rules). Hosting rollback does not restore or modify production data. Prior first-activation diagnostic remains separate; improved placement is not a fix for an unconfirmed backend cause. No production reads/writes, migration, deploy, commit or push by the agent.

## 6. Complete file inventory
Production UI: src/App.jsx; src/index.css; src/components/Message.js, AdminAudioSection.jsx, AdminDeviceCard.jsx, ApplicationVersion.jsx, AudioPlaybackStatus.jsx, AudioVoiceSelector.jsx, BackConfirmation.jsx, CenterPanel.jsx, DeleteConfirmation.jsx, MatchHistoryView.jsx, PrematchPanel.jsx, ScoreboardLayout.jsx, TournamentReadiness.jsx, VersionManager.jsx; src/pages/AdminPanel.jsx, LoginScreen.jsx, MainMenu.jsx, MatchCreatorScreen.jsx, MatchHistoryScreen.jsx, OfflineRecoveryScreen.jsx, PendingApprovalScreen.jsx, ResultsScreen.jsx, ScoreboardScreen.jsx, TeamRegistrationScreen.jsx, TournamentManagementScreen.jsx, TournamentSetupScreen.jsx, UserManagement.jsx.
Tests: src/components/inlineValidation.test.js; src/utils/finalMatch.test.js, pausedMatchControls.test.js, tournamentDataCache.test.js.
Reports: docs/phase10i-inline-validation-progress.md, docs/phase10i-inline-validation-report.md.
Repo HEAD advanced externally during initial Phase 10I work (ba92c98 -> aca22c8); no git commit/push was run by this agent. Existing artifacts and work preserved except requested production build regeneration. Original historical metric reports were restored byte-for-byte from their pre-test backups; new raw logs and metric snapshots are retained in the local temporary directory.

## 7. Final consolidated validation outcomes (21 December 2026 IST)
All previously failing current-rule specs passed when rerun individually against a fresh demo emulator. The first broad run shared active pointer, device, registration and match fixtures that those scenarios require to be isolated. No assertion or security rule was relaxed. Distinct case counts below do not double-count a successful rerun or a targeted test already included in the application suite.

| Validation | Final result |
|---|---:|
| Application regression (`npm test`) | 610/610, 18 new |
| Current-rule core security and integration | 33/33 |
| Archived pre-10H compatibility (exact rules from 9fe420e00756bd278620e42868c4a18287319355, opt-in) | 1/1 |
| **Required baseline plus additions** | **644/644 (626 + 18)** |
| Supplemental Phase 8 concurrent device stress and optimized normal15 16+8 workload | 2/2 |
| **Total distinct cases including these additional stress/workload cases** | **646/646** |
| ESLint, production build, production artifact verification | PASS |
| Working-tree, staged and base-to-current Git diff checks | PASS, CRLF notices only |
| Actual browser layout geometry and physical acceptance | NOT VERIFIED; see section 3 |

Fresh isolated reruns: Phase 10H participant/direct-integrity 2/2; user management 4/4; Phase 8 concurrent SDK clients/device-pressure 1/1 (1, 5, 10, 20 devices); Phase 8B four-device optimization/authority/audio/recovery 1/1; full 22-match lifecycle 1/1; optimized Phase 8 normal15 combined Outdoor/Indoor 1/1. Archived-rule run 1/1: new-roster write fails atomically on prior rules, no partial tournament/proof/team. The other core specs passed the broad run, including real device bootstrap, Firestore authority/result/isolation rules, readiness, deletion, swapped-team sync/recovery, Phase 10G registration and tournament switching, Phase 10H migration guard. All emulator runs used demo-badminton-security-tests (loopback Auth and Firestore), not the production project.

The optimized normal15 workload completed Outdoor 15/15 matches (750 effective rallies, 824 live-write calls, 16 result saves and one Undo result deletion) and Indoor 7/7 matches (356 effective rallies, 392 live-write calls, 8 result saves and one Undo result deletion). These are emulator-observed workload counters, not billed Firestore operations. No Phase 10I new quota line item. Existing maximum-length/21-point workload evidence was not redundantly regenerated. Raw application/emulator logs are `%TEMP%\phase10i-*.log`. Generated metric snapshots are `%TEMP%\phase10i-metrics-evidence-e437f2dfbfd7427ebd7d36c74ecc5fe0`; original tracked metrics restored from exact pre-test backup and confirmed unchanged by Git. No production access.

## 8. Final release recommendation: CONDITIONAL GO
Local application candidate is validated by the passing automated gates; actual desktop/320/360/390/412px browser geometry, visual accessibility and physical-device acceptance remain outstanding. The inability to obtain the browser geometry result must not be treated as a layout pass. Obtain those checks in an authorized local/emulator or approved physical-device session and verify production still runs the compatible Phase 10H rules before any Hosting-only release. The first-time production activation observation previously reported is a separate diagnostic; no new claim about production bootstrap or its resolution is made here. Keep the existing dependency exception/review date and all recovery safeguards. No deployment, production data modification, migration, commit or push executed by this agent.