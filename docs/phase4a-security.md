# Phase 4A — security, migration and operational readiness

## Trusted roles and device modes

The existing email/password authentication remains the sole sign-in provider.
An authenticated account is not automatically authorized: a server-confirmed
document at `appUsers/{firebase-auth-uid}` must contain a `roles` array with one
or more of `admin`, `referee`, `viewer` and optionally `disabled: false`.
Unknown/disabled users cannot enter the app. Roles and device modes are separate.

| Function | Admin alone | Referee alone | Viewer |
|---|---|---|---|
| Tournament/team management | Yes | No | No |
| Pending match create/edit | Yes | Yes | No |
| Pending match delete | Yes | No | No |
| Admin/device/audio assignment | Yes | No | No |
| Full match history | Yes | Yes | No |
| Public scoreboard/results | Yes | Yes | Yes |
| Score/Undo/result write | No | Only owned, confirmed Primary | No |
| Local recovery | No | Own device only | No |

An account with both roles receives both sets of permissions. Device mode does
not confer a role; an administrator cannot become a scoring operator without
also being a Referee. The application has no role editing or provisioning UI.

### Bootstrap and operational roles (do not execute on live until approved)

1. Verify Email/Password is enabled under Firebase Authentication > Sign-in
   method. Do not enable anonymous or public account self-service.
2. A trusted Firebase project IAM administrator creates individual accounts in
   Authentication > Users, or uses already-created accounts. Record each UID.
   Use a separate account for every independently operated scoring device.
3. In Firestore Console, create collection `appUsers`, document ID equal to
   the exact Auth UID. Add array `roles` of strings using the above values,
   and boolean `disabled` false. Bootstrap one Admin and at least one Referee.
   Use both roles on a person who legitimately performs both jobs. Do not
   infer approval from the old `devices.role` field. No service-account key is
   needed for the browser.
4. Confirm all device documents have the correct `userId` and `deviceId`. Do
   not let a browser claim an unowned historical Primary. Resolve ownership
   through the trusted Console after checking identities. A fresh browser
   registers only Standby, and synchronizes role metadata from its trusted doc.
5. To revoke access set `disabled: true` or remove the relevant role in the
   Console. For a scoring account, resolve pending recovery and transfer
   Primary first where possible; use emergency handover if necessary.
   Never delete local unsynchronized recovery data as part of revocation.

## Firestore paths and migration

| Path (inside tournaments/{id} unless shown) | Access |
|---|---|
| appUsers/{uid} | owner role lookup, Admin inspection; no client writes |
| devices/{id} | own device or Admin; restricted owner heartbeat/Pull and Admin mode/handover |
| appConfig/activeTournament | approved read; Admin safe switch |
| tournament document, tournamentMatches | approved read; scoped admin/staff writes |
| teams | staff only (may contain address information); Admin write |
| live/current | Admin/Referee only; authority protected full state and history |
| livePublic/current | approved, allowlisted public score/current court/latest announcement |
| matchResults/{immutable-match-id} | Admin/Referee only; confirmed Primary create/Undo delete |
| resultSummaries/{immutable-match-id} | approved, ordinary result without history |
| matchManagement/revision, matchSlots/final | staff read; transaction-only scheduling guard |
| legacy top-level paths | staff read only; no writes |
| everything else | default deny |

Firestore does not redact individual fields from a readable document. It is
therefore necessary to use separate documents for public scoreboard and
full rally/Undo history. Full live + projection and result + summary are paired
in a single Firestore transaction. Existing result histories are not silently
fabricated or overwritten. A completed result cannot be replaced by another
payload; completed-match Undo first acknowledges the restored live state,
then deletes the matching result and summary atomically.

**Migration preparation is mandatory before deploying either Hosting or rules.**
Pause scoring, verify all pending recovery/result operations are resolved and
take a protected backup/export. The offline-only planner accepts a JSON file of
the form `{"documents":{"tournaments/T": {...}, "tournaments/T/live/current": {...}, ...}}`:

`node scripts/security-migration-plan.mjs offline-export.json > migration-plan.json`

It has no credentials, network access or apply mode. The plan is sensitive
because it may include complete history. It generates allowlisted projections,
result summaries, canonical result copies (if legacy document IDs differ),
Final reservations, and blockers. Reconcile all blockers with existing data;
never invent missing immutable identities. Retain original result backups.
When copying a legacy result, compare the full history and metadata of the
canonical copy before removing any duplicate legacy document in a separately
approved maintenance operation. Preserve tournament match IDs themselves.
For legacy pending matches with random IDs, keep those IDs. New match labels
use deterministic IDs. Existing random-ID non-Final duplicate labels are
application-validated; rules cannot enumerate a collection to discover all
legacy duplicates. Seed each existing Final's `matchSlots/final` reservation
from the verified existing immutable match ID. For legacy records with
malformed data/maps, resolve migration discrepancies before using the new
app; do not weaken the rules to bypass errors.

Before rollout, test restored historical matches, live/paused transitions,
Undo, New Match, both tournament switches, current scores and historical
results, authority, offline recovery and audio in an emulator. Check the
actual rules with direct SDK requests using distinct simulated users.
Deploy neither client nor rules independently while the old client is in
use: old clients do not write the paired public documents. Schedule a
maintenance window, close old clients, perform the approved migration and
verification, deploy rules, then compatible Hosting, and confirm every device
has reloaded the new app shell. Keep backups of prior rules and application.
If a rollout fails, stop scoring before considering rollback. Restoring old
broad rules exposes history and authorizes unsafe writes; do not restore them
as a convenience. Coordinate a compatible restricted rules/client rollback.

## Threat model and limits

- Server checks use authenticated UID ownership, the server-provisioned role,
  the active tournament pointer, device mode and authority epoch, not a
  browser's claimed role. A former Primary with a different account cannot
  overwrite live state or result data, including through direct SDK calls.
- Rules cannot distinguish two physical devices sharing the same authenticated
  UID. Use independent accounts, never share credentials. A malicious user
  with the currently authorized Primary account can submit dishonest scoring
  data; rules constrain identity and state transitions, not the full game
  algorithm or proof of a physical rally.
- Browser confirmation is an operator safeguard: rules enforce the recorded
  current epoch Pull confirmation, but cannot prove a human physically
  pressed a button or inspected screen contents.
- Existing authenticated sessions can score offline locally under their last
  verified role and authority, using durable recovery. The server refuses
  publication after role/authority changes. Cold offline startup is now
  fail-closed until role verification succeeds; stored recovery is retained
  but cannot be opened through the app until the same account is verified.
  This is a security-related limitation compared with Phase 7A.
- Server rules cannot see an offline device's unsynchronized local journal.
  Emergency handover and tournament switch must be operationally coordinated.
  Investigate/resolve recovery records before changing tournaments.
- Revocation cannot retroactively erase data already downloaded or stored by
  a previously authorized operator. Protect device/browser profiles, local
  exports and accounts; do not share unlocked devices.
- Realtime listeners do not poll. Existing 90-second scoring heartbeat is
  unchanged; dashboard's local clock is not a Firestore read. Role approval
  adds one listener per signed-in browser; public scoreboard uses its own one
  live listener in place of the full live listener, not alongside it. Prematch/round caches now subscribe
  to compact result summaries rather than downloading full histories.
- The rules suite must execute successfully in the emulator before any
  security rollout. The ordinary Node test suite does not prove rule syntax
  or permission outcomes. Java 21 is now installed and the local Firestore emulator suite passes all 10 groups, including maximum-length history, result persistence and a new match in a second tournament. The previous expression-budget failure was corrected by bound intermediate values and split atomic projection validation. Browser acceptance and live migration remain separate gates.

## Manual local acceptance (no live project)

Install/locate a compatible Java 21+ JDK and set JAVA_HOME/PATH. In a terminal
run `npm run test:rules` first. Once green, use two PowerShell terminals:

```powershell
firebase emulators:start --only auth,firestore --project demo-badminton-security
```

```powershell
$env:VITE_USE_FIREBASE_EMULATOR = "true"
npm run dev
```

In the emulator UI (localhost:4000), create email/password users for Admin,
Referee, combined Admin/Referee, Viewer and an unapproved user. Create their
approved appUsers documents locally with their exact UIDs. Use distinct
browser profiles for distinct devices. Create two test tournaments and teams
through the app, create matches as Referee, assign Primary as Admin,
complete mandatory Pull as Referee, score/Undo, verify independent Viewer
scoreboard and summary access, complete and acknowledge a match, switch back
and forth, and exercise offline recovery with the emulator disconnected.
Verify history is never shown to Viewer and Admin-only cannot score.
Check direct SDK denials alongside UI checks. Do not enter the live project's
credentials, or use ordinary production-configured localhost as an
authorization test. The opt-in emulator configuration is development-only.

## Document and Spark quota analysis

Measured using the scoring engine's maximum-length synthetic matches (123 and
177 rallies + three starts), short fixture player/team names, and the project's
Firestore storage-size estimator. These are measured **estimates of document
storage**, not actual billed bytes/network responses.

| 3-game maximum | Full live | Public live | Full result | Public summary |
|---|---:|---:|---:|---:|
| 15 points | 133,663 B | 1,471 B | 50,805 B | 522 B |
| 21 points | 191,443 B | 1,471 B | 72,567 B | 522 B |

Both full documents are far below the 1 MiB document size limit. The existing
900 KiB application size guard remains. The extra live doc adds ~1.5 KB; the
result summary adds ~0.5 KB, irrespective of history length. The viewer
payload at the maximum is approximately 99% smaller than the original full
live payload. Actual bytes depend on names, metadata, protocol, indexes,
resumption and SDK encoding. Rules-access reads are not viewer listener
history payloads.

Illustrative **15-point maximum workload**, 135 acknowledged live publications
per match (rallies plus start, setup, court and transition updates), no retries,
one Primary listening and other devices on public scoreboard. Existing 90s
heartbeat: assume 30 minutes per match and two participating devices = 40
additional writes per match. Approximate result writes 2/match and scheduling
2/match plus small setup/activation overhead. This deliberately overstates
many ordinary matches, but repeated Undo, manual actions and retries can exceed
it. On 21-point maximum matches, multiply live publication component by
189/135 = 1.40.

| Workload | Outdoor 15 matches | Semi-indoor 7 matches |
|---|---:|---:|
| Live publications | 2,025 | 945 |
| Live writes (2 per publication) | 4,050 | 1,890 |
| Results (2 each) | 30 | 14 |
| Heartbeat writes (assumption) | 600 | 280 |
| Schedule writes (approx.) | 30 | 14 |
| Subtotal writes, without admin/setup/retries | 4,710 | 2,198 |

Read estimate includes 2 transaction document reads per publication, 4–8
distinct additional rule-dependent reads per publication (not a measurement;
actual caching and billing differ), and 1–2 read units per connected listener
publication (document + possible rule-dependent role read). Estimates omit
other one-time startup and collection reads, heartbeat delivery to Admin,
retries, reconnections, and rules on other operations. They are planning
ranges, not upper bounds or a quota guarantee.

| Connected devices | Outdoor reads, estimated | Semi-indoor reads, estimated |
|---|---:|---:|
| 1 | 14,175–24,300 | 6,615–11,340 |
| 5 | 22,275–40,500 | 10,395–18,900 |
| 10 | 32,400–60,750 | 15,120–28,350 |
| 20 | 52,650–101,250 | 24,570–47,250 |

At 20 connected devices, Outdoor max workload can exceed Spark's 50,000
reads/day even at the low estimate. Ten devices may also exceed the limit.
The 20,000 writes/day budget is less constrained in this scenario. Use one
projector and a limited number of live listeners, as appropriate; use ordinary
results screens without continuous live listeners for occasional observers.
Do not promise that 20 simultaneous devices fit Spark. The quota resets around
midnight Pacific time (about 13:30 IST during January). Outdoor January 1
evening through midnight and Semi-indoor January 2 evening generally fall
on different quota days if Outdoor ends before 13:30 IST and no other
project traffic exhausts the quota.

At 1.5 KB/viewer publication, estimated delivered public payload per viewer
is ~3.0 MB Outdoor / 1.4 MB Semi-indoor. By comparison a staff full-state
listener averages approximately half the final full-state size on a long
match: ~135 MB Outdoor / 63 MB Semi-indoor per staff listener. The primary
also uploads full state + projection; estimated ~138 MB / 64 MB before
protocol overhead. With 1 Primary and respectively 0,4,9,19 public viewers,
aggregate estimated public payload is 0/12/27/57 MB Outdoor; 0/5.6/12.6/26.6 MB
Semi-indoor. Actual Firestore egress is not measured here.

Rule access budgets: Firestore allows 10 document access calls per individual
read/write and 20 total per atomic multi-document transaction, with possible
caching. The intended live path reads the account, pointer, Primary, schedule,
possible previous result, and paired document post-state; the public write
reads full state before and after. Normal handover adds former and new
device/account paths and both live documents. Test every transaction against
the emulator's actual access-call accounting: these counts are analysis only.
No paid service, polling, or faster heartbeat is introduced.

References:
- https://firebase.google.com/docs/firestore/security/rules-conditions
- https://firebase.google.com/docs/firestore/security/rules-fields
- https://firebase.google.com/docs/firestore/quotas

## Device bootstrap regression correction

The existing device read rule intentionally allows approved accounts to read a
missing device; existing devices remain owner/Admin restricted. An actual
password-Auth emulator probe confirmed missing GET and Standby CREATE both
succeed. The previous client skipped missing-device creation when the recovery
lock was unavailable and had no timeout; it also started the device subscription
before registration. Registration now runs in a bounded transaction after a
server-confirmed role lookup. The scoring lock is not a registration prerequisite.
The application renders after the one device listener receives a verified owned
snapshot. Retry is explicit; no automatic polling. Existing device mode and
Primary epoch are never reset by registration. A secondary tab does not refresh
an unchanged existing device heartbeat. Admin Panel can display an empty
installation without a tournament/Primary; mutation controls remain locked
until the tab owns the recovery lock.

Device keys and navigation are scoped by Firebase project and UID. Production
legacy IDs are preserved where possible; the demo project does not reuse an
ambiguous unscoped ID. Existing recovery journals remain keyed by project, user,
device and tournament; old device journals in the same account/project are
available for read-only inspection in Local Recovery, never automatically applied
or discarded. No browser storage wipe is required.

`npm run test:rules` now uses `firebase.test.json` and a separate
`demo-badminton-security-tests` project (Auth 19099, Firestore 18080), with no
collection reset. It does not use the manual emulator on 9099/8080. The tests use
only synthetic local accounts. To perform separate browser acceptance, start
`firebase emulators:start --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests`, then set both
`VITE_USE_FIREBASE_EMULATOR=true` and `VITE_USE_FIREBASE_TEST_EMULATOR=true` in the
Vite terminal. For normal manual testing leave the second flag unset. No rule
change is required for the bootstrap fix, so preserve the existing emulator data
and refresh the browser; restart Vite only if needed to pick up source/config.
