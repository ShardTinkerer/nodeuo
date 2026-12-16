# Enhanced 2D and the Field kit

Open **Field** on the game toolbar or press **Alt+Shift+2** while the game has keyboard focus. Under **View**, select **Enhanced**. The same switch is in **Options → Graphics → Enhanced 2D**. Classic is the default. The kit, its HUD layouts, outfit manager and photo mode work independently of the rendering switch.

## Try it in game

1. Walk through a busy market. Labels reserve space above speakers and around visible health bars. The selected character and your own name take priority. Lower-priority names that cannot fit within a short distance of the speaker temporarily disappear.
2. Point at overlapping characters or loose items. Hold **Alt** and roll the wheel in either direction. A small counter shows the selected name and position in the stack. Click normally to use the selection. Moving away or waiting 2.4 seconds clears it. During ordinary spell targeting the stack can also include visible map statics. Multi placement retains its tile cursor.
3. Use **Ctrl+wheel** or the viewport **+** and **−** buttons. The enhanced camera eases between the normal zoom stops. It stays aligned to the projected tile grid. Reduced motion keeps immediate changes. At full magnification, the existing shortcut into first-person mode still applies.
4. Visit the street outside the Britain bank at Trammel (1444, 1698, 0), step inside at (1439, 1691, 0), then visit the castle bridge at (1406, 1626, 28). **Clear sight** fades wall, tree and roof pieces over the character. **Cutaway** also fades upper walls of the same connected building while indoors. **Normal roofs** preserves the usual roof and circle-of-transparency settings. These controls affect drawing only.
5. At dusk, stand near a torch in armor, then compare a leather or cloth outfit. Turn on **Environmental details** and select **Enhanced** or **Cinematic** in the existing atmosphere setting. Nearby equipment and qualifying loose objects catch directional light after dye processing. Rain darkens material and strengthens reflections, snow adds a cool edge and indoor cover keeps the character dry. Soft contact shadows anchor actors beneath their projected silhouettes.
6. On a NodeUO GM Land instance with living scenes, enter `[gmland living`. Open **Magic** and try **Wild garden**. Close the server gump and look for green motes over the visible parts of the workshop. **Field → View** also lists nearby residents and workshop state when the shard provides that information. Reopen this tab to refresh the snapshot.

## Inventory and outfits

- In **Pack**, click **Open bag** and open any nested containers you want to inspect. The list includes known items inside your backpack. Use the category tabs, favorites or a search by name, private note or serial. Only 24 rows are mounted at once. A thumbnail uses available base art, with the current dye number in the detail row. Compressed or unloaded art can show a category symbol instead.
- Click an item to see its slot and compare available numeric properties with the worn piece. The order is **worn → selected**. Missing values are shown as a dash. **Inspect** pins the shard's property list when available. Click **Unpin** to remove it. **Use** runs the normal item action. **Equip** fills an empty wearable slot. **Swap** asks for confirmation before stowing the old piece.
- In **Outfits**, enter a name and choose **Save current**. Up to eight sets are kept locally for this character. They remember item serials, art IDs, layers and the saved hue. Redyeing a piece does not break its identity. Reapplying a set does not redye it.
- Reopen the relevant bags and check the piece states before choosing **Equip**. **Missing** blocks the operation. Only slots present in the set change. Hair, faces, mounts, backpacks and internal containers are excluded. The shard decides whether each item can be worn. A conflicting two-handed item, insufficient strength or a full backpack can prevent a change. Clear the conflict in the normal paperdoll first.
- Changes use the ordinary lift, container drop and equip packets. Each action waits for the shard's inventory or worn-layer update and a minimum 650 ms interval. **Stop change**, leaving the tab, a rejection, a target prompt, a held item or a four-second acknowledgement timeout stops further moves. Already confirmed moves remain in place. Check your backpack and equipment after an interruption.

## HUD and photos

| View choice | Behavior |
| --- | --- |
| Standard | Keeps the regular menu, action bar and effect gump. |
| Travel | Replaces the action bar and effect window with vitals, effect timers and a shortcut to the full effects list. |
| Minimal | Also tucks away the top menu, compact journal and staff diagnostics. Use **Field** on the strip or **Alt+Shift+2** to return. |

**Effects** lists harmful effects first and sorts shorter timers first within each group. Timers use the shard's reported deadlines. Effects without a deadline show **Ongoing**. No expiry is invented locally.

Choose **View → Photo mode** when the cursor is free. The HUD, overhead labels, combat rings and health lines are hidden. The wheel or **+** and **−** change magnification. Click **Save PNG** or press **Enter** for a local picture of the gameplay viewport at its active render resolution. **Esc** returns to the previous controls. The world continues to run. Incoming server gumps, trade prompts and targeting requests leave photo mode.

## Compatibility and rendering budgets

- No new packet type or art set is required. Standard shard equipment, targeting, property lists and effect packets remain authoritative. Custom graphics are optional. Original art files remain unchanged.
- Silhouette tests use packed one-bit alpha masks keyed by the current texture. The body, mount and visible gear share one serial. Bounds remain usable when pixels cannot be read. The mask cache resets around 2 MiB. A click is resolved against the current frame. Switching layers alone sends nothing to the shard.
- Local lights, contact shadows and living-scene motes follow the existing atmosphere and runtime performance settings. Up to five or ten material layers receive the extra light pass in the enhanced and cinematic tiers respectively. Critical frame pressure, the classic atmosphere tier or reduced motion suppresses these optional effects. Targeting and the kit remain available.
- Each 8×8 terrain block samples a shared 9×9 height grid through the same map-editor-aware land accessor. This takes 81 reads for a fully drawable block whose independent corners previously required 256 reads. A per-population cache groups repeated atlas lookups by kind and art ID. Every tile retains its own depth, hue, water clipping, animation and positional overrides. `TileRenderer.diagnosticsSnapshot().textureBatch` reports texture lookups and reuse inside the renderer across resident blocks.
- Houses and ships prepare distinct multi graphics in batches of up to six concurrent lookups per structure. Once ready, the pieces mount in authored order. Stale results are discarded if the structure or facet changes.
- Profile keys are `video.enhanced2D`, `video.fieldFloors`, `video.fieldHud` and `ui.fieldOutfits`. The client event bus accepts `ui:field-controls` and `ui:field-photo` to toggle the corresponding tool.

## Validation

From the repository root, run the focused client tests and the isolated browser check.

```sh
pnpm --dir apps/client exec vitest run test/field-mode.test.js test/journal-options.test.js test/atmosphere.test.js test/chunk-visual-activation.test.js
node tools/audit/enhanced-2d-browser.mjs
node tools/audit/enhanced-2d-browser.mjs --originals
```

The browser tool starts a disposable GM Land instance, serves the client through Vite and signs in with a temporary staff ticket. It expects local classic assets and Edge, or a Chromium channel selected by `BROWSER_CHANNEL`. The second run requires the optional Originals directory. It saves PNGs and a JSON report in `artifacts/enhanced-2d/<art set>/`. The effect timer check uses explicit test events. Equipment moves, travel, the living workshop and rain use the disposable shard. Material captures request a single normal-budget draw to exercise shaders even on a software renderer, then restore adaptive quality. The report records the pressure seen before each such draw.
