# The Haunted Tide

## A first crossing

1. Sign in to **GM Land**. Type `[gmland tide` on a fresh trial. It puts you aboard a small boat in Trammel and starts **The Pale Meridian** if the Director is idle. If another event is running, finish it first. To try the freight route on its own, use `[gmland harbor`.
2. Keep the anchor down. Look east with **F8**. A larger vessel sails north through the fog, usually taking about ten seconds to arrive. **H** hides the interface. **F8** returns to the isometric view.
3. At the second ship's bell, enter `[tide` and choose **Board vessel**. Reopen the manifest with the same command if you close it or reach the 90-second reply limit. If the ship is still moving, choose **Read the wind**.
4. Visit **Chart cabin**, **Open hold** and **Hidden scuttle**. You can also double-click the log, the sealed hold and the scuttle within four tiles. These are stations on the deck. The ship is a standard UO multi with no separate lower floor.
5. The first player to decide chooses the ending for everyone aboard. **Ring for Tam** awards a memorial lantern. **Take the silver** awards a silver token. Only the deciding player receives the gift. Leave room in your backpack. Use **Return** to get back to the original boat.

The trial lasts at most five minutes. After the decision the vessel stays for up to another minute, within the original time limit. The crew, deck objects, clue state, result and return boats are saved with the passage. The Director timeline itself runs in memory. A restart can skip later announcements. When a return boat is lost or more than 24 tiles away, the harbour master tries a safe landing in Britain.

The story uses standard mobiles, items, speech and server gump replies. The additional light and spectral effects use negotiated regional data. A client with no NodeUO features can complete the story on a NodeUO shard. Other emulators do not acquire the story or the commands by connecting the web client. The private graphics pack is optional.

## Freight and rescue

Use `[tide` on your ship. The pilot can take a contract within nine tiles of a stop, with the anchor down and five ordinary logs in a single stack. **Load & embark** consumes the logs and puts Nia on board. **Deliver cargo** at the next stop pays 65 gold once and adds timber to that market. **End contract** at a stop dismisses the passenger and forfeits the timber.

| Trammel stop | X | Y | Next stop |
| --- | ---: | ---: | --- |
| Vesper Roads | 3076 | 800 | Moonglow |
| Moonglow | 4220 | 1700 | Magincia |
| Magincia | 3750 | 1970 | Vesper |

In GM Land the second stop is at **3076, 832** and leads back to Vesper. For a fresh, north-facing boat at the first stop, try these commands in order.

```text
[boat anchor raise
[boat right
[boat right
[boat forward 16
[boat forward 16
[boat anchor drop
[tide
```

Use `[boat status` to check heading and position if another vessel blocks the route. An anchored ship avoids storm damage. A moving ship in a squall loses up to 35 hull points every 30 seconds. Storms alone cannot sink the hull. **Repair** uses five logs for up to 200 points. Stop close to a castaway, drop anchor and use **Throw line** within eight tiles. **Land survivor** at a stop pays 25 gold. A castaway is lost if the ship sails away or two minutes pass.

## Direct a passage

In **Director → World events** load **The Pale Meridian** or **Harbour procession**. The second template takes a porter and mule through the Britain docks. Watch from `[go 1485 1756 -2`. For a ferry, choose **Ferry** on a travelling cue at sea level, Z −5. The ferry waits twelve seconds before leaving. Passengers can board from an anchored vessel within fourteen tiles. Sixteen return berths are available.

Select a travelling cue and click the grid or edit **East** and **South**. Each waypoint is relative to that cue's departure tile. A route accepts one to twelve waypoints, offsets up to 32 tiles per axis and up to 128 total grid steps. Ships resolve east/west first. Give the party time to arrive. A blocked route retries until expiry. The preview estimates actors, objects, effects and travel distance. It cannot predict CPU cost or guarantee clear water.

**Start when** checks the conditions at the time you press Start. Night runs from 20:00 until 06:00. Weather accepts a local storm or fog bank. The crowd check counts living, visible players within 18 tiles. A **Crew released** decision can branch on the ship's ending. Export a JSON score to move it between installations. Import validates a file of at most 64 KiB on the server without starting playback. Test in GM Land before using the live target.

Only one travelling party can be active at a time. Occupied or cargo-bearing hulls are retained separately after a passage. Ship removal is retried at 15-second intervals. A previous visitor near the vessel can anchor the same boat and select **Retrieve cargo** for a 90-second recovery window. Up to eight pending hulls can wait for cleanup. They still occupy their berths. Inspect cargo and disconnected passengers before clearing a blocked berth.

## Repeat the visual check

Use local game data. For the second run, install the optional pack in `apps/client/public/custom/nodeuo-originals`. Run from the workspace root.

```sh
node tools/audit/diorama-browser.mjs --edition --realm --tide
node tools/audit/diorama-browser.mjs --edition --realm --tide --originals
node tools/audit/realm-gallery.mjs --tide
```

Open `artifacts/tide/index.html`. The 24 views per pack include the encounter, both cameras, the bridge, the bank, the docks and four seasons in Yew. The gallery adds comparison sliders when matching earlier images exist under `artifacts/tide/before/{classic,originals}`. The cameras share 3D geometry. Lighting, NPC positions and weather can differ from one run to the next.
