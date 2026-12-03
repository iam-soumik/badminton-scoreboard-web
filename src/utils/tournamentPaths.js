export function tournamentPath(tournamentId, collectionName, id) {
  return id ? ["tournaments", tournamentId, collectionName, id] : ["tournaments", tournamentId, collectionName];
}
