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
