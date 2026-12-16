# Wildlife and the enchanted court

## Field notes

On a disposable GM Land instance use `[spawnmob dire-wolf`, `[spawnmob crow`, `[spawnmob giant-spider` or `[spawnmob ancient-wyrm` with staff privileges. These are real creatures. Enter first person with **F8**. Face the creature from a few tiles away. Observe a calm animal for at least eleven seconds. Walk or attack animations take priority over rest gestures.

- **Wolves and deer.** Compare a hunting dog's shorter muzzle, a white wolf's neck and a hart's brow. The shoulder girdle drops during a sniff, the animal raises its ears to listen and its tail follows with a delay.
- **Corvids and spiders.** Look for a short hop, a turn of the head and a feather shake. A stationary spider tests the ground with successive feet. Only the player's normal movement commands can move a player across tiles.
- **Dragons.** Compare a drake with an ancient wyrm. The proportions of their horns, throats, tail and wing spars differ. The projected breath leaves the animated head even as the creature looks around.
- **Elementals and undead.** Water and fire form winding currents around the core. Earth lifts angular fragments. A lich's moving crown of shards, a wraith's trails and a zombie's uneven gait distinguish their motion.

## How the models work

The 81 procedural body profiles in `diorama-fauna.js` share family skeletons. They author joint lengths, angles and surface proportions for 49 mammals, 18 dragons and 14 arthropods. A nearby skinned GLB or explicit model override can replace the procedural appearance. For comparisons use [3D Studio](3d-studio.md).

Small asymmetries and gesture timing are deterministic functions of the visible body and serial. They persist while the same identity is present. A shard can recycle a serial. The renderer does not store a creature history or change colours assigned by a shard.

The director samples up to five nearby idle actors within seven tiles on the existing scene clock. Reduced motion and crowds over 22 actors suppress the secondary clock. The mesh remains within the 1,470-triangle allowance for these bodies and the 660-triangle distant budget. No new packets or game data are required. Visual effects and secondary motion do not predict hits or affect gameplay.

## Reproduce the studies

Run at the repository root with Edge and project dependencies installed.

```sh
node apps/client/scripts/diorama-creatures-gallery.mjs --fauna
pnpm --dir apps/client exec vitest run test/diorama-fauna.test.js test/diorama-creatures.test.js
node tools/audit/diorama-silhouettes.mjs
```

The offline WebGL studies appear in `artifacts/diorama/fauna/`. They use posed actors, a controlled background and the client's procedural geometry. See the [full coverage audit](3d-bestiary.md) for registry counts and limits.
