# Playing in 3D · verification notes

These checks cover the 1.3–1.6 gameplay work on develop. Version labels group the work for review. They do not designate published releases.

## What to try

| Area | How to check it | Evidence |
| --- | --- | --- |
| 1.3 · Movement and interaction | Enter with F8, move with WASD, turn with the mouse, switch to shoulder view with T and orbit with F. In a doorway, turn to bring the camera against masonry. Aim at an object with U or double-click it. | Camera rays, retraction, floor height, movement corrections, aim and pointer lock tests. Transitions in both directions, including early reversal and reduced motion. |
| 1.4 · Character and services | Open Adventure with Tab, then open a bag, switch to list view, rotate the equipped character and visit a merchant. Bind an item with Alt-drag on the action bar. | The browser exercised the shared windows on Classic and Originals, including buying, selling, server search and repeated shop opening. A Player spent 18 gold at Ida’s shop on each bridge run. |
| 1.5 · Encounters and recovery | Ride a horse, select an orc, cast Fireball and change combat stance. Walk as a ghost and return to the last fall after resurrection. | The browser used real packets for combat. The lab triggered death and resurrection. Server tests also covered the healer, corpse recovery, resale, save restoration and one reward per character. |
| 1.6 · Building, travel and world effects | Visit an editable foundation. Select a piece and a floor in the house workshop. Try the stage, wards and the two watches described in the [quest guide](../game-systems/bridge-watch.md). | The browser placed a wall, switched floors and erased it. Unit tests cover boat motion, effect filtering and house projections. The [3D Studio](../3d-studio.md) audit previewed an override and restored a default. |

## A shared night watch

In an isolated Town save, the first character entered Britain via `[gmland britain` and switched to Player privileges. A second browser session waited in 2D as a different Player. The first accepted Elian’s watch, bought supplies, crossed the real Trammel bridge on foot, took the northern entrance, collected the lens and returned to the lamp. The returning player received the reward. The second session saw the same post change from `0x0B21` to `0x0B20` without reconnecting. Both material sets passed. The shorter Moonwell watch also passed in Firefox with Classic.

The scene uses normal UO movement, speech, trade, item and gump messages. Only clients with the negotiated NodeUO capability receive additional structured effects. The normal Trammel map and production save are never replaced. Quest content is installed in GM Land only.

## Frame timing

The five-minute patrol ran in Edge on Windows with an NVIDIA GeForce RTX 4080 via ANGLE, a 1440 × 940 viewport, automatic quality and Classic materials. It repeatedly crossed the drawbridge in rain, mounted, alternating between first person and shoulder view. This is one warmed route on one machine.

| Measurement | Result |
| --- | ---: |
| Duration and crossings | 300.967 s · 171 |
| Animation frame intervals | 18,057 |
| Median / p95 / maximum | 16.7 / 16.8 / 33.5 ms |
| Intervals over 150 ms | 0 |
| Terrain builds / gaps / main-thread fallbacks | 515 / 0 / 0 |
| Land cache hits / reads | 1,280,448 / 112,112 |
| Reused triangles | 229,034 |
| Peak asynchronous scene preparation | 498.5 ms |

Animation frame intervals measure browser scheduling. Scene preparation can span several frames while the old mesh remains visible. This run does not predict presented FPS, input latency, cold-start times or performance on an integrated GPU. The transition test returned to 2D after forced WebGL context loss and checked renderer cleanup and listener counts over ten cycles.

## Repeat the checks

Use a local development checkout with the map and browser dependencies installed. Run each command separately from the repository root. Add `--originals` for the optional local material set. Firefox needs its Playwright binary and port 5173 free.

```sh
node tools/audit/diorama-browser.mjs --watch --witness
node tools/audit/diorama-browser.mjs --adventure --firefox
node tools/audit/diorama-browser.mjs --windows
node tools/audit/diorama-browser.mjs --play
node tools/audit/diorama-browser.mjs --recovery
node tools/audit/diorama-browser.mjs --house
node tools/audit/diorama-browser.mjs --controls --passage
node tools/audit/diorama-browser.mjs --profile --cycles
node tools/audit/diorama-browser.mjs --endurance
node tools/audit/protocol-differential.mjs
node tools/audit/client-server-browser-e2e.mjs
```

Run the [two Trammel surveys](../diorama.md) before generating the offline comparison with `node tools/audit/diorama-gallery.mjs`. Open `artifacts/NodeUO-3D/adventure.html` to start at the lamp or `index.html` for Trammel. Only available captures appear. The individual screens and the patrol JSON stay in `artifacts/diorama`. Keep local gallery output out of source control.

## Verification limits

The packet differential covered 80 handlers in both Classic and Modern layouts. Reference source checks identify the local ClassicUO and ServUO trees. Neither check establishes interoperability with a live external emulator or a native client. The two-player run used separate NodeUO browser sessions. Boat movement used simulated updates. The checks split the journey, death, recovery and persistence into repeatable scenarios. A continuous 30-minute ordinary-player session and multiplayer sailing remain manual checks. Some creatures share models and some unusual objects use reliefs. Use **Adventure → Display → Save local model report** to locate missing artwork during play.
