# 2D movement and data streaming

The camera follows the player's projected feet. Both art sets share the same screen-pixel rounding order, even when enhanced overlays are off. Smooth zoom samples an interrupted transition before accepting a new wheel stop. Intermediate half-diamonds remain integral in screen pixels. Integer zoom stops and reduced motion skip easing.

A predicted step keeps the delay reserved by the walker. Classical walking, running, mounted walking and mounted running use 400, 200, 200 and 100 ms respectively before optional pace modifiers. Small server corrections to the height of the same tile adjust the remaining vertical screen offset. They keep the original stride end, facing, run bit and depth rows. Teleports, rejects and map changes still follow the authoritative reset path. The sender does not issue extra movement packets.

The renderer projects the leading screen edge using the actual stride duration, zoom, direction and viewport size. A roughly 400 ms horizon covers one through four tiles. It skips speculative work during zoom transitions and busy frames, limits concurrent warm reads to two chunk groups at rest or four during travel, and reserves at most twelve waiting groups. A group can read the block, adjacent land samples for slope continuity and local statics. Visible chunks have their own higher-priority path. Teleports, remounting and facet changes invalidate queued warm reads. Inspect `leadTiles` and `prefetchInFlight` in the tile renderer diagnostics.

## Verification

Run `pnpm --dir apps/client exec vitest run travel-camera stream-health nodeuo-movement walker-sequence chunk-visual-activation scenery-window field-detail diorama-walk`.

1. Walk up steps or a bridge and switch between walking and running with Shift. Repeat on a horse, with a second client watching. A corrected stair should leave both player and camera on the same trajectory.
2. Zoom in and out rapidly while crossing a tile boundary. Check an odd-sized game viewport and both art sets. The camera should keep the player anchored at each stop.
3. Enable reduced motion or integer zoom stops and compare the immediate transitions. Teleport while moving, then change facet. New terrain should take priority over old speculative requests.
4. Repeat with throttled network and CPU. Compare frame times and chunk readiness along the same route. A count of warm reads is a concurrency observation, not an FPS measurement.
