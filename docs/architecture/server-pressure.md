# Shard performance and mixed transport checks

Run from the repository root with the workspace dependencies installed.

| Command | What it verifies |
| --- | --- |
| `node tools/audit/server-pressure.mjs` | CPU timings for a busy and a mostly sleeping synthetic AI population, then a 120,000-serial create/remove burst with no connections and with an idle connection. |
| `node tools/audit/mixed-shard.mjs --groups 1 --rounds 4` | A real temporary shard, three transports, gameplay, durable inventories, and a fresh server process. |
| `node tools/audit/mixed-shard.mjs --groups 2 --save` | Six concurrent players, plus enough movement rounds to observe at least one production interval save. |
| `pnpm --dir apps/server exec vitest run server-pressure nodeuo-replication nodeuo-modern performance-wave3 templates-ai mount-layer native-client-login` | Targeted regressions for lifecycle, deferred delivery, AI and native login. |

## Reading the results

The mixed check starts the actual server on loopback with a fresh SQLite directory and disposable credentials. It discards inherited shard settings. Each group adds a native TCP player (fresh socket after relay), a classic WebSocket player and an enhanced WebSocket player negotiating NodeUO. The first enhanced player receives staff access solely on this temporary shard. The harness has no option for connecting to an external server. It removes its temporary directory on normal completion and handled failures.

The first group buys an item, enters PvP, teleports, spawns a crimson dragon, attacks it and returns. Each attack must produce the attacker's actual melee animation. The measurement includes the intended combat wind-up and does not require the random hit roll to succeed or the boss to die. Every client moves, pings and checks its own status and 58 skills. The harness acknowledges enhanced world updates and requires at least one delta. It checks every character serial, equipped items and the exact purchased item in its buyer's backpack across a graceful save, restart, reconnect and second shutdown. Use `tools/audit/characters-restart-e2e.mjs` separately for crash recovery.

`artifacts/audit/mixed-shard.json` contains per-transport round-trip percentiles in milliseconds. Responses are timestamped on packet receipt. The script waits between rounds, so the results measure a paced workload. One round per group runs after reconnect. The profiler section summarizes samples from `nodeuo.runtime.sample`, including startup and shutdown. Its event loop and GC percentiles are rolling server metrics. A percentile of those samples is not a percentile over individual GC events. Look at sample counts before comparing tails. For short runs, use the functional assertions and treat timings as descriptive only. Repeat longer runs on equivalent idle hardware before setting thresholds. This loopback test does not estimate WAN latency or maximum shard capacity.

## Hot paths

- The verification suite consumes the interest FIFO in chunks of 2,048. Lowering its budget trims it immediately. Removal revisions expire on consumption or eviction. Live revisions stay available across drains. The mutation journal and replication subscribe at mark time, so `dropped` counts evictions from this FIFO only.
- Enhanced replication takes at most 1,024 dirty serials per event-loop turn. `diagnostics()` exposes queue depth, peak age and longest drain. Rate-limited positions are coalesced by serial, checked for visibility again, and sent in bounded batches. Changes to other fields leave a delayed position intact. Removing a serial or replacing the baseline cancels stale positions. Above the socket soft limit, positions wait in a per-viewer queue. It retains the latest position per serial up to 4,096 serials. Further arrivals evict the oldest positions and increment `_nodeUOPositionEvictions`. Reliable state and removals bypass this position queue. Classic packet framing and handshakes are unchanged.
- AI still checks wake signals and uses the existing runtime budget. A passive sleeper avoids redundant work until proximity is due. Exact expiry of the four-second sleep window triggers a fresh proximity check. `sleepSkips` counts fast-path skips, not skipped combat turns. The synthetic timing probe uses real scheduler code with stub proximity and empty behaviors. It cannot predict AI pathfinding or combat cost.

When no connections exist, the enhanced replication queue stays empty. New players receive a baseline. With connected viewers, a drain takes up to 1,024 entities. Removals, mobile motion and vitals are served first. A saturated turn reserves 256 entries for ordinary changes when both queues have a backlog. Promoting a queued mobile preserves its accumulated fields.

For a separate look at the movement phase use `node tools/audit/mixed-shard.mjs --groups 2 --rounds 60 --save`. The `walkingIntervals` section summarizes the p99 delays in individual profiler intervals after the combat sequence and before restart. The first interval overlapping setup is skipped. A count of zero means that the run was too short to collect complete intervals. Keep this measure separate from the rolling `profiler.eventLoopP99Ms` and the per-packet `byTransportMs` latencies.

## Position recovery

Open **Performance lab → Live shard → Position recovery**. Queued positions and viewers repairing are current counts. The oldest wait includes both deferred positions and outstanding repairs. Peak wait, evictions, positions resent and sweeps are totals or high-water marks for connections that are still open. These counters contain no character identities. Evictions count entries displaced locally. Resends count rows submitted for reliable delivery. The two counts can differ when a character leaves view, sends another update, or triggers a visibility sweep.

Each enhanced connection keeps at most 512 displaced serials in addition to the 4,096 deferred positions. Larger bursts switch to an incremental walk over its existing visibility sets. Once the socket drains, the server resolves current positions, rechecks visibility, facet, world layer and subscription, and resends at most 32 rows per repair batch. Each callback inspects up to 128 candidates. When a bandwidth limit defers a position frame on an empty socket, the server requeues its serials separately and retries in smaller batches. Repairs wait at least 25 ms between batches, honor slower subscription limits and share turns with live movement. A fresh snapshot cancels pending recovery. Classic clients need no changes.

Run `pnpm --dir apps/server exec vitest run position-backlog mixed-regressions server-pressure performance-lab nodeuo-modern nodeuo-replication` for overflow, visibility, reset, gameplay and comparison tests. Run `node tools/audit/performance-lab-browser.mjs` to check the panel on desktop and narrow viewports with a disposable admin server.

## Siege and version comparison

Run the first command on the reference build. Run the second with the same runtime and workload on the candidate build. Use fresh labels for repeats.

```sh
node tools/audit/mixed-shard.mjs --siege --groups 3 --rounds 12 --save --label before
node tools/audit/mixed-shard.mjs --siege --groups 3 --rounds 12 --save --label after
node tools/audit/mixed-compare.mjs before after
node tools/audit/mixed-compare.mjs before after --threshold 20 --strict --json
```

In siege mode, two or more trios share one starting sector. Each TCP player buys an item, and each classic WS player attacks the corresponding buyer. The enhanced staff player teleports out for the dragon encounter, performs a melee swing, casts Magic Arrow and returns. A spell must cause positive damage. During patrol, rotating groups disconnect and rejoin on all three transports while other groups continue playing. Use `--waves` to request up to 12 waves, limited by the round count. The default is two when at least two rounds are requested. With `--save` the patrol continues until the first 30-second interval save, so compare actual round counts as well as requested rounds. For closer workload matching, use at least 70 rounds with this flag.

The harness checks unique serials, reconnect locations, movement acknowledgements, item parentage and the exact contents of worn and nested inventory across a graceful restart. Labeled reports are written once under `artifacts/audit/mixed-runs/NAME.json`. A failed run also reserves its label. The comparison accepts labels or two local JSON paths, which can come from different worktrees. It rejects incomplete runs, differing scenarios, runtime mismatches and failed consistency checks. Release numbers may differ.

The table includes phase durations, per-transport p95 latencies, sampled median and peak resident and heap memory, and per-call mean and maximum AI and script costs. Script detail compares common labels from the twelve most expensive callbacks by cumulative time. The probe reads existing watchdog counters before each shutdown. The default regression threshold is 20 percent. A flag also requires an absolute increase above the measurement floor, which ranges from 0.025 ms for mean callback costs to 50 ms for complete phases, or 8 MiB for memory. With `--strict` any such flag sets a nonzero exit code. Consistency failures always do. Use `--json` for machine-readable results. Repeat flagged runs on idle hardware and inspect activity, sample counts and garbage collection before attributing a difference to a code change.
