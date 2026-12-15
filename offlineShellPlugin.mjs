import { createHash } from "node:crypto";
import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";

// Build-time allowlist: only the exact application shell and its emitted assets.
// No Firebase requests, authentication responses, document data, or writes are cached.
export function offlineShellPlugin() {
  return {
    name: "offline-recovery-shell",
    apply: "build",
    async writeBundle(options) {
      const dir = options.dir || "dist";
      const assets = await readdir(join(dir, "assets"));
      const files = ["index.html", ...assets.map(name => "assets/" + name)];
      const hash = createHash("sha256");
      for (const file of files) hash.update(await readFile(join(dir, file)));
      const version = hash.digest("hex").slice(0, 20);
      const script = `
const CACHE = "badminton-shell-${version}";
const ROOT = new URL("./", self.location.href);
const SHELL = new URL("index.html", ROOT).href;
const ASSETS = new Set(${JSON.stringify(files)}.map(file => new URL(file, ROOT).href));
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...ASSETS].map(url => new Request(url, { cache: "reload" })))));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key =>
    key.startsWith("badminton-shell-") && key !== CACHE).map(key => caches.delete(key)))));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== ROOT.origin) return;
  const url = new URL(request.url);
  // The manifest is deliberately outside the offline allowlist, even when a
  // stale worker controls the page. Never force activation of a waiting worker.
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith("/recovery-sw.js")) return;
  if (request.mode === "navigate" && url.pathname.startsWith(ROOT.pathname)) {
    // Online navigation revalidates Hosting; offline navigation uses an intact
    // versioned shell. Explicit application update requests bypass old workers'
    // exact-root cache-first rule by including a build-specific query string.
    event.respondWith(fetch(request, { cache: "no-store" }).then(response => {
      if (!response.ok) throw new Error("Navigation unavailable");
      return response;
    }).catch(() => caches.open(CACHE).then(cache => cache.match(SHELL)).then(response => response || Response.error())));
  } else if (ASSETS.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request)).then(response => response || fetch(request)));
  }
});
`;
      await writeFile(join(dir, "recovery-sw.js"), script);
    },
  };
}
