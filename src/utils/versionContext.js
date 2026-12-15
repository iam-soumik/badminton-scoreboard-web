import { createContext, useContext } from "react";
export const VersionContext = createContext(null);

// Render the notice once in the current App authorization boundary. The
// version manager still owns all checking, safety and navigation operations.
export function VersionNoticeOutlet() {
  return useContext(VersionContext)?.notice ?? null;
}
