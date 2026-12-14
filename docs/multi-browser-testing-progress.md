# Multi-browser emulator acceptance progress

Date: 2026-12-08. Isolated project: demo-badminton-security-tests; Auth 19099, Firestore 18080, Vite 15175. No production access. Earlier verified automation: 338 application tests, 15 rules tests, 1 lifecycle test (22 matches). See security-tests/tournament.lifecycle.spec.mjs. No staged changes made by this test session.

## Emergency handover and recovery (actual UI, resumed)
| ID | Phase | Browser / role / mode | Expected and observed | Status |
|---|---|---|---|---|
| EH-01 | 4A | Edge localhost / admin / standby | Login registers authorized device; Admin Panel opens; referee-only Primary assignment | PASS |
| EH-02 | 4A | Chrome localhost and Edge 127.0.0.1 / separate referee accounts / standby | Each registers separately; Admin list shows 3 devices and roles; restricted referee menus | PASS |
| EH-03 | 5A | Edge admin, Chrome referee | First Primary assignment dialog, epoch 1, mandatory Pull; server-confirmed no live state; confirm required and scoring enabled only after confirmation | PASS |
| EH-04 | 5A, 7A | Chrome Primary / QF1 | Match started and score 1–0 acknowledged, DevTools Offline caused actual failed Firestore requests; local 3–0 with pending and failed status, Edge standby verified 1–0 and controls disabled | PASS |
| EH-05 | 5A | Edge Admin | Stale heartbeat emergency warning explicitly mentions unsynchronized points and pending results; Esc cancellation preserves epoch 1 and mode; confirm then demotes Chrome, promotes Edge, epoch 2 | PASS |
| EH-06 | 5A | Edge 127.0.0.1 referee / new primary | Pull restores 1–0; refresh before confirmation returns mandatory Pull screen; second Pull and confirm enables controls | PASS |
| EH-07 | 5A, 7A | Edge referee / primary | Score right team to 1–1, cloud connected after acknowledgement | PASS |
| EH-08 | 5A, 7A | Chrome former primary / standby | No throttling restores network, authority-conflict displayed, scoring and publishing locked; Inspect local recovery shows 3–0 epoch 1, three rallies and one initial state | PASS |
| EH-09 | 7A | Chrome former primary / standby | Browser refresh retains conflict and compares server 1–1 revision 4 epoch 2 against local 3–0 revision 5 epoch 1; history remains; no discard | PASS |

Evidence: browser screenshots and UI states in the execution conversation, 18:09–18:14 IST. Read-only local emulator REST verification after reconnection: authority epoch 2, score teamA=1 teamB=1. Fixture tournament browser-recovery/QF1. No confirmed implementation defect from this sequence. Browser-level developer console showed expected offline network failures, followed by successful HTTP 200 channel traffic. Refresh showed normal registration transaction batchGet/commit.

Next: verify authoritative score remains stable during representative idle observation; optional additional tab-close/reopen recovery check without clearing storage or discarding local record. Physical mobile/BT/real Wi-Fi/extended event duration remain unverified. Firefox control unavailable due to browser policy; Chrome and Edge used instead.

## Continued browser acceptance
| ID | Phase | Browser / role / mode | Expected and observed | Status |
|---|---|---|---|---|
| EH-10 | 5A, 7A | Edge new Primary | DevTools Offline caused failed Firestore channels and batchGet; scored 1–1 to 1–3; pending local state; restored No throttling, three successful batchGet requests and one commit observed, cloud connected at 1–3 without changing epoch | PASS |
| EH-11 | 1–3, 7A | Chrome former Primary | 18:14:16–18:16:39 IST, 143 seconds after refresh: Network filter documents: showed only initial registration batchGet and commit (plus 2 preflight rows); server advanced to 1–3 revision 6 epoch 2, local copy 3–0 revision 5 epoch 1 unchanged | PASS |
| EH-12 | 7A | Chrome former Primary | Closed and restored only test tab; initially read-only browser lock notice, then reload reacquired lock and displayed conflict with both scores and three rallies + initial state. No record discarded | PASS (reload needed after immediate reopen) |
| EH-13 | 4A | Chrome 127.0.0.1 Viewer; Edge Admin | Viewer registered in standby; only Scoreboard/Projector/Results menu visible. Admin assigned Projector; Viewer showed PROJECTOR badge; no detailed history or scoring controls | PASS |
| EH-14 | 1, 5A | Edge Primary / Chrome Projector | Scored 1–3 to 2–3; Projector automatically displayed 2–3, A2 server, disabled scoring without reload | PASS |
| EH-15 | 6B | Edge Admin/Primary, Chrome Projector | Audio OFF by default; only eligible Primary and Projector listed; assigned Primary, transferred with warning to Projector, initialized on Projector; Primary muted; scored one rally and Chrome tab speaker indicator observed; Disable all audio reflected on Projector while score unchanged | PASS (browser audio indicator only; audible speech not independently verified) |
| EH-16 | 3, 7A | Edge Primary DevTools | At 18:19:33, about 3 minutes after reconnection, no further batchGet or commit rows after authorized recovery publication. Normal realtime channel traffic continued | PASS (representative observation) |

Final read-only emulator check: QF1 score 2–3, authority epoch 2, audio assignment deviceId null, revision 3. Both browser network controls reset to No throttling; four independent accounts on two browsers using localhost and 127.0.0.1 origins. Preserved unresolved former Primary 3–0 history. Admin heartbeat indicator is based on 120s recency, and source uses 90s heartbeat only for live Primary/Active scoring tabs (not all connected accounts); thus a Viewer/Admin may show stale heartbeat yet be connected. No changes to heartbeat or polling.

Remaining acceptance limitations: Firefox browser control blocked by policy; full browser process restart, offline pending result save/delete through browser, exact audible speech, physical mobile/projector/speaker Wi-Fi, and multi-hour real-time quota monitoring have not been individually validated in this resumed batch. Prior automated result/recovery tests and full lifecycle tests passed. No phase 8 or deployment. Local fixture left intact.

## Offline permanent results and New Match (actual Edge UI)

| ID | Phase | Expected and observed | Status |
|---|---|---|---|
| EH-17 | 3, 6A, 7A | QF1 first game ended 2-15; second game 0-14. With DevTools Offline, final point completed match 0-15. Pending result save and Match result not saved displayed; New Match blocked. | PASS |
| EH-18 | 3, 6A, 7A | Reconnected, live state automatically synchronized. Pending permanent save required Retry Result Save; successful acknowledgement enabled New Match. Read-only REST verified exactly one result and one summary. | PASS (explicit retry needed) |
| EH-19 | 6A | Match History displayed 32 scoring rallies and 34 state entries (two initial states), game scores 2-15 and 0-15. | PASS |
| EH-20 | 3, 6A, 7A | Offline completed-match Undo confirmed; game returned to 0-14, Pending result delete displayed. Reconnected; deletion acknowledged automatically. Read-only REST verified zero result and summary documents. | PASS |
| EH-21 | 3, 6A | Re-scored final point, acknowledged game completion, New Match opened Prematch Setup at 0-0 without reload. REST verified exactly one restored matchResults/QF1 and resultSummaries/QF1, even after New Match. | PASS |

Evidence interval: 18:20-18:27 IST. Network throttling disabled before leaving browser. The earlier offline result save/delete limitation is now resolved by EH-17 through EH-21. All data is isolated test data; former Primary unresolved local recovery was not discarded.

## Final local validation

- Fresh npm test: 338/338 passed.
- Prior verified emulator rules: 15/15 passed; lifecycle: 1/1 passed (22 completed matches). These were not re-run while the isolated browser session was active.
- npm run build: exit 0; Vite warning for JS bundle over 500 kB (721.67 kB minified, 224.40 kB gzip).
- npm run lint, git diff --check, git diff --cached --check: exit 0.
- No source or security-rule changes made during this resumed acceptance session; earlier staged changes remain intact. This tracker is untracked.

## Tournament creation/switch-back (actual Edge UI)

| ID | Phase | Expected and observed | Status |
|---|---|---|---|
| EH-22 | 4, 4A | Admin created Browser Switch Verification (8 teams, 15 points, edition 1) through Tournament Management; Tournament saved displayed. | PASS |
| EH-23 | 4, 5A | Make Active succeeded after completed/save/Undo/re-completion/New Match. Referee tab automatically changed tournament, gated scoring on Pull and confirmation; server confirmed no live match, no previous teams/matches/scores displayed. | PASS |
| EH-24 | 4, 5A, 6A | Admin switched back; Primary automatically changed to original tournament and required Pull and confirmation again. QF1 remained completed; Results UI retained 2-15 and 0-15, winner B1/B2. Selecting the second tournament showed no results. | PASS |

Evidence interval 18:28-18:29 IST. Original tournament restored as active. Historical result preserved, second fixture retained. No production changes.
