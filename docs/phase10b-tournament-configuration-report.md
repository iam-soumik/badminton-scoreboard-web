# Phase 10B — Tournament configuration defect report (15 December 2026)

## Decision and baseline
Clean HEAD `70395b2` (Phase 10A); 488 baseline application tests. Owner explicitly accepted conditional temporary gRPC audit exception for the January 2027 tournaments; target deferred Firebase migration review and performance **9 January 2027**. Four high audit package entries remain, originating from two server-side advisories, not zero vulnerabilities. Phase 10A reports updated. Before release require fresh connected npm audits, confirmation of static production Hosting and absence of affected independently deployed backend, all remaining automated/manual acceptance, reassessment if relevant advisories, dependency tree or backend change. No release approval/deployment. `package.json` SHA-256 `a1dc25ad357ee80de9f6f40bbaea372eba1c0a1a85a4fbc08cd90921e70733fc`, `package-lock.json` SHA-256 `dbb93d62c4e945c389d1fd7057faef41013a477ddc5b3f2e4439d66acaf8716b` unchanged.

## Root cause and source trace
- `src/pages/TournamentManagementScreen.jsx` and `src/pages/TournamentSetupScreen.jsx` independently selected PREQF for all sizes >=16. Thus 32 selected PREQF (capacity 16). `src/utils/tournament.js` additionally defaulted missing firstRound to QF, trusting caller-supplied mismatch. `src/utils/tournamentReadiness.js` checked round capacity, flagging 32/PREQF, but did not repair it. `MatchCreatorScreen.jsx` slices round order from configured firstRound; incorrect value excluded SUPER32. `utility.js` already defined SUPER32, numeric labels, round aliases/priorities and winner/result identity logic. `firestore.rules:222,363-373` already allows SUPER32 and exact document IDs `SUPER32([1-9]|1[0-6])`, PQF1-8, QF1-4, SF1-2 and singleton `final`; no new round or security-rule change. Rules permit approved Admin tournament-document writes (client validation is not a new server rule); match mutations already require active scope, guard and pending status, immutable match label/round, singleton Final slot.
- Existing Prematch `getActiveTournamentRound` selected earliest incomplete **created** match. A partially configured 32-team round could finish its created subset, then expose a later round before every earlier slot was present. The fix explicitly validates each numbered SUPER32 bracket round and its actual earlier winner chain, including explicit bye/auto-advance slot records, without changing historical smaller size partial-bracket behavior. Winner matching continues using immutable result IDs/legacy identity helpers, not arrival order; Final uses SF1/SF2 slots. Earlier round completion requires distinct entrants, one valid participant winner per slot, no missing/duplicate slots or contradictory winners. Later matches must use confirmed earlier winners; no future match eligible when a full earlier round is incomplete. Match Creator and its mutation transaction use the same winner chain, not a UI-only gate.

## Before and after

| Size | Existing UI mapping before | Correct now | Existing match labels/count |
|---:|---|---|---|
| 2 | Direct Final already supported in engine, not offered in menu | F (Final); expose existing supported direct Final choice | 1 (`final`/Final) |
| 4 | SF | SF | SF1–SF2 |
| 8 | QF | QF | QF1–QF4 |
| 16 | PREQF | PREQF | PQF1–PQF8 |
| 32 | PREQF (incorrect) | SUPER32 | SUPER321–SUPER3216 |

Shared exact mapping and round order in `utility.js` reused by both configuration screens, creation/edit validation, Match Creator, Prematch, and Readiness. No extra supported tournament sizes; direct Final was already supported by program/rules/tests. Unsupported sizes rejected by creation and size-change validation. Canonical starting round derived at transaction boundary, not trusting form round. Both forms display start round; existing inconsistency visible, no implicit repair on viewing, loading, or editing metadata. Configuration creation protects against ID overwrite with a point-read/transaction; edits read current configuration, update allowed fields only (preserving identity/createdAt and untouched values). Existing valid 8- and 16-team tournaments preserve prior progression policy and both scoring formats.

| 32-team round | Matches |
|---|---:|
| SUPER32 | 16 |
| PREQF | 8 |
| QF | 4 |
| SF | 2 |
| Final | 1 |
| Total | **31** |

The new regression suite exercises all 31 actual match-management helper transactions in a local in-memory Firestore transaction fixture for **each** game format (15 & 21). Verified labels, numeric ordering (including SUPER3210–16), confirmed actual winner IDs, cache-visible pending options, completion, stable IDs, single Final, no future round while earlier slots absent, invalid winner/duplicate/explicit bye handling, and controlled configuration writes. This is not a claim of a real 31-match Emulator or physical-device scoring rehearsal; those integrations still require completion. Scoring engine untouched.

## Existing tournament safety and manual correction
- No startup migration, bulk write, team/result deletion, bracket regeneration, history rewrite, or existing-document modification performed. Detected legacy 32/PREQF cards show existing and expected round; Setup, Create Match, Prematch and Readiness report issue. New match schedule mutations and new Prematch/Start selection are blocked for mismapped configurations. Existing already-live game scoring is not redesigned or interrupted; finish safely using existing authority/recovery flow. Existing result/history views unchanged.
- For an affected empty tournament, Admin opens Tournament Management → Edit → check **Correct starting round explicitly (only before bracket activity)** → Save; alternate existing Tournament Setup screen has the same explicit control. Size stays 32. Ordinary metadata save preserves legacy round. Explicit size change derives correct first round. Transaction checks local authorized tab and unresolved same-account recovery including previous devices, server live state (including loaded/prepared, live, paused, finished-not-cleared, pending sync/result, active audio), tournament-local match-management guard, Final slot, and bounded server-confirmed evidence queries for schedule, canonical results and summaries. A bracket with any recorded activity is refused even if the schedule was subsequently deleted. If shrinking, bounded team count check prevents dropping size below registered team count; no teams are deleted. Format-only change is guarded by local and live-state checks, does not rewrite bracket. Server reads serialize against the config/guard/live point reads used by match writers. These are supported application path safeguards, not a new Firestore rule constraint on out-of-band privileged admin writes; avoid concurrent out-of-band edits and team registration while correcting.
- If matches, results, Final reservation, prior schedule activity or live/recovery conflict exist, **do not reset or bulk-edit**. Complete/resolve existing loaded match safely, preserve tournament and all records, create a separate correctly configured 32-team tournament when operationally safe and register/schedule explicitly as required. If continuing that exact existing bracket is necessary, arrange separate reviewed data reconciliation; no automatic migration approved. Do not switch tournaments while previous active match/result/recovery is unresolved. No rules weakened and no new authority bypass.

## Firestore impact
No new listener, polling, heartbeat, per-rally reads/writes or cache source. Shared Phase 7 cache retains team/match/summary leases, stale invalidation and confirmed settings; valid size correction may cause scoped Match Creator remount once (not rally-level), while existing active tournament config listener supplies updated config. Standby/Admin passive policy unchanged. New creation: one point read for unused ID and one config write rather than blind upsert. Ordinary metadata edit: one config transaction read and one config write; format-only change: one additional live read. Structural edit: at most four config/guard/slot/live document reads plus up to three server queries bounded to one record each to check evidence, with an extra bounded team count query only when shrinking (limit new count + 1); one config write if allowed, no schedule/team/result writes. Existing scheduled match mutations reuse existing match/result/guard scan and strict 32-team winner checks in memory; legacy name-only winner resolution may need a roster read (Final already reads roster). Transaction retries can repeat checks; no additional periodic work. Quantitative real Firestore delivery/operation metrics remain pending isolated integrations. No rules modifications or production access.

## Actual validation

| Validation | Result |
|---|---|
| Targeted `node --test src/utils/phase10bTournamentConfiguration.test.js` | **13/13 passed**, exit 0, 0 skipped/failed |
| Full `npm test` | **501/501 passed** (488 baseline + 13), exit 0; 0 failures/skips; focused tests included, not double-counted |
| Full `npm run test:rules` (18) | **Not rerun** in 10B; earlier 10A attempt repeatedly stopped by unrelated Visual Studio telemetry despite explicit opt-out; 16 prior individual passes, no complete suite result. Do not treat as current regression validation. |
| Tournament lifecycle integration | Pending |
| Phase 8B four-device integration | Pending |
| Phase 10 readiness integration | Pending |
| Production build | Exit 0, Vite 7.3.8, 161 modules, 4.51s; JS 860.60 kB (268.73 gzip), CSS 44.40 kB (9.75 gzip). Prior 853.31/266.50 JS, existing >500 kB advisory only. |
| `npm run verify:production` | Exit 0; static artifacts, manifest identity, Hosting cache, recovery worker verified (local only) |
| ESLint | Exit 0 |
| Git diff and cached diff checks | Exit 0; CRLF conversion advisories only |
| Distinct completed test count this phase | 501 application; 18 security + 3 integration pending (expected 522 distinct after all pass) |

### Updated Phase 10A artifact exposure check
After final production build, repeated instrumented Vite `build({mode:'production',build:{write:false}, ...})` and Rollup module graph inspection. 161 graph modules, 157 emitted, zero externals; no @grpc/grpc-js, @grpc/proto-loader, protobufjs, @protobufjs or Node Firestore/compat modules. Both browser WebChannel blobs present. Existing `dist/assets/index-sslxwVAT.js`, 860596 bytes, SHA-256 `ba6a97a47706c83e23301932f1fc2f45abb5ef1c2bb1b15363f14a8cb27fb3a0`; exact byte-equivalent after normalizing generated build ID/date/commit (normalized SHA-256 `413ba52d8a64260462bb9383ff247108b5049d5b974d57e63d6ee202c090653f`). Graph result independent of npm audit; no dependency manifest change, no live production Hosting inspection. Build output static; Phase 10A evidence file remains historical original evidence, not overwritten. Last connected audit four high; fresh audits and production topology confirmations still required for release.

## Pending isolated tests — local Windows CMD
Prior repeated auto-review denial specifically blocked an unrelated Visual Studio telemetry egress even after explicit opt-out. User asks not to repeatedly retry or bypass; no further emulator process started in Phase 10B in this environment. Execute locally against explicitly isolated demo project and configured loopback ports `firebase.test.json` (18080 Firestore, 19099 Auth), not the production project. Use installed Firebase CLI/Java and no production accounts. Phase 8B integration may write its prior metrics file; preserve historical values and copy fresh results separately.

```cmd
cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
npm run test:rules
npm run test:lifecycle
firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase8b-optimization.spec.mjs"
firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase10-readiness.spec.mjs"
```

Before release run fresh connected `npm audit --omit=dev` and `npm audit`, confirm Hosting and backend topology, consolidated manual acceptance (including actual 32-team config/create/edit and full progression, 8/16 unchanged, current 15/21 matches, correct Admin role and Primary/mandatory Pull), and git diff checks. Preserve audit findings and obtain release approval. No browser automation or Phase 11 started.

## Files changed
- Phase 10A progress/report: owner security exception and follow-up graph evidence.
- `src/utils/utility.js`, `src/utils/tournamentConfiguration.js`, `src/utils/tournament.js`: centralized mapping and safe transaction logic.
- `src/pages/TournamentManagementScreen.jsx`, `src/pages/TournamentSetupScreen.jsx`, `src/App.jsx`: mapping/explicit correction and recovery/tab context.
- `src/pages/MatchCreatorScreen.jsx`, `src/utils/matchManagementTransaction.js`: 32-round progression/legacy guard, stable IDs/Final untouched.
- `src/components/PrematchPanel.jsx`, `src/utils/prematchData.js`, `src/utils/tournamentReadiness.js`: eligibility, warnings and readiness consistency.
- `src/utils/phase10bTournamentConfiguration.test.js`: 13 new regression tests; docs/phase10b-tournament-configuration-progress.md and this report.
- Dependencies, rules, version/recovery infrastructure, tournament isolation, auth roles, scoring, history/audio, Phase 7 cache, Phase 8B modes, Phase 9 updates and guide unchanged. No deploy, commit, push, production data modification or Computer Use.

**Verdict: Phase 10B configuration and 32-team bracket regression fix implemented; application/build validation passed; release still conditional on pending 21 Emulator/integration tests, manual acceptance and Phase 10A security exception checks.**
