# Phase 10N-B3 progress and approval checklist

## Final stability check

- [x] Prioritize tournament stability. No abandoned correction code found or removed. Draft and Admin editing and Phase 10H protections remain intact.
- [x] Recover the missing approved slot-based display files, six regression cases and frozen records from local Git objects. Preserve all 309 requirements and the post-tournament backlog.
- [x] Confirm 55/55 focused passes including 6/6 display cases, ESLint and Git diff checks. Keep the 750-case baseline before independent 10N-E additions. Zero additional routine Firestore operations. Development stays frozen.

**B3 development is frozen.** The owner explicitly deferred all remaining player name corrections, equal-name registration and Short Name functionality until after the January 2027 tournament. No further pre-tournament B3 implementation is required. Release remains NO-GO. [Source evidence and proposed design](phase10nb3-limited-name-correction-report.md) · [309-row matrix](phase10nc-requirement-traceability-matrix.md)

- [x] Record Option B for Admin-only correction of one unchanged person's unscheduled registration slot. Keep scheduled, cancelled but assigned, ongoing, paused and completed participation locked.
- [x] Record the supplement. Full and optional short names may coincide within or across teams and tournaments. Equality alone no longer justifies rejection. Existing Phase 10H protections still execute.
- [x] Inspect current paths and reproduce the badge ambiguity without writing data.
- [ ] After the tournament, obtain explicit approval for the participation policy, trusted enrollment, new fields, versioned guards, rule changes before changing registration. No live propagation or identity migration approved.
- [ ] Validate future registration changes after separate post-tournament approval. Phase 10N-E remains independent.

## Tournament checkpoint

- [x] Shared layout and both panels use team and slot for the serving badge. Both page-level name comparisons removed.
- [x] 55/55 focused application tests passed in one serial run across phase10cMobileScoreboard, phase10ndContinuation, historyScoreOrientation, matchCancellation, teamRegistration and registrationIntegrity. ESLint passed. The 6/6 new display cases are included in the 55. Git diff validation passed. These additions bring the expected consolidated inventory to **750** (712 application and 38 emulator including archived compatibility), plus any independent 10N-E additions. This is an inventory estimate. No full run, emulator run or physical acceptance in this display checkpoint.
- [ ] Rehearse both screens, cancellation and restart, court changes and offline continuation on actual devices. Use synthetic equal names only in an isolated fixture.
- [x] Defer Option B. Durable assignment protection and one-slot edit enforcement need separate approval. The ordinary editor remains unchanged.

After the tournament, revisit non-unique full-name registration within and across teams, persistent Short Names and live/history propagation, participation policy, independent immutable player IDs, name-independent guards and corrections after scheduling, cancellation with retained assignment, during play or pause. Preserve completed history. Phase 10H temporarily rejects identical partners and repeated or reversed name pairs. Shared strings with different partners can already occur. This does not satisfy the revised registration policy.

## Traceability

The original findings remain at `9afc910`. B3-01 through B3-09, B3-11, B3-12 and B3-14 through B3-16 are deferred. B3-10 remains superseded and B3-13 remains verified. The matrix records prior classifications. The table summarizes historical capabilities and unresolved requirements. Existing 10H evidence covers v1 only.

| Original IDs | Scope at this checkpoint |
|---|---|
| B3-01 | Draft editing exists. Independent unassigned players remain outside Option B. |
| B3-02 | Whole-team editing exists. One-slot correction is deferred. |
| B3-03, B3-04 | Scheduled and cancelled-but-assigned editing excluded. |
| B3-05, B3-06 | Live and paused editing deferred beyond the tournament. |
| B3-07 | Current team reference protection remains partial. Historical and person-wide certainty remains unresolved. |
| B3-08, B3-09 | Slot continuity cannot establish identity or rule out substitution. |
| B3-10 | Original equality-only rejection superseded. Preserve duplicate individual and reversed-team safeguards pending replacement. |
| B3-11, B3-12 | Live correction propagation and history changes deferred. Display ambiguity requires its own acceptance. |
| B3-13 | Existing verified historical protection retained. No result changes. |
| B3-14, B3-15, B3-16 | Concurrent scoring, completion and server enforcement for the proposed correction remain unimplemented. |

309 requirements · 176 verified · 110 manual pending · 4 automated pending · 0 partial · 0 unimplemented · 0 blocked · 16 deferred · 3 superseded · 0 outstanding audit regressions.

**Tournament release remains NO-GO.** Phase 10N-E remains independently authorized for investigation and risk disposition. Release still requires a clean consolidated regression, manual and physical device acceptance, production artifact verification, coordinated Firestore rules and Hosting compatibility checks, and tournament rehearsal.

## Earlier investigation evidence

- 68/68 existing application cases passed with Node serial execution of `teamRegistration`, `registrationIntegrity`, `phase10Readiness`, `phase10ndContinuation`, `matchCancellation` and `historyScoreOrientation` under `src/utils/*.test.js`.
- One temporary in-memory probe loaded four identical “Amit Roy” strings with distinct team IDs directly into the engine. After Swap Teams and both player court swaps, slot 1 served and opposing slot 1 received. The projected server-name predicate matched both partners. A side-out selected slot 0. Undo restored positions and server. Cancellation and restart used the current right slot. Three 15–0 games with alternating winners exercised Game 2/3 local review construction, confirmed Game 3 side change at eight, JSON round trips through Pull validation and hydration with equal state tokens, and a complete 45-rally result payload with the correct swapped winner ID. This checks data and predicates only.
- No emulator, deployed rules, actual handover, IndexedDB restart, physical display or persisted result was tested here. No feature tests were added during that investigation. Preserve the 744 expected cases (706 application, 38 emulator including archived compatibility) plus independently approved additions. Recount after both scopes settle. Run one final consolidated suite then.

## Post-tournament automated checks after further approval

- [ ] Exercise same full names within a pair, across teams and tournaments, identical short names and both labels identical. Allow distinct verified entrants. Deny duplicate references in a team, reversed reference pairs and prohibited reuse even with changed spelling. Preserve v1 cases.
- [ ] Cover blank and whitespace-only full names, trim, Unicode and length boundaries, manually entered short names retained, omission, clearing, full-name fallback, informational warnings and save/reload.
- [ ] Test draft and each Admin slot, exact acknowledgement, partner and metadata preservation, cancel, validation timing, retry input and double submit. Verify cache invalidation, switch, stale selections and corrected subsequent setup.
- [ ] Exercise Referee create-only management boundary, Viewer denial, cross-tournament, forged guard or register, direct protected writes, legacy ambiguity, capacity and duplicate round assignment. Race duplicate creation, correction, edit, delete, schedule in both orders and completion. Reject prior assignments even after removal, cancellation, live, pause, completed and uncertain history.
- [ ] Assert one server badge on both screens and correct receiver through all first positions, parity, service changes, team and court swaps, third-game change, confirmations, Undo and history. Verify public projection privacy and field allowlists.
- [ ] Exercise offline play, subsequent games, durable restart, stale recovery, cancellation, restart, new Primary and mandatory Pull. Verify legacy data, mixed clients, full-name result persistence, result Undo, winner identity and unchanged historical records. Measure transaction counts, payload sizes, rule budgets and zero routine operation increase.

## Post-tournament manual acceptance after further approval

- [ ] Register distinct same-name partners with identical, different and missing short names. Have a second operator identify P1/P2 on both sides through preparation, confirmation, rotation, swaps and Undo on actual Scoreboard and Projector.
- [ ] Verify bilingual names, clipping, full-name history and results. Confirm the intended partner from enrollment evidence before correction and ensure denied edits leave the roster untouched.
- [ ] Rehearse disconnect, reload, cancellation, restart, handover and mandatory Pull on separate devices. Confirm recovery and winner against the original roster. Rehearse old-client exclusion and rollback.
