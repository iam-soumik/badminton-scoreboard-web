# Phase 4C - additional UI refinement and audio eligibility investigation

Date: 2026-12-14. Continued the existing staged Phase 4C presentation changes on `cc2c391` without replacing or staging them. Baseline: 361 application tests + 17 emulator security tests + 1 lifecycle test = 379 passing. No browser automation, screenshots, production Firebase interaction, deployment, commit, push or Phase 8 work.

## Home and account profile

- Retained the responsive menu grid, existing `canOpenScreen` filtering and navigation. `MainMenu.jsx`, `UiIcon.jsx` and `index.css` now use a distinct matte pastel for each menu item with meaningful SVG icons, dark text and subtle hover, pressed and focus states. Used the requested eight colors exactly and a complementary muted olive (`#CCCBB1`) for Local Recovery.
- Compact account panel above the menu displays approved account display name, then Firebase Auth display name, then Auth email. Accounts without either get a generic signed-in identity, not a guessed name. Avatar initials or user icon, approved account roles and effective device mode are separately labeled. A muted rose Sign out button retains the exact original confirmation and Firebase `signOut(auth)` call; it does not clear local recovery.
- `App.jsx` reuses the accepted existing account snapshot and Auth user. Name-only updates preserve the authorization key, role-array identity and scoring state (no Redux reset, authorization remount or device-registration restart). `userProfile.js` holds local presentation/sign-out helpers. No new Firebase reads or listeners.

## Audio investigation

The prior `AdminPanel.jsx` disable expression was `!audioControlsReady || !audioScope(liveData?.gameState)`. The device collection's `Server confirmed` label verifies only that collection; it is not proof of active match state, Admin tab ownership, or physical playback.

| Gate | Existing behavior and current explanation |
| --- | --- |
| Admin actor | Current UID must own the Admin device, the recovery tab lock must be granted and the local device must be server verified. |
| Devices | The device collection must have a server-confirmed snapshot without pending writes. |
| Tournament/live | An active tournament ID and matching server-confirmed private live snapshot are required. Server-confirmed absence becomes `{}` and is not a connection failure. |
| Session | `audioScope` requires `prematch.tournamentMatchId` or `prematch.matchId`, scoped by tournament match number and preparation session ID. Merely creating matches or assigning Primary does not create this session. |
| Busy | An assignment in progress disables controls. |
| Target | Only a Projector or the current Primary with matching authority owner/epoch/tournament qualifies. Active/Standby and obsolete Primary authority do not. |
| Heartbeat | **Not an assignment gate.** Admin heartbeat freshness threshold is 120 seconds. Initial registration refreshes the timestamp; `ScoreboardScreen.jsx` sends a 90-second heartbeat only during live scoring on Primary/Active with the recovery tab lock. Idle, paused and Projector devices can naturally have stale timestamps. This is an advisory, not evidence of disconnection. |
| Pull | Primary assignment can be recorded before confirmed Pull if an existing prepared session is present; actual Primary playback requires current authority, completed Pull and operator confirmation, verified snapshots, online state, valid recovery state and local speech initialization. |

Source trace: `AdminPanel.jsx` -> `audioManagement.js` (`audioEligible`, `audioScope`, `authorizedAdmin`) -> `deviceAuthority.js` -> `firebase/audioAssignment.js` -> `audioAssignmentTransaction.js` -> `firestore.rules` (`validAudio`, `liveWrite` path). The transaction re-reads actor, active pointer, live session and target, rejects changed preparation, and writes the single exclusive assignment plus its public projection atomically. Rules independently check trusted approved roles including Referee for Primary. `ScoreboardScreen.jsx` publishes a selected idle preparation once when Primary is ready, with durable pending-live recovery and synchronization; `useMatchAudio.js` consumes existing server-verified live snapshots, enforces assignment/scope/Pull and initializes speech on the selected device only. Assignment is supported during prepared idle, live and paused states, not before a match session is selected and published. The previous Phase 6B transaction tests explicitly cover all three supported states; the lifecycle test exercises pre-start Projector assignment using the actual adapter.

The reported combination of server-confirmed device list and named Primary with zero recent heartbeats does not establish a defect in assignment. Most likely there was no synchronized selected preparation, if Admin tab/authorization and in-progress checks were satisfied. The specific manual session's match state, tab lock and Admin verification were not observed; no production environment was accessed. No functional audio eligibility defect was established and no gate or security rule was relaxed. The confirmed UI defects were the silent disabled control, hidden ineligible devices and misleading Muted summary when state or owner was unverified.

`audioPanelState.js` and `AdminAudioSection.jsx` consolidate existing client-side gates, report all applicable blockers, show all registered devices with mode/authority eligibility, indicate server-recorded assignment vs unverified/invalid scope or owner, and explain local initialization, stale heartbeats and pending Pull. Disable All still works without a selected match when base controls are ready; it remains restricted when those controls are unavailable. Admin actions and acknowledgement/transfer confirmation are unchanged. A recorded assignment does not claim that a speaker is physically playing. Target account approval is rechecked server-side, not presumed solely from device mode; no extra account lookup was added to the UI.

### Operational steps

1. Sign in as an approved Admin in the recovery-lock-owning tab and select an active tournament. Assign an approved Referee as Primary. Assign a separate device as Projector if that is the desired speaker.
2. On Primary, open Scoreboard, Pull Latest Match State and complete operator confirmation. Select the eligible match in Prematch; wait for synchronization. It is not necessary to start scoring first.
3. In Admin Panel > Audio, select Assign audio for the eligible Primary or Projector. Resolve any listed blockers. A stale heartbeat alone does not block assignment, but verify the target is connected and the old speaker has stopped before transfer.
4. On the selected device, open the corresponding Scoreboard/Projector display and use Initialize Audio (or Test Audio if initialized); this is local and must be performed if required by the browser. Only fresh authorized events play. Reassign or Disable All when necessary. New Match/changed preparation/tournament switch revoke the previous assignment as before.

## Automated validation (actual)

| Check | Result |
| --- | --- |
| Focused menu/profile/audio Node tests | 48 passed (includes existing Phase 6B safeguards) |
| Full `npm test` | 370/370 passed, 9 tests added |
| `npm run test:rules` | 17/17 passed |
| `npm run test:lifecycle` | 1/1 passed; real app adapters across 22 matches |
| Combined | 388/388 passed, all 379 prior tests preserved |
| `npm run build` | Passed; Vite existing large-chunk warning (762.11 kB JS minified, 236.75 kB gzip) |
| `npm run lint` | Passed |
| `git diff --check` and `git diff --cached --check` | Passed; Git LF/CRLF working-copy notices only |

The nine new tests cover profile display name and email fallback, separate roles/mode/unknown state, 9 unique menu navigation targets and icons, palette contrast of at least 4.5:1, confirmed/canceled sign-out handler, audio section rendered restrictions/owner/heartbeat/initialization, prepared/live/paused eligibility, independent and combined authorization/verification/busy/session gates, and scope-bound exclusive ownership with Pull safeguards. Existing menu visibility and audio lifecycle tests remain intact.

Emulator configuration: `firebase.test.json`, demo project `demo-badminton-security-tests`, Auth `127.0.0.1:19099`, Firestore `127.0.0.1:18080`; rules and lifecycle ran sequentially. Lifecycle metrics: 22 matches (15 outdoor, 7 indoor), 754 rallies, 845 application live-write calls, 23 result saves, 1 result delete, 848 public snapshots, 4 pointer events. No additional Firestore read, listener, polling, heartbeat, scoring write or audio write is introduced by this refinement. Existing manual audio initialization and assignment transactions retain their previous verification reads and writes. These integration counts describe the test workload, not a production network trace.

## Manual acceptance outstanding (not performed)

- On Samsung S23 and desktop/tablet, check all authorized pastel tiles, text/icon alignment and focus/pressed states, portrait/landscape, no horizontal overflow, wrapping of long names/emails and combined Admin/Referee roles, all four device modes, sign-out confirmation and recovery retention.
- In an isolated emulator session, verify fresh tournament with no preparation, synchronized prepared match before Start, live and paused assignments to Primary and Projector, stale heartbeat warning, local speech initialization/Test Audio, transfer and Disable All. Confirm only the selected speaker plays, previous speaker stops (including offline transfer warning), no replay after refresh/Pull/handover/New Match, and correct restriction reasons in an unauthorized, cached or busy state.
- Physical audio playback and responsive visual acceptance remain unverified as explicitly requested. No deployment/commit/push requested or performed.

## Follow-up: greater separation between menu colours

2026-12-14: Responded to manual feedback that several pastels appeared similar. Updated only the nine home-menu backgrounds: leafy green `#A5D59A`, pink `#E5A4C5`, peach `#F4B48C`, sky blue `#8FBCEB`, turquoise `#72C9C4`, lavender `#BCA4E9`, golden yellow `#F2D36F`, light slate `#B6BDC3` and warm taupe `#D8C5AF` in menu order. Existing dark text, matte styling, icons, layout, sign out and permissions remain unchanged. Focused responsive management suite: 13/13 passed, including contrast and unique-palette tests. No browser automation or deployment.
