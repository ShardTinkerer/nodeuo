# Director

Open **Admin → Director** with an Admin account. Each tool works on the current shard. A preview, an exported test and a live publication have different effects.

## Cinematics

1. Pick **vesper-night** or **vesper-dawn** for the two lighthouse sequences. The first visits to a council, mentor and commission board can request **seven-ports**, **mentor** and **noticeboard** respectively. On a shard without a saved sequence, Director offers a private starter. **New scene** creates another ID. A new ID needs a client trigger.
2. Select a cue or drag the playhead. **Add cue at playhead** inserts a caption there. Set the time in milliseconds and select a type. Use **Duplicate** to repeat a cue, **Remove** to delete it and **Sort by time** to arrange the sheet. Equal timestamps preserve their order.
3. Enable **Sound** for the local audio preview. **Play** stops when the tab becomes hidden. Reduced motion skips camera movement, shake and fade. The large preview helps check timing. The game places the artwork on a smaller story card. A pan moves the view for 3.6 seconds and returns to the player. Manual panning takes priority.
4. **Reset draft** returns to the loaded version. **Export JSON** saves just the selected scene. **Publish timeline** asks for confirmation, checks the settings revision and preserves other scenes. When another operator has changed the settings, export the draft and reload before merging.

Director accepts up to 128 scenes with 1–256 cues per scene. IDs contain 1–64 letters, digits, dots, underscores or dashes and start with a letter or digit. Cue times range from 0 to 600,000 ms.

| Cue | Value |
| --- | --- |
| Artwork | `vesper-night`, `vesper-dawn`, `seven-ports`, `mentor`, `noticeboard` or `drawing-room` |
| Music | `vesper-nocturne` or `vesper-daybreak` |
| Caption | 1–240 characters |
| Camera pan | Eight directions, clockwise from up |
| Camera shake | Magnitude 1–10 |
| Fade | A 700 ms dark overlay |

The bundled media lives in `apps/client/public/custom/ui` and `apps/client/public/custom/music`. The editor loads only the named files through authenticated admin routes. These files work independently of the optional `nodeuo-originals` graphics directory.

The server advertises `cinematic.timeline` to compatible sessions when timelines are configured and the feature is enabled. Reconnect after enabling it. The web client calls `requestNodeUOCinematic(net, id)`. The response includes the cues and a server start time 250 ms ahead. Publication alone starts no playback. Standard UO clients receive their ordinary world and dialogue packets.

## Cast & dialogue

**Template library** edits a row in the active content profile's `config/npcs.json`. The image shows the base body. Enter single whole numbers for skills in tenths, and single values or ordered comma-separated ranges for attributes. **Save template** uses the data editor's backup and file version checks. Reload scripts separately to activate the template for future spawns.

**Quest dialogue** lists registered conversations that have an intro. Choosing a matching template can select a conversation for convenience. The two selectors and saves remain independent.

- Add a node, speech and reply choices. Each reply can jump, accept, complete or close. Choose a destination for transitions.
- Make a choice in the preview, select **Simulate objectives**, then revisit the giver and inspect the transcript. The rehearsal runs the quest engine on a temporary browser player. Editing the conversation restarts this rehearsal.
- **Discard draft** resets the local editor. **Export** downloads the dialogue and quest ID.
- **Publish override** validates the dialogue, compares the revision and the previous text with the running shard and activates the override after a successful disk write. When the version has changed elsewhere, export the draft and reopen the editor before merging. The status shows **Saved override** or **Script default** and the current revision.
- **Use script default** removes the active override and immediately reveals the latest definition registered by the script. **Restore revision** reapplies an earlier saved dialogue. Both operations create a new revision. Unpublished edits in that dialogue are discarded after confirmation.

The shard keeps up to eight revisions per quest ID in `<saveDir>/director-dialogs`, including resets. Include this directory in backups. Each override can contain up to 128 KiB of dialogue. Overrides survive script reloads and server restarts. Objectives, rewards, stage metadata and callbacks continue to come from the script. When a script stops registering an intro for that ID, the override stays dormant. If a history file cannot be read, the server logs its name and prevents overwriting it. The script default remains available. A standalone admin host without a dialogue store explicitly shows **Session only** and **Apply live** until the next reload.

## World checks

**Run again** exercises registered quests on temporary browser players. Each row shows acceptance, duplicate protection, an unrelated event, objective credit, a failed delivery, a retry and repeated-claim protection. **Issues only** filters failures. **Export report** saves the checks with the available aggregated activity and transfer data.

**Chain stage checks** compares each objective with the loaded chain runtime's supported progress sources. The offline fallback marks custom sources for manual review. **Export chain tests** writes a Node test for each chain and its expected stage order. Each test loads the local chain catalogue and checks admission, early claims, stage completion using synthetic counters, retry after failed delivery and final payout count.

Run downloaded tests from the matching repository root with `node --test path/to/nodeuo-chains.test.mjs`. Use the same content profile that produced the export. These checks cover transition logic. Confirm creature availability, pathfinding and real event producers separately.

The dashboard uses samples from Operations and the game system telemetry.

- **Population** plots the busiest sampled cells, up to 256 across all maps. Filter by facet and group. Circle size follows the selected count. Click a cell or choose it from the list to open the ISO editor at its center. A restored editor draft takes priority over this camera link.
- **Script peaks** shows the eight slowest recorded callback peaks in milliseconds.
- **Transfer volume** sums the positive postings of the latest 250 available receipts by category. This measures credits and can include transfers between accounts.
- **Completed activities** shows completions against starts for the busiest recorded systems.

## Player trace

Find a character and select **Inspect**. A snapshot projects the current location, pack availability, objective counters and possible causes of a blocked claim. It covers registry quests, story chains and Mondain quests. Compare cached gather counters with the in-game quest book. A completed objective can still have a missing reward template or a delivery problem. No claim is made during inspection.

**Watch for 5 min** starts a bounded recording for this operator. Reproduce the issue while the watcher is running. The server keeps up to 128 recent kill, crafting and practice events for the selected character. Reasons such as summoned or controlled creatures can explain exclusions from chain progress. Earlier history is unavailable. The watcher stops on request or after five minutes. At most eight operators can watch simultaneously, with one active character per operator.

The visible page requests a snapshot every five seconds and holds up to 64 samples in memory. Step backward to inspect an earlier state and use **Latest** to resume following the newest sample. **Stop recording** keeps the recorded samples until you leave the tool or select another character.

**Export completion test** saves objective IDs and counts for a measurable registry quest or chain stage. The generated test excludes player names, serials, coordinates and item records. Run it from the matching repository root with `node --test path/to/nodeuo-quest.test.mjs`. The chain test uses the local stage definition. A registry test uses the captured objectives with the quest engine's completion and retry rules. Final reward delivery and external callbacks require an in-game check.
