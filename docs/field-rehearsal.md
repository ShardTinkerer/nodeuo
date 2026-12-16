# A field rehearsal in 2D and 3D

Use a disposable GM Land session for experiments with weather, spells and buildings. Normal gameplay, combat and movement continue while editing a camera shot. Choose a safe place before opening the Director.

## A five-minute route

1. Visit `[gmland living`. Open **Residents** and send the crew home. Close the register with a right-click. Press **Alt+Shift+2** for the [2D Field kit](2d-enhanced.md) and try **Enhanced**, **Clear sight** and the **Travel** HUD.
2. Enter `[living`, choose **Magic** and try **Sanctuary**. Watch the archways and flowers at night with **F8**. In the first-person view use **H** for a clean image and **T** for the shoulder camera. **F8** returns to the map. The [living districts guide](3d-living-world.md) covers fire, repairs, the saved design and player houses.
3. Enter `[gmland gate`. Switch to 3D. In **Adventure → Display**, choose **Balanced** and use **Measure 4 s**. Walk or rotate during the sample. Repeat near the busiest place on your shard. The recommendation applies to the measured view and refresh rate. Choosing a profile is manual.
4. Choose **Record replay** in the same panel, dismiss the panel and walk around the well. Return to **Display** and choose **Stop recording → Director**. Follow a resident, scrub to another moment or switch to **Free camera**. Drag to turn, use **WASD** and **Q/E** to fly, and hold **Shift** for speed. Click the canvas to give it keyboard focus.
5. Set a keyframe near the start. Move the time slider forward, move the camera and set another keyframe. Choose **Keyframes**, rewind and press **Play**. **Export WebM** records the canvas at the selected playback speed on browsers with a WebM encoder. The capture has no audio. **Return to game** closes the second renderer.

## Places to compare

Staff can use these commands on a GM Land account with access to the regular Trammel map. The coordinates refer to the normal map data. External shards control their own travel commands.

| Location | Command | Watch for |
| --- | --- | --- |
| Britain harbour | `[go 1488 1760 -2` | Look east along the quay. Piles, people and moving fixtures break up in the water. |
| Britain bank | `[go 1444 1698 0` | Window lattice, masonry, reflective fittings and the light change as you step inside. |
| Castle bridge | `[go 1406 1626 28` | Ride west in rain. Check the flat crossing, moving tack, wet stone and hand motion. |
| Ember Yard | `[gmland living` | Residents, workshop designs, rain, a fire drill and reconstruction. |
| Bestiary | `[gmland bestiary` | Inspect a creature with Alt-click and compare its gait with its 2D sprite. |

## What to inspect

The [actor guide](3d-living-actors.md) covers the movement and combat controls. The following checks separate presentation from shard rules.

| Area | In-game check |
| --- | --- |
| I · Character variation | Compare two people in the same town, then turn the camera to check that individual features stay consistent. |
| II · Expression | Listen to a speaker. Check mouth shapes, gaze and blinks at close range. |
| III · Footing | Cross a slope, a raised walkway and a bridge on foot and on horseback. |
| IV · Equipment | Start and stop in a cloak. Check the hem, gloves, straps and worn gear as the character turns. |
| V · Materials | Compare dyed metal, leather, cloth, fur and scales in daylight and rain. |
| VI · Lighting | Walk through a doorway and turn into the sun under a tree. Inspect the contact shadows and interior exposure. |
| VII · Buildings | Look at the leadwork in a window, the flashing on a stack and the edges of a timber or brick wall. Open a nearby door. |
| VIII · Water and vegetation | Watch reflections at the quay. Run through grass, then stand still and watch the leaves. |
| IX · Combat | Compare movement, blocking and reactions to confirmed hits. |
| X · Magic | Compare gestures and projectiles of five schools. Preview a composed spell and try an authorised cast. |
| XI · Audio | Move past another player, enter a room and change from cloth to plate. |
| XII · 2D rendering | Compare nearby light, wet clothing and shadows under Enhanced and Classic. |
| XIII · 2D targeting | Cycle overlapping sprites with Alt+wheel. Check a ground target and an item on a table. |
| XIV · 2D readability | Compare stacked speech, combat text, active effects and the three HUD layouts. |
| XV · Inventory | Filter the pack, compare items, save an outfit and apply it through ordinary shard actions. |
| XVI · 2D camera | Zoom, try Clear sight and Cutaway, then save a PNG from Photo mode. |
| XVII · Performance | Compare visible scene sections while standing still behind a wall and when turning. Inspect the local report. |
| XVIII · Profiles | Measure one area under multiple settings. Auto adapts to sustained frame times. |
| XIX · 3D Studio | Paint a dye mask, move a socket and edit a pose. Compare the draft with the original. |
| XX · Visual checks | Rebuild the comparison gallery on both artwork sets. |

NodeUO adds individual resident schedules, destructible workshop parts and reconstruction, saved workshop patterns with a local chronicle, and environmental spell bindings. These use the [living districts](3d-living-world.md) rules. The fifth feature, Director, works entirely in the browser and can also capture visuals from compatible external shards.

## Graphics and audio

| Profile | 2D | 3D detail | Long edge limit | Gait |
| --- | --- | --- | --- | --- |
| Classic | Classic | Low | 1024 px | 0% |
| Enhanced | Enhanced | Auto | 960–1920 px | 75% |
| Performance | Classic | Low | 1024 px | 68% |
| Balanced | Enhanced | Medium | 1440 px | 80% |
| High | Enhanced | High | 1920 px | 100% |
| Ultra | Enhanced | Ultra | 2880 px | 100% |
| Cinematic | Enhanced | Cinematic | 3840 px | 85% |

The long edge is a ceiling. Device pixel ratio and the window size also apply. The separate **Detail** control changes only the 3D budget. The browser's reduced-motion preference takes priority. A preset selects local rendering settings and leaves the Classic or Originals artwork selection intact.

- The material pass combines height gradients and filtered surface detail with roughness, metallic response, fine wear and a GGX highlight. The articulated mesh uses bind-pose coordinates. Glass, foliage and cloth respond to their lighting. Interior exposure adapts over time.
- The near water plane uses one reusable 512 × 320 target. The nearest visible level receives moving reflections. Other levels keep the terrain approximation. The inexpensive profile skips the extra pass. This is a planar approximation, so irregular banks and several water levels can differ from the main view.
- The scenery worker builds the buildings. Additional details stop early on busy maps. Repeated vegetation and magical motifs use instanced geometry. Occlusion checks consume only completed depth queries for an unchanged camera and invalidate on moving, cutting away a floor or replacing the scene.
- With environmental audio and footsteps enabled, try moving in plate and in leather. Move past another walking character and turn the camera. The acoustic mix uses the existing barrier, distance and stereo calculations. A short room reflection responds to neighbouring walls. Combat percussion needs active combat, war mode, enabled combat music and audible music.

The 3D recorder is opt-in. The local queue keeps at most 30 seconds with a 64 MiB accounting budget for samples and shared scenery. The renderer, loaded assets, JavaScript objects and video encoder have their own memory costs. Fast travel or a large scene can shorten a take. Starting another take, changing facet or closing the 3D view clears the previous take. Replay uses sampled visuals. It does not record packets, text chat or the microphone. The server stays live while the recorded camera is open.

## Editing a rig

In admin **3D Studio**, open a skinned model and choose **Surface & motion atelier**. Both views use the same camera, light, animation time and preview tint. The left view keeps the draft as it was on entry.

- Choose **Brush · protect** over fittings, **Brush · take hue** for a dyeable panel or **Brush · restore** to recover the material rule. Shift-drag orbits the pair. The brush chooses the nearest visible triangle at each sampled pixel. Coverage follows mesh triangles. A hue-specific override always keeps its authored colour.
- Choose **Pose joint**, select a joint and the axis, then drag horizontally or use the rotation buttons. The falloff controls how many neighbouring frames move with it. Descendant joints move with the selected joint. Imported rigs without rest origins use the transform's translation as their pivot.
- Choose **Move attachment**, pick a hand or head and drag in the draft. Select another joint to rebind the attachment. Orbit first when editing depth.
- Inspect the triangle count and geometry cost, then use **Undo**, **Cancel** or **Use draft**. Only **Publish** changes the shared catalogue. The existing credit, file validation, size and stale-revision checks still apply. The [studio guide](3d-studio.md) explains publication and rollback.

## Reproducing the checks

Run commands from the repository root with extracted assets and the local browser test dependencies. Add `--originals` to a scene command to test the optional pack. The tests use isolated game data.

```sh
node tools/audit/enhanced-2d-browser.mjs
node tools/audit/diorama-browser.mjs --living
node tools/audit/diorama-browser.mjs --actors
node tools/audit/diorama-browser.mjs --evolution
node tools/audit/diorama-browser.mjs --endurance --short
node tools/audit/model-studio.mjs --rig
pnpm run audit:regression --capture --classic-only
```

For both artwork sets omit `--classic-only`. On a clean reference checkout, add `--baseline` once to save the reference captures. Repeat the command with `--require-reference` after making changes. Existing references are protected from overwrite. With earlier runs already on disk, omit `--capture` to rebuild only the gallery.

Open `artifacts/evo/index.html` and drag the comparison sliders. The report checks missing scenes, missing statics, missing artwork, empty renders, large brightness changes and optional frame-time regressions. The coarse luminance screen tolerates moving clouds and water. Inspect hands, colour and occlusion visually as well. Measurements represent browser frame intervals. The actor showcase replays controlled effects for comparisons. The gameplay and living-yard tests exercise the normal connection.

On browsers with WebM recording, the Director check also exports a two-keyframe camera move over the square. It decodes two frames from the saved file and checks contrast and motion. The gallery links to the local clips for playback.
