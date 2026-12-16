# A field journal for 2D and 3D

## A five-minute tour

1. Start with **Classic** art. If you have your own optional pack in `apps/client/public/custom/nodeuo-originals/`, select **Originals** on a second login. Art selection is independent of Enhanced 2D and 3D detail. Existing UO exports need no changes.
2. In the game, press **Alt+Shift+2 → View → Enhanced**. Choose **Tracks + weather**, **Schools + target** and **Pixel perfect**. Walk from dirt onto wet stone, try **Ctrl+wheel**, then cast **Heal** on yourself. Open **Field → Windows** and try **Nightfall** with a **Workshop** layout. A named layout is saved for this character. **Classic** and **Manual** bring back the conventional panel and placement controls.
3. Open your backpack and any nested bags. Choose **Field → View → 3D fitting room** or **Paperdoll → Gear → Fit**. Save the worn set, choose another garment and turn the model by dragging. Try a colour and switch **Show worn** on and off. **Reset** clears the preview. Only **Equip → Confirm equip** requests real changes. Test on a spare character first. Confirmed moves are ordinary inventory actions, and a rejected later move does not roll back earlier ones.
4. In Trammel, press **F8**. In **Tab → Display** set **Detail** to **high**, enable **Distant terrain** and **Ambient motion**, then close the menu. **T** switches between eyes and shoulder. **H** hides the HUD. **Enter** opens chat. **F8** returns to the map. Try **Widen view in close combat** in war mode with a nearby visible target. Reduced motion keeps the transition short and disables automatic combat widening.
5. On a disposable NodeUO GM Land instance with staff access, enter `[gmland britain`. Try `[go 1488 1760 -2` facing northeast across the harbour, `[go 1479 1696 0` looking up at the chimneys, then `[go 1434 1694 0` looking north at a bank window in the rain. Step inside at `[go 1439 1691 0` and listen. GM travel, weather and spawns require shard privileges. The [Trammel route](3d-horizon.md) also works on foot.
6. For a live close-up, go to `[go 1399 1626 28`, use `[spawnmob orc`, then `[go 1398 1628 28` and face north-northeast. Leave more space for a dragon. These are active creatures. Use the isolated shard. **Tab → Character → Bestiary & wardrobe** opens the local comparison.

For a side-by-side tour of the same worn outfits in town and in the character panel, see the [illustrated paperdoll and full-body camera](illustrated-paperdoll.md).

## What to look for

| Part | Feature | Scope |
| --- | --- | --- |
| I | Close models | Human portraits and eight creature families, with distinct faces, joints, coats and silhouette details. The [actor guide](3d-living-actors.md) covers the close pool and custom override priority. |
| II | Distance | Outdoor terrain and simplified static silhouettes from the active map extend to 44, 64 or 80 tiles on Medium, High and Ultra/Cinematic. Low and interiors without a horizon use the compact scene. |
| III | Architecture | Foundation courses, trim, eaves, masonry, regional wear and broken-up rooflines. Openings and bridge decks still follow the source geometry. |
| IV | Weight and movement | Banking, braking, paw contacts, reins, shoulders, hands and delayed cloth movement. The server still determines travel and action timing. |
| V | Landscape | Tree lines, vegetation, boulders, shorelines, waterfall spray, chimney smoke, leaves and insects share scenery budgets. |
| VI | Interiors and sound | Glass, indoor shade, dust, light under furniture, sheltered rain, creaking boards and occasional room chatter. Local synthesized cues follow sound volume and scene conditions. Chatter requires nearby visible people. |
| VII | Clothing | Layer-aware collars, sleeves, headwear, footwear, materials and dyes. Wear requires known durability data. Some combinations can still intersect in extreme poses. |
| VIII | 2D visibility | Integer zoom stops, adaptive text and panel-aware placement, with precise targeting using **Alt+wheel**. |
| IX | 2D weather | Surface-specific footprints, hoofprints, spray, dust, moving cloud shade and local mist. All are presentation effects with a limited lifetime. |
| X | Fitting room | Compare known gear and properties without lifting it. Preview hues are local. Applying an outfit never sends a dye action. The shard can reject an equip request. |
| XI | Window layouts | Local workspace presets and saved layouts, plus Amber and Nightfall finishes for supported backgrounds. Server button IDs, layout coordinates and responses are preserved. |
| XII | Spell feedback | School-specific trails, targeting and interruption cues for recognized casts. The [2D guide](2d-enhanced.md) describes the 155 configured spell IDs and fallback behaviour. |
| XIII | Camera | Map scale, isometric approach, shoulder and eyes share one reversible path. Held movement uses the ordinary step queue. Combat widening is optional. |
| XIV | Performance | A bounded strip of map requests ahead of travel, local material reuse, distant idle pose reuse, a reflection cache and tracked GPU allocation estimates. |
| XV | 3D Studio | Two synchronized model views, original 2D art when available, real static map samples, material groups, a review queue and motion diagnostics. |

## Review an asset

In the admin panel, open **3D Studio**, select a model, wait for its geometry to load and choose **Field review & materials**. Select the castle bridge and rainfall. Drag either view to orbit both, turn the wheel to zoom, and move the pose slider. Compare the draft with the loaded mapping, the procedural default or a matching saved checkpoint. Locations use a read-only sample of Trammel terrain and statics. Live actors and private inventory are absent.

- **Use in draft** transfers a single surface choice to the editor. Follow the [usual publication and rollback procedure](3d-studio.md).
- With a clean editable mapping, open **Material groups** and choose a family, pack, shape or material. Inspect the matching published mappings. Incompatible materials are unavailable. **Review group** lists the proposed IDs. **Publish** and its confirmation write the selected changes together under the existing revision check. The bundled art and rig files remain unchanged.
- **Review queue** highlights potential issues in the loaded catalogue and bundled index. **Scan motion & fit** checks the selected rig's clip frames for floor crossings, large steps, seams and suspect socket positions. These are screening heuristics. A hand touching a chest can be intentional, and the check cannot certify arbitrary cloth or mesh intersections. **Save JSON** exports the local results.

## Performance and compatibility

**Tab → Display → Measure 4 s** samples frame intervals in the current scene. Move through a busy area for a representative sample. Try Balanced or Performance when needed. For a clean art comparison use the **Detail** selector. The combined **2D + 3D** preset also changes some 2D settings.

The optional horizon reads only existing local land and static blocks. It adds no target IDs, NPC visibility or collision surfaces. Hues, inventory, casts, combat, movement and responses to server windows still use the existing protocol. The geometry is a reconstruction. An object can change detail as it crosses the near boundary. The assessment used NodeUO's temporary shard and protocol tests. It does not certify third-party emulator combinations.

In a five-minute development run of the mounted bridge route in rain, Edge on a GeForce RTX 4080 at 1440 × 940 recorded 18,082 frame intervals over 171 crossings. The median was 16.7 ms, p95 was 16.8 ms and the longest interval was 33.4 ms. Three-second samples showed no terrain gaps or worker fallbacks. The memory checks compare sampled floors, with 24 MiB tolerance for tracked graphics allocations and 96 MiB for JS heap. Graphics estimates omit driver allocations and do not measure total VRAM. A CPU-only SwiftShader smoke run was slow even on Low. It is not representative of integrated graphics. An integrated GPU was unavailable for this run.

## Reproduce the local gallery

Run from the repository root with dependencies, exported map data, Edge and both local art sets installed. The checks use disposable worlds. Inspection and rollback tests use a private admin instance. The two art runs are independent. Actors and weather can differ. The 2D projectile, interruption, timings and trail demonstrations use controlled inputs. The Heal target sequence, travel and outfit changes use server replies.

```sh
node tools/audit/diorama-browser.mjs --trammel --horizon
node tools/audit/diorama-browser.mjs --trammel --horizon --originals
node tools/audit/diorama-browser.mjs --portraits
node tools/audit/diorama-browser.mjs --portraits --originals
node tools/audit/diorama-browser.mjs --play
node tools/audit/diorama-browser.mjs --play --originals
node tools/audit/diorama-browser.mjs --runway
node tools/audit/diorama-browser.mjs --runway --originals
node tools/audit/enhanced-2d-browser.mjs
node tools/audit/enhanced-2d-browser.mjs --originals
node tools/audit/model-studio.mjs --review
node tools/audit/model-studio.mjs --rig --review
node tools/audit/visual-tour.mjs
```

Open `artifacts/visual-tour/index.html` locally. Choose a scene or use the arrow keys. **Compare** reveals a draggable split between the art sets. Follow a resolution link for an original PNG. Keep the sibling artifact folders together. The gallery and screenshots are local outputs.

Use `node tools/audit/diorama-browser.mjs --endurance` for the five-minute patrol or add `--short` for a separate short report. Use `--runway --software` for a CPU-only launch and exit check. Avoid comparing its frame timings with GPU runs.
