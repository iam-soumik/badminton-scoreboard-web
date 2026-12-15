import test from "node:test";
import assert from "node:assert/strict";
import { verifyLocalRetirement } from "./deviceRetirement.js";
import { recoveryKey, matchIdentity, stateToken, RECOVERY_SCHEMA } from "./durableRecovery.js";

const scope={projectId:"test",userId:"u",deviceId:"d",tournamentId:"t"};
const game={matchStatus:"finished",prematch:{matchId:"m"},preparationSessionId:"s",tournamentMatchNumber:1};
const record={schema:RECOVERY_SCHEMA,key:recoveryKey(scope),scope,game,identity:matchIdentity(game),baseline:stateToken(game)};
test("retirement verifies every scoped journal with exact acknowledged state and preserves all records",async()=>{
  const records=[record];
  assert.equal(await verifyLocalRetirement(scope,async()=>records),true);
  assert.deepEqual(records,[record]);
  assert.equal(await verifyLocalRetirement(scope,async()=>[]),true);
});
test("retirement blocks pending live, result, in-flight, wrong identity and divergent baseline",async()=>{
  for(const changed of [{pendingLive:true},{resultOperation:{type:"save"}},{inFlight:true},{identity:[]},{baseline:"wrong"},{schema:0},{scope:{...scope,deviceId:"other"}}]){
    await assert.rejects(verifyLocalRetirement(scope,async()=>[{...record,...changed}]),/Unresolved or unverified/);
  }
  await assert.rejects(verifyLocalRetirement(scope,async()=>{throw Error("IndexedDB unavailable")}),/IndexedDB unavailable/);
});
