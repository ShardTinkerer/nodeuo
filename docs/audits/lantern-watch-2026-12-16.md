# The Lantern Watch field checks

These checks used disposable local worlds. [Play the watch](../game-systems/lantern-watch.md) for the controls, exact locations and gallery commands.

## Coverage

| Area | Evidence |
| --- | --- |
| I–III · World entry | [Login waves](../../tools/audit/mixed-entry.md), transport timings and two viewport sizes in Performance lab |
| IV–V · AI under load | [Pulse measurements](../ai-pressure.md), active NPC coverage, faction guards and the slowest behavior in an overrun |
| VI–IX · 3D harbour | [Lighting](../diorama.md), wet materials, fog, fixture validation, light selection, five shader settings and a mounted patrol |
| X–XII · 2D harbour | [Isometric lighting](../2d-enhanced.md), water and pier checks, static cues and a small reflection budget under load |
| XIII–XVI · Shared event | Standard gump and double-click actions, travel on the actual map, cooperative and duplicate payment tests, shutdown and resume, Director preview and stop |
| XVII–XVIII · Interoperability and art | Native TCP loopback, range changes, standard and negotiated WebSocket connections, Classic without the optional assets and a separate Originals capture |

## Results and limits

- `pnpm release:check` passed 18 stages in 127 seconds, including 270 selected server tests, 1,291 client tests, interrupted saves, browser checks, a production client build and the asset and performance budgets. The protocol package passed another 122 tests.
- `node tools/audit/gm-land.mjs --watch` completed the TCP relay, lit three posts using ordinary double-click packets, observed item updates and collected payment by gump reply. This used the repository's TCP test client. No external desktop client was launched.
- The 27-client run completed 135 entries across five waves. A burst of 36 filled the default queue and two players received a busy response. With 48 waiting slots the separate trial completed all 72 attempts across two waves. The earlier TCP timeout remains unexplained. No production capacity has been established.
- The 96-player AI fixture reduced median run p95 from 12.505 to 6.366 ms with 12,000 distant NPCs. Active ticks rose from 1,120 to 25,459 out of 25,600. This isolates scheduler work. It excludes pathfinding, transport and combat.
- At the pier both capture runs counted six reflected light samples and six signal samples on the reduced 2D path after ignition. The 3D signal length went from zero to 15.5 tiles. The shot timing changes the bearing of the beam.

## Short mounted patrol

Run `node tools/audit/diorama-browser.mjs --endurance --short` and repeat with `--originals`. Copy `artifacts/diorama/patrol-short.json` between runs. On a GeForce RTX 4080 in Edge at 1440 × 940, each short patrol made nine crossings with no terrain gaps or worker fallbacks.

| Art | Frame intervals | Median | p95 | Longest |
| --- | ---: | ---: | ---: | ---: |
| Classic | 909 | 17.6 ms | 18.3 ms | 20.6 ms |
| Originals | 915 | 17.6 ms | 18.4 ms | 20.5 ms |

This measures frame intervals on the mounted route outside the event. The previous Classic patrol recorded 16.8 ms at p95. Short runs include display pacing and background work, so they cannot isolate the cause of the difference. Use the longer patrol for memory trends and repeat on the target hardware before setting a performance objective.
