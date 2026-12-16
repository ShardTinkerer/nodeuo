# Living Trammel · 3D field guide

## A private dragon rehearsal

1. Start **GM Land** from the control panel, enter the sandbox and wait for the 2D map. Use the normal Trammel facet. The command belongs to the lab.
2. Enter `[gmland legends` in game chat, then press **F8**. Face west (270°) at the castle. If already in 3D, open chat with **Enter**, issue the same command and drag to turn west. Use **H** to hide or restore the HUD.
3. Stay within four tiles. At two seconds a skeleton and a fox arrive. At eight seconds a tyrannosaurus takes their place. At fourteen seconds the dragon arrives. Watch its jaw, wings, the colour of the paving and the changes at 48 and 19 percent health. The show ends after 26 seconds.
4. Type `[gmland legends stop` to stop early, `[gmland legends` to replay or `[gmland gate` to return. The rehearsal moves your character to the viewing point. Projected actors are private, cannot be looted and do not enter the world save. Their attacks do not change your health.

For a real encounter use a **disposable sandbox** and the normal staff commands `[spawnmob skeleton`, `[spawnmob blood-fox`, `[spawnmob t-rex` or `[spawnmob crimson-dragon`. These create actual creatures. Stopping the rehearsal will not remove them.

## Try the systems separately

- **Move.** Enter `[go 1406 1626 28` on Trammel. Face west, walk with **W**, run with **Shift + W**, switch shoulders with **T** and compare the view on horseback. **F** toggles the orbit camera. **F8** returns to the 2D map. Both views share one character, inventory and movement stream.
- **Look and listen.** In **Tab → Display** compare **Detail** on Auto and Low. Adjust **Footstep motion**, **Ambient motion** and **Weather flashes** independently. Turn on positional and environmental audio, then step behind a wall near a forge. Compare a rainy market with the sheltered side of a roof. Visit Despise for the underground light and reflections.
- **Dress a character.** Equip a cloak, shield and dyed armour, run up steps and turn the camera. Compare the hands, shoulder view and equipment window (**P**). **O** labels nearby items. Use **U** on a reachable chest.
- **Rehearse a spell.** With access to an Arcane Schema Codex, open the Grimoire and choose a draft such as Signal flare. Under **Spell graph**, select a **Visual** block, **Design effect** and **3D**. Change the pattern and hue, then select **Use this effect** and **Apply block**. Rehearsal alone spends no mana. A cast still requires a valid spell and an approved target.
- **Author a creature.** In the admin asset library choose **3D model** next to **2D artwork**. Open **Skeleton**, enable **2D**, play a clip and scrub the timeline. Test the hand markers under **Equipment joints** and compare the rain and combat presets. For a shared body, open body **1294** in the bestiary and inspect the definition rows. Preview a variant before publishing. **Remove this variant** and **Restore default** have different scopes. See [3D Studio](3d-studio.md).

## Milestone map

The numbers group the development work. They are separate from release tags and protocol versions.

| Stage | Area | What to check |
| --- | --- | --- |
| 1.7 · I | [Bestiary](3d-bestiary.md) | Compare silhouettes across the monster and NPC registries, transformations and wearable layers. |
| 1.7 · II | Shared bodies | Recognized names and a negotiated NodeUO appearance key can distinguish families sharing one body. An anonymous body still has a default. |
| 1.7 · III | Animated geometry | Local skinned models use sampled clips and GPU skinning. The procedural actor remains available during loading and on failure. |
| 1.8 · IV | Movement | Watch weight transfer on stairs, head turns, blinking, seated poses and falls. |
| 1.8 · V | Equipment | Compare covered layers, cloth motion, elbow bends, hand anchors, parry and dodge reactions. |
| 1.8 · VI | Magic and combat | Dragon breath starts at the head. Fire and frost cast local light. Combat reactions use server events. |
| 1.9 · VII | [Surfaces and weather](3d-atmosphere.md) | Compare wet paving, sheltered wood, runoff, drying, snow tracks and disturbed grass. |
| 1.9 · VIII | Town life | Nearby workers and speakers have contextual gestures. A switch or concealed door still follows the shard graphic. |
| 1.9 · IX | Underground | Look for cave lighting, low mist, webs, drops, bats, shadows and moving water. |
| 1.9 · X | [Sound](3d-audio.md) | Test footsteps, local echoes, dampening behind walls, mounts, spells and quiet scenes. |
| 2.0 · XI | [Studio](3d-studio.md) | Import a GLB, inspect clips and bounds, assign joints, compare variants, check attribution and roll back. |
| 2.0 · XII | Frame budget | Compare the crowd on Auto and Low. Track submitted frames, terrain gaps and upload bytes separately. |
| 2.0 · XIII | Shard scenes | Try the castle rehearsal. In a sandbox house compare permitted projections, veils, awakened decorations and portal views as an owner and a visitor. |

## Compatibility and source data

The renderer takes visible UO state as its input. Classic connections keep the usual body, item, animation, movement and effect packets. NodeUO-specific appearance hints and scene data require the negotiated extension. A viewer only receives the scenes authorized by the server. An external shard may provide neither names nor appearance hints. In the local survey 43 definitions across 20 IDs could then resolve to a different family.

The [starter rigs and credits](../apps/client/public/client-rigs/CREDITS.md) and the [native animation pack](3d-model-coverage.md) ship separately from the optional Originals artwork. Serve the client over HTTPS or localhost for Web Crypto digest verification. No external model host is contacted during play. This rehearsal features the skeleton, Blood Fox and tyrannosaurus. The [island tour](3d-island.md) includes a model source switch for comparison. Follow the [bestiary survey](3d-bestiary.md) to reproduce the coverage counts.

## Repeat the checks

Use a local development checkout with the exported game data, the lab dependencies and a browser. The browser audit launches an isolated lab. Run one browser job at a time. Omit the Originals runs if the private art pack is absent.

```sh
node tools/audit/diorama-silhouettes.mjs
node tools/audit/diorama-browser.mjs --legends --show
node tools/audit/diorama-browser.mjs --legends --show --originals --film
node tools/audit/diorama-browser.mjs --legends --crowd
node tools/audit/diorama-browser.mjs --legends --crowd --originals
node tools/audit/diorama-browser.mjs --endurance --short
node tools/audit/protocol-differential.mjs
```

The local captures are under `artifacts/diorama/legends`. The film option records a silent canvas WebM. The optional gallery uses a converted `originals/rehearsal.mp4` and separate Studio, character and spell exercise captures. Run `node tools/audit/diorama-gallery.mjs --legends` to assemble the available media.

### Reference measurements

Edge on Windows, ANGLE D3D11, RTX 4080, 1440 × 940. The fixed camera looked at 29 characters in rain for about 1.8 seconds per sample after warmup. These are intervals between submitted scene draws. The ambient redraw cadence differs from the browser animation clock.

| Art | Detail | Animated rigs | Median / p95 draw interval | Incremental WebGL uploads |
| --- | --- | ---: | ---: | ---: |
| Classic | Auto | 9 | 33.3 / 33.4 ms | 19.7 MiB |
| Originals | Auto | 9 | 33.3 / 35.1 ms | 20.7 MiB |
| Classic | Low | 3 | 33.3 / 33.5 ms | 12.6 MiB |
| Originals | Low | 3 | 33.3 / 33.5 ms | 11.2 MiB |

A separate mounted patrol crossed the Britain bridge nine times in 16.1 seconds with zero reported terrain gaps. Its 912 browser animation intervals had a median of 17.6 ms and a p95 of 18.4 ms. This is a short check on one discrete GPU. Integrated graphics, long sessions and other browser engines still need measurements.

A local stock ServUO test connected through the bridge, created a character on Trammel, entered first person in New Haven, recovered from an obstructed step, moved west and returned to 2D. The first movement sequence after login or resync was zero. This exercises the standard route without the private extension.
