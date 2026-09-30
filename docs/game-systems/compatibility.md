# Game-system client compatibility

NodeUO always keeps the standard Ultima Online binary protocol independent from the private JSON protocol. A normal client can connect to this shard, and the NodeUO client can connect to an ordinary ServUO, RunUO, POL, or compatible UO shard. Negotiation never changes or consumes a classic UO opcode.

## Compatibility rule

Use the oldest presentation layer that can express the feature:

1. Implement game rules on the server.
2. Use standard UO packets, speech, targeting, and server gumps whenever they are sufficient.
3. Add a NodeUO JSON view only for interactions the classic client does not have.
4. Never silently hide an enhanced-only activity. Show a standard gump with: **This system requires the NodeUO client. You can continue playing without it.**

## Catalog modes

| `clientMode` | Classic UO client | NodeUO client |
| --- | --- | --- |
| `classic` | Full standard-gump experience | Same standard mechanics; an enhanced shell is optional |
| `hybrid` | Full mechanics through UO gumps, commands, speech, and world objects | Same mechanics plus the searchable live workbench |
| `enhanced` | Informational fallback gump; join/action buttons are withheld | Full specialized interaction |

Only use `enhanced` when a usable version truly needs a client surface absent from UO. The shipped catalog uses it for the collectible card table, deckbuilding expedition, music studio, painting/mosaic canvas, player-authored adventure graph, and chronicle replay timeline. The other 94 systems remain playable by normal clients.

## Negotiation

The enhanced client and server negotiate the string-keyed `game.systems` feature in NodeUO JSON v2. It depends on `ui.structured` and `world.events`. Feature IDs are not bit flags and do not share a fixed-size mask. Adding another feature does not require changing the standard UO protocol.

When negotiation is absent:

- the server never sends NodeUO JSON;
- the `[activities` command opens a normal UO gump;
- standard combat, movement, crafting, vendors, spells, quests, housing, boats, and NPC behavior continue unchanged;
- an enhanced-only selection opens the explicit compatibility message;
- unknown UO servers see no private frames from the NodeUO client.

## Shared support and death flows

Players on any UO client can type `[report <category> <details>` through
ordinary Unicode speech. Categories are `bug`, `harassment`, `stuck`,
`account`, `item`, `crash`, `question`, `suggestion`, and `other`. The server
rate limits submissions and writes them to the durable moderation case inbox.
The NodeUO Help menu is a visual form for the same command. The legacy `0x9B`
Help request remains available from F1 or the Help toolbar button. NodeUO's
server answers with a standard category and description gump; submitting it
creates one staff page and a durable case. Cancelling does not create a page.

On death, every client receives a short recap in standard Unicode journal
messages: final attacker, known damage type, and up to three recent damage
sources. The optional NodeUO death window shows the same facts. Resurrection
still requires visiting a healer, using a shrine, or accepting a legitimate
spell offer. The window's healer button sends normal speech to a nearby NPC;
it never grants remote resurrection.

The client decodes standard `0x8B` as `DisplaySignGump` using ServUO's
length-prefixed sign fields. It does not interpret `0x8B` or legacy `0xBB`
as mail. `0x8B` must not be reused for a private inbox because that would
collide with the ordinary binary protocol.

## Shared player tools

These commands arrive as ordinary UO speech and answer with standard journal
messages, target cursors, party packets, or `0xB0` gumps. They work from any
compatible UO client; no NodeUO capability negotiation is required.

| Command | Result |
| --- | --- |
| `[mail` | Account inbox with read and delete buttons. Messages persist across logouts and server restarts. |
| `[mail send <account> <message>` | Send to an existing account; at most 500 characters, 100 messages per inbox, and one send per 10 seconds. |
| `[mail read <id>` / `[mail delete <id>` | Read or delete only mail addressed to the signed-in account. The first eight ID characters shown in the list suffice. |
| `[lfg` | Browse online group listings and request a standard party invitation. |
| `[lfg post <activity>` or `[lfg <activity>` | List a group for 30 minutes. `[lfg close` removes it. |
| `[calendar` | Read public live events and their current objectives; draft and completed events stay hidden. |
| `[origin` | Target a nearby or carried item to inspect recorded crafting or loot provenance. Older items clearly report unknown origin. |
| `[reforge preview <option> [serial]` | Inspect the property-count range, budget and focus without spending a tool charge. Both preview and actual reforging require the item in the player's backpack. |
| `[prices <item name>` | Read median, range and recent completed auction prices. Open asking prices are excluded. |

`[help gump`, `[guild gump`, `[guildbook`, `[guild-info`,
`[achievements gump`, and `[questbook` use standard UO gumps when a rich
NodeUO view has not been negotiated. `[virtues gump` and `[map pins` use
standard journal text and retain their text commands for actions. Rich views
remain available to negotiated NodeUO peers.

When negotiation succeeds, `game.systems` requests support `open`, `list`, `get`, `instances`, `profile`, `join`, `leave`, `action`, `special`, and `leaderboard`. `special` accepts a bounded command name and structured `data` for the six dedicated engines. Server events use `open` and `update`. Every payload passes the protocol schema and the server remains authoritative.

## Operator tools added during the follow-up audit

- **World Design → Quest + dialogue editor:** Analyze draft highlights broken and unreachable dialogue nodes. Enter comma-separated choice indices and select Simulate dialogue to inspect a read-only transcript. Audit chain stages lists objectives that still lack an automatic progress hook.
- **Operations → Storage & controlled backups:** Rehearse restore in isolation copies a selected backup into a temporary directory. SQLite integrity and foreign keys are checked there; JSON snapshots are loaded into a separate in-memory world and entity counts are compared. This does not replace a full shard restart test.
- **Client Settings → Graphics:** Measure frame times uses recent runtime samples and proposes a Smooth, Balanced, or Visual preset. Apply recommendation changes only the listed local graphics preferences; the shard and standard UO protocol are unaffected.

## Author checklist

- Can standard targeting, speech, a menu, or a server gump express it? Choose `hybrid`.
- Does the activity still have a useful complete loop without animation overlays or a custom canvas? Choose `hybrid`.
- Does the classic fallback explain the missing client requirement? Verify with `[activities` on a non-negotiated session.
- Does the server reject forged actions, excessive rates, wrong actions, non-members, full parties, and expired instances? Use the runtime rather than client state.
- Does a world save and restart retain the instance and personal reward profile? Include it in the runtime rather than a browser store.
