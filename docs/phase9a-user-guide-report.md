# Phase 9A — Role-based User Guide & Ready Reckoner

**15 December 2026** | Baseline `d4e4af3` (Phase 9) | Implementation and automated validation complete; manual acceptance pending.

## Delivered help

An approved account can open **How to Use** from Home. The guide presents the actual account role(s), resolved device mode and existing application build version. Topics cover Admin setup, tournament/team/match management, accounts, device assignments, audio assignment, Primary preparation, both scoring formats, service rotation, games, corrections, history/results, read-only modes, offline recovery, handover and update safety. Quick Start and Emergency Ready Reckoner organize the instructions. The guide distinguishes actual controls from system/browser operations, such as pairing a Bluetooth speaker and browser fullscreen. Local help remains readable within an already loaded session without fetching content; a cold offline login is not newly supported.

| Actual account/device | Visible scope | Excluded scope |
| --- | --- | --- |
| Admin only | Admin setup, tournament/team/match management, users, device/audio assignment, results, detailed history, authorized public display and update help | Referee scoring and local score recovery |
| Referee / Primary | Match creator (no Admin delete), mandatory Pull, Prematch, scoring, Undo, match completion, 15/21-point rules, results/history, local recovery, Primary audio when assigned, emergency and update help | Admin controls |
| Referee / Active | Match creator, read-only live monitor, conditional promotion/Pull, rules, history/results, recovery, public display | Primary operation until promotion; Admin controls |
| Referee / Standby | Passive waiting, conditional promotion/Pull, rules, history/results, local recovery, optional explicit public display | Primary operation until promotion; Admin controls; no claim of continual rally synchronization |
| Viewer / Standby or Active | Public scoreboard/display, results, applicable read-only mode, troubleshooting and update help | Admin, referee scoring, private history, local recovery, assignment and mutation steps |
| Assigned Projector | Public display and local audio initialization/troubleshooting, plus authorized account topics only | Scoring and administration unless separately authorized; Primary scoring instructions require Primary mode |
| Admin + Referee | Union of permitted features subject to resolved mode; primary-only instructions only in Primary | No additional privileges or role preview |
| Pending, unapproved, disabled, signed out | No guide menu, route, content, search or print | All guide topics |

Device mode is not authorization. Unknown or impossible mode does not reveal mode-specific operational help. The browser cache is not a source of new privileges. Guides are bundled nonsecret instructional text; UI filtering is not a server security boundary, and Firestore authorization remains the existing rules. Pure client data is not a guarantee against someone examining the JavaScript bundle or retaining a PDF printed before a subsequent role revocation. The app does not retain copies of printed PDFs.

## Source changes

- `src/utils/guideContent.js`: 38 editorial topics, restricted by actual feature, account permission and/or mode. Stable IDs, keywords, procedure steps, prerequisites, expected outcomes and safety warnings.
- `src/utils/guideAccess.js`, `guideContext.js`, `rolePolicy.js`: single permission/route/mode projection, filtered topic lookup, group and local search. No role switch or guide-specific authorization model.
- `src/App.jsx`, `src/pages/MainMenu.jsx`, `src/pages/UserGuideScreen.jsx`, `src/components/UiIcon.jsx`, `src/index.css`: authorized navigation, menu icon/pastel entry, responsive accessible details and search, explicit native A4 print and full permission-filtered print content. Existing menu and account handling retained.
- `src/components/GuideHelp.js`, `PrematchPanel.jsx`, `AdminAudioSection.jsx`; `src/pages/ScoreboardScreen.jsx`, `ProjectorView.jsx`, `AdminPanel.jsx`, `OfflineRecoveryScreen.jsx`: native in-place help, same authorized topic body, no navigation or action execution.
- `src/components/VersionManager.jsx`, `src/utils/versionContext.js`: relocate existing notice through a visual outlet within the authorized App subtree so its contextual help uses the same role filter; existing notice still available before login, without restricted guide content. No changes to manifest checking, explicit confirmation, reload logic, durable safety guards or polling. The guide is not a new update-safe route: return to the appropriate existing verified safe screen before updating. This intentionally avoids bypassing Phase 9.
- `src/utils/phase9aGuide.test.js`: 14 new tests. Existing `responsiveManagement.test.js` expectations extended for tenth menu item and its accessible contrast. Existing `tournamentDataCache.test.js` fixture resolves the new pure help component; all old Prematch assertions remain intact.

## Firestore and subscription comparison

| Resource | Before | After while using guide |
| --- | --- | --- |
| Auth and appUsers approval | Existing account watch and existing focus/online reconciliation | Unchanged; guide receives current approved roles via context |
| Registered device status / heartbeat / recovery tab lock | Existing session infrastructure | Unchanged; guide reads resolved mode from App, not a new subscription |
| Active tournament pointer/config | Existing active tournament provider for ready session | Unchanged; no extra provider or watcher |
| Phase 7 team/match/result lease | Only existing consumer screens request shared cache | Guide requests no lease, and contextual help leaves current consumer mounted |
| Private/public live state | Existing mode- and screen-dependent listeners | Guide itself registers none; scoring/display help retains the pre-existing screen subscription |
| Admin roster, audio, history/results data | Existing scoped operations | Guide does not access any of these data sources |
| Guide search, topic expansion, print markup | Not available | Local render/state only; zero new Firestore operations, listeners, polling or heartbeat changes |

Print uses browser print lifecycle, not direct PDF generation or storage. Existing browser focus/visibility reconciliation may still run under its pre-existing conditions; no guide-specific operations were added. No billing claims made from Emulator callbacks (these are SDK/integration measurements, not a cloud billing export).

## Actual automated validation

| Command / validation | Result |
| --- | --- |
| `node --test src/utils/phase9aGuide.test.js src/utils/tournamentDataCache.test.js src/utils/phase8bOptimization.test.js src/utils/phase9Version.test.js` | 115 passed, 0 failed |
| `npm test` | 463 passed, 0 failed (449 preserved; 14 added) |
| `npm run test:rules` | 18 passed, 0 failed |
| `npm run test:lifecycle` | 1 passed, 0 failed; 22-match real application adapter integration |
| `firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase8b-optimization.spec.mjs"` | 1 passed, 0 failed |
| `npm run build` | passed (156 modules); Vite large-chunk advisory, 823.30 kB minified JS / 256.27 kB gzip |
| `npm run verify:production` | passed; verified local production artifacts and immutable manifest, no deployment |
| `npm run lint` | passed |
| `git diff --check`, `git diff --cached --check` | passed; Git may report line-ending conversion advisories on Windows |

All Firebase integration tests were run only with isolated Auth/Firestore emulators using `demo-badminton-security-tests`. No browser execution, screenshots or physical device tests. Focused guide tests exercise role/mode matrices, strict topic resolution, role union, promotion/demotion, direct restricted identifiers, search, actual React static rendering, full permitted print contents, explicit print handler, logout/revocation rerender, native contextual disclosures, content catalog integrity, absence of data access dependencies and real scoring engine cap behavior. Existing Phase 7 tests cover Primary-only lease, cache reuse, stale data rejection, server verification and tournament isolation. Existing Phase 9 tests cover safe updates and no automatic reload. These are automated code-level checks, not manual browser acceptance.

### Measured integration observations
- Tournament lifecycle: 22 completed matches (15 outdoor, 7 indoor), 754 scoring rallies, 845 live write calls, 23 result saves and 1 result removal. 848 public snapshots; largest measured private live document 133,656 bytes and public document 2,055 bytes. This is measured existing lifecycle behavior, not new guide traffic.
- Four-device test: 2 handovers, ordinary Standby callbacks 0, recovery exception callbacks 2; during the measured rally window 6 private and 6 public deliveries, Admin reads 0, Standby reads 0. One of two competing Primary assignments succeeded; revocation confirmed. 9 listener starts, 9 stops, 0 active at end and 0 listener errors; no retries measured by the adapter. See `phase9a-metrics/phase8b-modes.json` and `phase9a-metrics/tournament-lifecycle.json`. Prior tracked Phase 8 metrics restored byte-for-byte after the test generated its new measurements.

## Remaining manual acceptance (not executed)

- [ ] Log in as actual approved Admin-only, Referee-only, Viewer-only, and multi-role accounts. Confirm their home menu, guide tabs/topics, search results, contextual help and printed contents are correct; pending/disabled/signed-out users must not see the guide.
- [ ] On authorized Referee, verify mode transitions Standby -> Primary -> Active or demotion, ensuring guidance changes and mandatory Pull still works. Verify standby instructions distinguish ordinary passive view from explicit public Projector Display.
- [ ] Open the guide on desktop/tablet/mobile, including Samsung S23. Verify menu icon/colors, touch targets, wrapping, native keyboard expansion, visible focus, emergency lookup and search no-result handling. Confirm no scoring control layout obstruction when contextual help is open; close it freely without navigating.
- [ ] Print/Save as PDF on actual browser, inspect A4 layout, page breaks, readable text, build/version and role/device labels, expanded permitted sections, no account-restricted topics, no underlying app chrome. Verify printing with a search active still prints full *permitted* guide. Native browser print behavior can vary.
- [ ] Test in-place help during fresh Primary Prematch, mandatory Pull/confirmation, active scoring, paused match, recovery conflict, Projector and Admin device/audio management; ensure no interruptions, reset, score changes or new Firestore operations from help.
- [ ] Check update notice before and after sign-in and on scoring/admin/display screens; contextual help must not make an unsafe Update now available. Verify role revocation and logout remove guide content, search state and print markup from the app after account update; previously exported PDFs cannot be revoked.
- [ ] Verify ordinary offline loaded-session help and correct reconnect/recovery guidance on actual devices. Audio output and Bluetooth remain physical-device checks. Verify no new cloud operations using appropriate isolated test environment/network inspection, not production writes.

## Scope and verdict

**PHASE 9A IMPLEMENTED — ROLE- AND MODE-FILTERED GUIDE AND READY RECKONER AUTOMATED VALIDATION PASSED — MANUAL ACCEPTANCE PENDING.**

No production data/rules change, deployment, commit, push, dependency upgrade, browser automation or unrelated phase changes. Scoring, permissions, device eligibility, cache, offline recovery, audio, tournament isolation and safety rules remain unchanged. Existing build-size advisory is not remediated in this scope.
