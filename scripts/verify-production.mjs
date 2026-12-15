import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnv } from "vite";
import { assertProductionEnvironment } from "../buildVersion.mjs";
import { validBuild } from "../src/utils/appVersion.js";
import { firebaseConfig } from "../src/firebase/projectConfig.js";

const PROJECT = "badminton-tournament-nasibpur";
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const json = async path => JSON.parse(await readFile(path, "utf8"));
export async function verifyProduction(root = process.cwd(), env = loadEnv("production", root, "VITE_")) {
  const host = (await json(join(root, "firebase.json"))).hosting;
  const aliases = await json(join(root, ".firebaserc"));
  const pkg = await json(join(root, "package.json"));
  assertProductionEnvironment({ mode: "production", isProduction: true, env, projectId: firebaseConfig.projectId });
  assert(aliases.projects?.default === PROJECT && host?.public === "dist" && !host.site && !host.target, "Hosting project or output directory mismatch.");
  assert(host.rewrites?.some(rule => rule.source === "**" && rule.destination === "/index.html"), "SPA rewrite missing.");
  const headers = Object.fromEntries(host.headers?.map(rule => [rule.source, rule.headers.find(header => header.key.toLowerCase() === "cache-control")?.value]) || []);
  assert(headers["**"]?.includes("no-cache") && headers["/version.json"]?.includes("no-store") && headers["/assets/**"]?.includes("immutable") && headers["/recovery-sw.js"]?.includes("no-cache"), "Required Hosting cache policies missing.");
  const dir = join(root, "dist");
  const entries = (await readdir(dir)).sort();
  assert(JSON.stringify(entries) === JSON.stringify(["assets", "index.html", "recovery-sw.js", "version.json", "vite.svg"].sort()), "Unexpected or missing artifact in dist.");
  const manifest = await json(join(dir, "version.json"));
  assert(validBuild(manifest) && manifest.projectId === PROJECT && manifest.version === pkg.version, "Manifest is invalid or stale.");
  assert(Object.keys(manifest).sort().join(",") === "buildId,builtAt,commit,dirty,environment,projectId,version", "Unexpected manifest fields.");
  const assets = await readdir(join(dir, "assets"));
  assert(assets.length >= 2 && assets.every(file => /-[\w-]{8,}\.(js|css)$/.test(file)), "Non-hashed or unexpected asset.");
  const index = await readFile(join(dir, "index.html"), "utf8");
  for (const file of assets) assert((await stat(join(dir, "assets", file))).isFile(), "Unexpected asset directory.");
  const referenced = [...index.matchAll(/(?:src|href)="\/?assets\/([^"?#]+)"/g)].map(match => match[1]);
  assert(referenced.length >= 2 && referenced.every(file => assets.includes(file)) && referenced.some(file => file.endsWith(".js")) && referenced.some(file => file.endsWith(".css")), "Broken HTML asset references.");
  const js = (await Promise.all(assets.filter(file => file.endsWith(".js")).map(file => readFile(join(dir, "assets", file), "utf8")))).join("\n");
  for (const value of [manifest.version, manifest.buildId, manifest.builtAt, manifest.projectId, manifest.commit].filter(Boolean)) assert(js.includes(value), "Embedded build identity and manifest disagree.");
  assert(!/demo-test-only|demo-local-only|demo-badminton-security(?:-tests)?|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|"private_key"\s*:/.test(js), "Test emulator or credential artifact detected.");
  const sw = await readFile(join(dir, "recovery-sw.js"), "utf8");
  const precache = JSON.parse(sw.match(/const ASSETS = new Set\((\[.*?\])\.map/)?.[1] || "null");
  assert(Array.isArray(precache) && precache.length === assets.length + 1 && precache.includes("index.html") && assets.every(file => precache.includes("assets/" + file)), "Worker precache is incomplete or contains unexpected data.");
  assert(!sw.includes("skipWaiting(") && !sw.includes("clients.claim("), "Worker must not force other clients onto a new build.");
  return { project: PROJECT, hostingUrl: `https://${PROJECT}.web.app`, output: resolve(dir), manifest, assets };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log("Production artifacts verified (local only):", JSON.stringify(await verifyProduction(), null, 2)); }
  catch (error) { console.error("Production verification failed:", error.message); process.exitCode = 1; }
}
