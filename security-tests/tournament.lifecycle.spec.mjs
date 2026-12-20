import { saveRegisteredTeam } from "../src/firebase/teamRegistration.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, doc, collection, getDocFromServer, getDocsFromServer, setDoc, updateDoc, writeBatch, serverTimestamp, onSnapshot, terminate } from "firebase/firestore";
import { registerApprovedDevice } from "../src/utils/deviceRegistration.js";
import { createScoringEngine } from "../src/logic/scoringEngine.js";
import { projectLive } from "../src/utils/publicProjections.js";
import { audioScope, createAudioController } from "../src/utils/audioManagement.js";
import { buildMatchResultPayload, getSelectableMatches, getMatchLabels } from "../src/utils/utility.js";
import { estimateHistoryBytes } from "../src/utils/historyDocumentSize.js";
import { createLatestStateSync } from "../src/utils/latestStateSync.js";
import { stateToken } from "../src/utils/durableRecovery.js";

const projectId = "demo-badminton-security-tests";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18080" || process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:19099") throw Error("Isolated local emulator required");
const password = "local-lifecycle-test-password";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, description) {
  for (let i = 0; i < 200; i++) { if (predicate()) return; await pause(25); }
  throw Error(`Timed out waiting for ${description}`);
}
async function account(auth, db, role, label) {
  const email = `lifecycle-${label}@test.invalid`;
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  // Only account approval is a trusted fixture; all tournament and match writes
  // below use actual authenticated application adapters and security rules.
  const response = await fetch(`http://127.0.0.1:18080/v1/projects/${projectId}/databases/(default)/documents/appUsers/${user.uid}`, {
    method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { roles: { arrayValue: { values: [{ stringValue: role }] } }, disabled: { booleanValue: false } } }),
  });
  assert.ok(response.ok, await response.text());
  const deviceId = `lifecycle-${label}`;
  await registerApprovedDevice({ db, uid: user.uid, roles: [role], deviceId, systemName: "Lifecycle test" });
  return { email, uid: user.uid, deviceId };
}

test("22-match emulator lifecycle with real application adapters, audio, server-confirmed projection and operation counts", { timeout: 240000 }, async () => {
  process.env.VITE_USE_FIREBASE_EMULATOR = "true";
  process.env.VITE_USE_FIREBASE_TEST_EMULATOR = "true";
  const vite = await createServer({ configFile: false, mode: "development", server: { middlewareMode: true, watch: null, ws: false } });
  let app, db, viewerApp, viewerDb, stopPointer = () => {}, stopLive = () => {};
  try {
    const config = await vite.ssrLoadModule("/src/firebase/firebase.js");
    ({ app, db } = config);
    assert.equal(config.usingTestEmulator, true);
    assert.equal(app.options.projectId, projectId);
    const { auth } = await vite.ssrLoadModule("/src/firebase/auth.js");
    const { createTournament, updateTournament, setActiveTournament, tournamentLiveDoc, tournamentSubDoc, tournamentCollection } = await vite.ssrLoadModule("/src/utils/tournament.js");
    const { saveTournamentMatch } = await vite.ssrLoadModule("/src/firebase/tournamentMatchManagement.js");
    const { pushMatchState } = await vite.ssrLoadModule("/src/firebase/matchSync.js");
    const { savePermanentMatchResult, deletePermanentMatchResult } = await vite.ssrLoadModule("/src/firebase/resultPersistence.js");
    const { assignMatchAudio } = await vite.ssrLoadModule("/src/firebase/audioAssignment.js");
    const { pullLatestMatchState, confirmLatestMatchState } = await vite.ssrLoadModule("/src/utils/syncMatchManually.js");
    await signOut(auth);
    const admin = await account(auth, db, "admin", "admin");
    await signOut(auth);
    const ref = await account(auth, db, "referee", "referee");
    viewerApp = initializeApp({ projectId, apiKey: "demo-test-only" }, "lifecycle-viewer");
    const viewerAuth = getAuth(viewerApp); connectAuthEmulator(viewerAuth, "http://127.0.0.1:19099", { disableWarnings: true });
    viewerDb = getFirestore(viewerApp); connectFirestoreEmulator(viewerDb, "127.0.0.1", 18080);
    const viewer = await account(viewerAuth, viewerDb, "viewer", "projector");
    const as = async user => { if (auth.currentUser?.uid !== user.uid) { await signOut(auth); await signInWithEmailAndPassword(auth, user.email, password); } };
    await as(admin);
    await updateDoc(doc(db, "devices", viewer.deviceId), { mode: "projector" });
    const plans = [{ id: "lifecycle-outdoor", count: 16, first: "PREQF" }, { id: "lifecycle-indoor", count: 8, first: "QF" }];
    for (const plan of plans) await createTournament({ id: plan.id, name: plan.id, teamCount: plan.count, firstRound: plan.first, gameFormat: 15 });
    await updateTournament(plans[0].id, { venue: "Emulator court" });
    let activeId, pointerEvents = 0, pointerError;
    stopPointer = onSnapshot(doc(viewerDb, "appConfig/activeTournament"), { includeMetadataChanges: true }, snap => {
      if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) { activeId = snap.data()?.tournamentId; pointerEvents++; }
    }, error => { pointerError = error; });
    const total = { matches: 0, scoringRallies: 0, liveWriteCalls: 0, resultSaves: 0, resultDeletes: 0, publicSnapshots: 0, pointerEvents: 0, maxPrivateBytes: 0, maxPublicBytes: 0, maxResultBytes: 0, maxSummaryBytes: 0, publicSnapshotEstimatedBytes: 0, perTournament: [] };
    let previousId, epoch = 10;
    for (const plan of plans) {
      const beforeStats = { ...total };
      await as(admin);
      await setActiveTournament(plan.id);
      await until(() => activeId === plan.id, "viewer active tournament");
      assert.equal(pointerError, undefined);
      // Demote any primary left by a preceding fixture only if it exists in
      // this test tournament. Admin atomically assigns our registered referee.
      const liveRef = tournamentLiveDoc(plan.id), publicRef = tournamentLiveDoc(plan.id, true);
      const current = (await getDocFromServer(liveRef)).data();
      if (!previousId) {
        const batch = writeBatch(db);
        const authority = { deviceId: ref.deviceId, epoch, tournamentId: plan.id, assignedAt: serverTimestamp() };
        batch.update(doc(db, "devices", ref.deviceId), { mode: "primary", authorityEpoch: epoch, primaryAssignmentEpoch: epoch, authorityTournamentId: plan.id, requiresManualPull: true, manualPullConfirmedEpoch: null, authorityClaimedAt: serverTimestamp() });
        batch.set(liveRef, { ...current, authority, tournamentId: plan.id });
        batch.set(publicRef, projectLive({ ...current, authority, tournamentId: plan.id }));
        await batch.commit();
      }
      const teams = Array.from({ length: plan.count }, (_, i) => ({ id: `team${i+1}`, teamName: `${plan.id} team ${i+1}`, players: [`P${i+1}a`, `P${i+1}b`] }));
      for (const team of teams) await saveRegisteredTeam(db,plan.id,{action:"create",teamId:team.id,input:{teamName:team.teamName,player1:team.players[0],player2:team.players[1],ageGroup:"Open",address:""}});
      await as(ref);
      let hydrated;
      const pulled = await pullLatestMatchState({ deviceId: ref.deviceId, tournamentId: plan.id, dispatch: () => {}, onHydrate: game => { hydrated = game; } });
      assert.equal(pulled.hasLiveMatch, false); assert.equal(hydrated, undefined);
      epoch = pulled.authorityEpoch;
      assert.equal((await pushMatchState(createScoringEngine().getState(), ref.deviceId, plan.id, epoch)).reason, "manual-pull-required");
      await confirmLatestMatchState({ deviceId: ref.deviceId, tournamentId: plan.id, authorityEpoch: epoch });
      const engine = createScoringEngine();
      let projected, listenerError;
      const announcements = [];
      const controller = createAudioController({ play: value => announcements.push(value), cancel: () => {} });
      const projector = { id: viewer.deviceId, mode: "projector" };
      stopLive = onSnapshot(doc(viewerDb, "tournaments", plan.id, "livePublic", "current"), { includeMetadataChanges: true }, snap => {
        if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        projected = snap.data(); total.publicSnapshots++;
        const size = estimateHistoryBytes(projected); total.maxPublicBytes = Math.max(total.maxPublicBytes, size); total.publicSnapshotEstimatedBytes += size;
        controller.observe({ data: projected, verified: true, online: true, initialized: true, device: projector, tournamentId: plan.id });
      }, error => { listenerError = error; });
      let baseline = stateToken(null);
      const sync = createLatestStateSync({ write: async game => {
        total.liveWriteCalls++;
        total.maxPrivateBytes = Math.max(total.maxPrivateBytes, estimateHistoryBytes(game));
        const ack = await pushMatchState(game, ref.deviceId, plan.id, epoch, { allowed: [baseline], recovered: false });
        assert.equal(ack.written, true, ack.reason); baseline = stateToken(game); return ack;
      } });
      const publish = async () => { await sync.enqueue(engine.getState()); assert.equal(sync.getStatus().state, "synced"); };
      const results = [], matches = [];
      const rounds = plan.count === 16 ? ["PREQF", "QF", "SF", "F"] : ["QF", "SF", "F"];
      let entrants = teams;
      for (const round of rounds) {
        const scheduled = [];
        for (let i = 0; i < entrants.length; i += 2) {
          const label = getMatchLabels(round)[i/2], id = round === "F" ? "final" : label;
          const input = { label, round, teamAId: entrants[i].id, teamBId: entrants[i+1].id, gameFormat: 15 };
          const created = await saveTournamentMatch(plan.id, { operation: "create", input });
          assert.equal(created.id, id); scheduled.push({ ...created.expected, id });
        }
        matches.push(...scheduled);
        const winners = [];
        for (const match of scheduled) {
          assert.equal(getSelectableMatches(matches, results, teams, plan.first)[0].id, match.id);
          const A = teams.find(team => team.id === match.teamAId), B = teams.find(team => team.id === match.teamBId);
          engine.loadPrematchData({ matchId: match.id, tournamentMatchId: match.id, matchLabel: match.label, round, teamAId: A.id, teamBId: B.id, teamA: { name: A.teamName, players: A.players }, teamB: { name: B.teamName, players: B.players }, gameFormat: 15 });
          await publish();
          const special = total.matches === 0;
          if (special) {
            await as(admin);
            await assignMatchAudio({ tournamentId: plan.id, actorId: admin.deviceId, targetId: viewer.deviceId, expectedScope: audioScope(engine.getState()) });
            await as(ref);
            await until(() => projected?.audioAssignment?.deviceId === viewer.deviceId, "projector audio permission");
          }
          const score = async team => {
            engine.addPoint(engine.getState().courtSides.left === team ? "left" : "right");
            total.scoringRallies++; await publish();
            if (engine.getState().thirdGameSwapPending) { engine.confirmThirdSetSwap(); await publish(); }
          };
          for (const winner of special ? ["teamA", "teamB", "teamA"] : ["teamA", "teamA"]) {
            engine.clearLastSetResult(); engine.startMatch(); await publish();
            if (special) for (let i = 0; i < 20; i++) { await score("teamA"); await score("teamB"); }
            for (let i = 0; i < (special ? 1 : 15); i++) await score(winner);
          }
          let game = engine.getState(); assert.equal(game.matchFinished, true);
          if (special) assert.equal(game.rallyHistory.length, 123);
          const resultRef = tournamentSubDoc(plan.id, "matchResults", match.id);
          const save = async () => {
            const payload = buildMatchResultPayload(engine.getState(), serverTimestamp());
            total.maxResultBytes = Math.max(total.maxResultBytes, estimateHistoryBytes(payload));
            const ack = await savePermanentMatchResult({ resultRef, payload, tournamentId: plan.id, resultDocumentId: match.id, deviceId: ref.deviceId, expectedEpoch: epoch, guardExisting: true });
            assert.equal(ack.saved, true); total.resultSaves++;
          };
          if (special) { await as(admin); await assert.rejects(setActiveTournament(plans[1].id), /acknowledg|result|persist/i); await as(ref); }
          await save();
          if (special) {
            engine.undo(); await publish();
            assert.equal((await deletePermanentMatchResult({ resultRef, tournamentId: plan.id, deviceId: ref.deviceId, expectedEpoch: epoch })).deleted, true); total.resultDeletes++;
            assert.equal((await getDocFromServer(resultRef)).exists(), false);
            await score("teamA"); game = engine.getState(); await save();
            assert.equal(game.rallyHistory.length, 123);
          }
          const result = (await getDocFromServer(resultRef)).data();
          assert.equal(result.rallyHistory.length, game.rallyHistory.length);
          const summary = (await getDocFromServer(doc(viewerDb, "tournaments", plan.id, "resultSummaries", match.id))).data();
          assert.equal(summary.rallyHistory, undefined); assert.equal(summary.gameInitialStates, undefined);
          total.maxSummaryBytes = Math.max(total.maxSummaryBytes, estimateHistoryBytes(summary));
          results.push({ ...result, id: match.id }); winners.push(A); total.matches++;
          await until(() => projected?.revision === game.revision, "viewer completed score");
          assert.equal(projected.gameState.rallyHistory, undefined);
          assert.deepEqual(projected.gameState.setResults, game.setResults);
          if (special) assert.ok(announcements.length > 0, "verified projected scoring events announced");
          engine.startNewMatch(); await publish();
          if (special) { await until(() => projected?.revision === engine.getState().revision, "new match audio revocation"); assert.equal(projected.audioAssignment.deviceId, null); }
        }
        entrants = winners;
      }
      assert.equal(getSelectableMatches(matches, results, teams, plan.first).length, 0);
      assert.equal(listenerError, undefined);
      assert.equal((await getDocsFromServer(tournamentCollection(plan.id, "matchResults"))).size, plan.count - 1);
      const writesBeforeIdle = total.liveWriteCalls;
      await sync.enqueue(engine.getState()); await pause(500);
      assert.equal(total.liveWriteCalls, writesBeforeIdle, "unchanged snapshot must not generate a write");
      stopLive(); stopLive = () => {};
      total.perTournament.push({ id: plan.id, matches: total.matches-beforeStats.matches, rallies: total.scoringRallies-beforeStats.scoringRallies, liveWriteCalls: total.liveWriteCalls-beforeStats.liveWriteCalls, resultSaves: total.resultSaves-beforeStats.resultSaves, resultDeletes: total.resultDeletes-beforeStats.resultDeletes, publicSnapshots: total.publicSnapshots-beforeStats.publicSnapshots, publicEstimatedBytes: total.publicSnapshotEstimatedBytes-beforeStats.publicSnapshotEstimatedBytes });
      previousId = plan.id;
    }
    await as(admin); await setActiveTournament(plans[0].id);
    await until(() => activeId === plans[0].id, "switch back to outdoor");
    assert.equal((await getDocsFromServer(tournamentCollection(plans[0].id, "matchResults"))).size, 15);
    assert.equal((await getDocsFromServer(tournamentCollection(plans[1].id, "matchResults"))).size, 7);
    total.pointerEvents = pointerEvents;
    assert.equal(total.matches, 22);
    console.log("LIFECYCLE_METRICS", JSON.stringify(total));
  } finally {
    stopLive(); stopPointer();
    if (viewerDb) await terminate(viewerDb);
    if (viewerApp) await deleteApp(viewerApp);
    if (db) await terminate(db);
    if (app) await deleteApp(app);
    await vite.close();
  }
});
