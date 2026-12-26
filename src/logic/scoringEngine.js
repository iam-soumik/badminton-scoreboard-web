import { getEffectiveRallyCount, getRallyPositions, encodeCourtState } from "../utils/rallyHistory.js";
import { matchClock } from "../utils/matchClock.js";

export function createScoringEngine() {
  const FORMAT_RULES = {
    15: { TARGET: 15, MAX: 21, COURT_SWAP: 8 },
    21: { TARGET: 21, MAX: 30, COURT_SWAP: 11 },
  }

  function getRules() {
    return FORMAT_RULES[state.gameFormat] || FORMAT_RULES[15]
  }

  function initialState() {
    return {
      // 🔢 Logical team scores
      gameFormat: 15,

      score: {
        teamA: 0,
        teamB: 0,
      },

      // 👥 Players by logical team
      players: {
        teamA: [
          { name: 'Player A1', court: 'RIGHT' },
          { name: 'Player A2', court: 'LEFT' },
        ],
        teamB: [
          { name: 'Player B1', court: 'RIGHT' },
          { name: 'Player B2', court: 'LEFT' },
        ],
      },

      // 🏟️ Which team is on which side
      courtSides: {
        left: 'teamA',
        right: 'teamB',
      },

      // 🎯 Server is ALWAYS a logical team
      server: {
        team: 'teamA',
        playerIndex: 0,
      },

      gameNumber: 1,

      // 🏆 Sets won (logical)
      gamesWon: {
        teamA: 0,
        teamB: 0,
      },

      setResults: [],       // [{ teamA: 21, teamB: 18 }]
      lastSetResult: null,  // { winner: 'teamA', teamA, teamB, setNumber }

      started: false,
      thirdGameSwapDone: false,
      thirdGameSwapPending: false,
      matchFinished: false,

      teamInfo: {
        teamA: 'Team A',
        teamB: 'Team B',
      },

      matchConfig: {
        firstServerTeam: 'teamA',
      },

      prematch: {
        matchId: null,
        tournamentMatchId: null,
        matchLabel: "",
        round: "",
        teamAId: null,
        teamBId: null,
      },

      matchTiming: {
        startTime: null,
        endTime: null
      },

      history: [],
      rallyHistory: [],
      gameInitialStates: [],
      preparationSessionId: null,
      matchStatus: "idle",   // idle | live | paused | finished
      tournamentMatchNumber: 1,
      revision: 0,
    }
  }

  let state = initialState()
  let clock = null;

  /* ---------------- HELPERS ---------------- */
  function getSnapshot(state) {
        return {
            gameFormat: state.gameFormat,
            score: state.score,
            positions: getRallyPositions(state),
            server: state.server,
            courtSides: state.courtSides,
            gamesWon: state.gamesWon,
            setResults: state.setResults,
            lastSetResult: state.lastSetResult,
            gameNumber: state.gameNumber,
            started: state.started,
            thirdGameSwapDone: state.thirdGameSwapDone,
            thirdGameSwapPending: state.thirdGameSwapPending, 
            matchFinished: state.matchFinished,
            matchStatus: state.matchStatus,   // ✅ ADD THIS
            matchTiming: state.matchTiming,
            revision: state.revision
        }
  }

  function snapshot() {
    state.history.push(JSON.parse(JSON.stringify(getSnapshot(state))))

  }

  function setFullState(newState) {
    // Acknowledgement echoes must not rebase the local clock on every rally.
    const start = newState.matchTiming?.startTime;
    if (start == null) clock = null;
    else if (!clock || start !== state.matchTiming?.startTime ||
        newState.preparationSessionId !== state.preparationSessionId ||
        newState.prematch?.tournamentMatchId !== state.prematch?.tournamentMatchId) {
      clock = matchClock(start);
    }
    state = JSON.parse(JSON.stringify(newState));
    delete state.syncAuthorityEpoch; // Firestore transport metadata, not scoring state.
    if (state.gameFormat !== 15 && state.gameFormat !== 21) state.gameFormat = 15;
    if (!Array.isArray(state.rallyHistory)) state.rallyHistory = [];
    if (!Array.isArray(state.gameInitialStates)) state.gameInitialStates = [];
    if (!Array.isArray(state.history)) state.history = [];
    // Discard duplicated rally arrays from interrupted/older snapshot formats.
    state.history.forEach(snapshot => { delete snapshot.rallyHistory; delete snapshot.gameInitialStates; });
    // Preserve active matches written by the previous lifecycle model while
    // keeping an explicitly persisted waiting state (started: false) intact.
    if (typeof state.started !== "boolean") {
      state.started = state.matchStatus === "live" || state.matchStatus === "paused";
    } else if (
      state.matchStatus === "live" &&
      state.gameNumber === 1 &&
      !state.started &&
      state.gamesWon?.teamA === 0 &&
      state.gamesWon?.teamB === 0 &&
      state.score?.teamA === 0 &&
      state.score?.teamB === 0
    ) {
      // The previous implementation persisted Game 1 as live before its
      // first rally. Treat that legacy snapshot as an already-started game.
      state.started = true;
    }
  }

  function getRightPlayerIndex(team) {
    const players = state.players[team] || [];
    const rightIndex = players.findIndex(player => player.court === "RIGHT");
    return rightIndex === -1 ? 0 : rightIndex;
  }

  function swapCourtsOnly() {
    const temp = state.courtSides.left
    state.courtSides.left = state.courtSides.right
    state.courtSides.right = temp
  }

  function isGameOver(a, b) {
    const rules = getRules()
    if ((a >= rules.TARGET || b >= rules.TARGET) && Math.abs(a - b) >= 2) {
      return true
    }
    if (a === rules.MAX || b === rules.MAX) return true
    return false
  }

  function updateServicePosition(team, sameServer) {
    const players = state.players[team]
    const score = state.score[team]
    const isEven = score % 2 === 0
    const shouldServeFrom = isEven ? 'RIGHT' : 'LEFT'

    if (sameServer) {
      const server = players[state.server.playerIndex]
      const partner = players.find(p => p !== server)

      server.court = shouldServeFrom
      partner.court = shouldServeFrom === 'RIGHT' ? 'LEFT' : 'RIGHT'
    } else {
      let idx = players.findIndex(p => p.court === shouldServeFrom)
      if (idx === -1) idx = 0

      state.server.team = team
      state.server.playerIndex = idx
    }
  }

  function appendRallyRecord(before, winnerTeam) {
    state.rallyHistory.push({
      eventId: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${state.revision}-${Math.random().toString(36).slice(2)}`,
      rallyNumber: before.rallyNumber,
      gameNumber: before.gameNumber,
      winnerTeam,
      score: { ...state.score },
      server: before.server,
      positions: before.positions,
      leftTeam: before.leftTeam,
      after: encodeCourtState(state),
      timestamp: Date.now(),
      revision: state.revision,
    });
  }

  function captureGameStart() {
    if (state.gameInitialStates.some(entry => entry.gameNumber === state.gameNumber)) return;
    state.gameInitialStates.push({
      gameNumber: state.gameNumber,
      score: { teamA: 0, teamB: 0 },
      court: encodeCourtState(state),
      matchId: state.prematch.tournamentMatchId || state.prematch.matchId || null,
      revision: state.revision,
      timestamp: Date.now(),
    });
  }

  /* ---------------- CORE LOGIC ---------------- */

  function addPoint(courtSide) {
    if (state.matchFinished) return;
    if (!state.started) return;
    if (state.matchStatus !== "live") return;   // 🔥 CRITICAL
    if (state.thirdGameSwapPending) return; // 🔒 Block scoring during 3rd set court change

    const team = state.courtSides[courtSide]
    if (team !== "teamA" && team !== "teamB") return;
    const before = {
      rallyNumber: getEffectiveRallyCount(state) + 1,
      gameNumber: state.gameNumber,
      server: { ...state.server },
      positions: getRallyPositions(state),
      leftTeam: state.courtSides.left,
    };
    snapshot()

    // clear popup on new rally
    if (state.lastSetResult && state.score.teamA === 0 && state.score.teamB === 0) {
      state.lastSetResult = null
    }

    state.score[team]++

    // ✅ Increase revision for sync
    state.revision = (state.revision || 0) + 1; 
    const sameServer = state.server.team === team
    updateServicePosition(team, sameServer)
    // Capture the complete post-rally court before a game-completion reset.
    appendRallyRecord(before, team);

    // 🔁 3rd set mid swap at 11
    if (state.gameNumber === 3 && !state.thirdGameSwapDone && !state.thirdGameSwapPending) {
      if (state.score.teamA === getRules().COURT_SWAP || state.score.teamB === getRules().COURT_SWAP) {
        state.thirdGameSwapPending = true;
      }
    }

    // 🏁 SET OVER
    if (isGameOver(state.score.teamA, state.score.teamB)) {
      const winner =
        state.score.teamA > state.score.teamB ? 'teamA' : 'teamB'

      state.gamesWon[winner]++

      state.setResults.push({
        teamA: state.score.teamA,
        teamB: state.score.teamB,
      })

      state.lastSetResult = {
        winner,
        teamA: state.score.teamA,
        teamB: state.score.teamB,
        setNumber: state.gameNumber,
      }

      // 🛑 CHECK IF MATCH OVER FIRST
      const isMatchOver = state.gamesWon[winner] === 2

      if (isMatchOver) {
        state.matchFinished = true
        state.matchStatus = "finished";
        state.matchTiming.endTime = clock?.() ?? null;
        return   // 🔒 DO NOT swap courts, DO NOT reset scores
      }

      // 🔁 Normal between-set behavior
      swapCourtsOnly()

      // winner serves next set
      state.server.team = winner
      state.server.playerIndex = getRightPlayerIndex(winner)

      state.gameNumber++
      state.score.teamA = 0
      state.score.teamB = 0
      // The winner serves next, but the referee must position both teams and
      // explicitly start the next game.
      state.started = false
      state.thirdGameSwapDone = false

    }
  }

  function clearLastSetResult() {
    state.lastSetResult = null;
    state.revision++;
  }

  function undo() {
    if (!state.history.length) return
    const currentRevision = state.revision || 0
    const previous = state.history.pop()
    const { positions, ...rest } = previous;
    Object.assign(state, rest)
    if (positions) {
      for (const team of ["teamA", "teamB"]) {
        state.players[team].forEach((player, index) => {
          player.court = index === positions[team] ? "RIGHT" : "LEFT";
        });
      }
    }
    state.rallyHistory = state.rallyHistory.filter(rally => rally.revision <= previous.revision);
    state.gameInitialStates = state.gameInitialStates.filter(entry => entry.revision <= previous.revision);
    // Undo is itself a state change. Keep revisions monotonic so the restored
    // state can still win the next device synchronisation comparison.
    state.revision = Math.max(currentRevision, previous.revision || 0) + 1
    /* 🔄 Recalculate 3rd set swap condition */
    if (
      state.gameNumber === 3 &&
      (state.score.teamA < getRules().COURT_SWAP && state.score.teamB < getRules().COURT_SWAP)
    ) {
      state.thirdGameSwapPending = false
      state.thirdGameSwapDone = false
    }
  }

  function reset() {
    clock = null;
    state = initialState()
  }

  function pauseMatch() {
    if (state.matchStatus === "live" && state.started) {
      state.matchStatus = "paused";
      state.revision++;
    }
  }

  function resumeMatch() {
    if (state.matchStatus === "paused") {
      state.matchStatus = "live";
      state.revision++;
    }
  }

  function getState() {
    return JSON.parse(JSON.stringify(state))
  }

  function loadPrematchData(payload) {

    const { matchId, tournamentMatchId, matchLabel, round, teamAId, teamBId, teamA, teamB } = payload;
    // Identity for this specific setup, not merely a reusable bracket slot.
    // It travels with live-state hydration and never changes on rally/Undo.
    state.preparationSessionId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (payload.gameFormat === 15 || payload.gameFormat === 21) state.gameFormat = payload.gameFormat

    state.prematch.matchId = matchId;
    state.prematch.tournamentMatchId = tournamentMatchId || matchId;
    state.prematch.matchLabel = matchLabel;
    state.prematch.round = round || "";
    state.prematch.teamAId = teamAId || null;
    state.prematch.teamBId = teamBId || null;

    state.teamInfo.teamA = teamA.name;
    state.teamInfo.teamB = teamB.name;

    // Reset players with default RIGHT/LEFT
    state.players.teamA = teamA.players.map((p, i) => ({
      name: p,
      court: i === 0 ? "RIGHT" : "LEFT"
    }));

    state.players.teamB = teamB.players.map((p, i) => ({
      name: p,
      court: i === 0 ? "RIGHT" : "LEFT"
    }));

    // Default first server team
    state.matchConfig.firstServerTeam = "teamA";

    // Immediately align server with RIGHT court player
    const rightIndex = state.players.teamA.findIndex(
      p => p.court === "RIGHT"
    );

    state.server.team = "teamA";
    state.server.playerIndex = rightIndex === -1 ? 0 : rightIndex;

    state.started = false;
    state.matchFinished = false;
    state.matchStatus = "idle";

    state.score.teamA = 0;
    state.score.teamB = 0;
    state.gamesWon.teamA = 0;
    state.gamesWon.teamB = 0;
    state.setResults = [];
    state.lastSetResult = null;
    state.gameNumber = 1;
    state.thirdGameSwapDone = false;
    state.thirdGameSwapPending = false;
    state.history = [];
    state.rallyHistory = [];
    state.gameInitialStates = [];
    state.matchTiming = { startTime: null, endTime: null };
    clock = null;

    state.revision = (state.revision || 0) + 1;
  }

  function startMatch() {
    if (state.matchFinished) return;

    if (state.matchStatus === "idle") {
      const servingTeam = state.matchConfig.firstServerTeam;
      state.server.team = servingTeam;
      state.server.playerIndex = getRightPlayerIndex(servingTeam);
      state.matchStatus = "live";
      state.started = true;
      if(state.matchTiming.startTime == null){
        state.matchTiming.startTime = Date.now();
        clock = matchClock(state.matchTiming.startTime, state.matchTiming.startTime);
      }
      state.revision++;
      captureGameStart();
      return;
    }

    if (state.matchStatus === "live" && !state.started && !state.lastSetResult) {
      // Preserve the winner-selected serving team and the referee's player
      // positioning. Only refresh the serving player from the right court.
      state.server.playerIndex = getRightPlayerIndex(state.server.team);
      state.started = true;
      state.revision++;
      captureGameStart();
    }
  }

  // Player positioning is allowed only before the current game starts.
  function swapPlayers(team) {
    if (
      state.matchFinished ||
      state.started ||
      !["idle", "live"].includes(state.matchStatus)
    ) return;

    const player1 = state.players[team][0];
    const player2 = state.players[team][1];

    // swap court only
    const tempCourt = player1.court;
    player1.court = player2.court;
    player2.court = tempCourt;

    // If swapped team is currently serving team,
    // we must update server.playerIndex
    if (state.server.team === team) {

      const rightIndex = state.players[team].findIndex(
        p => p.court === "RIGHT"
      );

      state.server.playerIndex = rightIndex === -1 ? 0 : rightIndex;
    }

    state.revision++;
  }

  // This swap function is for prematch screen.
  function swapTeams() {
    // Swap players
    const tempPlayers = state.players.teamA;
    state.players.teamA = state.players.teamB;
    state.players.teamB = tempPlayers;

    // Swap team names
    const tempName = state.teamInfo.teamA;
    state.teamInfo.teamA = state.teamInfo.teamB;
    state.teamInfo.teamB = tempName;

    // Keep stable ids aligned with the logical teams after prematch swapping.
    const tempTeamId = state.prematch.teamAId;
    state.prematch.teamAId = state.prematch.teamBId;
    state.prematch.teamBId = tempTeamId;

    // Swap games won
    const tempGames = state.gamesWon.teamA;
    state.gamesWon.teamA = state.gamesWon.teamB;
    state.gamesWon.teamB = tempGames;

    // Swap score (prematch usually 0-0)
    const tempScore = state.score.teamA;
    state.score.teamA = state.score.teamB;
    state.score.teamB = tempScore;

    state.revision++;
  }

  function startNewMatch() {
    clock = null;
    const nextMatchNumber = state.tournamentMatchNumber + 1;
    const fresh = initialState();

    fresh.tournamentMatchNumber = nextMatchNumber;
    fresh.revision = state.revision + 1;
    if (state.lastCancellationRevision != null) fresh.lastCancellationRevision = state.lastCancellationRevision;

    state = fresh;
  }

  function setGameFormat(format) {
    if (state.matchStatus !== 'idle') return
    if (format !== 15 && format !== 21) return
    state.gameFormat = format
    state.revision++
  }

  function setFirstServerTeam(team) {
    if (state.matchStatus !== "idle") return;
    state.matchConfig.firstServerTeam = team;
    state.server.team = team;
    state.server.playerIndex = getRightPlayerIndex(team);
    state.revision++;
  }

  function confirmThirdSetSwap(){
    if(!state.thirdGameSwapPending) return;
    swapCourtsOnly();
    state.thirdGameSwapDone = true;
    state.thirdGameSwapPending = false;
    state.revision++;
    // The threshold rally's resulting court changes only on operator confirmation.
    // Keep the original pre-rally state; no extra scoring event or write is needed.
    const last = state.rallyHistory.at(-1);
    if (last?.gameNumber === state.gameNumber && last.score.teamA === state.score.teamA && last.score.teamB === state.score.teamB) {
      last.after = encodeCourtState(state);
    }
  }
  return { addPoint, undo, reset, getState, 
            pauseMatch, resumeMatch, startMatch,
            setFullState, loadPrematchData, swapPlayers, swapTeams,
            clearLastSetResult, startNewMatch , setFirstServerTeam,confirmThirdSetSwap, setGameFormat
  }
}







