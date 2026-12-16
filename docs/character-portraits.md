# Character portraits

The artwork from the selected 2D pack remains the default. The optional **3D** view uses the same body, clothing layers, equipment hues and close-up geometry as the in-game character portrait. This is a local display choice. It does not change the character creation packet, an outfit, or a dialogue reply.

## Try it

1. Choose **New character → Appearance → 3D**. Change body, race, hair, beard or clothing colors. Drag the figure or press the turn buttons. **Face** and **Full body** change framing. **2D** restores the original paperdoll. The shard assigns the character identity after creation, so the final facial variation and starting outfit can differ from this preview.
2. Enter the world, then return to the character list. Select the same character and press **Portrait → 3D**. The caption identifies either a shard-supplied appearance or **Last seen here**. **Esc** closes the portrait without entering the world. The appearance selector remembers its mode only while the same login scene is open.
3. On a shard with NodeUO conversations, double-click a shopkeeper and use **3D portraits** in the top bar. The speaker and player turn toward each other. Toggling back keeps the current dialogue, choices, history and question draft. On narrow portrait displays the faces have their own row above the scrolling choices. Ordinary emulator dialogue and server gumps are unchanged.
4. In the admin **3D Studio**, open **Mobile body** with ID `400`, `401`, `605`, `606`, `666` or `667`. Select **Default → Portrait** for an orbitable close-up. Try the same control on a fitted garment, such as a robe (`0x1F03`). The mannequin selector includes male and female humans, elves and gargoyles. **Fit view** resets the camera. The inspection camera does not modify a saved mapping or increase the upload budget.

## Full-screen studio

In the equipment paperdoll, choose **Art** or **3D** and press the four corners in the portrait. In **Fit**, the **Studio** button opens the current draft with its preview dyes, hidden helmet or selected outfit. Drag the figure through a complete turn, use the arrow keys with the canvas focused, or press **Face front**. The wheel and **Figure**, **Gear** and **Face** change framing. Pick an equipped slot to inspect its region. Reduced motion skips the camera move and idle portrait animation.

Use **Window**, **Hearth** and **Moon** to place the main light. **Direction** moves it across the figure and **Exposure** adjusts brightness. Switch between **Painted** and **Natural** for a comparison. **Esc** returns to the previous window with the current angle and lighting. The enlarged view shares the existing mesh and temporarily suspends the smaller preview. Its lighting is local to the open preview. It never writes dyes, equipment or weather to the shard.

## Data and rendering

Standard UO character rosters contain names without appearance data. After a successful login the browser remembers the last confirmed living humanoid appearance for the selected account, host, port, shard index, slot and name. The local storage prefix is `uo.roster.v1:`. Each entry stores just the name, body and hue, the low 16-bit facial variation and visible item art IDs, layers and hues. Equipment from a mount, inventory contents, item serials, full mobile serials and images are excluded. A changed name or cleared slot invalidates the portrait. Staff ticket sessions skip this cache.

A first visit from another browser, cleared site data or disabled local storage can leave a name-only roster without a portrait. A saved portrait reflects this browser's last visit, so changes made elsewhere appear after the next login. The login screen never invents missing history or enters the game to fetch a portrait.

The model module and its optional override catalogue load only on demand. A conversation shares one catalogue between both figures. Turning redraws the current geometry at most once per animation frame. On WebGL 2, the selected character or active speaker can breathe and blink. Idle motion stops on slow draws, critical load or reduced motion. A stale asynchronous render cannot overwrite the current actor or style. There is a canvas fallback for devices without WebGL 2. If an appearance cannot be modeled the original paperdoll remains available.

At close range the world model samples the character's gaze, stamina, health and local weather when available. Moving, fighting and using held equipment take priority over idle poses. Head-local hair and beard surfaces use a bounded cache keyed by cut, dye and level of detail. Moving ends, collar clearance, speech and the character transform are resolved separately. The live world keeps its regular distance and crowd budgets.

## Verification

Run from the repository root with the usual exported game assets. The second browser pass requires the private Originals pack. Both use a disposable GM Land world and a new browser session.

```sh
pnpm --dir apps/client exec vitest run test/login-portraits.test.js test/character-roster.test.js test/npc-dialog.test.js
node tools/audit/portrait-screens.mjs
node tools/audit/portrait-screens.mjs --originals
node tools/audit/model-studio.mjs --portrait
```

For a side-by-side review, save the previous Classic and Originals hair capture directories as `artifacts/diorama/refinement/before/{classic,originals}`. The following passes check the worn equipment and dyes against that baseline, exercise both studio launch buttons, then build a local gallery. The model timings report CPU mesh generation for one, 36 and 84 characters. Pass a second checkout's `apps/client/src` directory to the last command to measure a baseline on the same host.

```sh
node tools/audit/diorama-browser.mjs --hair-portraits --refinement
node tools/audit/diorama-browser.mjs --hair-portraits --refinement --originals
node tools/audit/refinement-gallery.mjs
node tools/audit/avatar-cost.mjs
```

For a second body with braids, run both capture commands again with `--female --one-look`. Use `--female` on the gallery command when both baselines include that body. Open `artifacts/diorama/refinement/index.html` to compare each outfit or select an image to see the full-resolution capture. The long-hair check compares vertices and sampled triangle centres against the collar in selected poses. Other outfits and angles can still intersect.

The client runs of `portrait-screens.mjs` create a character, request a real innkeeper conversation, reconnect and inspect the saved portrait. Screens and JSON reports are written under `artifacts/diorama/portraits/{classic,originals}/`. The admin run uses a temporary catalogue and writes `artifacts/diorama/admin-portrait-*.png`. Use `BROWSER_CHANNEL` to select an installed Chromium channel. The default is Edge.
