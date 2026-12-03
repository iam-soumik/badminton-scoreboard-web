import test from "node:test";
import assert from "node:assert/strict";
import { tournamentPath } from "./tournamentPaths.js";

test("tournament paths always include the tournament id", () => {
  assert.deepEqual(tournamentPath("outdoor-2027", "teams"), ["tournaments", "outdoor-2027", "teams"]);
  assert.deepEqual(tournamentPath("indoor-2027", "matchResults", "match_1"), ["tournaments", "indoor-2027", "matchResults", "match_1"]);
});

test("different tournaments cannot address the same scoped collection", () => {
  assert.notDeepEqual(tournamentPath("one", "teams"), tournamentPath("two", "teams"));
});
