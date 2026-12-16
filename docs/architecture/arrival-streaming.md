# 2D arrival and rider rendering

The client uses ordinary UO positions and equipment updates. On first entry, after a teleport or after a facet change it starts the four nearest 8×8 static blocks and their nine shared terrain corner samples in the same turn. The range loader merges compatible reads. Only the player's own block gets an early art pass, capped at eight distinct visible graphics. An abandoned destination cannot schedule more art. No off-screen sprites are allocated by this pass.

An evicted chunk releases its population slot immediately. A delayed completion from that chunk cannot decrement the number of active chunks on the new map. A house or ship reuses the distinct textures prepared for that multi, keeping placement order, individual hues, lights and roof behavior. Single pieces keep their reveal animation. Large structures avoid a separate scaling animation on every wall and floor.

## What to verify

1. Start a fresh session in Classic. Ride a horse, turn, run and stop in a busy street. Hair, clothing and the rider should face the same way. A frozen rider should hold the first gait pose.
2. Cross a moongate and teleport again while the first view is streaming. The new destination should begin loading immediately. Check a multi such as a docked ship for continuous edges.
3. Equip a hood, change a cloak or dismount while art is loading. A removed layer cannot remain attached to another form. A compatible previous pose remains visible until the incoming frame is ready. A cold incompatible form may briefly show just the name.
4. Repeat with the optional Originals pack. Its fitted sets still publish together. A missing fitted pose falls back to native art. Shared equipment banks stay distinct from creature banks.

## First pose and crowded stops

The client combines arrival and equipment notifications within one microtask. It requests frame zero of the resting pose for the player and up to four nearby arrivals in that turn. A local turn prepares the next rest pose while the stride is still playing. The first resolved mount frame is remapped to the rider's gait immediately, including when their frame counts differ. Combat and the movement clock keep their ordinary cadence.

In Enhanced 2D the renderer gives a newly arriving outfit or a turning mounted rider up to 64 ms to assemble before displaying a partial pose. An existing mounted pose stays intact during this window. A missing layer retries independently afterward. A death, a change of form or a new mount never reuses incompatible art. War mode bypasses the wait.

A complete stationary outfit reuses its live sprites until a frame, direction, wearer, equipment, dye, asset revision or other rendering dependency changes. Pack and admin art refreshes invalidate previous mobile caches. Returning from a long ride rebuilds stale visuals from world state. After eight seconds out of range, up to eight old visuals retire per tick. Player and nearby sprites remain resident. Two weak one-MiB generations retain frequently targeted silhouettes across hit-mask cache rollovers without pinning their textures.

The synthetic plaza in `mobile-continuity.test.js` checks 72 actors with ten layers each. Across 120 stationary updates the Classic and Originals fallback paths each went from 86,400 additional equipment frame requests to zero. This counts repeated lookups for the same pose. The fixture uses synthetic frames, no GPU and no private art. Turn, hue, reload and cold-layer cases separately check invalidation. Run `pnpm --dir apps/client exec vitest run mobile-continuity.test field-readability.test field-mode.test`.

## Readability

Enable Enhanced 2D, Smart floors and the Enhanced or Cinematic atmosphere profile to see all of the following. Return to classic visuals by switching off Enhanced 2D.

- Select a creature. A teal marker shows selection and a warm marker shows the current attack. A server clear removes the combat marker even when the attack-last macro remembers the previous enemy. A combat ring follows the original cursor hotspot.
- Walk behind foliage, a tall prop and an open doorway. CPU-backed art uses a 24×24 alpha thumbnail and weighted head and torso samples. Compressed pages fall back to projected bounds. Open doors, navigation surfaces and rear walls retain normal behavior.
- Compare a dark outfit against dark ground and pale stone. The existing post-dye light pass reads the local land palette to estimate background brightness behind the player. Matched brightness increases edge contrast slightly. Missing palette data disables this adjustment. It uses no additional drawing pass or framebuffer readback.

The animation loader counts started and coalesced requests in `mobileFrameStats.cycles` and `mobileFrameStats.sharedCycles`. These count work requests, not network bytes. Only concurrent requests for an identical graphics pack, body, wearer context, action and direction share work. The next request can reload an evicted page.

Run `pnpm --dir apps/client exec vitest run arrival-streaming.test mobile-wearables.test mobile-animation.test multi-anchor.test originals-wearable-fit.test`. The arrival fixture checks one lookup for 80 repeated wall pieces and one shared job for 64 concurrent requests. Its pack-specific cases use synthetic frames so they can also run without private art.
