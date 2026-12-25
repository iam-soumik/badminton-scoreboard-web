import { audioScope } from "../src/utils/audioManagement.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./phase8-fixture.mjs";
import * as sdk from "./phase8-firestore.mjs";
import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { stateToken } from "../src/utils/durableRecovery.js";
import { cancelledGame } from "../src/utils/matchCancellation.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { hasDisplayedMatch } from "../src/utils/scoreboardView.js";

test("current score, atomic cancellation, restart fencing, competing writers and handover", async () => {
  const f = await fixture("cancel");
  try {
    const a = await f.account(["admin","referee"],"admin",f.main);
    const b = await f.account(["referee"],"other");
    const t = f.prefix, db = a.db;
    const { cancelMatch } = await f.load("firebase/matchCancellation.js");
    await f.tournament.createTournament({id:t,name:"Cancellation",teamCount:8,firstRound:"QF",gameFormat:15});
    await f.tournament.setActiveTournament(t);
    let epoch = await f.assign(a,t,a,[a,b]);
    await f.pull.pullLatestMatchState({deviceId:a.deviceId,tournamentId:t,dispatch:()=>{}});
    await f.pull.confirmLatestMatchState({deviceId:a.deviceId,tournamentId:t,authorityEpoch:epoch});
    for (const id of ["Alpha","Bravo"]) await saveRegisteredTeam(db,t,{action:"create",teamId:id,
      input:{teamName:id,player1:id+" One",player2:id+" Two",ageGroup:"Open",address:""}});
    await f.schedule.saveTournamentMatch(t,{operation:"create",input:{label:"QF1",round:"QF",teamAId:"Alpha",teamBId:"Bravo",gameFormat:15}});
    const ref = (c,id="current",client=a) => sdk.doc(client.db,"tournaments",t,c,id);
    const read = async (...args) => (await sdk.getDocFromServer(ref(...args))).data();
    const scheduled = await read("tournamentMatches","QF1");
    const e = createScoringEngine();
    const team = name => ({name,players:[name+" One",name+" Two"]});
    e.loadPrematchData({matchId:"QF1",matchLabel:"QF1",round:"QF",teamAId:"Alpha",teamBId:"Bravo",teamA:team("Alpha"),teamB:team("Bravo")});
    e.startMatch();
    const push = g => f.sync.pushMatchState(g,a.deviceId,t,epoch);
    const save = async () => assert.equal((await push(e.getState())).written,true);
    await save();
    const intent = game => ({scope:{userId:a.uid,deviceId:a.deviceId,tournamentId:t},epoch,game,
      baseline:stateToken(game),pendingCancellation:{previous:stateToken(game),session:crypto.randomUUID()}});
    const cancel = record => cancelMatch({...a,record,active:()=>true});
    async function direct(game,client=a,alter=()=>{},privateOnly=false) {
      const current = await read("live");
      const next = {...current,gameState:{...game,syncAuthorityEpoch:current.authority.epoch},
        revision:game.revision,updatedAt:sdk.serverTimestamp(),updatedBy:client.deviceId};
      const pub = projectLive(next);
      alter(pub.gameState);
      const batch = sdk.writeBatch(client.db);
      batch.set(ref("live","current",client),next);
      if (!privateOnly) batch.set(ref("livePublic","current",client),pub);
      await assert.rejects(batch.commit(),{code:"permission-denied"});
    }
    const old = e.getState();
    assert.equal(old.lastCancellationRevision,undefined);
    const reset = cancelledGame(old,crypto.randomUUID());
    await direct(reset,b);
    await direct(reset,a,()=>{},true);
    await direct({...old,revision:old.revision+1,lastCancellationRevision:old.revision+1});
    await direct(reset,a,g=>delete g.lastCancellationRevision);
    const record = intent(old);
    const stops = [];
    let delivered = 0;
    const arrivals = ["live","livePublic"].map(c=>new Promise((resolve,reject)=>{
      stops.push(sdk.onSnapshot(ref(c,"current",b),{includeMetadataChanges:true},snap=>{
        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
          if (snap.data().gameState.lastCancellationRevision) delivered++;
          else resolve();
        }
      },reject));
    }));
    await Promise.all(arrivals);
    const coverage = async () => {
      const response = await fetch("http://127.0.0.1:18080/emulator/v1/projects/demo-badminton-security-tests:ruleCoverage");
      const counts = {};
      const walk = node => {
        if (node?.sourcePosition?.line) counts[node.sourcePosition.line] = (counts[node.sourcePosition.line]||0) +
          (node.values||[]).reduce((sum,v)=>sum+Number(v.count),0);
        for (const child of node.children||[]) walk(child);
      };
      for (const entry of (await response.json()).report||[]) walk(entry);
      return counts;
    };
    const baseline = await coverage();
    const before = sdk.metrics();
    const idle = await cancel(record);
    for(let i=0;i<100 && delivered<2;i++) await new Promise(r=>setTimeout(r,20));
    stops.forEach(stop=>stop());
    const delta = key => Object.entries(sdk.metrics()[key]).reduce((n,[k,v])=>n+v-(before[key][k]||0),0);
    console.log("cancellation reads, writes, retries, deliveries",delta("transactionReads"),delta("writes"),delta("retryReads"),delivered);
    console.log("evaluated rule lines",Object.entries(await coverage()).filter(([l,v])=>v>(baseline[l]||0)).map(([l])=>l).join(","));
    assert.equal(delta("transactionReads"),6);
    assert.equal(delta("writes"),2);
    assert.equal(delivered,2);
    const confirmed = await sdk.getDocFromServer(ref("live"));
    assert.equal(confirmed.metadata.fromCache,false);
    assert.equal(delta("directReads"),1);
    assert.deepEqual(await cancel(record),idle);
    assert.equal(delta("writes"),2);
    assert.equal(delta("transactionReads"),12);
    assert.equal(hasDisplayedMatch((await read("livePublic")).gameState),false);
    assert.deepEqual(await read("livePublic"),projectLive(await read("live")));
    const stale = {...old,revision:999};
    await direct(stale);
    assert.equal((await push(stale)).written,false);
    await direct({...stale,lastCancellationRevision:idle.revision});
    await direct({...idle,revision:999});
    e.setFullState(idle);
    e.swapTeams();
    e.swapPlayers("teamA");
    e.startMatch();
    await save();
    const start = e.getState();
    assert.equal(start.gameInitialStates.length,1);
    assert.deepEqual(start.gameInitialStates[0].score,{teamA:0,teamB:0});
    assert.equal(start.lastCancellationRevision,idle.revision);
    await direct({...start,revision:999,lastCancellationRevision:1});
    await direct({...start,revision:999},a,g=>delete g.lastCancellationRevision);
    await direct({...stale,lastCancellationRevision:idle.revision});
    await f.audio.assignMatchAudio({tournamentId:t,actorId:a.deviceId,targetId:a.deviceId,expectedScope:audioScope(start)});
    for (const [left,right] of [[3,3],[5,1],[6,0]]) {
      const zero = e.getState();
      for(let i=0;i<left;i++) e.addPoint("left");
      for(let i=0;i<right;i++) e.addPoint("right");
      await save();
      const six = e.getState();
      await assert.rejects(cancel(intent(six)));
      await direct({...cancelledGame(zero,crypto.randomUUID()),revision:six.revision+1,lastCancellationRevision:six.revision+1});
      e.undo();
      if (left===3) e.pauseMatch();
      await save();
      const next = await cancel(intent(e.getState()));
      assert.equal((await read("live")).audioAssignment.deviceId,null);
      assert.ok(next.lastCancellationRevision>zero.lastCancellationRevision);
      e.setFullState(next);
      e.startMatch();
      await save();
    }
    // Serialize an authority transfer before a valid cancellation. The old
    // owner and the new owner before Pull must both fail.
    const priorOwner = intent(e.getState());
    const candidate = cancelledGame(e.getState(),crypto.randomUUID());
    await f.assign(a,t,b,[a,b]);
    await direct(candidate,a);
    await direct(candidate,b);
    await assert.rejects(cancel(priorOwner));
    epoch = await f.assign(a,t,a,[a,b]);
    await f.pull.pullLatestMatchState({deviceId:a.deviceId,tournamentId:t,dispatch:()=>{}});
    await f.pull.confirmLatestMatchState({deviceId:a.deviceId,tournamentId:t,authorityEpoch:epoch});
    await assert.rejects(cancel(priorOwner));
    const race = intent(e.getState());
    e.addPoint("left");
    const retries = () => Object.values(sdk.metrics().retryReads).reduce((n,v)=>n+v,0);
    const previousRetries = retries();
    const [score,abort] = await Promise.allSettled([push(e.getState()),cancel(race)]);
    assert.notEqual(score.value?.written===true,abort.status==="fulfilled");
    console.log("race retry reads",retries()-previousRetries);
    const latest = (await read("live")).gameState;
    e.setFullState(latest);
    if (!latest.started) { e.startMatch(); await save(); }
    const pending = intent(e.getState());
    const [transfer] = await Promise.allSettled([f.assign(a,t,b,[a,b]),cancel(pending)]);
    if (transfer.status==="rejected") await f.assign(a,t,b,[a,b]);
    await assert.rejects(cancel(pending));
    const after = await read("live");
    assert.equal(after.authority.deviceId,b.deviceId);
    if (after.gameState.started) {
      const candidate = cancelledGame(after.gameState,crypto.randomUUID());
      await direct(candidate);
      await direct(candidate,b);
    }
    // Force a legitimate candidate under the new epoch before mandatory Pull.
    const beforePull = {...after.gameState,revision:after.revision+1};
    await direct(beforePull,b);
    await direct(beforePull,a);
    assert.deepEqual(await read("tournamentMatches","QF1"),scheduled);
    assert.equal(await read("matchResults","QF1"),undefined);
    assert.equal(await read("resultSummaries","QF1"),undefined);
    assert.deepEqual(await read("livePublic"),projectLive(after));
  } finally { await f.close(); }
});
