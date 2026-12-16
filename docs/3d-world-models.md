# Static world models

The terrain worker builds expansion floors, Gargish steps, half-tile corners, canal sections, carved panels, blossom trees, beds, shopware, treasure, wall decorations and miniature creatures from the local static dictionary. Shape families reuse materials and geometry. Several graphics can be rotations, animation frames or parts of the same model.

## Check the local maps

Run from the repository root with the exported TileData, static atlas metadata and facet files under `apps/client/public/assets`.

```sh
node tools/audit/diorama-world-models.mjs --strict --all-facets
```

Omit `--all-facets` to inspect a partial export. The command walks each indexed 8 × 8 block, checks offsets and counts every placement. It sends one example per distinct graphic through the building, path and prop passes at distances 0 and 18, with the local catalogue enabled. `--strict` fails for missing metadata, unknown omissions, relief fallback or a near-only model. Invalid blocks, non-finite vertices and triangle budget overflow also fail the run.

The local report at `artifacts/diorama/world-models.json` includes each art ID, placement count, facet bit mask, sample coordinates in `[facet, x, y, z]` order, triangle counts and any omission reason. The report stays outside version control.

| Local six-facet scan | Art IDs | Placements |
| --- | ---: | ---: |
| Geometry at both distances | 10,501 | 7,101,850 |
| Crown and trunk slices represented by a shared yew | 14 | 2,286 |
| Blank unnamed atlas entries | 129 | 10,101 |
| Technical markers and unused glyphs | 15 | 347 |
| No-draw records | 7 | 67,593 |
| Zero ID | 1 | 22 |
| Unresolved or relief-only | 0 | 0 |
| **Total** | **10,667** | **7,182,199** |

The earlier scan routed 1,734 IDs to sprite relief. Of those, 1,719 now produce geometry and 15 are technical markers. The renderers also retain small silhouettes for 415 graphics that formerly disappeared at distance 18. Those figures overlap.

The probe measures dictionary coverage. It cannot certify every camera angle, material, wall alignment, neighbouring tile combination or runtime frame budget. A dense scene can still reduce detail to make room for nearby actors and live items. The counts apply to the exported maps used in this scan. Standalone items, multis, custom shard art, actor animation and server spawns have separate lookup paths.

## Preview and regression tests

```sh
node apps/client/scripts/diorama-world-gallery.mjs
pnpm --dir apps/client exec vitest run test/diorama-world-models.test.js test/diorama-life.test.js
```

The offline Playwright gallery writes `artifacts/diorama/world/canal.png` and `artifacts/diorama/world/vault.png`. The scenes use staged layouts and the client WebGL renderer. They require a Playwright-compatible browser. The default channel is `msedge` and `DIORAMA_BROWSER` selects another installed channel. These previews do not depend on a server account, the optional graphics pack or a map export.

For in-game inspection, the local Ter Mur export contains two orientations of the large Gargish bed at facet 5, tiles `635–637, 3609–3611` and `728–730, 3356–3358`. The cherry orchard around facet 0, tile `1310, 551` exercises split trunk and blossom records. Use the report to find equivalent examples on a different export.

## Compatibility

Asset overrides take precedence. Blank names get special interpretations only when the local catalogue is enabled and their metadata matches the catalogue signature. An unrelated shard can keep the normal relief path. The renderer leaves the original atlas, map records, collisions, serials and network protocol intact.
