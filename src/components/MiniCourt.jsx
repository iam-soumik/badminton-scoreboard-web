import { getCourtDiagramCells } from "../utils/rallyHistory";

export default function MiniCourt({ snapshot, serverSide, serverTeam, receiverTeam }) {
  const columns = getCourtDiagramCells(snapshot, serverTeam, receiverTeam, serverSide);
  const renderTeam = cells => <div className="court-team">
    {cells.map(cell => <div key={cell.court} className={`court-cell${cell.server ? " server-cell" : ""}${cell.receiver ? " receiver-cell" : ""}`}
      title={`${cell.name} — ${cell.court} court${cell.server ? ", next server" : cell.receiver ? ", next receiver" : ""}`}>
      {cell.name}
    </div>)}
  </div>;
  return <div className="mini-court" aria-label="Court state">
    {renderTeam(columns[0])}
    <div className="court-divider" />
    {renderTeam(columns[1])}
  </div>;
}
