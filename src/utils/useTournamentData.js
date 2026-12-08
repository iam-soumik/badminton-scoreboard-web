import { createContext, createElement, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { onSnapshot } from "firebase/firestore";
import { tournamentCollection } from "./tournament";
import { ALL_TOURNAMENT_DATA, compactResult, createTournamentDataCache } from "./tournamentDataCache";

const TournamentDataContext = createContext(null);
const collections = { teams: "teams", matches: "tournamentMatches", results: "resultSummaries" };

export function TournamentDataProvider({ children }) {
  const [cache] = useState(() => createTournamentDataCache({
    listen: (id, kind, receive, error) => onSnapshot(tournamentCollection(id, collections[kind]), { includeMetadataChanges: true }, snap => {
      const records = snap.docs.filter(item => !item.metadata.hasPendingWrites).map(item => {
        const record = { ...item.data(), id: item.id };
        return kind === "results" ? compactResult(record) : record;
      });
      receive({ records, verified: !snap.metadata.fromCache && !snap.metadata.hasPendingWrites });
    }, error),
  }));
  return createElement(TournamentDataContext.Provider, { value: cache }, children);
}

export function useTournamentData(id, kinds = ALL_TOURNAMENT_DATA, enabled = true) {
  const cache = useContext(TournamentDataContext);
  const scope = enabled ? id : null;
  useEffect(() => cache.acquire(scope, kinds), [cache, scope, kinds]);
  const data = useSyncExternalStore(cache.subscribe, () => cache.read(scope), () => cache.read(scope));
  return { cache, data };
}
