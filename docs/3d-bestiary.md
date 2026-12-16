# The 3D bestiary and actor poses

The same game mobile supplies the sprite and the 3D pose. The browser samples its visible position, direction, current animation and equipped art. Switching views does not issue another movement request or resolve a second combat roll.

## Try it in game

1. Open a nearby market in the 3D view. Stand opposite an innkeeper, guard, scholar or craftsperson. Look for subtle breathing, blinking, head turns toward a nearby speaker, calls, reading or work. For a seated pose, stand still out of war mode on a chair or bench on your floor. A movement or attack takes priority.
2. Walk and run across a staircase, then a bridge. The feet follow the actual elevation change reported by the walking animation. Try a cloak, backpack, quiver, two-handed item, shield and lantern. Compare the hands in first person with the full actor in the other view. A pack, a garment and a sheathed blade can share the same belt.
3. Try a thrust, overhead strike, bow, directed spell and a mounted attack. Equip a shield and practice Parrying against a training partner. Alternatively activate Bushido Evasion. Only a roll stopped by the corresponding defense should play a defensive cue. A routine miss with a shield does not guarantee a block.
4. Try Polymorph, Hammer Form, Stone Form, Reaper Form and Wraith Form on a test character. A transformed creature sheds the visible human outfit without touching the inventory. Let the effect expire or dispel it. Compare Hammer Form with an actual dead player. They use different body IDs.
5. On a test shard, compare `dragon-turtle` and `dragon-turtle-hatchling`, `pteranodon`, `t-rex`, `triceratops`, `sphynx`, `tiger-cub`, `jack-in-the-box` and `blackrock-automaton`. Some scripted aliases share a body. Use the definition picker when available. Different forms collapse, roll, fold or dissipate on an authoritative death event. Only the server creates loot.

## How identity works

- The stock UO body remains authoritative. Standard wearers and ghost bodies use the appropriate avatar rig. The local player's name never chooses a monster family. A changed body invalidates the previous appearance key.
- On a negotiated NodeUO connection a visible mobile may have a short definition key. That key takes priority over an optional display name when resolving shared body IDs. For example, body 1294 can be a pteranodon or a turtle hatchling. Without a key, a recognized name can disambiguate the body. An anonymous shard gets a deterministic family default. An unknown custom body gets a visible fallback.
- The procedural rig shares joints between related creatures. Species, proportions, age, horns, fur, scales, rank, clothing and other identifying details differentiate them. A server hue wins over environmental colour. Some undyed animals use the first visible snow, sand or marsh tile as a habitat hint, held until they leave view.
- The field and camera use the same equipped art. A published clothing finish changes the visible outer surface. Trim, jewelry, soles, lining and skin retain independent materials. Wear marks are optional and depend on durability data. A full replacement model can hide the generated costume.
- Idle business is cosmetic. It cannot change an NPC's schedule, collision, targeting or availability. Gaze is limited to already visible speakers. The director stores no chat text. Nearby portraits receive most idle detail. Large crowds and reduced motion suppress secondary motion. Foot placement estimates slope from the current step, and does not raycast through upper floors.

## Combat and compatibility

`api.combat.rollHit(world, attacker, defender)` resolves one swing and returns a boolean. Player, aggressive NPC and pet swings share it. The caller still owns cooldowns, damage, sounds and skill checks. `hitChance` remains the pure probability query. The server checks whether the same roll would have landed without Evasion or the shield's Parrying contribution, with the same modifiers and timestamp. This introduces no extra random draw.

A negotiated viewer can receive `block` or `dodge` on `nodeuo.animation`. Every other viewer receives an ordinary `0x6E` with a stock guarded, recoil or seated action. The receiver never infers a block from a silent miss. Legacy shards may not provide enough information to display a particular reaction.

Mystic Transformation uses a living golem (0x2F0). A timed effect owns its resistance contribution and original body. Expiration leaves unrelated overlays intact, respects an actual ghost, and saves the underlying living body. Wraith uses 747 or 748 for all playable races.

## Reproduce the offline audit

Run these commands at the repository root with dependencies installed and the local TileData export present.

```sh
node tools/audit/diorama-silhouettes.mjs
pnpm --dir apps/client exec vitest run test/diorama-director.test.js test/diorama-creatures.test.js test/diorama-anatomy.test.js test/diorama-equipped.test.js
pnpm --dir apps/server exec vitest run test/visual-transformations.test.js test/combat-defense-poses.test.js test/ranged-mount-anim.test.js
```

The audit registers authored monsters and NPCs first, then invokes the generated mobile catalogue loader. It records aliases using the server registries. It also checks literal body assignments in server and script JavaScript, the exported Polymorph list and seven transformation bodies. The report goes to `artifacts/sculpt/coverage.json`.

| Local reference catalogue | Result |
| --- | ---: |
| Registered monster and NPC definitions | 1,639 |
| Definitions supplied by the script loader | 749 |
| Distinct registered body IDs | 378 |
| Normalized visual profiles and distinct outline pairs | 621 |
| Definitions with a different default family if anonymous | 43 across 20 IDs |
| Additional literal body IDs outside the registry | 5 |
| Checked transformation choices | 20 |
| Wearable graphics and style groups | 1,220 and 138 |
| Unnamed face slots excluded | 26 |

The survey renders actual geometry and compares normalized front and side coverage at 96 × 96 pixels. It checks finite coordinates, compact and crowded triangle allowances, attack, hit, cast, block, dodge and falling samples. Wearable checks compare each graphic against a bare avatar one layer at a time and inspect both hands for held art. The report lists duplicate outlines, anonymous fallback differences and name conflicts for review. These counts describe the local registries. They cannot enumerate arbitrary runtime scripts, external shard art, every animation frame, or every possible combination of equipment and camera.
