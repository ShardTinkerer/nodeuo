# Gumps: server, client, and editor

NodeUO supports three kinds of gump definitions. They all ultimately produce
standard Ultima Online controls or packets; the private JSON format does not
change the UO protocol.

## Model and compatibility

| Source | Purpose | Fallback behavior |
| --- | --- | --- |
| `data/config/gumps.json` | fully data-driven server gumps | the JSON record is the layout source |
| `data/config/server-gump-catalog.json` | catalog of gumps constructed in JS | the script generates the original layout |
| `apps/client/public/client-gumps.json` | local web-client layouts and overrides | the built-in JS class works without JSON or after an error |

A client connected to ServUO or another emulator still renders the standard UO
layout it receives. `client-gumps.json` applies only to local client windows,
such as the paperdoll, options, and action bar.

After `nodeuo.json.v2` negotiation, historical `@@OPEN_*@@` script markers are
centrally converted to typed JSON messages (`ui.rich-gumps` or
`crafting.workbench`). They are an internal script API, never a wire protocol.
Binary frames contain only original UO packets. Classic clients never receive
the marker: the server emits a rate-limited explanatory system message and the
script's standard UO/text fallback remains authoritative.

## Smallest server gump

```js
export default function register(api) {
  api.lifecycle.command({
    name: 'hello-gump',
    access: 'Player',
    run(ctx) {
      api.gumps.send(ctx.state, {
        definitionId: 'server:examples:hello-gump',
        x: 100,
        y: 100,
        layout: [
          '{ page 0 }',
          '{ resizepic 0 0 5054 320 150 }',
          '{ text 25 20 1153 0 }',
          '{ textentry 25 55 260 20 1152 1 1 }',
          '{ button 25 105 4023 4024 1 0 1 }',
          '{ button 170 105 4017 4018 1 0 0 }',
        ].join(''),
        texts: ['What is your name?', ''],
      }, (response) => {
        if (response.buttonId !== 1) return;
        const name = response.textEntries
          .find((entry) => entry.entryId === 1)?.text ?? '';
        ctx.state.sendSystemMessage(`Hello ${name}!`);
      });
    },
  });
}
```

The response contains:

```js
{
  serial,        // gump owner/context
  gumpId,        // instance identifier
  buttonId,      // clicked button; 0 usually means close
  switches,      // selected radio/checkbox IDs
  textEntries,   // [{ entryId, text }]
}
```

The server validates a response against the controls it sent, limits the number
of active windows, and removes the callback after the first valid response.
Still treat `textEntries` as untrusted: validate length, range, and player access.

## Fully JSON-defined gump

```json
{
  "definitionId": "daily-reward",
  "name": "Daily reward",
  "x": 110,
  "y": 90,
  "width": 360,
  "height": 220,
  "controls": [
    { "type": "panel", "x": 0, "y": 0, "width": 360, "height": 220, "artId": 5054 },
    { "type": "label", "x": 24, "y": 18, "width": 300, "height": 20, "hue": 1153, "text": "Reward for {{playerName}}" },
    { "type": "image", "x": 24, "y": 55, "width": 64, "height": 64, "artId": 10400 },
    { "type": "button", "x": 24, "y": 165, "width": 30, "height": 24, "normalId": 4023, "pressedId": 4024, "buttonId": 1 },
    { "type": "label", "x": 62, "y": 167, "width": 120, "height": 20, "hue": 1149, "text": "Claim" }
  ]
}
```

`{{name}}` text placeholders read from `gump.values`. Source-linked overrides
can also access `texts` and `original`:

```js
api.gumps.send(ctx.state, {
  definitionId: 'daily-reward',
  values: { playerName: ctx.sender.name },
  layout: fallbackLayout,
  texts: fallbackTexts,
}, onResponse);
```

## JSON controls

| Type | Main fields |
| --- | --- |
| `panel` | `x`, `y`, `width`, `height`, `artId` |
| `label` | geometry, `text`, `hue` |
| `button` | geometry, `normalId`, `pressedId`, `buttonId`, `quit`, `page` |
| `textentry` | geometry, `entryId`, `text`, `hue` |
| `checkbox` / `radio` | `uncheckedId`, `checkedId`, `switchId`, `checked` |
| `image` | `artId`, optional geometry |
| `tilepic` | `artId`, `hue` |
| `html` | geometry, `text`, `background`, `scrollbar` |
| `alpha` | geometry |
| `page` | `page` |

Every gump and interactive control should have a stable identifier. Do not
derive `buttonId` from record position when ordering can change.

## Source-linked server gumps

`pnpm catalog:gumps:server` scans `api.gumps.send` calls and updates
`server-gump-catalog.json`. Each record retains a source path and line, allowing
the designer to open its functional JavaScript directly.

```json
{
  "definitionId": "server:commands-example:open-menu",
  "scope": "server",
  "mode": "source-linked",
  "source": "commands/example.js",
  "enabled": false,
  "width": 320,
  "height": 240,
  "controls": []
}
```

The original script generates the layout at runtime. Select **Start a custom
layout** to build a replacement. The editor cannot infer dynamic controls from
arbitrary JavaScript. Reuse the script's button, switch and input IDs. The UO
response goes to the same callback. The five send sites that already use JSON
and the shared sender link to **Layouts**. A shared definition can affect
several windows, including the achievement and quest lists.

The top-level `enabled` flag is retained for existing installations. New edits
use the per-window layer described below.

## Local client gumps

Every discovered gump class has a record in `client-gumps.json`. The record is
an overlay on working client code:

```json
{
  "definitionId": "client:action-bar-gump",
  "scope": "client",
  "className": "ActionBarGump",
  "type": "actionbar",
  "source": "action-bar-gump.js",
  "frame": { "enabled": true, "width": 720, "height": 72, "opacity": 1 },
  "behavior": { "enabled": true, "canMove": true, "canClose": true },
  "controlOverrides": [
    { "enabled": true, "controlId": "status-label", "x": 12, "y": 8 }
  ]
}
```

The most stable selector is a `controlId` assigned by `setLayoutId()` in the
constructor. It survives insertion and reordering of other elements. Older
gumps can still be addressed by `className` + `classIndex` or a child-index
path such as `0.2`.

The file is a static client asset. If fetching fails, a record is invalid, or
the client connects to a third-party shard, the JS constructor still builds the
complete window. Visual editing is therefore never a compatibility requirement.

### Visual-novel NPC dialog

The dialog has a `client:npc-dialog-gump` record and a ready set of stable
controls: frame, panels, portrait, name, title, dialog text, list, and 24 action
slots named `action-1` through `action-24`. The same editor can move, resize,
hide, and change the opacity, text, hue, or graphic of each control. Dynamically
rebuilt NPC buttons receive their Studio overrides again after every response.

Conversation content and logic remain server-side and are edited through quest
data, vendor data, and NPC scripts. Disabling the override restores the built-in
client template; without `NpcDialog` negotiation, standard UO behavior remains.

## Editing in Content Studio

Open **Content Studio → Gumps & layouts** and choose a source.

- **Layouts** edits server layouts in `config/gumps.json`.
- **Server** browses JS send sites in `config/server-gump-catalog.json`.
- **Local client** edits `@client/client-gumps.json`. These settings never
  change incoming UO gumps or the response sent to the shard.

### Switch versions of a single window

The first visual edit to a published definition creates an override in the
draft. The default is the project's original definition for that window,
including any settings already in the catalogue. It can be a JS constructor,
a JS-built server layout or a JSON definition. An older installation's
previously published settings remain its baseline.

| Action | Result after publishing |
| --- | --- |
| View defaults / Preview override | Read-only comparison. The selected version stays the same. |
| Use default | Uses the original. The custom version remains in the catalogue. |
| Enable override | Reapplies the saved changes to that window. |
| Delete override | Removes this window's custom version and keeps the original. |

Use **Undo** before publishing to recover a deleted override. **Diff** shows
changes by definition ID. **Bulk** can pause or enable the saved overrides in
the filtered list. **Publish** applies the entire file's draft. Reopen server
windows after hot reload. Reload the catalogue on the client for local windows.

These controls affect the visual layer. Editing JavaScript directly or
importing an entire catalogue can change the baseline. A newly created window
becomes a baseline on its first publication.

The optional record field below keeps a local title change paused.

```json
{
  "override": {
    "enabled": false,
    "changes": {
      "controlOverrides": [
        { "enabled": true, "controlId": "window-title", "fontSize": 18 }
      ]
    }
  }
}
```

Local changes can replace `frame`, `behavior` and `controlOverrides`. Server
changes can replace `controls`, position, size and window flags. Each listed
section replaces the whole original section, including arrays. Unlisted
sections follow the base. Identity, source paths and UO IDs remain on the
original record. The override field is only used locally by the corresponding
runtime and never travels in UO packets.

### Edit a local window

1. Search for a window such as **Paperdoll**. The canvas is a schematic of
   control geometry. Its sample text and boxes stand in for live data and art.
2. Select a control on the canvas or in **Layers**. Drag to move it, pull the
   corner to resize it, or use arrow keys for one pixel and Shift for ten.
   The inspector uses coordinates relative to the parent control.
3. Use **View defaults** to compare, **Reset element** to remove one change,
   or Undo and Redo to review the draft. Blank frame fields follow the client.
   Prefer stable IDs when mapping newly added controls.
4. **Publish** writes `apps/client/public/client-gumps.json` and creates a
   backup outside the public directory. A managed local client build also
   receives the updated catalogue and its compressed copies. If the client
   is hosted separately, deploy the catalogue there and refresh its caches.
5. Refresh the client, or use **Gump Studio → Reload catalogue** to update
   open local windows. Check the result in the game with the intended UI scale.

### Inspect a different game state

Append `?gumpStudio=1` to the client URL (or `&gumpStudio=1` when it already
has a query). Open the desired windows in game, choose **Gump Studio → Export
JSON**, then **Load snapshot** in the local editor. Snapshots contain layout
and appearance fields without input values, captions or server windows. Loading
a snapshot only changes the preview. Only explicitly edited fields are saved.

To refresh the bundled samples after changing window constructors, run
`node tools/audit/studio-gump-samples.mjs` from the repository root.
Abstract base classes and the HTML NPC conversation have no static Pixi tree.
The conversation can still be edited through its mapped controls.

## Safety and performance rules

- Never generate an unbounded number of controls from player data.
- Keep text and response counts within reasonable limits.
- Never execute an action solely because a `buttonId` arrived; recheck ACL.
- Large gumps are packed automatically but still have a UO packet-size limit.
- A callback is connection-scoped and short-lived; store durable workflows as player data.
- Paginate dynamic lists instead of sending thousands of rows.
