import test from "node:test";
import assert from "node:assert/strict";
import { prepareTeamRegistration, teamMutationBlock, operationErrorMessage } from "./teamRegistration.js";
import { canOpenScreen, permissionsFor, resolveRoles } from "./rolePolicy.js";
import { createGuideAccess, resolveGuideSection } from "./guideAccess.js";

const tournament = { teamCount: 4, firstRound: "SF" };
const input = { player1: " Alice ", player2: "Bob", ageGroup: "Open", address: "", teamName: "" };
test("10G registration permissions are additive, independent of device mode, and do not grant team management", () => {
  for (const roles of [["admin"], ["referee"], ["admin", "referee"]]) {
    const p = permissionsFor(resolveRoles({ roles }));
    assert.equal(canOpenScreen("teams", p), true);
    assert.equal(canOpenScreen("tournaments", p), roles.includes("admin"));
    for (const mode of ["primary", "active", "standby", "projector", null]) {
      const access = createGuideAccess(roles, mode);
      assert.ok(resolveGuideSection(access, "teams"));
      assert.equal(Boolean(resolveGuideSection(access, "team-management")), roles.includes("admin"));
    }
  }
  for (const account of [{roles:["viewer"]}, {roles:[]}, {roles:["referee"],disabled:true}, {roles:["admin","referee"],deleted:true}, {}]) {
    assert.equal(canOpenScreen("teams", permissionsFor(resolveRoles(account))), false);
  }
});
test("10G team registration validates capacity, pair duplicates, normalization and invalid data", () => {
  const valid = prepareTeamRegistration(input, [], tournament);
  assert.deepEqual(valid.players, ["Alice", "Bob"]);
  assert.equal(valid.teamName, "Team Alice & Bob");
  assert.throws(() => prepareTeamRegistration({...input, player1:"  "}, [], tournament), /both player names/);
  assert.throws(() => prepareTeamRegistration({...input, player2:"alice"}, [], tournament), /different players/);
  assert.throws(() => prepareTeamRegistration({...input, ageGroup:"unknown"}, [], tournament), /valid team name/);
  assert.throws(() => prepareTeamRegistration(input, [{id:"x",players:["bob","ALICE"]}], tournament), /already registered/);
  assert.throws(() => prepareTeamRegistration(input, Array.from({length:4},(_,i)=>({id:String(i),players:["x"+i,"y"+i]})), tournament), /capacity reached/);
  assert.throws(() => prepareTeamRegistration(input, [], {...tournament,firstRound:"QF"}), /expected SF/);
  assert.deepEqual(prepareTeamRegistration(input, [{id:"x",players:["Bob","Alice"]}], tournament,"x"), valid);
});
test("10G existing participant and operation restriction messages", () => {
  assert.match(teamMutationBlock("a",[{teamAId:"a"}],[],null), /scheduled or completed/);
  assert.match(teamMutationBlock("a",[],[{winnerTeamId:"a"}],null), /scheduled or completed/);
  assert.match(teamMutationBlock("a",[],[],{gameState:{prematch:{teamBId:"a"}}}), /loaded on the scoreboard/);
  assert.equal(teamMutationBlock("a",[],[],null),"");
  assert.match(operationErrorMessage({code:"permission-denied",message:"secret"}), /server rejected/);
  assert.match(operationErrorMessage({code:"unavailable"}), /connection/);
  assert.match(operationErrorMessage(new Error("Capacity reached")), /Capacity reached/);
});


test("10G acknowledged registration invalidates only the relevant tournament and reuses the existing cache lease", async () => {
  const { createTournamentDataCache } = await import("./tournamentDataCache.js");
  const receive = new Map(); let subscriptions = 0;
  const cache = createTournamentDataCache({ listen(id,kind,next) { subscriptions++; receive.set(id+kind,next); return ()=>{}; } });
  const release1=cache.acquire("A",["teams"]), release2=cache.acquire("B",["teams"]);
  for (const id of ["A","B"]) receive.get(id+"teams")({records:[],verified:true});
  const team=prepareTeamRegistration(input,[],tournament);
  cache.expect("A","teams","new",team);
  assert.equal(cache.read("A").teams.status,"stale");
  assert.equal(cache.read("B").teams.status,"ready");
  receive.get("Ateams")({records:[{id:"new",...team}],verified:true});
  assert.equal(cache.read("A").teams.status,"ready");
  assert.equal(cache.read("A").teams.records[0].id,"new");
  assert.equal(cache.read("B").teams.records.length,0);
  assert.equal(subscriptions,2);
  release1(); release2();
});
