# Phase 10G - authorization and tournament correction - registration extension progress

Implementation started 17 December 2026 (IST); final targeted validation resumed 20 December 2026 (IST). Base: `35f8714b64458ed1d7a2b4f88c9fa411bbf49085` (Phase 10F). The checkout was clean and contained no pre-existing Phase 10G code changes or reports. These are the first Phase 10G report files in this repository.

- [x] Inspect existing menu, authorization, registration, cache, bracket/configuration, rules and role-based help.
- [x] Expose the existing combined **Player & Team Registration** workflow to approved Admin, Referee and Admin + Referee accounts, independently of device mode.
- [x] Preserve Admin-only team edits/deletes and tournament/account/device management; block app edits/deletes of teams associated with existing matches.
- [x] Validate both player names, optional team name, age group, address, duplicate pair, capacity, starting round, active scope and server verification; acknowledged feedback and submission interlock.
- [x] Narrow new Referee Firestore create permission with an atomic tournament-local mutation guard; preserve old Admin client compatibility.
- [x] Reuse the existing team cache, guard capacity changes against registration races, and update role-filtered How to Use.
- [x] Targeted role, UI, cache, validation and emulator regression tests; full application suite passed (572/572).
- [x] ESLint, local production build and production artifact verification passed.
- [x] Separate metadata-only editing from structural editing; target-scope local recovery checks and explicit field changes.
- [x] Fail closed on known or unverified structural history and capacity reduction after registration; require stable canonical state, exact result and confirmed Pull for safe switching.
- [x] Targeted tournament application tests (20/20); final full isolated emulator baseline 26/26 passed.
- [x] Extended 150-rally tournament switching fixture passed on 20 December after correcting the positive fixture to retain its exact initial-state history.
- [x] Instrumented Phase 8B rerun and additional Phase 8 normal15 22-match tournament scenario passed.
- [ ] Optional legacy 20-device stress rerun interrupted after idle soak; no final test outcome. Not part of the baseline count.
- [ ] Production deployment and owner manual acceptance - not performed and not authorized by this task.

**Scope/status:** 598/598 baseline-plus-new automated tests passed (572 application + 26 emulator); one additional legacy tournament stress scenario passed. Local implementation of the approved player/team registration and tournament editing/switching extensions. The broader Phase 10G brief (Admin role demotion, combined-role scoring diagnostics and general feedback outside registration/tournament management) was not present as implemented code in this checkout. Those separate items are not closed by this report. No Phase 11 work; no production data, rules or Hosting deployment; no commit/push.

See [implementation and validation report](phase10g-authorization-tournament-correction-report.md) for the registration permission matrix, quota, legacy direct-write limitation, rollout plan and validation evidence.

## Remaining authorization, operation feedback and navigation protection (20 Dec 2026)

Resumed from clean commit bd462b9 (572 application + 26 security/integration tests = 598). The prior sorting, team registration, tournament editing/switching, deletion, swapped-team synchronization and recovery implementations were preserved. No scoring-engine, package or dependency changes. The new restriction matrix is in phase10g-operation-restriction-matrix.md.

- [x] Confirmed root causes: blanket Admin removal prohibition in both accountPolicy and safeAccountUpdate; stale device role used as a Primary gate and client scoring gate; role-key remount/reset on additive role changes.
- [x] Implemented targeted dual-role-to-Referee downgrade by another enabled Admin, with post-write actor Admin requirement; retained self, Admin disable/delete, Primary, audio, and retirement/recovery checks.
- [x] Account directory drives Primary availability; server rules remain authority for scoring and role checks. Existing device role-only metadata refresh retains heartbeat, registration and authority; additive Admin changes retain the mounted Referee scoring session.
- [x] Added one Back confirmation with cancel/confirm and context warnings, local history handling, native unload interlock for critical work, role-based guide.
- [x] Improved visible feedback on Admin operations, match creation, result/history reads, recovery, sign-out, form drafts and blocked device/audio controls; retained existing scoring and deletion prompts.
- [x] Documented remaining direct-write roster global duplicate/capacity and old Admin participant mutation limitations; no insecure count/index migration or new backend.
- [x] Targeted app tests and eight required emulator groups passed. Final source application suite 579/579; core security/integration 27/27; optional older 22-match workload passed 1/1 on isolated retry after an initial emulator lock timeout. Final build, artifact verification and ESLint passed. Optional 20-device stress remains unverified.
- [ ] Production deployment and physical desktop/mobile acceptance NOT performed. Review remaining limitations and confirm manual acceptance before any production deployment or Phase 11.


## Device model identification enhancement (20 Dec 2026 IST)

Resumed from clean HEAD c9c7e0b3a8055cc01f3157958de1bfcb4679b638 (579 application + 27 core emulator tests). This is a local Phase 10G extension, not a new phase.

- [x] Audited initialization, device cards, audio panel, account device lists, Primary summaries and confirmations, readiness labels, search, rules and retirement/deletion proofs.
- [x] Add bounded best-effort UA Client Hints model detection; conservative traditional User-Agent fallback; exact locally maintained S23/S24 and Pixel 9 mapping; no hardware identifier collection.
- [x] Persist optional deviceModel/deviceModelName in the existing registration/initialization transaction; preserve ID, nickname, generic systemName, owner, roles, mode, authority, audio and tombstones. No repeated metadata-only writes or erasure when detection is unavailable. Reattempt normal authorization without model after a definitive optional-write rejection.
- [x] Show automatic model separately from nickname, with raw model code where distinct, and search the existing Admin dataset; retain activity, availability, sorting and controls.
- [x] Validate the optional pair in Firestore rules, deny foreign/invalid/protected changes, and treat both fields as informational in the existing never-Primary shape proof.
- [x] Targeted application tests passed (42/42); full application regression passed (588/588, 579 prior + 9 new). Equivalent regex lint-only correction verified with model tests (6/6).
- [x] Eight isolated Auth/Firestore emulator groups passed (29/29, 27 prior + 2 new), including 22 matches, 754 rallies and deletion/authority/audio compatibility.
- [x] ESLint, production build and local artifact verification passed after correcting one unnecessary regex escape; build 37c472db-6d91-4edb-8fea-aff11b7a8fe2, version 0.9.0.
- [ ] Physical Samsung/Pixel/Apple/desktop and mobile layout acceptance, production rules/Hosting deployment and Phase 11 NOT performed.

**Core validation:** 617/617 (588 application + 29 isolated emulator). No regression tests removed. No new dependency, listener, polling, heartbeat or scoring operation. See the device model section of the implementation report for exact incremental costs, mapping sources, schema, compatibility, acceptance and rollback cautions.

- [x] Supplemental compatibility diagnostic: previous HEAD rules intentionally deny the optional metadata pair; actual password-authenticated new and existing device initialization succeeded by retrying the normal registration without model. No additional committed heartbeat. Separate from 617 core tests.
