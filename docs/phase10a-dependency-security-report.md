# Phase 10A — Dependency security remediation report (15 December 2026)

## Current verdict — exposure assessment (15 December 2026)

**MIGRATION RECOMMENDED BUT TEMPORARILY DEFERRABLE WITH DOCUMENTED RISKS.** The local, production-mode Hosting candidate contains the browser WebChannel/HTTP implementation and no `@grpc/grpc-js`, Node Firestore implementation, `@grpc/proto-loader`, protobufjs or compat wrapper modules. Exact in-memory Vite module-graph evidence and byte comparison are recorded below. The two underlying remaining gRPC advisories require use of the affected package as a **server**, which is not present in the reviewed application architecture. The prior conservative decision based on dependency-audit presence alone is refined by this concrete reachability assessment; the connected audit counts are unchanged and not suppressed. This is not a universal security certification or production release approval. A time-bound documented exception through the January 2027 tournaments can be reasonable for the unchanged static browser application only, provided all pending actual emulator suites pass, manual acceptance is completed, the Hosting topology is confirmed, and an updated connected audit immediately before release shows no new applicable browser/runtime risk. Migration should follow promptly after the events. No dependency change was made during this assessment.

The previous remediation checkpoint is preserved below for chronology. Exposure evidence and latest regression results at the end supersede its earlier uncertainty about bundle reachability and earlier emulator progress.

## Original remediation verdict (historical checkpoint)

**PARTIAL REMEDIATION VERIFIED — ALL CRITICAL FINDINGS CLEARED; SECURITY RELEASE BLOCKER REMAINS OPEN.** The compatible npm audit fix updated only the lockfile. Connected production and full audits each still report four high-severity affected-package entries caused by two remaining advisories in gRPC. No major Firebase upgrade or override has been applied. The 488 application tests, 213 overlapping focused tests, local production build, artifact verification, ESLint, dependency tree and cache-only clean install passed. Emulator security and three integration suites still require execution to completion; 509 distinct passing tests cannot be claimed for Phase 10A yet.

## Verified baseline and execution

- Clean Git baseline `cbd74a4` (Phase 10); prior four commits: `50e55bb`, `d4e4af3`, `540ac26`, `e46ca60`. Previous Phase 10 baseline was 488 application + 18 security + 3 integration tests (509 distinct).
- Node v24.12.0, npm 11.6.2; official `https://registry.npmjs.org/`; `npm ping` returned `PONG 7169ms`. Both original connected audit commands returned exit 1 because findings existed. npm used a temporary cache, not a registry change. Inherited unknown http-proxy config warning did not prevent registry access.
- Before package.json SHA-256 `a1dc25ad357ee80de9f6f40bbaea372eba1c0a1a85a4fbc08cd90921e70733fc`, unchanged afterwards. Before lock SHA-256 `43a4e9fb8799a617229107074949cd6bfe49dcc1f707d202443cb36398058f4e`; after `dbb93d62c4e945c389d1fd7057faef41013a477ddc5b3f2e4439d66acaf8716b` (verified on resume).
- Initial standard dry run stopped by execution auto-review flagging unrelated Visual Studio telemetry. Script-disabled `npm audit fix --dry-run --json --ignore-scripts --no-fund` completed, proposing 49 changed installed packages, one added and one removed. Dry-run audit report was pre-install (21 entries); no claim of successful remediation from it. To verify resolution before mutation, copied manifests into a fresh temporary directory and used `npm audit fix --package-lock-only --ignore-scripts --no-fund --engine-strict --json`; result was four high findings, identical direct dependency declaration and no engine/peer resolution error. The new `@humanfs/types` (dev) and removed `@protobufjs/inquire` (prod) follow parent-package metadata. Native Rollup optional packages also updated for supported platforms; verified changed tarball URLs use official registry.
- Applied `npm audit fix --ignore-scripts --no-fund --engine-strict --json`, exit 1 with remaining advisories; output: added 1, removed 1, changed 49, audited 250. Every resolved lock version matched the preview. No major direct upgrade, no forced/legacy-peer resolution, no disabled audit, no overrides. Package lifecycle scripts intentionally disabled given the unrelated telemetry auto-review interruption; Vite build and tests ran from the installed graph. npm warned about EPERM cleaning a hidden previous native Rollup directory; no manual node_modules changes; installed Windows tree versions all match the updated lock. Fresh clean CI independently verifies reproducibility.

## Connected audit counts (affected-package entries, not unique CVEs)

| Audit | Critical | High | Moderate | Low | Total |
|---|---:|---:|---:|---:|---:|
| Production before | 2 | 1 | 1 | 0 | 4 |
| Full before | 3 | 13 | 4 | 1 | 21 |
| Production after | 0 | 4 | 0 | 0 | 4 |
| Full after | 0 | 4 | 0 | 0 | 4 |

Both after-audit JSON outputs were obtained from actual connected registry requests, exit 1 findings. At resume, lock checksum was identical and installed tree checked again. All 21 initial packages had `fixAvailable: true`; this was the initial audit's assessment, not a guarantee that subsequent transitively attributed findings would be fixable without an upgrade. The 20 other original affected packages were cleared; gRPC remains and three parent packages are newly reported via dependency propagation. All critical, moderate and low package-level entries are gone. No claim of zero vulnerabilities.

## Original affected packages and actual updated versions

Severity and advisory identifiers are from connected npm audit JSON, original ranges and current resolution evaluated by the post-fix audit. Some packages have several advisory records; the list of original advisory identifiers is included (multiple entries can correspond to the same underlying issue).

| Package | Scope | Before | After | Original severity | Post-audit status | Original advisory links |
|---|---|---:|---:|---|---|---|
| `@babel/core` | Development | 7.28.5 | 7.29.19 | low | Cleared | [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8) |
| `@grpc/grpc-js` | Production | 1.9.15 | 1.9.16 | high | Remaining | [GHSA-5375-pq7m-f5r2](https://github.com/advisories/GHSA-5375-pq7m-f5r2), [GHSA-99f4-grh7-6pcq](https://github.com/advisories/GHSA-99f4-grh7-6pcq), [GHSA-m9gg-hp2v-232j](https://github.com/advisories/GHSA-m9gg-hp2v-232j), [GHSA-f596-whhp-79r4](https://github.com/advisories/GHSA-f596-whhp-79r4) |
| `@humanfs/node` | Development | 0.16.7 | 0.16.8 | moderate | Cleared | [GHSA-p498-v437-472g](https://github.com/advisories/GHSA-p498-v437-472g) |
| `@protobufjs/utf8` | Production | 1.1.0 | 1.1.2 | moderate | Cleared | [GHSA-q6x5-8v7m-xcrf](https://github.com/advisories/GHSA-q6x5-8v7m-xcrf) |
| `ajv` | Development | 6.12.6 | 6.15.0 | moderate | Cleared | [GHSA-2g4f-4pwh-qvx6](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6) |
| `baseline-browser-mapping` | Development | 2.9.11 | 2.11.44 | moderate | Cleared | [GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) |
| `brace-expansion` | Development | 1.1.12 | 1.1.22 | high | Cleared | [GHSA-f886-m6hf-6m8v](https://github.com/advisories/GHSA-f886-m6hf-6m8v), [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg), [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895), [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) |
| `browserslist` | Development | 4.28.1 | 4.29.6 | high | Cleared | [GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx), [GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g) |
| `cross-spawn` | Development | 7.0.6 | 7.1.2 | critical | Cleared | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| `flatted` | Development | 3.3.3 | 3.6.1 | high | Cleared | [GHSA-25h7-pfq9-p65f](https://github.com/advisories/GHSA-25h7-pfq9-p65f), [GHSA-rf6f-7fwh-wjgh](https://github.com/advisories/GHSA-rf6f-7fwh-wjgh) |
| `js-yaml` | Development | 4.1.1 | 4.3.3 | high | Cleared | [GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68), [GHSA-52cp-r559-cp3m](https://github.com/advisories/GHSA-52cp-r559-cp3m), [GHSA-5p4m-2wfm-xmqj](https://github.com/advisories/GHSA-5p4m-2wfm-xmqj), [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) |
| `minimatch` | Development | 3.1.2 | 3.1.5 | high | Cleared | [GHSA-3ppc-4f35-3m26](https://github.com/advisories/GHSA-3ppc-4f35-3m26), [GHSA-7r86-cg39-jmmj](https://github.com/advisories/GHSA-7r86-cg39-jmmj), [GHSA-23c5-xmqv-rm74](https://github.com/advisories/GHSA-23c5-xmqv-rm74) |
| `nanoid` | Development | 3.3.11 | 3.3.20 | high | Cleared | [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv), [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8), [GHSA-xwg4-73v4-xw9w](https://github.com/advisories/GHSA-xwg4-73v4-xw9w) |
| `picomatch` | Development | 4.0.3 | 4.0.7 | high | Cleared | [GHSA-3v7f-55p6-f55p](https://github.com/advisories/GHSA-3v7f-55p6-f55p), [GHSA-c2c7-rcm5-vvqj](https://github.com/advisories/GHSA-c2c7-rcm5-vvqj) |
| `postcss` | Development | 8.5.6 | 8.5.35 | high | Cleared | [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93), [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q), [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp), [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) |
| `protobufjs` | Production | 7.5.4 | 7.6.6 | critical | Cleared | [GHSA-66ff-xgx4-vchm](https://github.com/advisories/GHSA-66ff-xgx4-vchm), [GHSA-2pr8-phx7-x9h3](https://github.com/advisories/GHSA-2pr8-phx7-x9h3), [GHSA-fx83-v9x8-x52w](https://github.com/advisories/GHSA-fx83-v9x8-x52w), [GHSA-75px-5xx7-5xc7](https://github.com/advisories/GHSA-75px-5xx7-5xc7), [GHSA-jvwf-75h9-cwgg](https://github.com/advisories/GHSA-jvwf-75h9-cwgg), [GHSA-685m-2w69-288q](https://github.com/advisories/GHSA-685m-2w69-288q), [GHSA-q6x5-8v7m-xcrf](https://github.com/advisories/GHSA-q6x5-8v7m-xcrf), [GHSA-jggg-4jg4-v7c6](https://github.com/advisories/GHSA-jggg-4jg4-v7c6), [GHSA-wcpc-wj8m-hjx6](https://github.com/advisories/GHSA-wcpc-wj8m-hjx6), [GHSA-f38q-mgvj-vph7](https://github.com/advisories/GHSA-f38q-mgvj-vph7), [GHSA-j3f2-48v5-ccww](https://github.com/advisories/GHSA-j3f2-48v5-ccww), [GHSA-xq3m-2v4x-88gg](https://github.com/advisories/GHSA-xq3m-2v4x-88gg), [GHSA-vr58-973w-rrxh](https://github.com/advisories/GHSA-vr58-973w-rrxh), [GHSA-85hq-9rm8-3w8q](https://github.com/advisories/GHSA-85hq-9rm8-3w8q) |
| `rollup` | Development | 4.54.0 | 4.71.0 | high | Cleared | [GHSA-mw96-cpmx-2vgc](https://github.com/advisories/GHSA-mw96-cpmx-2vgc) |
| `source-map-js` | Development | 1.2.1 | 1.3.0 | high | Cleared | [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) |
| `vite` | Development (direct) | 7.3.0 | 7.3.8 | high | Cleared | [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9), [GHSA-v2wj-q39q-566r](https://github.com/advisories/GHSA-v2wj-q39q-566r), [GHSA-p9ff-h696-f583](https://github.com/advisories/GHSA-p9ff-h696-f583), [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3), [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22), [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff) |
| `websocket-driver` | Production | 0.7.4 | 0.8.3 | critical | Cleared | [GHSA-mp7j-qc5w-4988](https://github.com/advisories/GHSA-mp7j-qc5w-4988), [GHSA-xv26-6w52-cph6](https://github.com/advisories/GHSA-xv26-6w52-cph6), [GHSA-c4gv-fww2-jp3r](https://github.com/advisories/GHSA-c4gv-fww2-jp3r), [GHSA-v36f-rjg3-3v46](https://github.com/advisories/GHSA-v36f-rjg3-3v46), [GHSA-9g4r-f5gq-qjrr](https://github.com/advisories/GHSA-9g4r-f5gq-qjrr), [GHSA-7487-9gcw-9w8w](https://github.com/advisories/GHSA-7487-9gcw-9w8w), [GHSA-v674-7268-hvqh](https://github.com/advisories/GHSA-v674-7268-hvqh), [GHSA-j7r2-xppq-m353](https://github.com/advisories/GHSA-j7r2-xppq-m353), [GHSA-mxfr-rg9v-vp3c](https://github.com/advisories/GHSA-mxfr-rg9v-vp3c), [GHSA-pgmr-8h6h-x8vv](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv) |
| `zod` | Development | 4.2.1 | 4.6.7 | high | Cleared | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |

## Remaining risk and required decision

- `firebase@12.9.0 → @firebase/firestore@4.11.0 → @grpc/grpc-js@1.9.16`; compat wrapper `@firebase/firestore-compat@0.4.5` also depends on Firestore 4.11.0. Verified `npm explain @grpc/grpc-js`. Post-audit four high entries: `@grpc/grpc-js`, `@firebase/firestore`, `@firebase/firestore-compat`, `firebase`. These aren't four independent vulnerability mechanisms.
- [GHSA-m9gg-hp2v-232j](https://github.com/advisories/GHSA-m9gg-hp2v-232j) (high): under certain gRPC server certificate configurations, authentication context may accept unauthorized certificates. [GHSA-f596-whhp-79r4](https://github.com/advisories/GHSA-f596-whhp-79r4) (low): server error messages from method handler exceptions may be exposed to clients. npm audit reports affected ranges below 1.13.6 for both; 1.9.16 fixed older crash findings but not these two. Their server-side prerequisites reduce direct apparent exposure for this browser-hosted client, which does not itself expose a gRPC server; this is architectural assessment, **not** proof of non-exposure or permission to ignore the production audit. Dependency audit classifies the installed Firebase graph as production even when a Node-specific code path may not be in the browser bundle. No exploitation tests or verified bundle reachability analysis performed.
- Previously reported critical protobufjs issue [GHSA-xq3m-2v4x-88gg](https://github.com/advisories/GHSA-xq3m-2v4x-88gg) concerns evaluation of attacker-influenced schema/descriptor data, rather than all trusted-schema message decoding. The updated protobufjs 7.6.6 and UTF-8 1.1.2 clear registry findings; websocket-driver 0.8.3 clears previously reported integrity/resource-abuse issues. Dev tool advisories are chiefly relevant to local development/build processing and should not be treated as production service vulnerabilities merely because they are in the lockfile. No vulnerability exploitation attempted; risk is based on advisory descriptions and dependency classification, not runtime attestation.
- Actual metadata from official npm: latest Firebase 12.x = 12.19.0, uses Firestore 4.17.2, whose gRPC requirement is still `~1.9.0`. Installed Firestore 4.11.0 has the same constraint; versions 1.13.6+ cannot be selected under it. No safe Firebase 12.x-only fix identified. npm reports `fixAvailable: {name:"firebase",version:"13.5.1",isSemVerMajor:true}` for all four entries. Latest Firebase 13.5.1 uses Firestore 4.21.0 with gRPC `~1.14.7` and Firestore engine >=24.12.0 (matches this environment). This is a **major** Firebase upgrade, not authorized by current scope, and production compatibility has not been verified. Do not use --force or override the parent range. An explicitly approved controlled major migration, reviewed release notes/Node requirements and isolated regression, or an upstream compatible 12.x backport with verified audits, is required. Do not deploy while high findings remain.

## Complete version changes in lockfile

Lock paths: 295 before → 299 after; 75 version/path changes (69 changed, 5 added, 1 removed, including OS-specific optional packages). Nine production paths and 66 development paths changed. Only direct resolved package version changed is Vite (7.3.0 → 7.3.8), within existing ^7.2.4 declaration. All direct declarations unchanged. Firebase 12.9.0, Firestore 4.11.0, proto-loader 0.7.15, React/DOM 19.2.3, React Redux 9.2.0, Redux Toolkit 2.11.2, @vitejs/plugin-react 5.1.2 and ESLint 9.39.2 unchanged; plugin accepts Vite 7. Rollup 4.54.0 → 4.71.0.

| Lockfile package path | Scope | Before | After |
|---|---|---:|---:|
| `@babel/code-frame` | Development | 7.27.1 | 7.29.17 |
| `@babel/compat-data` | Development | 7.28.5 | 7.29.17 |
| `@babel/core` | Development | 7.28.5 | 7.29.19 |
| `@babel/generator` | Development | 7.28.5 | 7.29.19 |
| `@babel/helper-compilation-targets` | Development | 7.27.2 | 7.29.17 |
| `@babel/helper-globals` | Development | 7.28.0 | 7.29.17 |
| `@babel/helper-module-imports` | Development | 7.27.1 | 7.29.17 |
| `@babel/helper-module-transforms` | Development | 7.28.3 | 7.29.17 |
| `@babel/helper-string-parser` | Development | 7.27.1 | 7.29.17 |
| `@babel/helper-validator-identifier` | Development | 7.28.5 | 7.29.17 |
| `@babel/helper-validator-option` | Development | 7.27.1 | 7.29.17 |
| `@babel/helpers` | Development | 7.28.4 | 7.29.19 |
| `@babel/parser` | Development | 7.28.5 | 7.29.19 |
| `@babel/template` | Development | 7.27.2 | 7.29.17 |
| `@babel/traverse` | Development | 7.28.5 | 7.29.18 |
| `@babel/types` | Development | 7.28.5 | 7.29.18 |
| `@grpc/grpc-js` | Production | 1.9.15 | 1.9.16 |
| `@humanfs/core` | Development | 0.19.1 | 0.19.2 |
| `@humanfs/node` | Development | 0.16.7 | 0.16.8 |
| `@humanfs/types` | Development | — | 0.15.0 |
| `@protobufjs/codegen` | Production | 2.0.4 | 2.0.5 |
| `@protobufjs/eventemitter` | Production | 1.1.0 | 1.1.1 |
| `@protobufjs/fetch` | Production | 1.1.0 | 1.1.1 |
| `@protobufjs/inquire` | Production | 1.1.0 | — |
| `@protobufjs/utf8` | Production | 1.1.0 | 1.1.2 |
| `@rollup/rollup-android-arm-eabi` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-android-arm64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-android-x64` | Development | — | 4.71.0 |
| `@rollup/rollup-darwin-arm64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-darwin-x64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-freebsd-arm64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-freebsd-x64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-arm-gnueabihf` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-arm-musleabihf` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-arm64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-arm64-musl` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-loong64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-loong64-musl` | Development | — | 4.71.0 |
| `@rollup/rollup-linux-ppc64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-ppc64-musl` | Development | — | 4.71.0 |
| `@rollup/rollup-linux-riscv64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-riscv64-musl` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-s390x-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-x64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-linux-x64-musl` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-openbsd-x64` | Development | — | 4.71.0 |
| `@rollup/rollup-openharmony-arm64` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-win32-arm64-msvc` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-win32-ia32-msvc` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-win32-x64-gnu` | Development | 4.54.0 | 4.71.0 |
| `@rollup/rollup-win32-x64-msvc` | Development | 4.54.0 | 4.71.0 |
| `@types/estree` | Development | 1.0.8 | 1.0.11 |
| `ajv` | Development | 6.12.6 | 6.15.0 |
| `baseline-browser-mapping` | Development | 2.9.11 | 2.11.44 |
| `brace-expansion` | Development | 1.1.12 | 1.1.22 |
| `browserslist` | Development | 4.28.1 | 4.29.6 |
| `caniuse-lite` | Development | 1.0.30001762 | 1.0.30001833 |
| `cross-spawn` | Development | 7.0.6 | 7.1.2 |
| `electron-to-chromium` | Development | 1.5.267 | 1.5.507 |
| `flatted` | Development | 3.3.3 | 3.6.1 |
| `js-yaml` | Development | 4.1.1 | 4.3.3 |
| `minimatch` | Development | 3.1.2 | 3.1.5 |
| `nanoid` | Development | 3.3.11 | 3.3.20 |
| `node-releases` | Development | 2.0.27 | 2.0.69 |
| `picomatch` | Development | 4.0.3 | 4.0.7 |
| `postcss` | Development | 8.5.6 | 8.5.35 |
| `protobufjs` | Production | 7.5.4 | 7.6.6 |
| `rollup` | Development | 4.54.0 | 4.71.0 |
| `semver` | Development | 6.3.1 | 6.3.2 |
| `source-map-js` | Development | 1.2.1 | 1.3.0 |
| `update-browserslist-db` | Development | 1.2.3 | 1.4.0 |
| `vite` | Development | 7.3.0 | 7.3.8 |
| `websocket-driver` | Production | 0.7.4 | 0.8.3 |
| `websocket-extensions` | Production | 0.1.4 | 0.3.0 |
| `zod` | Development | 4.2.1 | 4.6.7 |

## Installation and verification

- Post-fix `npm ls --depth=0`, `npm ls vite rollup protobufjs`, `npm ls @grpc/grpc-js @protobufjs/utf8 websocket-driver cross-spawn`, `npm explain @grpc/grpc-js`: all exit 0 on resume. Actual installed Windows package paths compared with lock, zero missing and zero version mismatches. No stale vulnerable versions of the cleared critical package families in audited graph. gRPC remains explicitly documented.
- Original connected `npm ci` in isolated temporary directory was interrupted by auto-review (unrelated Visual Studio telemetry request). Directory contained matching package versions and unchanged lock, but command completion could not be verified. Safer cache-only fresh-directory `npm ci --offline --ignore-scripts --engine-strict --no-fund`: exit 0, **added 249 packages, audited 250 packages in 20s**; `npm ls --depth=0` exit 0, lock SHA-256 unchanged. No audit suppression; offline mode avoids external requests and cannot establish current advisory status. Its printed zero vulnerabilities is not a connected audit result. Normal connected/script-enabled clean installation still requires local acceptance if desired.

## Automated validation (only actual completed results)

| Command / suite | Phase 10A result |
|---|---|
| `npm test` | **488/488 passed**, 0 failures, skips, cancellations; 11.29s |
| `node --test` focused durable recovery, device authority, handover, tournament cache, Phase 8B, version, guide, readiness | **213/213 passed**, already included in 488; 6.57s |
| `npm run test:rules` | **Interrupted, not passed**. Demo project Auth/Firestore startup logged; no test totals. |
| `npm run test:lifecycle` | **Not completed/run** after earlier interrupt. |
| Phase 8B four-device integration | **Not run** after earlier interrupt. |
| Phase 10 readiness integration | **Not run** after earlier interrupt. |
| `npm run build` | Passed; Vite 7.3.8, 160 modules, 7.29s. |
| `npm run verify:production` | Exit 0; local manifest, hashed assets, recovery precache, Hosting cache headers, production environment and no emulator/credential artifacts verified. No production network or deployment. |
| `npm run lint` | Exit 0. |
| Git unstaged/staged diff checks | Both exit 0 after documentation; combined tracked diff check also exit 0. Both documentation files checked for trailing whitespace (zero lines). Existing CRLF advisory only. |
| Distinct Phase 10A automated test cases passed | **488 verified; 21 of previous 509 (18 + 3) not yet verified.** |

Existing tests exercise application scoring/sync, Pull/confirmation, authority/recovery, roles/audio, tournament isolation, cache, standby/Admin optimization, updates, guide and Readiness. Actual isolated emulator integration is still necessary to verify real Auth, security rules, Firestore transactions/listeners, cross-session behavior and operation counts. The prior Phase 10 test results are historical baseline, not Phase 10A successes. Auto-review rejected the previous emulator run after an unexpected Visual Studio telemetry endpoint request despite local-only demo configuration; no authorization to send unrelated project/environment metadata to that endpoint and no attempt to evade the restriction. No browser/device testing requested.

## Production bundle and Firestore operation impact

| Asset | Phase 10 before (recorded report) | Phase 10A after |
|---|---:|---:|
| JS uncompressed | 853.31 kB | 853.31 kB |
| JS gzip | 266.50 kB | 266.50 kB |
| CSS uncompressed | 44.40 kB | 44.40 kB |
| CSS gzip | 9.75 kB | 9.75 kB |

No size change at reported precision; existing >500 kB chunk advisory remains; no unrelated code splitting. No application or rules/source changes, Firebase library top-level version unchanged; no new reads, writes, listeners, polling or heartbeat paths introduced in app code. Existing tests verify optimization policies and subscription counts in controlled mocks. Actual Firestore callback/write count comparison after dependency remediation is **unverified** until complete emulator lifecycle, modes and readiness tests run. Prior Phase 10 lifecycle metrics (22 matches/754 rallies/845 live write calls/848 public snapshots) and four-device metrics (0 ordinary standby delivery, 0 rally-window Admin/Standby reads, starts/stops 9/9) are comparison targets only. No production Firestore access or modification.

## Local CMD handoff for remaining suites

Run in Windows CMD, not a connected production project. Check Firebase CLI on PATH, configured Java 21 and available local emulator files. The npm scripts and explicit commands use `firebase.test.json` and the demo project, emulator ports 19099/18080. No deploying. Test-generated Phase 8B metrics may replace `docs/phase8-metrics/phase8b-modes.json`; retain the newly generated measurements separately and preserve historical file contents. Do not rerun the ordinary audit fix or install another dependency version simply to run tests.

```cmd
cd /d D:\BadminTonScoreBoardWeb\Github\badminton-scoreboard-web
npm run test:rules
npm run test:lifecycle
firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase8b-optimization.spec.mjs"
firebase emulators:exec --config firebase.test.json --only auth,firestore --project demo-badminton-security-tests "node --test security-tests/phase10-readiness.spec.mjs"
git status --short
git diff --check
git diff --cached --check
```

If connected reproducibility confirmation is desired after the above and no development server is using node_modules: run `npm ci` in a separate directory containing identical package.json and package-lock.json, not in the running app directory. Then check `npm audit --omit=dev` and `npm audit` from the app root; expect dependency blockers until approved remediation. Share complete command exit statuses, test totals and measured operation logs. User previously authorized official registry and local isolated validation only, not unrelated external telemetry; no extra authorization is requested to disclose unknown payloads.

## Changed files and unresolved blockers

- `package-lock.json` — controlled compatible dependency updates; package.json unchanged.
- `docs/phase10a-dependency-security-progress.md` and this report (no application code, Firestore rules, Firebase Hosting settings or phase 32-team defect changes).
- **Security release blocker unresolved**: current 4 high package entries from two gRPC advisories, major Firebase migration approval/upstream fix required. **Regression release blocker unresolved**: 18 rules and three integration runs not yet verified on the updated graph; manual acceptance still deferred. No browser automation, production Firebase changes, deployment, commit, push, Blaze, new features, Phase 10B or Phase 11.


## Phase 10A follow-up — production vulnerability exposure assessment

### Scope and verified baseline

Current candidate: Firebase 12.9.0, Firestore 4.11.0, gRPC 1.9.16, Vite 7.3.8. Git HEAD remained `cbd74a4`; existing staged dependency fix preserved. Package manifest SHA-256 `a1dc25ad357ee80de9f6f40bbaea372eba1c0a1a85a4fbc08cd90921e70733fc` and lock SHA-256 `dbb93d62c4e945c389d1fd7057faef41013a477ddc5b3f2e4439d66acaf8716b` match the previous remediation. No source, rules, dependencies, hosting configuration, remote Firebase, browser automation, or deployment changes. Inspected the existing local production Hosting candidate, **not a live deployed site**. No external endpoint probing or exploit testing.

### 1. Actual bundle and module graph (not only npm audit or npm ls)

Ran Vite 7.3.8's programmatic `build({mode:"production", build:{write:false}, plugins:[evidence plugin]})` against the actual `vite.config.js` and installed dependency graph. The read-only Rollup `generateBundle` hook enumerated `this.getModuleIds()` / `this.getModuleInfo(id)` (imports, inclusion, external status) and every emitted chunk's `modules` (rendered and original module contribution). No application config/source changes; `write:false` leaves the existing `dist` untouched. A machine-readable inventory of **all** module IDs, imports and chunk memberships, hashes and static markers is saved in `docs/phase10a-browser-bundle-evidence.json` (paths normalized relative to repository). This is materially stronger than searching for strings in minified JavaScript, which can be renamed/removed. Vite reports 160 transformed modules, 160 graph IDs, 157 included IDs, 156 emitted module entries, one JS entry chunk, no external modules, no separate chunk imports or dynamic imports.

| Evidence | Result |
|---|---|
| Existing local production JS | `dist/assets/index-vgz6K5c0.js`, 853,309 bytes |
| Existing JS SHA-256 | `c87d7b4faec1c53b5f2720f93e219a7b8f847a95355e64e1e98ed0f9551b20c1` |
| Instrumented in-memory JS | `assets/index-BSwNBWXF.js`, 853,309 bytes |
| In-memory JS SHA-256 | `f151287e653988159a91b53ac9b8ea72604a5e4dd0a236b56e582781f42c5fca` |
| Comparison | Replaced only generated buildId, builtAt and commit strings with canonical placeholders in both bundles, then compared full strings. **Exactly equal**. Both normalized SHA-256: `64625893edadcfc574ee67a071a740582cb758c2bd93604e8e6022250c555d79`. Thus graph result applies to the existing candidate, not just a different test build. |
| `@grpc/grpc-js`, `@grpc/proto-loader`, `protobufjs`, `@protobufjs/*`, Firestore Node entry modules | **0** in entire graph and emitted chunks |
| `@firebase/firestore-compat` | **0** in graph; application uses modular SDK |
| Static corroboration in existing and instrumented JS | `createWebChannelTransport`, `WebChannelConnection`, `XMLHttpRequest`, `batchGet`, `google.firestore.v1.Firestore` present. `@grpc/grpc-js`, `@grpc/proto-loader`, `protobufjs`, `getAuthContext`, `requireClientCertificate`, `ServerCredentials`, `bindAsync` absent. Static markers alone are not proof; graph and normalized byte equality are primary. |

Actual Rollup module contributions (pre-final-minification module lengths, not final bundle byte allocations):

| Resolved source module | Rendered length |
|---|---:|
| `node_modules/@firebase/firestore/dist/index.esm.js` | 46,486 |
| `node_modules/@firebase/firestore/dist/common-3cb50c20.esm.js` | 595,893 |
| `node_modules/@firebase/webchannel-wrapper/dist/webchannel-blob/esm/webchannel_blob_es2018.js` | 41,012 |
| `node_modules/@firebase/webchannel-wrapper/dist/bloom-blob/esm/bloom_blob_es2018.js` | 11,451 |

### 2. Browser transport vs Node transport

- `src/main.jsx` renders the SPA; `src/firebase/firebase.js:3-15` calls modular `initializeApp` and `getFirestore`, and its emulator flag requires `import.meta.env.DEV`. `src/firebase/auth.js:1-5` uses modular browser Firebase Auth. `src/App.jsx`, `src/pages/ScoreboardScreen.jsx`, `src/pages/ProjectorView.jsx`, and `src/firebase/liveStateWriter.js` use Firestore SDK reads, listeners and transactions, not a custom gRPC API. `git grep` found no compat SDK imports or gRPC server/service implementation in application source. No raw gRPC or SSR import from the browser app.
- Installed `node_modules/firebase/package.json` export `./firestore` selects `firestore/dist/esm/index.esm.js` for browser and `firestore/dist/index.mjs` for Node ESM. `node_modules/@firebase/firestore/package.json` `exports["."]` selects `dist/index.esm.js` (browser) versus `dist/index.node.mjs` (Node ESM). It still declares `@grpc/grpc-js: ~1.9.0` and `@grpc/proto-loader: ^0.7.8` in package-level dependency metadata regardless of runtime target. npm audit classifies these as installed production dependencies, not runtime reachability.
- Graph resolved `firebase/firestore/dist/esm/index.esm.js` → `@firebase/firestore/dist/index.esm.js` → `@firebase/firestore/dist/common-3cb50c20.esm.js` → `@firebase/webchannel-wrapper` browser blob. Installed browser common module lines 14329, 14477–14550, 14687–14713 implement REST connection, XHR transport and WebChannel stream URL ending in `/channel` using raw JSON. The presence of API service name `google.firestore.v1.Firestore` is not evidence of a Node gRPC transport; browser stream names are built dynamically, so absence of literal `Listen/channel` and `Write/channel` strings is expected and irrelevant. HTTP/HTTPS/WebChannel (including possible HTTP long-polling) is the transport used by this build. Official [FirestoreSettings reference](https://firebase.google.com/docs/reference/js/firestore.firestoresettings) identifies WebChannel as browser transport and gRPC flow-control settings as Node-only.
- Actual `import.meta.resolve("firebase/firestore")` in Node selected `node_modules/firebase/firestore/dist/index.mjs`; `import.meta.resolve("@firebase/firestore")` selected `dist/index.node.mjs`; resolving gRPC selected `node_modules/@grpc/grpc-js/build/src/index.js`. That Firestore Node entry imports gRPC and proto-loader; `common-270e6a50.node.mjs:7-8,19581-19603,23074` imports them and constructs a **client stub** using `grpc.credentials.createSsl()` or `createInsecure()`. Not a server. The retried emulator log actually emitted `Firestore (12.9.0): GrpcConnection RPC 'Write' ...` while testing expected rule denials, corroborating Node client runtime. Security spec files import the Node SDK and explicitly connect to loopback demo emulators. Node scripts/tests may load the vulnerable library, but being the client does not meet either remaining server-specific advisory prerequisite.
- Locally installed library is not removed or ignored. Vite serves frontend in development; no evidence it runs a gRPC application server. Build tooling/regression tests may exercise Node-side SDK modules (actual Node emulator clients confirmed). Not every dependency is used and no claims about unrelated tools or other system-installed applications.

### 3. Hosting and backend surface

`firebase.json` configures `hosting.public: "dist"`, excludes `**/node_modules/**`, rewrites `**` to `/index.html`, and declares only Firestore rules and emulator settings. There is no Functions, Cloud Run, API or SSR rewrite. Root `package.json` contains only frontend runtime and dev tooling, no server start entry; tracked repository search for server/backend/functions project directories, server bootstrap, `createServer`, `bindAsync`, `ServerCredentials`, `firebase-admin`, `onRequest`, `onCall` and Express server yielded no app backend. `dist` contains only `index.html`, hashed JS/CSS, `version.json`, `vite.svg` and `recovery-sw.js` (no `node_modules`, Node executables, server assets or server package manifests). `offlineShellPlugin.mjs` generates an allowlisted static service worker; `src/main.jsx` registers it in production. Browser scripts communicate with Firebase-managed services; not a user-operated Node/gRPC server. According to [Firebase Hosting documentation](https://firebase.google.com/docs/hosting/), static SPA files are served by CDN and dynamic services need separate integration. Thus this configured Hosting deployment serves no vulnerable gRPC Node runtime. This does **not** prove there are no other cloud workloads, custom proxies, external backends or independently deployed Functions/Cloud Run in the account; no production account or Hosting endpoint has been contacted. Confirm current hosting target and absence of separately configured dynamic routes/services before a release exception. Local candidate findings do not assert the currently deployed bytes match.

### 4. Individually assessed four high package entries and two advisory mechanisms

Both actual connected after-audit JSON reports from the prior remediation are still applicable to the **same lock SHA-256**; four high entries (zero critical/moderate/low), no fresh connected audit was requested by this exposure task. Each audit explicitly contains the following `via` chain:

| Package-level high entry | Current installed version | Underlying cause | Production browser exposure / non-browser exposure |
|---|---|---|---|
| `@grpc/grpc-js` | 1.9.16 | Direct GHSA-m9gg-hp2v-232j (high), GHSA-f596-whhp-79r4 (low) | Not in browser graph; Node SDK client can load it. Server prerequisites not observed. |
| `@firebase/firestore` | 4.11.0 | via `@grpc/grpc-js` | Firestore browser ESM is in bundle but gRPC implementation is not. Node ESM uses gRPC client. No new independent advisory. |
| `@firebase/firestore-compat` | 0.4.5 | via `@firebase/firestore` | Not in production graph; installed by Firebase aggregate dependency. No application compat imports or server use found. No new independent advisory. |
| `firebase` | 12.9.0 | via `@firebase/firestore`, `@firebase/firestore-compat` | Browser modular aggregate entry resolves browser modules. Node imports can transitively load gRPC; no gRPC server. No new independent advisory. |

There are **not four separate high CVEs**. One high and one low mechanism propagate npm's package severity to three other packages. Do not down-classify the connected audit or suppress it. Specific advisories reviewed using maintainer and GitHub reviewed records:

| Underlying advisory | Exploitation prerequisites and impact | Applicability |
|---|---|---|
| [GHSA-m9gg-hp2v-232j / CVE-2026-101916](https://github.com/advisories/GHSA-m9gg-hp2v-232j) — high, CVSS 7.4 | A reachable Node gRPC server must have client certificate verification optional (`requireClientCertificate=false`) and use `getAuthContext()` for authorization; particular gRPC xDS/RBAC setups may do this. Untrusted certs may then be treated as authenticated, compromising integrity/confidentiality. [Maintainer advisory](https://github.com/grpc/grpc-node/security/advisories/GHSA-m9gg-hp2v-232j). Patched 1.13.6 / 1.14.5. | No server, server credentials, auth-context authorization or xDS in app graph/source, so no identified browser exposure and prerequisites absent from reviewed Node client/tests. Firebase Auth + Firestore rules are unrelated to this gRPC server certificate mechanism. |
| [GHSA-f596-whhp-79r4 / CVE-2026-101915](https://github.com/advisories/GHSA-f596-whhp-79r4) — low, CVSS 3.7 | A reachable server running the library has a crashing method handler whose error text contains sensitive information; response can disclose that text to a remote client. [Maintainer advisory](https://github.com/grpc/grpc-node/security/advisories/GHSA-f596-whhp-79r4). Reviewed database lists patched 1.13.6 / 1.14.5; maintainer lists 1.13.7 / 1.14.6. Prefer verifying the more conservative maintainer versions or later and actual connected audit when migrating. Both agree installed 1.9.16 is affected. | No locally implemented gRPC server method handlers, so no identified browser exposure. Emulator is a separately provided Java Firestore service (cached Firestore Emulator JAR), plus local Auth emulator; SDK uses Node **client**. No app handler capable of the disclosed-error behavior. |

### 5. Risk distinction, decision and temporary mitigations

| Environment | Exposure to these two vulnerabilities |
|---|---|
| Static browser/Hosting candidate | Verified library absent in complete module graph; no identified reachable vulnerable code for these advisories. Other browser/Firebase vulnerabilities not ruled out. |
| App-owned backend | None found in tracked app/config; two server preconditions absent. Confirm deployment account topology separately. |
| Local development/build | Vulnerable package installed; Node-side modules may load it. No observed gRPC server; additional local tools, plugins or future server code could change exposure. |
| Isolated Auth/Firestore emulator | Node SDK client confirmed via gRPC log; emulator host `127.0.0.1:19099/18080`, synthetic demo project. Server-specific requirements not observed in app; avoid exposing emulator ports. Test run incomplete, so operational validation is pending. |

**Recommendation: migration recommended but temporarily deferrable with documented risks.** Target a time-limited exception through the planned January 1–2, 2027 tournaments, reassess promptly afterwards (recommended no later than 9 January 2027, subject to actual tournament dates). This recommendation concerns demonstrated limited exposure to the **specific remaining advisories** and weighs major SDK regression risk immediately before events; it is not a general security assurance, remediation completion, or authority to deploy. Retaining Firebase 12.9.0 for the unchanged static candidate is defensible if all remaining checks pass and the owner explicitly accepts the documented audit exception. A strict zero-high security policy would still block release. Do not waive genuine unresolved browser-app vulnerabilities or deploy if regression checks fail.

Temporary controls (no code changes made): freeze exact manifest/lock and verified Hosting artifact; do not introduce SSR/Cloud Functions/Cloud Run/gRPC services, and never upload node_modules. Keep Vite development/preview and Auth/Firestore Emulator loopback-only, not public/LAN-accessible/port-forwarded; do not expose debug logs or credentials. Do not use production accounts/data in test env. Preserve approved authentication, Firebase rules, device authority, mandatory Pull, recovery and offline safeguards. Recheck current official advisory data and both connected npm audits shortly before any release; differences require fresh assessment. Confirm destination Hosting is static and no other Node/gRPC-backed workload serves the app. Run and pass all remaining emulator suites, readiness and physical/manual rehearsal; never treat prior phase results as fresh validation. Require explicit release/risk-exception approval with expiry and migration follow-up. If any production Node/gRPC server is introduced, bundle graph changes materially, an advisory becomes applicable to browser/client, or new critical/high risk appears, reconsider before deployment. Resume controlled Firebase major migration promptly after tournaments, with release-note review, Node compatibility, verified new gRPC version, fresh builds and full integration and authority/recovery validation. No advisory suppression or dependency override.

### 6. Latest regression attempts and execution limitations

- `npm test` rerun on unchanged graph: **488/488 passed**, zero failures, skips, or cancellations, 13.01 seconds, exit 0; preserves all previous application tests. Production in-memory build: 160 modules, success in 3.78 seconds; existing artifact byte-match evidence above. No change to build settings or application sources. Prior offline clean install, build, verifier and lint passes remain valid for unchanged dependency/source state. No browser automation.
- `npm run test:rules` retry with a fresh temporary Firebase CLI config `usage:false`, `CI=true`, no update notifier, demo project and explicit `127.0.0.1:18080` / `127.0.0.1:19099`; inspected installed CLI configstore and usage guard, and existing cached emulator JAR. Actual tests started and logged 16 individual passes out of 18 declared test cases (five device bootstrap, ten Firestore-rule cases, one account-directory case), with expected `PERMISSION_DENIED` in negative checks. Log did not reach final test summary/exit. The remaining two cases (`real Auth registration, verified onboarding, atomic approval, secure device registration, role changes and revocation`; `active Primary revocation requires handover, and restored Referee requires a fresh assignment`) did not report a pass. Auto-review terminated the run for unrelated Visual Studio telemetry egress despite explicit opt-out. Unknown payload and unrelated third-party destination not authorized; do not retry via indirect workarounds. No production access. The full rules suite is **incomplete**, not failed on a confirmed app assertion and not passed. No final suite total or cleanup conclusion can be claimed.
- Lifecycle integration, Phase 8B four-device integration and Phase 10 readiness integration were **not executed** in this follow-up due to the persistent auto-review blocker. 488 fully completed app tests + 16 individual security passes observed (504 individual passes, no claim of complete 504-test suite; **not 509 fully validated**). Prior 213 focused results overlap application tests. Actual Firestore quota/write/callback findings from the three integrations remain pending. Use exact local CMD handoff commands in original section; run full rules suite again for valid final summary. No need to upgrade or repeat installation. User should run locally rather than approve unknown telemetry disclosure. No additional application/hosting/security changes, no real Firebase data, deployments or commits/pushes.

### 7. Evidence files and authority

- `docs/phase10a-browser-bundle-evidence.json` — full Vite/Rollup graph/chunk/module inventory, static markers, production JS sizes and digest reconciliation. Derived from actual installed dependencies and existing build, not a synthetic module list. `docs/phase10a-dependency-security-progress.md` updated with current status. Original audit remains four high. Prior unconditional security release blocker wording is retained as history; latest decision is conditional deferral/risk exception only, not approval or zero reported vulnerabilities.
- Sources: the installed package metadata, exact browser/Node module files and application/Hosting config cited above, connected npm audit JSON from unchanged lock (original Phase 10A), local build evidence and test logs, official Firebase Hosting and Firestore API docs, GitHub advisory database and upstream grpc-node maintainer advisory records. No production scanning.

## Tournament-window temporary security exception — owner decision (15 December 2026)
The application owner explicitly accepts the documented Phase 10A temporary exception for the four remaining high-severity gRPC-related **package audit entries** (two underlying server-side advisories), conditional on successful final release checks. Retain Firebase 12.9.0 and the compatible remediated dependency tree for the January 2027 tournaments. `package.json` and `package-lock.json` remain unchanged. The exception is based on the verified local production browser bundle excluding gRPC and using WebChannel and the reviewed static Hosting architecture lacking a public Node/gRPC backend. It does not clear or suppress the audit findings, attest to the current live cloud inventory, or approve deployment. Target **9 January 2027** for reviewing and performing the deferred Firebase migration. Reassess immediately if relevant new advisories emerge, dependency tree changes, Node.js backend is introduced, or the verified deployment architecture/bundle changes materially. Before production release require fresh connected `npm audit --omit=dev` and `npm audit`, confirmation production Hosting remains static and no independently deployed backend exposes affected functionality, completion of all remaining automated emulator/security/integration and manual acceptance tests, and review of any new findings. No deployment or migration in Phase 10B. The last connected audit remains 4 high, 0 critical/moderate/low; no claim of zero total vulnerabilities.

### Phase 10B final bundle recheck (15 December 2026)
The tournament-only code change was rechecked against the final local production artifact. Vite 161 module graph, 157 emitted modules, no external modules, no gRPC/protobuf Node or compat implementation and both Firebase browser WebChannel modules present. In-memory rendered JS equals existing `dist/assets/index-sslxwVAT.js` after normalizing generated build identity only; normalized SHA-256 `413ba52d8a64260462bb9383ff247108b5049d5b974d57e63d6ee202c090653f`. Manifest/lock hashes unchanged; owner exception conclusions still apply to this candidate. This is not a connected audit or a production topology confirmation. Phase 10B report records 501 passing application cases, pending 18 security + three integrations and manual acceptance.
