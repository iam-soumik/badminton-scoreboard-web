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
