# Mondain field guide

On a populated NodeUO shard, type `[mlquest guide` or open **Field guide** in
`[questbook`. Choose a quest to see the giver, facet, coordinates and objective.
On the same facet the quest arrow points at the giver. Use `[questoff` to hide it.
A clean shard needs its normal `[createworld` population first. The new placements
use the stock facets and do not populate GM Land.

Double-click the character and choose an answer. On a classic client, stay within
four tiles and say the choice key in chat. Choose **accept** unless indicated
below. Keep the requested goods in your backpack. Use **Claim** in the web journal
or type `[mlquest turn <id>`. The server counts the actual goods again before
paying out. The separate `[chain` stories have their own progress and rewards.

## The 17 restored routes

| ID | Giver and location | What to do |
| --- | --- | --- |
| `uzeraan-turmoil` | Uzeraan · Trammel 3502, 2572 | Kill five orc bombers. Take the recovered crystal back and choose **thank you**. |
| `dark-tides` | Morganna · Trammel 3548, 2462 | Kill a lich lord for three vials of plague cure. |
| `eminos-undertaking` | Emino · Tokuno 740, 1280 | Kill ten outcasts near 922, 1091 for the Honor Sword. |
| `bard-mastery-despair` | Aldis · Trammel 1417, 1555 | Choose **despair**, defeat a wraith and choose **despair** again. |
| `bard-mastery-inspire` | Aldis | Choose **inspire**, defeat a harpy and repeat the choice. |
| `bard-mastery-invigorate` | Aldis | Choose **invigorate**, defeat a gazer and repeat the choice. |
| `bard-mastery-perseverance` | Aldis | Choose **perseverance**, defeat a gargoyle and repeat the choice. |
| `bard-mastery-resilience` | Aldis | Choose **resilience**, defeat a reaper and repeat the choice. |
| `bard-mastery-tribulation` | Aldis | Choose **tribulation**, defeat an imp and repeat the choice. |
| `eodon-tribesfolk` | Teva · Ter Mur 228, 1819 | Kill 25 Myrmidex near 202, 1820. Larvae, drones, warriors and queens share one counter. Recover four sacred stones. |
| `britain-library-collector` | Meriel · Trammel 1493, 1622 | Choose **donate**. Recover five rare tomes from liches or lich lords. Repeatable. |
| `heartwood-mad-scientist` | Orlin · Trammel 6984, 337 | Buy five ordinary mandrake roots from a mage or herbalist. Repeatable. |
| `heartwood-tree-friend` | Ilyan · Trammel 6990, 348 | Collect three saplings from reapers for the keeper to plant. Repeatable. |
| `witch-apprentice` | Sherry · Trammel 731, 885 | Recover her potion from an imp and choose **apprentice**. |
| `the-summoning` | Tarin · Trammel 4458, 1168 | Collect three soul shards from wraiths and five pristine roots from reapers. Kill the wild summoned daemon near 5768, 2694. |
| `the-ritual` | Sael · Trammel 806, 1096 | Recover four altar shards from gargoyles or stone gargoyles. Return and choose **place the shards**. |
| `exodus-encounter` | Nera · Ilshenar 762, 648 | Kill eight Exodus minions near 1979, 192. Use the altar at 764, 643. Kill Exodus and hand in the key. |

Quest finds go directly into the backpack after an eligible kill. The next
qualifying kill can replace a lost find. The six song routes, guaranteed drops,
locations, reward selection and service prices are NodeUO content decisions.
Players on the separate Exodus chain can still summon with six mechanical
components. When both routes qualify, the paid chain takes priority. The key
alone cannot waive the chain's component cost or advance its altar stage.

## Quest landmarks on an existing shard

New worlds receive these landmarks during `[createworld`. On an existing
world, back up the save and sign in as an Admin. Run `[questlandmarks apply`
to add missing landmarks from all four sets, or choose just one set.

| Command | What it restores |
| --- | --- |
| `[questlandmarks apply haochi` | Three quest characters on Tokuno |
| `[questlandmarks apply dungeons` | Underworld entrances, exits and chests, plus the Citadel altar and passages |
| `[questlandmarks apply weald` | Twisted Weald altar and exit |
| `[questlandmarks apply exodus` | Exodus altar in Ilshenar |

Check the added and failed counts for each set. When the command adds
content it requests a save. Confirm that the save completed before restarting.

### Haochi's trials

Start with `[chain start haochis-trials`. Check the current objective with
`[chain status haochis-trials` and claim each completed stage with
`[chain advance haochis-trials`.

1. Meet the master at Makoto Shrine (718, 1163) for three duels.
2. Bring a pen and a blank scroll. Use `[craft 22250` for calligraphy.
3. Use `[meditate` for two hours in total. Resume after moving, fighting or logging out.
4. Visit Daimyo Tao in Zento (737, 1255). Escort the pilgrim to the Makoto gate
   (802, 1204) within 30 minutes. Wait for the pilgrim before selecting Isamu-Jima.
5. Defeat an Oni.
6. Defeat a Yamandon.
7. Speak to the emperor in Zento (733, 1255).

## Masteries and companions

- `[mastery gump` opens the web panel. `[mastery list bard` works from chat.
  The other schools are `melee`, `caster`, `ranged` and `tame`. They require
  90 Tactics, Magery, Archery or Animal Taming respectively. Use the listed
  ID with `[mastery learn 702` and `[mastery use 702` for Mana Shield.
  The six songs require their quest reward and 90 Musicianship. For example,
  use `[mastery use 720` after claiming Despair.
- With your bonded pet's ghost within two tiles, use `[petres` and target
  it. This costs one bandage and requires 80 Veterinary and 80 Animal Lore.
  Alternatively, bring the pet to a healer and use `[petres healer` with
  100 gold in your backpack. Both options are in `[stable gump`.

## Arcane invocations

Use `[cast extras` for a standard server gump with the costs and a button
for each invocation. Existing spell IDs and standard spellbook masks are
unchanged. These three numeric IDs belong to NodeUO shards.

| Command | ID | Base cost | Effect |
| --- | --- | --- | --- |
| `[cast hammer-form` | 9001 | 60 Mysticism, 23 mana, garlic, mandrake, sulfurous ash | A golem shell adds physical resistance, spell damage and mana regeneration for 60 seconds. Dismount first. |
| `[cast arcane-form` | 9002 | 40 Spellweaving, 14 mana, blood moss, ginseng, mandrake | Adds 10% spell damage and 5% lower mana cost for 60 seconds, subject to normal caps. |
| `[cast arcane-summon` | 9003 | 60 Spellweaving, 24 mana, two free follower slots | A construct assists in combat for 90 seconds. Leave a reachable tile beside you. |

## Seasonal rewards and Vice versus Virtue

Use `[trick-or-treat` to target a nearby townsperson during October UTC.
Use `[trickortreat` to see the exchange and `[trickortreat witch-hat` to
spend 50 Halloween candies. Staff testing on an isolated shard can use
`[halloween on` and restore calendar control with `[halloween clear`.

Type `[vvv` to inspect the current Felucca battle. Enrol a character with
`[vvv join vice` or `[vvv join virtue`. This opts the character into combat
with enrolled opponents within 30 tiles of the active standard, including
Young characters. Side and points are shared by account. Leaving the last
enrolled character starts a seven-day rejoin cooldown.

Use `[vvv missions` and `[vvv mission accept <id>`. A siege rotates every
three days. Use `[vvv standard` for its location and `[vvv capture` within
five tiles. Stay visible and alive for five minutes. An enemy can interrupt
with `[vvv contest`. The legacy mission ID `slay-3-enemy-guards` counts three
enemy players. Collect earned points with `[vvv claim`, then use
`[vvv rewards` and `[vvv buy <tag>`. The store offers trophies and decorations.

## Regression checks

Run these commands from the repository root with the workspace toolchain.

```sh
pnpm --dir apps/server exec vitest run ml-fieldwork quest-reward-lifecycle vendor-transactions exodus-encounter mastery-learning bonded-pet-resurrection seasonal-vvv-lifecycle arcane-invocations
pnpm --dir apps/client exec vitest run ml-field-journal mastery-pet-gumps vvv-seasonal-gumps gump-command-wire
```

The field tests use real conversation, command, monster factory, death and
reward code in disposable worlds. They position actors directly. Terrain
checks use local exports when installed. They cover the giver tiles and
new spawn groups, without claiming a pathfinding proof for every journey.
