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
