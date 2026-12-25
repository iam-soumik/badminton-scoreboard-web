# Phase 10L â€” Simplified device-level audio implementation report

> **Superseded requirement.** Phase 10L initially enabled audio by default. The approved 22 December 2026 follow-up changed the default to **OFF** for eligible accounts and devices without a saved preference. Phase 10N reconfirmed this decision. Saved ON and OFF settings remain valid. Earlier ON expectations below document the original implementation only.

## Baseline and scope

22 December 2026 (IST). Starting HEAD: 6dc76f0a26d32d64851d1299f1a73c06ea3dce32 (Phase 10K). Accepted previous baseline: 646 application + 34 current-rule emulator + 1 archived-rule compatibility = 681 required tests; two supplemental device pressure and tournament workloads. Existing dirty .firebase/hosting.ZGlzdA.cache is unrelated and preserved. No production access or writes. The new release is frontend-only; existing Phase 10H integrity, Phase 10I validation, Phase 10J browser identity, and Phase 10K mandatory Pull guidance are retained.

## Investigation and revised design

| Previous | Revised |
|---|---|
| Exclusive Admin assignment by tournament preparation, device mode and authority epoch | Independent local preference for each authorized browser device. Playback does not consult legacy assignment. |
| Default mute; new match may revoke assigned output | Default OFF when no explicit preference (approved follow-up); local setting survives match/tournament/mode/authority changes. |
| Initialization and Test Audio verified exclusive assignment via separate server reads | Synthetic local activation and test, no server read. Actual match audio still depends on acknowledged permitted state. |
| Admin Audio remote assign/transfer/disable | No remote preference or assignment controls. Optional explicit cleanup of a recorded legacy assignment, with safe transaction. |
| Readiness could block on invalid assignment | Physical audio is manual/advisory; mute is not a scoring/readiness blocker. |

### Persistence and ownership

- `src/utils/audioPreference.js`: localStorage key `badminton.audioEnabled:` followed by JSON array of projectId, authenticated UID and persistent browser device ID. Separate Firebase emulator project IDs are used by the existing app; separate browser profiles/incognito storage are isolated. The origin also scopes storage. Existing voice selection retains its established local voice URI storage.
- Missing preference defaults OFF without writing storage; explicit ON/OFF persists. No match, mode, tournament, version or authority is part of the key. A storage failure is shown and fails muted rather than forgetting a previously saved OFF. Failed saving cannot silently reactivate the current session.
- The existing Phase 10J Web Locks recovery/session lock is also the audio output owner. No additional lock, session document, heartbeat or ownership transfer is introduced. Both tabs can toggle local preference; storage events make the owner cancel queued/ongoing speech and baseline on re-enable. Additional tabs never invoke playback and their cleanup cancels only their own utterances (normally none). Cross-tab storage delivery is browser-local; a suspended tab cannot guarantee instantaneous response while the OS/browser suspends its JavaScript. Do not clear storage to resolve a problem; use the owning tab or existing close/reload recovery workflow.
- No central mute or remote status. Multiple different devices enabled and activated may speak the same **new** event intentionally. Keep only the intended Bluetooth speaker/projector audible in actual play. A browser restart/navigation can require a new browser activation, but not resetting the stored preference.

### Playback eligibility, controls and event correctness

- Primary: existing current authority, tournament, matching epoch and mandatory Pull/confirmation required. Private Scoreboard also retains original recovery readiness gate. No authority can be obtained through audio.
- Active/Projector: use already authorized existing live views. Passive Standby on the private Scoreboard has no continuous rally subscription and does not announce; explicitly opening permitted Projector Display (including read-only Scoreboard public view) uses the original public feed. No mode change is required just to mute. Denied, deleted and retired devices do not gain protected data access.
- `AudioPlaybackStatus`: native touch toggle with speaker/mute SVG, ON/OFF label and aria-pressed; local status says activation required, ready, OFF, or unavailable/unsupported. Voice and Test Audio remain local, System Default and available local English voices unchanged. Controls also display on loading/waiting scoreboard and public views. Responsive wrapping, 44px minimum button target, existing F11/browser fullscreen support. Hardware routing and audio volume are controlled by OS/browser.
- First appropriate trusted gesture on an owning screen may attempt activation; otherwise use **Tap to activate audio**. No automatic redirection or pull; actual SpeechSynthesis utterance start/end is required before marking activated. Browser refusal, timeout and unsupported speech are reported, with retry. Synthetic "Audio initialized." and "This is an audio test." do not replay scores. No promise of Bluetooth output until physically tested.
- Controller consumes existing verified snapshots only. Scope includes preparation token and immutable match identity; watermark, epoch, mode/view and previous-preparation checks reject stale state. Initial/hydration, mute/re-enable, reconnect, epoch/mode change, refresh and remount silently baseline. Undo/event dedup and 10-second freshness remain; pending/cache snapshots cannot announce. Coalesced snapshots speak at most newest eligible event. Existing announcement content and public projection are untouched. Manual current score/result speech retains fresh one-shot verification of scope, revision and authority and refuses stale/changed ownership. Explicit manual announcements are intentionally requested score/result, not automatic history replay.
- Readiness includes manual physical confirmation (Bluetooth paired, only intended device audible, activate if prompted); Home and How to Use align with this and handover requires no audio reassignment.

## Legacy compatibility and safety

Firestore still validates `audioAssignment` in private/public live documents, scoring updates, revocation predicates, account disabling, device retirement and deletion. These fields and rules are **unchanged**. No automatic migration or production cleanup, and no rule/schema approval is needed for this frontend-only solution.

The Admin Audio panel only displays **Clear legacy audio assignment** for a server-verified recorded assignment. It states that this is not a local mute, and old cached builds may stop audio. Authorized owning Admin must review fresh state. Existing transaction reads actor, active pointer and live document; clear is guarded by expected legacy revision and preparation scope so concurrent changes cannot silently clear the wrong record. Existing atomic private/public projections are preserved. The existing server rules and retirement/account/device protections remain authoritative; blockers now direct the operator to Admin Panel > Audio. No unsafe local removal/automatic deletion of assignments or recovery journals. Existing automatic revocation on authority/mode/match scope changes and safe tournament switching remains unchanged. Structural configuration retains its previous safety block for loaded matches and legacy assignments; the message distinguishes the two and identifies the existing clear action. An inactive legacy tournament can be safely activated only if existing switching gates permit it; otherwise retain the restriction. Legacy direct API assignment remains supported by existing rules for old clients; it cannot control updated clients' local preference. Refresh all operating devices to the same approved release in a safe maintenance window. No old-bundle compatibility promise for the new local audio semantics; an old bundle still uses its exclusive assignment.

## Quota

| Operation | Additional Firestore operations |
|---|---:|
| Read preference/open toggle, change preference, browser activation, voice selection, Test Audio, storage event | 0 read / 0 write / 0 delete |
| Automatic live announcements | 0 additional reads, writes, listeners, heartbeat cycles or polls |
| Manual current-score/result announce | Existing one server-document read per explicit request (unchanged) |
| Explicit legacy cleanup, only when needed | Existing on-demand Admin verification (one live document before and one refresh after) + existing transaction actor/pointer/live reads (3) and private/public writes (2); no additional automatic work |

Rule-dependent reads for actual existing transactions are unchanged; emulator counts are not production billing. Activation/Test previously each required one live-document read; those requests are removed. No new listener in Scoreboard or Projector and no added per-rally operations. Passive Standby optimization remains unchanged. Existing temporary Firebase dependency exception is unaffected; no new packages.

## Modified files (implementation)

- src/App.jsx; src/pages/ScoreboardScreen.jsx; src/pages/ProjectorView.jsx â€” pass scoped identity, actual tab ownership, show local controls while waiting, use existing feeds.
- src/utils/audioPreference.js (new); src/utils/useMatchAudio.js; src/utils/audioManagement.js; src/utils/speak.js â€” local state, ownership, controller and speech adapter.
- src/components/AudioPlaybackStatus.jsx; src/components/AudioVoiceSelector.jsx; src/index.css â€” accessible local control, truthful activation and responsive styles.
- src/pages/AdminPanel.jsx; src/components/AdminAudioSection.jsx; src/utils/audioAssignmentTransaction.js â€” legacy-only cleanup, explicit concurrent revision/preparation check.
- src/utils/accountPolicy.js; src/utils/adminDeletion.js; src/utils/tournamentConfiguration.js; src/utils/audioPanelState.js â€” actionable legacy blocker and cleanup wording only.
- src/pages/MainMenu.jsx; src/utils/tournamentReadiness.js; src/utils/readinessPlanning.js; src/utils/guideContent.js â€” local audio guidance and manual readiness.

## Regression changes

The default-ON expectations in this original test inventory were superseded. The [approved follow-up](#approved-default-off-follow-up-22-dec-2026) records the revised tests.

Deliberate changes to superseded expectations; no previous test case is removed:
- src/utils/audioManagement.test.js: default ON for Primary and Projector; independent mute instead of remote transfer/off; passive Standby remains silent; legacy assignment predicates/authorization, transactional revocation and scoring mutation invariants retained. Speech adapter no longer calls global cancel before first own utterance. New legacy clear race test.
- src/utils/finalMatch.test.js: default ON without assignment, duplicate event suppression and legacy New Match revocation retained.
- src/utils/voicePreference.test.js: local mute replaces remote revocation; voice, stale callback and browser refusal assertions retained.
- src/utils/useMatchAudio.test.js: local synthetic initialization/Test Audio require no read; actual onStarted signal required for ready. Existing cache/pending/tournament/authority/no-replay and voice behavior preserved; prior preview-read race is now checked on explicit manual score verification, while actual test is local. Adds cross-tab mute/unmute and unsupported browser coverage.
- src/components/audioVoiceSelector.test.js: local enabled owning status replaces selected assignment; verifies toggle semantics, speaker icon, touch target, current voice/test buttons and both screen integrations. src/components/responsiveManagement.test.js, adminSortingViews.test.js, inlineValidation.test.js: legacy-only cleanup action, identity, sorting, heartbeat, restriction severity and disabled cleanup instead of obsolete assignment buttons.
- src/utils/phase10bTournamentConfiguration.test.js: retains the structural restriction and verifies actionable wording for a legacy assignment.
- src/utils/phase10Readiness.test.js: audio is manual, including invalid legacy field; prior result safety remains. src/utils/phase9aGuide.test.js: audio help permitted on public display for approved roles independent of mode; role boundaries maintained. src/utils/deviceIdentity.test.js and src/components/phase10cMobileScoreboard.test.js: wiring recognizes new scoped identity/ownership props; original single owner, read-only and compact display assertions retained.
- src/utils/audioPreference.test.js (new): six cases covering default ON without writes, persisted OFF, environment/account/device/profile isolation, cross-tab change and cleanup, denied storage, local mode and Pull eligibility, multi-device event ownership and no replay across mute, new match and handover.
- security-tests/phase8-devices.spec.mjs: legacy assignment transaction compatibility still exercised. Local preferences deliberately mute other projectors for the intended single-speaker workload; dedup keys are per device rather than globally exclusive, and original projection, convergence, unauthorized, handover, offline, workload and registry assertions retained. Independent multiple-device playback is covered by new application test.
- security-tests/phase8-metrics.mjs: optional PHASE8_METRICS_DIR permits external test evidence after Windows rejected a checkpoint file open. Default historical metric path remains unchanged; no application/runtime changes.

## Validation so far

Initial targeted 152/152 plus hook 13/13; another targeted run found obsolete guide mode assertion, corrected. Final combined targeted 79/79; phase10c compact Scoreboard/public Projector targeted 7/7. First full application 655/656 had an outdated Projector prop-list regex; updated to assert the new existing recoveryScope prop without changing the functional assertions. Final consolidated application **656/656** (646 prior + 10 added). A late focused legacy-blocker wording audit passed 82/82, then release validation confirmed the same 656/656. ESLint PASS; production build PASS (179 modules; JS 945.29 kB / 295.38 kB gzip; CSS 49.28 kB / 10.75 kB gzip; existing >500 kB warning). Local production artifact verified: version 0.9.0, build ID e2d34e66-2e63-48d2-8501-76ae0b1dfa59, HEAD 6dc76f0a26d32d64851d1299f1a73c06ea3dce32, dirty=true, project badminton-tournament-nasibpur. No Hosting deployment performed.

The 22-match lifecycle passed with 754 effective rallies, 845 live-write calls, 23 result saves, one deletion, and 848 public snapshots. Outdoor 15 matches, 544 rallies; indoor 7 matches, 210 rallies. These are emulator adapter observations, not production billing. The optimized normal15 workload also passed: Outdoor 15/15 matches, 750 effective rallies, 824 live-write calls, 16 result saves/one deletion; Indoor 7/7 matches, 356 effective rallies, 392 live-write calls, eight result saves/one deletion. Independent public playback on the enabled projector generated 786 and 373 announcements, respectively; these counts are events attempted by the model controller, not audible hardware evidence. Archived compatibility 1/1 passed. Supplemental device-pressure retry passed 1/1.

## Physical acceptance checklist (not performed)

Use controlled test tournament or maintenance window; preserve recovery journals.
> **Superseded acceptance expectation (historical only).** On intended Primary, Active, Projector and public Viewer views with no saved preference, ON appears; on devices with OFF, opt-in persists across refresh/restart/sign-out/in/new match/tournament/role-mode/build/reconnection.

- [ ] Verify Audio OFF for each eligible account and device with no saved preference. Verify saved ON and saved OFF separately after reopening the app. Check browser activation and physical output separately on the intended speaker.
- [ ] Android/iOS Chrome/Safari where browser capabilities permit, desktop Chrome/Edge: browser activation prompt if required; status only ready after playback starts; deny/block speech and retry. Select System Default/available English voice and Test Audio; check actual selected sound and Bluetooth output.
- [ ] With four operating devices, mute all but intended Bluetooth/projector; then deliberately enable two distinct eligible devices and confirm both play new events. No Admin permission required to toggle. No remote mute or misleading assignment control.
- [ ] Alternate tab/window same browser ID: preference sync both ways, mute cancels current/queued speech, no competing playback, inactive close does not interrupt owner, safe close/reload only. Sign out/reconnect/account switch preserve independent settings.
- [ ] Passive Standby private Scoreboard no rally announcements, explicit permitted Projector Display does announce. Pending Pull/confirmation and unresolved recovery do not enable Primary scoring or playback early.
- [ ] Live/paused, Undo, 15/21 point match, service-over/tied scores/court changes/game/final result, next match, handover and offline recovery: new events only; no stale replay on refresh, activation or restore. Compare actual scores and acknowledgement.
- [ ] Portrait 320/360/390/412px, landscape, desktop and browser fullscreen (F11): controls wrap/readable, no horizontal overflow, toggle and activation/test touch targets and accessible names. No automated physical browser geometry or Bluetooth audio claim.
- [ ] Admin readiness does not block due to mute; clear a verified legacy assignment only if needed; existing deletion/retirement and recovery protections still block unsafe operations. Old cached build behavior differs; update all participating devices.
- [ ] Verify existing version/update/navigation interlocks, complete match and result acknowledgement before maintenance.

## Deployment and rollback

Hosting-only candidate, no Firestore rules or schema changes, no migration. After explicit approval and completed gates, coordinate maintenance window with no live/paused match, pending sync/result/recovery or authority handover. Confirm `npm run verify:production` and build ID; only after approval `firebase deploy --only hosting --project badminton-tournament-nasibpur`. Verify all device builds, enable intended speaker and mute unintended devices, complete physical checklist before using during actual tournament. For rollback use explicitly approved known-good Firebase Hosting release through release history during safe maintenance, preserving device identity, local preferences and recovery journals. Old release ignores new local preference, requires old exclusive assignment/activation; configure its intended output using its old UI only if rollback is approved. Do not restore rules or modify production data as routine rollback.


## Consolidated required emulator gates

All current-rule specifications ran in separately initialized loopback Auth/Firestore emulators, project demo-badminton-security-tests. Archived pre-10H rules ran separately from the previous temporary archived rules copy, with explicit archived test flag. No production connection.

| Gate | Passed |
|---|---:|
| Authenticated bootstrap / concurrent identity | 8/8 |
| Firestore authorization | 10/10 |
| User management (isolated retry) | 4/4 |
| Tournament Readiness | 1/1 |
| Phase 10E deletion and retirement | 2/2 |
| Phase 10F synchronization, swapped match and recovery | 1/1 |
| Phase 10G registration | 1/1 |
| Phase 10G tournament | 1/1 |
| Phase 10H registration integrity | 2/2 |
| Phase 10H migration compatibility | 2/2 |
| Phase 8B authority, audio, recovery and passive Standby | 1/1 |
| Full 22-match lifecycle | 1/1 |
| **Current-rule total** | **34/34** |
| Archived pre-10H rules | 1/1 |
| Required application + emulator total | **691/691** |
| Supplemental optimized normal15 workload | 1/1 |
| Supplemental device pressure (external metrics retry) | 1/1 |
| **Total distinct tests incl. supplemental** | **693/693** |

First user.management run was 3/4: simultaneous approval hit the existing "Registration is no longer pending" guard in unchanged manageAccount transaction (src/firebase/userManagement.js:43). This is an observed concurrent idempotency failure, not an unauthorized grant; no new account logic was introduced and the same unmodified test and rule assertions passed 4/4 on isolated retry. Do not infer that the timing-dependent issue can never recur. If encountered in tournament account setup, refresh the account list and verify approved roles before retrying; no authorization bypass. Review separately after the tournament if reproducible.

First device pressure attempt reached all larger client populations but Windows returned UNKNOWN (-4094) opening docs/phase8-metrics/devices-progress.json at its checkpoint writer, before long idle and recovery phases. No application assertion was reported at that failure. The test-only metrics utility now supports PHASE8_METRICS_DIR for external evidence, and the same test was rerun there and passed 1/1 without reducing durations or safety assertions. All historical metrics restored byte-for-byte (0 SHA-256 mismatches; Git diff for docs/phase8-metrics clean). Validation directory: C:/Users/Admin/AppData/Local/Temp/phase10l-validation-20261222-210316. Logs include first attempts and retries, and original/generated/retry metric directories.


## Final pressure gates and release recommendation

Device pressure retry completed 1/5/10/20 independent SDK client populations; 120,005 ms idle with 0 reads, writes, deliveries or transaction attempts, 107 existing adapter listeners; modeled heartbeat 90,077 ms and exactly 2 eligible writes. 20 authority handovers, 3 offline recovery cycles, 13 expected unauthorized-operation denials, 9 legacy audio transfers, selected simulated local speaker announced new rapid events (2), 0 active listeners after cleanup. These are isolated simulator/adapter measurements, not production billing, actual mounted-browser timer measurement or physical audio tests. No updates to original historical metric documents; retry evidence in retry-metrics folder.

| Final gate | Result |
|---|---|
| Required app tests | 656/656 |
| Current rules/integration | 34/34 (one isolated retry) |
| Archived compatibility | 1/1 |
| **Required distinct tests** | **691/691 (681 prior + 10)** |
| Supplemental device pressure | 1/1 (external evidence retry) |
| Supplemental optimized normal15 Outdoor/Indoor | 1/1 |
| **Total distinct including supplemental** | **693/693 (683 prior + 10)** |
| ESLint (including test-only output option) | PASS |
| Vite production build + artifact verification | PASS, build e2d34e66-2e63-48d2-8501-76ae0b1dfa59 |
| Git diff / staged state / protected files | PASS |
| Actual mobile viewport, physical speaker and browser profile acceptance | NOT PERFORMED |

**CONDITIONAL GO — Hosting-only release candidate**, contingent on explicit deployment approval and completion of physical acceptance during a safe maintenance window before tournament play. The isolated retries passed all assertions; retain the observed transient concurrent account-approval issue for separate follow-up rather than claiming it has been fixed. No production change, rule deployment, schema change, dependency change, production migration, commit, push, or Phase 11. Existing Hosting cache was already modified when work began and remains preserved. The report and progress file are new untracked repository documents.

## Approved default-OFF follow-up (22 Dec 2026)

The user superseded the initial default-ON requirement. The local preference now reads only the stored value `on` as enabled; no saved value (or an invalid value) is muted without writing storage. Existing explicit `on` and `off` settings remain intact; there is no reset or migration. The same toggle explicitly enables audio and requests browser activation as before. Independent devices, multi-tab ownership, event baselining, voice selection and Test Audio are unchanged.

Modified runtime files: `src/utils/audioPreference.js`, `src/components/AdminAudioSection.jsx`, `src/pages/MainMenu.jsx`, `src/utils/guideContent.js`, `src/utils/tournamentReadiness.js`. Updated UI assertions in `src/components/inlineValidation.test.js` and `src/components/responsiveManagement.test.js`; updated the preference expectations in `src/utils/audioPreference.test.js`, made existing playback cases explicitly opt in in `src/utils/audioManagement.test.js`, `src/utils/finalMatch.test.js` and `src/utils/useMatchAudio.test.js`, and added an actual-hook test proving silence before opt-in, successful activation, no historical replay and zero Firestore reads. Earlier default-ON test results above document the original Phase 10L validation, not current behavior.

Targeted tests: 127/127; consolidated application tests: 657/657 (one additional test); ESLint, production build and local artifact verification passed. Local version 0.9.0, build ID `4fc5dcbf-d77c-4206-a465-3ad1db1d8f0d`. Existing Vite bundle-size warning remains non-blocking. The previous 35 required emulator and 2 supplemental passes were not repeated for this local preference/UI-only adjustment; no security rules, schema, authority, synchronization, recovery, scoring or Firebase I/O changes. Physical validation: on a browser/account/device with no saved preference confirm OFF, enable on the intended speaker, confirm activation and Test Audio, verify saved preference survives refresh and another device stays muted. CONDITIONAL GO for Hosting-only deployment after explicit approval and physical acceptance; no production modifications or deployment performed.

## Follow-up: spoken Deuce suffix removed (22 Dec 2026)

Tied scores in both scoring formats are now announced without the word Deuce. The announcement formatter and its legacy public-event reader remove the former suffix; event identity, deduplication, scoring, court changes, result persistence, authority and Firestore operations remain unchanged. No migration of stored records is required. Tests: targeted 85/85, consolidated application 659/659, ESLint, production build and local verification passed. Build ID `5a86fe28-9763-41da-9a14-646a74452c99`. Hosting-only deployment; physical speaker acceptance remains pending. No emulator rerun or production actions for this localized announcement text change.
