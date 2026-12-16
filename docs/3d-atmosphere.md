# Weather, surfaces and underground spaces

These effects use the same local terrain, visible props and world weather as the 2D game. They work with classic shards and require no extra assets or packets.

## Things to try

* Look across a stone street at a shallow angle while it rains. Rain runs off exposed eaves, droplets make rings and low spots in the paving reflect the sky, walls, windows and trees. After rain stops, the paving dries over about 24 seconds.
* Walk or ride across snow, mud, sand or marsh. Look down and turn around to see alternating footprints or paired hoofprints. Nearby grass bends under tracks and rises again. Snowfall can also dust an uncovered path.
* Look towards a window after dark for light through the panes. Follow the wind across a banner, moving canopy and chimney smoke. Near trees the densest mist sits just above the ground.
* Approach a waterfall from the lower bank to see foam and spray. Wet rocks, hanging webs and tiny drips stand out by torchlight. Visible mushrooms, burial objects, lava and water change cave lighting. Bats and their floor shadows move together. Ambient bats and motes are scenery and cannot be targeted.
* Try a server-controlled switch. The handle follows the graphic change in either direction. A concealed stone door exposes its hardware only after the server changes its state. This renderer never unlocks, opens or links objects on its own.

## Rendering and limits

The scenery worker packs a 64 by 64 RGBA8 field of ground elevation, upper silhouettes, material and canopy. It transfers at most 384 emitters, each stored in 16 bytes. One instanced draw handles all active emitters. Lower quality modes retain a subset from each effect family. The lowest profile skips reflective ray sampling, near-ground haze detail and wave displacement. Reduced motion suppresses the extra particles, trails and wind.

Reflections use a six-step local height approximation. They include coarse static silhouettes within the loaded patch and cannot reproduce fine trim, actors or reflections through multiple storeys. The shader keeps one height reference per ground column. The standard scene depth buffer clips particles. Animation and deformation never move collision or network coordinates.

Footprints use a local 256 by 256 RG8 image with linearly filtered pressure and height. It is refreshed at most 12 times per second while moving and four times per second while fading. History is capped at 72 marks and ten nearby participants and is discarded on avatar or facet changes. It never leaves memory. The extra texture budget is 144 KiB per renderer plus at most 6 KiB for the instance buffer.

The renderer reports `airGroup`, `airInstances`, `atmosphereActive` and `imprints` in graphics statistics. Run the focused checks from `apps/client`.

```sh
pnpm exec vitest run test/diorama-atmosphere.test.js test/diorama-landscape.test.js test/diorama-doors.test.js
```
