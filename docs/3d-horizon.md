# Distant terrain and scenery in the browser

## Try it in game

Open the first-person view on a regular outdoor facet. Press **Tab**, open **Display**, enable **Distant terrain** and select **High** under **Detail**. Press **H** to hide the interface and press it again to bring it back. A cold browser can take a moment to fill in the horizon. The local view remains playable while this happens.

The same display options work with Classic graphics and the optional Originals set. A client with the ordinary map, statics and tile data needs no private art pack for the horizon.

The following viewpoints are on Trammel. Players can visit them normally. On an isolated shard with travel privileges, use `[go X Y Z` with the coordinates below.

| Place | X, Y, Z | Heading | Look for |
| --- | --- | --- | --- |
| Britain docks | 1488, 1760, -2 | 63° | Bridge piers, the opposite shore and the keep above it |
| Britain bank | 1444, 1698, 0 | 300° | Courses at the base of the walls, stone trim and the skyline |
| Bank window | 1434, 1694, 0 | 0° | Reflections and rain trails on the leaded glass |
| Bank interior | 1439, 1691, 0 | 316° | Dust on the covered side of windows, light on rugs and shadows under furniture |
| Old rooftops | 1479, 1696, 0 | 26° | Look up at the chimney smoke, eave braces and ridge tiles at sunset |
| Castle bridge | 1406, 1626, 28 | 270° | Open archways and the walkable deck over lower terrain |
| Yew | 664, 859, 0 | 35° | Roots, grass, falling leaves, butterflies and the colonnade beyond the trees |
| Falls | 1327, 535, 39 | 270° | Look slightly down toward moving foam, cliff strata and the distant island |

The shard controls rain, light and weather. Try the same bank window in rain and at night. **Ambient motion** controls animated scenery. Motion is also limited when the renderer is in a still view.

## What the client loads

The detailed scene extends 25 tiles in each direction. Beyond it the client reads only land and static blocks from the selected facet. This uses the existing asset range cache and requires no new game packets. The renderer never requests remote actors, possessions, hidden objects, dynamic house designs or extended target information. Standing height, collision, picking and interaction range follow the normal game systems.

The backdrop draws once per visible frame. It has no pick IDs or shadow pass. The camera, lighting, fog, cloud colour and material sheets are shared with the detailed view. The camera approach subtracts its arm length from atmospheric distance to keep the street visible throughout the transition.

| Detail | Horizon radius | Maximum distant triangles | Maximum GPU upload per refresh |
| --- | ---: | ---: | ---: |
| Low or Distant terrain off | Local scene | 0 | 0 |
| Medium | 44 tiles | 29,000 | 870,000 bytes |
| High | 64 tiles | 65,000 | 1,950,000 bytes |
| Ultra or Cinematic | 80 tiles | 120,000 | 3,600,000 bytes |

**Auto** follows the current resolution budget and can drop the distant pass under memory pressure. The radius is a camera-space limit. Fog, a steep elevation change or obstructing scenery can shorten the visible distance. Dungeons and the overhead view retain their own background. Outside the live view, tools and replay sessions without a facet source can still show the local scene.

### Geometry and budgets

- An eight-tile page stores terrain in absolute facet coordinates. The shader rebases it against the player's current neighbourhood. Existing pages survive nearby movement. Origin changes, teleports, edits and facet changes cannot publish an obsolete asynchronous scan.
- Equal-height areas of the same terrain family share larger triangles. A change in material or elevation keeps the UO grid and its choice of diagonal. The compact ten-byte vertex also stores a slope estimate for weathered cliffs. Both sides of the detail boundary use the same distant-water shading.
- Ground takes priority over distant structures. A page is limited to 920 triangles and the outermost scenery is dropped first when the upload budget is full. A skyline approximates static building masses, stair supports, walkways and canopies. Small details, authored interiors, moving doors, animals and custom multis belong to the detailed view. A far silhouette can change when it enters that view.
- Missing terrain samples are skipped. With no available pages the compact sky remains visible. This avoids inventing land or a wall across an unloaded part of the map.
- A waterfall uses one continuous surface over stacked spray and water sprites. Adjacent tiles share heights and slope normals. Each connected cascade follows its own measured drop. Exposed rocks extend down to the local riverbed.
- Nearby materials draw on the local biome. Frost, forest, sand and coastal terrain affect the stone finish. Bevels, creepers and eaves respect the scenery budget. Rocks and reeds avoid covered water. Window lighting uses the covered sides of the building and glass rain checks exterior exposure. Leaf clusters and insects share the existing effect passes. The atmosphere stays within 384 fixed emitters per local scene.

### Diagnostics and regression checks

The graphics report includes `vistaRadius`, `vistaPages`, `vistaTriangles`, `vistaBytes` and `vistaCacheBytes`. The last two measure the uploaded vertex buffer and the cached page payload, respectively. Neither includes browser overhead, driver copies or the separate shared map block cache. `vistaBuildings` counts structural pieces. `vistaTrees` and `vistaWater` count sampled scenery, including cells that can be occluded or outside the current camera direction.

Run the fixture tests from the repository root with `pnpm --dir apps/client exec vitest run test/diorama-vista.test.js`. No extracted game art is needed for these fixtures.

With an installed browser and locally exported map data, the following commands open a disposable shard and run the visual route. The second command also requires the optional Originals pack.

```sh
node tools/audit/diorama-browser.mjs --trammel --horizon
node tools/audit/diorama-browser.mjs --trammel --horizon --originals
```

Append `--water` to either command for a shorter check at the falls. This run writes `water.json` beside the full report.

The browser audit uses High detail, verifies the active art set and origin, waits for the real terrain worker and distant pages, checks the upload ceiling and records a local report. The output folders are `artifacts/diorama/horizon/` and `artifacts/diorama/horizon-originals/`. Inspect the `-day`, `-sky` and `-night` views side by side. The images and generated reports stay outside version control.
