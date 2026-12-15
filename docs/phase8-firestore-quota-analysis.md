# Phase 8 — Firestore quota and bandwidth analysis

Generated from completed emulator checkpoints by `node security-tests/phase8-quota.mjs`. This is a **planning estimate**, not actual billing, production usage or measured HTTP/WSS byte counts. No production reads were made. Missing/incomplete scenario pairs: none.

## Free tier and calendar

Official [Firestore quotas](https://firebase.google.com/docs/firestore/quotas): 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day, 1 GiB stored, 10 GiB outbound/month for the eligible free database. [Billing](https://firebase.google.com/docs/firestore/pricing) explains listener deliveries/reconnects and dependent security-rule reads; [storage size](https://firebase.google.com/docs/firestore/storage-size) explains field/document/index sizes. Daily quotas reset around midnight Pacific (Jan 2, 2027: approximately **13:30 IST**, PST). Assumed Outdoor Jan 1 18:00–Jan 2 02:00 IST (8h) and Semi-indoor Jan 2 18:00–23:00 IST (5h), on separate quota days; combined-day and extended 12h/8h sensitivity below. Verify actual event times and console quota usage before play. Outbound is monthly, not reset between events.

## Model and limitations

- 1, 5, 10, 20 simultaneous clients; 40% rounded up private (at least one), remaining public; one Admin, two at 10/20. Each gets one live listener. Additional Admin devices/account dataset, teams/matches/results reads are estimated with setup allowances; actual screen routes may differ.
- Raw SDK direct/query/transaction/delivery counts come from the isolated harness. Empty queries counted as at least one; rejected reads, query index-entry charges, rule evaluations and transport bytes cannot be inferred exactly from the emulator. Approved account REST fixture seeds not counted as SDK writes.
- Pace forecast uses max(actual live writes, scoring events + 9 transitions/match + 15), not accelerated burst counts. Each paired write = 2 documents; two transaction gets and up to two separate rule-dependent account reads plus conservative eight distinct rule-dependent read allowance per scoring commit. Listener charge modeled as delivery plus one dependent account read per client. Rule access caching can lower charges. Security-dependent reads are estimated, never presented as measured.
- Other SDK reads ×2; other writes/deletes ×5 rule-read allowance; per device setup and Admin list allowances. 90s heartbeat only in live Primary/Active with granted tab; conservatively assume both eligible all match day. One write per heartbeat, with rule read and own/Admin delivery allowances. Add 10% reads for reconnection/retries. Writes exclude failed attempts; daily writes include 2/device setup. No new runtime polling or heartbeat.
- Outbound estimated from measured private/public document payload sums at paced events (including prior private read per transaction), other read/query sizes, setup/heartbeat allowance; 5% metadata, 20% serialization/protocol proxy and 10% reconnect margin. Not physical wire measurement; TLS framing is not necessarily billed. Inbound is estimated separately and excluded from outbound quota. Index overhead unknown; storage uses retained results/summaries/teams/device metadata and 2–4× illustrative index multiplier. Default indexing of large arrays/maps can affect storage; no production index state inspected and no index changes made.
- Daily reserve 2,500 reads, 1,000 writes, 100 deletes; monthly outbound reserve 1.00 GiB; existing storage reserve 0.10 GiB. Change via PHASE8_PRIOR_READS, PHASE8_PRIOR_WRITES, PHASE8_PRIOR_DELETES, PHASE8_PRIOR_OUTBOUND_GIB, PHASE8_PRIOR_STORAGE_GIB. Daily risk: <70% HEADROOM, 70–<100% CAUTION, ≥100% EXCEEDS (with reserves). These are assumptions, not guarantees.

## Expected daily operations and monthly payloads

Numbers exclude reserve, which is included in risk. O/S = Outdoor/Semi-indoor. Combined risk assumes same Pacific quota day.

| Workload | Devices | O reads / writes / deletes | S reads / writes / deletes | O / S risk | Combined reads / writes / deletes | Combined risk | O/S outbound MiB | Combined inbound MiB | Monthly outbound incl. reserve |
|---|---:|---:|---:|---|---:|---|---:|---:|---:|
| normal15 | 1 | 17,022 / 2,212 / 2 | 8,428 / 1,117 / 2 | HEADROOM / HEADROOM | 25,450 / 3,329 / 4 | HEADROOM | 72.3 / 35.0 | 49.7 | 11.0% |
| normal15 | 5 | 27,116 / 2,540 / 2 | 13,655 / 1,325 / 2 | HEADROOM / HEADROOM | 40,771 / 3,865 / 4 | CAUTION | 113.2 / 55.3 | 50.3 | 11.6% |
| normal15 | 10 | 38,962 / 2,550 / 2 | 19,716 / 1,335 / 2 | CAUTION / HEADROOM | 58,678 / 3,885 / 4 | EXCEEDS | 188.1 / 92.3 | 50.3 | 12.7% |
| normal15 | 20 | 59,819 / 2,570 / 2 | 30,056 / 1,355 / 2 | EXCEEDS / HEADROOM | 89,875 / 3,925 / 4 | EXCEEDS | 336.3 / 165.2 | 50.3 | 14.9% |
| max15 | 1 | 33,885 / 4,402 / 2 | 16,223 / 2,130 / 2 | CAUTION / HEADROOM | 50,108 / 6,532 / 4 | EXCEEDS | 360.1 / 169.0 | 243.6 | 15.2% |
| max15 | 5 | 53,615 / 4,730 / 2 | 25,895 / 2,338 / 2 | EXCEEDS / HEADROOM | 79,510 / 7,068 / 4 | EXCEEDS | 550.7 / 259.3 | 244.2 | 17.9% |
| max15 | 10 | 77,506 / 4,740 / 2 | 37,510 / 2,348 / 2 | EXCEEDS / CAUTION | 115,016 / 7,088 / 4 | EXCEEDS | 917.5 / 432.8 | 244.2 | 23.2% |
| max15 | 20 | 122,453 / 4,760 / 2 | 58,961 / 2,368 / 2 | EXCEEDS / EXCEEDS | 181,414 / 7,128 / 4 | EXCEEDS | 1649.6 / 778.9 | 244.2 | 33.7% |
| normal21 | 1 | 21,180 / 2,752 / 2 | 10,479 / 1,384 / 2 | HEADROOM / HEADROOM | 31,659 / 4,136 / 4 | HEADROOM | 124.0 / 60.7 | 85.2 | 11.8% |
| normal21 | 5 | 33,649 / 3,080 / 2 | 16,868 / 1,592 / 2 | CAUTION / HEADROOM | 50,517 / 4,672 / 4 | EXCEEDS | 192.0 / 94.6 | 85.8 | 12.8% |
| normal21 | 10 | 48,467 / 3,090 / 2 | 24,381 / 1,602 / 2 | EXCEEDS / HEADROOM | 72,848 / 4,692 / 4 | EXCEEDS | 319.1 / 157.7 | 85.8 | 14.7% |
| normal21 | 20 | 75,262 / 3,110 / 2 | 37,625 / 1,622 / 2 | EXCEEDS / CAUTION | 112,887 / 4,732 / 4 | EXCEEDS | 571.8 / 283.1 | 85.8 | 18.3% |
| max21 | 1 | 46,359 / 6,022 / 2 | 22,044 / 2,886 / 2 | CAUTION / HEADROOM | 68,403 / 8,908 / 4 | EXCEEDS | 714.8 / 334.8 | 481.5 | 20.3% |
| max21 | 5 | 73,216 / 6,350 / 2 | 35,042 / 3,094 / 2 | EXCEEDS / CAUTION | 108,258 / 9,444 / 4 | EXCEEDS | 1086.6 / 510.1 | 482.1 | 25.6% |
| max21 | 10 | 106,019 / 6,360 / 2 | 50,816 / 3,104 / 2 | EXCEEDS / EXCEEDS | 156,835 / 9,464 / 4 | EXCEEDS | 1810.6 / 851.1 | 482.1 | 36.0% |
| max21 | 20 | 168,784 / 6,380 / 2 | 80,582 / 3,124 / 2 | EXCEEDS / EXCEEDS | 249,366 / 9,504 / 4 | EXCEEDS | 3257.0 / 1532.2 | 482.1 | 56.8% |

## Extended event sensitivity and storage

| Workload | Devices | 12h/8h combined reads | Writes | Daily utilization with reserve | Retained payload MiB | Estimated indexed storage 2–4× MiB | Storage utilization at 4× incl. reserve |
|---|---:|---:|---:|---:|---:|---:|---:|
| normal15 | 1 | 26,990 | 3,609 | 59.0% | 0.5 | 1.1–2.1 | 10.2% |
| normal15 | 5 | 43,851 | 4,425 | 92.7% | 0.6 | 1.1–2.2 | 10.2% |
| normal15 | 10 | 62,990 | 4,445 | 131.0% | 0.6 | 1.1–2.3 | 10.2% |
| normal15 | 20 | 94,187 | 4,485 | 193.4% | 0.6 | 1.2–2.4 | 10.2% |
| max15 | 1 | 51,648 | 6,812 | 108.3% | 1.2 | 2.3–4.6 | 10.5% |
| max15 | 5 | 82,590 | 7,628 | 170.2% | 1.2 | 2.3–4.7 | 10.5% |
| max15 | 10 | 119,328 | 7,648 | 243.7% | 1.2 | 2.4–4.8 | 10.5% |
| max15 | 20 | 185,726 | 7,688 | 376.5% | 1.2 | 2.5–4.9 | 10.5% |
| normal21 | 1 | 33,199 | 4,416 | 71.4% | 0.7 | 1.4–2.8 | 10.3% |
| normal21 | 5 | 53,597 | 5,232 | 112.2% | 0.7 | 1.4–2.8 | 10.3% |
| normal21 | 10 | 77,160 | 5,252 | 159.3% | 0.7 | 1.5–2.9 | 10.3% |
| normal21 | 20 | 117,199 | 5,292 | 239.4% | 0.8 | 1.5–3.1 | 10.3% |
| max21 | 1 | 69,944 | 9,188 | 144.9% | 1.6 | 3.2–6.4 | 10.6% |
| max21 | 5 | 111,338 | 10,004 | 227.7% | 1.6 | 3.3–6.5 | 10.6% |
| max21 | 10 | 161,147 | 10,024 | 327.3% | 1.6 | 3.3–6.6 | 10.6% |
| max21 | 20 | 253,678 | 10,064 | 512.4% | 1.7 | 3.4–6.7 | 10.7% |

## Operating guidance

Benchmark populations are load-test sizes, not safe production allowances. Under the assumptions above, the recommended planning ceiling and hard-limit sensitivity by population on separate quota days are:
- normal15: 7 at <70% planning utilization; 14 below modeled hard limits, including reserves (interpolated integer populations, not additional measured load tests). A 3-device core gives 25,449 Outdoor and 14,091 Semi-indoor modeled reads including reserve (HEADROOM/HEADROOM).
- max15: no population at <70% planning utilization; 3 below modeled hard limits, including reserves (interpolated integer populations, not additional measured load tests). A 3-device core gives 47,130 Outdoor and 24,109 Semi-indoor modeled reads including reserve (CAUTION/HEADROOM).
- normal21: 4 at <70% planning utilization; 9 below modeled hard limits, including reserves (interpolated integer populations, not additional measured load tests). A 3-device core gives 30,795 Outdoor and 16,724 Semi-indoor modeled reads including reserve (HEADROOM/HEADROOM).
- max21: no population at <70% planning utilization; 1 below modeled hard limits, including reserves (interpolated integer populations, not additional measured load tests). A 3-device core gives 63,168 Outdoor and 31,593 Semi-indoor modeled reads including reserve (EXCEEDS/HEADROOM).

Start with one Primary, one necessary Admin/Referee device and only necessary Projectors/Viewers. Treat additional devices, reconnects, 21-point overrides and unexpectedly long matches as budget-consuming. Check actual usage in Firebase Console before the event and between rounds; avoid duplicate tabs, leave historical screens when not in use, and do not enable extra heartbeat or polling. If usage approaches quota, reduce concurrent nonessential displays; retain scoring authority and recovery safeguards. Do not assume paid capacity or upgrade automatically.

## Phase 8B — actual four-device validation and roster-specific estimates

The Phase 8 baseline above uses a different generic mix. Phase 8B assumes **one Primary Referee Scoreboard, one Admin Panel, one Projector Display, and zero/one/two passive Standby Referees for 3/4/5 devices**. A fifth Active Referee instead of Standby adds one private watch and up to 40 heartbeat writes/hour while live. All counts below concern isolated emulator SDK calls or offline estimates, not billed production usage. No public watch substituted for the removed private watches.

### SDK measurements (not billing)

| Workload / teams | Prior SDK direct + query + transaction reads | Prior deliveries (private/public) | Optimized SDK direct + query + transaction reads | Optimized private/public changed deliveries | Admin one-shot gets | Standby confirmed callbacks | Paired live writes prior / optimized | SDK estimated observed payload prior / optimized MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| normal15 / 16 | 33 + 215 + 1758 | 0/826 | 65 + 215 + 1760 | 826/826 | 32 | 0 | 826/826 | 27.3/50.3 |
| normal15 / 8 | 19 + 55 + 843 | 0/394 | 35 + 55 + 843 | 394/394 | 16 | 0 | 394/394 | 12.7/23.8 |
| max15 / 16 | 33 + 215 + 718 | 0/306 | 65 + 215 + 720 | 306/306 | 32 | 0 | 306/306 | 27.0/48.0 |

The baseline stress runner used two SDK clients (and no private Primary listener); the new runner uses four independent authenticated clients, the application's real subscription gate, real Admin one-shot verifier, shared Phase 7 cache adapter, and common account/device/pointer/config watches. Therefore total SDK reads/payload are **not** an apples-to-apples savings measurement. For the same four-device roster, counterfactual existing = add one changed full delivery per private publication to Standby and Admin; Standby-only = remove just Standby, Admin-only = remove just Admin and add the measured on-demand gets; combined = observed two live consumers. Confirmed callbacks can include metadata; changed-delivery counts deduplicate fingerprints. The modes test separately verified 6 paced updates = 6 private and 6 public changed deliveries, no Admin or ordinary Standby reads, two handovers, offline recovery and cleanup. Admin device/user collection and heartbeat overhead are sourced from runtime implementation and modeled, not replayed throughout accelerated tournament stress. Max semi-indoor uses original Phase 8 checkpoint if not rerun in Phase 8B.

| Same four-device roster / measured publication pace (live deliveries + Admin one-shot reads only) | Existing counterfactual | Standby-only counterfactual | Admin-only counterfactual | Both observed | Direct-read saving vs existing |
|---|---:|---:|---:|---:|---:|
| normal15 / 16 | 3304 | 2478 | 2510 | 1684 | 1620 |
| normal15 / 8 | 1576 | 1182 | 1198 | 804 | 772 |
| max15 / 16 | 1224 | 918 | 950 | 644 | 580 |

These same-pace counterfactuals hold non-live operations, transaction reads, rules and writes fixed; no separate pre-optimization four-client run was performed.

### Production planning model (conservative paced commits)

Daily read totals include 2,500 prior-use reserve and 10% reconnect/retry allowance. Admin on-demand allowance = 2 per match + 12 for opening/tab changes, status refresh, audio/management and other verification (greater than observed 2 per match + 2). Each counted with one possible dependent rule read, even on absence. Writer uses 2 transaction reads + conservatively 10 rule-dependent reads per accepted paired commit; each watcher is 1 delivery + 1 possible dependent account read. Other SDK reads x2, other writes/deletes x5, population setup allowance as Phase 8A; baseline initial mandatory Pull and confirmation already included in other reads. No new polling or heartbeat; one eligible Primary at most 320/200 writes in 8h/5h and modeled 5 reads each (own + Admin delivery, write and delivery rule checks). Additional handover overhead not hidden: each handover adds at most n+4 assignment transaction gets, 2 authority-init gets, 2 fresh Pull gets, 2 confirmation gets (n+10 direct), about five committed document writes (two authority docs, two device updates, confirmation), plus dependent rules, listener deliveries and reconnect; two handovers budget roughly 2×[(n+10)×2+5×5+2×watchers] reads before 10% margin, plus up to ten writes. Temporary recovery exception or Active/Projector screens add live deliveries while active. This allowance is separate from the table to keep Phase 8A comparable.

| Workload / teams | Devices | Implementation | Live watches | Est. reads incl reserve | Read headroom | Admin gets | Writes excl reserve | Deletes excl reserve | Outbound MiB estimate |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| normal15 / 16 | 3 | Existing | 3 | 23,689 | 26,311 | 0 | 2,216 | 2 | 108.3 |
| normal15 / 16 | 3 | Standby only | 3 | 23,689 | 26,311 | 0 | 2,216 | 2 | 108.3 |
| normal15 / 16 | 3 | Admin only | 2 | 21,797 | 28,203 | 42 | 2,216 | 2 | 77.8 |
| normal15 / 16 | 3 | Both | 2 | 21,797 | 28,203 | 42 | 2,216 | 2 | 77.8 |
| normal15 / 16 | 4 | Existing | 4 | 25,772 | 24,228 | 0 | 2,218 | 2 | 142.3 |
| normal15 / 16 | 4 | Standby only | 3 | 23,788 | 26,212 | 0 | 2,218 | 2 | 108.4 |
| normal15 / 16 | 4 | Admin only | 3 | 23,880 | 26,120 | 42 | 2,218 | 2 | 111.8 |
| normal15 / 16 | 4 | Both | 2 | 21,896 | 28,104 | 42 | 2,218 | 2 | 77.9 |
| normal15 / 16 | 5 | Existing | 5 | 27,856 | 22,144 | 0 | 2,220 | 2 | 176.3 |
| normal15 / 16 | 5 | Standby only | 3 | 23,887 | 26,113 | 0 | 2,220 | 2 | 108.5 |
| normal15 / 16 | 5 | Admin only | 4 | 25,964 | 24,036 | 42 | 2,220 | 2 | 145.7 |
| normal15 / 16 | 5 | Both | 2 | 21,995 | 28,005 | 42 | 2,220 | 2 | 78.0 |
| normal15 / 8 | 3 | Existing | 3 | 12,991 | 37,009 | 0 | 1,121 | 2 | 52.7 |
| normal15 / 8 | 3 | Standby only | 3 | 12,991 | 37,009 | 0 | 1,121 | 2 | 52.7 |
| normal15 / 8 | 3 | Admin only | 2 | 12,089 | 37,911 | 26 | 1,121 | 2 | 38.2 |
| normal15 / 8 | 3 | Both | 2 | 12,089 | 37,911 | 26 | 1,121 | 2 | 38.2 |
| normal15 / 8 | 4 | Existing | 4 | 14,023 | 35,977 | 0 | 1,123 | 2 | 69.4 |
| normal15 / 8 | 4 | Standby only | 3 | 13,064 | 36,936 | 0 | 1,123 | 2 | 52.8 |
| normal15 / 8 | 4 | Admin only | 3 | 13,121 | 36,879 | 26 | 1,123 | 2 | 54.9 |
| normal15 / 8 | 4 | Both | 2 | 12,162 | 37,838 | 26 | 1,123 | 2 | 38.3 |
| normal15 / 8 | 5 | Existing | 5 | 15,055 | 34,945 | 0 | 1,125 | 2 | 86.1 |
| normal15 / 8 | 5 | Standby only | 3 | 13,136 | 36,864 | 0 | 1,125 | 2 | 52.9 |
| normal15 / 8 | 5 | Admin only | 4 | 14,153 | 35,847 | 26 | 1,125 | 2 | 71.6 |
| normal15 / 8 | 5 | Both | 2 | 12,234 | 37,766 | 26 | 1,125 | 2 | 38.4 |
| max15 / 16 | 3 | Existing | 3 | 45,370 | 4,630 | 0 | 4,406 | 2 | 540.9 |
| max15 / 16 | 3 | Standby only | 3 | 45,370 | 4,630 | 0 | 4,406 | 2 | 540.9 |
| max15 / 16 | 3 | Admin only | 2 | 41,069 | 8,931 | 42 | 4,406 | 2 | 371.8 |
| max15 / 16 | 3 | Both | 2 | 41,069 | 8,931 | 42 | 4,406 | 2 | 371.8 |
| max15 / 16 | 4 | Existing | 4 | 49,862 | 138 | 0 | 4,408 | 2 | 717.1 |
| max15 / 16 | 4 | Standby only | 3 | 45,469 | 4,531 | 0 | 4,408 | 2 | 541.0 |
| max15 / 16 | 4 | Admin only | 3 | 45,561 | 4,439 | 42 | 4,408 | 2 | 548.0 |
| max15 / 16 | 4 | Both | 2 | 41,168 | 8,832 | 42 | 4,408 | 2 | 371.9 |
| max15 / 16 | 5 | Existing | 5 | 54,355 | -4,355 | 0 | 4,410 | 2 | 893.4 |
| max15 / 16 | 5 | Standby only | 3 | 45,568 | 4,432 | 0 | 4,410 | 2 | 541.0 |
| max15 / 16 | 5 | Admin only | 4 | 50,054 | -54 | 42 | 4,410 | 2 | 724.3 |
| max15 / 16 | 5 | Both | 2 | 41,267 | 8,733 | 42 | 4,410 | 2 | 371.9 |
| max15 / 8 | 3 | Existing | 3 | 23,009 | 26,991 | 0 | 2,134 | 2 | 254.4 |
| max15 / 8 | 3 | Standby only | 3 | 23,009 | 26,991 | 0 | 2,134 | 2 | 254.4 |
| max15 / 8 | 3 | Admin only | 2 | 20,996 | 29,004 | 26 | 2,134 | 2 | 175.6 |
| max15 / 8 | 3 | Both | 2 | 20,996 | 29,004 | 26 | 2,134 | 2 | 175.6 |
| max15 / 8 | 4 | Existing | 4 | 25,152 | 24,848 | 0 | 2,136 | 2 | 337.7 |
| max15 / 8 | 4 | Standby only | 3 | 23,081 | 26,919 | 0 | 2,136 | 2 | 254.5 |
| max15 / 8 | 4 | Admin only | 3 | 23,139 | 26,861 | 26 | 2,136 | 2 | 258.9 |
| max15 / 8 | 4 | Both | 2 | 21,068 | 28,932 | 26 | 2,136 | 2 | 175.7 |
| max15 / 8 | 5 | Existing | 5 | 27,295 | 22,705 | 0 | 2,138 | 2 | 421.0 |
| max15 / 8 | 5 | Standby only | 3 | 23,154 | 26,846 | 0 | 2,138 | 2 | 254.6 |
| max15 / 8 | 5 | Admin only | 4 | 25,282 | 24,718 | 26 | 2,138 | 2 | 342.2 |
| max15 / 8 | 5 | Both | 2 | 21,141 | 28,859 | 26 | 2,138 | 2 | 175.8 |

### Four-device breakdown

| Workload / teams | Variant | Paced commits | Writer tx reads | Deliveries | Writer + listener rule allowance | Heartbeat writes / estimated reads | Other setup incl rules | Admin direct / rule | Reconnect allowance |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| normal15 / 16 | Existing | 902 | 1,804 | 3,608 | 12,628 | 320 / 1,600 | 1,516 | 0 / 0 | 2,116 |
| normal15 / 16 | Standby only | 902 | 1,804 | 2,706 | 11,726 | 320 / 1,600 | 1,516 | 0 / 0 | 1,936 |
| normal15 / 16 | Admin only | 902 | 1,804 | 2,706 | 11,726 | 320 / 1,600 | 1,516 | 42 / 42 | 1,944 |
| normal15 / 16 | Both | 902 | 1,804 | 1,804 | 10,824 | 320 / 1,600 | 1,516 | 42 / 42 | 1,764 |
| normal15 / 8 | Existing | 436 | 872 | 1,744 | 6,104 | 200 / 1,000 | 755 | 0 / 0 | 1,048 |
| normal15 / 8 | Standby only | 436 | 872 | 1,308 | 5,668 | 200 / 1,000 | 755 | 0 / 0 | 961 |
| normal15 / 8 | Admin only | 436 | 872 | 1,308 | 5,668 | 200 / 1,000 | 755 | 26 / 26 | 966 |
| normal15 / 8 | Both | 436 | 872 | 872 | 5,232 | 200 / 1,000 | 755 | 26 / 26 | 879 |
| max15 / 16 | Existing | 1997 | 3,994 | 7,988 | 27,958 | 320 / 1,600 | 1,516 | 0 / 0 | 4,306 |
| max15 / 16 | Standby only | 1997 | 3,994 | 5,991 | 25,961 | 320 / 1,600 | 1,516 | 0 / 0 | 3,907 |
| max15 / 16 | Admin only | 1997 | 3,994 | 5,991 | 25,961 | 320 / 1,600 | 1,516 | 42 / 42 | 3,915 |
| max15 / 16 | Both | 1997 | 3,994 | 3,994 | 23,964 | 320 / 1,600 | 1,516 | 42 / 42 | 3,516 |
| max15 / 8 | Existing | 941 | 1,882 | 3,764 | 13,174 | 200 / 1,000 | 772 | 0 / 0 | 2,060 |
| max15 / 8 | Standby only | 941 | 1,882 | 2,823 | 12,233 | 200 / 1,000 | 772 | 0 / 0 | 1,871 |
| max15 / 8 | Admin only | 941 | 1,882 | 2,823 | 12,233 | 200 / 1,000 | 772 | 26 / 26 | 1,877 |
| max15 / 8 | Both | 941 | 1,882 | 1,882 | 11,292 | 200 / 1,000 | 772 | 26 / 26 | 1,688 |

Writes/deletes remain well below their 20k daily limits in these modeled 15pt workloads (also reserve 1,000 writes and 100 deletes/day). Outbound assumes one prior private transaction payload per commit, private/public watch payloads, measured other SDK payload, conservative max full private size for each Admin get, 5% metadata, 20% overhead and 10% reconnect; not physical wire or invoice bytes. Default planned outdoor/semi-indoor separate Pacific quota days; if on same day add reads excluding the duplicate reserve. Monthly outbound must sum both events and prior use (10 GiB Spark planning limit, prior reserve 1 GiB). Max-length is deliberately paced; do not extrapolate accelerated coalescing to real scoring. Rule evaluation, cache, query/index reads, retries, external clients and reconnects can alter actual billing; use console quota monitoring and do not upgrade automatically.
