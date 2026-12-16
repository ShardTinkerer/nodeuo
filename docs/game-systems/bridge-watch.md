# The Unlit Lantern and 3D spell effects

Choose the **Town** layout in an isolated GM Land session. The two watches below have separate progress and rewards. A Player account can complete both. The lab uses the installed Trammel map and stores its props and characters in the lab save. Neither route edits the map files or installs anything in the production world.

## Britain Bridge Watch

1. Double-click Mira at Moonwell and choose **The Unlit Lantern / Britain**. The shortcut is `[gmland britain`. The first visit installs the scene, sets the lab clock to 23:00 and starts rain. The clock continues running. Further visits leave existing weather and quest progress alone.
2. On the east bank at **1418, 1626**, double-click **Elian the Lamplighter** one tile northwest, or the dark lamp beside him. **Accept quest** gives 30 gold once. Buy bandages from **Ida** at **1419, 1625**. Stock and prices use the ordinary vendor system. A purchase is optional.
3. Walk **west** along Y 1626 over the drawbridge. For a fight, approach the southern arch at X 1386. The Drowned Keeper guards this entrance. For the quiet route, turn north at **1392, 1626**, walk to Y 1619 and turn west. Enter the side opening, then turn south at X 1386.
4. Open **The Keeper's Chest** at **1386, 1621** and choose **Take the lens**. You must still be close, alive and out of the keeper's sight or have defeated him when you answer. Return east over the drawbridge.
5. Double-click Elian or the lamp at **1417, 1624** and choose **Light the lantern**. The lamp changes for all observers who can see it. Your reward is **Elian's Bridge Lantern**. Later travellers can complete their own watch. Each character earns a single lantern on this route.

**Testing recovery.** Die with the lens in your pack. As a ghost, return east to **Hale** at **1420, 1627** and stand beside him. The healer uses the usual resurrection rules. The blessed lens stays with you. Retrieve ordinary items from your corpse before it decays, then sell a bandage back to Ida. Disconnect before returning the lens and check the reminder on re-entry. Log in again after hand-in to check the lamp, gold, supplies and reward. The bridge route preserves your location around the castle when the lab reconnects you.

**Testing with two clients.** Have a second character stand near Elian in 2D and keep the first in 3D. A successful hand-in sends the same lit post, bell and speech to nearby observers. The returning player alone receives the reward.

## Moonwell watch

Walk south from Moonwell at **5760, 1152** to Y 1173. Follow the road east to Finn at **5779, 1173**. Choose **The Unlit Lantern** from his guide or double-click the lamp just south of him. The shortcut is `[gmland lantern`. Accept the quest and follow the road west to the crypt. Open **The Lamplighter's Chest** at **5738, 1172**, take Nessa's Ember and bring it back east. Finn offers his own watch lantern. The paid travel allowance and sentry belong only to the Britain route.

## See the effects in 3D

Use **F8** to switch views. Keep local atmosphere enabled for the following overlays. No optional art pack is required.

| Try this | What to look for |
| --- | --- |
| `[prism` → **Glass** → **Project at my feet** | The stained glass appears on the ground, with a bright circle marking a contact. Advance the simulated hour to compare patterns. This preview spends no mana. |
| `[theatre` → **Start rehearsal** | Follow the stage projections through the three acts. |
| In your house lock a decoration with `[house lock`. In `[clockwork` choose **Entry**, **All hours**, **Sentinel** and the locked prop. Choose **Install at my feet**. | An eligible visitor sees an animated guardian. Golden strands fade into a seal around its feet. The installation costs 12 mana. Use **Pause** to stop further activations. |
| For a house enchantment, compare **On list** with **Outside list** in **Test this rule**. Try **Transfigure** → **Lantern** at night or **Full moon gate** with two aligned, locked decorations. | The server determines who sees the light or portal. Lunar arcs surround an active gate or a guide offering passage. An actual crossing still needs a free lane, permission and confirmation. Uncheck **Active** and **Bind to house** to pause a rule. **Reload** discards unpublished changes. |
| Return either quest item while another character watches. | Amber rings and drifting sparks rise from the glass. The lit lamp remains after the sparks fade. |
| Transition a live event to an active phase or completion on the server. | A short constellation rises or falls around the local player. The renderer ignores scene text, objectives and custom coordinates. |

### Compatibility and limits

- Standard clients continue receiving UO gumps, mobiles, items, animation and sound. Structured effects use the existing negotiated `effects.structured` channel. No extra UO opcodes are sent. The live-event cue consumes `world.live-event-director` notifications.
- The Player calendar (`[calendar`) and director lists show active events during their scheduled time. Public clients receive only the current act, its objectives and the event's public title, description and timing. Author identities, environment data, drafts and unreleased acts stay private. A withdrawal or completion can clear an already announced event using only its ID, status and revision. Staff retain the authoring view.
- Each ward cue references only the serial already projected for that viewer. A virtual guardian's underlying decoration, rules and passage destination stay on the server. Leaving the facet, losing visibility, removing a projection or resetting the session clears the overlay. A missed cosmetic packet does not affect access or interaction.
- The 3D renderer reuses the bounded 2D stage data and the existing depth-tested particle buffer. Combat has priority. The decorative pass uses up to 900 remaining points, with at most 24 actor or item cues and 50 panes. Reduced motion keeps the marks still.
- Run the focused checks from `apps/server` with `pnpm exec vitest run test/lab-unlit-lantern.test.js test/arcane-stage.test.js test/house-ward-visibility.test.js`. From `apps/client` run `pnpm exec vitest run test/diorama-arcana.test.js test/diorama-effects.test.js test/arcane-stage.test.js`. The walk test uses the installed Trammel tiles when available.
