# Phase 10F - Prematch Swap Teams synchronization correction - progress

Date: 15 December 2026. Base: accepted Phase 10E production frontend v0.9.0 (build 10fe0e1d-8a34-46bc-96ba-88dd1e0d799e, f0830ca16d4bcf34b82d75914c896e1f693020b7); working base cf26682 (Phase 10E closure and Phase 10C investigation).

- [x] Locate and review the original Phase 10C investigation and opt-in diagnostic.
- [x] Review scoring, match identity, projection, result, recovery and advancement paths.
- [x] Correct authoritative participant-pair validation; lock logical order after start, including completed Undo; reject schedule mutation in the selection batch.
- [x] Preserve public projection, result, assignment, epoch, revision and account/device safeguards.
- [x] Convert the reproduction into permanent, emulator-only regression coverage: npm run test:phase10f:sync.
- [x] Run the existing application regression: 564/564 passed.
- [x] Initial targeted successful regression, including swapped 15/21 point scoring and failed-start recovery.
- [x] Final targeted and existing Firestore/integration suites on final rules: 24/24 passed (23 existing + 1 new multi-scenario integration); strengthened three-game legacy completion fixture also passed an isolated rerun.
- [x] Production build, artifact verification, ESLint and Git diff validation passed. Local artifact only; Hosting deployment not required.
- [ ] Owner approval and independently controlled Firestore rules deployment; production manual acceptance. Not performed by this task.

**Status: implemented and automated validation passed. Awaiting separately approved rules-only deployment and production acceptance.**

Scope: rules, test coverage, test command and documentation only. No application scoring engine, deployed frontend, dependencies, schema, production data or local recovery records modified. The local ignored dist output was rebuilt as required for artifact verification. No new listeners, polling, heartbeat, scoring-time application reads/writes. Phase 10E remains closed; Phase 11 not started.

See [implementation report](phase10f-synchronization-fix-report.md) for the rule and recovery contract, evidence, rollout and limitations. The original [Phase 10C reproduction](phase10c-sync-reproduction.mjs) is historical, expects rejection under the defective rules and is superseded for regression testing by the new executable spec.
