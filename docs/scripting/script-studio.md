# Script Studio

Open **Admin → Script Studio** with an Admin account. The editor uses the scripts directory configured for this shard. The repository default is `apps/scripts/src`. Start in **Explorer** to edit a file or choose **New**. The browser loads the editor locally from the server and needs no external CDN.

## Find and inspect a script

- **Ctrl+P** focuses the file search. Match a path, command, event, AI behavior or item script. Switch on **In code** to search the saved source of the filtered files. Results include line numbers. Search returns at most 150 hits.
- **Ctrl+B** toggles the folder tree. A green dot marks a module loaded directly by the current runtime. Helpers and individual spell effects can run through another module.
- **Source** edits JavaScript with folding, undo, bracket pairing and line numbers. Use **Ctrl+F** to search or replace within the file. **Format indentation** reindents the document. Open tabs retain their editing history while you switch between them.
- **Inspector** lists detected bindings, an outline, imports, known callers and API calls. Select a line or an API symbol to inspect it. The panel button at the right of the toolbar opens the inspector on smaller screens.
- **Graph** opens linked modules in another tab. The left column includes detected local imports. The right column uses the catalogue on disk. Static analysis follows literal paths, re-exports and the spell manifest. Arbitrary computed names or code constructed while running can have additional dependencies.
- **Visual** on a handwritten module lists editable strings, numbers and booleans in direct declarations and object properties. Change a field and leave it to replace only its literal in the source. Click the line number to inspect its context. Use Source for computed values. The view shows up to 500 recognized fields.

## Search the scripting API

Open **API reference** or use the API tab beside Source. Filter by namespace and search a path, description or parameter. Each record links a symbol to a source file and line. Function examples show the expected call shape. Replace illustrative arguments such as `mobile`, `item` or `spec` with values available in your handler.

Use **Ctrl+Space** after `api.` or a partial name, then **Enter** to accept a completion. **F1** on a symbol opens the matching documentation. **Insert in source** writes the displayed example or symbol at the current selection. Check the selection before inserting.

The catalogue is generated from server and protocol sources plus the runtime providers. After changing an API, regenerate with `node tools/audit/scripting-reference.mjs` and run `node tools/audit/scripting-reference.mjs --check`. Restart the admin process to load an updated catalogue. A listed system can depend on the shard configuration. An example demonstrates the interface and may require real game state or an initialized system.

## Build a visual script

1. Choose **Open visual builder**, enter an identifier such as `dusk-greeting` and select **Create draft**.
2. Select a command, use of an item, a region entry or exit, or a player login. Commands default to GM access. To use the item trigger, assign its identifier to the script field of an item definition in Content Studio.
3. Add conditions, reorder them with the arrows and choose **Match all** or **Match any**. Invert individual conditions as needed. The shard hour range includes the start and excludes the end. A range from 18 to 6 includes midnight. Health and mana use a strict percentage threshold. Map and item IDs are numbers. Backpack checks include nested containers.
4. Add private messages, private sounds, visible effects or server logs. Use `{name}` in messages. Actions run in list order. There must be an action in **When true**. Without conditions the first branch always runs. Remove any actions from **Otherwise** in this case. Each list accepts up to 12 blocks.
5. In **Test**, try an hour of 21 and then 9. The example changes its highlighted branch. Adjust the test player's health, mana, map, guild status or comma-separated backpack IDs. This simulator evaluates the conditions against sample values. It cannot verify permission checks, region setup, resource availability or what an actual player sees.
6. Open **Source** to see a standalone JavaScript module under `authored/flows`. **Publish** opens a comparison. Confirm only after reviewing the source. With the example command, type `[dusk-greeting` in the game as an authorized player.

A generated module includes a versioned copy of its block definition. The builder opens it only if the generated source still matches. Manual editing preserves your JavaScript and switches Visual to the literal editor. Restore the generated version from History to return to blocks. These behaviors use standard UO messages, effects and sound packets.

## Step through a visual rule

In **Visual → Test**, enter the sample character values and select **Start**. Use **Step** to move through evaluated conditions and the chosen actions. Check a breakpoint beside a trace row and use **Continue** to stop there. Select a row to inspect that step directly. The highlighted editor block follows the trace. **Match all** stops checking after the first failed condition. **Match any** stops after the first successful condition.

Choose **Export regression test** to download a Node test for the current inputs and expected result. After publication, run `node --test path/to/dusk-greeting.test.mjs` from the repository root, substituting the downloaded filename. The test reads the generated definition from `apps/scripts/src/authored/flows/<id>.js` and compares the simulated result against the saved expectation. It runs without a shard or importing the authored script. Publish a deliberately changed rule and review the new behavior before replacing an older test.

## JavaScript templates

| Template | Next step |
| --- | --- |
| Item behavior | Bind the name in an item definition. Choose use, equip, unequip, walk, drop, pick up, creation, destruction or opt-in tick hooks. The example drop handler passes the item to normal container handling. |
| Mobile hooks | Match a mobile template kind and select its events. A freshly created mobile may have no client attached. |
| AI behavior | Reference the registered name from a monster or NPC definition. Keep ticks inexpensive. |
| Command | Set access, optional aliases and help. Test with an account of the intended rank. |
| Region boundary | Select a configured region name and entry or exit hooks. |
| World event | Select events or enter a comma-separated list. Inspect producers in Platform → Script event contracts. |
| Scheduled service | Choose a period from 250 milliseconds to 24 hours. Replace the sample log with bounded work. |

**Generate preview** opens a local draft. Templates use the same runtime as existing scripts. Use `api.lifecycle` for commands, events, callbacks and timers. Clean up other registrations when a script is unloaded. Review errors, timing and circuit state under **Operations**.

## Event payloads

| Event | Fields and timing |
| --- | --- |
| `mobile:created` | `mobile` after insertion into world and sector indexes. Additional template-specific initialization may still follow. |
| `item:created` | `item` from the creation path. Guard against recursively creating the same item in this hook. |
| `item:destroyed` | `item` and `serial` for a removed item. Repeating the removal does not emit another event. |
| `world:saved` | `format` and `full` after a successful full or incremental save. Avoid triggering a new save in this callback. |

## Review, publish and recover

- **Drafts** are kept in local storage on this device under the account name and path. Closing a dirty tab asks before discarding it. Treat this storage as local convenience on a trusted device. Avoid storing secrets in source.
- **Validate** or **Ctrl+Shift+Enter** parses JavaScript, checks local imports and expected registration, and runs Node's syntax checker. Click diagnostics to jump to the line. This check does not import the draft into the world. The editor accepts JS modules up to 1 MiB.
- **Changes** compares the current disk baseline on the left with your draft on the right. **Ctrl+S** starts publish review. **Confirm publish** writes the file and requests activation. The admin may ask for a fresh password. Only publish trusted code. Importing a module during activation or runtime dry-run can execute its top-level code.
- Conflicting writes are rejected. Compare the latest disk version with your draft before selecting **Use latest as base**. That action keeps your draft unchanged. Merge any other changes yourself and review again. It never writes the file automatically.
- The server keeps up to five recent backups, writes via a temporary file and asks the runtime to reload affected modules. A failed activation attempts to restore the previous file. A rollback cannot reverse arbitrary world changes or external effects. Verify the runtime status after any reported failure.
- **History** loads an older version as a draft. **Archive** checks known callers and removes the module from the active tree. **Archives** restores an archived file to its original location if the path is free. Review dynamic references before archiving.
- Use Content Studio for item, NPC, region, spawn, quest or gump definitions. Assets manages decoded artwork. JSON definitions and changes to binaries are outside the script source editor.
