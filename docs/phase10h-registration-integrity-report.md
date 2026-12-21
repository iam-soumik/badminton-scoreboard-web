# Phase 10H: Registration and participant integrity security remediation

> **Latest release decision (21 December 2026) - CONDITIONAL GO, fresh tournaments only.** Owner confirms current tournament records are disposable test data, but accounts, approvals, devices, nicknames and recovery/security must be preserved. The same-database emulator rule-transition and fresh 16/8-team lifecycle diagnostic passed with no migration or deletion. Use the [fresh-tournament release runbook](phase10h-final-release-checklist.md) and section 12 below; earlier migration gates apply only to legacy roster/bracket reuse. No production access, deployment, migration or deletion authorized/executed. The owner-approved dependency exception and Unicode compatibility decisions remain active; review Firebase 12.9.0 exception on 9 January 2027. The 626-test baseline and exact validated artifact are retained.

> **Final release-preparation update (21 December 2026):** See [Phase 10H final release checklist](phase10h-final-release-checklist.md) for verified original artifact hashes/byte-equivalence, the actual English/Bengali/punctuation/accent name matrix, operator-only pre-rules read-only backup, IAM prerequisites, gated CMD runbook and expanded five-profile separate outdoor/indoor quota assessment. This latest quota forecast and sequence supersede earlier estimates and commands below. 626 passing baseline retained; supplemental focused name/backup diagnostic passed; both fresh npm audit attempts blocked. Conditional GO for candidate review only; no production access, migration or deployment.

Recovery/validation date: 21 December 2026 (IST). Authorized implementation began 20 December.

## Release status

**Conditional GO for the locally verified correction only, pending trusted migration, approval of the case-normalization compatibility restriction, a fresh dependency audit (or explicit continued exception), quota planning and physical acceptance after approved deployment. No production deployment is authorized by this report.**

The original NO-GO report remains historical evidence. P1-A and P1-B have been reproduced before the change and rejected after the change on the isolated emulator. No legitimate staff registration permissions were removed. All 617 required baseline tests passed; four new application and four new emulator tests passed (625 core tests). One supplemental archived-rules compatibility test also passed (626 distinct baseline/new tests in total), plus four representative workload cases. No scoring, recovery, device authority, audio, account permissions, dependencies or user/device retirement behavior changed. No production action was executed.

## 1. Repository recovery

- D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web. HEAD unchanged: 9fe420e00756bd278620e42868c4a18287319355 (Comprehensive Pre-Deployment Automated Regression and Production Readiness Validation).
- Inspected status, staged/unstaged diff, untracked files and recent commits. Interrupted work initially consisted of twelve modified and two added files. Preserved it rather than rewriting the phase. The user's/environment's index subsequently contained staged versions of these changes; no staging, reset, checkout, commit or push was requested or performed by this implementation.
- Prior diagnostic, pre-deployment reports and Phase 10G restriction matrix reviewed. Before-change run of docs/pre-deployment-registration-reproduction.mjs exited 0 as a demonstration of the vulnerabilities, not a security PASS. Local demo project only.
- Initial attempted fix added count/pair set and match reference map to existing guard docs. Targeted testing found an unhandled non-ASCII case conversion mismatch; recovery review also found the config version marker was not independently trustworthy under the previous rules. Both gaps were addressed before the final regression. The initial migration GET transaction query parameter hit an emulator REST BYTE_STRING decoder timeout; transactional POST batchGet/runQuery replaced it without removing atomicity.

## 2. Confirmed root causes and before/after

| Scenario | Before (actual reproduction) | After (actual rule-enforced emulator test) |
|---|---|---|
| Two-team capacity | 4 teams persisted by direct authorized client | Rejected; exact guard count and pair delta required |
| Direct/reversed duplicate pair | Both accepted | Both rejected, including forged keys and concurrent writes |
| Standalone counter/uniqueness manipulation | Revision-only guard did not enforce roster | Rejected; actual team change required, exact delta and immutable proof |
| Admin team edit/delete while scheduled | Direct mutation accepted | Correctly formed atomic mutation denied |
| Admin delete during live scoring | Direct deletion accepted, Prematch unavailable | Denied, private live state unchanged, Prematch still available |
| Completed winner deleted | Accepted, result remained but roster reference missing | Denied, full result/winner reference preserved |
| Concurrent schedule and participant deletion | No cross-operation rule invariant | Exactly one succeeds; cannot create a dangling reference |
| Completed-match Undo/recompletion | Existing result operations worked | Still work; protected roster cannot be modified during Undo or after re-persistence |
| Legitimate roster/bracket changes | Existing safe app behavior | Unreferenced team edit/delete/re-register; eligible pending match edit/delete, including replacement of both participants; all passed |

Prior reproduction output included configuredCapacity=2, actualTeams=4, duplicatePairs=2, prematchParticipantsChanged=true, deletedScheduledTeam=true, prematchOptionUnavailable=true, winnerRosterDeleted=true. Historical script intentionally asserts unsafe outcome: do not run it as a passing candidate test. New negative tests in security-tests/phase10h-integrity.spec.mjs use correctly formed new guard payloads and prove rejection; permission alone or malformed old schema is not the only cause of denial.

## 3. Minimal schema and security invariants

Existing tournament/team/match/result/user/device document IDs retained.

| Path | Change |
|---|---|
| tournaments/{t} | Immutable registrationIntegrityVersion: 1 for verified config |
| tournaments/{t}/rosterIntegrity/verified | New immutable {version:1} proof. Previous rules denied this path. New proof creation requires Admin and atomic creation of a previously absent tournament configuration. Existing tournaments require trusted migration; ordinary client cannot add/update/delete proof independently. |
| tournaments/{t}/teamRegistration/revision | Existing revision/teamId/action guard additionally stores count and pairs. Both orientations of each normalized player-name pair stored as maps {a,b}; exact set delta, cardinality==2*count, no duplicate entries, capacity and real one-team creation/update/deletion validated. |
| tournaments/{t}/matchManagement/revision | Existing revision guard adds matchId/action/references. references is a map from team ID to unique list of match IDs. Each guard mutation must match the actual one-match before/after change; diff keys can only be the previous/new participants, and the exact list delta is validated. Empty ref map keys removed. |
| tournaments/{t}/matchSlots/final | Existing guard unchanged in purpose; linked to exact mutation. Migration may establish existing legacy Final reservation if unambiguous. |

Two orientations avoid sorting, delimiter collisions and arbitrary hash claims. Existing roster has embedded two player names, not separate immutable player IDs. No new independent player records or additional restrictions on sharing one player across different pairs. Name-only, age-group and address edits still permitted for unreferenced teams. Existing duplicate normalization policy uses trim and upper case. Match references remain in place while any schedule exists, including live, paused, finished, result Undo and recompletion. Winner advancement uses existing schedule creation so references maintained without scoring work. Direct team writes require linked exact new guard; guard validates actual team document, actor, active tournament before/after, version/proof, capacity, pair delta and empty participant refs before AND after mutation. Even a same-batch schedule deletion cannot release protection for team mutation in that batch. Match creation verifies post-transaction existence of both participant documents, protecting concurrent/same-batch team deletions. Existing state/result/authority/pointer rules otherwise unchanged.

Verified new empty tournament may have absent guard docs until the first mutation; this is justified by atomic new-config proof and immutable guard creation/update/no client deletion. For a verified populated roster/matches, missing/inconsistent guard is flagged by app scans and trusted migration verification, not taken as evidence of safe legacy emptiness. Rules depend on the invariant from verified provenance and cannot recover from privileged out-of-band IAM writes or deletion of integrity metadata; prohibit such changes and use trusted verification for repair. Guard contents are not authentication or device metadata.

### Unicode compatibility limitation (requires operator review)

Firestore Rules upper() case conversion is ASCII-only (the emulator rejection of mixed-case accented names proved the mismatch). ECMAScript toUpperCase covers Unicode including expansion mappings. Allowing arbitrary unverified ASCII-normalized keys would weaken existing pair uniqueness. The candidate conservatively permits player names where both conversions agree (including ordinary English case, Bengali and other uncased scripts, and compatible uppercase accented spellings); blocks non-ASCII lowercase/titlecase codepoints whose Unicode uppercase mapping changes, with an actionable message. Explicit Unicode boundary whitespace cannot bypass JS trim. A bounded generated blacklist is split below the Rules 4096-character regex limit; application fixture checks all current Node Unicode 16.0 uppercase-changing codepoints are covered. Rule regex source produced by enumerating code points in the runtime and grouping contiguous non-ASCII ranges; review on Unicode/runtime upgrades. Names containing unsupported mappings may require the user to choose a verified spelling for a NEW registration; any affected existing record is reported as a migration conflict, not renamed. This is a practical compatibility restriction, not a separate player eligibility policy. Full general Unicode case normalization without such a restriction cannot be guaranteed by this bounded Spark-only rules design. Confirm acceptance and dry-run outcome before release. This does not guess identity using accent removal or Unicode canonical composition (the previous policy did not do that).

## 4. Migration utility and compatibility

scripts/phase10h-migrate.mjs (trusted IAM REST operator only, never bundled) and scripts/phase10h-migration-plan.mjs (pure planning). Dry-run default; one exact tournament ID, explicit project; demo emulator owner token only on loopback. Production requires an environment-provided short-lived IAM OAuth token, never a frontend Firebase key or stored service-account credential. No new service, billing plan, dependency or production execution.

Read-only transaction reads config, proof, old registration/bracket guard, Final slot, live state and active pointer and the full scoped roster, scheduled matches, permanent results and public summaries. It verifies capacity and normalized pair uniqueness, participant references, canonical match/result IDs and winner, existence/consistency of summaries if present, legacy Final slot, supported round/format, recorded operation state and exact finished loaded result. Missing public summary for a canonical result is reported as a warning and history left unchanged. Missing/ambiguous or orphan identity, legacy bye, duplicate slot/pair, invalid capacity or incompatible name, incorrect counter/ref map, inconsistent result or pending/unacknowledged state is a conflict and leaves writes empty. It does not infer participant identity from display labels or certify possible previously changed historical names, offline journals, or unscoped legacy global collections. Review those manually; preserve any records rather than delete/merge. Existing legacy configurationSafetyVersion is not silently upgraded.

Apply (not executed on production) requires maintenance confirmation, exact reviewed dry-run SHA256 snapshot digest and a new private backup filename. A fresh read-write transaction uses POST batchGet/runQuery, complete snapshot comparison, write preconditions and atomic updates of the marker, proof and both relevant guards (and missing unambiguous Final slot if needed). Updates config only field registrationIntegrityVersion. Existing guard revisions retained; no original-team/match/result history modified. Empty/never-mutated guards need not be created, preserving structural-edit behavior. No external resource changes if conflict or stale digest. Backup contains complete old snapshot; protect privacy and store outside Git. Verify in a separate read-only transaction after acknowledgement. Repeated apply verifies already-valid metadata and does not increment revisions; interrupted/uncertain acknowledgement requires fresh dry-run and inspection, never blindly retry or delete/merge duplicates. Tests exercised stale digest, read-only no writes, successful atomic apply, replay, actual existing roles/device and historical swapped result retained, unauthorized marker/proof/legacy writes, duplicate conflicts, bad counters and orphan result conflicts. No production read/write or production migration took place.

Compatibility:
- Existing old frontend + new rules: protected tournament operational writes no longer work with old revision-only schema; explicit roster and schedule operations fail closed; legacy professional UI may report permission-denied. Prior cached frontend must refresh after migration/Hosting. Existing account/device and scoring rule paths unchanged.
- New frontend + old rules: old rules reject the new verification document path, so new tournament transaction fails atomically; expanded guard writes also fail. Do not deploy Hosting on old rules. Both directions tested: isolated old-client/new-rules denial and new-client/archived-rules atomic failure (see final evidence).
- Both frontend and rules plus controlled migration required for existing tournaments; old historical tournaments may be left unverified and read-only for roster/bracket maintenance, but all January tournaments requiring edits must be successfully inspected, migrated and verified before operations. No automatic re-registration or data reset. Never rewrite history or local recovery journal.

## 5. Validation

All emulator operations target demo-badminton-security-tests with local Auth 127.0.0.1:19099 and Firestore 127.0.0.1:18080. Core suites reset only isolated fixture data between groups. Targeted unit tests before final full run, candidate consolidated run once. No required test removed or reduced in coverage. Updated existing fixtures to use valid proof/guard schema and actual registration operations; negative cases (including Phase 10F atomic substitution) retained correctly formed reference deltas so they still test the intended security boundary. New tests explicitly cover direct forged/duplicate/full-capacity, roles, concurrent final slot, concurrent reversed duplicate, match-reference manipulation, concurrent schedule/deletion, same-batch attempted unlock, eligible update/delete, completed winner, Undo/recompletion, all supported capacity 2/4/8/16/32 and migration.

| Suite | Passed |
|---|---:|
| Existing application regression | 588/588 |
| New application integrity tests | 4/4 |
| Existing Firestore device/rule/account suite | 21/21 |
| 10E deletion/retirement | 2/2 |
| 10F swap synchronization | 1/1 |
| 10G tournament/registration | 2/2 |
| 8B authority/audio/recovery | 1/1 |
| Readiness | 1/1 |
| 22-match lifecycle | 1/1 |
| 10H direct security and migration | 4/4 |
| **Total required plus new** | **625/625 (592 application + 33 emulator; original 617 preserved)** |

No skip/cancel. Full lifecycle metrics reproduced: 22 matches, 754 rallies, 845 publications, 23 result saves, 1 Undo delete, 848 public snapshots, largest private 133,656 B and result 51,040 B. Phase8B six paced rallies: 6 private and 6 public writes, zero ordinary Standby callback and Admin/Standby direct read counts; two handovers, concurrent single Primary, revocation confirmed. Previous 20-device stress evidence (20 handovers, offline/audio, cleanup) is preserved; change is not in its device/rally paths, so not repeated. Supplementary optimized 7-match normal/max format evidence and compatibility test status recorded in final addendum.

## 6. Firestore quota impact and limits

No new continuous listeners, polling, heartbeat or per-rally read/write, no expanded caches or additional result writes. Guard documents deliberately reused. Existing explicit roster/match collection scans retained; eligible deletion now also reads roster from server to independently compare the guard.

| Explicit operation | Additional application SDK reads vs earlier app | Additional SDK writes | Additional rule-dependent document lookup upper allowance (distinct before/post; may overlap/cache) |
|---|---:|---:|---:|
| Create tournament | 0 | 1 verification record | Up to 3 (proof after, config before/after) |
| Register team | 1 proof read | 0 (same two writes) | Up to 1 proof lookup beyond old guarded path |
| Update eligible team | 1 proof read | 0 | Up to 4: config, proof, bracket guard before/after |
| Delete eligible team | 1 proof read + N roster docs (minimum query charge 1) | 0 | Up to 4 (same as update) |
| Create/edit/delete match (including Final) | 1 proof read | 0 (same existing guards and Final slot) | Up to 4: config/proof, scheduled match before/after |
| Migration inspection | 7 point lookups plus 4 full collection queries | 0 | Trusted IAM, no rules-dependent lookup |
| Migration apply | Same fresh transaction snapshot and post-verify inspection | 2-5 per tournament (config+proof, optional registration/bracket/Final slot) | Trusted IAM, no rules-dependent lookup |

Firestore billing may charge rule-dependent documents once per request and query minimums; retry and cache behavior varies. Counts above are protocol structure and conservative additional allowance, not actual production billing or a guarantee; per-operation rule access limits 10, multi-document 20, 1000 expressions (https://firebase.google.com/docs/firestore/quotas and https://firebase.google.com/docs/firestore/security/rules-conditions). Tests exercised 32 registrations with 64 pair entries and four affected reference map keys on pending match edit. Max ordinary roster is 32, valid scheduled labels are bounded by existing 31 match slots (legacy untracked cases audited). No per-rally reads of integrity proof or guards. Existing direct invalid rule requests can encounter expected permission-denied/expression limit, valid transactions in tested complexity passed. Additional doc sizes comfortably below 1 MiB for supported maximum roster/match references. No changes to result/live doc sizes.

Conservative January adjustment: prior report estimated four-device profile, 50k reads and 20k writes/deletes per quota day. Budget approx +180 outdoor reads / +90 indoor reads for setup, 16/8 registrations, 15/7 match schedule mutations and conservative rule/retry margin; +1 verification-record write per new tournament. Separate dry-run/migration/rehearsal cost and extra explicit edits/deletes not included in these increments, schedule separately ahead of event. Combined read column shares one reserve (same as original model).

| Profile | Outdoor reads / writes | Indoor reads / writes | Combined one quota day reads / writes |
|---|---:|---:|---:|
| Observed lifecycle | 17,984 / 1,679 | 9,446 / 761 | 24,930 / 2,440 |
| Normal 15 | 23,176 / 2,269 | 12,930 / 1,157 | 33,606 / 3,426 |
| Max 15 | 42,448 / 4,459 | 21,818 / 2,167 | 61,766 / 6,626 |
| Max 21 | 56,669 / 6,075 | 28,436 / 2,919 | 82,605 / 8,994 |

Forecast only. Max 21 outdoor alone and both maximum combined can exceed Spark reads. Quota resets around midnight Pacific (~1:30 PM IST in January); confirm console usage, minimize additional Active/Projector watchers, plan separate quota day/rehearsal and agreed contingency when reads approach cap. Do not disable recovery/scoring integrity or change plan automatically. No actual production quota accessed.

## 7. Dependency/artifact evidence

- Both npm audit --omit=dev --json --fetch-retries=0 --fetch-timeout=30000 and npm audit --json --fetch-retries=0 --fetch-timeout=30000 failed: registry.npmjs.org/-/npm/v1/security/advisories/bulk unreachable, default npm log directory unwritable. New vulnerability counts unknown. Existing temporary dependency exception remains subject to prior approval and Jan 9, 2027 review; no upgrades or forced fixes; no new dependencies. Previous browser bundle audit supporting limited Node gRPC exposure still applicable to unchanged dependency/import paths, not a fresh audit of all advisory data. Re-run locally: npm audit --omit=dev and npm audit.
- ESLint passed. Build succeeded with both emulator flags false; expected chunk-size warning only. Local npm run verify:production passed. Version 0.9.0, build ID 9c4ce3ae-ac48-4734-8c60-bfd177d08274, commit 9fe420e00756bd278620e42868c4a18287319355, dirty true (uncommitted authorized changes), built 20 December 2026 at 4:46:08 PM IST, project badminton-tournament-nasibpur. Assets index-DbSoskPe.js (~917.47 kB uncompressed) and index-BXUgrr-u.css. No production deployment. No authenticated browser geometry, physical audio/Bluetooth, native navigation, physical offline/storage or cross-browser acceptance in this phase; planned after approved deployment.

## 8. Deployment / migration plan (commands for operator; NOT executed)

**Do not execute until explicit approval and the conditions above are met.** Quiesce all scoring, registration and management sessions during a maintenance window, verify result acknowledgement, mandatory Pull and local recovery safety on all relevant devices; do not discard journals. Record actual prior Hosting release and exact deployed rules; privately back up data/config relevant to migration; verify a usable rollback plan. Confirm project and authenticated IAM scope, no active/pending matches or remote offline work. Before any rules deployment, optional authorized read-only dry-run can identify legacy conflicts. Re-run after the rules are active with a fresh digest. No unverified migration or migration of conflicting records.

From Windows Command Prompt (not PowerShell), after review:

    cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
    git status --short
    npm audit --omit=dev
    npm audit
    set "VITE_USE_FIREBASE_EMULATOR=false"
    set "VITE_USE_FIREBASE_TEST_EMULATOR=false"
    set "FIRESTORE_EMULATOR_HOST="
    set "FIREBASE_AUTH_EMULATOR_HOST="
    npm run build
    npm run verify:production

For authorized read-only inspection with a pre-existing trusted, least-privilege IAM account using Google Cloud CLI (installed independently, not an app dependency), set the exact ID and obtain a short-lived token without echoing it:

    set "TOURNAMENT_ID=REPLACE_WITH_EXACT_DOCUMENT_ID"
    gcloud auth login
    for /f "delims=" %T in ('gcloud auth print-access-token') do @set "FIRESTORE_MIGRATION_ACCESS_TOKEN=%T"
    node scripts/phase10h-migrate.mjs --project badminton-tournament-nasibpur --tournament "%TOURNAMENT_ID%" --dry-run

After separate approval for maintenance-window rule deployment, deploy rules first to close the exploit and freeze incompatible legacy writes. This ordering is safe only with the maintenance window; old cached clients cannot manage roster/bracket with new rules. Confirm no failed release before proceeding.

    firebase deploy --only firestore:rules --project badminton-tournament-nasibpur

After rules confirmed active, reinspect each tournament requiring operations; explicitly review conflicts, counts and exact digest. If clean and authorized, replace placeholder digest and output filename with new private backup outside repo (do not overwrite). Execute one tournament at a time, check exit status, post-verification, and freshly dry-run again. No automatically applied production migration here.

    node scripts/phase10h-migrate.mjs --project badminton-tournament-nasibpur --tournament "%TOURNAMENT_ID%" --dry-run
    set "REVIEWED_DIGEST=REPLACE_WITH_EXACT_REVIEWED_SHA256"
    set "PRIVATE_BACKUP=%USERPROFILE%\phase10h-%TOURNAMENT_ID%-backup.json"
    node scripts/phase10h-migrate.mjs --project badminton-tournament-nasibpur --tournament "%TOURNAMENT_ID%" --apply --maintenance-confirmed --expected-digest "%REVIEWED_DIGEST%" --backup "%PRIVATE_BACKUP%"
    node scripts/phase10h-migrate.mjs --project badminton-tournament-nasibpur --tournament "%TOURNAMENT_ID%" --dry-run
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="

Repeat for all relevant tournaments, refresh token if necessary; check alreadyVerified and no conflicts. Treat any unexpected warning, error, changed digest, missing backup or unverified state as a blocker. Production Hosting only after migration success:

    firebase deploy --only hosting --project badminton-tournament-nasibpur

Confirm deployed rules, Hosting build identity, cached clients refresh and all physical acceptance checks. Preserve previous release and audit trail; don't start Phase 11.

Rollback: If migration fails before commit, transaction should be unapplied; confirm with dry-run. If acknowledgement uncertain, inspect current snapshot (no blind writes). If after commit, prefer forward repair using backup, maintain new secure rules and freeze operations. For Hosting rollback use Firebase Console > Hosting > Release history > previous verified release > Roll back; old frontend will not write new-format guards, so stay in maintenance for roster/bracket until a compatible frontend is available. Do not roll back to pre-10H rules (would re-open P1 and could permit guard corruption/old-client bypass); rule/metadata rollback only as explicitly approved verified recovery in maintenance after checking no intervening mutations, not automatic. Backup includes old metadata for operator recovery; no destructive restore command because replacing metadata without reconstructing current roster could recreate vulnerabilities. Never restore/clear production scoring history or recovery journals. If fully compatible recovery cannot be established, NO-GO and stop.

## 9. Manual acceptance checklist (after approved deployment)

- Correct refreshed build ID and production rules; existing users/devices without recreation; old cached client fails safely, reload updates.
- Legacy clean tournament dry-run/apply/post-verify, no roster/history mutation, IDs unchanged. Inspect conflicts and all actual planned event data before use.
- Admin, Referee and combined role registration without Primary, duplicate/reversed pair, full-capacity and actionable error, user-entered form preservation, approved role boundaries, Viewer/disabled/deleted denial.
- Eligible unreferenced edit/delete/re-register, protected scheduled/live/paused/finished winner update/delete denial, schedule edit/delete, reference release for unrelated team, concurrent operation, proper winner advancement, Undo and re-completion.
- Both 15/21 scoring formats, swap teams, projector, audio, authority handover, offline recovery, historical results, tournament switching/metadata edit, device model and Phase10E safe retirement/deletion. Verify on physical desktop/mobile, all prior 27 acceptance checks as applicable, navigation restrictions and voice behavior. Monitor quota, preserve recovery data.

## 10. Modified files and evidence

Source/rules: firestore.rules; src/firebase/teamRegistration.js; src/firebase/tournamentMatchManagement.js; src/utils/registrationIntegrity.js; src/utils/teamRegistration.js; src/utils/matchManagementTransaction.js; src/utils/tournamentConfiguration.js; src/utils/tournament.js.
New utilities: scripts/phase10h-migrate.mjs, scripts/phase10h-migration-plan.mjs.
Application tests: src/utils/registrationIntegrity.test.js (new), src/utils/finalMatch.test.js, src/utils/phase10bTournamentConfiguration.test.js.
Emulator specs: security-tests/phase10h-integrity.spec.mjs, security-tests/phase10h-migration.spec.mjs (new), security-tests/device.bootstrap.spec.mjs, security-tests/firestore.rules.spec.mjs, security-tests/user.management.spec.mjs, security-tests/phase10f-swap.spec.mjs, security-tests/phase10g-registration.spec.mjs, security-tests/phase10g-tournament.spec.mjs. Additional archived-rules spec: security-tests/phase10h-oldrules-compat.spec.mjs. Current generated stress metrics separately noted below; no unrelated enhancement.
Docs: docs/phase10h-registration-integrity-progress.md, docs/phase10h-registration-integrity-report.md, docs/pre-deployment-regression-progress.md, docs/pre-deployment-regression-report.md, docs/phase10g-operation-restriction-matrix.md.

Final raw isolated logs: private local TEMP/phase10h-20261220. Historical baseline report remains intact. No production operations, commit, push, deployment or dependency changes; feature freeze remains active.

## 11. Final supplemental evidence (21 December 2026)

Four fresh isolated optimized eight-team workloads (seven matches each) passed; each used PHASE8B_OPTIMIZED=true and a separate emulator session. These count as four additional workload executions, not four additional application unit tests.

| Workload | Matches | Effective rallies | Live publish calls | Public callbacks | Largest private state (bytes) | Largest result (bytes) | Result |
|---|---:|---:|---:|---:|---:|---:|---|
| Normal 15 | 7 | 356 | 392 | 394 | 63,623 | 24,569 | PASS |
| Normal 21 | 7 | 488 | 524 | 526 | 85,484 | 33,613 | PASS |
| Maximum 15 | 7 | 861 | 144 | 146 | 134,119 | 51,173 | PASS |
| Maximum 21 | 7 | 1,239 | 172 | 174 | 191,899 | 72,935 | PASS |

Each had eight result saves, one completed-match Undo delete and zero ordinary Standby callbacks. The optimized maximum scenarios exercised coalesced states rather than waiting for acknowledgement after each rally; these are not billing measurements and do not replace the conservative quota forecast. Full 22-match lifecycle passed separately; the earlier pre-remediation combined optimized 16+8 workload timeout remains historical evidence, not a fresh successful rerun. All four workload cases ran to completion here. Prior 20-device stress retained as noted above.

The archived-rules interoperability spec passed 1/1 using the exact pre-10H rules from HEAD 9fe420e00756bd278620e42868c4a18287319355 and the new client. New tournament creation failed atomically (config nonexistent afterward), an arbitrary old marker could not create an integrity proof, and the new registration writer failed without inserting a team. The old client is therefore not a viable fallback for roster/bracket operations under the new rules, nor is new Hosting safe to enable on old rules. No production access was made. This supplemental spec is deliberately opt-in using PHASE10H_OLD_RULES_TEST=true with archived rules in a separate temporary emulator config; never enable it against current or production rules.

Final tally: 592/592 application, 33/33 core rule and integration, 1/1 archived-rule compatibility = 626 distinct passing baseline/new cases (617 original + 9). Four optimized workload variants passed separately. ESLint rerun after supplemental test passed. Git diff checks (working tree, index and HEAD combined) exited 0; only Git line-ending notices. Untracked reports/spec and JSON evidence checked separately for trailing whitespace. HEAD unchanged; no index modifications requested or performed.

Generated workload evidence retained in docs/phase8-metrics: phase8b-modes.json, phase8b-normal15-8.json, phase8b-normal15-8-run.json, phase8b-normal21-8.json, phase8b-normal21-8-run.json, phase8b-max15-8.json, phase8b-max15-8-run.json, phase8b-max21-8.json and phase8b-max21-8-run.json. These are test evidence, not source changes.

**Final recommendation: CONDITIONAL GO for review of the corrected candidate, NOT authorization for deployment.** Actual production migration inspection, clean reviewed manifests and explicit authorization for migration/maintenance remain prerequisites. Accept or resolve the Unicode compatibility constraint, fresh dependency audit or explicit risk exception, and quota contingency before approval. Complete physical acceptance on the approved deployed release. If any migration conflict or critical unresolved risk persists, NO-GO. Do not deploy, commit, push or start Phase 11 automatically.

## 12. Simplified fresh-tournament release (supersedes legacy-only migration prerequisite)

Owner decision: use new tournament IDs for both January events, leave existing test tournaments inactive and untouched. Preserve Firebase project `badminton-tournament-nasibpur`, `https://badminton-tournament-nasibpur.web.app`, Authentication accounts, approvals/roles, devices/nicknames, authority/audio and local recovery safeguards. Neither rules publication nor Hosting deploy replaces or clears Firestore or Authentication data. The previous migration tooling is unchanged, optional only for a later explicitly authorized need to edit legacy rosters or schedules. No gcloud, migration IAM credentials, migration read/write/backup operation or Firestore deletion is required for fresh tournament creation.

| Requirement | Code evidence and observed result |
|---|---|
| New integrity metadata | `src/utils/tournament.js:createTournament` calls `src/utils/tournamentConfiguration.js:createTournamentConfiguration` in a transaction, writing the new config with `configurationSafetyVersion:1`, `registrationIntegrityVersion:1` and `rosterIntegrity/verified {version:1}`. Emulator: old rules deny atomic creation; current rules allow both new configurations and exact proof. Existing ID cannot be reused. |
| Registration without migration/Primary | `src/firebase/teamRegistration.js:saveRegisteredTeam`, `src/utils/registrationIntegrity.js:checkedRoster,registrationStep` and rules at `tournaments/{t}/teams`, `teamRegistration/revision`. Missing revision is valid for genuinely verified empty roster only; first registration creates count/pairs guard. Admin-only and Referee-only non-Primary registered all 16+8 teams (48 embedded names). Reversed duplicate and capacity denied independently; registration count and pair cardinality verified per tournament. |
| Schedule integrity | `src/firebase/tournamentMatchManagement.js`, `src/utils/matchManagementTransaction.js`, `matchIntegrityStep`, rules at `tournamentMatches`, `matchManagement/revision`, `matchSlots/final`. Missing guard on verified empty schedule valid until first mutation, guard captures participant reference map; Final slot created when applicable, not by config creation. First-round PQF1/QF1 succeed. Properly shaped direct scheduled team deletion and live participant substitution are denied. Loaded finished participant deletion blocked by application. Existing lifecycle/reference/Final coverage remains in the 626 baseline. |
| Existing users/devices | Same fixture Auth UIDs, role/approval data and all device docs unchanged across old-to-new rule replacement, `src/utils/deviceRegistration.js:registerApprovedDevice` reinitialization preserved existing IDs, ownership, nicknames and modes. No Auth delete, sign-up requirement or appUsers/device reset. |
| Switch from legacy | `src/utils/tournament.js:setActiveTournament`, `src/utils/tournamentSwitchValidation.js:getTournamentSwitchBlockReason,switchResultMatches`, rules `switchGameSafe`, `switchResultSafe`, `switchAuthorityStable`. Outgoing canonical live state (legacy pointer fallback) and Primary confirmation checked; no legacy proof requirement just to leave a tournament. Paused match and direct unsafe pointer write denied; resumed and completed, switch refused until canonical result acknowledged. Simulated local-recovery callback blocked switch until safe. Old audio revoked in both private/public state on successful switch. No bypass or migration. |
| Legacy restrictions/isolation | Version/proof `integrityEnabled` and linked guard rules reject old roster/bracket mutation even while legacy active; no forged proof via direct client. Legacy reads and permitted scoring/result operations remain available, not blanket read-only. Legacy 4-team roster, two schedule records, guard revisions and two results all remain intact after fresh operations. Scope-specific IDs and repeated A/B pair registrations tested; no effect across tournaments. |
| Authority, audio and recovery | Existing Primary assigned to each fresh scope using transaction matching AdminPanel; fresh epoch, mandatory Pull and explicit confirmation. Pre-confirmation publish and switch denied. Actual sync/result adapters and scoring engine used; private state token and public Projector projection verified with acknowledged writes; audio assigned per match; winner/rally history and result summary verified. Switch Outdoor -> Indoor -> Outdoor returned correct completed state with fresh epoch and Pull; clean local journal state preserved in the diagnostic. |

**Targeted evidence:** `docs/phase10h-fresh-tournament-verification.mjs`, invoked through `firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node docs/phase10h-fresh-tournament-verification.mjs"`, exit 0. It uses archived pre-10H rules from commit `9fe420e00756bd278620e42868c4a18287319355`, writes only isolated demo fixtures, then hot-loads current rules without reset, using actual app adapters/SDK. Expected negative permission-denied messages include legacy forged/old-guard mutations, unsafe direct switch, protected participant deletion/substitution. PASS groups: legacy transition; fresh 16 teams, PQF1 result; fresh 8 teams, QF1 result; return to Outdoor with all prior records preserved. The first diagnostic drafts encountered a consumed response body and an over-specific expected error message; only the diagnostic was fixed, no runtime changes. Final full targeted execution passed. This is a separate supplemental scenario, not a replacement or repeated full 626-test suite. It is not physical UI/voice testing: device registration is an adapter call, assignment fixture mirrors the transaction, and local-recovery callback failure/journal storage are simulated. Actual production state remains unverified, as do inaccessible offline recovery journals. No new production data or operations occurred.

**Artifact evidence:** initial worktree clean, HEAD `b5fac7769d30ae8b7d766d876d54a59ce15097af` (Phase 10H commit after the earlier validated manifest's parent HEAD); local `npm run verify:production` passed, unchanged `0.9.0` / `9c4ce3ae-ac48-4734-8c60-bfd177d08274` and all five artifact/rules/lock hashes from checklist section 1. `npm run lint`, diagnostic Node syntax check and `git diff HEAD --check` passed; untracked diagnostic has no trailing whitespace. No rebuild, full suite rerun, dependency, rules, application, scoring or integration baseline modification. Only new diagnostic and documentation changed. Prior 626 passing baseline retained.

**Limitations and fallback:** active legacy scopes can still block transition due to live/paused/prepared ongoing scoring, pending sync or results, unresolved local/recorded recovery, unconfirmed authority/Pull or a missing/inconsistent canonical result. A legacy marker/proof absence alone does not prevent departure. Finish/acknowledge/recover through supported workflows before switching; do not force the pointer, clear local journals or remove device/account/authority documents. If actual state cannot safely be reconciled, hold release/activation for case-specific investigation and separate approval; no destructive blanket procedure. No existing test data must be removed according to validation; keep all old collections/documents intact. If an incompatible record is actually discovered, identify its exact scope and dependency before proposing any separately approved repair. Old cached clients are denied incompatible roster/bracket writes but can still perform independently authorized paths; require quiescence, rules propagation then Hosting and safe refresh. Never roll back vulnerable rules routinely. No automatic merge/rename of names or tournament history. No additional quota: fresh proof and lazy guard operations already included in the approved forecast, zero migration usage; retained legacy storage remains, historical reads are billed if performed. Spark four-device/default 15-point contingency and dependency exception unchanged.

**Final recommendation: CONDITIONAL GO for fresh tournament deployment preparation**, not authority to deploy. Rules first + Hosting second + safe fresh creation/activation + physical-device acceptance is sufficient if the actual maintenance, active legacy safety, Firebase deployment permissions, quota and artifact checks pass. The simplified procedure is in the final release checklist. Keep prior legacy migration runbook only for future separately approved legacy management. No production changes, commit, push, dependency changes or Phase 11.
