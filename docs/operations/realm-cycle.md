# A year in Trammel

## First run in GM Land

1. Start a **Town** laboratory and join it. In **Director → Seasons & wildlife** read the settings for **GM Land**. The first run starts with no calendar or extra wildlife. The main world has a separate ledger.
2. Select **Autumn**, choose **1** minute per season, enable **Wildlife & caravan escorts** and select **Apply in GM Land**. Choose **Restart the cycle** when repeating a start without changing the duration. Otherwise edits to zones and wildlife keep the original epoch.
3. In the web client use **Alt+Shift+2** for Enhanced 2D and **Field** for full field weather. Select the Cinematic atmosphere for the richest effects. Keep weather density above zero. Press **F8** to switch between 2D and first person, **F** for the elevated camera and **H** for an unobstructed 3D view.
4. As staff in the laboratory, use `[go 664 859 0` on Trammel to see Yew. Watch a full minute. The final fifth of each season blends into the next in the web client. Daytime deer give way to bats after dusk. Try `[go 1488 1760 -2` for the harbour birds and sunset on water. Check the road edges around `[go 1444 1698 0` and shelter inside the bank at `[go 1439 1691 0`.
5. Try a winter zone centred on the Moonwell (facet **1**, **5760**, **1152**, radius **36**). Return with `[gmland gate`. Choose **Unchanged** for a circular exception, or **Disable cycle & wildlife** to remove all overrides. Live changes require an Admin session and the confirmation `APPLY CALENDAR`.

### Interoperability and cost

- The calendar follows server time. Duration ranges from 1 to 525600 minutes. Felucca and Trammel cycle by default when enabled. Other facets need an explicit circle. The first of up to 24 matching circles wins. A region with an authored UO season takes priority.
- Standard clients receive season transitions through 0xBC. They use their own palettes. Negotiated web clients use a small optional calendar value in `world.environment`, with the same viewer, map and expiry checks as regional weather. On a different emulator the normal UO season handler still owns the tile remap. Timing out, leaving or disabling the calendar removes the optional overlay.
- The 2D terrain pass samples resident flat art, excludes water and cliffs, and rebuilds a small number of chunks per update. It keeps static colours while the frame governor reduces motion. The renderer uses the real terrain vertices to carry snow over gentle slopes. No generated material is written to either graphics set.
- Water and snow on clothing belong to the local mobile object and fade over time. Full field weather can leave up to four damp prints under a roof. Hit feedback and targeting take priority over gear tints. 3D limits clothing samples to eight people per view. Season colours, cover and highlights are presentation effects and do not alter collision, visibility permissions or weight.
- Wildlife is deliberately local. Public sites on Trammel include the Britain docks, Vesper, Yew and the Vesper–Minoc freight route. The Moonwell has a separate rehearsal group. Wildlife needs a nearby observer, changes with the hour, and seeks nearby canopy or roofs in storms. Cover and route searches are bounded. The visitor pass schedules up to six moves or arrivals per 1.2 seconds. It never removes controlled animals. The freight ledger owns the cargo.

## Defend the Moonwell

Start with the [rehearsal instructions](field-release.md). In **Director → World events** choose **Siege of the Moonwell**. Select a cue and inspect **Play on**. Switch between **Yes** and **No** above the score to see which cues will be skipped. This is a local preview. Only **Start rehearsal** starts the simulation.

- A **Decision** chooses a path for following cues until the next decision. Time ties follow the order of the cues. The preview applies the selected answer to each decision. Live decisions evaluate individually.
- **All active raiders defeated** checks the event's own active waves. The preset brings in two orcs at 12 seconds and checks at 36 seconds, before the wave expires. A timed removal with positive HP never counts as a kill. **Gather players** counts living, visible, connected players within 18 tiles. **After dusk** checks the server hour from 20:00 through 05:59.
- A single **District fate** cue gives the decision an enduring consequence. Victory waives the local shortage levy and multiplies restocking by 1.25. A lost square gains sentries, raises the levy by eight points and multiplies restocking by 0.65. Citizens seek shelter, then join repairs when the watch returns. The public area extends 22 tiles from its centre, within 12 Z. Active sites cannot overlap.
- Enter `[relief` to check progress. After **30 seconds** in GM Land or **30 minutes** live, stand within five tiles of the worksite with normal logs in your backpack. Use `[relief donate` to supply five at a time. Twenty logs reopen the market and start the holiday. The benefit is shared. No currency is minted. A neglected district automatically recovers after 180 seconds in the lab or 180 minutes live. Holidays last 90 seconds or 90 minutes respectively.
- **Stop & clear** before completion removes the running event's temporary objects and its district. Normal completion keeps the district, including its timer, through saves. Historical notices and actual item consumption, combat and purchases remain. Main-shard playback requires a separate target selection and `RUN LIVE`.

## Local verification

From the repository root with the usual private data installed, run the following in order. The second capture uses the optional originals folder. Both commands launch a disposable lab, set the climate and visit regular map locations. To refresh only isometric shots append `--realm-iso` to a capture command.

```sh
node tools/audit/diorama-browser.mjs --edition --realm
node tools/audit/diorama-browser.mjs --edition --realm --originals
node tools/audit/realm-gallery.mjs
pnpm release:check
```

Open `artifacts/realm/index.html`. For before/after sliders, keep the previous edition's matching PNGs under `artifacts/realm/before/classic` and `artifacts/realm/before/originals` before generating the gallery. The camera positions are fixed. Weather, actor motion, light adaptation and asset arrival are not pixel-synchronised. Screenshots, logs and personal art stay outside source control.

For server measurements and repeatable stress scenarios see [login and saves](../architecture/login-and-save.md) and [server pressure](../architecture/server-pressure.md). The [arrival guide](../architecture/arrival-streaming.md) covers 2D timing. [3D field notes](../diorama.md) describe structures, window light, rivers, woodland and combat.
