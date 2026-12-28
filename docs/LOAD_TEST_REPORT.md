# CCRS-013C — Local MongoDB load and performance testing

## Decision

**Partial. The resource guard interrupted all three Stage 1 attempts. No stage qualified for promotion.** The samples below describe real loopback HTTP requests against a local replica set. They do not establish 60-second stability, 100–300 client capacity or Atlas performance. CCRS-013C and the overall CCRS-013 milestone remain open.

## Latest retry after reducing host pressure

**Stage 1 stopped after 6.66 of 60 seconds. Stage 2 was not started.** The original thresholds and one-second user delay were retained. The local machine could not sustain the run even after a recovery period. This is an interrupted measurement, not a performance pass.

### Preflight and stop evidence

The local-only URI guard, rs0 writable-primary check and snapshot transaction passed. All ten collections were initially empty. The first resource check declined admission. Initial one-minute host load was 127.10, distinct from percent CPU utilization. After waiting, five consecutive four-second samples showed decreasing swap occupancy, normal kernel pressure, 57–65% macOS free-memory indication and 21.5–42.6% CPU use. The runner checked again before seeding and admitted the stage at 28.7% CPU, 66% free-memory indication and 32,056 MiB free disk.

During the monitored run host CPU peaked at 40.6% and swap-out at 65.9 MiB/s. Both were below their respective 90% and 128 MiB/s stop thresholds. The sustained-pressure stop therefore indicates swap occupancy growth of at least 16 MiB/s in consecutive sampling intervals. The first two read-only samples after traffic stopped still showed growth of 88.6 and 29.9 MiB/s. Occupancy subsequently fell. Net change across the monitored period was −60.5 MiB. A falling net value does not rule out short bursts. The observed resource limit concerns the shared 8 GiB host. The measurements cannot attribute it solely to MongoDB or the application.

### Endpoint results

Five virtual users exercised 10 synthetic clients with 10,000 prompts. There were 33 requests at 4.95 requests/s, with 30 HTTP 200 and three HTTP 204 responses. No 429, 5xx or other errors occurred. Overall p50/p95/p99 were 54.2/309.4/326.8 ms. Each endpoint received **three** successful observations. Both nearest-rank tail percentiles therefore equal that endpoint's maximum.

| Endpoint | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: |
| Public profile | 45.3 | 108.8 | 108.8 |
| Public categories | 52.6 | 131.9 | 131.9 |
| Prompt selection | 57.8 | 173.5 | 173.5 |
| Prompt usage | 48.3 | 90.7 | 90.7 |
| Admin client list | 13.1 | 116.6 | 116.6 |
| Admin client detail | 112.7 | 145.4 | 145.4 |
| Dashboard summary | 133.4 | 309.4 | 309.4 |
| Dashboard activity | 20.2 | 94.9 | 94.9 |
| Dashboard inventory alerts | 116.2 | 326.8 | 326.8 |
| Notification list | 11.0 | 80.0 | 80.0 |
| Client activity history | 16.8 | 37.7 | 37.7 |

### Database work versus host pressure

| Separate pre-traffic executionStats | Summary | Inventory alerts |
| --- | ---: | ---: |
| Execution time | 109 ms | 78 ms |
| Outer index prefix | deletedAt | status |
| Client documents / keys | 10 / 10 | 10 / 10 |
| Category documents | 10 | 10 |
| Current draft documents | 10,000 | 10,000 |
| Collection scans / blocking sorts observed | 0 / 0 | 0 / 0 |

Both joins used the client and batch index prefixes. Each dashboard calculation examined every current draft in this dataset, a measurable scaling cost. The explanations were separate executions, so their times cannot be subtracted from HTTP percentiles to estimate host overhead. No pool checkout failed. No evidence justifies a speculative query change. The resource guard ended the run before the final plan sweep.

Mean host CPU was 33.8%. Peak Node CPU was 79.8% of one logical CPU. Combined driver and application RSS started at 121 MiB, peaked at 249 MiB and ended at 117 MiB. MongoDB peaked at 97 MiB resident, 16 server connections and five simultaneous pool checkouts. The driver measured 377 successful commands averaging 14.83 ms across setup, traffic and checks. The sample is too short to establish memory stability.

### Reconciliation and decision

After the resource recheck passed, the runner verified 923 used and 9,077 available prompts, three distinct usage events above the 920 imported used prompts, one active alert and matching dashboard counts. No tenant mismatch or duplicate event or alert was detected. A separate post-cleanup check confirmed zero documents in all ten collections. All six offline harness tests passed. No source code, tests, security settings or Atlas data changed.

Retry a full Stage 1 only when paging is consistently stable. Stages 2–5 remain held. No Atlas throughput or production capacity conclusion is supported.

## Earlier two attempts

### Environment and isolation

- Intel Core i5-5350U at 1.8 GHz, four logical CPUs, 8 GiB RAM, Node 24.16.0. The MongoDB volume had about 32,000 MiB free before seeding. The initial MongoDB server sample showed 10 connections, 104,847 available and a configured 3,584 MiB WiredTiger cache.
- Only LOADTEST_MONGODB_URI from backend/.env was used. The harness requires test mode, IPv4 loopback on port 27017, the exact ccrs_loadtest database and rs0. It forces a direct connection, checks the effective database, verifies a sole local writable primary and runs a snapshot transaction before writes. MongoDB reported version 7.0.50. The application connection setting was untouched. No Atlas, development, production or legacy data was used.
- Admission checked an empty database, database filesystem headroom, OS CPU, memory pressure, paging and MongoDB connections. Some preliminary attempts stopped before fixture seeding. The initial checks saw high swap-out activity even while swap occupancy fell. The local guard measures both actual swap growth and raw swap-out rates. Kernel memory warnings stop the run.
- Each seeded attempt used the existing Express app, a temporary authenticated synthetic Super Admin, the actual public rate limits, and 10 synthetic clients with 1,000 neutral prompts each. One client started with 920 imported used prompts. The initial state was 9,080 available, one LOW client, nine NORMAL clients and one active notification. The application and HTTP driver shared a Node process and host with MongoDB.

### Earlier progress and measurements

| Stage | Clients | Drafts | Virtual users | Result |
| --- | ---: | ---: | ---: | --- |
| 1 | 10 | 10,000 | 5 | Two partial samples, resource stop |
| 2 | 50 | 50,000 | 10 | Held |
| 3 | 100 | 100,000 | 25 | Held |
| 4 | 200 | 200,000 | 50 | Held |
| 5 | 300 | 300,000 | 100 | Held |

The nominal traffic interval was 60 seconds. After the first stop the delay per virtual user was increased from 500 to 1,000 ms. Concurrency, authentication, security middleware and endpoint limits remained unchanged. Each run started from empty collections. Throughput includes all completed HTTP responses. Latencies use the nearest-rank percentiles of successful responses only. Traffic measurements exclude seeding, login, checks and cleanup.

| Measurement | First sample | Slower retry |
| --- | ---: | ---: |
| Seconds including worker drain | 22.26 | 22.29 |
| Requests | 205 | 115 |
| Requests/s | 9.21 | 5.16 |
| HTTP 200 / 204 | 179 / 10 | 104 / 10 |
| HTTP 429 | 16 | 1 |
| Unexpected HTTP errors / 5xx | 0 / 0 | 0 / 0 |
| Median / p95 / p99 ms | 38.5 / 209.3 / 557.9 | 41.2 / 136.1 / 196.7 |

The first sample had 3 profile, 3 category and 10 selection rate limits. The retry had one selection rate limit. All requests shared one loopback IP. A pooled p95 can hide slow endpoints, so the acceptance target applies separately to each read route.

| Endpoint | First 2xx | First p95 ms | Retry 2xx | Retry p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Public profile | 17 | 170.6 | 11 | 85.8 |
| Public categories | 17 | 176.4 | 11 | 83.3 |
| Prompt selection | 10 | 209.3 | 10 | 125.8 |
| Prompt usage | 10 | 130.8 | 10 | 104.1 |
| Admin client list | 20 | 38.5 | 11 | 100.1 |
| Admin client detail | 20 | 116.2 | 11 | 141.7 |
| Dashboard summary | 19 | 557.9 | 10 | 196.7 |
| Dashboard activity | 19 | 78.8 | 10 | 33.6 |
| Inventory alerts | 19 | 730.0 | 10 | 214.6 |
| Notifications | 19 | 76.9 | 10 | 36.0 |
| Client activity history | 19 | 77.4 | 10 | 50.7 |

Summary and inventory alerts exceeded the 500 ms p95 goal in the first sample. All read p95s were below it on the slower retry. With fewer than 20 successes on many routes, p95 often equals the maximum. These observations are insufficient for a pass.

### Earlier resource limits and database behavior

Resource sampling spans fixture creation, checks and traffic. Node CPU is expressed relative to one logical CPU. Host CPU is across all cores. MongoDB and swap values include other host activity.

| Metric | First sample | Slower retry |
| --- | ---: | ---: |
| Mean / peak host CPU | 33.8% / 44.3% | 27.3% / 44.6% |
| Peak Node CPU | 95.4% | 93.1% |
| Node RSS start / sampled peak / end MiB | 139 / 276 / 276 | 142 / 281 / 132 |
| Peak MongoDB resident MiB | 76 | 100 |
| Minimum macOS free percentage | 62% | 66% |
| Peak swap-out MiB/s | 122.3 | 131.8 |
| Net host swap change MiB | −379.8 | −119.0 |
| Peak MongoDB connections / pool checkouts | 16 / 5 | 16 / 5 |
| Failed pool checkouts | 0 | 0 |
| Successful driver commands / mean ms | 1,222 / 10.1 | 844 / 8.5 |

Short bursts of paging can trigger the stop even with a negative net change over a whole run. After the retry, with the generator idle, swap occupancy increased from 9,324.25 to 9,778 MiB in 12 seconds. This confirms substantial background activity. The samples do not establish an application memory leak or sustained memory stability. Recheck on a quiet host before increasing load.

### Query plans

Local executionStats before the retry timed the dashboard summary aggregation at 75 ms and inventory alerts at 67 ms. Both examined 10 client documents and 10 client keys. Summary used the deletedAt/createdAt/_id index, alerts used status/createdAt/_id. The category join used clientId/batchId/categoryId and examined 10 documents. The draft join used clientId/batchId/draftId and examined all 10,000 current drafts per aggregation. The winning outer plans showed no collection scan or blocking sort. Both joins reported zero collection scans.

The full current-inventory work is a scaling concern. The isolated plans do not explain all HTTP tail latency. Neither attempt reached the normal end-of-stage plan sweep. No production query, schema, cache or infrastructure change was justified from these short samples.

### Earlier consistency and cleanup

The first attempt stopped before post-traffic reconciliation. On retry, after traffic stopped and headroom was rechecked, MongoDB held 10,000 drafts, 930 used, 9,070 available, 10 distinct usage events and one active alert. All ten accepted writes matched their tenant and batch. The checks found no tenant mismatch, duplicate usage or duplicate active alert. Dashboard totals and inventory states matched. No evidence of leakage appeared in sampled responses. Full-stage consistency remains unverified.

Run-scoped cleanup removed the synthetic clients, related inventory, history, alerts, admin and sessions. A separate identity and transaction check confirmed zero documents across all ten local collections. Empty collections and indexes remain. No database, collection or index was dropped.

## Reproduction

From backend, use an idle, isolated local replica set, the existing dedicated LOADTEST_MONGODB_URI in .env and enough host headroom. The ordinary application connection is never a fallback.

```sh
NODE_ENV=test node --env-file=.env --import tsx scripts/loadtest/run.ts run 1
```

The numeric argument is the highest permitted stage. Use 5 for the full sequence once resources permit. The runner starts at 1 and adds validated batches incrementally. It never skips a failed stage. Each endpoint must have a successful sample, all read p95s must be below 500 ms, counts must reconcile and resource checks must pass. Rate-limited requests are reported separately. After an abnormal process exit, inspect ownership and use the logged run UUID for recovery only.

```sh
NODE_ENV=test node --env-file=.env --import tsx scripts/loadtest/run.ts cleanup <run-uuid>
```

The macOS-specific checks reserve 4 GiB plus 4 MiB per target client and require normal kernel pressure, at least 15% free memory, CPU below 75% and swap growth below 8 MiB/s for admission. They require 24 available database connections and under 80% connection utilization. Two consecutive samples with host CPU at least 90%, swap growth at least 16 MiB/s or swap-out at least 128 MiB/s stop traffic. Other stops include 512 MiB host swap growth, memory pressure, process RSS or CPU limits, pool failures and unexpected HTTP statuses. These are harness safety policies, not application performance claims.

Typecheck and build passed. All 156 automated tests across 17 suites passed, including the original 150. These are separate from the live samples.
