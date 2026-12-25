# Phase 10N-A — Audio voice refinement report

## Diagnosis

Phase 10D (749d7ca) filtered out every voice marked localService false, every voice lacking a URI and English tags separated with underscores. With only those voices, the menu could show just System Default. The original three named groups were a presentation choice. Other accepted English locales were already grouped under Other English.

Phase 10L changed when the selector appears. Phase 10N removed the Admin panel. Neither changed the Phase 10D enumeration filter. The existing immediate read, voiceschanged subscription and unmount cleanup were present. The fixtures demonstrate why a nonempty browser inventory can produce an empty menu. No inventory from the affected browser was supplied, so the specific device cause remains unconfirmed. A genuinely empty English inventory or a late browser update can also leave only System Default.

## Operator behavior

Audio defaults OFF without a saved setting. In an eligible owning tab, turn it on and activate the browser if prompted. The existing Scoreboard and Projector Display controls share one compact native selector. Its wrapping, width-constrained layout remains in place. System Default stays first. Available named voices follow in Indian, British, American, Australian, Canadian, Irish, New Zealand and South African English groups, then Other English. Each option shows the browser name and language tag, with Local or Network only when reported. Different voices in the same accent remain separate. No gender is inferred. Use the actual names and preview to choose among available voices.

The menu reads the inventory when mounted, on voiceschanged and on focus. It removes its event listener on unmount and never polls. A missing or single English choice prompts a device settings check. Only voices provided by the browser can appear. Unsupported speech shows Audio unavailable. System Default delegates speech to the platform.

Switching playback to another device uses that device’s own choice, even during the same match. No selection travels with a live snapshot. Each selection uses the browser URI or, without one, a combination of normalized language, name and service flag. A change to that fallback metadata can make the saved choice unavailable. The old browser-wide URI remains a fallback until a project/account/device selection exists. Choosing System Default explicitly overrides that fallback without deleting another identity’s settings. No storage migration occurs. Match, tournament, app version, mode and authority are outside the key. If storage is denied the selection only lasts in memory. A missing voice falls back without changing storage. It is resolved again at the next utterance, without interrupting current speech.

Changing Voice is silent. Activation still says “Audio initialized.” Test Audio says “This is a test announcement. Audio is working correctly.” It uses the selected voice and retains mute, ownership, activation, online and busy checks.

A service change now says “Service over.” followed by the same serving-side-first score. The original template inserted the team name and “to serve.” Older public events with that exact pattern are normalized without changing their event key or revision. Game-start server identification, court changes, game results and match winners remain intact. The original formatter announces numeric scores at game and match point, with no separate spoken point labels. Both formats retain those scores. No scoring, service rotation, indicators, history, results, recovery, synchronization or authority logic changed.

## Network and safety

The application adds zero Firestore reads, writes, subscriptions, heartbeats, polling or per-rally requests. It continues to speak through the existing Web Speech adapter. No external API integration, dependencies, rules, schema changes or production migration. The user confirmed that Network voices should remain labelled and selectable on each device. The browser may send spoken text to its speech provider for each utterance, including names in other announcements. The menu warns about this. Prefer a Local voice for court use when connectivity or privacy matters. System Default and unclassified voices depend on the platform.

The local ON/OFF key, multi-tab coordination, single owner, queue cancellation, deduplication, silent baselines, passive Standby, mandatory Pull and retirement safeguards are unchanged. Admin legacy cleanup remains conditional under Devices.

## Files and test inventory

| Files | Changes and intentional expectation updates |
| --- | --- |
| src/utils/voicePreference.js, src/components/AudioVoiceSelector.jsx | Enumeration, accent groups, option identity, scoped persistence, fallback and availability guidance |
| src/utils/speak.js, src/utils/useMatchAudio.js | Pass the existing identity to speech output and change preview text |
| src/utils/audioManagement.js | Concise service prefix and old public event compatibility |
| src/utils/guideContent.js, docs/tournament-day-operation-guide.md, docs/final-tournament-rehearsal-checklist.md | Voice setup, network limitations, preview and score verification |
| src/utils/voicePreference.test.js | Discovery now includes network and named URI-less voices. Australian and South African labels replace Other for those locales. Preview expects the new sentence. Two added tests cover regional fallback identity and scoped persistence with legacy settings |
| src/components/audioVoiceSelector.test.js | Canada now has its own group. Empty guidance covers all English voices. One new test covers regional ordering, service labels, no gender guesses and a single voice |
| src/utils/useMatchAudio.test.js | Guarded preview expects the new sentence with the selected voice |
| src/utils/audioManagement.test.js | Three added tests cover both formats through match point and old public service text. Existing winner, court change and deduplication expectations remain |
| docs/phase10na-audio-voice-refinement-progress.md, docs/phase10na-audio-voice-refinement-report.md | Progress, evidence and acceptance |

Pre-existing edits to the Firebase Hosting cache and the Phase 10L and Phase 10N confirmation documents were left in place.

## Validation

- Targeted subset passed 169/169. The single consolidated application run passed 677/677, retaining 671 application cases and adding six. The consolidated suite covered selectable Network voices. A temporary local-only filter was reversed following explicit confirmation. The final targeted rerun passed 169/169. No targeted passes are added to the total.
- All 13 isolated demo emulator runs exited successfully. Current rules passed 34/34 including the full 22-match lifecycle. Archived pre-10H rules passed 1/1. **712/712 required tests passed in the consolidated run** (677 application and 35 emulator), preserving the 706 baseline plus six new cases. Git diff and new-file whitespace checks passed.
- ESLint, production build and local artifact verification passed. Vite warned about the 943.51 kB minified JavaScript chunk. Production build ID 1b6854ce-f3eb-45fe-97e8-21acf888717c, version 0.9.0, base commit 1413bd2 with working tree changes.
- The two supplemental workloads remain unchanged and were not rerun. No browser automation or live production tests were conducted.

## Manual acceptance

All items remain pending. Record device, OS, browser, available names and locale tags. Mark unavailable voices as platform limitations. A missing voice cannot count as a successful playback check.

- [ ] On Android Chrome and Windows Chrome or Edge, check Scoreboard and Projector Display in portrait, landscape, desktop and fullscreen as applicable. Check a long name, scoring access, no overflow, System Default and delayed menu loading.
- [ ] Verify fresh Audio OFF and saved ON/OFF. Enable only the intended output. Check activation, Bluetooth pairing, volume and actual audible speech.
- [ ] Try available Indian, British, American, Australian and additional English regions. Try multiple voices in one accent, including male and female options where provided. Confirm silent selection and the exact neutral Test Audio sentence. Check busy playback is uninterrupted.
- [ ] Refresh, restart, sign out and return. Check independent choices on another account and device. Verify retained selections through match, tournament, mode, handover and app updates. Where possible, check temporary fallback and automatic restoration.
- [ ] During a test match, confirm one “Service over.” without a name, then the correct server-first score. Check visual rotation, game and match point, winners and court change. Confirm no duplicates or replay across tabs, refresh or Pull.
- [ ] Verify passive Standby remains silent and Admin has only the conditional Devices cleanup action for a verified legacy record.

## Release and rollback

Hold release for explicit manual acceptance and deployment authorization. Recommend Firebase Hosting only for badminton-tournament-nasibpur in a safe maintenance window. Verify the approved artifact and served version.json, then record the release ID. If playback or scoring access regresses, pause new matches safely, preserve recovery and local settings and roll Hosting back to the prior known-good release. Follow the [deployment and rollback guide](deployment-and-rollback-guide.md). Older builds may read the original browser-wide voice setting. No rules or data rollback is needed.
