# Living districts

The NodeUO web client receives a local view of workshop damage, magical effects and residents’ itineraries in both 2D and 3D. A workshop is a small group of real server items. Fire, relief and the choice of building materials belong to the shard. The renderer adds visual effects. An enchantment in a player house is a private projection and never edits the building.

## Try Ember Yard

Join **GM Land** with a living character on the NodeUO connection. Use a full, gameplay or enhanced profile with **world.living** enabled.

1. Enter `[gmland living` or open **GM Land → Challenges → Ember Yard**. The workshop is at 5832, 1112 on Trammel. The register opens beside the yard. Right-click it to close. Reopen with `[living` without teleporting.
2. Open **Residents**. Choose **Work**, **Lunch** and **Home** in turn. Allow a few seconds for each walk and use **Refresh** to read the current schedule. Ivo, Tessa and Orla take different breaks. The rehearsal lasts two minutes. **Shard time** ends it early. The global clock and other districts keep running.
3. In **Workshop**, choose **Set stone pillars** and **Plant golden flowers**. In **Chronicle** choose **Save pattern**. Replant the hedge or change the posts, then use **Restore pattern** to compare. The chronicle retains both decisions.
4. Choose **Start a fire**, then **Light the forge fire**. Close the window and watch the crew seek shelter. A burning yard loses 15 integrity every four seconds here. Flames progress from the forge to the timber, beams and garden. Return with `[living` and **Douse fire** before it collapses, or allow it to burn out. **Supply timber** starts actual repairs. Scaffolding disappears in stages. Heavy rain can put out the fire first.
5. In **Magic**, use the **Try** button on any row for an immediate rehearsal. **Raincall** can stop a fire. **Sanctuary** prevents damage. To test a real spell, click the rune name instead, close the register and cast a learned spell in the yard within one minute.
6. For the night view, set a dry midnight through `[gmland weather` with a staff account. Return to the register, try **Sanctuary**, close it, then use `[fps` to face the workshop. **H** toggles the HUD. **F8** switches between the 2D and 3D views.
7. **Reset practice yard** restores the original workshop and clock. The saved design, neighbours, inventory and chronicle remain. Return to the well with `[gmland gate`.

Ember Yard is shared within the isolated lab. Explain a rehearsal to other testers before starting it. Its buildings are optional when the local multi catalogue is missing or the lots are occupied. The register, workers and workshop still operate with the normal vendor scripts.

## On the regular shard

Use `[living` near a visible merchant to inspect duties and the next bell. The vendor AI walks toward its own destination with ordinary collision and pathfinding. Sleep, meals, weather, local shortages and alarms can interrupt work. Use `[townlife` to explore the existing supply, relationship and news systems.

A mayor with an active, provisioned `[settlement` charter can open one workshop at the corresponding surveyed site. Stand within six tiles and choose **Open the workshop**. Other players may put out fires and bring materials. Inspection happens again when each button is pressed. A site with an occupied workshop tile cannot open.

| Settlement | Workshop | Trammel coordinates |
| --- | --- | --- |
| Vesper | Reed Wharf | 2792, 738 |
| Trinsic | Copper Court | 1786, 2665 |
| Yew | The Old Oaks | 661, 796 |

Only the current mayor can initiate damage, start fires, change the design and author yard enchantments. Any nearby player can bind **Raincall** while a workshop burns. A regular fire costs 15 integrity per 45 seconds. Repairs require five ordinary logs in one eligible stack directly in the backpack. Once supplied, the workshop recovers ten integrity per 45 seconds. A completed reconstruction protects the structure from further damage for five minutes. Restore a saved design only after repairs are complete.

Only the designated eight objects change form. The system skips moved or replaced items and leaves private property, the original map and neighbouring houses alone. It records the latest twenty local entries, publishes collapse and completion in the port news, and records personal relief efforts in the player's annals. Saved patterns remember the pillars and garden. Restoration never rewinds the shard, refunds materials or recreates lost inventory.

## Spell binding and privacy

Open **Magic** in your own house outside design mode or at an eligible workshop. Select a rune and cast an ordinary spell or a composed spell here within 60 seconds. The existing spell system checks resources, targets and completion. A failed cast cannot trigger the rune. **Disarm rune** cancels the pending binding. One successful cast activates one rune. A disconnect, ownership change or relocation invalidates the binding. **Lift enchantment** ends the active effect early.

| Rune | Visible effect | Workshop consequence |
| --- | --- | --- |
| Hearthfire | Warm light and sparks | Lights the lamp |
| Raincall | Local rain | Quenches fire and prevents ignition |
| Wild garden | Flowers and pollen | Changes the garden planting |
| Moon arches | Luminous archways | Replaces the decorative posts for the duration |
| Sanctuary | Protective ring, flowers and arches | Prevents fire and structural damage |

Effects last fifteen minutes on the regular shard and two minutes in GM Land. The immediate **Try** action is restricted to Ember Yard. Local rain leaves the shard weather alone. In a house the owner sets the centre by casting. Only permitted visitors in the same house within five tiles and eight Z units receive the projection. Visitors receive no private house chronicle. House access, editing, concealment, ownership and floor checks are enforced on the server. These visual wards grant no combat protection, movement or additional access.

## Compatibility and verification

The optional NodeUO JSON v2 capability `world.living` depends on `world.environment`. A server-to-client snapshot contains a viewer, map, visible workshop parts, bounded observations and up to 24 residents. It sends changes on a one-second pulse and refreshes populated scenes every twelve seconds. The client discards old scenes after twenty seconds, on changing player or map, or at session teardown. The client cannot write through this capability. Server-owned gump controls recheck the character, session, permissions, location and site version.

The ordinary UO binary protocol, map files and exported art remain unchanged. Other clients can see the public items and ordinary mobile movement sent by the shard. They receive no private scene messages. Third-party shards and the minimal NodeUO profile do not need this capability. The workshop controls, local weather and projected magic require the negotiated extension.

Run the focused checks from the repository root.

```sh
pnpm --dir packages/nodeuo-protocol exec vitest run
pnpm --dir apps/server exec vitest run test/living-places.test.js test/living-towns.test.js test/frontier.test.js
pnpm --dir apps/client exec vitest run test/living-scene.test.js
node tools/audit/diorama-browser.mjs --living
node tools/audit/diorama-browser.mjs --living --originals
```

The browser audit uses the existing disposable GM Land supervisor and Playwright. It signs in, verifies the negotiated snapshot, clicks the register, tests two night views, douses the fire and starts reconstruction. Screenshots are saved under `artifacts/diorama/living/<pack>/`. The second run requires the optional local artwork. The standard run blocks that pack deliberately.
