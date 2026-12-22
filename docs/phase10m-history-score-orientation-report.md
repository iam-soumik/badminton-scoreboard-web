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

Targeted history/scoring/recovery suite **105/105**. Initial targeted run was 104/105 because the mock selection handler looked for a string while JSX renders numbered button children as an array; test harness fixed without changing the application or weakening assertions. Consolidated application suite **669/669** (659 prior + ten new). This preserves the requested 691 combined required baseline and the existing supplemental specs; prior Phase 10L had 656+35, subsequent small changes added three app tests. Required isolated emulator gates also passed (see below). The two earlier supplemental stress/workload specs and historical results are preserved unchanged; they were not rerun for this local rendering-only change. No test assertions were removed. Logs: `%TEMP%/phase10m-targeted.log`, `%TEMP%/phase10m-application.log`, `%TEMP%/phase10m-validation-20261222/`.

ESLint PASS; Vite production build PASS (existing large JS chunk warning); production artifact verified local only: version 0.9.0, `0de8d9ad-4fb8-4179-9655-8e009308eaae`, project `badminton-tournament-nasibpur`, HEAD as above, dirty source. No production verification reads/writes; the verification script checks local artifacts. Git diff validation passed (both working-tree and cached diffs checked; new-file whitespace checked). During testing, the six Phase 10M files became externally staged; no staging operation was performed by this agent, and the index was preserved. Latest documentation results are in the working tree.

## Security, quota and compatibility

No new Firestore application operations, listeners, polling, heartbeat, scoring-time or security-rule-dependent reads/writes/deletes. History still uses its existing data sources. Local presentation functions are pure; no new dependencies, data/schema migration, security rule change, or backend. Canonical result ordering, authority epochs, mandatory Pull, recovery, multi-tab ownership and local audio preferences are unchanged. The older frontend can still read the same history documents (but will display scores in the old order until updated).

## Manual acceptance checklist

- [ ] On desktop and mobile portrait/landscape open live Scoreboard History: re-create A left 5/B right 2 and then B left 2/A right 5; verify column heading and diagram.
- [ ] Repeat with prematch Swap Teams, game 2 and game 3 starts, and both 8/11 deciding-game swap prompts; confirm threshold and previous rows do not misrepresent historical sides.
- [ ] Check terminal rows, Undo and game filters; completed history matches live popup, while Results retains team-based set scores.
- [ ] Refresh / perform authorized handover and mandatory Pull / inspect a restored recovery record; verify orientation and recorded scores; do not discard any unresolved production journal.
- [ ] Review legacy unknown score label and unavailable court; readable heading and accessible team descriptions; verify the wide history table scrolls inside its frame at 320/360/390/412px and desktop.
- [ ] Physical device/audio acceptance remains separate; no browser/physical device test was performed in this implementation. Automated JSX checks do not establish actual viewport or audible hardware behavior.

Deployment recommendation: **CONDITIONAL GO - frontend Hosting-only**, contingent on explicit approval and physical acceptance. No rule deployment needed. No production data modified or deployment, commit, push or Phase 11 initiated.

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

Full lifecycle result: 22 matches (Outdoor 15 and Indoor 7), 754 effective scoring rallies (544/210), 845 live-write calls (607/238), 23 result saves, one result deletion, 848 public snapshot deliveries. These equal the previous accepted Phase 10L counts; emulator adapter observations are not billed Firestore production usage. Phase 10M adds zero operations. Supplemental specs and metrics were kept unchanged because they verify independent scoring/Firestore workloads not modified by the rendering-only correction; do not count those two historical passes as newly executed. All 704 required tests ran in this turn, with no failed final gate. See the local logs in `%TEMP%/phase10m-validation-20261222/`.
