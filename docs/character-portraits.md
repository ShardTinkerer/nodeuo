# Character portraits

The artwork from the selected 2D pack remains the default. The optional **3D** view uses the same body, clothing layers, equipment hues and close-up geometry as the in-game character portrait. This is a local display choice. It does not change the character creation packet, an outfit, or a dialogue reply.

## Try it

1. Choose **New character → Appearance → 3D**. Change body, race, hair, beard or clothing colors. Drag the figure or press the turn buttons. **Face** and **Full body** change framing. **2D** restores the original paperdoll. The shard assigns the character identity after creation, so the final facial variation and starting outfit can differ from this preview.
2. Enter the world, then return to the character list. Select the same character and press **Portrait → 3D**. The caption identifies either a shard-supplied appearance or **Last seen here**. **Esc** closes the portrait without entering the world. The appearance selector remembers its mode only while the same login scene is open.
3. On a shard with NodeUO conversations, double-click a shopkeeper and use **3D portraits** in the top bar. The speaker and player turn toward each other. Toggling back keeps the current dialogue, choices, history and question draft. On narrow portrait displays the faces have their own row above the scrolling choices. Ordinary emulator dialogue and server gumps are unchanged.
4. In the admin **3D Studio**, open **Mobile body** with ID `400`, `401`, `605`, `606`, `666` or `667`. Select **Default → Portrait** for an orbitable close-up. Try the same control on a fitted garment, such as a robe (`0x1F03`). The mannequin selector includes male and female humans, elves and gargoyles. **Fit view** resets the camera. The inspection camera does not modify a saved mapping or increase the upload budget.

## Data and rendering

Standard UO character rosters contain names without appearance data. After a successful login the browser remembers the last confirmed living humanoid appearance for the selected account, host, port, shard index, slot and name. The local storage prefix is `uo.roster.v1:`. Each entry stores just the name, body and hue, the low 16-bit facial variation and visible item art IDs, layers and hues. Equipment from a mount, inventory contents, item serials, full mobile serials and images are excluded. A changed name or cleared slot invalidates the portrait. Staff ticket sessions skip this cache.

A first visit from another browser, cleared site data or disabled local storage can leave a name-only roster without a portrait. A saved portrait reflects this browser's last visit, so changes made elsewhere appear after the next login. The login screen never invents missing history or enters the game to fetch a portrait.

The model module and its optional override catalogue load only on demand. A conversation shares one catalogue between both figures. Turning redraws the current geometry at most once per animation frame. On WebGL 2, the selected character or active speaker can breathe and blink. Idle motion stops on slow draws, critical load or reduced motion. A stale asynchronous render cannot overwrite the current actor or style. There is a canvas fallback for devices without WebGL 2. If an appearance cannot be modeled the original paperdoll remains available.

## Verification

Run from the repository root with the usual exported game assets. The second browser pass requires the private Originals pack. Both use a disposable GM Land world and a new browser session.

```sh
pnpm --dir apps/client exec vitest run test/login-portraits.test.js test/character-roster.test.js test/npc-dialog.test.js
node tools/audit/portrait-screens.mjs
node tools/audit/portrait-screens.mjs --originals
node tools/audit/model-studio.mjs --portrait
```

The client runs create a character, request a real innkeeper conversation, reconnect and inspect the saved portrait. Screens and JSON reports are written under `artifacts/diorama/portraits/{classic,originals}/`. The admin run uses a temporary catalogue and writes `artifacts/diorama/admin-portrait-*.png`. Use `BROWSER_CHANNEL` to select an installed Chromium channel. The default is Edge.
