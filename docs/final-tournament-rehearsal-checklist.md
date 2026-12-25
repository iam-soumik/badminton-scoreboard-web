# Final tournament rehearsal checklist — deferred manual acceptance

**Not executed during Phase 10.** Perform later under explicit approval, with isolated Auth/Firestore Emulator or a separately approved non-production environment and four physical devices. Use an approved secure build and actual network/device arrangements; do not start a production tournament or expose the vulnerable development server. Automated tests do not prove physical behavior. Record date, operator, device/browser, project/build, actual outcome, unexpected behavior and evidence location. Each item begins unchecked. Mark Pass only after observation; Fail/Blocked/Not run otherwise.

## Setup

- [ ] Primary phone: approved Referee, independently authenticated registered device. Confirm display name, permission, actual mode and tab recovery lock.
- [ ] Standby phone: independent approved Referee account, ordinary Standby Scoreboard passive; no stale visible score or rally-level watch. Confirm charge/accessibility and lock.
- [ ] Admin laptop: Admin-only role, verified roster/account identities. Check menu and Readiness visibility; cannot score. Test missing/invalid device assignments through approved test fixtures rather than altering production.
- [ ] Projector: independent Viewer account, assigned Projector; correct readonly public display. Viewer and Referee cannot open Readiness/Admin guide topics.
- [ ] Verify same approved application version/build; Phase 9/9A safe update and guide. Correct tournament banner on each device. No personal data exposure or hidden restricted guidance.
- [ ] Confirm power, hotspot, charging, speaker, projector input and signed paper score sheet/pen. Confirm safe test environment before writes.
- [ ] Create isolated 16-team outdoor and 8-team semi-indoor test configurations, 15-point default. Confirm team/player validity, first-round pairings, correct configured counts. Verify duplicate Final, invalid dependency, incomplete configuration and supported bye through isolated fixtures where appropriate. Verify Readiness one-shot status and no automatic scan on tab switch, stale heartbeat advisory, unknown remote recovery, manual checkbox persistence and scope, failure/permissions, switch invalidates old results.
- [ ] Confirm quota plan with real event times and separately authorized Console usage review; no actual production write. Check physical checklist local-only; different Admin/tournament/build starts unchecked.

## Complete 15-point match and progress

- [ ] Admin assigns correct eligible Primary, devices remain role-restricted. Primary performs Pull Latest Match State and Confirm Restored State including verified no-match case. Confirm ready message. Passive Standby does not subscribe to private live updates.
- [ ] Primary opens Prematch, selects only eligible current-round pending match, validates roster, 15-point format, serving team, court and player positions, starts match. Observe no stale match data or extra leases on repeated selection.
- [ ] On Scoreboard or Projector Display, verify the initial OFF setting or saved local preference. Enable only the intended speaker, activate if requested and use Test Audio. Choose an available voice and listen for “This is a test announcement. Audio is working correctly.” Verify the saved voice after refresh, other devices muted and no replay after Pull. On service change, hear “Service over.” once and the serving side’s score first, without a player or team name.
- [ ] Score complete best-of-three match with at least three games (one each before deciding game). Test game end at 15 or deuce, win by two and cap where applicable; court swap at deciding-game 8 points, correct serve/receiver positions. Test Undo before/after point and affected court change, pause/resume, game start transitions. Verify actual realtime Primary/Projector state and history.
- [ ] Complete match, acknowledge SET RESULT, verify local save/live and permanent result acknowledgement; confirm correct immutable match, result/history, result removal/recompletion if exercising completion Undo. No New Match until acknowledged. Select New Match and next eligible pending match without page refresh. Finish current round or use prepared isolated fixture to demonstrate next-round winner selection / Final order and result persistence. Verify tournament switching only at safe match boundary and fresh new-tournament Pull/audio isolation.

## Network interruption, handover and recovery

- [ ] During an authorized active game physically disconnect Primary network, not merely a mocked flag. Observe local save status and allowed scoring only if existing safeguards permit; display stale. Record actual points. Reconnect and verify acknowledged complete history. If sync fails, exercise existing retry, no blind Manual Sync/Pull overwriting local points. Verify no new offline fresh match.
- [ ] Simulate battery/crash contingency at safe test boundary. Pause activity, note expected score/historical lineage. Admin coordinates emergency handover with replacement Referee only. Test both pre-first-match and paused/live case where appropriate; preserve old device's pending recovery. Verify old Primary loses permission, new epoch required.
- [ ] Replacement Pull and separate operator confirmation restore complete verified state including history, players, serving/court and correct game. Verify new Primary alone can score. Former Primary reconnects to Standby; stale writer rejected; any unresolved conflict remains protected. Inspect Local Recovery without deleting; test verified restore only with approved fixture. No audio replay/duplicates; recheck the intended speaker locally. Handover requires no audio reassignment.
- [ ] Disconnect/reconnect Projector, verify public state, no false live score. Test Bluetooth disconnection or muted speaker; re-pair/test actual sound on authorized device; score remains intact.
- [ ] Simulate service/quota unavailable through isolated network interruption (do not exhaust production quota). Verify meaningful status and manual paper fallback; never bypass permissions, Pull, result/recovery locks. Demonstrate correct manual score sheet and escalation for inconsistent lineage.
- [ ] Safe application update: choose Later during live/paused, pending result/sync/recovery or authority confirmation; verify no auto reload. Only at safe verified boundary explicitly confirm approved test build update. Verify recovery and current role/mode retained, no stale build or data. Test printed guide only includes permitted content.

## Recommended continuous operational soak — 30 minutes minimum

Use all four actual devices, normal battery/charger, tournament network, public projector and one designated Bluetooth output. Keep standby passive. Use test tournaments only. No artificial per-rally waits needed beyond realistic play.

| Elapsed | Activity and observations |
|---|---|
| 0–5 min | Confirm account/device/build, prepare verified match, observe Primary/Projector, one Admin readiness scan and audio test. Record initial Firestore usage counters in isolated environment if available. |
| 5–15 min | Continuous realistic 15-point scoring, pause/resume and Undo; verify serve/court, history and Projector sync, one audio output, passive Standby. Check battery/power/heat and no horizontal overflow. |
| 15–20 min | Game transition/deciding game change, brief real network interruption with local recovery, reconnect/acknowledge. Note stale display and recovery. |
| 20–25 min | Safe emergency handover, Pull/confirm, old Primary reconnect, verify restricted scoring and no replay. |
| 25–30+ min | Finish match, result ack, next eligible match and at a safe boundary one readiness refresh; verify round progression/cleanup. If match isn't finished at minute 30, continue until safe boundary; do not force completion. |

- [ ] No unexpected score/history loss, duplicate result/audio, unauthorized control, unsafe update, indefinite loading, repeated listener registration or requests. Record actual counter observations; Emulator metrics are not production billing. Review any issues before approving release.
- [ ] Verify all pending local journals and acknowledged results by actual operator; no records deleted to obtain a pass. Close sessions only after safe acknowledgement. Review quota consumption plan and paper backup.

## Sign-off

| Area | Status (Pass/Fail/Blocked/Not run) | Evidence / issue owner |
|---|---|---|
| Build/dependency remediation and approved environment | Not run | |
| Device/menu/readiness/checklist/UI and accessibility | Not run | |
| 15-point complete match, result, progression | Not run | |
| Network, authority, recovery, handover | Not run | |
| Projector and actual Bluetooth output | Not run | |
| Update guard and Guide/print | Not run | |
| 30-minute soak and actual operation review | Not run | |

Release remains blocked until connected dependency audit/remediation and all required manual acceptance checks pass, then explicit deployment authorization. Do not claim rehearsal completion from automated results.
