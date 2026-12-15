# First person and diorama views

## Your first walk

1. Open the NodeUO web client in a browser with WebGL 2 support and enter the game. In GM Land with the Town layout, type `[gmland gate`.
2. Press **F8** and turn north towards the portal. Drag with the left mouse button to look around, or press **M** to look around without holding the button.
3. Face east, walk a few tiles with **W**, then look northwest. After sunset the lamps and portal light up the square. Press **H** to hide the interface for a screenshot.
4. Press **Enter**, type `[gmland market`, then press **Enter** again. The camera follows your character to the market. Try `[gmland lamps` or `[gmland frost` next.
5. Press **F** to see the town from above. Press it again to return to first person. **F8** takes you back to 2D from either camera.

The commands `[fps`, `[3d eyes` and `[3d fps` open the first-person view. Use `[3d` or `[diorama` to start in orbit view. The web client handles these commands locally, so you can also try them on other emulators. Commands starting with `[gmland` require NodeUO's test world.

**Fly between views.** Press **F8** to zoom toward your character, turn with their gaze and settle at eye level. Press it again to pull back, even during the approach. Choose a different shortcut or **Off** under **Options → Input → Switch 2D / 3D view**. Existing macros and key bindings take priority. Finish targeting, dragging an item or editing text before switching.

**Mouse wheel.** Enable wheel zoom, point at the map, hold **Ctrl** and scroll up one step past maximum zoom. Reverse by holding **Ctrl** in first person and scrolling down past minimum zoom. The gesture ignores game windows. Reduced motion in the client or operating system replaces camera travel with a short crossfade.

**Chat in either camera.** Press **Enter** or click **Chat**. Typing releases mouse look and stops movement. The same chat bar handles channel selection, line history and the shard's command catalogue in both 2D and 3D. Type `/where` to see your coordinates. Try **[** followed by `gml` and **Tab** on GM Land. Use **Esc** to discard the line. Commands that open a full game window, such as `[gmland`, return to 2D so you can use the window.

**Weather and light.** Both cameras follow the shard's clock, lighting and weather. Staff can set conditions through GM Land's **Weather** tab. Rain and snow appear outdoors in first person.

**The game keeps running.** Walking changes your character's position on the server. Switching views, looking around and rotating the diorama leave your character in place. Start in a safe area.

## Controls

| Key or gesture | Action |
| --- | --- |
| **F8** | Enter first person from 2D or return to 2D from either 3D camera. |
| **Enter**, **[**, **/** | Open chat, start a shard command or start a slash command. Press **Enter** to send. |
| **↑**, **↓**, **Tab** in chat | Browse sent lines or complete a shard command. |
| **W A S D** | Move relative to the camera in the eight UO directions. Your character may spend the first step turning. |
| **Shift** + movement | Run according to the shard's rules. |
| **E** | Use a nearby door when the prompt appears. The server checks access. |
| **U**, **Y** | **U** interacts with the character or world item under the reticle, mounts an animal or dismounts if nothing is targeted. **Y** dismounts even with a target under the reticle. |
| **X**, **V** | **X** enters war mode and attacks a living target. **V** switches between war and peace. |
| **1**, **2**, **3**, **4** | Select Heal, Magic Arrow, Fireball or Lightning. The spell menu lists all 64 Magery spells across eight circles. |
| **C** | Attempt to cast the selected spell. Wait for the server to request a target. |
| **Q** or a quick click | Target the character, item with a serial number or visible spot under the reticle if the spell allows it. |
| **G**, **R** | **G** targets the ground for an area spell. **R** targets yourself. |
| Drag or arrow keys | Look around or rotate the diorama. |
| Mouse wheel or **+** and **−** | Zoom in or out. |
| **M** or double-click | Capture or release the mouse in first person if the browser allows it. |
| **F** | Switch between first person and orbit view. |
| **Reset** | Restore the camera position, angle and zoom. |
| **Refresh** | Reload nearby scenery. |
| **H** | Hide or show the interface. Double-clicking also restores hidden controls. |
| **Esc** | Release the mouse, close a container, cancel targeting or return to the isometric view. |

## Things to try in GM Land

1. **Riding.** As an Admin, stand in an open area and enter `[mounts horse`, followed by `[fps`. Look east and slightly down at the horse beside you. When its name appears below the compass, press **U**. Ride a few tiles, look away from other targets and press **U** again. In regular play you need a mount the shard allows you to ride.
2. **Combat.** Return to 2D and enter `[gmland arena`. Open `[gmland`, choose **Creatures** and place an orc in the arena. Enter `[fps`, look at the orc, select **3** and press **C**. Press **Q** when prompted for a target. Try **X** at close range and then **V** to leave war mode. Leaving 3D alone does not end combat.
3. **Healing.** Choose **1**, press **C** and then press **R** when prompted for a target. The mana cost in the menu is an estimate. The server sets the requirements, range, damage and cost. Use a character with Player privileges to check mana and reagent consumption.
4. **Night market.** In the Town layout, enter `[gmland thieves` and walk four tiles west. An Admin can also use `[go 5706 1194 0` on Trammel. Enter `[fps` and look west (270°) and about 30° down at the wooden chest. Press **U** within two tiles of the chest. The lid opens when the server responds. **Take** moves the selected stack to your backpack. **Open in 2D** opens the full container window. **Esc** closes the chest. A fresh chest includes 37 gold coins. All players share its contents.

After updating, restart GM Land with the Town layout. When an older save first loads town revision 5, the market appears only if its spot is clear. The market chest is separate from the three locked practice chests. Opening it again does not replenish the contents.

See the [screenshot gallery](../README.md#screenshots). In first person, open **Camera** for **Reset** and **Refresh**.

## How the client builds the scene

- `diorama-model` samples a 51 × 51 tile area and an extra row of corner heights. The centre moves every four tiles. `diorama-stream` reuses the client's block cache, responds to changes in items and houses, and discards late results after a long teleport. The network update range stays the same.
- `diorama-buildings` and `diorama-roofs` assemble walls, openings, floors, stairs, roofs and ships from map components, multis and house designs supplied by the server. Doors sent as separate objects take priority. One tile equals one horizontal unit. Seven UO Z units equal one vertical unit.
- `diorama-worker` builds the scenery mesh off the main thread and passes the buffer to WebGL 2. If the browser blocks the worker, the client builds the geometry on the main thread. A separate buffer for moving characters lets the client animate them without rebuilding the town.
- `diorama-gl` draws the scene with materials generated in the browser, a shadow map and up to twelve nearby light sources at once. If the frame rate stays low, the client reduces the rendering resolution. Closing the view releases GPU resources and stops the worker.
- `diorama-walk` uses the client's regular movement system, including prediction, server acknowledgements and corrections. The camera follows changes in elevation, interpolated steps, mounts and ghost state. The UO protocol and exported artwork stay unchanged.
- `diorama-local-art` builds materials for wood, masonry, brick, roofing, paving, grass, rock, soil and sand in memory. When you select Originals, it reads the corresponding files from the private library. It fills any gaps from one page of the local Classic atlas and uses procedural patterns if that data is unavailable. It never modifies the source images.
- `diorama-visibility` groups scenery triangles into cells six tiles across. The first-person camera skips cells outside the frame and draws nearby cells first. The depth buffer discards hidden fragments. The GPU renders instances of precipitation and dust. Lower quality settings reduce their number and shading cost.
- `diorama-light-field` computes lamp shadows from wall orientation and door state. Light range is approximate. Orbit view hides vaulted ceilings. Dungeons use the client's reverb when ambient audio is enabled.
- `diorama-actions` compares where a ray from the reticle hits characters and scenery. A wall in front of a character blocks selection. `diorama-effects` responds to incoming animations, effects and damage. The system's reduced motion setting disables hand gestures, brief flashes and elaborate particle effects.

## Scope and limits

In first person you can fight, select targets, operate doors and quickly take items from nearby world containers. Full backpack management, building, trade, conversations and other gumps require the isometric interface. Static map objects have no serial number, so giving one a model cannot make it interactive. The server decides collisions and access rights. Using a container and lifting and dropping items use standard UO packets.

The client interprets 2D data procedurally. Related creatures share skeletons, and distant figures have fewer details in a crowd. Rare creatures and equipment may have approximate shapes. The client may omit some decorations. Distant scenery on the horizon is decorative. In [3D Studio](3d-studio.md), admins can assign a model to an item, creature or building ID and restore its default appearance later.

The renderer combines procedural models with 32 KayKit models adapted to the client's materials. The [CC0 sources and licences](../apps/client/src/renderer/props/README.md) include optional instructions for rebuilding them. The client needs no external model downloads during play. For some unrecognised decorations, it builds simplified shapes from local artwork and dimensions.

Each area allows up to 210,000 triangles for scenery, 60,000 for characters and 59,000 for moving parts and simplified decorations. The client samples up to 9,216 objects, 80 characters and 32 multis. The browser test’s **ms mesh** counter covers data collection and geometry preparation on the CPU. Frame time and network latency are separate measurements.

## Browser tests

Run `pnpm audit:diorama` from the repository root. The test starts a temporary GM Land instance and opens Edge. It checks both cameras, lighting changes, input isolation, crossing the sampled area's boundary with server position confirmation, teleporting to a house and reopening the view in other districts. It saves screenshots to `artifacts/diorama`. Local world and building data are required.

Run `node tools/audit/diorama-browser.mjs --play` to check mounting, dismounting, targeting an orc, hitting it with Fireball and toggling war mode. By default, both tests block access to the private art pack. Add `--originals` to test with the installed pack. Set `BROWSER_CHANNEL` to use another installed Chromium channel.

The `--profile` option measures client performance in the isometric view, in each 3D view and after returning to 2D. See the [performance report](audits/client-performance-2026-12-15.md) for results and reproduction steps.

### Models and camera

- `node tools/audit/diorama-browser.mjs --controls` checks the view shortcut, server lighting and weather, speech, command input, travel in both cameras and 2D chat history.
- `node tools/audit/diorama-browser.mjs --passage` checks transitions in both directions with the mouse wheel, position preservation, **Esc** and reduced motion.
- `node tools/audit/diorama-browser.mjs --props` opens a chest, checks the change in backpack gold, closes the chest and verifies the handoff to 2D. It then captures six locations on Trammel by day and night. Repeat with `--originals` if you have the pack.
- `node tools/audit/diorama-coverage.mjs` checks geometry generation for each static art ID on Trammel. The report at `artifacts/diorama/coverage.json` includes occurrence counts and sample coordinates. Geometry checks cannot assess visual quality.
- After both `--props` runs, run `node apps/client/scripts/diorama-creatures-gallery.mjs` and `node tools/audit/diorama-models-gallery.mjs`. Open `artifacts/NodeUO-Models/index.html`. The gallery labels staged demonstrations separately from captures of live server sessions. It includes local model studies and the video at `artifacts/diorama/passage/Moonwell.mp4` if available.

### Trammel tour

If you have permission to use `[go`, press **F8**, then **Enter** and type a command from the table. Use the compass to set your heading. Press **H** to hide the interface in first person. Press **Enter** to reopen chat for the next destination.

| Location | Travel command | Heading and what to check |
| --- | --- | --- |
| Britain bridge | `[go 1406 1626 28` | 270°. Hold **W** until X = 1393. Check both gates and the change in elevation from 28 to 30. |
| Courtyard | `[go 1385 1625 30` | 270°. Walk up the stairs. |
| Docks | `[go 1488 1760 -2` | 63°. Look at the mooring lines at sunset. |
| Bank | `[go 1444 1698 0` | 300°. View the street during a storm. |
| Bank interior | `[go 1439 1691 0` | 316°. Check the furnishings and ceiling. |
| Yew | `[go 664 859 0` | 35°. Look up through the canopy. |
| Waterfall | `[go 1327 535 39` | 270°. Look down from the bridge. |
| Wetlands | `[go 1208 2298 0` | 340°. Check the reeds by the hedge. |
| Despise | `[go 1304 1081 0` | 270°. Approach the entrance. |
| Deceit | `[go 5188 578 0` | 180°. Look at the light behind the gate and press **F** to change views. |
| Despise cavern | `[go 5521 671 22` | 270°. Look at the vault and cobwebs. |
| Smithy | `[go 1508 1467 0` | 0°. Look down at the anvils beside the forge. |
| Fountain | `[go 1369 1657 30` | 5°. Inspect the basin and water jets. |
| Wooden bridge | `[go 2690 2116 0` | 87°. Check the posts and ropes along the walkway. |
| Kitchen | `[go 1505 1449 0` | 21°. Look at the grill and hearth. |
| Music room | `[go 1548 1440 0` | 175°. Check the instruments and furnishings. |
| Coast | `[go 119 1362 -1` | 35°. Check the undergrowth and tree canopies. |

Sign in again and select the other art pack to compare textures. Buildings, passages and static objects have the same positions in both versions.

### Automated comparison

The [Trammel test report](audits/trammel-3d-2026-12-15.md) records results for both packs, details of the bridge crossing and the limits of the tests.

Run the following commands from the repository root. The first works without the private art pack. The full comparison requires Originals for the second run and both sets of captures for the gallery.

```sh
node tools/audit/diorama-browser.mjs --trammel
node tools/audit/diorama-browser.mjs --trammel --originals
node tools/audit/diorama-gallery.mjs
```

The test starts a temporary GM Land process and visits locations outside the test area on the regular Trammel map. It passes through both gates and summons a crimson dragon in the temporary world. The main world save stays untouched. NPCs and decorations may differ on a persistent shard. Combine `--trammel` with `--bridge`, `--water` or `--dragon` to repeat a specific part of the test.

Find the results in `artifacts/diorama/trammel` and `artifacts/diorama/trammel-originals`. The suffixes `classic`, `day`, `night` and `orbit` identify the isometric view, daytime and nighttime first-person views, and the diorama. Open `artifacts/NodeUO-3D/index.html` to browse the offline gallery. If available, it also includes earlier shots from `trammel-before` and demonstrations of characters, combat and the editor. Keep generated gallery files and private textures out of Git.
