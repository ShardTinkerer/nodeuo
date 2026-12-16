# The illustrated paperdoll

## Try a portrait

1. Open your own **Paperdoll**. If you see the compact panel, press **Gear**. Keep the expanded layout open and choose **2D**, **Art** or **3D** in the top row. A fresh profile opens in 2D. The browser remembers the last portrait style. **Classic** in the upper left restores the compact layout.
2. **2D** draws the selected pack's equipment layers. **Art** shows a shaded figure against a regional backdrop. **3D** uses studio lighting. Drag across the figure or press the arrows to turn. Press **Zoom**, **Face** and **Full** in sequence, or use the wheel. **Inspect** opens the model viewer.
3. Choose **Fit**. Select a slot, try an item from a bag you have opened and choose a preview dye. Zoom follows the selected slot. Use **Show worn** to compare and **Reset** to clear the draft. The preview swatches never dye an item on the shard. **Equip → Confirm equip** requests real inventory moves. A rejected move can leave earlier moves in place.
4. Go outdoors and press **F8**. Under **Tab → Display** enable **Center character with hidden HUD (T then H)**. Close the menu, press **T** to switch from eye level to shoulder view and **H** to hide the HUD. Turn the camera around the character and use the wheel to frame the outfit. **H** restores the HUD and shoulder offset. The camera still retracts at walls. Move into the open for a full-length shot.
5. For character creation, the roster, NPC conversations and admin previews, follow [Character portraits](character-portraits.md). Standard UO rosters provide names. A saved appearance on this browser becomes available after entering the world. The creation preview uses a provisional facial variation until the server assigns an identity.

## Hair, beard and headwear

- **New character → Appearance** offers independent hair and beard colors for supported bodies. The same separation applies when changing race. Choose a style first if the slot is empty.
- **Paperdoll → Gear → Fit** lets you select **Hair** or **Beard** and a swatch or a numeric UO hue. **Hide helm** temporarily uncovers the head. These controls are local, including when confirming an outfit. Preview hues never travel with an equip request.
- On NodeUO, type `[face` to open the salon or `[face beard` to jump to facial hair. The button changes take effect immediately. Select a new style to keep the current dye. **Bald** and **Shave** remove the corresponding appearance item. Pick **Hair** and hue 1110, then **Beard** and hue 1135 to see two distinct shades. The rows of accent and natural colors are specific to this shard. On other shards, use their normal in-game dye or stylist.
- The NodeUO hair stylist also understands `dye hair 1110` and `dye beard 1135`. This NPC charges 3,000 gold per service and accepts natural hues from 1102 through 1149. Staff can open `[face npc` and target a non-player character.
- Try a cap, an open helmet and a closed visor. Caps leave the nape exposed, an open helmet keeps the beard, and a full visor hides both. Take it off to recover the same colors. This visibility rule changes the rendered layers only.

## What changes with the art pack

Classic and Originals share the procedural body, wearables and dye logic. The pack supplies the native 2D artwork, equipment icons and available textures for the world. Lighting, distance and pose can change the appearance of a hue. Unknown or custom items may share a silhouette with other items on their layer. Published model mappings can supply a different shape. The client never writes to the exported assets or requires the private pack to open a portrait. Portrait controls and photo framing use local state. No new UO packets are required.

## Rendering

| Area | Behaviour |
| --- | --- |
| I · Body | The close model follows a weight-bearing leg and a forward arm. The body, hand joints, fingers, face, hair and ear shapes vary with appearance. Elves have pointed ears. Gargoyles have horns and wings. A transformed character uses the transformed body. |
| II · Outfit | The renderer builds leather edges and stitching, linked mail, plates, fabric folds, buckles, jewellery, footwear, held items and cloak details from the equipped layers. The material shader is shared with the world. |
| III · Portrait | The orthographic pass uses depth shadows, contour shading, fill light and a separate backdrop. The paperdoll renders at three times the logical dimensions and resolves pairs of pixels on each axis before uploading to Pixi. Zoom follows eye geometry even under tall hats. The backdrops are regional illustrations selected from local art, with a fallback for other maps. |
| IV · Shared appearance | The portrait, fitting room, creation preview, roster, conversations, admin and world use the same body and outfit builders. The pose, camera, environment, rendering tier and data available on each screen can differ. The native paperdoll and conversation illustrations remain available. |
| V · Cost | Turning and zooming reuse the geometry. A single WebGL 2 surface serves portraits. The backdrop is cached separately. Breathing, blinking and cloth motion pause on slow draws, hidden panels and reduced motion. The software fallback supports turning, zoom and depth without the GPU material effects. World geometry scales with detail tier and distance. |

The portrait builder has an 80,000-triangle ceiling. The four gallery outfits with the [fitted MakeHuman head](head-models.md) use 24,208–33,312 triangles in the paperdoll. These are sample counts. They vary with worn items, attachments, model overrides and available crowd budget.

## Reproduce the gallery

Run from the repository root with the exported game files and the browser setup used by the [field journal](visual-tour.md). The route launches a disposable shard, equips items through the server and captures the expanded paperdoll, fitting room and 3D world. The second pass requires the private Originals pack.

```sh
node tools/audit/diorama-browser.mjs --atelier-portraits
node tools/audit/diorama-browser.mjs --atelier-portraits --originals
node tools/audit/atelier-gallery.mjs
```

For Classic alone, run the first command and then `node tools/audit/atelier-gallery.mjs --classic-only`. Open `artifacts/diorama/atelier/index.html` locally. Switch art sets, use the arrow keys to change outfit and click an image for its original PNG. The paired gallery verifies body IDs, worn item IDs, layers and hues before composing matching shots. Captures and the gallery stay under the ignored artifacts directory.

| Look | Trammel location | Staff command on a disposable shard |
| --- | --- | --- |
| Leather | Castle bridge | `[go 1406 1626 28` |
| Chainmail | Smithy | `[go 1479 1696 0` |
| Plate armour | Britain street | `[go 1444 1698 0` |
| Mage | Harbour | `[go 1488 1760 -2` |
