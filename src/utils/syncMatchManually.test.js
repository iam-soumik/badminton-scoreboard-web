import test from "node:test";
import assert from "node:assert/strict";
import { validatePullServerData } from "./pullStateValidation.js";

test("mandatory Pull accepts a server-confirmed absence of a live match", () => {
  assert.deepEqual(validatePullServerData({ serverData: null, tournamentId: "tournament-1" }), {
    serverGame: null,
    revision: 0,
    hasLiveMatch: false,
  });
});

test("mandatory Pull rejects a live state from another tournament", () => {
  assert.throws(
    () => validatePullServerData({ serverData: { tournamentId: "other", gameState: null }, tournamentId: "tournament-1" }),
    /different tournament/,
  );
});
