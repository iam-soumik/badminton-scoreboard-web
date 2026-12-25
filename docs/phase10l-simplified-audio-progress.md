# Phase 10L progress — Simplified device-level audio

Date: 22 Dec 2026 (IST).

- [x] Inspect Phase 10K baseline and existing audio, device identity, authority, recovery, public projection, deletion, readiness and guide paths.
- [x] Implement environment/account/device-scoped local preference (initially default ON; superseded by the OFF default below).
- [x] Integrate Scoreboard and public display controls, truthful browser activation, voice and Test Audio.
- [x] Reuse the device-wide Phase 10J ownership lock; storage events synchronize preference without additional Firestore traffic.
- [x] Remove exclusive assignment controls; retain explicit verified Admin-only legacy cleanup and existing deletion/retirement protections.
- [x] Update Home, Tournament Readiness and role-filtered guide.
- [x] Preserve scoring, rules, schema, dependencies, registration integrity, authority and recovery architecture.
- [x] Targeted tests and full application suite: 656/656 application tests (646 existing + 10 new); targeted final 79/79, mobile wiring 7/7.
- [x] ESLint, production build and local artifact verification, final build e2d34e66-2e63-48d2-8501-76ae0b1dfa59.
- [x] Consolidated current-rule 34/34 and archived compatibility 1/1; account-management initial transient concurrency failure passed 4/4 on isolated retry. Combined required 691/691.
- [x] Full 22-match lifecycle and optimized normal15 Outdoor/Indoor workload.
- [x] Supplemental device pressure 1/1 on isolated external-metrics retry; both supplemental tests passed. Total distinct validation 693/693 (691 required + 2 supplemental).
- [x] Git diff and protected-file validation; historical metrics restored byte-for-byte.
- [ ] Physical Bluetooth, mobile and multi-tab operator acceptance on approved release; no production data or deployment performed.

The repository initially had a modified Hosting cache; preserve it. No commit, push, production operations or Phase 11.

**CONDITIONAL GO** for Hosting-only release after separate explicit deployment approval and physical acceptance. Read the implementation report for the two initial validation failures and successful isolated retries.

## Approved follow-up: default audio OFF

Phase 10N reconfirmed this decision. The original ON requirement and its fresh-device acceptance check are superseded. For the current checklist, see [Phase 10N manual acceptance](phase10n-admin-audio-cleanup-report.md#manual-acceptance-and-release).

- [x] Missing local preference now defaults OFF; saved explicit ON/OFF remains unchanged. Enable using the existing Audio ON/OFF control; browser activation still applies.
- [x] Home, Admin Audio, Tournament Readiness and role-specific guide updated.
- [x] Targeted tests 127/127 and consolidated application regression 657/657 (656 prior + 1 new); ESLint, production build and local artifact verification passed.
- [x] Local build ID: 4fc5dcbf-d77c-4206-a465-3ad1db1d8f0d.
- [ ] Physical speaker acceptance and separately approved Hosting deployment. Previous 35 required emulator and two supplemental passes are historical and were not rerun for this local-only default change.

No change to Firestore operations, rules, schema, dependencies, scoring or authority/recovery. No production actions.

- [x] Follow-up: removed spoken Deuce suffix for 15/21-point ties; 85 targeted and 659 application tests passed; lint, build and verification passed (build 5a86fe28-9763-41da-9a14-646a74452c99). Hosting-only; physical acceptance pending.
