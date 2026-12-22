# Phase 10M - Match History court-oriented score display progress

Date: 22 December 2026 (IST). Starting HEAD `c5255aacd98bd98a4cd74c73dd1a6d31be75b244`; working tree initially clean. Feature freeze retained.

- [x] Inspect shared live/completed/recovery history view, compact court encoding, legacy display reconstruction, scoring transitions, Undo, Pull and result hydration.
- [x] Reproduce SF1 rally 48 after a maximum-length 41-rally first game: canonical A=5/B=2, historical left=B/right=A, previous History 5-2, corrected 2-5.
- [x] Use each row's existing decoded or reliably reconstructed post-rally court for score order; game-start rows use their own initial court. No stored data or scoring changes.
- [x] Label unknown legacy order as Team A - Team B and keep the Court State unavailable; prevent use of incomplete legacy live court snapshots for reconstruction.
- [x] Rename score heading, provide per-row accessible team/side description, preserve existing responsive internal table scrolling and team-based game summary.
- [x] Add ten new tests covering the reported defect, initial states, Swap Teams, both formats, game transitions, court changes and Undo, maximum score and result persistence, live/permanent JSX filters, Pull and durable offline hydration, and legacy cases.
- [x] Targeted 105/105 (104/105 initial run identified a JSX test-harness button-label mismatch; corrected only the test harness, then all passed).
- [x] Consolidated app regression 669/669 (659 prior + 10 new); ESLint, production build and local artifact verification passed. Build ID `0de8d9ad-4fb8-4179-9655-8e009308eaae`.
- [x] Required emulator validation passed: 34/34 current-rule tests including full 22-match lifecycle, plus 1/1 archived-rule compatibility; isolated loopback demo project only. Total required 704/704 (669 application + 35 emulator). Previous two supplemental pressure/workload tests preserved unchanged and not rerun for this rendering-only correction; historical metrics untouched.
- [ ] Physical mobile/desktop and production manual acceptance after separately approved Hosting deployment.

No additional Firestore operations, rules/schema changes, dependencies, migration, production writes, deployment, commit, push or Phase 11.

**CONDITIONAL GO - Hosting only**, subject to separate deployment approval and physical acceptance. All required automated gates and local Git diff validation passed. No production actions. During validation all six Phase 10M files were externally staged; the agent did not stage them and preserved the index. Final report updates are in the working tree.
