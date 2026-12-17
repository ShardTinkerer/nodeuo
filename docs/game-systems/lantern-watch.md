# The Lantern Watch

A crew waits offshore in the fog. One to three keepers can bring the Amber Tern back to Britain. The three lamps, the moving ship and its sailors are ordinary world entities on Trammel. The normal client artwork is sufficient.

## Play it in GM Land

1. Open `[gmland`, choose **Weather → Midnight** and turn off custom light levels. The watch works by day too. Starting the watch does not change the shard clock.
2. Enter `[gmland watch` or pick **Challenges → Lantern Watch**. The first visitor starts the rehearsal. Subsequent visitors join it. If another event or passage is running, finish it first.
3. Use `[watch` to read the current order and the time left. Stand within two tiles of a post and double-click it or use the gump button. You must be alive, visible and within sight. Different characters can light consecutive posts.
4. Look southeast as the last lamp comes on. In the web client use **F8** to switch views. For a clear view of the signal, stand near 1483, 1766 and look towards 140° at night. In 2D the minus button fits the ship and the pier together.
5. The ship travels nine tiles north. Wait for the bell and the message confirming arrival. Open `[watch` again near the pier and choose **Collect 35 gold**. Each participating character can claim once, regardless of how many posts they lit. Make room in your backpack before collecting.

| Signal | X | Y | Z |
| --- | ---: | ---: | ---: |
| North post | 1480 | 1764 | -2 |
| West head | 1480 | 1770 | -2 |
| East head | 1484 | 1770 | -2 |
| Ship at anchor | 1492 | 1774 | -5 |

## Run it from the panel

In **Director → World events** choose **The Lantern Watch**, load the template and validate it. Rehearse on GM Land first. The chart shows the three posts and the approach. The progress display counts the lit posts and reports the ship's phase. To run it on a persistent shard, select the live target and use the explicit live confirmation. Players there use `[watch`. They walk to the pier themselves.

The template lasts five minutes. The last 30 seconds are reserved for arrival and payment. The fixed route requires Trammel, the template origin (1482, 1766, -2), zero watch offsets and at least 45 seconds. Keep the three posts and the channel clear. The ship obeys the normal sailing rules and can be delayed by storms or blocked by another vessel. The event never pays for a ship that failed to arrive. **Stop & clear** ends the watch and removes its temporary equipment and crew. Other players' items are left in place.

On a saved shard, a normal shutdown preserves the active watch, matching fog, crew, lights, voyage and payment records. The deadline runs on wall time, including downtime. The general Director timeline does not resume unrelated cues. A resumed watch remains visible to the Director until stopped or expired. A disposable GM Land reset discards the rehearsal world.

## Compatibility and checks

Standard UO interactions, gumps, item and boat packets carry the gameplay. The optional `world.environment` scene adds the public lamp positions and state to negotiated clients. It omits participant and payment records. Client-side cues require matching world items. A static cue remains when motion is reduced. See [2D lighting](../2d-enhanced.md) and [3D rendering](../diorama.md).

Run the following from the repository root with extracted local maps and the browser test dependencies installed. The second capture uses the optional local Originals set. Neither capture modifies a running player world.

```sh
pnpm --dir apps/server exec vitest run harbour-watch boat-visibility haunted-tide event-direction
pnpm --dir apps/client exec vitest run regional-scene quay-light diorama-signal
node tools/audit/gm-land.mjs --watch
node tools/audit/admin-director-browser.mjs
node tools/audit/diorama-browser.mjs --edition --watch
node tools/audit/diorama-browser.mjs --edition --watch --originals
node tools/audit/realm-gallery.mjs --watch
```

Open `artifacts/watch/index.html` to compare the two sets. The TCP test uses the standard login relay, double-clicks, world item updates and a gump payment response without negotiating NodeUO features. The camera script uses GM travel to reach the posts and normal gump replies to complete the watch. The night beam moves between captures. The evening shot uses the rehearsal clock. See [archived field checks](https://github.com/nerdrip/nodeuo/blob/v1.3.2/docs/audits/lantern-watch-2026-12-16.md) for the separate performance measurements and their limits.
