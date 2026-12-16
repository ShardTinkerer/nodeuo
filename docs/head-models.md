# Close character heads

The illustrated paperdoll, fitting room, creation preview, roster, conversations, admin previews and close world models use a locally fitted head. UO layers 11 and 16 provide independent graphic IDs and color ramps. Headwear comes from layer 6. The face is a stylised interpretation. It uses no photograph or remote identity service.

## Source and redistribution

The geometry in [head-data.js](../apps/client/src/renderer/head-data.js) is derived from the [MakeHuman hm08 base mesh](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj) and four [adult macro targets](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/targets/macrodetails). The files are `caucasian-male-young.target`, `caucasian-female-young.target`, `caucasian-male-old.target` and `caucasian-female-old.target`. All four morphs and the base asset carry an explicit [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) dedication.

Credit to the MakeHuman Team, Data Collection AB, Joel Palmius and Jonas Hauquier, with original target work by Manuel Bastioni. See the [upstream asset license](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md) and [MakeHuman licensing guide](https://www.makehumancommunity.org/about/license.html). Only the graphics data was used. No MakeHuman software, user-contributed clothing or textures are bundled.

## Hair and facial hair

NodeUO builds the hairstyles and facial hair locally from procedural surfaces. No downloaded hairstyle mesh, texture or exported UO image is packaged with these shapes. The crown, parting and nape share a surface. A second set of tapered locks follows the temples and collar. Braid and tail tips respond to stride, while a speaking jaw moves the chin independently of the moustache. The same fibre shader reads lock coordinates in the world and portrait. It drops subpixel detail at distance. The geometry stream retains its nine-float layout.

The client identifies headwear and hairstyles by graphic before trying optional English tile names. Some Heritage styles use the closest existing silhouette. Distant figures use simpler geometry. The rules also allow separate horn and jaw colors on gargoyles. See [the salon and fitting room](illustrated-paperdoll.md#hair-beard-and-headwear).

To reproduce the style sheets and a controlled in-game comparison, run the following commands in order. The Originals passes need a local copy of the optional pack. The browser test uses a disposable shard and verifies the actual item IDs, colors and fitted mesh before and after removing a visor.

```sh
node tools/audit/face-studies.mjs --styles
node tools/audit/face-studies.mjs --hair
node tools/audit/diorama-browser.mjs --hair-portraits
node tools/audit/diorama-browser.mjs --hair-portraits --originals
node tools/audit/diorama-browser.mjs --hair-portraits --female --one-look
node tools/audit/diorama-browser.mjs --hair-portraits --female --one-look --originals
node tools/audit/hair-gallery.mjs
```

Open `artifacts/diorama/hair/index.html` to compare the live paperdoll, world and fitting room. The files are local test output.

## Adaptation

The [baker](../tools/audit/bake-heads.mjs) verifies hashes at a pinned revision, isolates the exterior half head along landmark loops and aligns all morphs to the same eye, chin and crown heights. It quantizes coordinates, triangulates the source quads and simplifies two indexed variants with fixed seams and feature landmarks. The runtime mirrors the half head, computes smooth normals, adapts the neck, varies the jaw and brows by visual seed, shapes elven ears and gargoyle features, and adds colour, eyelids, irises, jaw movement and gaze. The expression cache retains up to 14 half heads. The art set, item hues and outfit remain independent of the facial seed.

| Use | Triangles in the head surface |
| --- | ---: |
| Portrait | 5,816 |
| Close player | 2,240 |
| Close NPC | 1,380 |

The counts exclude eyes, accessories and the body. The six playable body IDs are 400, 401, 605, 606, 666 and 667. Distant figures, crowded scenes, offline skin bakes and stone statues retain their compact models. Custom model mappings still take priority. The production scenery worker omits the detailed face module. The client never connects to MakeHuman or GitHub during play.

## Checks

From the repository root, `node tools/audit/bake-heads.mjs --check` compares a fresh bake with the tracked geometry. The first run downloads the five source assets to the ignored `artifacts/diorama/mh/` folder. Add `--offline` to require cached inputs. Omit `--check` to rebuild after changing the baker.

```sh
pnpm --dir apps/client exec vitest run test/diorama-head-mesh.test.js test/diorama-human.test.js
pnpm --dir apps/client run build
node tools/audit/head-worker.mjs
node tools/audit/face-studies.mjs
```

The worker test checks bundle duplication and compares a production worker scene with the main-thread mesh, including a stone statue. The face study writes 24 WebGL 2 views to `artifacts/diorama/head-study-after.png`. Run it with `--before` before changing the model, then with `--compare` after the change to generate `heads-before-after.png`. Browser checks use Edge by default. Set `BROWSER_CHANNEL` to another installed Chromium channel if needed. See [the wardrobe tour](illustrated-paperdoll.md) for a live two-pack comparison.
