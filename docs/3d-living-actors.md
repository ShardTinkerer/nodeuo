# Living actors in 3D

The client builds each pose from the visible mobile, its worn layers, the current terrain sample and decoded UO events. The server still owns movement, equipment, targeting, spell costs, damage, death and resurrection. No extra protocol, art download or account permission is required for these presentation features.

## Try it in game

1. Open a client with Classic art. On an isolated GM Land shard, enter `[gmland britain` and then `[fps`. Face northwest at the bridge entrance to see Elian. Aim at him to prioritise his portrait. Turn northeast to compare another character. Press **H** to hide or restore the interface.
2. Watch a speaker from a few tiles away. Look for eye movement, blinking, changing mouth shapes and nearby listeners turning their heads. The appearance is stable as you circle the character. Hair, headgear, jewellery and equipment come from the character's layers.
3. Put on boots and a cloak. Press **T** to watch the character from behind. Walk across a grassy slope, turn quickly, run and stop. Check the soles, hem and reins. In GM Land, `[mounts horse` supplies a test mount. Aim at it and press **U**. Press **Y** to dismount.
4. Use the combat deck on a test target in the arena. **V** toggles war mode and **X** requests an attack. A swing is visible on a miss. Damage particles and recoil need a positive damage event. A defensive animation can display a guard or evasion without fabricating a combat result.
5. Choose a school and spell on the deck. Press **C** to request a cast. For a targeting cursor use **Q** on a mobile, **G** on the ground, **R** on yourself or **L** on the last target. **Esc** cancels the cursor. A charged hand gesture can appear before the shard confirms a release. The world projectile waits for the actual effect.
6. In the custom spell designer, compare the **3D** local rehearsal of Flare, Spark, Mist, Vortex and Embers with an authorised cast. Change hue, blend and duration independently. The rehearsal only paints the preview.

## Inspect close models

On a disposable GM Land shard, an administrator can use `[gmland britain`, `[go 1399 1626 28`, `[spawnmob orc`, then `[go 1398 1628 28`. Enter `[fps` and face north-northeast. Step forward to inspect the brow, teeth, ear, skin, asymmetric shoulder plate and leatherwork. Repeat with `troll`, `gray-goblin`, `skeleton`, `zombie`, `timber-wolf`, `horse` or `crimson-dragon`. Leave five or six tiles for a dragon. The spawns are real, may wander and can fight.

The director checks species and body together. For example, a crow and an orc can share body 7. A live orc retains its custom silhouette outside the close pool, with fewer surface rings and ornaments. Skeletons prefer their articulated native model after leaving the close pool when that pack is available. The close models share animation samples, terrain contacts, hit spans and the same art-independent body catalogue in Classic and Originals. World materials, hues and some clothing can still differ between art sets.

Explicit shard models, including definition, species, action, hue and base overrides, take precedence over these built-in models. Studio previews and the offline rig compiler keep their own model selection. No stock meshes or exported UO art are rewritten.

Weight transfer follows walk and run state. The body banks on a turn, compresses during braking and settles. The cloak hem lags the shoulder and the rider gives the reins as the horse nods. Nearby wolf paws follow ground height. Short fur uses distance along the moving contour, with fine fibres softened at oblique angles. Skin tone and equipment dye come from the selected art and visible layers. Worn leather, sleeve and breastplate details require the item’s own durability data. Player health never substitutes for missing durability.

## How presentation is bounded

The viewport ranks visible actors by range, focus, activity and the previous detail tier. A hidden first-person body does not occupy a portrait slot. A small overlap between tiers limits popping when the viewer steps back and forth.

| Quality or condition | Portraits | Close gestures | Support candidates |
| --- | ---: | ---: | ---: |
| Low or performance fallback | 1 | 3 | 4 |
| Auto or medium | 2 | 6 | 12 |
| High, ultra or cinematic | 3 | 9 | 16 |
| More than 22 actors | 1 | 3 | 7, or 4 in fallback |

These are nested ceilings. An actor outside the support radius uses its standard pose. Very close portraits can refine the facial surface, hand joints and hair when there is enough geometry left. The live renderer reserves space for the remaining visible silhouettes before spending detail. The compact view accepts 79 travellers plus the player. The larger crowd setting accepts 100 plus the player.

Within the same support pool, close creatures have a separate allowance of one, two or three models using the same quality thresholds as portraits. Large dragons and horses receive extra range to account for the distance from their pivot to their head. Low quality and crowded scenes select the simpler contour. Human faces, hand poses and close creatures share the existing triangle stream and reserve one simplified silhouette per remaining mobile.

For distant idle rigs the renderer samples up to eight phase offsets per clip on a shared clock, with a cache of at most twelve clips. Each actor keeps its own blend, transforms and footing. The GPU and CPU pick silhouette reuse the same prepared pose. The animated mesh budget stays at 16,000 triangles, or 8,000 in fallback mode. Missing or unsupported rig data retains the procedural path.

## Ground, movement and expression

- Each ground contact samples the terrain triangles under the visible footprint, including UO's negative and odd integer Z rounding. A nearby hill cannot pull a foot through a deck or house. Unknown corners, water, abrupt ledges and a mismatch with the authoritative standing height fall back to the ordinary step or standing pose.
- Humanoid knees use two linked segments. Boots rotate as a unit around the contact plane, including their lighting normals. Horses sample each hoof. Imported chains with suitable labels use ankle and toe constraints. Native skin anchors receive height offsets weighted toward the paw. Arbitrary custom rigs without recognisable limb chains keep their authored animation.
- Walking distance uses shard coordinates, so a streamed camera origin change cannot add a stride. Damped motion follows head turns, hair, cloth, the saddle and confirmed impacts. Seated, fallen and transformed bodies keep their own poses. Reduced motion clears transient expression and secondary motion state.
- The serial and body select subtle proportions and close portrait marks. Speech uses a short approximate rhythm with open, rounded, pressed and resting mouth shapes. The pose state stores up to 30 numeric beats and discards the dialogue. It does not analyse audio. A teleport, facet change or session reset clears the director.

## Reading magical effects

| School | Gesture and flight |
| --- | --- |
| Magery | An engraved seal with a double strand in the effect colour |
| Necromancy | A crescent, pale claws and sinking trails |
| Chivalry | A solar seal, feathered light and a radiant contact ring |
| Spellweaving | Interlaced threads, petals and a three-colour braid |
| Mysticism | Counter-rotating facets and a prismatic trail |

The client correlates the local spell number with its release, or uses an explicit school-bearing spell number on a received effect. Ordinary remote UO graphics often lack a spell number. In that case the graphic and hue drive the effect. A caster's name or speech cannot select a school. Negotiated stage projections use their existing validated lifetimes and world tiles.

The world pass retains at most 22 events, 2,200 points and four coloured light bursts. Older flights keep a share of the point budget. The projected stage uses at most 900 points inside that limit. Reduced motion uses a single marker for each combat effect and suppresses moving spell gestures and light bursts.

## Verification

Run the focused tests and a private browser audit from the repository root.

```sh
pnpm --filter @uo/client test test/diorama-living-actors.test.js test/diorama-portraits.test.js
node tools/audit/diorama-browser.mjs --portraits
node tools/audit/diorama-browser.mjs --portraits --originals
node tools/audit/diorama-browser.mjs --actors
node tools/audit/diorama-browser.mjs --actors --originals
node tools/audit/diorama-browser.mjs --play
```

The portrait audit captures Elian and eight spawned species on regular Trammel terrain near Britain. It writes screenshots and a JSON report with the actual facet, art set, player and mobile positions, frame count and WebGL status under `artifacts/diorama/portraits/<pack>/`. Use `--portraits --subjects=orc,skeleton` for a shorter pass. Different runs may catch the subjects at different stages of a stride or turn.

The browser audit needs locally exported UO assets and a supported browser. The second art pass also needs the optional Originals directory. The actor audit opens a disposable GM Land session on the Trammel bridge. The shard supplies the terrain, NPCs and gear. Files marked `replay` use controlled decoded visual events to compare schools, poses and a custom signature at the same camera angle. The audit writes screenshots and rendered gesture intervals under `artifacts/diorama/actors/<pack>/`. The timing samples cover active gesture frames on this machine. Use `--play` for a separate end-to-end encounter with real server responses.
