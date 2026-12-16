# Transaction recovery and inventory cost

Run `node tools/audit/recovery-drill.mjs` with the server's Node version. It creates a temporary shard with two characters, a merchant and an owned house, backs it up and restores it in isolation. It never opens the configured live save. Each case starts from the same verified backup.

The drill stops a child process immediately before SQLite COMMIT, then repeats the operation and stops a fresh child immediately after COMMIT. The hook runs only in the drill process, including its real persistence worker. Recovery reopens the database, checks SQLite, rebuilds the world and checks balances, item ownership, equipment, serial allocation, house access and the transfer deed. The cases cover a vendor purchase, an accepted trade, unaccepted escrow, a partial stack move and merge, a house transfer and a full save. The worker uses a one-row batch budget to force boundaries through related changes.

## Guarantees and limits

A synchronous inventory operation groups the serials it dirties. Intersecting groups merge. A batch that starts one group includes every pending member even when that exceeds the ordinary row limit. A failed write restores dependencies alongside any newer mutations. House ownership also depends on the world metadata row. The persisted state contains the previous or the next complete group. Pending gameplay after the last commit can still be lost. Separate batches may reflect different times. This checks abrupt process exit on a local filesystem. It does not simulate power loss, drive failure, or a full cluster failover.

Admin backup creation now runs an automatic detached restore in a worker. It checks row decoding, entity counts, world relationships, explicit character roster ownership and house owner references. A placed house with a saved instance and anchor must still point at that instance. Explicit anchor owner and access records must agree with the registry. The report includes aggregate counts only. Review any failure before relying on the copy. A previous backup can still be rehearsed separately. One worker job runs at a time. Temporary rehearsal files are removed after the check.

## Local measurements

Run `node tools/audit/inventory-pressure.mjs` to repeat the focused measurements. The fixture adds 120,000 unrelated items. Numbers below are local medians in milliseconds per operation on Node 24.18. Each row uses nine samples of twelve calls, except despawn and house access which use five single calls.

| Operation | Baseline | Updated |
| --- | ---: | ---: |
| Open spellbook via 0x12/0x43 | 4.13993 | 0.01023 |
| Weigh empty equipment | 2.30547 | 0.00063 |
| Check an empty bag for a matching stack | 2.22499 | 0.00092 |
| Remove an NPC with a bag and 32 children | 77.84990 | 0.19900 |
| Update a 32-piece house access list | 52.10640 | 6.91680 |

Inventory paths now visit only the relevant inventory tree, including on an empty index hit. House access now reuses the same filtered set of pieces for the anchor, hue, access and owner updates. The house operation still needs one scan of items. Treat sub-millisecond results as indicative. This isolated fixture measures local operations and cannot predict shard throughput.

## Ships, crews and the passage ledger

The tests in `boat-transactions.test.js` and `haunted-tide.test.js` force a journal budget of one row. Each test loads a separate world from SQLite after a flush and checks the corresponding grouped state. Coverage includes hull rotation, a step carrying passengers and deck cargo, storm damage and the castaway, dry docking, launch, furnishing and retirement. These are additional small-batch restore tests, separate from the twelve process-interruption cases.

A retiring ship cannot be removed while it holds a player or cargo. Its saved berth is kept independently of the active passage. Rejoining visitors can return to their original ship. Former visitors can retrieve cargo from that boat while nearby. See the [crossing guide](../game-systems/haunted-tide.md) for limits and controls.
