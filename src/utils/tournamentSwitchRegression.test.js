import test from "node:test";
import assert from "node:assert/strict";
import { getTournamentSwitchBlockReason } from "./tournamentSwitchValidation.js";

test("a completed and acknowledged match does not block tournament switching", () => {
  assert.equal(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", revision: 12 } },
  }), null);
});

test("switching is blocked for a live or paused match with an exact reason", () => {
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "live" } },
  }), /currently ongoing/i);
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "paused" } },
  }), /paused/i);
});

test("switching is blocked for unresolved live-state or result persistence", () => {
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", syncPending: true } },
  }), /live-state synchronization/i);
  assert.match(getTournamentSwitchBlockReason({
    liveData: { gameState: { matchStatus: "finished", resultSyncStatus: "pending" } },
  }), /permanent result persistence/i);
});

test("legacy active-document liveMatch is checked without treating finished as active", () => {
  assert.equal(getTournamentSwitchBlockReason({
    activeData: { liveMatch: { matchStatus: "finished", syncPending: false } },
  }), null);
  assert.match(getTournamentSwitchBlockReason({
    activeData: { liveMatch: { matchStatus: "live" } },
  }), /currently ongoing/i);
});
