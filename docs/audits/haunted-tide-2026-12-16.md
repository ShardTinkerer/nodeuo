# The Haunted Tide field checks

This pass used a disposable shard, a local Trammel map and local game data. The [crossing guide](../game-systems/haunted-tide.md) includes the complete route and the commands for capturing both packs. The [operator guide](../operations/field-release.md) covers the release command and external interoperability checks.

## Scope and evidence

| Area | Change | How to check it |
| --- | --- | --- |
| I | Independent patrols over TCP, classic WebSocket and negotiated WebSocket | [Capacity stages](../architecture/server-pressure.md#stepped-capacity-and-sustained-traffic) |
| II | Slow peer and visibility recovery | Run the mixed shard with `--slow` and compare the two viewers after draining |
| III | Linked changes across inventory, trading, houses and saves | [Crash drill](../architecture/transaction-recovery.md) |
| IV | Inventory traversal, house permissions and indexed hull lookups | Run `node tools/audit/inventory-pressure.mjs` and the boat tests |
| V | Performance lab history, busy areas, scripts, AI and saves | Select a time window and export its samples in the admin panel |
| VI | Dependency comparison, isolated restore, spell targeting and login checks | Run `pnpm release:check` and follow the external client checklist separately |
| VII | Masonry joins, arches and roof details | Approach the Britain bridge from the east |
| VIII | Tree crowns, shelter and forest floor | Look up and down under the trees in Yew |
| IX | Wet paving, wood, frost and drying | Compare the street and entrance of Britain bank in rain |
| X | Interior exposure, firelight, furniture shadows and sound | Cross a doorway and turn from daylight to a lit hearth |
| XI | Foot placement, turns and cloth | Use **T** and walk up a step, then turn in the rain |
| XII | Geometry visibility, batching and texture budgets | Run `node tools/audit/diorama-browser.mjs --endurance --short` |
| XIII | Player contrast, occlusion, cursor and target | [Readability checks](../architecture/arrival-streaming.md#readability) |
| XIV | Snow shelter, foliage frost and fallen leaves | Compare the four seasons at 664, 859 in both packs |
| XV | Mobile animation preparation and resource lifetime | See the stationary crowd fixture in `mobile-continuity.test.js` |
| XVI | Signs, birds and hearth particles | Walk past a hanging sign, approach birds, compare lit and cold fireplaces |
| XVII | Docks, porters, rigging, wake and sound | Visit the quay at 1488, 1760, −2 with wildlife enabled in daytime |
| XVIII | Freight, passengers, castaways and repairs | Try the short GM Land timber delivery |
| XIX | The Pale Meridian and shared endings | Use `[gmland tide` and `[tide`. The browser plays the bell ending. Tests also cover the silver ending and competing replies |
| XX | Routes, start conditions, estimates and JSON round trips | Load a Director template and run the export and import check in `tools/audit/admin-director-browser.mjs` |

## Measurements and limits

Loopback results on this development machine are specific to the workload. Movement figures are the largest p95 among transports. They do not measure Internet latency.

| Trial | Observations |
| --- | --- |
| Six clients for 600 seconds | 7,200 of 7,200 movement slots, p95 11.81 ms, 80 shop openings, 20 interval saves, 74 inventory items checked on reconnect |
| Five patrols and one GM for 70 seconds | 700 of 700 slots, p95 25.54 ms, combat, a spell, three sailing legs, two interval saves and a restart |
| Slow peer at 64 KiB/s | All 384 displaced records repaired. Final state of 4,479 positions converged in 1.31 s. Healthy peer took 210 ms with no evictions |
| Twenty-seven clients for 60 seconds | One run missed a movement slot. A separate login attempt timed out waiting for the TCP server list. A repeat completed 3,240 of 3,240 slots at p95 15.61 ms. The cause of the one-off login timeout is unresolved |
| Mounted patrol in Edge on an RTX 4080 at 1440 × 940 | Nine crossings in rain on both builds. Earlier 947 frame intervals, p95 16.8 ms and worst 18 ms. Updated 955 intervals, p95 16.8 ms and worst 20.1 ms. Neither run had a terrain gap, worker fallback or interval above 150 ms |

The ten-minute trial showed an AI peak of 159 ms. The p95 of the 600 per-interval event-loop p99 samples was 96.8 ms. Profile these spikes separately before using a client count for production sizing. GPU resource profiles simulated by a browser test are not separate physical GPUs. The patrol measures animation frame intervals and includes both camera positions.

ClassicUO entered the local NodeUO world over native TCP. In the reverse direction, the web client used the bridge to create a character on ServUO and enter New Haven with NodeUO negotiation disabled. These were login and world-entry checks. The gameplay and visual trials used NodeUO. The two art sets use shared 3D meshes, so the differences can be subtle in first person.
