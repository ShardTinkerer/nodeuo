# Bestiary Island and the Round Hall

## A five-minute tour

1. Start **GM Land** from the control panel. Join the sandbox and enter `[gmland bestiary` in game chat. Face north. Double-click the wolf to open the island guide. Choose a pose or a destination. The guide uses the standard server gump and animation packets.
2. On the web client, **Alt + left click** a visible figure or enter `[bestiary` on the 2D map. Drag across the model to turn it. Zoom with the wheel, then double-click to reset. Pick **Walk**, **Attack** or **Fall** and try **Pause**, **Step** and the timeline. Compare daylight, sunset and midnight.
3. For an animated skeleton, enter `[gmland bestiary crypt`, then `[bestiary`. Enable **Joints**. The right pane uses your local base body and the closest available native action. It omits equipment and can have fewer frames. Procedural models offer **Bounds** instead of joints. Missing native frames are reported in place.
4. Type `[bestiary me` and try **Scholar**, **Warden** and **Rider** on a living human. Toggle **Equipment** to inspect the silhouette. These are local fittings. They do not equip an item, mount a horse or change a save. The paperdoll also offers **Gear → 3D → Inspect**.
5. Press **Esc**, then **F8**. Face north and use **H** for an unobstructed view. In first person, aim at a creature and Alt-click. Alternatively choose **Tab → Character → Bestiary & wardrobe**. Use **F8** to return to the map. Enter `[gmland gate` to leave the island.

The island uses ten viewing locations on the existing Green Acres meadow. The landing moves your character. The ring of water, scenery, equipment and performers are private projections, with no AI, loot or combat. Leaving the viewing area, switching stages or entering `[gmland bestiary stop` retires them. Stopping alone keeps the character at the landing. The real-creature commands in the [wildlife guide](3d-fauna.md) have different consequences.

## Ferry destinations

Append the key to `[gmland bestiary`, for example `[gmland bestiary dragons`.

| Key | What to look for |
| --- | --- |
| `forest` | Timber wolf, grey wolf, hind, fox and crow. Compare procedural and skinned movement. |
| `marsh` | Spider, lizard, snake and alligator. Compare ground clearance. |
| `crypt` | Skeleton, zombie, lich and mummy. Compare the skeleton's attack takes in the admin editor. |
| `orc` | Compare the silhouettes at the camp. |
| `dragons` | Compare horn shapes, idle breathing and wing proportions. |
| `stables` | Compare the unmounted horse, mounted ranger, cattle and llama. |
| `academy` | Inspect casting poses and equipment. For actual spells see [Schools of magic](3d-schools.md). |
| `armour` | Compare clothing and armour, then change the wardrobe preview. |
| `arena` | Turn the dinosaurs through a full circle. Compare stride lengths, attacks and falls. |
| `crowd 100` | Use 10, 30, 60 or 100 figures. The default is 30. Select **High** or **Ultra** to display the full hundred plus the player. |

## Movement, magic and authoring

- The [riding guide](3d-riders.md) covers reins, hands, shoulder view, riding and dismounting. Near the camera, supported legs use a two-link solve to follow the gait and grade. Extreme changes of height and fast strides can still slip.
- Observe the animals at rest, then compare their movement in rain. Ground contacts can throw dust, snow or water. A bridge above water should stay dry. A pose in the Round Hall has no combat consequences.
- Select a school and spell in first person. Use **C** to request a cast and **Q**, **G** or **R** for a visible actor, the ground or yourself when prompted. The shard decides availability, costs and results. Some shards provide no identifying spell number, so anonymous effects may keep their generic appearance.
- Staff can open **3D Studio** from the inspector. In **Skeleton → Graph → Attack**, choose **Next take**. Inspect the joint cloud, scan the clip, then preview the distant mesh. [Studio instructions](3d-studio.md) cover action contacts, blending, compatible motion transfers, publishing and rollback.
- On a creature with an installed native model, switch **In game → Native rig → Procedural**. Compare the imported skeleton or great hart with the local anatomy and live procedural pose. [Model sources and counts](3d-model-coverage.md) include all 37 imported models. Details depend on the name and body information supplied by a shard.

## Development checklist

These are development milestones. They do not change the client version advertised to a shard.

| Area | How to check it |
| --- | --- |
| 2.1 · I · Creature identities | Compare the grey wolf with the timber wolf at Whisperwood. Check names and body IDs in the inspector. |
| 2.1 · II · Skinned animals | Inspect the hind, horse, cow, bull and grey wolf up close. Check the gait against the local sprite. |
| 2.1 · III · Large creatures | Rotate the dinosaurs in the hall. Compare wing, throat and horn proportions at Wyrmwatch. |
| 2.2 · IV · Action transitions | In the editor, alternate the skeleton's attack takes and edit the run-to-attack blend. |
| 2.2 · V · Foot contact | Scan a walk cycle, adjust tiles per cycle and compare a slope with level paving. |
| 2.2 · VI · Idle behaviour | Watch the crow, spider and resting mammals. In town, compare a guard and an innkeeper across shifts. |
| 2.3 · VII · Riders | Look down at the reins and compare a walk with a gallop in shoulder view. |
| 2.3 · VIII · Equipment and hands | Inspect Scholar and Warden, then compare the occupied and free hand on a real mount. |
| 2.3 · IX · Combat reactions | Use the crypt poses and compare hit, block and fall timing in the inspector. |
| 2.3 · X · Casting | Compare hand poses in the five schools and watch for release effects from the server. |
| 2.3 · XI · Surfaces | Compare wet materials, snow and dust. Check ground contacts on a raised bridge. |
| 2.4 · XII · Model loading | Run the worker check with both decoding paths and corrupted input. |
| 2.4 · XIII · Crowds | Compare 10, 30, 60 and 100 actors. Focus one while changing distance. |
| 2.5 · XIV · Studio | Review joint motion, transfer a compatible take and preview a previous mapping. |
| 2.5 · XV · Inspector | Compare native and 3D poses, local equipment and the light presets. |
| 2.5 · XVI · Private stages | Enter each district. Exit and check that the figures and their equipment disappear. |

## Performance checks

Type `[frametime` on the 2D map to show or hide a local 240-frame window. Follow the same path twice and reverse direction. Look at p95 frame time, visible chunks waiting, the oldest wait and the queue. The monitor counts long frames that coincide with loading. It cannot attribute a stall to a specific asset. The streamer prioritizes visible tiles and can prepare up to two extra chunks per update along the leading edge while below its queue, memory and frame-time limits.

The 3D client loads models on demand. A worker validates and prepares the meshes where supported. The fallback runs locally. Close the preview to release its WebGL resources. On a slow device, reduce **Tab → Display → Detail** before trying the crowd. The distant mesh and crowd budgets can reduce detail even when a model is installed.

### Scope of the checks

The local silhouette audit covered 1,639 definitions and 621 distinct geometry profiles. It found no missing or invalid geometry. Without names or other identifiers, 43 definitions share 20 ambiguous IDs. The client can choose a deterministic fallback in those cases. This audit cannot judge likeness.

In one stationary Edge sample on an RTX 4080 at 1440 × 940, High detail with rain and 100 projections plus the player submitted 78 draws of the scene in 2.61 seconds. The 95th percentile interval between submitted frames was 36.1 ms. The browser animation callback interval was 19.7 ms at the same percentile. These are different measurements. This test mostly stresses visible geometry and does not simulate 100 moving players or their network traffic.

In a separate eight-cycle open and close check, the measured heap after forced garbage collection went from 90.05 MiB on cycle two to 91.04 MiB on cycle eight. Backing storage stayed at 311.76 MiB. This short run does not measure GPU memory or establish long-session stability.

### Reproduce locally

Use a development checkout with the dependencies and local UO data prepared as described in the [main README](../README.md). The browser survey starts a disposable lab. Run the Originals variant only with that optional art directory installed.

```sh
node tools/audit/diorama-silhouettes.mjs
node apps/client/scripts/smoke-rig-worker.mjs
node tools/audit/diorama-browser.mjs --island
node tools/audit/diorama-browser.mjs --island --originals
node tools/audit/diorama-browser.mjs --island --crowd
node tools/audit/diorama-browser.mjs --island --cycles
node tools/audit/diorama-browser.mjs --island --turntable
node tools/audit/diorama-browser.mjs --endurance --short
node tools/audit/diorama-browser.mjs --play
node tools/audit/diorama-gallery.mjs --island
```

Screenshots and measurements go to `artifacts/diorama/island/`. The turntable produces a silent WebM. The gallery can use this file directly or pick up a newer MP4 conversion with the same base name. The offline gallery in `artifacts/NodeUO-Island/` includes available captures only. Wildlife, riding, spell and studio studies are separate optional runs. For distribution keep the bundled credits with the gallery and check your rights to any game artwork shown.
