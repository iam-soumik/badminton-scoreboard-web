# Phase 10D — Basic announcement voice selection

Date: 15 December 2026. Baseline: `4cfcc30` (Phase 10C); the existing modified `.firebase/hosting.ZGlzdA.cache` was present before this phase and is not part of this implementation.

## Investigation and implementation

- Existing audio path: `ScoreboardScreen` / `ProjectorView` feed the existing live snapshots to `useMatchAudio`; `createAudioController` checks assignment, epoch/Pull, scope, online/server state and replay watermarks. `createSpeechOutput` uses the browser's default `SpeechSynthesisUtterance` at rate 0.9, with cancellation and a speech timeout. Audio assignment uses the existing Admin transaction, not the voice preference.
- Existing Initialize/Test Audio shared one handler and could cancel speech when invoked again. Separate the preview behavior while retaining the existing per-click server authorization check; skip if playback is busy or live verification advanced beyond the latest observed revision. No new Firestore operations.
- Implement a browser-local preference using the browser-provided voice URI, discovery of English voices, and `voiceschanged` cleanup. Explicitly remote voices are excluded to avoid adding a network dependency. System Default continues to leave `voice`/`lang` untouched. No hardcoded voice names, gender assumptions or network service.
- Mount the selector only in the authorized audio status area. Selection changes only local storage and subsequent utterances, not the controller's state or playback.

## Validation

- Added 16 automated regressions: 8 voice/output, 4 real hook/verification, and 4 actual UI component tests. Existing audio, readiness, role and Phase 10C tests retained.
- First focused test run: 67/68 passed; the sole failure was a test regex that assumed an exact React attribute order. Corrected that assertion (no production behavior change for the failure). Final targeted run: 68/68 passed.
- Full `npm test`: 524 passed, 0 failed/skipped (all 508 previous application tests preserved).
- Production build: passed (Vite 7.3.8, 163 modules, CSS 45.31 kB / 9.92 kB gzip, JS 864.29 kB / 269.98 kB gzip). Existing >500 kB chunk warning retained.
- `npm run verify:production`: passed, local static artifacts only. `npm run lint`: passed.
- Git staged/unstaged diff checks: passed. The pre-existing Hosting cache modification is preserved; no deploy or network access to Firebase was undertaken.

Manual voice quality, availability on specific browsers, responsive visual acceptance and Bluetooth output are deferred to physical-device acceptance. No browser automation, emulator suite, or Phase 11 work was performed. The separate Phase 10C synchronization concern was not investigated or resolved by this voice-only change.

## Follow-up — Audio initialization and live reassignment

- Preserve the existing staged Phase 10D work (524 passing application tests) and the unrelated staged Hosting cache change. The Initialize Audio utterance is now exactly `Audio initialized.`; Test Audio continues to use `Service over. Eight, five. Game point.`. Both use the already selected device-local voice through the common output adapter.
- The existing confirmed live snapshot determines whether this device is selected. A selected, uninitialized device shows `Audio assigned to this device. Please initialize audio.` and an amber-highlighted Initialize Audio button. The initialized device shows `Audio initialized.` and Test Audio. Muted devices retain their original state without controls.
- A previously initialized mounted screen retains its local initialization through transfer away and back; the controller cancels the former owner's playback and silently baselines the new assignment before subsequent rallies. Already-initialized calls to Initialize Audio no longer repeat verification or announce. No autoplay is attempted automatically on a never-initialized device; a browser `not-allowed` event or synchronous `NotAllowedError` resets the local initialization flag and offers retry without altering the server assignment. A stale callback from a cancelled utterance cannot invalidate a newer session. Fresh authorized initialization still uses the existing one-time server verification and silently baselines; no historical score plays.
- Added eight regressions: four real hook/controller tests for new assignment, return to initialized session, browser refusal/retry, and revoked assignment during initialization; three actual speech adapter tests for both messages using selected voice, active-vs-stale refusal, and synchronous refusal; one actual status component test for the required message, highlighted button, initialized and muted states. Existing message expectations updated, not removed.
- Targeted audio/UI suite: 76 passed, 0 failed. Full application suite: **532 passed, 0 failed, 0 skipped**; previous 524 preserved. Production build passed (163 modules, CSS 45.54 kB / 9.97 kB gzip, JS 864.59 kB / 270.09 kB gzip); existing chunk size warning. Local `npm run verify:production` and ESLint passed. Staged and unstaged diff checks passed.
- No additional Firestore reads/writes/listeners/polling, dependencies, or security/scoring/recovery changes. Actual browser autoplay/installed voice/Bluetooth behavior still requires physical-device validation, including transfer back to the same mounted screen and permission loss/retry. No production connection, deployment, commit, push or Phase 11 work.

### Final wording refinement

Test Audio now speaks `This is an audio test.` using the selected voice, rather than a sample score. Initialize Audio remains `Audio initialized.`. All playback guards are unchanged.
