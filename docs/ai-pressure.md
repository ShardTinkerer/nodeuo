# AI pulse pressure

Run `node tools/audit/ai-pressure.mjs` from the repository root in an isolated process. The test creates a fresh World and scheduler for each scene. It needs no game data, network clients or saved world.

The scenes put 12,000 distant NPCs before 160 active NPCs in binding order. A single player sees a pack of 160 target seekers. In the crowd scene, 96 nearby players share the area with 128 seekers and 32 idle faction guards running their actual script. The seekers run the scheduler's nearest-player query. The script advances a virtual clock by 500 ms per pulse, warming up for 24 pulses and measuring 160 with the default 12 ms CPU budget. Pulse duration is elapsed wall time. The last active NPC records its dispatch delay including 500 ms per missed pulse. A missed probe tick can therefore affect the following sample. Check the completion counts alongside latency.

## Local measurements

Medians of three independent process runs per revision on Windows, Node 24.18.0. The comparison used the same harness against the original scheduler at `befadce` and the revised scheduler. Quantiles use nearest ranks within each run.

| Players | Scheduler | Pulse p95 / p99 (ms) | Probe ticks / 160 | All active ticks / 25,600 |
| ---: | --- | ---: | ---: | ---: |
| 1 | Original | 12.145 / 14.159 | 9 | 1,440 |
| 1 | Revised | 4.315 / 9.785 | 160 | 25,600 |
| 96 | Original | 12.505 / 15.766 | 7 | 1,120 |
| 96 | Revised | 6.366 / 10.092 | 159 | 25,459 |

The budget used to expire before most probes ran. Each due NPC checked up to 169 sectors for players. The revised scheduler lazily indexes player coverage in at most nine 64-tile cells per connected player per pulse. Each due NPC reads one cell and checks exact 24/48-tile Chebyshev bands. Movement wakes invalidate the index. Perception queries use online sectors where authoritative. Faction guards iterate connected players only. The 500 ms cadence and budget remain unchanged.

These CPU-only runs exclude pathfinding, transport, combat and real map loading. Other work on the host affected tail latency and individual revised runs still missed ticks. The reported 159 ms outlier was not reproduced here. For a live shard, inspect `api.ai.runtimeSnapshot()` for `pulseSamples`, `pulseP95Ms`, `pulseP99Ms` over the most recent 256 pulses and `worstOverrun` for the longest over-budget pulse with its slowest behavior. Per-behavior elapsed time can include a runtime pause. It does not by itself identify the cause of the stall.

Deterministic regressions in `apps/server/test/ai-pressure.test.js` cover exact boundaries, faction target selection, mid-pulse teleportation, stale targets, the bounded timings window and population scan counts. They use a generous timing budget to avoid timing-dependent assertions on shared hosts.
