import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { firebaseConfig } from "./src/firebase/projectConfig.js";

export function makeBuild({ version, production, projectId, now = () => new Date(), uuid = randomUUID, commit = null, dirty = null }) {
  return { version, buildId: production ? uuid() : null, builtAt: production ? now().toISOString() : null,
    commit: production && /^[0-9a-f]{40,64}$/i.test(commit || "") ? commit : null, dirty: production && typeof dirty === "boolean" ? dirty : null,
    environment: production ? "production" : "development", projectId };
}
export function assertProductionEnvironment({ mode, isProduction, env, projectId }) {
  if (mode !== "production" || !isProduction) throw new Error("Hosting builds must use production mode.");
  if ([env.VITE_USE_FIREBASE_EMULATOR, env.VITE_USE_FIREBASE_TEST_EMULATOR].some(value => value && value !== "false")) throw new Error("Emulator flags must be unset or false for production builds.");
  if (projectId !== "badminton-tournament-nasibpur") throw new Error("Unexpected production Firebase project.");
}
export function buildVersionPlugin(env) {
  let build;
  return {
    name: "application-build-version",
    config(_, { command }) {
      const production = command === "build";
      let commit = null, dirty = null;
      if (production) {
        try { commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { /* exported source */ }
        try { dirty = Boolean(execFileSync("git", ["status", "--porcelain"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim()); } catch { /* exported source */ }
      }
      build = makeBuild({ version: JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version,
        production, projectId: firebaseConfig.projectId, commit, dirty });
      return { define: { __APP_BUILD__: JSON.stringify(build) } };
    },
    configResolved(config) {
      if (config.command === "build") assertProductionEnvironment({ mode: config.mode, isProduction: config.isProduction, env, projectId: firebaseConfig.projectId });
    },
    generateBundle() {
      if (build.environment === "production") this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(build) + "\n" });
    }
  };
}
