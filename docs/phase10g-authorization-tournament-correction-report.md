# Phase 10G - authorization and tournament correction - Player & Team Registration and tournament safety extensions

**Implementation:** 17 December 2026 (IST); final targeted validation resumed 20 December 2026 (IST)
**Base:** `35f8714b64458ed1d7a2b4f88c9fa411bbf49085` (Phase 10F). Initial working tree was clean. The previous reported baseline of 588 comprises 564 Node application tests and 24 isolated emulator security/integration tests. No Phase 10G implementation or report existed in this checkout; this report records the approved incremental registration and tournament safety work rather than claiming completion of the unrelated broader Phase 10G authorization/tournament correction.

## Root cause and implementation

The existing doubles registration screen stored player names and team metadata together in `tournaments/{tournamentId}/teams/{id}`. There was no standalone player collection, separate player selector, or independent Player Registration route. `canOpenScreen("teams", permissions)` and the existing Firestore team write rule required Admin. The screen previously used `addDoc`, `updateDoc` and `deleteDoc`; duplicate pair detection was based on the cached team roster and the UI displayed, but did not enforce, configured team capacity. A Referee could already read teams for Match Creator but could not create them.

- `src/utils/rolePolicy.js`, `src/App.jsx`, `src/pages/MainMenu.jsx`: authorize the existing route for approved Admin or Referee and label it **Player & Team Registration**. No authority/mode check added. All other route permissions remain untouched.
- `src/pages/TeamRegistrationScreen.jsx`: staff can enter both player names, optional team name, age group and address, and save the team in one operation. Only Admin sees Edit/Delete existing team controls. Explicit route-level authorization, active tournament/error feedback, server-confirmed roster, full capacity message, validation, saving status, in-flight lock, success/failure feedback, and manual refresh. Existing responsive two-column desktop and one-column mobile CSS reused. No new player schema or duplicated registration screen.
- `src/utils/teamRegistration.js`: input trimming/length checks, distinct player names, normalized reversed-pair duplicate validation, supported team capacity / starting-round validation, participant association checks and actionable Firebase/network errors. Player names are not unique identity keys across all teams; distinct people can share names. The existing duplicate definition is the same pair, in either order.
- `src/firebase/teamRegistration.js`: explicit transactions read the authoritative active pointer, tournament config, registration revision and target team document; server roster scan before create/edit; atomic team plus guard writes; a competing guard change triggers bounded retry only after verified intervening revision, not on general permission denial. Admin edits/deletes additionally verify schedule guard, live state, scheduled matches, canonical results and result summaries, denying mutations of associated participants. The guard is independent of live scoring. Match Creator rules still require existing team IDs and distinct participants; all historical result and scoring paths remain unchanged.
- `src/utils/tournament.js`, `src/utils/tournamentConfiguration.js`: structural capacity edits read the registration guard before verifying roster count, including explicit setting of missing sizes; no additional read for ordinary metadata-only edits. Explicit capacity changes cannot shrink below the current roster in the supported transaction workflow. Metadata-only plan does not mistake a missing size for a changed size.
- `src/utils/guideContent.js`: Player & Team Registration topic available to staff; separate Admin-only topic for correcting unassigned teams, using existing contextual-guide role filtering.

## Authorization matrix

| Account | Menu / route / form | Create valid team | Edit/delete existing team via app | Other Admin-only features |
|---|---|---|---|---|
| Approved Admin | Yes | Yes | Only after safety checks | Existing permissions |
| Approved Referee | Yes | Yes, any device mode | No | No new grant |
| Approved Admin + Referee | Yes | Yes, any device mode | Only after safety checks (Admin role) | Existing additive permissions |
| Viewer | No | Denied | Denied | No |
| Pending / rejected / unapproved | No | Denied | Denied | No |
| Disabled / deleted | No | Denied | Denied | No |

No device registration, Primary assignment, epoch or pull confirmation is required for this non-scoring operation. Normal app authentication/device initialization remains unchanged. Existing scoring authority, account/device deletion and recovery protections were not edited.

## Rules and schema

`firestore.rules`: existing staff read and active-tournament legacy Admin write permissions are retained for legacy tournaments. Newly created tournaments have a configuration-safety marker and require guarded creation by Admin as well as Referee; older fixtures creating these new tournaments now use the supported guarded registration adapter. Added a narrow Referee create path only when the account is approved via existing `appUsers` role checks, tournament is active both before and after the write, authoritative config has a supported size/starting round, fields are exactly valid (`teamName`, two distinct trimmed `players`, `ageGroup`, `address`, server `createdAt`), and the matching mutation guard increments atomically. No Referee update/delete of existing teams, tournament editing or pointer changes. The guard itself may only change together with its one matching valid team operation; staff can read it, Referees cannot use an update/delete action. Inactive tournament, missing/extra fields, whitespace-only/padded/same player, absent/mismatched guard, and unauthorized accounts are rejected. Existing team IDs and fields are unchanged.

New, lazily created single document per participating tournament: `tournaments/{tournamentId}/teamRegistration/revision` with integer `revision`, `teamId`, and `action` (`create` / `update` / `delete`). No migration or production seed performed. No changes to matches, results, audio, authority, recovery, tombstones or account schema.

**Important security limitation:** Firestore rules cannot query the complete existing auto-ID `teams` collection or compute a collection-wide count/duplicate-pair index from legacy records. The supported application transaction uses a fresh roster and serializes its writes on the guard, including competing app registrations. The new Referee rule verifies authorization, scope, field integrity, config and atomic guard, but an intentionally constructed *otherwise authorized* direct guarded create can bypass the roster-wide duplicate/capacity policy. The old Admin direct create path on legacy tournaments and direct update/delete path (kept for deployment compatibility) also does not enforce the guard or association checks server-side; those checks are enforced by the new Admin workflow. Do not present these as adversarial direct-write guarantees. A server-enforced roster index with trusted legacy initialization and migration, or a trusted service, would require separate design/approval. Avoid mixed old/new Admin registration clients during rollout. No unsafe participant mutation privilege was added to Referees. Existing app checks have been strengthened, not removed.

## Cache and quota

The existing `TEAM_DATA` lease and `cache.expect(tournamentId, "teams", id, expected)` are reused. On acknowledgement the cache waits for the already existing verified listener callback (or explicit refresh), then Create Match/Prematch see the registered team and player names. Tournament B is unaffected by an acknowledgement in A. No new continuous listener, polling, heartbeat, per-rally read/write, dependency or paid service was introduced.

Per explicit registration attempt with N existing teams: 4 transaction document reads (active pointer, tournament config, guard and target); N roster query documents (empty query has usual minimum read charge); 2 atomic writes (team plus guard; previously one raw write), and rules-dependent reads of account, pointer, config, guard and target as evaluated/cached by Firestore. Retries and explicit refresh add reads only when necessary. The guard and roster query occur on save, not during scoring. Admin edit/delete adds two verification document reads (match guard/live) and schedule/result/summary scans; edit also reads the roster; two mutation writes (team/guard), or zero mutation writes for unchanged values. A structural size change adds one guard read and a bounded team query. Existing listeners and their normal delivery costs are unchanged. No production quota or production data was touched.

## Automated validation

- Targeted application: real role-gated responsive SSR menu/form, authorized/unauthorized roles, distinct/duplicate pairs, capacity, invalid input/config, participant protection, failure messages, cache acknowledgement and isolation, existing Phase 10B structural configuration tests. 35/35 passed in targeted run.
- Targeted registration emulator: real Firestore provider SDK against demo project only. Admin/Referee/combined registration without device doc or authority; all unauthorized accounts denied; guarded create vs direct invalid writes; case/reversed duplicate and concurrent final slot; capacity, Match Creator schedule and Prematch payload, protected participant edit/delete, allowed unassigned Admin corrections, tournament isolation. Initial run identified a concurrent rules denial before SDK abort; bounded verified guard retry corrected this. Targeted rerun passed; final combined rules run passed.
- Complete application: 572/572 passed (564 previous plus eight new tests). Previous expectation assertions were intentionally updated for the newly approved staff permission/guide behavior, not removed.
- ESLint: passed. Production build: passed; existing bundle-size warning (>500 kB), no dependency changes. Local production verification passed for project `badminton-tournament-nasibpur`; v0.9.0 build ID `6eacb771-ab80-48e0-8028-124064ef080b` (dirty working tree, no deploy). Git diff validation: passed.
- Desktop/mobile layout: rendered real screen with role fixtures, tested the existing responsive CSS breakpoints. No actual physical phone/browser manual acceptance was performed in this task.

## Deployment compatibility / rollout

This extension requires **both Firestore rules and Hosting**, unlike the Phase 10F rules-only correction. Deploy rules first (old Phase 10E/10F Admin registration continues to use its existing rule; staff cannot use the new UI until Hosting update). After independently approved deployment, publish the verified new Hosting artifact, close/reload old registration sessions and confirm correct build manifest. Manual acceptance: approved Admin, Referee-only on Standby/Projector without Primary, dual role, Viewer, capacity/duplicates, existing team visibility in Match Creator, Admin-only correction, active tournament switching and mobile workflow. The scope and limitation above should be reviewed before rollout. If rollback is needed, restore the prior Hosting artifact first, then its compatible approved Firestore rules, after outstanding explicit registration writes have settled. Preserve team records, guard document and all historical/recovery data. No automatic deployment, commit, push or Phase 11.

## Modified files

- `firestore.rules`, `package.json` (new `test:phase10g:registration` command)
- `src/App.jsx`, `src/pages/MainMenu.jsx`, `src/pages/TeamRegistrationScreen.jsx`
- `src/utils/rolePolicy.js`, `src/utils/guideContent.js`
- `src/utils/teamRegistration.js` (new), `src/firebase/teamRegistration.js` (new)
- `src/utils/tournament.js`, `src/utils/tournamentConfiguration.js`
- `src/components/responsiveManagement.test.js`, `src/utils/phase9aGuide.test.js`, `src/utils/securityHardening.test.js`, `src/utils/teamRegistration.test.js` (new)
- `security-tests/phase10g-registration.spec.mjs` (new)
- this report and the accompanying progress report.


## Tournament editing and switching clarification (subsequent approved scope)

### Root cause and actual changes

- `TournamentManagementScreen.jsx` and `TournamentSetupScreen.jsx` previously spread default size/format into every edit, making metadata edits on legacy configurations look structural. Both now submit only explicitly edited fields, preserve missing legacy values, show server-verification / operation feedback, and block repeated submissions. The tournament list is fetched from the server on explicit screen load/refresh. Actual approved Admin permission (including dual role) is used by Tournament Management. No scoring-path writes changed.
- `tournamentConfiguration.js` distinguishes name/edition/venue/date metadata from size, starting round and game format. Metadata writes do not inspect live/authority/recovery, because these fields do not control scoring; structural checks are scoped to the *selected* tournament, not the current tournament. Structural changes verify that tournament's local recovery, live state, loaded match, audio, applicable Primary Pull confirmation, bracket guard, Final reservation and server history queries. Structural format changes after bracket activity now fail closed as well. This intentionally changes the earlier Phase 10B permissive default-format expectation: prior test remains, updated to assert protection. Unchanged form defaults never reconfigure a legacy document.
- New tournament config gets immutable `configurationSafetyVersion: 1`, indicating it was created under the tracked-bracket contract; its structural fields are canonical on creation. Rules do not allow an existing older document to add/change the marker. A legacy tournament can still safely edit metadata, but structural changes require trusted migration or a new tournament even if the browser finds no records: Firestore rules cannot query subcollections to prove absence of historical records predating the guard. Once registration activity is recorded, capacity reduction is blocked by rules even if the observed roster would currently fit (no trusted server count), while a supported increase prior to bracket activity can proceed. These are conservative limitations rather than guessing at safety. New marked tournaments require guarded team creation for both staff roles; legacy Admin writes stay compatible. No backfill performed. Existing integration fixture team creation now follows the guarded app workflow without changing match/authority assertions.
- `tournamentSwitchValidation.js` and `tournament.js`: explicitly check recorded live/paused, failed or pending live sync, pending/failed save or deletion, recovery/handover flags, current Primary record and exact authority/Pull epochs. For finished matches, exact canonical result identity, participants, winner, set scores, games won and rally/initial-state history must agree. The active pointer now writes exact allowed fields (not merge) so stale legacy pointer fields do not block legitimate updates. Canonical live document is authoritative; legacy pointer-only live state is checked when canonical live is absent. Browser-origin `inspectRecoveryForUpdate` uses the existing durable store and in-memory recovery check only on switching; local unresolved data or unavailable storage is a blocker. No heartbeat/connectivity inference. Existing atomic audio revocation preserved.
- `firestore.rules`: authorized Admin pointer writes require the outgoing authoritative/legacy state to be switch-safe, an exact acknowledged result if finished, and current Primary assignment and Mandatory Pull confirmation where assigned. The switch batch cannot also change match/authority/result/device state; only atomic audio removal is allowed. Structural updates require immutable creation provenance, canonical size/round/format, no bracket/Final activity before or after the write, no active operations/loaded match/audio, stable verified authority, and no unverified capacity decrease. Metadata-only updates remain allowed during matches and on unrelated tournaments. Rules enforce known server state, not a claim that remote recovery is empty. Neither Referee nor Viewer can manage tournament config or switching.

| Operation / verified condition | Behavior |
| --- | --- |
| Admin edits name, edition, venue, date of live/paused/idle/historical tournament | Allowed; no structural fields changed |
| Admin edits unrelated inactive tournament metadata, another tournament running | Allowed |
| New tracked unused tournament, supported structural change and local/server safety checks clear | Allowed on that tournament, regardless of match in a different tournament |
| Structural change with loaded game, audio, unresolved operation, incomplete Pull, match/results/guard/slot | Blocked with corresponding reason |
| Structural change of legacy tournament without trusted history marker | Blocked; metadata remains allowed, create a new tournament or trusted migration |
| Capacity decrease after any tracked registration activity | Blocked; no reliable server-enforced roster count |
| Switch while current match live/paused, sync/result/recovery unresolved | Blocked |
| Switch with current Primary missing or Pull incomplete | Blocked; ask assigned Primary to complete Pull |
| Finished game without exact matching canonical permanent result | Blocked; reconcile and acknowledge result |
| Safe idle or finished/acknowledged, authority confirmed, all applicable local and recorded checks clear | Allowed; audio atomically revoked, historical data retained |

**Remote recovery limitation:** Neither browser app nor Firestore rules can inspect unsent offline data or IndexedDB on a different inaccessible device. Acknowledged server state and a confirmed Pull do not prove all remote journals empty. Before switching, operators must confirm the current Primary (and any previous scoring/recovery device) has no pending local or result work. There is no new write/read at scoring time, no automatic journal merge/discard, and no new listener/polling. The app checks all accessible browser-origin journals; the rules reject recorded blockers and never bypass authority checks. A globally enforced remote-clean guarantee would require an additional explicit cross-device attestation/retirement protocol, not assumed here.

**Quota**: metadata edit remains one config transaction read and one write (plus existing Admin rule lookup). Structural edit explicit reads are target config, live, optional assigned Primary, bracket guard, final slot, bounded history scans; on capacity change one registration guard read and bounded team scan. Switching adds one assigned Primary read where applicable and compares the existing canonical result read against its live game; no extra scoring writes. Rules-dependent pre/post reads concern only the explicit mutation (outgoing live, Primary, result, bracket/slots/registration as applicable). Existing audio revocation uses its established live/public pair writes plus pointer update. No paid service or dependencies.

**Validation**: targeted application tournament tests 20/20, including legacy metadata, active/inactive safety, recorded sync/recovery/handover, exact result, prior Phase 10B constraints. Final application regression 572/572, lint/build/verify passed. New `security-tests/phase10g-tournament.spec.mjs` and `npm run test:phase10g:tournament` cover isolated rule behavior. Initial emulator attempts exposed an evaluator exception and the 1000-expression rule limit; switch proof was simplified to validate once and require stable records in the switch batch, with separate final validation. See final results below.

**Additional modified files:** `src/pages/TournamentManagementScreen.jsx`, `src/pages/TournamentSetupScreen.jsx`, `src/utils/tournamentSwitchValidation.js`, `src/utils/tournamentSwitchRegression.test.js`, `src/utils/phase10bTournamentConfiguration.test.js`, `security-tests/phase10g-tournament.spec.mjs`, `security-tests/phase10f-swap.spec.mjs`, `security-tests/phase8b-optimization.spec.mjs`, `security-tests/phase8-devices.spec.mjs`, `security-tests/phase8-tournaments.spec.mjs`, `security-tests/tournament.lifecycle.spec.mjs`. Existing fixture changes exclusively set up marked tournaments via guarded registration. No match-scoring engine changes. Both rules and Hosting necessary; as above deploy rules first, then refreshed frontend in a controlled idle window. Old client structural editing of legacy tournaments may be denied safely during transition; close old Admin tabs and do not register teams in newly marked tournaments using an outdated client.


## Final validation evidence

| Suite | Count | Outcome |
| --- | ---: | --- |
| Existing application baseline plus new registration/tournament cases | 572 | 572 passed |
| New tournament switch/config rules scenario | 1 | Passed; expanded 150-rally and initial-state exact-match fixture also passed separately on 20 December |
| New registration permissions/capacity/concurrency scenario | 1 | Passed |
| Phase 10F swapped synchronization | 1 | Passed |
| Firestore/device/account security | 18 | Passed |
| Phase 10E deletion | 2 | Passed |
| Phase 8B authority/audio/recovery | 1 | Passed; instrumented registration setup rerun also passed |
| Phase 10 readiness | 1 | Passed |
| Full 22-match tournament lifecycle | 1 | Passed |
| **Total baseline plus new automated tests** | **598** | **598 passed (588 prior + 10 added)** |
| Additional older Phase 8 normal15 tournament workload | 1 | Passed, 22 matches |
| Optional older Phase 8 20-device stress workload | 1 | Interrupted after 20-device setup and 120-second idle soak; no complete result, not counted |

Final full combined emulator command used the isolated `demo-badminton-security-tests` project (auth 19099, Firestore 18080), resetting local emulator data between the eight groups. All eight exited zero on the final rules. Initial failing emulator experiments are not reported as passes: the evaluator exception and expression-limit problem were addressed by the stable-record rule approach; the later expanded fixture initially mismatched its `gameInitialStates` on the expected positive result. It was corrected to use exact history and the mismatch retained as a negative case. The expanded final fixture passed without changing production code or rules. Emulator rejection traces may still include evaluation-limit messages on denied requests; tested allowed exact-history switches, empty scopes and structural cases all succeed. Full application, lint, local build and artifact verification passed as described above. No physical-device/browser manual acceptance performed. Historical generated Phase 8 metric files were restored to their original committed contents in the working tree; Git working-tree-vs-HEAD whitespace validation passed. The environment has automatically staged intermediate snapshots; the final working tree is the authoritative review state and the staging area should be reviewed before any future user-authorized commit.

**Release status:** The registration and tournament-safety extensions are implemented and baseline validation is green. Do not treat this as closure of all broader Phase 10G work (separate account demotion/combined-role scoring/general feedback scope was not present in the checked-out base). Review the documented legacy structural, collection-wide direct-write registration and inaccessible remote-recovery limitations before authorizing deployment. No production data, Hosting, rules deployment, commit, push or Phase 11 work performed.

## Phase 10G remaining-scope correction (20 Dec 2026)

### Baseline, root cause and security design

Repository: D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web. Initially clean at bd462b9; checked top-level, status, diff/stat, cached diff and untracked files. No earlier implementation was restarted. The accepted previous baseline is 572 application + 26 emulator tests (598 total).

1. accountPolicy.js and firestore.rules safeAccountUpdate previously refused every removal of Admin. Now an existing Admin + Referee can become exactly Referee through another enabled Admin's documented transaction with atomic audit. Admin disable, Admin-only downgrade, arbitrary Admin->Viewer, self-management, Admin deletion and deleted-account revival remain blocked. The actor must be Admin both before and after the write (getAfter), and the transaction reads the actor and target afresh. Reciprocal concurrent transactions cannot leave both demoted. No counting query across the user collection. Losing Referee separately continues to require removal of current Primary assignment; disabling requires removal of audio. Losing only Admin does not change refereeRevokedAt, authority epoch, Pull confirmation, devices, journal or historical matches. This deliberately is not a general Admin account retirement or forced recovery-discard path.
2. Stored device permissions are descriptive and can be stale. AdminDeviceCard now checks the existing verified account directory for Referee eligibility. Rules targetPrimary still require actual roles, owner, mode, tournament, epoch and mandatory Pull. liveStateWriter and primaryAuthority no longer deny a valid server-authorized Referee merely because the device's stored role is stale; actor ownership remains checked and the server still enforces referee(), confirmed(), assignmentNotRevoked(), identity and revision. Existing Primary scoring session is keyed to scoring entitlement and revocation, not additive Admin membership, so Admin+Referee -> Referee (or reverse) does not unnecessarily reset Redux or remount. A role-only refresh uses the existing device transaction and onSnapshot; it updates only permissions, not heartbeat/mode/authority. A failed refresh can be explicitly retried. Actual Firestore authorization remains based on appUsers, not the metadata.
3. Feedback fixes address false success on canceled/out-of-limit device actions, duplicate submissions, unknown permission-denied, failed roster/match operations, result/history load errors and retry, local recovery, sign-out, blocked Primary and audio assignment, and multi-reason match save controls. The existing rule-based tournament restriction distinctions from the earlier tranche are unchanged. The complete operation restriction matrix lists actual guards, messages and remaining gaps. Do not infer a precise failed Firestore rule predicate from SDK permission-denied. Existing result acknowledgement/scoring coalescing, recovery, retirement, deletion confirmations and version safety are intact.
4. Back confirmation uses the existing native dialog/card styles. Every app Back attempt from a screen opens exactly one Go back? dialog with the exact requested text, Cancel and Go Back. Cancel does not set screen, reset form/Redux, write data, or discard recovery; confirm only navigates. Same-document browser Back uses a scoped menu/screen history entry and restores the current entry during confirmation; menu Back exits normally, repeated Back does not create duplicate modal/history depth. Unknown/external entries, browser back interventions, and mobile OS/browser process killing cannot be guaranteed. A local risk registry uses existing operation leases, scoreboard state, local IDB recovery inspection and unsaved forms. A native beforeunload listener is installed only while a risk is known, and removed when risk resolves/unmounts; browser controls the native prompt, and may suppress it. There is no new Firebase listener, polling, heartbeat or per-rally op. Leaving does not pause, complete, merge, discard or guarantee durability. Explicit confirmed recovery discard is the pre-existing separate action.
5. Team registration direct-write exposure was reviewed: guarded create enforces staff role, valid active tournament, valid payload, one guard revision per mutation and atomic pairing, not arbitrary whole collection pair uniqueness/capacity. App transaction validates after a server list read and serializes on revision. Legacy direct Admin team update/delete can bypass app participant history restrictions; Referee update/delete denied. See matrix. A new count/index/participant reference ledger needs a verified legacy migration and compatibility plan; no unsafe migration or fake enforcement introduced. This remains a limitation, not full direct-write protection.

### Quota, deployment and safety

- No new dependencies, paid Firebase features, continuous Firestore watchers, polling, heartbeat operations, scoring-time reads/writes or backend. Existing device bootstrap/heartbeat cadence unchanged; explicit account role metadata change uses one device transaction read and at most one metadata-only write (earlier role-change re-bootstrap updated heartbeat). A Retry is explicit; no timer. Existing account transaction reads actor/target/request/pointer and applicable live/assignment documents; two existing writes for account + audit. Rule adds an actor getAfter lookup for allowed dual-role downgrade (at most one additional dependent read; actual billed dependent reuse is service-controlled, not measured). Owner role-only update uses the existing account role lookup. No changes to live/public/result rules, quotas or history. Navigation reads local state/IndexedDB only; explicit result/history retry reuses existing on-demand reads.
- Both Firestore rules and Hosting changes are needed. At a safe idle window, review Git diff and manual acceptance, deploy reviewed rules first, then compatible Hosting, close/reload old tabs only after acknowledgements and recovery safety. Old UI continues to refuse Admin downgrade until refreshed; new client role-only metadata write needs updated rules. Role changes already committed would persist across rollback. Safest rollback is to restore previously approved Hosting then rules while idle, after reviewing compatible account state: do not restore Admin roles or erase audit/recovery via rollback. No deploy/production writes/commit/push were performed by this task.
- Manual acceptance required: dual-role device with stale metadata, Primary Pull/start/score/Undo/Pause/Resume/results, another Admin downgrade during live match and continued scoring, self/last Admin protection; Admin/Referee registration and Match Creator; Viewer/disabled/deleted denial; metadata versus structural edits and safe switch; Back Cancel keeps unsaved form, Go Back returns to menu; repeated browser Back and Forward, Android Chrome hardware Back, native reload/close during live/paused/pending recovery and clean idle; mutation in-flight, result/error/retry and audio feedback; exactly one Delete User/Device confirmation. No physical Android or production manual checks were run here.
- Remaining limitations: direct global roster and legacy Admin participant-reference rule limitation as documented above; no remote proof of an inaccessible local IndexedDB journal; browser-native warning best effort, not a guarantee. Some pre-existing controls still expose a first blocker rather than every possible combination, and some SDK/network error display paths are not individually rendered/reproduced by automated tests. Manual acceptance is mandatory before treating this broad feedback scope as exhaustive.

### Current validation and changed files

| Validation | Tests | Outcome |
| --- | ---: | --- |
| Targeted role/navigation/management/optimization tests | 80/80 | Passed; following final feedback changes, targeted component/navigation tests 24/24 passed |
| Complete application regression (final source) | 579/579 | Passed (572 prior + 7 added; no skipped) |
| Phase 10G tournament safety | 1/1 | Passed |
| Phase 10G team registration | 1/1 | Passed |
| Phase 10F swapped-match integration, combined Admin + Referee Primary | 1/1 | Passed |
| Firestore security, device bootstrap and account management | 19/19 | Passed (18 prior + 1 concurrent downgrade; existing authority scenario expanded) |
| Phase 10E deletion integration | 2/2 | Passed |
| Phase 8B authority/audio/recovery optimization | 1/1 | Passed |
| Phase 10 readiness | 1/1 | Passed |
| Full 22-match lifecycle | 1/1 | Passed |
| **Required baseline and new tests** | **606/606** | **579 app + 27 security/integration; 598 prior + 8 new** |
| Supplemental older Phase 8 normal15 workload | 1/1 (isolated retry) | Completed 16- and 8-team tournaments; first attempt failed with emulator transaction lock timeout (ABORTED). No application/rule correction between attempts. |
| Optional older 20-device stress test | Not run this tranche | Earlier run interrupted; no complete evidence |
| ESLint | — | Passed |
| Production build / artifact verification | — | Passed, dirty local build only; usual Vite >500 kB bundle advisory |

Production artifact verified locally: version 0.9.0; build ID 01090336-c777-4295-8aae-e35e7188f5f0; base commit bd462b9b25a7b6e1eae4059bda949e224d8dbae3; built 2026-12-20T09:44:39.956Z, dirty true. Not deployed. Tests were isolated against demo-badminton-security-tests using port 18080 Firestore and 19099 Auth. Emulator negative rule traces include expected permission denials and existing expression-budget errors on denied requests; all eight core groups exited zero. An initial application run exposed fixture problems (direct render mock had no navigation or new sign-out hooks); corrected those test adapters and final application suite passed. No tests were removed. The supplemental workload passed on isolated retry (111497 ms for its test) and is tracked separately from the required 606-test baseline: 607 passing tests including this optional older workload. The initial lock timeout is not counted as a pass; isolated success suggests contention/environment sensitivity, but is not proof of the exact timeout cause.

### File inventory (working tree versus starting HEAD)

- `docs/phase10g-authorization-tournament-correction-progress.md`
- `docs/phase10g-authorization-tournament-correction-report.md`
- `docs/phase10g-operation-restriction-matrix.md`
- `firestore.rules`
- `security-tests/phase10f-swap.spec.mjs`
- `security-tests/user.management.spec.mjs`
- `src/App.jsx`
- `src/components/AdminDeviceCard.jsx`
- `src/components/adminSortingViews.test.js`
- `src/components/BackConfirmation.jsx`
- `src/components/phase10cMobileScoreboard.test.js`
- `src/components/responsiveManagement.test.js`
- `src/firebase/liveStateWriter.js`
- `src/firebase/userManagement.js`
- `src/pages/AdminPanel.jsx`
- `src/pages/LoginScreen.jsx`
- `src/pages/MainMenu.jsx`
- `src/pages/MatchCreatorScreen.jsx`
- `src/pages/MatchHistoryScreen.jsx`
- `src/pages/OfflineRecoveryScreen.jsx`
- `src/pages/PendingApprovalScreen.jsx`
- `src/pages/ProjectorView.jsx`
- `src/pages/ResultsScreen.jsx`
- `src/pages/ScoreboardScreen.jsx`
- `src/pages/TeamRegistrationScreen.jsx`
- `src/pages/TournamentManagementScreen.jsx`
- `src/pages/TournamentSetupScreen.jsx`
- `src/pages/UserManagement.jsx`
- `src/redux/hooks/useDeviceStatus.js`
- `src/utils/accountPolicy.js`
- `src/utils/accountPolicy.test.js`
- `src/utils/adminSorting.js`
- `src/utils/audioPanelState.js`
- `src/utils/deviceRegistration.js`
- `src/utils/finalMatch.test.js`
- `src/utils/guideContent.js`
- `src/utils/navigationSafety.js`
- `src/utils/navigationSafety.test.js`
- `src/utils/primaryAuthority.js`
- `src/utils/teamRegistration.js`
- `src/utils/updateSafety.js`
- `src/utils/useAppNavigation.js`
- `src/utils/useUpdateGate.js`

No package/dependency, scoring engine, Firebase backend, production data or deployment changes. Historical metric outputs generated by emulator tests are not implementation changes; the tracked phase8b-modes.json, normal15-16.json, normal15-8.json and normal15.json were restored byte-for-byte to their original HEAD contents after the tests completed. The environment may automatically stage intermediate snapshots; this task did not stage changes, commit or push. Review staged and unstaged areas before any later authorized commit.

**Deployment command sequence for a later explicitly authorized release only:** verify the selected Firebase project and approved previous release, carefully review local rules and artifact; at a confirmed safe idle boundary deploy rules using `firebase deploy --only firestore:rules --project badminton-tournament-nasibpur`, then Hosting using `firebase deploy --only hosting --project badminton-tournament-nasibpur`. These commands were NOT run. If required, first restore the previous accepted Hosting release and then the matching reviewed rules; never roll back data, account-role changes or recovery journals automatically.

**Final Git verification:** top level D:/BadminTonScoreBoardWeb/Github/badminton-scoreboard-web; HEAD remains bd462b9b25a7b6e1eae4059bda949e224d8dbae3. Working tree versus HEAD contains 43 intended changed files (including the reports and matrix); generated metrics match the initial HEAD in the working tree. git diff HEAD --check, git diff --cached --check and git diff --check all exited 0. Some intermediate snapshots were automatically staged, including a generated metric with its original contents restored in the working tree; inspect the index independently before any later commit. No commit or push was performed.


## Phase 10G extension: Device model identification (20 December 2026 IST)

### Scope and implementation

Starting repository: clean c9c7e0b3a8055cc01f3157958de1bfcb4679b638. Previously accepted local baseline: 579 application + 27 core security/integration tests. Existing authorization, navigation, score synchronization, account/device retirement and team/tournament policy were retained.

- **Detection**: src/utils/device.js keeps the existing platform/browser/device-type detection and generic systemName. src/utils/deviceModel.js requests just the Android model high-entropy hint via navigator.userAgentData.getHighEntropyValues(["model"]). It starts during initialization, alongside the normal transaction, with a 150 ms maximum hint wait. Missing, empty, rejected, throwing and stalled APIs fall back to explicit Android UA Build/model tokens where available, or to the existing generic identity. Reduced UA placeholder K, generic/empty labels, numeric-only values and invalid/overlong values are omitted. Apple UA exposes iPhone/iPad family only; no exact Apple or desktop model is inferred from resolution or other fingerprints. A late hint is ignored; no background metadata write is scheduled.
- **Mapping**: exact case-insensitive allowlist after trim, not prefix guessing. S23 SM-S911, S23+ SM-S916, S23 Ultra SM-S918; S24 SM-S921, S24+ SM-S926 and S24 Ultra SM-S928 accept verified B, B/DS, U variants. U1 is included for all three S23 models and SM-S926. Pixel 9 / Pixel 9 Pro become Google Pixel 9 / Google Pixel 9 Pro. Unknown valid codes stay raw. Other regional variants are not guessed. Mapping source references: [Samsung US mobile model listings](https://www.samsung.com/us/accessibility/mobile/), [S23 repair guide](https://images.samsung.com/is/content/samsung/assets/co/support/sites/self-repair/guide/SM-S911B_RepairGuide_S23.pdf), [S23+ repair guide](https://images.samsung.com/is/content/samsung/assets/br/support/self-repair/guides/s23/SM-S916B_RepairGuide_Open_Por_Rev.1.1_231228_v2.pdf), [S23 Ultra repair guide](https://images.samsung.com/is/content/samsung/assets/br/support/self-repair/guides/s23/SM-S918B_RepairGuide_Open_Por_Rev.1.1_231227_v2.pdf), [Samsung India S24](https://www.samsung.com/in/support/model/SM-S921BZYCINS/), [S24+](https://www.samsung.com/in/business/smartphones/galaxy-s/galaxy-s24-plus-sm-s926bzabins/), [S24 Ultra](https://www.samsung.com/in/support/model.SM-S928BZKCW01/), and [Samsung US S24+ U1 listing](https://www.samsung.com/us/smartphones/galaxy-s-series/certified-re-newed-store/buy/galaxy-s24-plus-certified-re-newed-512gb-sm5s926uzkexaa/). Pixel examples follow the requested mapping. Browser capability references: [MDN userAgentData](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/userAgentData) and [MDN getHighEntropyValues](https://developer.mozilla.org/en-US/docs/Web/API/NavigatorUAData/getHighEntropyValues).
- **Persistence**: optional paired strings deviceModel (1-80 chars) and deviceModelName (1-96 chars) in devices/{deviceId}; printable model code/name alphabet, no leading/trailing whitespace. The existing device registration transaction incorporates them where available. Existing owned devices can be enriched at next initialization without re-registration, registry count change, nickname/systemName replacement or role/mode/authority change. deviceModelPatch compares the stored pair with meaningful new information; absent/invalid detection does not clear old metadata. Role-only refresh does not re-run detection. The normal heartbeat/permission refresh is unchanged; a secondary-tab metadata-only update does not update lastHeartbeat. A definitive rejected optional metadata write (permission-denied/invalid-argument) retries once without either model field, repeating the original ownership, account, tombstone and transaction checks. Ambiguous network/authority failures are not treated as permission to bypass the normal verified bootstrap. No server/client trust is placed in the reported values.
- **UI**: Admin Device card uses nickname as title when present, otherwise model then system name. Commercial model, generic system and distinct raw model code appear without duplication. Admin Audio Management rows/assignment summary, Users associated-device details, current signed-in device profile, Primary summary and existing assignment/deletion confirmations, and Tournament Readiness display the model using the shared presentation helper. Search matches raw/commercial model plus existing names, emails, IDs and system info. Compact wrapping styles retain the existing responsive card layout; sorting, mode, account identity, last activity, recovery restrictions, Deleted filters and control eligibility are unchanged. Role-filtered How to Use explains the difference between nickname, model label and identity. The exact existing confirmation counts remain unchanged.
- **Security**: firestore.rules accepts either no metadata or a complete valid pair on self-owned approved-device creation. An approved owner of an open (not retired/deleted) device may update only the pair, or combine it with the already valid heartbeat/permission refresh; all old role/heartbeat constraints still apply to that combined path. An Admin cannot change another owner's model via the device Admin update path. Reject malformed/oversize/partial new pair, protected field substitutions and disabled, pending, deleted or retired access. No new rule-dependent document path. Both the application neverPrimary shape proof and rules neverPrimaryDevice recognize the two optional metadata keys without using their contents. Actual authority/recovery fields still prevent unsafe retirement/deletion. No rule changes outside devices/model validation and that shape proof.
- **Privacy and limitations**: models are observation labels, not authenticated hardware identity; they can be inaccurate or spoofed, and never determine authorization. No IMEI, serial, MAC, persistent hardware IDs, screen-resolution fingerprint, external identification API, paid service or new dependencies. UA-CH support is experimental/limited and requires a secure context in supporting browsers. Actual model may be unavailable/redacted on Firefox, Safari, embedded or restricted browsers, or over insecure HTTP; reduced UA remains generic, and unknown/out-of-alphabet reports are not guessed. iPhone/iPad refers to family, not generation. Local verification cannot demonstrate that a particular physical Samsung/Pixel phone will return its exact hint; verify in manual acceptance.

### Firestore operation impact

| Operation | Incremental application document reads/writes compared with current Phase 10G |
|---|---|
| New registration with model | 0 reads / 0 writes (existing device create; existing device-registry account write only where previously required) |
| Existing device, normal initialization/role refresh with model | 0 reads / 0 writes when included in existing heartbeat or permission write |
| Existing device, otherwise read-only initialization (secondary tab) with newly detected/changed model | 0 reads / 1 device write, once per meaningful change. No heartbeat update. |
| Existing unchanged model or unavailable detection | 0 reads / 0 writes |
| Definitively rejected optional metadata write, fallback to previous compatible registration | One reattempt of existing transaction: +1 explicit device read for existing registration, or +1 device and +1 appUsers read for new registration; rejected commit adds no committed database write. Normal authorization and registry checks still apply. SDK transaction conflict retries can repeat existing reads as before. |
| Render/search/sort/readiness/scoring/heartbeat | 0 additional explicit reads/writes, subscriptions, polling or heartbeat operations |

The metadata conditions introduce no new rules get/exists calls; a standalone metadata-only write uses the existing approved-account check (one dependent appUsers document lookup, subject to Firestore's rule-read evaluation/billing). A denied fallback attempt can incur the existing rule-dependent reads again. Changed documents may generate normal billed deliveries to already subscribed listeners; there are no new listeners or lookup queries. No additional writes on every render, route change, heartbeat, rally, or device search. No quota inference from unobserved production usage.

### Validation evidence

| Validation | Outcome |
|---|---:|
| Targeted device model, UI, search, deletion policy tests | 42/42 |
| Complete application regression | 588/588 (579 + 9) |
| Tournament edit/switch security | 1/1 |
| Player/team registration security | 1/1 |
| Phase 10F swap synchronization | 1/1 |
| Auth bootstrap, rules, account management (including 2 new model tests) | 21/21 |
| Phase 10E deletion and retirement (extended existing fixture) | 2/2 |
| Phase 8B authority, audio, recovery, listener/operation instrumentation | 1/1 |
| Phase 10 readiness | 1/1 |
| 22-match lifecycle (15 outdoor + 7 indoor) | 1/1 |
| **Core total** | **617/617 (588 application + 29 emulator)** |
| ESLint | Passed |
| Production build / artifact verification | Passed locally |
| Git diff validation | Passed |

The model fixtures test the exact hint request, verified mappings, unknown codes, rejected/empty/stalled/unsupported browsers, Apple family and desktop fallback, preserving previously detected values, model display/search and responsive wrap CSS. Real emulator SDK tests create a model-enriched device, enrich an existing Projector without changing any other fields, assert unchanged updateTime for repeat/unavailable detection, combine model with an existing heartbeat refresh, deny foreign/unauthorized/malformed and protected-field writes, preserve Primary and audio assignment, and validate enriched never-Primary deletion plus retired/deleted metadata update denial. Existing Phase 8B metrics: zero ordinary Standby callbacks, zero Admin/Standby reads in rally window, six private/six public rally-window writes, 9 listeners started/stopped and zero left. Lifecycle: 22 matches, 754 rallies, 845 live write calls, 23 result saves, 1 Undo result delete. No application regression removed. Expected negative rule denials (including existing expression-budget errors) do not indicate failed tests. Emulator suite isolated against demo-badminton-security-tests, ports 18080/19099; no production connection. After initial full application regression, lint identified only an unnecessary regex escape; corrected without changing match semantics, model unit rerun 6/6 and final lint/build/verify passed. Optional legacy 20-device and separate historical normal15 workload were not rerun; prior results remain separate from this required baseline.

Local verified artifact: 0.9.0, build ID 37c472db-6d91-4edb-8fea-aff11b7a8fe2, build time 2026-12-20T10:03:08.049Z, base commit c9c7e0b3a8055cc01f3157958de1bfcb4679b638, dirty true. Usual Vite >500 kB advisory only. Verification reads local artifact; no Hosting/rules deploy. Restored generated Phase 8B metrics to original HEAD bytes; no data or journal changes.

### Manual acceptance checklist (pending; use approved test account/isolated environment)

- [ ] New Samsung S23 in Android Chrome on HTTPS: model SM-S911B (or actual regional code) and Samsung Galaxy S23 when mapped, system Android/Chrome/Mobile separately.
- [ ] Existing mobile after refresh/reinitialization: same device ID, nickname, account, mode, authority, audio assignment and last activity semantics; inspect only optional model fields added.
- [ ] Same model on subsequent initialization; no additional metadata-only writes; no forced re-registration; restricted detection/unavailable hint does not erase stored valid data.
- [ ] Samsung S24 and Pixel 9/9 Pro, unknown model and unsupported browser: mapped/observed/generic labels as appropriate, no guessed name.
- [ ] iPhone/iPad Safari and Windows Chrome: only Apple family when explicit or original generic system; no guessed exact Apple or desktop model.
- [ ] Admin Devices, Audio Management, Users associated devices, Primary assignment confirmation, current device profile and Readiness: accurate model label, nickname retained, no duplicate text; search Samsung/S23/raw code.
- [ ] Narrow mobile and desktop card layout: model and raw code wrap; all existing labels, actions, filters and last activity visible; no horizontal overflow.
- [ ] Confirm eligible enriched Standby still has original deletion/retirement safety; assigned Primary/audio/tombstones remain protected; check Referee/Viewer cannot edit others' metadata.

### Deployment and rollback

Both Firestore rules and Hosting are required for full functionality. Later, at a verified safe idle boundary and only with separately authorized deployment, release rules first (new optional fields, unchanged old create/heartbeat/role paths), then Hosting. Reload/initialize approved devices to opt in to enrichment; no migration or forced re-registration. Older clients continue ordinary use with new optional fields, but their old exact never-Primary proof may conservatively refuse deletion/retirement of enriched devices until refreshed. New client should not rely on successful enrichment against old rules; a definitive denial falls back to normal registration. If reverting Hosting, retain the reviewed model-compatible rules; blindly reverting to pre-model rules after model fields exist would make the old never-Primary proof fail closed for enriched records. Do not erase metadata or any journals to force deletion. No production data, deployment, commit, push or Phase 11 was performed.

### Changed file inventory for this extension

- firestore.rules
- security-tests/device.bootstrap.spec.mjs
- security-tests/phase10e-deletion.spec.mjs
- src/components/AdminAudioSection.jsx
- src/components/AdminDeviceCard.jsx
- src/components/responsiveManagement.test.js
- src/index.css
- src/pages/AdminPanel.css
- src/pages/AdminPanel.jsx
- src/pages/MainMenu.jsx
- src/pages/UserManagement.jsx
- src/redux/hooks/useDeviceStatus.js
- src/utils/adminDeletion.js
- src/utils/adminDeletion.test.js
- src/utils/audioPanelState.js
- src/utils/device.js
- src/utils/deviceAccountIdentity.js
- src/utils/deviceAccountIdentity.test.js
- src/utils/deviceModel.js (new)
- src/utils/deviceModel.test.js (new)
- src/utils/deviceRegistration.js
- src/utils/guideContent.js
- src/utils/tournamentReadiness.js
- docs/phase10g-authorization-tournament-correction-progress.md
- docs/phase10g-authorization-tournament-correction-report.md

No scoring logic, tournament structure, authority/assignment transaction behavior, synchronization, recovery, dependencies or paid service changes.

**Supplemental previous-rules compatibility diagnostic:** passed against the exact rules from starting HEAD, on isolated Auth/Firestore emulators. Actual password login, normal new registration with metadata rejected by old rules then accepted without metadata; existing read-only initialization likewise recovered, leaving the device document and heartbeat unchanged. Direct metadata update was denied as expected. The initial diagnostic used a mock token missing the password sign-in provider and was denied at the initial device read; corrected the fixture to real emulator password login, not the application or rules. Temporary fixture/config was not retained in the repository. The diagnostic is not included in the 617-test core count.
