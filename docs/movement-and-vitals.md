# Movement and vitals

Use an ordinary **Player** account to test fatigue. **GM** and **Admin** accounts bypass movement fatigue, the server step timer and the casting movement lock. **Seer** bypasses the step timer only. Ghosts can move at zero stamina. Combat swings still cost 3 stamina for living characters, including staff.

## Walking and running

Hold an arrow key or WASD, then press or release Shift to change pace. The same modifier works while holding the right mouse button. The cursor starts a run beyond 190 pixels from the character and returns to a walk inside 170 pixels. **Always run** overrides walking.

| Travel | Step interval | Stamina per tile on NodeUO |
| --- | ---: | ---: |
| Walk | 400 ms | 0.10 |
| Run | 200 ms | 0.20–0.50 |
| Mounted walk | 200 ms | 0.05 |
| Mounted run | 100 ms | about 0.10–0.25 |

These are baseline intervals on ordinary ground. Turning takes 80 ms and costs no stamina. The standard UO movement request uses bit `0x80` for running. The previous accepted step determines when another tile can begin. A foreign shard controls its own stamina rules.

## Load and recovery

Carried weight includes body weight, equipment and nested backpack contents. Mount graphics, vendor stock and bank boxes are excluded. Capacity is 100 stones for humans or 40 for other races, plus 3.5 times strength rounded down. The ordinary running cost rises with the fraction of capacity used. Pathfinder reduces the running cost by 20%. The server accumulates hundredths and sends whole-point stamina changes in `0xA3`.

Up to four stones above capacity are allowed. Beyond that, walking costs 5 stamina plus 1 per complete 25 further stones. A mount divides this penalty by three, rounded down to at least 1. Running doubles the penalty. A step that would exhaust an overloaded character empties stamina and fails. Clients that negotiate movement hints also slow down while overloaded.

Passive stamina recovery resumes one second after the last accepted running step. Online players receive a regeneration tick every second, independent of NPC batches. Death clears HP, stamina and mana. Ghosts regenerate no resources. Resurrection restores full stamina and half the maximum HP, rounded down to at least 1. Mana starts at zero and the client receives the retained equipment.

## Verification

- [Client movement tests](../apps/client/test/nodeuo-movement.test.js) check distance, keyboard and mouse controls, turns and packet timing.
- [Server movement and vitals tests](../apps/server/test/movement-vitals.test.js) cover weight, exhaustion, resource updates, periodic damage, death and resurrection.
- [Ghost and persistence tests](../apps/server/test/corpse-ghost.test.js) cover body restoration across races and saves.
