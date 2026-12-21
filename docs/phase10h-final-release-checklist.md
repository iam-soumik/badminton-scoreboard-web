# Phase 10H final release preparation — 21 December 2026 (IST)

**CONDITIONAL GO for candidate review, not permission to deploy or migrate.** Feature freeze remains active. No production project, documents, authentication accounts, rules or Hosting were accessed or changed during this preparation. All commands below that contact production are instructions for an authorized operator, not executed commands.

## Owner decision update — 21 December 2026

The owner reviewed this report and approved the following, limited to the upcoming January tournaments:

- Keep Firebase 12.9.0 and the Phase 10A temporary exception for the four previously assessed high-severity dependency findings, with post-tournament review on 9 January 2027.
- Both fresh audit commands were completed on the owner's connected workstation. The owner reports the same four previously assessed high-severity findings and no new vulnerabilities. Thus the previous audit-network blocker is closed on the basis of the owner's report; the connected audit JSON/logs were not supplied or independently rerun in this environment. Keep the unchanged lockfile and retain the local audit evidence privately.
- Accept the documented Unicode name restriction. Do not silently change existing records; report affected team IDs and block migration on conflicts.
- Retain Spark, default 15-point format, the optimized four-device configuration and the documented quota contingency.
- Preserve the validated 626-test baseline and exact existing production artifact, build ID 9c4ce3ae-ac48-4734-8c60-bfd177d08274.

**Current gate: simplified fresh-tournament release preparation (owner decision, 21 December 2026).** Existing tournament records are test data and need not be migrated or deleted. Preserve the project, Hosting URL, Firebase Authentication, approvals/roles, devices/nicknames and recovery safeguards. The fresh-tournament runbook below supersedes the legacy migration gates and commands in sections B/D and associated older references. No production command, deletion, migration or deployment was executed. Production state/authorization remains unverified.

## Latest operator runbook - fresh tournaments only

Use the existing Firebase CLI, not Google Cloud CLI. No trusted migration IAM token, migration utility, legacy dry-run, migration backup or paid service is necessary for creating new tournaments; the prior migration procedure remains available only if the owner separately decides to resume legacy roster/bracket operations. Leaving legacy documents untouched is safer than deleting them. The owner has explicitly abandoned test-tournament preservation; no backup is a migration prerequisite on this path because there is no migration or deletion. An optional separately authorized backup is still possible. Existing user/device data and any recovery journal are **not** disposable.

### 1. Local-only preflight (safe now)

In Windows CMD, run each command separately; stop on errors or hash mismatch.

    cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
    git rev-parse HEAD
    git status --short
    git diff HEAD --check
    type .firebaserc
    type dist\version.json
    certutil -hashfile firestore.rules SHA256
    certutil -hashfile package-lock.json SHA256
    certutil -hashfile dist\version.json SHA256
    certutil -hashfile dist\assets\index-DbSoskPe.js SHA256
    certutil -hashfile dist\assets\index-BXUgrr-u.css SHA256
    set "VITE_USE_FIREBASE_EMULATOR=false"
    set "VITE_USE_FIREBASE_TEST_EMULATOR=false"
    set "FIRESTORE_EMULATOR_HOST="
    set "FIREBASE_AUTH_EMULATOR_HOST="
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    npm run verify:production
    set "FIREBASE_CLI=%APPDATA%\npm\firebase.cmd"
    if not exist "%FIREBASE_CLI%" where firebase
    call "%FIREBASE_CLI%" --version

Current observed HEAD is `b5fac7769d30ae8b7d766d876d54a59ce15097af` (the intervening Phase 10H commit, parent `9fe420e00756bd278620e42868c4a18287319355`). The retained manifest reports that parent and dirty=true, as expected for the validated pre-commit artifact. Rules, lockfile, manifest, JS and CSS match the approved hashes in section 1; verify:production passed again. Build ID `9c4ce3ae-ac48-4734-8c60-bfd177d08274`, version `0.9.0`. No rebuild or full regression rerun required for documentation/supplemental diagnostic alone. If Firebase CLI is installed elsewhere, set FIREBASE_CLI to its verified absolute .cmd path before calling; no need to install gcloud.

### 2. Maintenance and deployment prerequisites (STOP until explicit approval)

Agree a maintenance window; ensure all devices/users are quiescent. Check the currently active legacy tournament, Primary and any previously used/inaccessible Primary with the supported app workflows: no live or paused match, unacknowledged score, result save/delete, recovery or incomplete handover/Pull. A finished loaded match must have the exact acknowledged canonical result. If necessary, finish/resume it and synchronize/persist using existing recovery controls before switching. Do not unassign/force authority as a shortcut, clear browser data, or delete legacy documents. Resolve uncertainty before deployment and activation. Old data being test data does not grant permission to discard unresolved recovery. No server-side check can prove every offline browser journal empty.

Use the existing authorized Firebase deployment account (permission to deploy Rules and Hosting to the existing project). The next commands contact production; not executed during this preparation.

    set "PROJECT=badminton-tournament-nasibpur"
    call "%FIREBASE_CLI%" login
    call "%FIREBASE_CLI%" projects:list

Verify exact project ID and same existing Hosting site `https://badminton-tournament-nasibpur.web.app`; review current releases in Firebase Console, and retain previous known Hosting release identity for contingency. If access/project/release/source differs, stop; do not create a new Firebase project or grant migration credentials. Check available Spark quota.

### 3. Rules first, Hosting second (deployment approval required)

    call "%FIREBASE_CLI%" deploy --only firestore:rules --project "%PROJECT%"

Confirm successful exit and active rules in the Console. Keep maintenance during propagation (allow up to 10 minutes for existing listeners). Do not use the old client for roster/bracket operations. The old frontend cannot write the new integrity metadata; it may still read authorized history or perform separately authorized scoring, and could create an unverified legacy config, so the new rules are not a global maintenance lock. No migration step is needed.

    npm run verify:production
    call "%FIREBASE_CLI%" deploy --only hosting --project "%PROJECT%"
    curl.exe --fail --silent --show-error "https://badminton-tournament-nasibpur.web.app/version.json"

Confirm Hosting release and exact approved build ID/version/project in the manifest. Require all operator devices to accept/reload the updated app safely without clearing local storage/IndexedDB, device IDs or recovery data. Verify each device's existing account role, nickname and permissions. Both rules and Hosting are necessary; new client on old rules cannot create the proof atomically.

### 4. Fresh data operations (authorized Admin/Referee UI only, after deployment)

1. Create two NEW tournament configurations with distinct IDs: Outdoor (16 teams, PREQF, 15 points) and Indoor (8 teams, QF, 15 points). Do not edit/reuse the old IDs. The app writes the version marker and immutable proof together; first registration and first scheduled match initialize the respective guard. No console document edits are necessary.
2. Make the selected new tournament Active using the supported UI. Confirm previous active tournament safety checks, result acknowledgement and local recovery. The old active pointer can change without migrating its tournament if these checks pass; its old audio assignment is revoked atomically. If blocked, follow the specific verified reason, not a forced pointer write. If a legacy result/authority/recovery cannot be safely reconciled, pause and seek a separate review. Never delete the pointer or live/current to bypass the check.
3. Assign/reassign the existing authorized Primary for the newly active tournament. Complete an explicit server Pull and confirmation of the correct tournament (empty state initially). Assign audio to the intended device for each match; check Projector state. No device recreation or account reapproval needed if existing accounts/devices remain eligible.
4. Register players/teams with the existing Admin/Referee workflow, schedule and verify participants/rounds, and perform scoring and result acknowledgement. Use a separately authorized, short fresh rehearsal tournament for write-heavy smoke testing rather than polluting January brackets. Do not automatically delete rehearsal data.
5. After all scoring, results, recovery and authority safeguards pass, switch to the other fresh tournament and verify isolation, new authority/Pull and independent registration/schedule. Preserve all former test records inactive. Run the consolidated physical-device acceptance (section F, omit the legacy migration case, add fresh/legacy switch and registration checks) and record operator sign-off before event use.

### 5. Stop/rollback procedures

- Before rules: stop; current production remains unchanged. After rules but before Hosting: leave secure rules in force and stay in maintenance; no destructive rollback or metadata repairs. If deployment acknowledgement is ambiguous, inspect the active Console release before retry.
- If Hosting fails or smoke tests fail, stop operations and inspect release/manifest and safe local state. With separate approval use Firebase Console > Hosting > Release history > previous verified release > Roll back, or redeploy the verified compatible artifact. Old frontend cannot manage new-format/legacy roster and bracket under corrected rules; remain in maintenance until compatible. Never routinely restore vulnerable pre-10H rules.
- If creation/registration/activation fails, reread and verify actual result before retry; do not create duplicate tournaments or overwrite proofs/guards. Keep all already-created documents inactive if appropriate. An uncertain scoring acknowledgement/recovery is handled by existing supported workflows, not document deletion.
- The actual production safety state has not been inspected; no specific collection/document removal is necessary based on local validation. If an actual incompatible legacy state blocks activation and supported recovery cannot resolve it, return for case-specific review and explicit approval; no generic deletion instruction is safe. No production data removal is authorized by this checklist.

## Fresh-tournament validation result - PASS (21 December 2026)

Supplemental isolated diagnostic `docs/phase10h-fresh-tournament-verification.mjs` exited 0, using actual pre-10H rules from the archived parent commit followed by a hot-load of the exact current rules on the **same** demo emulator. Four existing approved role/device fixtures, a legacy four-team roster, two scheduled matches and one completed result were created under the old rules. The second match was paused with audio assigned at rule replacement. Both account and device snapshots were preserved by rule publication; device reinitialization retained IDs, nicknames, ownership and modes. Legacy roster/bracket mutations via the app and direct old guard protocol, as well as forged proof creation, were rejected. The paused match was resumed, finished and acknowledged using the existing scoring/result path. Switch was blocked while paused, before the result acknowledgement and by simulated local-recovery failure; afterwards it succeeded and revoked old audio in both projections. No migration or deletion.

Fresh configurations for 16 and 8 teams automatically got the immutable proof; lazy guard absence before first mutation was checked. Admin-only and Referee-only clients registered all 24 teams (48 embedded player names), including overlapping IDs/pairs across the two scopes, without Primary authority. Reversed duplicates, over-capacity registration, scheduled participant deletion and live substitution were rejected; guard counts/pairs and match references matched the actual records. Each fresh tournament had a scheduled first-round match, existing-device Primary assignment, blocked pre-confirmation write and switch, mandatory Pull, acknowledged scoring and Projector public projection, audio assignment and permanent result with matching winner/rally history and public summary. Switching Outdoor -> Indoor -> Outdoor returned the correct finished Outdoor state under a new epoch. Both fresh and both legacy results, legacy roster/guards/matches, accounts, nicknames and clean recovery records remained intact. No application source, rule or dependency change; no new continuous operation or scoring-time cost. The migration overhead in section 6 is now zero on this release path; existing event forecasts/reserve still apply. Legacy history occupies existing storage, and reading historical records can still consume quota.

This is one supplemental end-to-end diagnostic, not a rerun or replacement of the previously validated 626 tests. The fixture calls actual Firebase SDK/application data adapters and rules; Primary assignment mirrors the AdminPanel transaction, not the React click handler; the recovery callback failure and in-memory durable journal are simulated, not verification of physical IndexedDB/offline devices. The actual production active pointer, records, authorization, old cached clients and physical-device state are not inspected. Legacy scopes are not globally read-only: permitted reads/scoring remain subject to unchanged rules; registration/bracket integrity writes are blocked until separately migrated. Legacy records need not be deleted and do not interfere with fresh IDs in the tested lifecycle.

Reproduce locally (isolated demo only):

    firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node docs/phase10h-fresh-tournament-verification.mjs"

Expected final PASS messages for legacy transition, fresh 16 teams, fresh 8 teams and returned Outdoor, exit 0. Expected negative tests emit permission-denied diagnostics. Never run this script with a production project; it requires local Auth/Firestore and hot-loads emulator rules only.

**CONDITIONAL GO for the simplified fresh-tournament release**: legacy migration and gcloud are no longer prerequisites. Actual maintenance/authority/recovery checks, existing Firebase CLI production permissions/project and release verification, separate deployment approval, Spark headroom and post-deployment physical acceptance remain required. No production commands have been executed.

## 1. Evidence and prerequisites (original release-preparation evidence)

- Repository: `D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web`. HEAD `9fe420e00756bd278620e42868c4a18287319355`. At start, all 36 expected Phase 10H file changes were staged; unstaged diff and untracked list were empty. Inspected full staged diff and application/rule/migration changes. No application source, rule, package, existing migration tool or baseline test changed in this release-preparation pass. Preserve staged changes; do not reset, clean, commit or push automatically.
- Earlier accepted local artifact: `0.9.0`, `9c4ce3ae-ac48-4734-8c60-bfd177d08274`, dirty build with above HEAD, built 20 December 2026 4:46:08 PM IST. `npm run verify:production` passed again. Existing dist retained. A normal in-memory comparison initially differed in minified identifier names; rebuilding write:false with the **exact original manifest** in the define (not changing files) matched JS and CSS byte-for-byte. The random build identity changes minifier output; simply replacing ID/time afterward was insufficient. 176 modules transformed, 172 chunk module entries; no rendered gRPC/protobuf/Firestore compat paths, two WebChannel entries. No production topology claim.
- SHA-256 hashes to compare before release (case-insensitive):

  | File | SHA-256 |
  |---|---|
  | dist/version.json | 4a47c15a74bc9f8f47bd36076cf4a6821a5b697834200c9b2a333971b492ee3b |
  | dist/assets/index-DbSoskPe.js | 9a33ab48e27d50a5158d1ff77d4f2346e0a6d0191a31337f806495ecf80b49f5 |
  | dist/assets/index-BXUgrr-u.css | 16343ed2b1583d7c37e2540d4726f4fdaeaae62d0ef9eff2ffb90b9cf3ea990b |
  | firestore.rules | 417dcacdacacb8ac2d4aed8d8028e0f1d4009872161574e94d5e56956cb7e538 |
  | package-lock.json | dbb93d62c4e945c389d1fd7057faef41013a477ddc5b3f2e4439d66acaf8716b |

- 626/626 previously passed (592 application + 33 core security/integration + 1 archived-rule compatibility); four supplemental stress workloads passed. No need to rerun entire suite on documentation/operator-only changes. New isolated name and read-only backup diagnostic passed on 21 December, separate from baseline. Lint of new diagnostics and Git diff checks pass. Prior combined 16+8 optimized timeout remains historical; full 22-match lifecycle passed. Physical acceptance pending release.
- Both actual commands `npm audit --omit=dev` and `npm audit` retried with a writable TEMP cache and bounded network retries; both exit 1 (registry.npmjs.org advisory bulk endpoint unreachable). This describes the earlier agent-side network failure; superseded as an audit gate by the owner-reported connected results above. Exact lock hash above matches Phase 10A; installed Firebase 12.9.0, Firestore 4.11.0, grpc-js 1.9.16, proto-loader 0.7.15, protobufjs 7.6.6, Vite 7.3.8, Rollup 4.71.0. Existing owner-approved exception is limited to four high package entries from two server-specific gRPC advisories (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4); review by 9 January 2027. Not a waiver of unknown new findings. Connected audit comparison has now been reported complete by the owner. Confirm the actual production Hosting architecture remains static/no affected backend as part of authorized inspection; escalate any genuinely new finding. Do not run an audit fix or change dependencies.
- Current shell Node 24.12.0/npm 11.6.2/Git 2.52.0. Firebase CLI available to PowerShell and `%APPDATA%\npm\firebase.cmd` exists; `where.exe firebase` did not resolve on current PATH. Google Cloud CLI `gcloud` not found in current shell. **Install/verify Google Cloud CLI independently or use an already installed authorized operator workstation**; do not add an application dependency. No credential or IAM access verified here. No IAM grants performed.

## 2. Name compatibility — actual emulator results

The approved Referee-only account, without Primary authority, registered each accepted example through the actual application transaction with a different synthetic partner. Server readback confirmed exact display spelling. Different partners intentionally avoid conflating single-name acceptance with duplicate-pair rejection. Both direct raw guard requests for the rejected example failed (one with JS uppercase keys, another with ASCII-only uppercase keys).

| Player name | Application | Firestore |
|---|---|---|
| Soumik Maity | Accepted | Persisted unchanged |
| soumik maity | Accepted | Persisted unchanged |
| SOUMIK MAITY | Accepted | Persisted unchanged |
| সৌমিক মাইতি | Accepted | Persisted unchanged |
| অভিজিৎ দাস | Accepted | Persisted unchanged |
| Sk. Rahim | Accepted | Persisted unchanged |
| Md. Arif Hossain | Accepted | Persisted unchanged |
| D'Souza | Accepted | Persisted unchanged |
| Jean-Paul | Accepted | Persisted unchanged |
| José | Rejected | Denied |
| JosÉ | Accepted | Persisted unchanged |
| JOSÉ | Accepted | Persisted unchanged |
| Jose | Accepted | Persisted unchanged |
| D’Souza | Accepted | Persisted unchanged |
| Jean Paul | Accepted | Persisted unchanged |
| Md.  Arif Hossain | Accepted | Persisted unchanged |

Policy remains trim outer whitespace, then ECMAScript uppercase, comparing the **unordered two-name pair** within one tournament. Exact pair and reversed order, including English case variants, directly rejected by the server and application. Duplicate uppercase accented pairs similarly rejected. Same name with a different teammate remains permitted. Both players must have different normalized names; padded inputs trim in form, direct boundary whitespace rejected by rules. With the same teammate, Jose vs JosÉ, straight vs curly apostrophe, hyphen vs space, and one vs two internal spaces were all separately accepted: existing policy does not fold accents, punctuation, internal whitespace or Unicode canonical composition. This is not a standalone player identity database. The prior rule-compatible restrictions are not relaxed.

Name length in browser is 1–100 JS code units after trim. Non-ASCII codepoints whose ECMAScript uppercase mapping changes (e.g. é, è, ñ, ö, ü, ß, many lowercase Greek/Cyrillic letters and certain ligatures) are unsupported in player names, because Firestore Rules uppercase maps only ASCII reliably. Full generated ranges are in `registrationPlayerName` in firestore.rules; compatible uppercase accented and uncased scripts such as Bengali remain allowed. Interior line breaks are not a supported ordinary single-line registration form value and the server regex does not accept ordinary embedded LF. This is not a general guarantee for all scripts or Unicode-version differences. The previous test enumerated current Node Unicode16 mappings. The owner has accepted this restriction for the January events, conditional on identifying affected existing records and not modifying them silently; do not weaken duplicate integrity to work around it. Do not rename existing records: planner reports affected team IDs and blocks migration. A new name's verified spelling may be chosen explicitly by its registrant; not automatic transliteration.

Reproduce locally only (requires cached emulator and test Firebase CLI):

    call "%APPDATA%\npm\firebase.cmd" emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node docs/phase10h-release-verification.mjs"

The supplemental diagnostic also verified the separate pre-rules backup's snapshot SHA-256 exactly matches the migration dry-run digest, private raw record export and exclusive filename behaviour, with unchanged digest after both reads. No new baseline app test or runtime path.

## 3. Migration safety and scope (legacy-only reference; not required for fresh tournaments)

The existing migration tool's default and explicit `--dry-run` modes call beginTransaction(readOnly), batchGet, runQuery (four scoped collections), rollback, and return a report. It cannot reach commit unless `--apply` is provided. `--dry-run --apply` is an error. POST used for transaction queries is not a document mutation. Server checks in tests found no marker after dry-run, and current supplemental before/after digest (including update times) matched. Use a read-only IAM principal as independent enforcement; neither tool obtains IAM privileges from an application's Admin account.

The existing CLI creates a **second, atomic-apply backup** only after verifying a fresh transaction digest, immediately before commit. Passing `--backup` to dry-run does NOT create a backup. To meet the earlier pre-rules backup gate, added operator-only `docs/phase10h-readonly-backup.mjs`. It has an allowlist of only read-only beginTransaction/batchGet/runQuery/rollback operations, explicit project/loopback-demo restrictions, no commit/patch/delete API, a new file outside repository (exclusive creation), raw Firestore typed records, counts and matching SHA-256. No app dependency or paid export facility. Both tools use the same scoped snapshot layout, verified with emulator. The backup is not whole-project backup, Firestore managed export, restoration utility, nor device journal export. Use a private, access-restricted local folder on an encrypted drive; mode 0600 alone does not establish Windows ACL isolation. Review/match backup digest, retain original and apply-time backup; do not copy to Git, shared folders or chat.

| Preserved item | What migration actually writes / verifies |
|---|---|
| Tournament, player/team IDs | Config masked update of registrationIntegrityVersion only; raw scoped teams and names never written. Players are embedded name strings, not standalone player documents. |
| Scheduled matches, completed matches, results and Match History | No schedule/result/summary writes or deletes; references rebuilt from exact IDs; canonical participants, winner/game counts, scoped result/summary consistency checked. Missing summary warning; not repaired automatically. |
| Winner advancement | No rewrite of bracket IDs, winners, or historical data. Guard references rebuilt; existing scoring/advancement code unchanged. Not a proof that all historic round progression or rallies were correct. |
| Active selection | Active pointer read, not written. |
| Users, devices, authority and audio | No writes to appUsers, devices, live/current, livePublic/current, Auth or audio assignments. No device/account recreation. |
| Recovery safeguards | Recorded live/paused/pending/etc. checked. Loaded finished state requires matching result. Migration does not read every device or local IndexedDB journal; cannot certify a clean authority handover/offline device. Operator must verify these independently including inaccessible former Primary. Stop on uncertainty; do not clear journals or force authority. |

The only allowed migration writes are config marker and verification proof, registration count and unordered-pair metadata if relevant, match-reference metadata if relevant, and a missing unambiguous Final slot if necessary (2–5 writes total). All preconditions/updates are one transaction, existing revisions retained, post-verify uses a separate read-only transaction. The tool is scoped to exact tournament document ID and default database; it never silently migrates all tournaments.

Report `conflicts` (exit 2) includes capacity exceeded, duplicate pair and both team IDs, unsupported or invalid name/roster team ID, missing/duplicate participants including unresolved byes, noncanonical/duplicate match slot, invalid guard/marker, orphan or inconsistent result/winner/summary, conflicting Final reservation, recorded unresolved game/synchronization/recovery. `warnings` (e.g. missing summary) require documented operator review. Empty writes means no automatic correction. Unknown/ambiguous historical identities or unscoped legacy collections require separate inspection. No delete, merge, rename, correction or arbitrary winner substitution. A dry-run clean snapshot is not proof of clean offline journals, all historical names, or current cloud IAM state.

## 4. Original legacy migration operator commands/checklist (Windows CMD, not PowerShell)

Historical migration path, retained for separate approval only; use the latest fresh-tournament runbook above for the January release instead. Sections B and D are not prerequisites for fresh deployment.

Run each stage in order, not all as a single batch. Inspect exit status and actual output at **every** line; stop on nonzero result, unexpected project, mismatch, warning requiring review, or missing prerequisite. In batch files replace interactive for-loop %T by %%T. Never print the token, run a bare `set FIRESTORE_MIGRATION_ACCESS_TOKEN`, save it in files or paste it into chat. Clear it after each stage. These commands are illustrative exact local invocations with placeholders for the authorized account, real tournament ID, unique run tag and reviewed digest. Do not run against production until corresponding explicit permission.

### A. Safe immediately: local release preparation

    cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
    git rev-parse --show-toplevel
    git rev-parse HEAD
    git status --short
    git diff --stat
    git diff --cached
    git ls-files --others --exclude-standard
    git diff HEAD --check
    type .firebaserc
    type dist\version.json
    certutil -hashfile firestore.rules SHA256
    certutil -hashfile package-lock.json SHA256
    certutil -hashfile dist\version.json SHA256
    certutil -hashfile dist\assets\index-DbSoskPe.js SHA256
    certutil -hashfile dist\assets\index-BXUgrr-u.css SHA256
    set "VITE_USE_FIREBASE_EMULATOR=false"
    set "VITE_USE_FIREBASE_TEST_EMULATOR=false"
    set "FIRESTORE_EMULATOR_HOST="
    set "FIREBASE_AUTH_EMULATOR_HOST="
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    npm run verify:production
    where gcloud
    set "FIREBASE_CLI=%APPDATA%\npm\firebase.cmd"
    if not exist "%FIREBASE_CLI%" where firebase
    call "%FIREBASE_CLI%" --version

If installed elsewhere, set FIREBASE_CLI to verified absolute cmd executable path; if missing, stop and arrange installation independently. If gcloud missing, install official Google Cloud CLI on authorized workstation; no SDK/service credentials in app. Both connected npm audits are owner-reported complete on the unchanged candidate; retain their local evidence, do not repeat unnecessarily. Retain exact artifact instead of rebuilding; if genuine source/artifact change occurs, generate new build, verify, retest impacted scope before approval. No automatic repeated full suite. No deployment.

### B. Read-only production inspection - operator instructions (no production writes authorized)

Use Windows **Command Prompt (cmd.exe)** interactively, not PowerShell. Run one step at a time. The commands are for the owner to execute on the authorized workstation; they were not executed against production here. Stop before any write, apply, rules or Hosting command. Do not paste credentials or unredacted private backups into chat.

#### B1. Check/install Google Cloud CLI (local preparation)

    where gcloud
    gcloud --version

Expected: an actual gcloud.cmd/executable path, then Google Cloud SDK and component version information. If either is not recognized, install the official Google Cloud CLI independently of this repository. From CMD, download the installer from Google's official distribution URL:

    curl.exe --fail --location --show-error --output "%TEMP%\GoogleCloudSDKInstaller.exe" "https://dl.google.com/dl/cloudsdk/channels/rapid/GoogleCloudSDKInstaller.exe"
    echo %ERRORLEVEL%

Expected exit 0 and installer file in TEMP. Before running it, verify Windows file Properties > Digital Signatures shows a valid Google LLC signature. Only if valid:

    start "" /wait "%TEMP%\GoogleCloudSDKInstaller.exe"

Follow the trusted installer prompts, including bundled Python if needed and PATH setup. Do not add npm packages or alter application files. Decline automatic cloud project initialization if offered. Close/reopen CMD and rerun where gcloud and gcloud --version; if not on PATH, open the installed Google Cloud CLI shell or correct local PATH and verify. Installation is optional if already present. Official installer reference: https://docs.cloud.google.com/sdk/docs/install-sdk/

#### B2. Prepare repository, intended project, and private storage

    cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
    git rev-parse HEAD
    type .firebaserc
    type dist\version.json
    set "PROJECT=badminton-tournament-nasibpur"
    set "PRIVATE_DIR=%LOCALAPPDATA%\Phase10H-Private-Release"
    if not exist "%PRIVATE_DIR%\." mkdir "%PRIVATE_DIR%"
    icacls "%PRIVATE_DIR%"
    set "FIRESTORE_EMULATOR_HOST="
    set "FIREBASE_AUTH_EMULATOR_HOST="
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="

Expected HEAD and artifact identities/hashes above and exact Firebase project ID in .firebaserc and manifest. No build or full regression repeat. mkdir creates local storage only; icacls prints ACLs. Ensure the directory is private, access-restricted to the authorized operator(s), on an encrypted drive and outside the repo, without cloud sync/share. If ACLs or privacy are uncertain, stop and use an approved private location instead. Do not rely just on the backup script's mode 0600 on Windows.

#### B3. Authenticate a pre-authorized read-only IAM principal

Use a trusted operator principal with only read permissions, e.g. roles/datastore.viewer without additive write roles, or custom equivalent datastore.databases.get, datastore.entities.get, datastore.entities.list plus project/database metadata permissions for verification. Begin/rollback require datastore.databases.get. Firebase in-app Admin and IAM are different. IAM bypasses client rules. Do not assume that the project's Owner account is read-only; if no suitable existing principal is available, stop and arrange separate approval for IAM configuration with the administrator. Do not grant roles/create service account keys in this procedure.

Optionally isolate named local gcloud configuration; list existing ones first, create only if phase10h-inspection does not exist, otherwise activate the reviewed dedicated one:

    gcloud config configurations list
    gcloud config configurations create phase10h-inspection

For an already existing reviewed configuration, use gcloud config configurations activate phase10h-inspection instead of create. These are local CLI settings, not Firebase resource writes. Use a new dedicated CMD, review config for account/impersonation overrides and do not use an unintended credential.

    set "INSPECTION_ACCOUNT=REPLACE_WITH_EXISTING_AUTHORIZED_READ_ONLY_GOOGLE_ACCOUNT"
    gcloud auth login "%INSPECTION_ACCOUNT%"
    gcloud auth list --filter=status:ACTIVE --format="value(account)"
    gcloud config list
    gcloud projects describe "%PROJECT%" --account="%INSPECTION_ACCOUNT%" --format="value(projectId)"
    gcloud config set project "%PROJECT%"
    gcloud config get-value project
    gcloud firestore databases describe --project "%PROJECT%" --database="(default)" --account="%INSPECTION_ACCOUNT%"

Expected browser OAuth sign-in/consent and active account exactly matching INSPECTION_ACCOUNT, no impersonation or credential override; project describe and local default both identify badminton-tournament-nasibpur. Database describe returns projects/badminton-tournament-nasibpur/databases/(default), Native Firestore type FIRESTORE_NATIVE. Do not create a database, enable billing or APIs, or change project IAM to fix an error. If denied, wrong identity/project/type, or API disabled, stop. Project/database describe requests are read-only; config set changes only local CLI configuration. Explicit project and account flags prevent accidental default selection. Authorized operator should also confirm live Hosting/rules release history and actual usage in Console; no deployment.

    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    for /f "delims=" %T in ('gcloud auth print-access-token "%INSPECTION_ACCOUNT%"') do @set "FIRESTORE_MIGRATION_ACCESS_TOKEN=%T"
    if defined FIRESTORE_MIGRATION_ACCESS_TOKEN (echo Access token is set) else (echo STOP: no access token)

Expected only "Access token is set", never the token itself. Short-lived OAuth token is held in current CMD environment, read only by the two Node tools. Never type it, echo it, save it in an env file or send it to another person. For a .cmd batch file the interactive loop %T would be %%T; this runbook is interactive CMD. Refresh by repeating this block if token expires. 401/403, unexpected endpoint, permission/service-usage failures: stop and verify account with operator; do not broaden privileges, substitute emulator owner or modify scripts to bypass. Clear the variable when finished; this does not revoke locally cached gcloud login credentials.

#### B4. Select exact tournament and verify operational safety

Obtain exact tournament **document ID** (not display title or bracket name) under tournaments in the correct authorized Firebase Console. Inspect outdoor and indoor separately; do not assume their IDs. Use the exact ID and a unique local run tag for the first tournament. Repeat for second with a new tag; use a fresh token as needed. Do not use sample placeholders unchanged.

    set "TOURNAMENT_ID=REPLACE_WITH_EXACT_DOCUMENT_ID"
    set "RUN_TAG=outdoor-20261221-01"
    set "ASSESSMENT=%PRIVATE_DIR%\%RUN_TAG%-pre-rules-assessment.json"
    set "BACKUP=%PRIVATE_DIR%\%RUN_TAG%-pre-rules-backup.json"
    if exist "%ASSESSMENT%" echo STOP: assessment filename already exists
    if exist "%BACKUP%" echo STOP: backup filename already exists

Expected no STOP lines. If either exists choose new unique run tag and reassign ASSESSMENT/BACKUP; CMD redirection would overwrite an existing report, so do not continue. For indoor use the exact indoor ID and e.g. indoor-20261221-01 if unused. Ensure no live/paused/prepared match, unresolved score synchronization/result persistence/deletion, local recovery or authority handover. Quiesce all relevant devices and management sessions; verify mandatory Pull and acknowledged recovery independently including inaccessible former Primary. The server snapshot cannot certify every local journal. Do not change devices or authority during inspection. If uncertainty or active work remains, do not use assessment as migration clearance.

#### B5. Read-only migration assessment

    node scripts/phase10h-migrate.mjs --project "%PROJECT%" --tournament "%TOURNAMENT_ID%" --dry-run > "%ASSESSMENT%"
    echo %ERRORLEVEL%
    type "%ASSESSMENT%"

Check exit status immediately after Node, before type. Output is JSON stored privately, with counts. Example only, not actual production data:

    {
      "conflicts": [],
      "warnings": [],
      "writes": ["config", "proof", "registration", "bracket"],
      "counts": {"teams": 16, "matches": 15, "results": 0, "summaries": 0},
      "digest": "<64 hex characters from the consistent snapshot>"
    }

Counts must match the selected tournament's actual roster/schedule/results/summaries (partially prepared events can have fewer). writes lists *proposed* metadata keys, not executed writes. config/proof always planned for a clean unverified tournament; registration/bracket only as required; slot only when needed. A previously verified clean snapshot instead has alreadyVerified:true and writes:[].

Exit 0 = completed assessment, conflicts empty. Warnings still require an explicit review, e.g. result ID missing public summary; no automatic repair. Exit 2 = conflicts, writes:[]; preserve report, inspect reported team/match/result ID and stop release progress (duplicate pair, unsupported name, missing participant, capacity, inconsistencies, unresolved recorded state). Exit 1 = operational/validation error; stdout may be empty, stderr shows error. Stop, preserve evidence, restore connection/verify credentials and repeat with new tag after review. Do not silently correct production data. Do not infer that an alreadyVerified field will always be present (it is omitted for unverified snapshots).

Dry-run uses read-only transaction begin/batchGet/runQuery/rollback. Neither a POST read request nor transaction rollback creates a document. Do not add --apply or --maintenance-confirmed. The --backup flag on migration dry-run does not write a backup; use the separate tool below.

#### B6. Read-only scoped backup, before rules deployment

After reviewing the assessment, create a separate snapshot file. If conflicts exist, a backup may be created only as private conflict evidence; it does not clear the NO-GO. If missing config/failed read, stop; no valid complete backup can be assumed.

    node docs/phase10h-readonly-backup.mjs --project "%PROJECT%" --tournament "%TOURNAMENT_ID%" --backup "%BACKUP%"
    echo %ERRORLEVEL%

Expected exit 0 and console JSON containing project, id, digest, counts and backup path. It reads scoped raw typed records and writes only the private local JSON file; cloud data remains unchanged. Existing filename is refused. Check it is outside repository and keep the backup private. Do not run type on the backup: it contains actual team/player names, match history and private live state.

Verify report digest against the saved backup, including raw digest recomputation, exact project and tournament ID, counts and matching original dry-run digest:

    node -e "const fs=require('node:fs'),c=require('node:crypto'),a=JSON.parse(fs.readFileSync(process.argv[1],'utf8')),b=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const stable=v=>Array.isArray(v)?v.map(stable):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;const h=c.createHash('sha256').update(JSON.stringify(stable(b.raw))).digest('hex');const ok=b.project===process.argv[3]&&b.id===process.argv[4]&&h===b.digest&&a.digest===b.digest&&JSON.stringify(stable(a.counts))===JSON.stringify(stable(b.counts));if(ok){console.log('PASS: exact snapshot digest and counts match',h);console.log('Assessment conflicts:',a.conflicts.length,'warnings:',a.warnings.length)}else{console.error('STOP: snapshot verification failed');process.exit(1)}" "%ASSESSMENT%" "%BACKUP%" "%PROJECT%" "%TOURNAMENT_ID%"
    echo %ERRORLEVEL%

Expected PASS plus the same 64-character digest and conflict/warning counts, exit 0. If digest or counts disagree, a record may have changed between independent snapshots or a file is wrong/corrupt. Keep prior evidence, enforce quiescence, repeat assessment and backup with new unique filenames. Even matching digest with nonzero conflicts is NOT migration clearance. Review every warning and obtain separate correction approval if needed. A scoped backup is not a whole-project recovery export and contains no device-local journal, so preserve those independently.

Repeat B4–B6 per exact relevant tournament. Capture a sanitized summary: tournament ID (if safe to share), counts, conflict/warning counts and redacted messages, digest and verification status. Retain the private raw backup and assessment locally. Clear credentials when done:

    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    if defined FIRESTORE_MIGRATION_ACCESS_TOKEN (echo STOP: token still set) else (echo Token cleared)

Stop here. No rules/Hosting deploy or data migration. Return only the reviewed assessment summary, not token, personal data or backup file. Get explicit approval for any reconciliation, migration or deployment after inspection. Production result is not presumed from a clean emulator or baseline.

Official CLI references: https://docs.cloud.google.com/sdk/gcloud/reference/auth/login , https://docs.cloud.google.com/sdk/gcloud/reference/auth/print-access-token , https://docs.cloud.google.com/sdk/gcloud/reference/firestore/databases/describe , https://docs.cloud.google.com/sdk/docs/configurations . See also Firestore Native IAM reference in section 5.

### C. Explicitly approved rules deployment — STOP until approval

After all pre-inspections/backup, risk acceptance (audit, names and quota), no active work, and authorization to deploy rules, use verified Firebase CLI deployment identity and inspect project listing. Existing IAM deployment identity needs Firebase Rules management and Firebase project access (e.g. Firebase Rules Admin with necessary project lookup; confirm current CLI requirements). No service account secret files. Hosting deployment identity needs Hosting management (Firebase Hosting Admin with project lookup).

    call "%FIREBASE_CLI%" login
    call "%FIREBASE_CLI%" projects:list
    certutil -hashfile firestore.rules SHA256
    call "%FIREBASE_CLI%" deploy --only firestore:rules --project "%PROJECT%"

Verify console Rules release and exact source. Wait for propagation; Firebase documentation says new requests can take up to a minute and existing listeners up to 10 minutes. Maintain quiescence for at least the complete propagation interval and verify rules release in Console. No Hosting deploy yet. Older frontend registration/edit/delete/bracket writes using old guards fail closed (unverified and already migrated); old client can still read authorized history, use allowed account/device/scoring functions under unchanged rule paths, and might create an unverified legacy config, not establish proof or mutate roster/bracket. This is NOT a global maintenance lock. No old clients should operate during maintenance. New frontend against old rules cannot initialize new proof atomically (already tested); never deploy Hosting first.

### D. Explicitly approved production migration — STOP until approval

Run fresh dry-run after rules propagation for each exact ID. Use read-only credentials as in B; save a new post-rules report and check it against prior backup and current authorized state. If unexpected changes, remain in maintenance and regenerate/review backup and assessment with new unique tag. For a consistent unchanged tournament the digest is expected to remain unchanged (rules publication alone does not write documents).

    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    for /f "delims=" %T in ('gcloud auth print-access-token') do @set "FIRESTORE_MIGRATION_ACCESS_TOKEN=%T"
    node scripts/phase10h-migrate.mjs --project "%PROJECT%" --tournament "%TOURNAMENT_ID%" --dry-run > "%PRIVATE_DIR%\%RUN_TAG%-post-rules-assessment.json"
    echo %ERRORLEVEL%
    type "%PRIVATE_DIR%\%RUN_TAG%-post-rules-assessment.json"
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="

Inspect output and confirm **no conflicts**; inspect any warning; compare exact ID/digest/backup. If alreadyVerified true and no conflicts, no apply required, record it. Otherwise only after explicit operator approval for this exact tournament and digest, sign in as a separately authorized IAM principal with read permissions plus datastore.entities.create and datastore.entities.update (a temporary custom least-privilege role; roles/datastore.user would be broader including delete, avoid if possible). No delete needed. IAM grants are external administrative changes not part of this script. Check no work since reviewed dry-run.

    gcloud auth login REPLACE_WITH_AUTHORIZED_MIGRATION_GOOGLE_ACCOUNT
    gcloud auth list --filter=status:ACTIVE --format="value(account)"
    set "REVIEWED_DIGEST=REPLACE_WITH_REVIEWED_POST_RULES_SHA256"
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    for /f "delims=" %T in ('gcloud auth print-access-token') do @set "FIRESTORE_MIGRATION_ACCESS_TOKEN=%T"
    if not defined FIRESTORE_MIGRATION_ACCESS_TOKEN echo STOP: no access token
    node scripts/phase10h-migrate.mjs --project "%PROJECT%" --tournament "%TOURNAMENT_ID%" --apply --maintenance-confirmed --expected-digest "%REVIEWED_DIGEST%" --backup "%PRIVATE_DIR%\%RUN_TAG%-apply-backup.json" > "%PRIVATE_DIR%\%RUN_TAG%-apply-report.json"
    echo %ERRORLEVEL%
    type "%PRIVATE_DIR%\%RUN_TAG%-apply-report.json"
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="

The CLI verifies fresh snapshot against reviewed digest, writes raw private backup with exclusive filename, commits 2–5 updates together, verifies metadata. Expected exit 0, alreadyVerified true, conflicts empty, applied list if applied. Treat unexpected warnings/errors as blockers. Revoke/expire additional privilege after approved work per IAM administrator; do not use it for general client writes. Re-authenticate read-only account and independently verify:

    gcloud auth login REPLACE_WITH_AUTHORIZED_READ_ONLY_GOOGLE_ACCOUNT
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="
    for /f "delims=" %T in ('gcloud auth print-access-token') do @set "FIRESTORE_MIGRATION_ACCESS_TOKEN=%T"
    node scripts/phase10h-migrate.mjs --project "%PROJECT%" --tournament "%TOURNAMENT_ID%" --dry-run > "%PRIVATE_DIR%\%RUN_TAG%-verified.json"
    echo %ERRORLEVEL%
    type "%PRIVATE_DIR%\%RUN_TAG%-verified.json"
    set "FIRESTORE_MIGRATION_ACCESS_TOKEN="

Check `alreadyVerified:true`, `conflicts:[]`, `writes:[]`, same preserved counts and reviewed state. Digest normally changes after migration because metadata is changed; do NOT require post-migration digest == pre-migration digest. Validate each relevant tournament separately and keep maintenance until all required scopes pass. Verify original identities and history/authority/audio state via authorized inspection, not a blanket production mutation or deletion.

### E. Explicitly approved Hosting deployment and smoke testing

Only after all migration scopes pass and release approval granted, confirm inactive/idle safe operations, same project, artifact hashes and no new source change.

    set "VITE_USE_FIREBASE_EMULATOR=false"
    set "VITE_USE_FIREBASE_TEST_EMULATOR=false"
    npm run verify:production
    certutil -hashfile dist\assets\index-DbSoskPe.js SHA256
    certutil -hashfile dist\assets\index-BXUgrr-u.css SHA256
    call "%FIREBASE_CLI%" deploy --only hosting --project "%PROJECT%"

Check Hosting release and version without browser data reset. After approved Hosting deployment, read public build manifest using CMD (no authenticated data):

    curl.exe --fail --silent --show-error "https://badminton-tournament-nasibpur.web.app/version.json"

Expect exact approved build ID above unless a new candidate has separately been validated. Do not accept stale manifest. Existing caches use immutable assets plus no-cache HTML and worker; devices may retain an old app shell. Ask each operator to close old sessions and reload/accept app update when safe, check version, do not clear IndexedDB/local storage or re-register devices. No physical live scoring acceptance until all devices verified.

### F. Post-deployment physical acceptance — authorized operations only

- Correct build, correct tournament and roles; existing account, device, Primary/Pull and audio assignments preserved. Read-only historical results/history, live Projector.
- Registration by Admin/Referee/combined without Primary; mixed English/Bengali, punctuation, case/reverse duplicate failure, capacity, matching tournament cache. If production test writes needed, use separately approved isolated rehearsal tournament, not real tournament records.
- Protection of scheduled/live/finished participants, unrelated eligible edits, result/winner progression, tournament switching safe/blocked reasons. Full 15/21 scoring, prematch swap, Undo/pause/resume, physical court changes, Projector, audio and authority handover, offline recovery/refresh, prior 27 acceptance checks and Phase 10G restrictions. Check desktop/mobile physical UI and voice. Monitor quota manually; preserve local journals. No automatic Phase 11.

## 5. Interruption / rollback matrix

| Stage | Interrupt / fail safely |
|---|---|
| Local checks/inspection/backup | No production changes; stop and repeat with fresh read-only credentials and unique filename after review. No partial file treated as backup. |
| Before rules deploy | No changed production rules; hold current known release and avoid risky roster mutations. Resolve conditions before continuing. |
| Rules deploy fails or acknowledgement uncertain | Confirm actual active release in Console before deciding; keep quiesced. If new rules installed, let propagate. Do not blindly rerun or restore vulnerable rules. |
| New rules active, before migration | Unverified tournament roster/bracket frozen; old frontend fails new guard checks; historical reads and still-authorized scoring paths remain available but keep maintenance. Safe to wait, no destructive rollback. |
| Migration stale/failed before commit | Transaction atomic; no partial per-tournament commit, retain backup if produced. Fresh inspection confirms state; stale digest requires new review and unique file. |
| Apply acknowledgement lost or post-verify fails | Do not assume success or failure; fresh read-only dry-run; if alreadyVerified and counts/conflicts clean, record completed without reapply. Otherwise stay frozen and review. Use preserved backups for reviewed forward repair if needed. |
| Multiple tournaments, interruption | Some tournaments may already be verified; others untouched. Each independent transaction; inspect exact scopes, skip verified, no blind rollback/overwrite of migrated guards. |
| Hosting failure/uncertain release | Check release manifest/Console. Keep new secure rules and maintenance. Redeploy verified compatible artifact only after authorization. |
| Hosting smoke/acceptance fails | Roll back Hosting through Firebase Console > Hosting > Release history > previous verified release > Roll back, only if approved. Old frontend cannot safely manage roster/bracket on new rules, so remain in maintenance for those operations; prefer forward repair. Preserve user/device state and recovery journals. |

**Never routinely roll back to pre-10H Firestore rules**: that reopens P1 and can permit incompatible guard writes/corruption. Any rule or metadata restoration needs separately reviewed secure design, exact pre/post evidence, no intervening mutations, and authorization. No automatic restore command, no partial rollback of history, no production deletion. If forward repair is not safely established, NO-GO.

Official references (reviewed 21 December 2026): Firebase [rules propagation](https://firebase.google.com/docs/firestore/security/get-started), [Hosting release history and rollback](https://firebase.google.com/docs/hosting/manage-hosting-resources), Google Cloud [Firestore Native IAM permissions](https://docs.cloud.google.com/firestore/native/docs/security/iam), Firebase [predefined roles](https://firebase.google.com/docs/projects/iam/roles-predefined). IAM prerequisites remain unverified on actual production.

## 6. Final Firestore quota forecast (separate from emulator counts)

Spark free allowance for one database: 50,000 reads, 20,000 writes, 20,000 deletes per Pacific quota day; January reset approximately 1:30 PM IST, not local midnight. 1 GiB storage and 10 GiB monthly outbound also matter; inspect actual existing usage. Sources: Firebase [free quotas](https://firebase.google.com/docs/firestore/quotas), [billing and dependent rules reads](https://firebase.google.com/docs/firestore/pricing). Rule-dependent lookups may be billed on evaluation, including denials; one dependent document per request, not necessarily every syntactic get. Empty collection queries have a minimum read charge; actual cache, listener reconnect, authorization evaluation, query/index billing and retries vary. Forecast is not a bill, a guarantee, or production usage data.

### Inputs and operation counts

Four devices: one Primary Referee, one Admin (on-demand live verification), one clean Standby (no normal live watch), one Projector. Prior 22-match lifecycle: outdoor 607, indoor 238 publish calls (845 total), 754 effective rallies combined; 23 result saves, one logical result Undo deletion (two document deletes). Fresh optimized 8-team stress results:

| Scenario | Outdoor effective rallies / calls (historical prior stress checkpoints) | Indoor rallies / calls (Phase 10H) | Paced planning calls outdoor / indoor |
|---|---:|---:|---:|
| Observed lifecycle | Combined 754 / 607 outdoor calls | Combined 754 / 238 indoor calls | 607 / 238 |
| Normal 15 | 750 / 824 | 356 / 392 | 902 / 436 |
| Max 15 | 1,845 / 304 | 861 / 144 | 1,997 / 941 |
| Normal 21 | 1,020 / 1,094 | 488 / 524 | 1,172 / 568 |
| Max 21 | 2,655 / 364 | 1,239 / 172 | 2,807 / 1,319 |

Prior outdoor 15/21 data comes from docs/phase8-metrics/normal15-16.json, max15-16.json, normal21-16.json, max21-16.json. Indoor data from phase8b-* format-specific metrics. Normal/max planning = scoringEvents (effective rallies + two Undo events in these workloads) + 9 transitions per match + 15 session margin, not accelerated coalesced commits. Observed lifecycle uses actual calls. A single live publish normally writes private + public (2 documents); reads model two writer transaction gets, ten writer-rule-dependent allowance, two receiver deliveries and two potential listener rule-dependent reads per publish = 16 reads per call. That rule allowance is a planning assumption, not a theoretical maximum or measured bill. 8B actual mode test confirmed six private and six public writes for six paced rallies, zero ordinary Standby callbacks or Admin/Standby direct reads. Zero additional Phase 10H per-rally proof/guard read, writes or subscriptions; no new heartbeat or polling.

Conservatively budget explicit registration/match management in more detail than the previous 10H report. For N teams and M matches registered/scheduled one at a time: team create uses 5 point reads (pointer/config/guard/target/proof), roster scan (max(1, prior roster size)), 2 writes (team + registration guard). Match create uses 4 point reads (pointer/config/guard/proof) plus match/result scans, Final slot get plus roster scan for final eligibility, 2 writes plus one Final reservation write. Referee-only registration has no Primary requirement. If all N registered and M matches created as prior rounds finish, reads budget:

| Explicit setup | Outdoor 16 / 15 | Indoor 8 / 7 |
|---|---:|---:|
| Registration point reads | 80 | 40 |
| Registration roster scans (including empty query) | 121 | 29 |
| Match point reads incl Final slot | 61 | 29 |
| Match schedule scans | 106 | 22 |
| Result scans (conservative all prior results) | 106 | 22 |
| Final roster scan | 16 | 8 |
| Direct read subtotal | 490 | 150 |
| Conservative rules allowance: up to 20 dependent evaluations per explicit batch, 1 per point/query read | 808 | 392 |
| Rounded setup read allowance (covers extra query/retry/management) | **1,500** | **750** |
| Registration + match + Final-slot document writes | 63 | 31 |
| New verification proof write (otherwise migration only) | 1 | 1 |

The write-batch 20 limit is an intentionally conservative allowance (dependent document evaluations are subject to caching and rules limits; not 20 automatic billable reads); for direct read operations ordinary role authorization uses an account lookup. Additional explicit edits/deletes/queries and handovers as needed must be separately budgeted. Proof-read per explicit mutation included above (31/15 app-level reads for team and match creation); pair/reference updates reuse existing guard write, no scoring-time changes. Team deletion additionally reads roster server-side as previous report states. Normal operations do not delete per rally; two deletes modeled per tournament to cover an Undo removing both result and summary (actual lifecycle one such logical deletion total). No bulk deletion.

Model (C = paced calls, H = active Primary heartbeat write allowance 320/200, B = management 1,500/750, S = other pre-existing setup/results/account/device/Admin verification/handover allowance 1,600/824):

    Reads = ceil(1.10 * (16*C + 5*H + B + S)) + 2,500
    Writes = 2*C + H + (145 outdoor / 85 indoor)
    Deletes = 2
    Headroom reads = 50,000 - Reads
    Headroom writes = 20,000 - Writes - 1,000 additional daily write reserve
    Headroom deletes = 20,000 - Deletes - 100 additional daily delete reserve

Fixed write allowance 145/85 includes registration, schedule, result/summary (including an Undo re-save), new proof, config, active pointer, assignments and other explicit overhead. H and 5 reads per heartbeat are inherited planning inputs, not extra heartbeat activity. 10% reads for retries/reconnects and 2,500 prior-use reserve. These broaden the older 10H setup estimate and count two extra Undo scoring events in maximum 21 planning; this latest forecast supersedes previous tables for release budgeting.

### Outdoor — 16 teams, 15 matches, single quota day

| Profile | Reads incl reserve | Writes | Deletes | Read headroom | Write headroom* | Delete headroom* |
|---|---:|---:|---:|---:|---:|---:|
| Observed | 18,354 | 1,679 | 2 | 31,646 | 17,321 | 19,898 |
| Normal 15 | 23,546 | 2,269 | 2 | 26,454 | 16,731 | 19,898 |
| Max 15 | 42,818 | 4,459 | 2 | 7,182 | 14,541 | 19,898 |
| Normal 21 | 28,298 | 2,809 | 2 | 21,702 | 16,191 | 19,898 |
| Max 21 | **57,074** | 6,079 | 2 | **-7,074** | 12,921 | 19,898 |

### Indoor — 8 teams, 7 matches, single quota day

| Profile | Reads incl reserve | Writes | Deletes | Read headroom | Write headroom* | Delete headroom* |
|---|---:|---:|---:|---:|---:|---:|
| Observed | 9,521 | 761 | 2 | 40,479 | 18,239 | 19,898 |
| Normal 15 | 13,005 | 1,157 | 2 | 36,995 | 17,843 | 19,898 |
| Max 15 | 21,893 | 2,167 | 2 | 28,107 | 16,833 | 19,898 |
| Normal 21 | 15,329 | 1,421 | 2 | 34,671 | 17,579 | 19,898 |
| Max 21 | 28,546 | 2,923 | 2 | 21,454 | 16,077 | 19,898 |

* After additional reserve of 1,000 writes and 100 deletes per quota day; displayed write/delete forecast excludes that reserve. If actual prior usage exceeds reserve, subtract the difference. No migration or rehearsal included in these event totals; below is the separate overhead.

### If both tournaments share one Pacific quota day

Subtract duplicate 2,500 read reserve (share one daily reserve only). Writes/deletes are summed, with one reserve for headroom.

| Profile | Reads | Writes | Deletes | Read headroom | Write headroom* |
|---|---:|---:|---:|---:|---:|
| Observed | 25,375 | 2,440 | 4 | 24,625 | 16,560 |
| Normal 15 | 34,051 | 3,426 | 4 | 15,949 | 15,574 |
| Max 15 | **62,211** | 6,626 | 4 | **-12,211** | 12,374 |
| Normal 21 | 41,127 | 4,230 | 4 | 8,873 | 14,770 |
| Max 21 | **83,120** | 9,002 | 4 | **-33,120** | 9,998 |

Delete headroom 19,896 (including reserve). For mixed format/day use two relevant rows, subtract one shared reserve. Upcoming Jan 1–2 outdoor / Jan 2 evening indoor may share part of a Pacific day; calculate actual allocations and remaining headroom by time, not event name.

### Additional explicit migration and rehearsal usage

Each snapshot: 7 point lookup attempts + max(1, teams) + max(1, matches) + max(1, results) + max(1, summaries). Inspection/backup IAM, no client rule dependent reads. Rounded conservative examples:

| Scope | Pre-event populated roster + schedule, no results | Finished with all results/summaries |
|---|---:|---:|
| Outdoor one snapshot | 40 reads | 68 reads |
| Indoor one snapshot | 24 reads | 36 reads |
| Outdoor all 6 snapshots | 240 reads; budget 300 | 408 reads; budget 500 |
| Indoor all 6 snapshots | 144 reads; budget 180 | 216 reads; budget 260 |

Six = pre-rules dry-run, separate read-only backup, post-rules dry-run, apply transaction read and automatic post-verify, independent final dry-run. Apply 2–5 writes per tournament, zero deletes; backup no Firestore writes. Already verified means no apply or associated writes. Extra inspection/conflict/retry must be charged separately; actual volumes from reports. These counts conservatively count missing-point lookup attempts; not a billing report. If both pre-event migrations and both event profiles same quota day, subtract additional **480 reads and up to 10 writes** from remaining headroom. Prefer migration/physical rehearsal on prior Pacific days. A rehearsal full tournament model consumes corresponding read/write/delete forecasts if actually run on production; emulator rehearsal uses zero production quota. For shorter rehearsal budget by C and management/device operations, monitor before/after; don't spend event reserve unnecessarily. Check monthly outbound and storage as well (large private histories are transmitted only to required consumers).

### Quota contingency — operator decision, no timers or paid plan changes

Manually inspect Firebase Console Usage before event and between rounds, with actual reporting lag and previous usage in mind. At about 35,000 reads (70%) warn operator and calculate remaining match load; 40,000 (80%) verify projected cost of next round/match plus reserve and eliminate unnecessary viewers/refresh/handovers. At about 45,000 (90%) suspend nonessential Admin, registration, rehearsal, extra Active/Projector sessions and **do not start another match unless sufficient verified budget and acknowledged state**. Keep essential scoring, required recovery and authority intact; finish safely where feasible. If current acknowledgements fail or quota exhausted, do not switch tournament/Primary, clear local storage, discard rallies, blindly retry or bypass result acknowledgement; retain any authorized Primary's durable recovery journal using existing offline mechanism, verify actual server state and follow mandatory recovery/explicit confirmation after service restored. If safe scoring/recovery cannot be established, pause operation using agreed manual tournament contingency, record result/rally evidence and resume/reconcile only under existing safeguards and operator approval. Delay new matches or schedule across confirmed Pacific reset; no artificial score changes or rule weakening. Spark cannot guarantee worst-case outdoor max21 alone or shared maximum workloads. Require an accepted schedule/contingency, not an automatic plan upgrade.

## 7. Release gates at close

| Gate | Status |
|---|---|
| Local source/artifact, Phase 10H committed by owner/environment, 626 baseline | PASS / retained; no runtime changes in this pass |
| Fresh-tournament rollout diagnostic | PASS, current and archived rules on same local demo database, no migration/deletion |
| Name diagnostics and pre-rules backup diagnostic | PASS locally; owner accepted documented limitation; leave abandoned legacy names unchanged |
| Dependency re-audit | COMPLETE as reported by owner; same four high findings, no new findings; exception review due 9 January 2027 |
| Target Firebase CLI deployment permissions | Pending operator verification; no production access |
| Production offline journals/authority/operational safety and release inspection | Pending authorization/physical checks; no production access |
| Legacy inspection/backup/migration and gcloud | Not required for fresh tournament path; not executed or authorized |
| Rules and Hosting approvals/publication | Not granted / not executed |
| Spark quota contingency | Owner accepted Spark contingency, default 15-point and four-device configuration; check actual usage before events |
| Consolidated physical device acceptance | After approved deployment |

Final decision **CONDITIONAL GO for the simplified fresh-tournament candidate**. If new audit findings, unresolved recovery or authority, incompatible active legacy state, source/rules mismatch or quota risk are not satisfactorily reviewed, **NO-GO** for production. Unsupported names in unused legacy test records are not a migration gate; they must not be renamed. No commit, push, deploy, production migration, deletion, source change or Phase 11.
