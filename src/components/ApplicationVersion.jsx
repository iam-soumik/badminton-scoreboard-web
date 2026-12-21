import Message from "./Message.js";
import { useContext } from "react";
import { APP_BUILD, formatBuild } from "../utils/appVersion.js";
import { VersionContext } from "../utils/versionContext.js";

export default function ApplicationVersion({ detailed = false }) {
  const controls = useContext(VersionContext);
  return <footer className={`application-version${detailed ? " application-version-details" : ""}`} aria-label="Application information">
    {detailed && <h2>Application information</h2>}
    <span>{formatBuild(APP_BUILD)}</span>
    {detailed && APP_BUILD?.builtAt && <span>Build: {new Date(APP_BUILD.builtAt).toLocaleString()} · Commit: {APP_BUILD.commit?.slice(0, 12) || "Unavailable"}{APP_BUILD.dirty === true ? " (uncommitted changes)" : APP_BUILD.dirty === null ? " (working tree unknown)" : ""}</span>}
    {APP_BUILD?.environment === "production" && <button type="button" onClick={controls?.manualCheck} disabled={!controls || controls.status === "checking"}>Check for updates</button>}
    {controls?.manualMessage && <Message severity={controls.manualMessage.severity || "info"}>{controls.manualMessage.text || controls.manualMessage}</Message>}
  </footer>;
}
