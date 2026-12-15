# Phase 10D — Basic announcement voice selection report

Date: 15 December 2026. Baseline: `4cfcc30abd85578f05cf0dc3d3503c39c2d1b93e` (Phase 10C). Existing application baseline: 508 tests. The initially modified `.firebase/hosting.ZGlzdA.cache` is unrelated and was preserved.

## Architecture and implementation

- `src/pages/ScoreboardScreen.jsx` and `src/pages/ProjectorView.jsx` already use `src/utils/useMatchAudio.js`. The same existing confirmed live-state snapshots drive `createAudioController` (`audioManagement.js`), which handles assignment/scope, current authority and confirmed Pull, device eligibility, online state, initialization, revision/event watermarks, and cancellation. `src/firebase/audioAssignment.js` and `src/utils/audioAssignmentTransaction.js` perform the Admin-authorized transaction. None of their eligibility or persistence logic is changed.
- `src/utils/speak.js` remains the browser-only Web Speech API adapter. A preference is resolved only when a new utterance is created. System Default leaves `voice` and `lang` unset and preserves the existing rate (0.9). A chosen voice uses the actual current `SpeechSynthesisVoice` object and its language. Existing newest-event cancellation and maximum speech duration remain; completed utterances clear their timeout and stale completion callbacks do not clear the newer utterance's busy state.
- `src/utils/voicePreference.js` discovers actual browser voice names and language tags from `speechSynthesis.getVoices()`, deduplicates by `voiceURI` and groups Indian (`en-IN`), British (`en-GB`), American (`en-US`) and other English voices. Multiple available voices within an accent are retained without guessing gender. Non-English and explicitly remote (`localService === false`) voices, and entries without a stable URI, are excluded. If a browser omits `localService`, its English voices can be listed; the system cannot independently guarantee the browser/OS's internal connectivity requirements. No external speech API, injected voice list or new internet dependency is introduced.
- `src/components/AudioVoiceSelector.jsx` mounts alongside Initialize/Test Audio in the existing `AudioPlaybackStatus` only if `audio.selected` (confirmed eligible audio owner). The native select wraps via scoped responsive styles in `src/index.css`; long names remain constrained to the control width. An initial voice query and one `voiceschanged` subscription per mounted selector handle asynchronous loading. The subscription is removed on unmount, including assignment loss; no polling.
- The stable URI is written only under `badminton.announcementVoiceURI` in browser `localStorage`. It is a browser-origin/device preference, not tied to a tournament or account record or synchronized between devices. Selecting System Default removes that key. Refresh restores the URI; an unavailable/missing voice leaves utterance voice/language at the existing system default while retaining the preference for later asynchronous discovery or voice installation. An empty list shows System Default and a truthful note; denied storage falls back to the current screen's in-memory selection. Changing voice never cancels speech, reinitializes playback, changes match state or observes/replays the live snapshot.

## Test Audio and playback safety

Previously, the button labeled Test Audio was wired to the same initialization handler and played "Audio playback ready.", including cancellation of previous speech. Once initialized, Test Audio previews **"Service over. Eight, five. Game point."** using the chosen voice. The follow-up below changes the initialization utterance to **"Audio initialized."**. Both actions retain existing playback authorization and update-gate protections.

Test Audio now checks idle playback before making the **existing** one-time server read. It verifies fresh assignment, scope, device state and initialization against the current input, and verifies that the listener has caught up to the game/assignment revisions. If audio becomes busy during verification, verification is stale, live state is pending, or the current revision has not reached the controller, the preview is refused with guidance instead of canceling or skipping a rally. It calls the existing controller's `manual` method only when already ready, without advancing the event watermark. Revocation or verification failure continues to suspend playback in accordance with existing safety. Normal scoring announcements can supersede a preview; the preview cannot supersede an already active announcement. No queued preview, duplicate/replayed events, new audio assignment, or scoring changes.

## Changed files

| File | Purpose |
| --- | --- |
| `src/utils/voicePreference.js` | Native voice enumeration/filtering, local URI preference, fallback and event cleanup |
| `src/utils/speak.js` | Resolve preference per utterance, track busy playback/timeout safely |
| `src/utils/useMatchAudio.js` | Expose preference, separate safe Test Audio from initialization, keep confirmed assignment checks |
| `src/components/AudioVoiceSelector.jsx` | Compact accessible native Voice dropdown |
| `src/components/AudioPlaybackStatus.jsx` | Render selector/test only for selected device |
| `src/index.css` | Scoped responsive selector styles |
| `src/utils/voicePreference.test.js` | Eight voice discovery, persistence, fallback and controller/output regressions |
| `src/utils/useMatchAudio.test.js` | Four real hook preview/authorization/race regressions; preserve original tests |
| `src/components/audioVoiceSelector.test.js` | Four real component tests for authorized UI, labels, cleanup and actions |
| `docs/phase10d-voice-selection-progress.md`, this report | Implementation and validation record |

## Automated validation (verified locally)

| Command | Result |
| --- | --- |
| `node --test src/utils/voicePreference.test.js src/utils/useMatchAudio.test.js src/utils/audioManagement.test.js src/utils/audioPanelState.test.js src/components/audioVoiceSelector.test.js src/components/responsiveManagement.test.js` | 68 passed, 0 failed |
| `npm test` | **524 passed**, 0 failed, 0 skipped; 16 added, previous 508 preserved |
| `npm run build` | Passed, Vite 7.3.8, 163 modules transformed; CSS 45.31 kB (gzip 9.92 kB), JS 864.29 kB (gzip 269.98 kB) |
| `npm run verify:production` | Passed, local production artifacts (version manifest and assets) |
| `npm run lint` | Passed |
| `git diff --check` / `git diff --cached --check` | Passed |

Existing build warning: JS chunk over 500 kB. npm warned of unrecognized environment config `http-proxy`. No dependency changes or build optimizations. Tests use simulated Web Speech API voices/utterances and fixture Firestore snapshots/reads; they do not establish actual installed voice inventory, audible sound quality, OS behavior, or Bluetooth delivery. No browser automation or emulator security/integration suites were run in this scope. No production Firebase connection or write occurred.

## Firestore impact

| Operation | Additional reads | Additional writes |
| --- | ---: | ---: |
| Voice discovery / `voiceschanged` | 0 | 0 |
| Voice selection / preference restoration | 0 | 0 |
| Normal rally announcement with chosen voice | 0 | 0 |
| Initialize Audio (as before) | 0 (existing one-time verification read remains) | 0 |
| Test Audio while idle (as before) | 0 (existing one-time verification read remains) | 0 |
| Test Audio while already busy | 0 (now skips the existing read) | 0 |

The existing hook tests instrument `getDocFromServer` and validate counts and refusal on unauthorized/uninitialized/busy playback. No new Firebase imports, listeners, queries, transactions, writes, polling or heartbeat changes. No rule, scoring, match persistence, recovery, authorization, role, or tournament cache changes. These are source and isolated regression findings, not a production traffic measurement.

## Remaining manual acceptance

1. On the assigned Primary and Projector independently, confirm the dropdown occupies the existing audio control row on desktop and wraps safely on mobile; other devices stay muted without a selector.
2. Confirm actual installed English voices appear with the browser-provided names and language tags (inventory varies by browser/OS). Try System Default and any locally installed Indian/British/American/other English voices; verify audible pronunciation with Test Audio.
3. Refresh, reinitialize and confirm selection restoration without historical speech; choose System Default and confirm the prior behavior. Test an unavailable/removed voice and devices exposing no local English voices.
4. Change voice during a match and verify that the current announcement finishes unchanged, next fresh announcement uses the new voice, no replay or duplicate announcements occur, and Test Audio never interrupts existing authorized speech.
5. Pair and test Bluetooth speaker/output routing, offline/reconnect, authority handover, audio transfer/Disable All, new match and tournament switch using the established acceptance procedure.

Availability depends on OS/browser and installed speech packs. Explicit remote voices are intentionally not offered to avoid a new network dependency; install relevant local voices in device settings where available. The previous Phase 10C observed synchronization failure after a Prematch team swap remains a separate release concern; Phase 10D neither investigated it nor claims to resolve it. The Phase 10A temporary dependency exception also remains unchanged.

**Verdict:** Phase 10D implementation and automated regression validation completed. Actual audio quality/device speaker behavior still requires manual acceptance. Nothing deployed, committed or pushed; Phase 11 not started.

## Follow-up — Audio initialization during reassignment

The existing `useMatchAudio` hook already consumes confirmed assignment changes from the Primary/Projector's current live-state snapshot. Its local `initialized` state is retained across assignment changes within the mounted screen; `createAudioController` suspends the prior owner and silently baselines a new assignment. Therefore no assignment transaction, snapshot subscription, additional state synchronization or change to the controller's duplicate/history safeguards was necessary.

| State | Follow-up behavior |
| --- | --- |
| Assigned but not initialized | Displays **Audio assigned to this device. Please initialize audio.** plus the amber-highlighted, keyboard-focusable Initialize Audio button. Remains silent until operator action. |
| Successful authorized initialization | Existing server confirmation plus local browser gesture; speaks **Audio initialized.**, not a sample score, and displays the initialized status/Test Audio. The current confirmed revision is a silent baseline. |
| Initialized / playback permitted | Test Audio remains **Service over. Eight, five. Game point.**, with the existing idle and fresh server guards. Both messages resolve the selected voice at utterance creation. |
| Assignment transferred away | Old output is cancelled and UI is muted. Assignment alone never creates an announcement. |
| Assignment returned to initialized, mounted screen | Existing initialization remains valid; the new assignment is silently baselined and only subsequent fresh rallies play, without a new initialize request. |
| Browser explicitly refuses speech | Adapter handles current `not-allowed` and synchronous `NotAllowedError`, clears local initialization, and requests a new user gesture. No automatic retry or bypass. Late refusal for a cancelled utterance is ignored. |

Initialization remains a local browser-screen session state and is not persisted across refresh or remount; browser autoplay permission may be lost. The status reflects authorized initialization, and an asynchronous explicit browser refusal changes it back to requiring initialization. It cannot guarantee audible speaker delivery. The initialization path still makes the original one-time `getDocFromServer` check only when the operator actually initializes; the controller's current assignment/authority and recovery requirements remain in force. Calling initialize on an already initialized device is a no-op. Reassignment itself adds zero reads, writes, listeners or polling. Test Audio's existing guarded manual verification is unchanged.

### Updated files and regression results

- `src/components/AudioPlaybackStatus.jsx` and `src/index.css`: selection-dependent status and scoped pastel amber button highlight.
- `src/utils/useMatchAudio.js` and `src/utils/speak.js`: exact initialization message, already-initialized guard, local browser-refusal retry state, selected voice preserved.
- `src/utils/useMatchAudio.test.js`, `src/utils/voicePreference.test.js`, `src/components/audioVoiceSelector.test.js`: updated existing expectations and eight new regressions covering real hook flow for first assignment, transfer back, no replay, revocation in flight, refusal and retry, actual adapter voice and error callbacks, and status/button behavior. Prior tests retained.

| Validation | Verified result |
| --- | --- |
| Targeted audio/UI suite (same command listed above) | 76 passed, 0 failed |
| `npm test` | **532 passed**, 0 failed, 0 skipped; all prior 524 preserved |
| `npm run build` | Passed; Vite 7.3.8, 163 modules; CSS 45.54 kB / 9.97 kB gzip, JS 864.59 kB / 270.09 kB gzip |
| `npm run verify:production` | Passed, local artifacts only |
| `npm run lint` | Passed |
| `git diff --check` and `git diff --cached --check` | Passed (existing LF/CRLF normalization warnings only) |

Existing npm `http-proxy` and Vite chunk-size warnings remain nonblocking. The prior staged Phase 10D changes and pre-existing Hosting cache modification were preserved. No dependency, Firestore, scoring, authorization, recovery, or rules changes. No actual device/browser speech playback or Bluetooth verification was performed; manually confirm initialization message, emphasized prompt, transfer during live scoring, transfer back without unnecessary reinitialization, browser refusal/retry and continued absence of historical replay. No emulator/Phase 11 tests, production access, deploy, commit or push. Phase 10C's separate synchronization concern remains outside this change.

**Follow-up verdict:** audio initialization and reassignment behavior implemented and validated by automated tests; manual physical-device playback acceptance remains pending.

### Final wording refinement

Test Audio now says **"This is an audio test."** instead of the previous sample score to avoid confusion during live matches. Initialize Audio is unchanged. Both retain the selected voice and existing idle, assignment and authorization checks, without additional Firestore operations.
