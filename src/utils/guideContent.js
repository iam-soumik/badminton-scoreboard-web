// Bundled editorial content. Render only through guideAccess.js.
export const GUIDE_CATEGORIES = ["Quick Start", "Operating procedures", "Emergency Ready Reckoner", "Troubleshooting"];
const [QUICK, OPERATE, EMERGENCY, TROUBLE] = GUIDE_CATEGORIES;
const refereeModes = ["primary", "active", "standby"];
export const GUIDE_CONTENT = [
  {
    id: "password-reset", category: TROUBLE, title: "Reset your password", screen: "menu", keywords: ["forgot password", "login", "email", "sign in"],
    description: "Request a reset email for your own account.", path: "Home → Signed-in account → Reset Password",
    steps: ["Finish scoring and confirm synchronization first. Choose Reset Password and confirm your verified address.", "If signed out or the profile action is unavailable, choose Forgot Password at login and enter your registered email.", "Follow the instructions in your inbox. Sign in again if prompted and check your device and recovery status."],
    warnings: ["Keep reset links private. Changing a password does not approve registration, restore access or change roles."]
  },
  {
    id: "navigation-protection", category: OPERATE, title: "Back, refresh and closing the application", screen: "guide", keywords: ["back", "cancel", "reload", "close", "unsaved"],
    description: "Avoid accidental navigation while working.",
    steps: ["Use the screen Back button. Select Cancel to stay on the current screen without changing data, or Go Back to return to the menu.", "Review any displayed warnings before leaving; finish critical work and wait for acknowledgement first.", "Browser or Android Back may show the same confirmation when supported; critical reload/close uses the browser native warning where available."],
    warnings: ["Leaving does not pause a match, acknowledge a result or discard recovery records. Resolve pending changes and recovery first. Browsers may suppress close warnings; do not rely on them as a recovery guarantee."]
  },
  {
    id: "quick-admin", category: QUICK, title: "Administrator setup", screen: "admin", keywords: ["first time", "setup", "approval"],
    description: "Prepare the tournament, accounts and devices before the first match.", prerequisites: "Approved Admin, registered device and server confirmation.",
    path: "Home → Tournament Management / Player & Team Registration / Create Match / Admin Panel",
    steps: ["Create the tournament, set its team count and game format, and select Make Active.", "Register both players per team in Player & Team Registration. Create first-round matches in Create Match.", "In Admin Panel → Users, review registration requests, select Application roles and Approve.", "In Devices, verify device identities, assign an approved Referee as Primary and configure displays. The assigned Referee must complete the required verification.", "Audio defaults OFF. On the intended Scoreboard or Projector Display, enable audio, activate if needed and Test Audio."],
    outcome: "The active tournament, eligible matches, accounts and devices are ready.", warnings: ["Admin permission alone does not authorize scoring. Grant only the roles needed."]
  },
  {
    id: "quick-referee-primary", category: QUICK, title: "Primary Referee quick start", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["setup", "first match", "start"],
    description: "Prepare the assigned scoring device.", path: "Home → Scoreboard", prerequisites: "Approved Referee, verified Primary authority, recovery lock and tournament.",
    steps: ["Open Scoreboard from Home to select Pull Latest Match State, review and select Confirm Restored State when required.", "Wait for Primary ready for scoring and verified tournament data. Resolve local recovery first if blocked.", "In Prematch Setup select an eligible match, verify format, first serve, players and court sides, then Start Match, verify the review and select Confirm & Start.", "Record rallies with the correct +1, confirm game results and review and confirm Start Game 2 or Start Game 3.", "When a team wins two games, wait for the result and live state acknowledgement before New Match."],
    warnings: ["Do not start another match or transfer control while scores or results remain unresolved."]
  },
  {
    id: "quick-referee-wait", category: QUICK, title: "Referee readiness and promotion", screen: "scoreboard", permission: "referee", modes: ["active", "standby"], keywords: ["setup", "waiting", "handover"],
    description: "Be ready to take over only after an authorized Primary assignment.", path: "Home → Scoreboard",
    steps: ["Check the Home account role and device mode. Keep the device signed in and connected.", "Active monitors read-only; ordinary Referee Standby waits without continuous score synchronization.", "Contact Admin if Primary assignment is required. Wait for the verified mode change.", "After promotion, open Scoreboard from Home and use Pull Latest Match State, verify the restored state and Confirm Restored State. The updated Primary guide explains match preparation and scoring."],
    warnings: ["Never score on a read-only device or rely on a cached Standby score."]
  },
  {
    id: "quick-watch", category: QUICK, title: "Watch matches and results", screen: "projector", keywords: ["viewer", "watch", "first time"],
    description: "Use the live public display and permitted results.", path: "Home → Projector Display / Match Results",
    steps: ["Check the tournament name and device mode on Home.", "Open Projector Display and wait for a match to begin.", "Open Match Results, choose the tournament and review its recorded scores and winners."],
    warnings: ["The display is read-only. Do not rely on cached scores as verified live scores."]
  },
  {
    id: "tournaments", category: OPERATE, title: "Tournament Management", screen: "tournaments", keywords: ["create tournament", "edit", "format", "activate"],
    description: "Create or edit separate tournament configurations.", path: "Home → Tournament Management", prerequisites: "Authorized Admin with connection.",
    steps: ["Enter Tournament name, Edition, Venue and Date.", "Choose Number of teams (4, 8, 16 or 32) and Game format (15-point default or 21-point). First round follows team count.", "Choose Create Tournament, or Edit an existing entry and Update Tournament (or Cancel).", "When safe, select Make Active and confirm the (ACTIVE) label."],
    outcome: "The intended tournament is available separately.", warnings: ["Verify the active tournament before entering data. Name, edition, venue and date can be edited during play without altering scoring. Structural changes require verifiably unused configuration; legacy structural history may require trusted migration."],
    troubleshooting: ["If Make Active is blocked, resolve the current match, synchronization, result and recovery before switching."]
  },
  {
    id: "teams", category: OPERATE, title: "Player & Team Registration", screen: "teams", keywords: ["register player", "register team", "add team", "players", "duplicate", "capacity"],
    description: "Register two players as a team for the active tournament.", path: "Home → Player & Team Registration", prerequisites: "Approved Admin or Referee in any device mode; active valid tournament and verified team data.",
    steps: ["Enter Player 1 and Player 2; Team Name is optional. Choose Age Group and add Address if needed.", "Select Save Team and wait for confirmation. The registered team becomes available in Create Match."],
    warnings: ["A duplicate pair is rejected even if player order is reversed. Registration cannot exceed the configured capacity."], troubleshooting: ["Use Refresh Teams if verification is needed. Ask an Admin to activate or correct the tournament."]
  },
  {
    id: "team-management", category: OPERATE, title: "Edit or delete an unassigned team", screen: "teams", permission: "admin", keywords: ["edit team", "delete team"],
    description: "Admin-only corrections to an existing registration.", path: "Home → Player & Team Registration",
    steps: ["Choose Edit, then Update Team or Cancel. Choose Delete only for an unassigned team and confirm once."],
    warnings: ["Teams associated with scheduled, loaded or completed matches cannot be modified. Referees can register but cannot edit or delete existing teams."]
  },
  {
    id: "matches", category: OPERATE, title: "Create Match and edit pending matches", screen: "create-match", keywords: ["match creator", "QF", "SF", "final", "bracket"],
    description: "Schedule eligible match pairings.", path: "Home → Create Match", prerequisites: "Active tournament, teams and verified tournament data.",
    steps: ["Choose Round and Match number.", "Choose Select Team A and Select Team B; select Add Match.", "Under Created Matches open the round; choose Edit for a permitted pending match and Update Match to save.", "Later rounds use eligible previous-round winners. The Final uses resolved SF1 and SF2 winners where applicable."],
    warnings: ["Completed matches cannot be edited here. Avoid duplicate labels and invalid team pairs."], troubleshooting: ["Use Refresh Tournament Data if stale; resolve missing or ambiguous team assignments before continuing."]
  },
  {
    id: "match-delete", category: OPERATE, title: "Delete a pending scheduled match", screen: "create-match", permission: "admin", keywords: ["delete match", "remove schedule"],
    description: "Remove a wrongly scheduled pending match only when permitted.", path: "Home → Create Match → Created Matches",
    steps: ["Verify the tournament and pending match.", "If Delete is available, select it, confirm and wait for the server-confirmed update."], warnings: ["This Admin-only action is not for completed results or live matches. Do not bypass a rejection."]
  },
  {
    id: "accounts", category: OPERATE, title: "User approval and account roles", screen: "admin", keywords: ["user management", "register", "approve", "reject", "save roles", "disable access"],
    description: "Manage access separately from device mode.", path: "Home → Admin Panel → Users", prerequisites: "Server-confirmed user information.",
    steps: ["Share the login page. The new user registers, verifies email and submits a registration request.", "Find the pending user with Search users or Account status. Select Application roles (Admin, Referee, Viewer or Admin + Referee) as appropriate. Choose Approve or Reject.", "For an existing account use Save roles, Enable access or Disable access when permitted; confirm the operation.", "Use Associated devices and View account activity when reviewing authorization changes."],
    warnings: ["You cannot change your own authorization here. Another enabled Admin may remove Admin from Admin + Referee while retaining Referee. Admin-only demotion, disabling, deletion and self-management remain protected. Transfer Primary and clear legacy audio assignments before removing access where required."]
  },
  {
    id: "devices", category: OPERATE, title: "Identify and assign devices", screen: "admin", keywords: ["device card", "nickname", "model", "heartbeat", "set primary", "legacy audio", "active", "standby", "projector"],
    description: "Identify devices by registered account and device, not system name alone.", path: "Home → Admin Panel → Devices", prerequisites: "Server confirmed device state and current Admin authorization.",
    steps: ["Search by name, email, nickname, commercial device model, raw model number, system, device ID or UID. Check Account roles, device mode and Heartbeat; use Device details when necessary.", "Use Edit nickname and Save to distinguish similar devices. The automatically detected model is informational, may be unavailable, and is separate from the nickname and device identity.", "For an approved Referee and active tournament choose Set Primary or Reassign Primary; review warnings and confirm. Wait for Current Primary.", "Use Set Active for monitoring, Standby for a reserve or Assign as Projector for public display. Transfer Primary before changing the current Primary's mode.", "Use Refresh match status after match preparation, completion or legacy assignment changes; Admin Panel is not a continuous score feed.", "If a verified assignment blocks retirement, deletion or configuration, select Clear legacy audio assignment in Devices. This does not mute any updated device. Manage audio directly on Scoreboard or Projector Display and test the physical speaker."],
    warnings: ["Primary requires Referee authorization. A recent heartbeat does not prove synchronized points; older heartbeats alone do not prove disconnection. Set Active checks a maximum of two Primary/Active devices."],
    troubleshooting: ["When controls are disabled, check server verification, account roles and displayed restriction."]
  },
  {
    id: "primary-pull", category: OPERATE, title: "Mandatory Pull and restored-state confirmation", screen: "scoreboard", permission: "referee", modes: refereeModes, keywords: ["pull latest match state", "confirm restored state", "authority", "rally history"],
    description: "Newly assigned Primary must restore and verify server state. On Active or Standby these actions become available only after promotion.", path: "Home → Scoreboard (after verified Primary assignment)", prerequisites: "Connection, correct tournament, current Primary authority, granted recovery lock and no unresolved local copy blocking Pull.",
    steps: ["Wait for assignment; from Home select Go to Scoreboard. In the owning scoring tab, select Pull Latest Match State when prompted.", "Verify match identity, game number, scores, serving player, player positions, court sides and available rally history against the known match. If server confirms no live match, verify this is expected.", "Only when correct select Confirm Restored State; wait for Primary ready for scoring.", "If state differs or is unverified, stop, inspect pending recovery and contact Admin."],
    warnings: ["Pull is mandatory. Confirmation is an operator decision. Never replace unresolved local points with a server copy."],
    troubleshooting: ["Resolve authority errors or recovery conflicts before repeating Pull; a new epoch may require it again."]
  },
  {
    id: "prematch", category: OPERATE, title: "Prematch Setup", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["select match", "first serve", "swap teams", "start match", "format"],
    description: "Prepare an eligible match before the first rally.", path: "Home → Scoreboard → Prematch Setup", prerequisites: "Primary ready, verified tournament data, online and prior result resolved.",
    steps: ["Choose Select Match and confirm loading; verify both teams and players.", "Review Match Game Format; confirm explicitly if it differs from tournament format.", "In First Serve choose Serving Team. Use Swap for player positioning and Swap Teams for team sides before starting.", "Verify court, players, right-court server and 0–0. Choose Start Match. Review the court, server, receiver and format. Choose Back to Edit or check the verification box and select Confirm & Start."],
    warnings: ["Only eligible pending current-round matches can be selected. Do not start stale or wrongly prepared data."],
    troubleshooting: ["Complete Pull/recovery, check tournament and prior result; use Refresh Tournament Data and wait for verification if needed."]
  },
  {
    id: "scoring-rules", category: OPERATE, title: "Scoring formats and service rotation", screen: "scoreboard", permission: "referee", keywords: ["15 point", "21 point", "deuce", "cap", "court change"],
    description: "Understand the best-of-three rally-point rules. Only an authorized Primary operates scoring controls.",
    steps: ["15-point format (default): win by two, deuce 14–14, cap 21 (21–20 wins); deciding-game court change at 8 points.", "21-point format: win by two, deuce 20–20, cap 30 (30–29 wins); deciding-game court change at 11 points.", "Rally winner gains one point. Even serving-team score: serve RIGHT; odd: serve LEFT. If serving side wins, same server changes court with partner; if receiving side wins, service transfers to the player in the proper court for the new score.", "First team winning two games wins the match. The previous game winner serves first next game; teams change sides between games."],
    warnings: ["Check which team occupies each visual side. The engine calculates rotation automatically."]
  },
  {
    id: "scoring", category: OPERATE, title: "Scoreboard scoring, Undo and court changes", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["+1", "undo", "pause", "resume", "start game", "history", "cancel match", "check cancellation"],
    description: "Record rallies and correct mistakes.", path: "Home → Scoreboard", prerequisites: "Verified Primary, completed Pull and recovery, live started game.",
    steps: ["Press +1 on the visual side of the rally winner. Check score and serving-player indicator.", "For a wrong rally use Undo; check restored score, server, positions and history before re-entering.", "Use Pause for interruption, Resume before scoring again, and History to inspect rallies.", "At deciding-game Court Change, change physical sides then select OK. If the triggering rally was wrong, choose Undo instead.", "Review SET RESULT and select OK. Before the next game use Swap if needed and verify the previous game winner's right-court server. Select Start Game 2 or Start Game 3 and verify the court before Confirm & Start.", "To correct early setup, wait for sync and select Cancel Match below the court. Confirm only in live or paused Game 1 at five combined points or fewer. A synchronized Undo can restore eligibility. After acknowledgement correct the same match and confirm a fresh start at zero. If interrupted, reconnect and choose Check cancellation. Keep browser storage intact."],
    warnings: ["Do not score during pause, before game start, after completion or while court-change confirmation is pending. Completion Undo may require result removal and recompletion."],
    troubleshooting: ["If controls are disabled check game state, Primary and recovery restrictions; never bypass them."]
  },
  {
    id: "finish-match", category: OPERATE, title: "Match completion and New Match", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["result", "new match", "finish", "announce", "acknowledgement"],
    description: "Finish and acknowledge the match before moving on.", path: "Home → Scoreboard",
    steps: ["When a team wins two games inspect SET RESULT. Select OK; Announce is available when this device has authorized initialized audio.", "Wait for local recovery saved, live synchronization and result acknowledgement.", "When New Match is available choose it and confirm, then prepare the next eligible match."],
    warnings: ["Do not refresh or bypass a pending result; corrections after completion must finish removal and recompletion."], troubleshooting: ["See Pending match result / New Match unavailable if blocked."]
  },
  {
    id: "active-mode", category: OPERATE, title: "Active device — read-only monitoring", screen: "scoreboard", modes: ["active"], keywords: ["active", "monitor", "realtime", "promotion"],
    description: "Active is not Primary authority. Scoreboard shows live match state read-only (public display for non-Referee accounts).", path: "Home → Scoreboard",
    steps: ["Check tournament and connection before relying on the score.", "Monitor the game and scores without changing points. Audio defaults OFF; enable it only if this is the intended speaker.", "Notify Admin if the scoring device fails; a mode change does not grant account privileges."],
    warnings: ["Active mode is read-only; contact Admin about a device assignment change."]
  },
  {
    id: "standby-referee", category: OPERATE, title: "Standby Mode — passive reserve", screen: "scoreboard", permission: "referee", modes: ["standby"], keywords: ["standby", "passive", "waiting", "continuous score synchronization is inactive"],
    description: "Ordinary Referee Standby Scoreboard does not receive every rally or maintain a continuously refreshed complete match copy.", path: "Home → Scoreboard",
    steps: ["Confirm Standby Mode and correct tournament. Keep signed in and ready.", "Continuous score synchronization is inactive. Outstanding local recovery may trigger limited verification, but scoring is locked.", "After promotion open Scoreboard from Home and select Pull Latest Match State; verify scores, players, positions and rally history, then Confirm Restored State.", "Resolve recovery conflicts before operating. Explicit Projector Display is a separate live public viewing screen with local audio. Passive Standby has no rally announcements."],
    warnings: ["Do not rely on cached scores or repeatedly refresh to obtain points in passive Standby."]
  },
  {
    id: "standby-display", category: OPERATE, title: "Standby device — public viewing", screen: "scoreboard", withoutPermission: "referee", modes: ["standby"], keywords: ["standby", "public display"],
    description: "For a non-Referee account, Scoreboard opens the read-only public display, not the passive Referee Standby scoring screen.", path: "Home → Scoreboard or Projector Display",
    steps: ["Open the display when needed; check tournament and connection.", "Wait for the Primary to start a match; use the score and Match Results for viewing."], warnings: ["Standby cannot operate a match. Device mode does not grant account permissions."]
  },
  {
    id: "projector", category: OPERATE, title: "Projector Display and fullscreen", screen: "projector", keywords: ["viewer", "projector", "live score", "fullscreen", "F11", "TV"],
    description: "Show the public realtime scoreboard on a monitor, TV or mobile display.", path: "Home → Projector Display",
    steps: ["Open Projector Display. Check the active tournament and connection/waiting status.", "On desktop Chrome or Edge use the browser fullscreen option (usually F11); F11 or Esc exits. On mobile use available browser fullscreen/landscape settings.", "Keep the display open and connected; wait for the Primary to start a match."],
    warnings: ["Fullscreen is a browser feature, not an app button. This display is read-only, even for a Referee. Cached scores may be stale."]
  },
  {
    id: "projector-mode", category: OPERATE, title: "Projector device mode", screen: "projector", modes: ["projector"], keywords: ["assigned projector", "display"],
    description: "Projector Display is a read-only view with independent local audio.", path: "Home → Projector Display",
    steps: ["Check the device mode is Projector; keep the public display open.", "Audio defaults OFF; enable locally and activate if prompted.", "Leave match operation to its assigned Primary."], warnings: ["Projector assignment does not grant scoring or Admin permission."]
  },
  {
    id: "projector-audio", category: TROUBLE, title: "Projector audio initialization and troubleshooting", screen: "projector", keywords: ["audio not playing", "bluetooth", "initialize audio", "test audio", "muted", "speaker"],
    description: "Prepare speech playback on this device.", path: "Home → Projector Display → audio status",
    steps: ["Pair the Bluetooth speaker in system settings; check output and volume.", "Audio defaults OFF. Toggle ON to enable this device; settings persist.", "Tap to activate audio if prompted. Choose a Voice by name and accent, then use Test Audio. Network voices may send speech text online.", "System Default is used while a saved voice is missing. More voices depend on your browser and device speech settings. Check the speaker and connection. Use the owning browser tab."],
    warnings: ["Multiple devices can speak independently; mute all but the intended speaker during play. Wait for playback to finish before updating."]
  },
  {
    id: "primary-audio", category: TROUBLE, title: "Primary audio playback", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["audio not playing", "bluetooth", "initialize audio", "test audio", "score", "announce"],
    description: "Control local playback independently after authority and Pull confirmation.", path: "Home → Scoreboard → audio status",
    steps: ["Connect the speaker in system settings and complete Pull/confirmation.", "Audio defaults OFF. Toggle ON, activate if prompted, choose a Voice and use Test Audio. Network voices may send speech text online.", "Service over is followed by the serving side's score first. Use Score for current score or Announce for available final result when initialized and authorized.", "Your preference persists across matches and handover; mute other devices. No reassignment is needed."],
    warnings: ["Historical events are not replayed. Mute unintended speakers and wait for speech to finish before updating."]
  },
  {
    id: "results", category: OPERATE, title: "Match Results", screen: "results", keywords: ["winner", "sets", "previous tournament"],
    description: "Review recorded outcomes.", path: "Home → Match Results",
    steps: ["Choose a tournament using Tournament history; verify its name.", "Read the round's Match, Team 1, Team 2, Sets and Winner. View earlier tournaments without switching the global active tournament."],
    warnings: ["An ongoing or unacknowledged result may not appear yet."]
  },
  {
    id: "history", category: OPERATE, title: "Match History", screen: "match-history", keywords: ["rally history", "initial state", "past results"],
    description: "Review permitted detailed current or completed history.", path: "Home → Match History",
    steps: ["Choose Tournament and Match or Current / most recent live state; completed result cards can also be selected.", "Inspect recorded game-start states, rallies, serving/court positions and result.", "Legacy / partial history indicates incomplete historical information."], warnings: ["History is inspection, not a means to restore or modify a live match. Choosing an older tournament doesn't switch the active tournament."]
  },
  {
    id: "local-recovery", category: OPERATE, title: "Local Recovery — inspect saved records", screen: "local-recovery", keywords: ["offline", "journal", "local storage", "inspect local match", "persistent storage"],
    description: "Inspect stored local state and pending operations without silently replacing server data.", path: "Home → Local Recovery",
    steps: ["Select Inspect local match for the intended tournament/revision; inspect scores, players, server, court, epoch and pending result.", "If available choose Request persistent local storage to reduce browser eviction risk.", "Reconnect and open Scoreboard to validate recovery; records from previous device identities remain read-only."],
    warnings: ["Local records are not confirmed cloud scores. Discard local copy is destructive; never use this to bypass recovery or clear browser data while unresolved records exist."]
  },
  {
    id: "admin-handover", category: EMERGENCY, title: "Primary device failure — emergency handover", screen: "admin", keywords: ["emergency", "handover", "offline primary", "reassign", "authority"],
    description: "Safely transfer authority to an eligible replacement Referee.", path: "Home → Admin Panel → Devices",
    steps: ["Pause real-world play when possible. Ask former Primary to stop input and check acknowledgement of points/results; heartbeat is not proof of sync.", "Identify replacement approved Referee and correct tournament. Review current Primary and choose Set Primary on replacement.", "Read warning and confirm only if risk is understood. Former Primary becomes Standby; replacement receives new authority epoch.", "Ask the replacement operator to open Scoreboard on the newly assigned Primary device, Pull Latest Match State and confirm the restored complete state; compare against known score before allowing play. Audio needs no reassignment; check the intended speaker locally."],
    warnings: ["Unsynchronized points and pending result operations may be lost from the cloud view. Preserve former device recovery; do not force handover to fix a display delay."]
  },
  {
    id: "referee-primary-failure", category: EMERGENCY, title: "Scoring device failure or loss of authority", screen: "scoreboard", permission: "referee", keywords: ["primary failure", "handover", "authority conflict", "emergency"],
    description: "Stop input when the device can no longer safely operate.",
    steps: ["Stop new points if authority is lost or a conflict appears. Ask players to wait.", "Preserve the device and local records; note the known actual score.", "Contact Admin to arrange replacement. After promotion, open Scoreboard on the assigned Primary device for mandatory Pull and confirmation."],
    warnings: ["Do not independently claim authority or bypass confirmation. Unacknowledged local points may not exist on another device."]
  },
  {
    id: "primary-offline", category: EMERGENCY, title: "Internet failure or pending live synchronization", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["offline scoring", "connection lost", "retry sync", "sync failed", "pending", "manual sync"],
    description: "Existing authorized local scoring may continue during temporary loss while writes are pending or failed.", path: "Home → Scoreboard",
    steps: ["Keep the scoring session open. Check that scoring remains enabled, authority is not lost and Local recovery is saved.", "Record rallies locally only if permitted; displays can be stale until synchronization resumes.", "If local storage fails, stop input, keep session open and select Retry local storage. If authority or recovery is blocked, stop and contact Admin.", "Reconnect and wait for acknowledgement; if Sync failed appears select Retry Sync. Verify scores/history. Manual Sync pulls server state; never use it to replace unresolved points."],
    warnings: ["Do not close, refresh, sign out, clear browser data or transfer Primary while unresolved points/results may exist. Do not start a fresh match offline."]
  },
  {
    id: "pending-result", category: EMERGENCY, title: "Pending match result / New Match unavailable", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["retry result save", "retry result removal", "new match disabled", "saving match result", "failed"],
    description: "Wait for safe completion before moving on.", path: "Home → Scoreboard",
    steps: ["Keep the finished match open; wait for result, live sync and local recovery acknowledgement.", "When Match result not saved appears, select Retry Result Save after reconnecting. If waiting for Pull, complete required verification without discarding recovery.", "If Undo caused Match result removal failed, use Retry Result Removal, complete the corrected match and wait for acknowledgement.", "Only when New Match is enabled and prior result acknowledged, prepare the next match."],
    warnings: ["Never recreate or duplicate a result to bypass acknowledgement or clear recovery records."]
  },
  {
    id: "recovery-conflict", category: EMERGENCY, title: "Local Recovery conflict or storage failure", screen: "local-recovery", keywords: ["authority-conflict", "storage-error", "inspect local recovery", "restore and resume verified recovery", "retry local storage"],
    description: "Preserve evidence and resolve local state only via verified recovery.", path: "Home → Local Recovery / Scoreboard",
    steps: ["Keep the session open on storage failure; use Retry local storage if shown. Reconnect and inspect local/server match, scores, revisions and authority.", "Use Inspect local recovery to compare lineage. If offered Restore and resume verified recovery, confirm only when the record matches the match/authority.", "On conflict, authority-conflict, storage-error or waiting, follow the displayed reason and contact Admin. Do not merge or discard blindly."],
    warnings: ["Discard local copy permanently removes pending operations. Do not discard simply because scoring is blocked; never clear browser data or bypass confirmation."]
  },
  {
    id: "admin-switch", category: EMERGENCY, title: "Incorrect active tournament / safe switching", screen: "tournaments", keywords: ["incorrect tournament", "make active", "switch", "result acknowledgement"],
    description: "Change the global active tournament only when safe.", path: "Home → Tournament Management → Created Tournaments",
    steps: ["Verify target and current (ACTIVE) tournament; stop new preparations.", "Finish live/paused match and wait for result and sync acknowledgement. Verify Mandatory Pull is confirmed on the assigned Primary device's Scoreboard and check recovery/sync on each scoring device; resolve local recovery and use the authorized tab.", "Select Make Active; wait for Active tournament updated and confirm the banner on other devices."],
    warnings: ["Live/paused match, unresolved synchronization or recovery and incomplete handover block switching. Firestore cannot inspect an inaccessible device�s local journal. Never delete data or bypass the error."]
  },
  {
    id: "display-connection", category: EMERGENCY, title: "Display connection failure or incorrect tournament", screen: "projector", keywords: ["projector connection", "offline", "no active tournament", "waiting", "permission denied"],
    description: "A display may wait for a match, verification or network.", path: "Home → Projector Display",
    steps: ["Check connection and active tournament banner. If no match exists, wait for Primary.", "If display is cached or unverified, do not present it as current score; reconnect and let the existing connection recover.", "If tournament is wrong or access remains unavailable, contact Admin or tournament operator. Use Match Results to view a previous tournament without switching globally."],
    warnings: ["Never repeatedly reload an active scoring device or clear local data to fix a display."]
  },
  {
    id: "safe-updates", category: EMERGENCY, title: "Application update deferred", screen: "guide", keywords: ["update now", "later", "version", "check for updates", "reload", "deferred"],
    description: "Update only when the session is safe, without automatic reload.", path: "Home → Check for updates; application update notification",
    steps: ["Read current/available build and safety reason. Choose Later while busy or unverified.", "Resolve the displayed condition; when Update now is permitted, explicitly confirm. The app rechecks safety.", "If checking is unavailable, keep the existing verified session and retry later."],
    warnings: ["Never clear browser data or force reload to bypass update safety; unresolved recovery is protected."]
  },
  {
    id: "primary-update", category: TROUBLE, title: "Safe updates on the Primary", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["update blocked", "live match", "paused", "pull", "result acknowledgement"],
    description: "Primary update safety is verified on Scoreboard itself.",
    steps: ["Finish the live/paused match and wait for durable local, live and result acknowledgement.", "Resolve Pull, confirmation, recovery and authority conflicts on Scoreboard.", "Confirm Update now only at a safe boundary; after reload verify authority and state."], warnings: ["Never leave Scoreboard just to bypass the update reason or interrupt playback."]
  },
  {
    id: "display-update", category: TROUBLE, title: "Safe updates on monitoring and display devices", screen: "projector", modes: ["active", "projector"], keywords: ["update blocked", "live display", "audio"],
    description: "Live or paused display and active audio can block updating.",
    steps: ["Open Scoreboard or Projector Display as appropriate; wait for verified idle/finished state.", "Allow audio to finish; choose Later while match or state is uncertain."], warnings: ["Updating must not interrupt a live display or ongoing announcements."]
  },
  {
    id: "standby-update", category: TROUBLE, title: "Safe updates while on Standby", screen: "guide", modes: ["standby"], keywords: ["update blocked", "standby", "home"],
    description: "A verified ordinary Standby can update on Home without acquiring live score subscription.",
    steps: ["Finish open tasks and return Home. Ensure assignment and recovery verified.", "Confirm Update now only if permitted and at an appropriate moment."], warnings: ["This device's readiness does not prove other devices have no live match. Coordinate between matches."]
  },
  {
    id: "admin-update", category: TROUBLE, title: "Safe updates during administration", screen: "admin", keywords: ["update blocked", "admin", "mutation", "operation"],
    description: "Do not interrupt management operations or drafts.",
    steps: ["Complete pending account, device, audio and tournament operations; wait for acknowledgement.", "Finish/leave management screen and return to the appropriate safe Home or verified display/scoreboard according to current mode.", "Use Later until any remaining safety reason is resolved."], warnings: ["Do not refresh during authority transfer, legacy audio cleanup or tournament switching."]
  },
  {
    id: "admin-readiness", category: OPERATE, title: "Tournament Readiness and quota planning", screen: "admin", keywords: ["readiness", "quota", "checklist", "Spark", "rehearsal"],
    description: "Review configuration, device assignments, recorded match state and tournament-day confirmations. Readiness is advisory, not scoring authorization.", path: "Home → Admin Panel → Readiness",
    steps: ["At a safe match boundary choose Run Readiness Check. Read each Ready, Warning, Blocking issue, Manual confirmation required or Unable to verify status.", "Use the existing management screens to review issues, not to bypass authority or overwrite results. Future rounds may be configured when winners become available.", "Physically verify and check off the equipment, network, speaker, handover, Pull, result and approved-build items. Confirmations are local to this account, tournament and build; reset on tournament day.", "Review Phase 8B estimated quota and actual Firestore Usage in the Firebase Console if you have project IAM access. Daily free limits are 50,000 reads, 20,000 writes and 20,000 deletes; reset around midnight Pacific (approximately 1:30 PM IST in January). Check planned event windows and prior project usage."],
    warnings: ["A successful server scan is a point-in-time observation; it cannot prove physical availability, remote IndexedDB recovery or current unsent scores. Do not repeatedly refresh during play; no actual remaining quota is shown."]
  },
  {
    id: "admin-quota-emergency", category: EMERGENCY, title: "Quota pressure or Firestore unavailable", screen: "admin", keywords: ["quota exhausted", "resource exhausted", "reads", "unavailable", "manual backup"],
    description: "Protect the essential devices and match evidence when cloud capacity is uncertain.", path: "Home → Admin Panel → Readiness",
    steps: ["Verify actual Firebase Console Usage if permitted. If access is unavailable, ask the project owner. Keep Primary, passive Standby, Admin and Projector; ask unnecessary Active and spectator sessions to stop viewing. Avoid repeated refreshes and repeated readiness scans.", "Ask Primary to preserve the running scoring session and local recovery; coordinate with the operator. If existing safeguards stop input or cloud synchronization cannot be restored, suspend cloud scoring and keep a signed manual score sheet and match identity.", "Do not reassign while unacknowledged local points may exist. When service returns, verify lineage and resolve pending acknowledgements through the existing authorized workflow before restarting cloud scoring or switching tournaments."],
    warnings: ["Never weaken rules, mandatory Pull, result acknowledgement or recovery safeguards for quota. Do not clear storage, force reload, automatically disconnect essential devices or create duplicate results."]
  },
  {
    id: "primary-cloud-unavailable", category: EMERGENCY, title: "Primary battery failure, crash or Firestore unavailable", screen: "scoreboard", permission: "referee", modes: ["primary"], keywords: ["battery", "crash", "quota", "resource exhausted", "manual score sheet"],
    description: "Preserve points and continue only while existing local scoring safeguards permit it.",
    steps: ["Connect power or backup network if safe; keep the current session open. If locked or local storage fails, stop input and note the match identity, score, players, server, court and last acknowledged rally.", "If interrupted transport or quota prevents acknowledgement, use local scoring only if the application still explicitly permits it and recovery is saved. If durable state or authority is uncertain, stop cloud scoring and record subsequent play separately on a manual score sheet; do not enter duplicate or speculative rallies.", "Contact Admin for coordination. When connected again, inspect Local Recovery and compare server/local lineage before confirming Pull or restoring. Wait for result acknowledgement before New Match."],
    warnings: ["Do not clear browser storage, force refresh, bypass a scoring lock or blindly reconcile paper points into a different match. A battery/crash replacement requires verified authority and Pull."]
  },
  {
    id: "display-cloud-unavailable", category: EMERGENCY, title: "Display or speaker unavailable during cloud outage", screen: "projector", keywords: ["quota", "stale display", "speaker", "power", "network"],
    description: "Do not present a stale display as the verified live score.",
    steps: ["Check power, connection and current display status; advise the operator if updates stop. Follow the on-court official score or manual backup until the display can be verified.", "Reconnect when available without repeated refreshes. On the intended audio device, check system speaker connection and test permitted playback only after the display is verified.", "Contact Admin if display authorization or connectivity remains unavailable."], warnings: ["Viewer/display access does not authorize scoring or changing assignments. Do not clear browser storage."]
  }
];
