import { collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { assertIntegrityVersion, MIGRATION_REQUIRED, checkedRoster, registrationStep, verifyReferences } from "../utils/registrationIntegrity.js";
import { prepareTeamRegistration, registrationTournamentBlock, teamMutationBlock } from "../utils/teamRegistration.js";

// Serialize explicit registration mutations, then read the current team roster
// from the server. The guard is independent of bracket management and scoring.
export async function saveRegisteredTeam(db, tournamentId, { action, teamId, input }) {
  if (!tournamentId || !["create", "update", "delete"].includes(action) || (action !== "create" && !teamId)) throw new Error("Invalid team registration operation.");
  const base = ["tournaments", tournamentId];
  const teams = collection(db, ...base, "teams");
  const team = teamId ? doc(teams, teamId) : doc(teams);
  const guard = doc(db, ...base, "teamRegistration", "revision");
  const read = async name => {
    const snapshot = await getDocsFromServer(collection(db, ...base, name));
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) throw new Error("Wait for server-confirmed tournament data.");
    return snapshot.docs.map(item => ({ ...item.data(), id: item.id }));
  };
  // A competing guard write may be surfaced as permission-denied by rules
  // before the SDK detects an aborted transaction. Retry only after a fresh
  // guard read proves an intervening mutation; never retry a role denial.
  for (let attempt = 0; attempt < 3; attempt++) {
    let observedRevision;
    try {
      return await runTransaction(db, async tx => {
        const [active, tournament, revision, existing] = await Promise.all([
          tx.get(doc(db, "appConfig", "activeTournament")), tx.get(doc(db, ...base)), tx.get(guard), tx.get(team)
        ]);
        observedRevision = revision.data()?.revision || 0;
        if (active.data()?.tournamentId !== tournamentId) throw new Error("The active tournament changed. Reopen Register Player.");
        if (!tournament.exists()) throw new Error("The selected tournament no longer exists.");
        const block = registrationTournamentBlock(tournament.data());
        if (block) throw new Error(block);
        if (action === "create" ? existing.exists() : !existing.exists()) throw new Error("The team registration changed. Refresh and retry.");
        assertIntegrityVersion(tournament.data());
        const proof = await tx.get(doc(db,...base,"rosterIntegrity","verified"));
        if (proof.data()?.version !== 1) throw new Error(MIGRATION_REQUIRED);
        const roster = await read("teams");
        checkedRoster(tournament.data(), roster, revision.data());
        if (action !== "create") {
          // Match mutations serialize on this existing guard; the live read also
          // prevents overwriting a team selected concurrently by the Primary.
          const matchGuard = await tx.get(doc(db, ...base, "matchManagement", "revision"));
          const live = await tx.get(doc(db, ...base, "live", "current"));
          const [matches, results, summaries] = await Promise.all([read("tournamentMatches"), read("matchResults"), read("resultSummaries")]);
          verifyReferences(matches, matchGuard.data());
          const reason = teamMutationBlock(team.id, matches, [...results, ...summaries], live.data());
          if (reason) throw new Error(reason);
        }
        const payload = action === "delete" ? null : prepareTeamRegistration(input, roster, tournament.data(), action === "update" ? team.id : null);
        if (action === "update" && Object.entries(payload).every(([key, value]) => JSON.stringify(existing.data()[key]) === JSON.stringify(value))) return { id: team.id, expected: payload, unchanged: true };
        if (action === "delete") tx.delete(team);
        else if (action === "update") tx.update(team, payload);
        else tx.set(team, { ...payload, createdAt: serverTimestamp() });
        tx.set(guard, registrationStep(revision.data(), roster, action, team.id, payload));
        return { id: team.id, expected: payload };
      }, { maxAttempts: 3 });
    } catch (error) {
      if (error.code !== "permission-denied" || observedRevision === undefined || attempt === 2) throw error;
      const latest = await getDocFromServer(guard).catch(() => null);
      if (!latest || (latest.data()?.revision || 0) <= observedRevision) throw error;
    }
  }
}
