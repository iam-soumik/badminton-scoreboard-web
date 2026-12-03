export function getTournamentDisplay(tournament) {
  if (!tournament) return null;
  return {
    id: tournament.id,
    name: tournament.name || "Unnamed tournament",
    edition: tournament.edition || "",
    teamCount: Number(tournament.teamCount) || 0,
    gameFormat: Number(tournament.gameFormat) === 21 ? 21 : 15,
  };
}
