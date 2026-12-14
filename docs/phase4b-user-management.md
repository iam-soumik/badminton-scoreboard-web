# Phase 4B — User registration and authorization management

## Local setup and operating flow

Use the existing Firebase email/password sign-in provider. The first Admin must still be provisioned through a trusted administrative process: an Auth UID and `appUsers/{uid}` with `roles: ["admin"]` and `disabled: false`. Existing approved accounts are compatible without email-verification migration. New self-registration creates an Auth identity, saves the display name, and requests email verification; it does not grant any application role. Verify the link, choose Check Approval Status, then Submit registration request. A request is keyed by immutable Auth UID. Email verification is independently enforced by Firestore token claims. An approved request opens the existing device registration and application menus.

The Admin Panel > Users tab lists pending, enabled, disabled and rejected accounts. Search and status/role filters operate locally. Select Referee, Viewer, Admin, or Admin + Referee; confirm privileged grants and authorization changes. Associated devices use the existing Admin device listener. Activity is loaded on demand. Rejecting a request keeps the Auth identity unapproved; application disabling does not delete the Auth account or browser recovery journals. Password-reset instructions are provided through Firebase Auth. Trusted provisioning is required to remove existing Admin access (including disabling it); self-management is prohibited. This deliberately prevents client-side last-Admin lockout, including concurrent updates.

Before revoking a Primary Referee, perform the existing atomic Primary handover and ensure the target has pulled and confirmed current state. The current authority owner cannot be revoked while assigned; if the target owns an active audio assignment, disable the assignment before disabling the account. Re-enabling restores only the selected authorization, never an obsolete Primary assignment. New assignments have a fresh epoch and mandatory Pull. Disconnected devices cannot receive role changes immediately; server-side writes are denied on reconnection and local durable recovery remains available according to existing recovery safeguards.

## Data and security

- `userRegistrationRequests/{uid}`: verified token email, name, UID, server request timestamp and pending/approved/rejected status. Own get only; Admin-only list and review. No arbitrary request edits.
- `appUsers/{uid}`: authoritative roles and disabled flag; approval metadata, audit link and referee revocation timestamp. Legacy fields preserved. Approval atomically updates the request, creates the account authorization and writes immutable audit. Authorization changes use an atomic account update and matching audit. Reject stores reviewer and timestamp on the request.
- `accountManagementAudit/{id}`: immutable actor, target, previous/new roles and disabled status, action and server time. Admin-only reads; creation is tied to the account update in the same commit. No credentials are stored.
- Device mode is not account role. Device ownership and heartbeat rules, verified snapshots, active tournament scope, immutable result ID and mandatory Pull remain independently enforced. Role changes are driven by the existing own-account listener, with an independent one-shot account transaction on focus/visibility return or reconnection. The transaction reads the account and verifies its version; it does not modify document data. No polling. No new Cloud Functions, custom claims, Storage or paid infrastructure required by this implementation.

## Operations and estimates

Incremental client operations, excluding SDK retries, rule-dependent reads, reconnects and existing device/tournament traffic:

| Action | Reads | Writes |
|---|---:|---:|
| Submit verified request | 2 transaction document reads | 1 |
| Approve | 4 base reads + active live document and up to 2 associated device reads when assigned | 3 |
| Reject | 4 base transaction reads | 1 |
| Change roles / disabled | 4 base reads + active live and up to 2 assigned-device reads | 2 |
| Open Users | initial account and request collection snapshot documents | 0 |
| Open audit | matching audit documents | 0 |

The existing device heartbeat and scoring write schedule are unchanged. Assuming one distinct approved account per device, each with a registration request, opening Users once adds approximately 2, 10, 20 or 40 initial document reads for 1, 5, 10 or 20 accounts respectively (including an Admin in the stated count; additional retained/rejected requests add one each). Each relevant account/request change adds listener reads for each open Users tab and own account/request listener as applicable. These are estimates, not billing measurements. No additional account-management reads or writes per rally originating from application code. Returning to an account session or reconnecting may add an account read and a transaction verification request (no document writes); closely spaced events are coalesced while a check is active. Security rules reuse appUsers for permissions and revocation, but dependent rule reads can be billed; exact billing must be measured in the production usage dashboard when deployment is separately authorized. The isolated emulator records operations, not billing.

For the 15-match Outdoor and 7-match Semi-indoor fixtures, the existing emulator lifecycle measured 607 and 238 live write calls, 16 and 7 result saves, one and zero result deletes, and 609 and 239 public snapshots. Account management adds the above onboarding/administration operations independently of match count. These measurements are app calls and estimated payload bytes, not exact Firestore billed requests; each successful live commit publishes a private and public document, and permanent results include a paired summary. Private peak estimated serialized size 133,656 bytes; public peak 2,055 bytes; result peak 51,040 bytes; summary peak 819 bytes. Public cumulative payload estimate 1,087,601 bytes Outdoor and 362,434 bytes Semi-indoor for one observed listener. Neither recovery data nor full histories are copied into management documents.

## Verification / manual acceptance

Run `npm test`, `npm run test:rules`, `npm run test:lifecycle`, `npm run build`, `npm run lint`, and both Git diff checks. The rules scripts explicitly use `firebase.test.json` and demo-badminton-security-tests (Auth 19099, Firestore 18080). Use Java on PATH. For manual browser acceptance use Vite with `VITE_USE_FIREBASE_EMULATOR=true` and `VITE_USE_FIREBASE_TEST_EMULATOR=true`, never production credentials. Confirm registration/verification/rejected/disabled states, Admin filters and activity, a new Referee and Viewer bootstrap, handover before revocation, reconnect with former Primary, re-enable and fresh Pull, password reset, browser reload and separate viewports. Emulator email links come from Auth emulator OOB codes; actual external delivery, production Firebase settings and quota accounting are not covered by emulator tests. No deployment is part of this phase.
