import test from "node:test";
import assert from "node:assert/strict";
import { getTournamentDisplay } from "./tournamentDisplay.js";

test("active tournament display contains the configured context", () => {
  assert.deepEqual(getTournamentDisplay({ id: "a", name: "Outdoor", edition: "2027", teamCount: "16", gameFormat: 21 }), {
    id: "a", name: "Outdoor", edition: "2027", teamCount: 16, gameFormat: 21,
  });
});

test("missing tournament display is empty and defaults to the supported format", () => {
  assert.equal(getTournamentDisplay(null), null);
  assert.deepEqual(getTournamentDisplay({ id: "b" }), { id: "b", name: "Unnamed tournament", edition: "", teamCount: 0, gameFormat: 15 });
});
