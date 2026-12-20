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
