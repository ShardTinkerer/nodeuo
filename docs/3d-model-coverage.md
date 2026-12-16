# The 3D model catalogue

## Open the offline bestiary

Install the workspace dependencies and run `node tools/audit/model-folio.mjs` from the repository root. Open `artifacts/NodeUO-Bestiary/index.html` in a WebGL 2 browser. Keep the adjacent `models` folder, credits and license together. The guide uses the client renderer and local rig decoder. It needs no game data export, server, login or Originals art.

[![Crimson dragon in the local animation viewer](screenshots/living-bestiary.jpg)](screenshots/living-bestiary.jpg)

- Search for a definition such as `great-hart`, a decimal body ID or a hexadecimal number such as `0x32`. Select **Imported models** to limit the list to the 37 profiles with both versions.
- Choose **Show native model** to compare the motion on the other rig. Try **Turntable**, drag the scene, zoom with the wheel and drag the timeline to stop at a particular pose. Double-click to reset the camera.
- Change **Original colors** to **Cobalt** or **Jade** to inspect the color mask. The offline viewer uses example RGB colors. The game reads the active shard's hue IDs and local hue table.
- Compare `nature-fury`, `acid-slug` and `slime`. They share body 51. Compare `rock-mite` with `ant-lion`, then `parasitic-eel` with `snake`. A shared body number can represent very different creatures.
- For a live comparison, follow the [island tour](3d-island.md) and open the inspector with **Alt + left click**. Use **In game**, **Native rig** or **Procedural**. To publish an override, see [3D Studio](3d-studio.md).

## Inspect dyes in game

Open `[bestiary me` and try **Rider** or **Scholar**. Under **3D dye preview**, choose the outfit or a single equipped layer. Select a swatch or type a **Hue ID**. Try 33, 89 and 1153 with the classic palette. Use **↶** or 0 to see the server color again. For a creature, Alt-click it in the scene. The preview affects the disposable 3D figure only. It never writes to the item, the original sprite or the shard.

[![Previewing a creature hue in the Round Hall](screenshots/bestiary-hue.jpg)](screenshots/bestiary-hue.jpg)

The renderer samples column 24 of the local 32-column hue texture once per palette to choose a representative color. Metadata is the fallback when the image is unavailable. The 3D material keeps its own shading, so a lit surface can differ from a flat sprite. The shader and CPU renderer preserve eye highlights and contrasting fittings on native meshes. A creature predominantly made of metal or light can take a dye on that surface. Imported models without surface metadata use a luminance tint. A published override matching a specific hue keeps its chosen finish.

The native library stores per-face materials and diffuse occlusion on the vertices. Fur detail follows the mesh in its rest coordinates. Scales fade as they approach a pixel in size. Clothing, hide and metal have different highlight responses. Native animation uses a delayed neck and shoulder shift at rest and opposing chest rotation during a step. The server still owns movement and combat timing.

## What the counts mean

| Local data | Result |
| --- | ---: |
| Monster and NPC definitions | 1,173 + 466 |
| Body numbers in the registry | 378 |
| Registry profiles with distinct default meshes | 621 / 621 |
| Default selection by profile | 37 imported, 584 native |
| Additional script bodies, transformation profiles and anonymous defaults | 5 + 2 + 56 |
| Profile entries in the native index | 684 |
| Unique native files and sampled clips | 682 and 6,138 |
| Unique imported files and sampled clips | 37 and 295 |
| Files in both libraries combined | 719 |

A profile describes the body, family, trait, mark, costume and corvid flag. Multiple definitions share one silhouette. Every registry profile has a native file, including the 37 with an imported default. Two extra lookup entries reuse existing files. The [source credits](../apps/client/public/client-rigs/CREDITS.md) list the imported models and their authors.

Native meshes are generated from the project's procedural anatomy. The compiler refines curved surfaces, groups vertices by their movement across poses, estimates joint transforms and samples idle, walk, run, attack, hit, cast, block, dodge and death. It stores a compressed mesh and joint animation data in each `.rig`. The file name is the SHA-256 of the uncompressed payload. Serve these files as binary data. No UO graphics or source GLBs are required to load them.

The client checks local overrides first. The appropriate imported model or native skin follows. It retains live geometry for customized clothing, equipment, riding, seated characters, other gestures and ghosts. Distance, loading and the frame budget can reduce detail. The ordinary UO body and movement packets remain authoritative. If a shard supplies no usable name or definition, 43 definitions across 20 IDs can resolve to a different default family. A new custom shard can introduce bodies and art outside this survey.

The [wearable and item audit](3d-gear-models.md) covers 1,220 wearable IDs and 5,088 visible item IDs. The [six-facet scan](3d-world-models.md) covers 10,501 independently drawn static IDs. The new geometry paths for 971 item and 1,719 static IDs overlap by 441 IDs, leaving 2,249 distinct newly covered graphics. Procedural families can share shapes across orientations, colors and related items. These numbers measure geometry coverage. They do not measure targeting, unique hand-authored art or visual accuracy from every angle.

## Verify the library

Run from the root with a local game data export for the silhouette and registry checks.

```sh
node tools/audit/diorama-silhouettes.mjs
node tools/bake-native-rigs.mjs --check
node tools/audit/diorama-anatomy.mjs
pnpm --dir apps/client exec vitest run test/diorama-native-skins.test.js test/diorama-dye.test.js test/diorama-wear-dye.test.js test/diorama-dropped-dyes.test.js
node apps/client/scripts/smoke-rig-worker.mjs
node tools/audit/model-folio.mjs
node apps/client/scripts/smoke-model-folio.mjs
```

The read-only bake checks the index and decompressed digests. The anatomy audit checks all registry lookups, duplicate defaults, file references, moving joint data and three poses per native clip, including a distant mesh. Inspect `artifacts/sculpt/native-coverage.json` and `artifacts/sculpt/coverage.json`. The worker smoke test loads the imported library in a production browser bundle.

The anatomy audit also renders two contrasting dyes and restores the original colors for all 719 rig files. The browser check captures twelve staged poses in `artifacts/sculpt/after`. Use `--before` on the original build to capture a comparison set. For the live preview, run `node tools/audit/diorama-browser.mjs --island --quick --dyes`. Append `--originals` for a local Originals installation.

After changing a silhouette, refresh the silhouette report and run `node tools/bake-native-rigs.mjs` without `--check`. Review any obsolete digests reported by the anatomy audit before deleting them. Keep `apps/client/public/client-rigs/anatomy/index.json` and the referenced files together. Rebuild the offline viewer to see the changes.
