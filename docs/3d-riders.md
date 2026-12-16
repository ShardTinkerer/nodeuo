# Riders, portraits and spell gestures

## Out on horseback

1. On a disposable GM Land shard, enter `[mounts horse` as an administrator. Press **F8**. Face east, aim at the horse and press **U**. On a regular shard, use a mount your character can ride.
2. Walk a few tiles with **W**, run with **Shift + W**, then stop. Look down at the forelock, ears, tack and hands. Leave war mode and free both hands to see both reins. The hand holding an item stays with its own item. Casting and combat gestures take priority.
3. Press **T** to ride in shoulder view or **F** to orbit. Watch the gait, rider's seat, arms and cloak. Press **Y** to dismount. For a side view of the brief step into the saddle, have a second player ride beside you. A new action interrupts the step.
4. Watch an unmounted horse in a quiet area. It can lower its head, flick its ears and swish its tail. Idle motion is limited by distance, scene density and motion settings. Raised terrain, collision, mount permissions and equipment still come from the normal game.

The horse, unicorn and nightmare share the moving bridle and rider grip. Other mount families retain their own head, tack and neck geometry. First-person rein hands use the same camera-relative frame as the mount. They are simplified when the renderer is under load. A compact crowd omits small fittings, individual fingers and fine portrait detail.

## Faces and clothing

In **P → 3D**, rotate the portrait. In the world, stand close to a guard or a mage. Watch the brow and mouth during speech and combat. Head shape, jaw, nose and eyes are stable for a given character serial and body. Armour, sleeves, gloves and jewellery follow the equipped layers. Nearby riders receive the detailed face and arm rig when the geometry budget allows.

Compare walking in the eight compass directions on flat paving and stairs. During the support phase the foot counters forward translation, including the longer diagonal trajectory. Near toe-off the heel rolls into the next step. A fall on a gentle slope uses the surrounding four ground heights. Unknown terrain, excessive height differences, water and house footprints fall back to the actor's current level. The death pose is visual. Only the server creates the corpse and inventory.

## Spellbook and school gestures

Equip a spellbook in one hand. In first person the procedural volume is open, with two covers, gold edges, markings and a bookmark. When a cast starts a page turns while the free hand draws the seal. A published hand model can replace this volume. Compare the same action from the side in shoulder mode.

Open the appropriate spellbook and select an available spell, or activate its assigned shortcut. The client can identify a school from the outgoing spell ID. The hand pose follows the casting cue. An interrupted or rejected spell does not imply a hit. Unidentified casts retain the general circular gesture.

| School | Gesture |
| --- | --- |
| Magery | Concentric gold and coloured rings |
| Necromancy | Low sweep, crescent and pale claws |
| Chivalry | Raised hands and a sunburst |
| Mysticism | Offset palms and rotating crystal facets |
| Spellweaving | Interlaced threads and a flower |

## Reproduce the reference poses

From the repository root, with the client dependencies and Edge installed, run the following.

```sh
node apps/client/scripts/diorama-creatures-gallery.mjs --riders
pnpm --dir apps/client exec vitest run test/diorama-rider.test.js
```

The offline WebGL scene studies are written under `artifacts/diorama/riders/`. Use `outrider` for a side view, `mane` for the rider's eyes, `meadow` for grazing, `caravan` for three riders, `portrait` and `study` for character details, `reading` and `grimoire` for the book, or a lower-case school name to select just one scene. These captures use the game renderer with fixed poses. They do not measure performance on a live shard.

See also [3D controls](diorama.md), [the bestiary](3d-bestiary.md) and [3D Studio](3d-studio.md).
