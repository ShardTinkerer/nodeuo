# The Northern Lights

Three crystals stand on the northern coast of Trammel. Play the first three notes, then repeat the phrase with one extra note each time. The circle shares a single score, so one player can perform the entire song or several players can take turns. Each character who plays a correct note can collect one keepsake.

## Play in GM Land

1. Open a [GM Land](../admin/gm-land.md) session. For the clearest view, set **Weather → Midnight**, choose clear weather and turn off any custom light level. The default song can be played in daylight too.
2. Enter `[gmland aurora` or choose **Challenges → Northern Lights** in `[gmland`. This starts the rehearsal if the Director is idle and takes you to the circle. If [The Lantern Watch](lantern-watch.md) or another event is running, finish it first.
3. Stand at the centre, alive and visible. Enter `[aurora` and choose **Listen**. Each note has a sound, a flash and a journal caption. Wait for the echo to finish. **Show score** reveals the whole phrase even with audio muted.
4. Double-click a crystal or use **Play Tide**, **Play Star** or **Play Dawn** in the gump. Give each note about half a second to ring. A wrong note leaves your progress intact. Use **Read circle** or reopen `[aurora` after another player takes a turn.
5. After the fifth note of the final phrase, open `[aurora` and choose **Collect shard**. The final note leaves at least 45 seconds to claim the reward. If less time remains, the server extends the event to cover that window. Make room in your backpack and check your carrying capacity. The **Shard of the northern lights** goes directly into your pack.

The preset places the centre at **3994, 180, 0** on Trammel. Staying there puts all three crystals within reach. If the gump reports that a note is still ringing, wait briefly before trying again. The circle accepts one note every 230 ms across all performers.

| Crystal | Position | X | Y |
| --- | --- | ---: | ---: |
| Tide | West | 3992 | 179 |
| Star | North | 3994 | 177 |
| Dawn | East | 3996 | 179 |

<details>
<summary>Show the three phrases for melody seed 317</summary>

| Phrase | Notes in order |
| --- | --- |
| 1 | Dawn → Star → Tide |
| 2 | Dawn → Star → Tide → Dawn |
| 3 | Dawn → Star → Tide → Dawn → Tide |

Each phrase starts again at Dawn. A different seed can change both the opening order and the final two notes.

</details>

## See the light change

In the NodeUO web client, press **Alt+Shift+2** and choose **View → Enhanced** in the Field kit. Watch the crystal crowns respond to the notes and look along the shore for colour on the water. Compare the quiet circle with the scene after all three phrases.

Press **F8** from 2D for first person. Stand three tiles south of the centre at **3994, 183**, face north and tilt the view up. Drag with the left mouse button or press **M** for mouse look. Press **H** to hide or restore the interface. **Enter** opens chat for `[aurora`. Press **F8** again to return to 2D.

The sky brightens with each completed phrase. At the end, watch for a brief meteor. The first-person effect needs darkness and open sky. Rain, haze and snow reduce its intensity. Reduced motion keeps a steady display and omits the meteor. The 2D water effect requires Enhanced 2D. See [the Field kit](../2d-enhanced.md) and [3D controls](../diorama.md) for the other settings.

## Run a performance from the Director

In **Director → World events**, select **The Northern Lights** and click **Use template**. Choose **GM Land** as the destination, click **Validate**, then **Start rehearsal**. Use **Read status** to check completed phrases and the number of performers. **Stop & clear** immediately removes the event crystals and ends collection, even during the 45-second window. Players keep any shards they have already claimed.

The template lasts seven minutes. For a custom score use a **Northern lights** cue, a melody seed from 1 to 65,535 and a duration of 60 to 600 seconds. A score can contain one crystal circle or one travelling party. The preview checks the terrain at the centre and the three crystal sites. At start the server also checks for houses and obstructing items. Choose public, nearly level ground and keep all four tiles clear.

For a persistent event, review the destination and coordinates, select **Main shard**, use **Start live…** and confirm with `RUN LIVE`. Players travel to the site and use `[aurora`. The GM Land travel command belongs to the test world. A world save retains the active song, contributions and claims. The deadline continues during downtime. If the song expires or a crystal goes missing, the server ends the event.

## Compatibility and checks

The server owns the score, note timing, participation and reward. Standard UO clients can complete the event over TCP using ordinary speech, items, double-clicks, gumps, sounds, effects and container updates. No custom art pack or NodeUO negotiation is needed to play. The commands require a shard running this system.

The optional `world.environment` feature supplies nearby NodeUO clients with the public scene, including the seed, phrase, active note and crystal positions. Participant identities and claim records stay on the server. The renderer checks the matching visible world item before accenting a crystal. Classic and the optional Originals set use the same event rules.

Run these checks from the repository root with local map assets and the workspace dependencies installed.

```sh
pnpm --dir apps/server exec vitest run aurora event-direction
pnpm --dir apps/client exec vitest run diorama-aurora polar-sea regional-scene
node tools/audit/gm-land.mjs --aurora
```

The native TCP check follows the login relay without negotiating NodeUO. It plays all twelve notes, double-clicks each crystal, checks the sound and effect packets and verifies one backpack delivery even when the claim response is replayed. Add `--watch` to run the harbour rehearsal first.

For browser captures, install the browser test dependencies. Run the Classic capture first. The second capture uses a locally installed Originals pack. Build the comparison gallery once both sets are available.

```sh
node tools/audit/diorama-browser.mjs --edition --aurora
node tools/audit/diorama-browser.mjs --edition --aurora --originals
node tools/audit/realm-gallery.mjs --aurora
```

Open `artifacts/aurora/index.html` to compare the circle, the score, the reward and the northern sky in both sets.
