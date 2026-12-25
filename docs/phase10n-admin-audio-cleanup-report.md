# Phase 10N — Admin audio cleanup report

## Final audio default decision

**Resolved and approved.** Audio defaults **OFF** for an eligible account and registered device with no saved preference. The [approved Phase 10L follow-up](phase10l-simplified-audio-report.md#approved-default-off-follow-up-22-dec-2026) supersedes the original default-ON requirement, its acceptance expectations and the ON assumption in the Phase 10N brief.

Phase 10L originally used ON in `29807b2`. The follow-up in `5f4cd70` changed the missing-preference default to OFF. Phase 10N retained that behavior. Explicitly saved ON remains ON and OFF remains OFF. Each device controls its own output. Browser activation may still be required with ON selected. A blocked playback attempt leaves the preference intact.

## Operator changes

Admin now opens with Devices, Tournament, Readiness for eligible accounts, Users and Security. The Audio tab, summary metric, duplicate roster, heartbeat advisories and assignment instructions are gone. There was no separate URL to migrate.

**Admin Panel > Devices** shows **Clear legacy audio assignment** above the filters only for a server-verified assignment with a device ID. A missing owner falls back to the recorded ID. Use Refresh match status to check again. Clearing leaves all updated devices' mute settings unchanged. An older client relying on exclusive assignment may stop playing. No record is cleared by opening the screen.

Readiness treats audio as a manual check. It links to Devices only when a legacy assignment exists. Scoring does not depend on audio. Check Bluetooth pairing, browser activation, volume and audible output at the physical device. Admin cannot inspect another device's local settings.

## Compatibility, quota and security

Scoreboard and Projector Display retain independent toggles, persistent preferences, voice selection, browser activation and Test Audio. Tab synchronization, single playback ownership, deduplication, replay prevention, passive Standby and Primary handover were untouched. Phase 10M history orientation is unchanged.

The shared devices and account subscriptions and on-demand match verifier remain necessary for authority, user management and deletion safety. The removed panel owned no subscriptions. Admin skips the old per-device audio eligibility calculation. Legacy eligibility and sorting helpers remain covered by their existing compatibility tests. No additional reads, writes, listeners, polling, heartbeats or per-rally work were introduced.

Cleanup retains the operation locks, fresh tournament and owner check, scope and revision checks, authorized transaction and atomic private/public updates. Existing authority, mode, match and tournament revocation behavior is unchanged. The audioAssignment field remains in the projections, account safeguards, retirement, deletion and structural configuration checks. No changes to rules, schema, backend, dependencies or production data.

## Changed files and intentional expectation changes

| Files | Change |
| --- | --- |
| src/pages/AdminPanel.jsx and AdminPanel.css | Remove Audio navigation and metric, use three metrics, render cleanup in Devices |
| src/components/AdminAudioSection.jsx and LegacyAudioCleanup.jsx | Delete full panel and add conditional action with inline feedback |
| src/utils/audioPanelState.js | Separate shared cleanup gates from legacy roster calculations |
| src/components/TournamentReadiness.jsx and src/utils/tournamentReadiness.js | Remove obsolete destination and preserve manual verification |
| src/utils/guideContent.js | Merge the Admin audio topic into contextual Devices help |
| src/utils/accountPolicy.js, adminDeletion.js and tournamentConfiguration.js | Redirect blocker messages to Devices without altering predicates |
| src/components/adminSortingViews.test.js | Replace sorted Audio roster markup with single-owner and no-roster checks. Check navigation, authorization, filters, verification and render-time I/O |
| src/components/responsiveManagement.test.js | Replace general audio instructions, heartbeat and account listing expectations with absent, verified, missing-owner and busy states |
| src/components/inlineValidation.test.js | Replace roster warnings and Pull messaging with cleanup failure, disabled authorization and post-clear success checks. Update Admin fixture imports |
| src/utils/phase10bTournamentConfiguration.test.js | Expect the same configuration block pointing to Devices |
| src/utils/phase9aGuide.test.js and phase10Readiness.test.js | Remove the old Admin-only topic expectation. Add Devices help and conditional Readiness destination tests |
| docs/tournament-day-operation-guide.md, final-tournament-rehearsal-checklist.md, tournament-emergency-contingency-plan.md and deployment-and-rollback-guide.md | Replace centralized assignment and transfer instructions with local speaker checks |
| docs/phase10n-admin-audio-cleanup-progress.md and phase10n-admin-audio-cleanup-report.md | Record implementation and acceptance evidence |

## Validation

The results below are from Phase 10N implementation. Final confirmation changed documentation only. No tests or builds were rerun.

- Targeted subset passed 176/176. The consolidated application suite passed 671/671, including the previous 669 tests with updated UI expectations and two new tests.
- A separate in-memory transaction check rejected a Viewer, a stale revision and a changed preparation with zero writes. Successful cleanup read actor, active pointer and live state and staged the same incremented revision with a null owner in both projections. Retirement and deletion blockers pointed to Devices.
- All 13 isolated loopback demo emulator runs exited successfully. Current rules passed 34/34 including device deletion, authorization, audio and the 22-match lifecycle. Archived pre-10H rules from b0d002a passed 1/1. **706/706 required tests passed** (671 application + 35 emulator), retaining the 704 baseline and adding two tests. Git diff and new-file whitespace checks passed.
- ESLint, production build and local production verification passed. Build 42409ed8-7474-4490-bb1b-63c4f17c2c1b used the uncommitted working tree. Vite warned about the 942.30 kB minified JavaScript chunk.
- Both supplemental workloads remain unchanged and excluded from required totals. No stress or browser reruns were needed for this UI change.

## Manual acceptance and release

**Pending explicit confirmation** for both manual UI checks and physical speaker testing. The default decision does not complete either check or authorize deployment.

1. On desktop and mobile, check remaining tabs, Devices filters and contextual help. Confirm no empty audio section or obsolete link with no assignment or while offline.
2. In an isolated test tournament, verify retirement and deletion remain blocked with a legacy assignment. Confirm only an authorized Admin can clear it. Check refresh, stale rejection, success feedback and disappearance of the action. Other safety restrictions still apply.
3. Confirm fresh OFF and saved preferences on Scoreboard and Projector Display. Activate the intended browser, choose a voice and listen to Test Audio. Verify independent mute, refresh persistence, one announcement across tabs and no replay after handover.
4. Verify manual speaker and audio checklist items, optional Devices link and uninterrupted scoring with audio off.

### Hosting-only deployment after approval

After both checks are confirmed and deployment is authorized, use the existing verified production output in a safe maintenance window. From the repository root, check that `dist/version.json` identifies production project `badminton-tournament-nasibpur` and build `42409ed8-7474-4490-bb1b-63c4f17c2c1b`. Stop if the output has changed or verification fails. A rebuild would generate a different ID.

```powershell
npm.cmd run verify:production
firebase.cmd deploy --only hosting --project badminton-tournament-nasibpur
```

After deployment, compare the [served manifest](https://badminton-tournament-nasibpur.web.app/version.json) with the approved build ID and record the Hosting release ID. Follow the [rollback guide](deployment-and-rollback-guide.md) if needed. No deployment, migration, commit or push was performed for this confirmation.
