# Maintaining the User Guide

## Editorial source and permission contract

- Edit `src/utils/guideContent.js` as the single content source; do not duplicate operational steps inside screens, search or print.
- Keep existing topic IDs stable (contextual help references them), use a unique ID for every new topic, select an existing `GUIDE_CATEGORIES` entry, title, purpose, keywords, steps, and actionable prerequisites/outcome/warnings as needed.
- Inspect actual component labels, eligibility and scoring code before editing a procedure. Do not invent features or use previous phase documentation as the sole source. When a control is conditional, describe the condition and actual safe action; distinguish browser/system functions from application controls.
- `screen` must be the real route guarded by `canOpenScreen`. If a feature is narrower than its screen (e.g. Admin-only match Delete or scoring), supply `permission`. Use `modes` for mode-restricted operation. Use `withoutPermission` only to distinguish actual read-only route behavior, not to grant access. Never infer account roles from device mode, nickname, a URL or user-selectable preview. A topic without a mode restriction must be useful and safe in every permitted mode, including unknown mode.
- Do not create a restricted topic that names or teaches another restricted operation to a role that cannot use it. General guidance to contact the actual authorized operator is appropriate. Mode preparation can describe future steps explicitly conditional on verified promotion where the user is a Referee.
- `src/utils/guideAccess.js` is the single filter for screen, search, context help and print. Use `resolveGuideSection` for new contextual disclosures; never render from the raw catalog or wire a help topic to a mutation. Standby must not acquire score/tournament data subscriptions from help; no extra reads/writes/polling/heartbeat/leases or copied user data.
- `GuideHelp` uses native details + summary without changing the mounted screen. Place compact help near the related condition or control. Keep contextual help readable and separate from action controls. Do not auto-open guide, print, change mode, reload, change screen or bypass safety.
- UserGuideScreen shows the version from `APP_BUILD` (development label in dev) and native print includes all and only permitted topics. Do not hardcode a release number. Do not add sensitive account details, actual recovery data, credentials, or other private data to static instructions. Printed/exported files cannot be revoked.

## Review and regression process

1. Identify actual screen, approved role(s), current mode and prerequisite/eligibility changes. Review source and current tests. Check both scoring formats, authority, server verification, cached/pending/error states, results, audio and update guards when relevant.
2. Update/extend topic and keyword coverage. Reuse `GuideSectionContent` and `GuideHelp` for consistent text.
3. Test all applicable account roles and modes, pending/disabled and revocation, permission union, unauthorized search/direct ID/print exclusion, native print handler and real render. Extend `src/utils/phase9aGuide.test.js`; retain all earlier regression assertions.
4. Run focused Phase 9A and relevant Phase 7/8B/9 tests, full application suite, isolated emulator security and lifecycle when changing integration, production build and verification, ESLint and Git diff checks. Preserve prior metrics; keep new run results separately. Record commands and actual counts, not assumed passes.
5. Perform authorized manual desktop/mobile/A4 checks when requested. Record deferred checks honestly. Do not deploy or change production data in a documentation maintenance task without explicit release approval.
