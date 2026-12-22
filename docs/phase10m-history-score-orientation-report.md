# Phase 10M - Match History court-oriented score correction report

22 December 2026 (IST). Repository `badminton-scoreboard-web`, starting HEAD `c5255aacd98bd98a4cd74c73dd1a6d31be75b244`, initially clean. This is a focused display correction; all canonical scoring, result identity and synchronization/authority/audio behavior remain unchanged.

## Root cause and reproduction

`src/components/MatchHistoryView.jsx` previously rendered `row.score.teamA` followed by `row.score.teamB` for every row, whereas `getHistoryRowDisplay(row, history.rallyRoster)` passed its own historical `snapshot.courtSides` to `MiniCourt`. Therefore, after an end change, the physical left team could be B while the numeric left score still belonged to A. This was a deterministic presentation defect, not scoring, recovery or persistence corruption.

The test fixture in `src/utils/historyScoreOrientation.test.js` builds SF1 with 15-point games. Game 1 is completed at 21-20 (41 rallies), Game 2 begins with B on the left, and A receives five points while B receives two (rally 48). Canonical score remains `{teamA: 5, teamB: 2}`. The old History renderer showed 5-2; the corrected live popup and completed History render 2-5, matching B1/B2 on the left and A1/A2 on the right. The team-based game summary remains in A-B order.

## Display approach

- `src/utils/rallyHistory.js` adds `getHistoryScoreDisplay(row, teamInfo)`: the row's `courtState.leftTeam` selects the first score; the other logical team supplies the second. This is exactly the court state used by `getHistoryRowDisplay` and `MiniCourt` (not the current scoreboard orientation). No score object, court record, revision, event ID, winner, team, or saved history is mutated.
- Game starts use `gameInitialStates[].court`; ordinary and terminating rallies use decoded `rallyHistory[].after`. The compact five-bit court includes the physical left logical team (bit 4). A game-ending row captures the post-rally court before engine reset/end swap. At the deciding-game threshold, the existing confirmation changes only the threshold rally's after-court, so that row updates with the diagram; previous rallies keep their recorded court. Later Undo and hydrated state naturally render the restored rows. The existing supported physical end changes are game transitions and confirmed deciding-game swaps; prematch Swap Teams changes logical rosters/IDs, not the display ordering algorithm.
- For version-1/legacy data, retain the existing display-only reconstruction from validated adjacent pre-rally records, deterministic rally service/positions, or an exact matching current snapshot. Tighten the last case and reconstructed zero-start case to require a valid service/position record and both distinct known physical sides. An isolated deciding-game threshold without proof of confirmation remains unknown. If there is no reliable court state, render the available score in canonical Team A - Team B order with an explicit per-row label and existing court-state warning; no fabricated court. If orientation is known from court bits but roster is missing, numeric physical order remains known, while the player diagram is unavailable. No migration required.
- `MatchHistoryView` is reused by the Scoreboard History dialog, Match History screen (live and permanent selected result), Offline Recovery screen and Scoreboard local recovery inspection. All Games and per-game filters select existing rows, so the same formatting applies in each. The table heading reads Score (Left - Right), actual UI uses en dashes. Each row has visible left/right score, tooltip and accessible text naming the teams and sides; fallback text is explicit. Widened score column inside the existing horizontally scrollable table; no whole-screen redesign. Game summaries and Match Results remain canonical team-based, and audio announcements unchanged.

| Historical court | Canonical A/B | History before | History after |
|---|---|---|---|
| A left, B right | 5 / 2 | 5-2 | 5-2 |
| B left, A right | 5 / 2 | 5-2 | 2-5 |
| B left, A right (game start) | 0 / 0 | 0-0 | 0-0 |
| unknown | 5 / 2 | 5-2 without order label | 5-2 (Team A - Team B) |

## Modified files

- `src/utils/rallyHistory.js` - display helper and known-legacy-court guard, no stored schema/serialization changes.
- `src/components/MatchHistoryView.jsx` - shared history UI, column heading, accessible label and legacy marker.
- `src/index.css` - score column and accessible/fallback text styles, internal scroll widths adjusted from 860 to 880px.
- `src/utils/historyScoreOrientation.test.js` - ten new tests; real engine, JSX, MiniCourt, result transaction and durable journal fixtures.
- `docs/phase10m-history-score-orientation-progress.md`, `docs/phase10m-history-score-orientation-report.md` - progress/evidence.

## Regression evidence

| Area | Evidence |
|---|---|
| Reported SF1 and Game 1/2 initial, pre-reset terminal court | real 48-rally fixture and actual rendered row |
| Prematch Swap Teams | swapped logical team IDs, names and subsequent end change |
| 15/21 deciding-game changes (8/11) | before, after confirm, preceding rows unchanged, new rally and Undo |
| Undo across boundary | obsolete game-2 row removed, game-1 court restored |
| 15/21 max matches (123/177 rallies) | all rows agree with encoded court incl. end-game/match, canonical sets, persisted full/summary payload and permanent history |
| Live popup & permanent history, filters | actual JSX and MiniCourt rendered, real selection handlers for All Games/1/2/3 |
| Refresh, Pull and offline recovery | JSON state round trip, validated Pull, actual journal recreation and restored game, repeated render adds zero sync writes |
| Legacy | reliable v1 reconstruction, unknown threshold and malformed orientation fallback, absent initial orientation not invented, known orientation without roster |

Targeted history/scoring/recovery suite **105/105**. Initial targeted run was 104/105 because the mock selection handler looked for a string while JSX renders numbered button children as an array; test harness fixed without changing the application or weakening assertions. Consolidated application suite **669/669** (659 prior + ten new). This preserves the requested 691 combined required baseline and the existing supplemental specs; see the exact test-count reconciliation below. Required isolated emulator gates also passed (see below). The two earlier supplemental stress/workload specs and historical results are preserved unchanged; they were not rerun for this local rendering-only change. No test assertions were removed. Logs: `%TEMP%/phase10m-targeted.log`, `%TEMP%/phase10m-application.log`, `%TEMP%/phase10m-validation-20261222/`.

ESLint PASS; Vite production build PASS (existing large JS chunk warning); production artifact verified local only: version 0.9.0, `0de8d9ad-4fb8-4179-9655-8e009308eaae`, project `badminton-tournament-nasibpur`, HEAD as above, dirty source. No production verification reads/writes; the verification script checks local artifacts. Git diff validation passed (both working-tree and cached diffs checked; new-file whitespace checked). During implementation testing, the six Phase 10M files became externally staged; no staging operation was performed by this agent, and the index was preserved. At closure, HEAD is `0fb103d` (Phase 10M implementation). The pre-existing modified `.firebase/hosting.ZGlzdA.cache` was preserved; its presence is not independent deployment evidence.

## Security, quota and compatibility

No new Firestore application operations, listeners, polling, heartbeat, scoring-time or security-rule-dependent reads/writes/deletes. History still uses its existing data sources. Local presentation functions are pure; no new dependencies, data/schema migration, security rule change, or backend. Canonical result ordering, authority epochs, mandatory Pull, recovery, multi-tab ownership and local audio preferences are unchanged. The older frontend can still read the same history documents (but will display scores in the old order until updated).

## Manual acceptance closure (22 December 2026 IST)

The operator confirmed that all 12 Phase 10M manual acceptance scenarios passed, with no additional defects or observations reported. This list records exactly the reported scope; no unreported physical, legacy, audio or viewport-specific test is claimed as separately exercised.

| # | Manual scenario | Status |
|---:|---|---|
| 1 | Team A on left - correct score ordering | PASS |
| 2 | Team B on left - correct score ordering | PASS |
| 3 | Reported Game 2 scenario displays 2-5 | PASS |
| 4 | Initial 0-0 entries | PASS |
| 5 | Historical orientation across game transitions | PASS |
| 6 | Third-game court change in 15-point format | PASS |
| 7 | Third-game court change in 21-point format | PASS |
| 8 | Undo across court change | PASS |
| 9 | All Games and individual game filters | PASS |
| 10 | Completed match history matches live history | PASS |
| 11 | Refresh and mandatory Pull preserve history | PASS |
| 12 | Mobile and desktop column heading and layout | PASS |
| | **Manual acceptance total** | **12/12** |

The manual evidence is the operator's supplied acceptance confirmation, not an independent deployment or browser verification carried out by this agent. The automated regression evidence includes the other targeted cases (e.g. prematch Swap Teams, legacy unknown orientation, offline restoration and terminal results). No new manual work is required for Phase 10M functional closure; standalone audio/hardware, exact viewport-width or production-specific checks are not independently asserted here.

**Functional acceptance: GO. Phase 10M: CLOSED.** The previous conditional recommendation's manual acceptance condition is satisfied. Functional closure does not imply production deployment or approve it. The correction is Hosting-only if deployment is separately requested; no Firestore rules deployment or migration is required. Production deployment was not independently verified and is not claimed.

## Consolidated required integration gates (final)

Each current-rule suite ran against fresh Auth/Firestore loopback emulators (demo project `demo-badminton-security-tests`); archived compatibility ran separately with verified pre-10H rules from `9fe420e`. All process exits were zero. No deployment or production interaction.

| Gate | Passed |
|---|---:|
| Device bootstrap / concurrent identity | 8/8 |
| Firestore authorization | 10/10 |
| User management | 4/4 |
| Readiness | 1/1 |
| Phase 10E retirement/deletion | 2/2 |
| Phase 10F swapped match/recovery | 1/1 |
| Phase 10G registration | 1/1 |
| Phase 10G tournament | 1/1 |
| Phase 10H integrity | 2/2 |
| Phase 10H migration compatibility | 2/2 |
| Phase 8B authority/audio/recovery | 1/1 |
| Full 22-match lifecycle | 1/1 |
| Current rule total | 34/34 |
| Archived compatibility | 1/1 |
| **Application + emulator required** | **704/704** |
| Supplemental device pressure / optimized normal15 workload | 2/2 historical, not rerun in Phase 10M |

Full lifecycle result: 22 matches (Outdoor 15 and Indoor 7), 754 effective scoring rallies (544/210), 845 live-write calls (607/238), 23 result saves, one result deletion, 848 public snapshot deliveries. These equal the previous accepted Phase 10L counts; emulator adapter observations are not billed Firestore production usage. Phase 10M adds zero operations. Supplemental specs and metrics were kept unchanged because they verify independent scoring/Firestore workloads not modified by the rendering-only correction; do not count those two historical passes as newly executed. All 704 required tests ran during Phase 10M implementation, with no failed final gate. No suites were rerun during manual acceptance closure. See the local logs in `%TEMP%/phase10m-validation-20261222/`.

## Required regression test inventory reconciliation (691 to 704)

The Git test inventory and existing validation outputs were inspected without executing tests. The required emulator inventory stayed unchanged at 34 current-rule tests plus one archived compatibility test (35 total); `git diff --name-only 29807b2 HEAD -- security-tests` returned no changed test files.

| Milestone | New application tests | Application total | Required emulator total | Required total |
|---|---:|---:|---:|---:|
| Original Phase 10L (`29807b2`) | Baseline | 656 | 35 | 691 |
| Default audio OFF follow-up (`5f4cd70`) | +1 | 657 | 35 | 692 |
| Remove spoken Deuce follow-up (`c5255aa`) | +2 | 659 | 35 | 694 |
| Phase 10M (`0fb103d`) | +10 | 669 | 35 | 704 |

The original baseline is 656 + 35 = 691. The 13-test increase comprises:

- **+1** in `src/utils/useMatchAudio.test.js`: fresh devices remain silent until explicitly enabled; no historical replay.
- **+2** in `src/utils/audioManagement.test.js`: tied score announcements without the former Deuce suffix, one test each for 15- and 21-point formats. The pre-existing completion/service/court-change test was updated, not counted as an addition.
- **+10** in `src/utils/historyScoreOrientation.test.js`: SF1 rally 48 (1), prematch Swap Teams (1), deciding-game changeover and Undo (2 formats), Undo across game start (1), maximum match/history/result persistence (2 formats), live/permanent filtering (1), refresh/Pull/durable journal (1), legacy orientation/fallback (1).

The final `phase10m-application.log` records 669 tests, 669 passes and zero failures. The existing isolated emulator logs record all 13 process exits as zero and 35/35 tests passed (34 current rule + 1 archived compatibility). Thus the final required regression total is **669 + 35 = 704/704**. Targeted tests are a subset of required tests, not added to the total. The two supplemental stress/workload tests (device pressure and optimized normal15 Outdoor/Indoor workload) previously passed in Phase 10L (2/2), were not rerun during Phase 10M, and are excluded from the required count. No supplemental pass is attributed to a new execution.

## Final closure summary

| Gate | Result |
|---|---|
| Required automated regression | 704/704 PASS |
| Operator-reported manual acceptance | 12/12 PASS |
| Additional Firestore operations | 0 |
| Additional defects/observations reported | None |
| Functional acceptance | GO |
| Phase 10M | CLOSED |
| Production deployment | Not independently verified; not claimed |

Closure modifies only the two Phase 10M documents. No application code changed, rebuild or regression suite rerun, production data modified, deployment performed, commit or push made, or Phase 11 initiated. Feature freeze remains active.
