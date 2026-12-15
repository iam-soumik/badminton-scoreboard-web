# Phase 10C — Mobile scoreboard control layout (correction)

Date: 15 December 2026. Git baseline: `1462a0e` (Phase 10A/10B). The original Phase 10C files were staged when this investigation began; their prior implementation was preserved for a before/after reproduction. Existing staged Phase 8 metrics changes were not altered.

## Confirmed defect and root cause

Manual testing at a 412 × 924 portrait viewport showed that the lower panel remained in the original players → score → +1 order. The original 506 passing application tests did not verify browser geometry.

- `src/App.jsx` routes a Referee's scoreboard through `ScoreboardScreen`; `src/utils/scoreboardView.js` selects that route according to the account's existing permissions. Display routes use `ProjectorView`.
- `src/pages/ScoreboardScreen.jsx` passes `readOnly={!recoveryReady && device?.mode === "primary"}` to `ScoreboardLayout`. A match can be displayed through the referee route before recovery is ready, during a pending authority/Pull state, or when the tab is not granted ownership (subject to the original `showCourt` and recovery conditions).
- The original Phase 10C `ScoreboardLayout.jsx` appended `scoreboard-control-grid` only when `!readOnly`. Thus it inadvertently excluded the referee presentation whenever temporary read-only protection applied. The same `readOnly` flag is intentionally used by Projector; it is not an appropriate presentation discriminator.
- The selectors `@media (max-width: 920px) and (orientation: portrait)`, `.scoreboard-control-grid > .team:last-child` and its direct `.team-footer`/`.score-btn` descendants are correct for the existing stacked flex DOM. The active enabled Primary reproduced the reversal in the original CSS; the read-only referee did not receive the class. No nested-wrapper error or later CSS override was found. No CSS rewrite was needed.
- The existing tests parsed declarations and rendered an enabled Primary and a read-only Projector. They validated disabled-button behavior for a read-only Primary, but **did not verify that this state retained the referee class/visual layout**, and had no browser geometry test. A passing count alone was insufficient.
- `src/main.jsx` registers `recovery-sw.js` only in production builds. A Vite dev session normally loads the current source; an old production worker on the same origin or a stale frontend could be another possible explanation in the user's specific tab. That tab's service worker, bundle and actual recovery state were not inspected (the user prohibited production Firebase access). The class omission was independently reproduced with the original staged source, fresh CSS, and no service worker. No cache/recovery data was cleared.

## Correction

`ScoreboardLayout.jsx` now takes the presentation-only `refereeLayout` prop, defaulting to `false`. `ScoreboardScreen.jsx` sets it unconditionally on the referee scoreboard, so the responsive class does not depend on read-only, authority readiness, recovery/Pull, paused state, device mode or enabled controls. `ProjectorView` does not set it, preserving its presentation. The class does not grant permission; the existing `canControl`, `scoringEnabled`, `canSwap`, `readOnly` and original score handlers are unchanged.

The existing 920px portrait-only CSS reverses just the bottom visual team's two immediate groups and the footer's score/button order. The upper team remains players → score → +1. The lower team now displays +1 → score → players regardless of which logical team occupies it. The original player order, color, typography, button size, divider, and desktop/landscape/Projector layout are retained. No controls are duplicated.

## Actual browser evidence

An isolated Chromium browser fixture loaded the **actual** `ScoreboardLayout`, both team panels, center panel, popup, real scoring engine, and full `src/index.css`. The unmounted Prematch component import alone was isolated to exclude Firebase initialization. The fixture is served only on loopback, with no production configuration, authentication, Firestore, or service worker; Content Security Policy blocks outbound connections. The browser harness checks true element `getBoundingClientRect()` results and computed media-query matches. It uses same-origin iframes as independent CSS viewports for the matrix; one representative top-level 412 × 924 viewport was also checked and captured. These are rendered presentation regression tests of an active Primary/Referee game fixture (including enabled native scoring controls), not authenticated end-to-end Firebase sessions. The original headless Chrome attempt failed to launch its GPU renderer in this environment; the in-app Chromium browser rendered the fixture successfully without altering security settings.

### Before vs after — 412 × 924

| Scenario | Old lower order | Original +1 gap | Corrected lower order | Corrected +1 gap |
| --- | --- | ---: | --- | ---: |
| Ready Primary (enabled) | +1 → score → players | 20 px | +1 → score → players | 20 px |
| Recovery-protected Primary (disabled) | Players → score → +1 | 284.9 px | +1 → score → players | 20 px |

The original recovery scenario had `scoreboard-main-grid` without `scoreboard-control-grid` even though the media query matched. The corrected class is present in both referee cases. The baseline run read the pre-correction layout from the Git index; it reproduced both original behaviors without changing the index or working tree.

### Final geometry checks: 40/40 passed

For each of four portrait widths at height 924, browser checks verified a ready Primary, recovery-protected read-only Primary, paused, before game start, unauthorized, Active Referee, prematch team swap, confirmed third-game court change, and Projector. Both native score controls remained present exactly once, their enabled/disabled state correct, the upper panel unchanged, and the lower panel reversed only for the referee. Both swaps moved Player A names into the lower visual panel without changing its arrangement. Additional 820 × 412 landscape and 1280 × 800 desktop cases (Primary and Projector) retained the original order. No scenario failed.

Viewport-relative lower element top coordinates, rounded to CSS pixels, with `getBoundingClientRect()` of the +1, score, and first/top player badge; the player group bounds were derived from the actual visible player badges rather than their padded wrapper:

| CSS viewport | Enabled lower +1 / score / players Y | Recovery-disabled lower +1 / score / players Y | Boundary gap (both) | scrollWidth / clientWidth (both) |
| --- | --- | --- | ---: | --- |
| 320 × 924 | 699 / 770 / 892 | 523 / 594 / 716 | 20 px | 305 / 305 |
| 360 × 924 | 687 / 758 / 880 | 523 / 594 / 716 | 20 px | 345 / 345 |
| 390 × 924 | 687 / 758 / 880 | 523 / 594 / 716 | 20 px | 375 / 375 |
| 412 × 924 | 687 / 758 / 880 | 523 / 594 / 716 | 20 px | 397 / 397 |

The browser has a 15px vertical scrollbar at these widths; `scrollWidth == clientWidth` verifies no horizontal overflow. Both enabled and disabled buttons measured 59 CSS px high (minimum 44px checked). The top-level representative capture independently measured `innerWidth=412`, `innerHeight=924`, enabled +1 top/bottom positions 293.90625/352.90625 and 372.90625/431.90625, respectively (20 px gap). Screenshot: [phase10c-mobile-scoreboard-412.jpg](phase10c-mobile-scoreboard-412.jpg). The capture provider scaled the saved JPEG to 397 × 890 image pixels; the browser viewport measurements are in CSS pixels, not JPEG pixels.

The opt-in, dependency-free browser regression is reproducible by running `node scripts/verify-phase10c-layout.mjs` and opening the displayed loopback URL. It renders the matrix and reports pass/fail with raw coordinates; `/preview` presents the enabled Primary fixture for visual checks. Optional `--baseline` is applicable only while the original Phase 10C source remains in the Git index. The test server cannot contact Firebase and does not write any production state.

## Automated validation (local)

| Command | Result |
| --- | --- |
| `node --test src/components/phase10cMobileScoreboard.test.js` | 6 passed, 0 failed (previous five preserved, plus call-site/read-only regression; disabled-state assertions strengthened) |
| `npm test` | 507 passed, 0 failed, 0 skipped (506 previously passing preserved) |
| Browser fixture | Original 2 expected baseline behaviors reproduced; corrected 40 passed |
| `npm run build` | Passed; Vite 7.3.8, 161 modules, CSS 44.78 kB (gzip 9.83 kB), JS 860.67 kB (gzip 268.78 kB) |
| `npm run verify:production` | Passed, local artifacts only |
| `npm run lint` | Passed |
| `git diff --check` and `git diff --cached --check` | Passed |

Nonblocking warnings: Vite chunk larger than 500 kB; npm unrecognized `http-proxy` environment configuration; Git LF/CRLF normalization. No dependency upgrade or unrelated optimization was undertaken.

## Files and scope

- `src/components/ScoreboardLayout.jsx` — separate presentation intent from scoring/recovery authorization.
- `src/pages/ScoreboardScreen.jsx` — explicitly select referee presentation.
- `src/components/phase10cMobileScoreboard.test.js` — preserve prior regressions and check the actual call sites and behavior across recovery-read-only and other disabled cases.
- `src/index.css` — existing staged Phase 10C CSS retained unchanged; browser-computed behavior confirmed.
- `scripts/verify-phase10c-layout.mjs` — opt-in isolated browser matrix with actual geometry assertions.
- `docs/phase10c-mobile-scoreboard-412.jpg` and this report — browser evidence.

No scoring logic, authorization, Primary assignment, mandatory Pull or recovery gate, audio, listener/read/write/heartbeat, dependencies, security rules or production Firebase was changed. No extra Firestore operations are introduced by this presentation prop (source inspection; fixture has zero Firebase operations). Package manifests preserved unchanged. No deploy, commit, push, or consolidated Phase 11 testing was performed. The user's exact authenticated localhost session and physical-device checks remain outside this isolated presentation verification; refresh/reopen the user's referee scoreboard normally once safe, without clearing recovery records, and confirm during Phase 11.

**Historical verdict (isolated component validation only):** 40 geometry scenarios and 507 application tests passed. The subsequent user report showed that this did not establish correctness for all actual application routes.

## Follow-up: actual authenticated application investigation and correction

15 December 2026. The previous staged Phase 10C work remains intact. This follow-up inspected `App.jsx`, `scoreboardView.js`, both actual parents of `ScoreboardLayout`, the CSS and the production-only recovery service worker registration in `main.jsx`.

### Additional missed route and root cause

- `App.jsx` uses `scoreboardViewFor(permissions, "scoreboard")`. A Referee enters `ScoreboardScreen`; an Admin-only or Viewer-only account opening **Scoreboard** enters `ProjectorView` with `projectorView={false}`. The separate **Projector Display** menu entry calls `ProjectorView` with its default `projectorView=true`.
- The prior fixture and correction only supplied `refereeLayout` from `ScoreboardScreen`. `ProjectorView` never supplied that prop, so ordinary Scoreboard navigation via the public-live display parent still produced `scoreboard-main-grid` alone. In that route the CSS media query could match but the lower-panel reversal selector could not. Both controls were disabled correctly; they should still be adjacent in the ordinary Scoreboard presentation.
- The new presentation-only prop is `scoreboardRoute` (default false). `ScoreboardScreen` supplies it unconditionally and `ProjectorView` supplies `scoreboardRoute={!projectorView}`. The dedicated Projector Display intentionally keeps the original order. This is independent of recovery, authority, account roles, button enablement and scoring state. Existing CSS, handlers, `readOnly`, `canScore`, and Firestore operations are unchanged.
- No evidence establishes whether the user's specific localhost tab used that route or stale assets. The exact user session was not accessed, since its Firebase environment was unverified. On the isolated dev server the transformed configuration explicitly indicated `DEV=true`, `PROD=false` and both emulator flags true. The actual public-live and referee routes subsequently rendered from current source. The production service worker registration is gated by `import.meta.env.PROD`; no browser storage or recovery records were cleared. A test-only Vite dependency optimizer HTTP 504 was encountered during setup and resolved by using a separate Vite cache directory; that is not evidence that the user's screenshot was caused by caching.

### Actual application browser evidence (not an isolated component fixture)

The test used the full Vite app with `VITE_USE_FIREBASE_EMULATOR=true` and `VITE_USE_FIREBASE_TEST_EMULATOR=true`, demo project `demo-badminton-security-tests`, Firestore on `127.0.0.1:18080`, Auth on `127.0.0.1:19099`, and isolated app origins on ports 15179 and 15180. The emulator banner was visible. The CLI initially could not access its normal user configuration; an empty temporary CLI config directory was used for the local demo emulator. No production Firebase was connected or modified. Synthetic approved accounts and an eight-team, 15-point tournament with QF1–QF4 were created only in the emulator. Browser sessions used the real login, device registration, Admin Panel Primary assignment/handover, server-confirmed mandatory Pull (empty match), operator confirmation, Prematch match selection and Start Match controls.

| Actual route / condition | Result from rendered DOM and interaction |
| --- | --- |
| Primary Referee, before game start (412×924) | Both scoring controls disabled, upper column, lower column-reverse with reversed footer, 20 CSS px between +1 buttons |
| Prematch Swap Teams | Correctly reversed the displayed teams; both controls remained disabled and adjacent |
| Start QF1, enabled controls (412×924) | Both controls enabled; upper players/score/+1 and lower +1/score/players; gap 20 px |
| Score both teams after swap | Each real +1 awarded the point to the correct displayed team; score 1–1 |
| Pause and resume | Both controls disabled during Pause, same ordering and gap; resumed scoring enabled |
| Game 2 court change and between-game state | Teams moved to opposite court panels; disabled controls retained correct ordering and 20 px gap |
| Game 3 mid-game court change at 8 | Confirmed actual court-change popup; teams/scores moved across panels; both +1 controls enabled and adjacent |
| Primary Referee landscape 820×412 and desktop 1280×800 | Both team panels and footers retained original column direction, side-by-side layout |
| Separate Admin-only Standby login, ordinary Scoreboard (412×924) | Actual `ProjectorView` public-live route received the server-confirmed QF1 preparation snapshot; class `scoreboard-main-grid scoreboard-control-grid`, both controls disabled, correct order, 20 px gap |
| Same Admin, dedicated Projector Display (412×924) | Actual dedicated menu route rendered the same public preparation snapshot with `scoreboard-main-grid` only; both panels and footers retained `column`, controls disabled |

Actual browser geometry at 412×924 (CSS pixels, viewport-relative, after the third-game court change): upper visible player tops 198.73/254.73, upper score top 336.23, upper +1 top/bottom 432.69/491.69; lower +1 top/bottom 511.69/570.69, lower score top 590.23, lower player tops 704.64/760.64. The gap was 20 px, each +1 was 59 px high, and `scrollWidth == clientWidth == 397` with the browser's scrollbar. For the Admin's real Scoreboard, the upper button bottom was 984.69 and lower button top 1004.69; the lower score top was 1083.69 and player group top 1160.69. For the dedicated Projector the lower players/score/button tops were 998.69/1173.59/1269.59. These measurements confirm the desired separation of route layout from score authorization.

**Actual application screenshot:** [phase10c-actual-application-412.jpg](phase10c-actual-application-412.jpg). Captured the real Primary Referee scoreboard after the third-game court change, at the measured 412×924 CSS viewport (the capture provider scales the JPEG to 397×890 image pixels). Both buttons and both teams are visible. The earlier isolated fixture screenshot is retained separately.

### Separate observed synchronization issue / limitation

After selecting QF1 and using Prematch Swap Teams, the real app showed "Sync failed. Local scoring continues" when starting the match; a retry also failed with Firestore rule evaluation permission errors from the private/public live-state writes (`firestore.rules` lines 381 and 387). The scoring interactions, pause and court changes above were verified in actual local scoring with durable recovery, **not** as acknowledged server scoring writes. Reading the emulator's public projection showed the original server-confirmed prepared QF1, revision 1, idle and 0–0. That explains the independent Admin/Projector waiting state and limits the public-display test to the prepared state; no live-rally synchronization success is claimed. The exact write rejection predicate has not been conclusively isolated (the scheduled-team identity checks are a possible lead). No scoring, authorization, recovery or rules changes, bypasses, or deletion of recovery records were made to force a pass. This warrants separate investigation before release, including a normal start without a Prematch team swap and a repeat of start following Swap Teams. The actual application layout acceptance criteria were verified, but this is not an end-to-end match synchronization acceptance result.

### Follow-up automated validation

- Added a regression rendering the **actual `ProjectorView` parent** with a confirmed public match (only data acquisition stubbed). Tests ordinary Admin/Viewer Scoreboard vs the dedicated Projector, confirms the exact layout class, two controls, still disabled, and checks both App call sites. Prior enabled/disabled and team/court layout tests remain in place. The isolated geometry harness's prop name was updated to match the actual application.
- `node --test src/components/phase10cMobileScoreboard.test.js`: 7 passed, 0 failed.
- `npm test`: 508 passed, 0 failed, 0 skipped; all 507 previous application tests preserved.
- `npm run build`: passed, 161 modules, CSS 44.78 kB (gzip 9.83 kB), JS 860.69 kB (gzip 268.78 kB). Existing chunk size warning retained.
- `npm run verify:production`: passed (static local artifacts and manifest, no production connection).
- `npm run lint`: passed; `git diff --check` and `git diff --cached --check`: passed (existing LF/CRLF normalization warnings only).

The changes remain strictly presentation-only. No added reads, writes, heartbeat, listener, polling or dependency changes were made. Actual browser validation was limited to Phase 10C. No deploy, commit, push, or Phase 11 work was performed.

**Follow-up verdict:** Mobile scoreboard layout verified in the full authenticated emulator application at 412×924, including actual Primary scoring/paused states, court changes, the ordinary Admin read-only route, and the dedicated Projector distinction. All 508 application tests passed. The separate observed synchronization failure and the user's original session/physical-device retest still require attention; do not interpret this as consolidated release acceptance.
