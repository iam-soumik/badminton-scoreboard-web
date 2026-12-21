# Phase 10I - Inline validation and Match Creator dropdown progress

> **Latest:** see the application-wide validation lifecycle follow-up at the end. Earlier release candidate details are historical.

Date: 21 December 2026 (IST). Scope: presentation-only error/operation feedback, plus separately requested same-round participant dropdown filtering. No production operations.

## Completed
- [x] Reviewed all Phase 10G restriction-matrix rows and Phase 10H additions against their UI renderers. Kept authoritative checks, exact existing security and recovery gates, and actionable server errors.
- [x] Shared semantic feedback component, accessible field linkage, focus on first invalid control, dark-theme color tokens, responsive wrapping.
- [x] Scoped create/edit validation, tournament activation, account/device/audio management, match operations, login/reset, recovery/Pull, readiness, navigation and update feedback.
- [x] Same-round occupancy and opposite-side exclusion by immutable team ID; existing Final/bye/winner progression and transaction validation retained.
- [x] Confirmed cache refresh/expectation path restores options after delete/edit; stale draft IDs are not injected as selectable fallbacks.
- [x] Targeted presentation, cache and concurrent stale-client transaction tests.
- [x] Consolidated application regression: 610/610 passed (592 previous application cases plus 18 additions).
- [x] ESLint, production build and local artifact verification passed.
- [x] Emulator validation: 33/33 core security/integration and 1/1 archived-rule compatibility passed; 2/2 supplemental device-pressure and optimized combined 15-point workload scenarios passed. Six shared-fixture failures passed on fresh isolated reruns.
- [ ] Physical/actual geometry acceptance: browser fixture access declined; standalone local browser geometry attempt failed at GPU startup. CSS and render tests pass; exact 320/360/390/412/1280 px geometry remains unverified. No browser approval bypass attempted.
- [ ] Explicit deployment approval. No deployments, production writes, migrations, commits or pushes executed by this task.

## Important boundaries
Phase 10I is based on Phase 10H HEAD ba92c988bdaba3fae187e9ffbd246ac22ad31d64. During work HEAD advanced to aca22c802d07498419aaad95ddcec469c62788d1, recording the initial Phase 10I presentation changes; the agent did not perform a Git commit. The dropdown extension, test loader corrections and reports are subsequent working-tree changes. Preserve all work. Prior first-activation production investigation remains separate: this work puts any activation failure under the affected tournament card; it does not claim to fix an unconfirmed initialization defect.

See [implementation and validation report](phase10i-inline-validation-report.md). Final deployment is subject to user approval and the established Phase 10H operational safeguards.

## Final validation and recommendation
**CONDITIONAL GO (local candidate).** 644 distinct passing baseline/new cases (610 application + 33 core security/integration + 1 archived compatibility), preserving all 626 prior cases with 18 additions. Including two supplemental stress/workload scenarios, 646 distinct cases passed. 22-match lifecycle passed and optimized normal15 workload completed 15 Outdoor and 7 Indoor matches. No further whole-suite execution required for documentation-only edits. Git diff checks pass, and historical metric files restored exactly from pre-test copies. Production artifact 0.9.0 / b72437e6-20c0-4aec-b73e-590d922c0f21 verified. Hosting-only release if compatible Phase 10H rules are already deployed. Actual browser geometry/physical acceptance and separate deployment approval remain open; no production operation performed.
## Follow-up: application-wide validation lifecycle correction (21 December 2026)
- [x] Audited every form/choice/input/dialog, including auto-registration, role and authority management, audio, manual readiness, filters, recovery and version controls. Screen-wise matrix in report section 9.
- [x] Shared pristine/touched/dirty/submitted feedback helpers, native invalid input presentation, independent existing field checks, reset after acknowledgement/cancel/edit/mode or round change.
- [x] Match Creator raw internal save guards retained; full round, completed slots, unavailable winners and waiting cache acknowledgement informational. Genuine stale reserved draft, authority/recovery/sync and server operation failures red.
- [x] Pending onboarding blank name no longer red on initial load; nickname edit error cleared on input change/cancel; choice-only controls keep real safety gates.
- [x] Targeted 31/31 lifecycle tests; 14 added. Full app regression 624/624 passed; the original eager-validation assertion replaced with pristine then blur checks, disabled-save assertion retained.
- [x] Final core demo-emulator 33/33; archived-rule 1/1; supplemental 2/2. Final 624/624 application, lint, build, verify and Git diff checks passed. Final cross-card nickname adjustment required one final consolidated rerun; no separate full runs for individual screens.
- [ ] Physical acceptance of corrected form lifecycle and supported browser geometry. Separate Hosting deployment approval required; no deployment or production data change performed.
**Follow-up final recommendation: CONDITIONAL GO.** 658/658 baseline/new cases (644 + 14), 660/660 including supplemental stress/workload. Final build ID `be77edb3-2dfd-4b56-9f42-7778fa6d98a9`. Policy parity: 192 account and 12,960 team inputs exactly matched old validator outcomes. Historical metric worktree files restored from exact pre-test copies; external index still has three staged temporary generated metrics, see report section 10 for operator-only cleanup before any later commit. No Git staging, commit, push, deployment or production writes executed by this agent. Hosted release requires explicit approval; physical acceptance outstanding.