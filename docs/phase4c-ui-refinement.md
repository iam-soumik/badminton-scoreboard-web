# Phase 4C — UI refinement and responsive acceptance

Implemented against `cc2c391` (committed match-start correction). This phase changes presentation, not the scoring engine, Firebase rules, account/device authority, cache architecture, synchronization, or durable recovery.

## Changes

| Requirement | Implementation |
| --- | --- |
| UI-01, UI-02, UI-05, UI-07 | Reusable SVG Back control, responsive header and clock, one branding title, in-flow home menu sized to available space. |
| Active tournament banner | Compact wrapping with existing name, edition, team count and game format. |
| UI-03 | Native button disclosures with SVG chevrons, expanded state and controlled content; no 500px expanded-height cap. |
| UI-04, UI-06 | Responsive Match Creator columns and cards; compact explicit refresh action; visible form labels and team/player names. |
| UI-08–UI-13 | Compact Admin device cards, labeled filters, clear heartbeat/role/mode status, green eligible Primary action, separate display assignment, secondary device details. |
| Other responsive safeguards | Team and tournament layouts, results/history scroll containment, popup sizing and Prematch grid track sizing. |

Current Primary assignment revalidation remains available under Device details, using the original guarded transaction. A current Projector is shown as assigned instead of presenting a redundant same-mode assignment button. Heartbeat status is not proof of an active browser connection. No additional Firestore listener, poll, heartbeat, schema field or fetch for presentation is introduced.

## Manual visual acceptance (pending)

Check the following CSS viewports in portrait or landscape as appropriate: 360×800, 390×844, 412×915, 768×1024, 1024×768, 1366×768 and 1920×1080. Prioritize Samsung Galaxy S23 Chrome in portrait, then landscape.

- Home: a single branding title, readable time, compact banner, all authorized buttons and Sign out accessible without sideways scrolling.
- Back: consistent position, accessible label, keyboard focus and correct return to home.
- Match Creator: desktop side-by-side and mobile stacked; long teams/player names wrap; QF/SF/Final chevrons expand and collapse using touch and keyboard. Expand a round with many matches to check every card remains accessible.
- Refresh: compact action, loading/disabled feedback and successful explicit retry after an error. No automatic extra reads.
- Admin: search, mode and heartbeat filters; current Primary badge; green eligible Primary action; disabled Admin-only/Viewer assignment; separate Projector action and details disclosure.
- Authorization: confirm all menus and device/match actions respect the approved account and mode; Referee deletion remains unavailable. Test Primary handover and Pull/confirmation using only an isolated test tournament/environment.
- Results/history: wide table contents scroll within their frame, not the whole page. Check popup sizing and long names.
- Confirm 15- and 21-point Prematch and scoreboard layouts, including rotation, set dialog and New Match, without affecting scoring functionality.

No browser, screenshot or physical-device testing was performed for Phase 4C, as requested. The viewport matrix is a manual acceptance checklist, not a claim of visual verification.
