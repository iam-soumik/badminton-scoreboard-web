# Tournament-day operation guide — January 2027

**Planning document only. No production tournaments were created.** Use actual authorized accounts, tournament configuration, manual acceptance and release approval. This plan assumes 15-point best-of-three (format remains configurable in the app). The actual times must be confirmed with the organizer.

## Account recovery

Use **Forgot Password** at login with the registered address. Approved users can also select **Reset Password** in the Home profile and confirm the verified email. The login response does not confirm account existence. Check the inbox and spam folder. Never share the link.

Change passwords between matches after confirming score, result and local recovery status. Sign in again if prompted. Verify the account and assigned device, then follow any required Pull and recovery prompts. Preserve browser storage. A reset does not grant application access or change roles.

## Verify starts and correct an early setup

Use these controls only after the coordinated B2/B4 release. All operational devices must run the approved build. Verify the active tournament, Primary device, mandatory Pull and confirmation. Keep the scoring tab connected.

1. In Prematch choose the scheduled match. Set sides, player positions, serving team and format. **Start Match** opens a review. Read the visual left and right sides from the scoreboard, check the four names, diagonal server and receiver and any format override. Use **Back to Edit** to correct mistakes. Check verification and select **Confirm & Start** only when ready. Verify again before Games 2 and 3. The previous game winner serves.
2. Use Undo for a wrong rally. For incorrect setup in live or paused Game 1, wait for local and cloud acknowledgement. At a current combined score of five or fewer with no game or result completed, the owning Primary can use **Cancel Match** below the court. An acknowledged Undo can restore eligibility. **Keep Match** leaves play intact.
3. Confirm cancellation only to discard the current attempt. Wait for acknowledgement, the waiting display and the same fixture in Prematch. Correct positions, first serve and format, then review and confirm again. Verify a fresh timer and one 0-0 start before scoring. No winner advances.
4. If interrupted, preserve the browser and its storage. Reconnect in the original account and device, open Scoreboard and select **Check cancellation**. Retry only when the server still shows the original attempt and cancellation remains intended. Resolve any Primary reassignment and mandatory Pull. Escalate persistent conflicts to the organizer. Never clear the journal or enter the same match on another device to bypass the lock.

## Planned workload and devices

| Event | Dates (IST) | Teams | Knockout matches | Planned format |
|---|---|---:|---:|---|
| Outdoor | 1–2 January 2027 | 16 | 15 (8 PQF, 4 QF, 2 SF, Final) | 15 points, best of 3 |
| Semi-indoor | 2 January 2027 | 8 | 7 (4 QF, 2 SF, Final) | 15 points, best of 3 |

Keep four independently authenticated operational devices: Primary Referee (scoring), passive Standby Referee (reserve), Admin (management) and Projector (public display). Account role and assigned device mode are separate. Admin-only cannot score; Viewer-only cannot assign devices. No unnecessary Active Referee or spectator sessions. Do not assume a passive device's older heartbeat means it is disconnected.

## Before tournament day

1. Complete the connected dependency security audit/remediation, all manual acceptance and rehearsal checks; obtain explicit deployment/release approval. Do not use exposed vulnerable development servers. Verify the approved build/version on each device. Review deployment/rollback documentation.
2. In Tournament Management configure the actual name, venue, date, number of teams and game format. Activate the correct tournament only after existing match, result, local recovery and switching safeguards permit. Register each two-player team; create eligible first-round pairings without duplicate teams or slot labels. Configure later rounds as confirmed winners become available; Final uses the actual SF1/SF2 winners. Do not pre-create unsupported later-round participants or modify completed match identities.
3. In Admin Panel → Devices verify the actual account names, roles and device assignments. Identify the Primary and Standby by account/device rather than system name. Assign eligible approved Referee Primary using the existing authority process; set Projector separately. Primary completes mandatory server Pull and operator confirmation. A server-confirmed absent live match is valid before the first match. Never grant roles or assign Primary merely to enable controls.
4. Open Admin Panel → Readiness. Run a check at the setup boundary. Review each status; resolve blocking issues via the existing authorized screen, and investigate unknowns. A partial bracket may be expected. A successful on-demand scan does not establish continuous match state, physical availability or remote recovery. A configuration issue is advisory here; existing scoring safeguards still govern. Confirm actual Primary local sync/recovery directly.
5. Complete the separate manual checklist on the Admin device: Primary phone charged, Standby charged and accessible, Admin laptop prepared, Projector connected, stable power, internet, mobile hotspot, paired Bluetooth speaker, actual speech test, rehearsed handover/offline/Pull, verified result acknowledgement, correct tournament, approved build on every device, paper backup. Confirm only after physical test. Reset prior local confirmations each event/day or after conditions change; they are not synced to other devices.
6. Check Firebase Console Firestore Usage before play (requires separate project IAM access). Confirm actual previous usage, reset timing, plan and project, and agree the quota contingency with the organizer. Organize paper score sheets with tournament/match ID, teams, players, game score, service/court, rally sequence, referee name, timestamps and result signature; have a pen and spare power bank/cables.

## During every match

- Primary opens Scoreboard, waits for verified authority/Pull and recovery, selects an eligible match in Prematch, validates correct roster, court positions, serving team and format. Start only when ready. Score accurately, confirm court change, game transitions and results. Use Undo for mistakes; verify restored score/positions/service/history. Do not refresh or navigate away to bypass a safeguard.
- Projector opens the authorized public display and waits for verified match state. Display lag/unverified state is not the official score. Standby opens ordinary Scoreboard to wait passively. Do not open explicit live display on Standby unless intentionally needed and quota permits.
- Audio defaults OFF. On the intended device, open Scoreboard or Projector Display, turn audio ON, activate if prompted, choose a voice and use Test Audio. Check Bluetooth pairing and listen at the speaker. Mute other outputs locally. Admin cannot verify these settings remotely. Audio is optional for scoring.
- Choose a named English voice in the owning tab. Available accents depend on the browser and installed voices. Prefer a Local voice for court use. Network voices may send announcements to a browser speech provider and need connectivity. System Default follows device settings and temporarily replaces missing voices without erasing the saved choice. Confirm the voice with Test Audio after each change.
- Listen for “Service over.” followed by the serving side’s score and then the other score. The starting server is still named at game start.
- If a legacy assignment blocks retirement, deletion or configuration, use Admin Panel > Devices > Refresh match status. Check the assigned device before selecting Clear legacy audio assignment. Clearing the record leaves local settings unchanged on updated devices. Older versions may stop playing.
- Primary completes match, confirms SET RESULT and waits for local save, live synchronization and permanent result acknowledgement. Verify on Primary; inspect recorded Match Results/Match History at a safe boundary. Only after existing New Match permits, start the next eligible pending match; create the next round as winners become available. Never create duplicate result or delete recovery to unlock New Match.
- At round boundaries, check actual console usage and match acknowledgements. Use explicit Readiness Check only when needed (setup, safe round boundary, handover or after configuration changes). A normal heartbeat or cloud record cannot prove absence of local Pending operations on a remote device. Ask that operator. Do not run repeated scans during ordinary rallies.

## Quota forecast and event windows

Official references (checked 15 December 2026): [Firestore usage and limits](https://firebase.google.com/docs/firestore/quotas), [Monitor Firestore activity](https://firebase.google.com/docs/firestore/monitor-usage). Eligible free database allowance: 50,000 document reads, 20,000 document writes, 20,000 document deletes per day; daily resets around midnight Pacific. In January PST is UTC-8: approximate reset **1:30 PM IST**. The dashboard does not measure actual remaining allowance. Use Firebase Console → Databases & Storage → Firestore → Usage with appropriate project IAM; application Admin alone is not sufficient. Console reports may differ slightly from final billing/usage accounting.

| Phase 8B four-device 15-point forecast | Estimated reads | Share of 50,000 | Arithmetic headroom (not actual remaining) |
|---|---:|---:|---:|
| Outdoor normal | 21,896 | 43.8% | 28,104 |
| Outdoor maximum | 41,168 | 82.3% | 8,832 |
| Semi-indoor normal | 12,162 | 24.3% | 37,838 |
| Semi-indoor maximum | 21,068 | 42.1% | 28,932 |

The Phase 8B model assumes outdoor Jan 1 18:00–Jan 2 02:00 IST and semi-indoor Jan 2 18:00–23:00 IST. If true, outdoor lies in the window Jan 1 ~13:30 to Jan 2 ~13:30 IST, and semi-indoor in Jan 2 ~13:30 to Jan 3 ~13:30 IST: separate quota windows. Event dates alone do not guarantee this. Confirm the exact start/end and actual reset. A delay into the afternoon or early semi-indoor start may share a window. Conservative sum of two separate estimates: normal 34,058 and maximum 62,236 (exceeds the read allowance), including separately modeled reserves. Prior project usage, 21-point overrides, reconnects, recovery exceptions, dependent rules reads, extra devices and scans all affect actual usage; outbound transfer is monthly. No guarantee of capacity. No paid API, privileged credentials or Blaze activation.

A full Readiness scan reads the four tournament-local collections (teams, matches, result summaries, canonical results), one existing Admin live-state verification and one active pointer. With complete outdoor 16 teams/15 matches/15 results+15 summaries, about 63 document reads before security-rule dependencies, minimum query charges, retries or reconnect overhead. Semi-indoor 8/7/7+7 is about 31. Before first-round play fewer documents exist (empty query minimum read applies). Canonical results include history in the fetched document; the view keeps only compact identity fields. Do not run scans repetitively. These are estimates of incremental SDK read work, not billing measurements.

## Between the tournaments / end of day

- Primary checks completed result and live acknowledgement, verifies local recovery, stops score input, and takes a safe break. Admin confirms no live/paused match or pending acknowledged result blocker; verify remote operators directly. Do not force a switch if recovery is unresolved.
- Confirm quota reset and actual usage. Activate the intended next tournament only via existing safe switching. Check new authority and required Pull/confirmation, local speaker output and correct banners. Run readiness once; local physical checklist for the second tournament starts independently.
- After final: confirm all results recorded, matches/history correct, no unresolved local record, turn off audio safely, close only when safe; record actual usage and any discrepancies without altering results. Preserve paper records. Use the emergency contingency plan if any step fails.
