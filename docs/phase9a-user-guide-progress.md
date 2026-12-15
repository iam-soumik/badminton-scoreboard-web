# Phase 9A implementation progress — 15 December 2026

## Baseline and scope
- Started from clean `d4e4af3` (Phase 9), 449 application tests and 18 security tests. Earlier Phase 7 caching, Phase 8B mode optimizations, Phase 9 update guards and Phase 4C UI retained.
- Reviewed actual account and device authorization, routing, tournament/team/match forms, Prematch, scoring engine, Scoreboard, results/history, Admin devices/users/audio, Local Recovery and Version Manager. Referee Standby Scoreboard is passive except required unresolved recovery verification; explicit public Projector Display is a separate live screen. Browser/OS fullscreen is not an app control. Admin alone cannot score and scheduled match deletion is Admin-only.

## Implementation complete
- 38 local guide topics in a shared catalog; four categories (Quick Start, Operating procedures, Emergency Ready Reckoner, Troubleshooting). `How to Use` is available to all approved roles, including when device registration is not yet ready. No registration or approval bypass.
- `guideAccess` applies existing account permissions and route eligibility plus relevant resolved device mode. Role revocation and sign-out remove the actual authorization subtree; all rendering, index links, search results and print topics use this same filter. Role/device mode shown separately; unknown mode fails closed for mode-specific instructions.
- Client-only search and native expandable topics, role/mode/version metadata, responsive styling and explicit A4 Print / Save as PDF. Print includes the full permitted guide rather than only matching search results. Inline native help disclosures do not navigate, replace the scoring screen, or trigger actions.
- Contextual help integrated into Prematch, Scoreboard including Pull/confirmation and recovery, Projector, Admin Devices and Audio, Local Recovery and the update notification. The existing Version Manager still owns checking and update confirmation; its existing notice is rendered through a single visual outlet in the current authentication boundary. The Phase 9 gate remains unchanged; leave the guide for an existing verified safe screen when needed.
- No new Firestore reads, writes, subscriptions, heartbeats, polling, backend collections, rules changes or dependencies. Guide uses no TournamentDataProvider lease. Existing session/account/device/tournament watchers remain unchanged. No new operational permissions or changes to scoring, result persistence, authority, audio or durable recovery.

## Validation completed
- Focused application tests: 115/115 (Phase 9A + Phase 7/8B/9 regressions). Full application suite: 463/463 (449 preserved + 14 added).
- Isolated Auth/Firestore Emulator project `demo-badminton-security-tests`: security suite 18/18; tournament lifecycle 1/1 (22 matches, 754 rallies); four-device Phase 8B integration 1/1.
- Production build, local production artifact verification, ESLint, Git diff validation passed. Existing Vite large-bundle advisory remains. Production build is local only; no production data access.
- Metrics: `phase9a-metrics/tournament-lifecycle.json`, `phase9a-metrics/phase8b-modes.json`. Prior Phase 8B metrics file preserved after test run.
- No browser automation, Computer Use, screenshots, physical-device tests, deploy, commit or push. Manual acceptance is deferred to the checklist in `phase9a-user-guide-report.md`.
