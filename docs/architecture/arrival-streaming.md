# 2D arrival and rider rendering

The client uses ordinary UO positions and equipment updates. On first entry, after a teleport or after a facet change it starts the four nearest 8×8 static blocks and their nine shared terrain corner samples in the same turn. The range loader merges compatible reads. Only the player's own block gets an early art pass, capped at eight distinct visible graphics. An abandoned destination cannot schedule more art. No off-screen sprites are allocated by this pass.

An evicted chunk releases its population slot immediately. A delayed completion from that chunk cannot decrement the number of active chunks on the new map. A house or ship reuses the distinct textures prepared for that multi, keeping placement order, individual hues, lights and roof behavior. Single pieces keep their reveal animation. Large structures avoid a separate scaling animation on every wall and floor.

## What to verify

1. Start a fresh session in Classic. Ride a horse, turn, run and stop in a busy street. Hair, clothing and the rider should face the same way. A frozen rider should hold the first gait pose.
2. Cross a moongate and teleport again while the first view is streaming. The new destination should begin loading immediately. Check a multi such as a docked ship for continuous edges.
3. Equip a hood, change a cloak or dismount while art is loading. A removed layer cannot remain attached to another form. A compatible previous pose remains visible until the incoming frame is ready. A cold incompatible form may briefly show just the name.
4. Repeat with the optional Originals pack. Its fitted sets still publish together. A missing fitted pose falls back to native art. Shared equipment banks stay distinct from creature banks.

The animation loader counts started and coalesced requests in `mobileFrameStats.cycles` and `mobileFrameStats.sharedCycles`. These count work requests, not network bytes. Only concurrent requests for an identical graphics pack, body, wearer context, action and direction share work. The next request can reload an evicted page.

Run `pnpm --dir apps/client exec vitest run arrival-streaming.test mobile-wearables.test mobile-animation.test multi-anchor.test originals-wearable-fit.test`. The arrival fixture checks one lookup for 80 repeated wall pieces and one shared job for 64 concurrent requests. Its pack-specific cases use synthetic frames so they can also run without private art.
