# Regional scenes

## Try a scene

1. Connect the web client to a NodeUO shard using the **full** or **enhanced** feature profile. Join GM Land, enter `[gmland living` and open `[living` to visit Ember Yard. The lab has its own world save.
2. Rehearse a workday. Let the residents reach their stations, then stand near the smith. Walk behind a closed wall and return. Turn on **Environmental sound** and **3D positional SFX** under Options and raise the ambient and effects sliders. The same sound sources follow the isometric listener and the first-person camera. **Adaptive score accents** allows a storm motif when no recorded music or higher-priority cue is playing.
3. At the lab workshop use **Start a fire**, confirm **Light the forge fire**, then **Douse fire**. Inspect the remaining ash. Letting a fire consume a workshop leaves rubble. A public garden enchantment leaves a bloom. The freight route between Minoc and Vesper leaves short-lived ruts. Public NPC defeats can leave tracks.
4. In 2D use **Alt+Shift+2** for Enhanced 2D. Keep atmosphere and shadows enabled, walk between two lamps after dark and cast an ice or portal spell near an opening. Nearby lights blend on the floor, equipment and illuminated openings. The classic setting retains the previous single-source shadows. Reduced motion, critical frame pressure, disabled flashes and low effect budgets can suppress individual effects.

## Weather for shard operators

Regional fronts are independent of the global Ultima Online weather packet. The event director can start a local storm, rain, snow or fog without switching the entire shard. In GM Land, a test front centered at map 1, X 5832, Y 1112 crosses Ember Yard. A zero drift parks the front. During a severe storm or snowfall, local merchants can seek shelter as part of their regular movement schedule. Other clients still see ordinary NPC movement.

Set `UO_REGIONAL_FRONTS=1` in the server process environment and restart to enable automatic weather. The default is off. Automatic fronts visit Reed Wharf, Copper Court and The Old Oaks on Trammel, or Ember Yard in GM Land. Each public landmark has a four-minute pass in an eight-minute UTC cycle. The centers travel east or west at 0.55 tiles per second. Global precipitation suppresses these passes, as does a manual base-layer front on the same facet. Automatic passes use the clock and public landmarks only. They resume consistently after a restart without creating a save entry.

The server-side event director uses `ctx.regionalScenes`. This interface runs inside the trusted server process. Keep authorization in the calling tool. For example, a test harness with a lab context can run the following.

```js
const front = ctx.regionalScenes.trigger({
  kind: 'storm', map: 1, x: 5812, y: 1112, z: 0,
  radius: 42, intensity: 0.9, dx: 0.5, dy: 0, durationMs: 120000,
});
// Later, cancel only the front owned by this scenario.
ctx.regionalScenes.remove(front.id);
```

Velocities use tiles per second. Radius spans 1–256 tiles for fronts and 1–12 for ground marks. Duration spans one second to 24 hours. Ground marks accept `ash`, `scorch`, `bloom`, `frost`, `rubble`, `rut` and `tracks`. The shard keeps at most 16 authored fronts and 96 marks in its living-world save. Oldest entries of the same category leave first. Automatic marks normally last 15 minutes, or 3 minutes for freight. House interiors, private layers and hidden actors are excluded from automatic marks. Marks contain no account, character or item identifiers.

## Delivery and cost

- `world.environment` carries a regional snapshot with up to 4 fronts and 12 marks. `world.audio-scene` carries up to 8 audible sources. `world.living` carries optional task, lighting and seating hints on residents. The **gameplay** profile supports weather and residents. Spatial sound requires its separately negotiated feature.
- The shard samples once per second, shares the spatial yard index and merchant schedules across viewers and checks visibility separately for each viewer. It sends changed snapshots immediately, spreads the first refresh over seconds 6–12 and refreshes stable scenes every 12 seconds thereafter. An empty snapshot clears an area and receives one retry. The client drops state after 20 seconds without a refresh.
- Clients interpolate fronts locally with the synchronized clock offset, or use the packet time when unavailable. The audio manager updates attenuation and low-pass filters on its existing 4 Hz environment tick. It stops loops on source removal, listener changes or disconnect. Sample IDs reference the player's local sound data.
- Regional hints never spawn a client-side entity, change walkability or require replacement graphics. Standard UO transports receive no extension snapshots.

## Focused checks

```sh
pnpm --dir apps/server exec vitest run test/regional-scenes.test.js test/living-places.test.js test/living-towns.test.js test/nodeuo-wave6.test.js
pnpm --dir apps/client exec vitest run test/regional-scene.test.js test/local-illumination.test.js test/living-atmosphere.test.js test/field-mode.test.js
```
