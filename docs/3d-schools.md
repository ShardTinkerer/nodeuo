# Schools of magic in first person

Enter first person with **F8**. Under the four spell icons, choose a **school** in the lower list and a **spell** in the upper list. Keys **1–4** select the four current shortcuts. Changing school remembers the last selection in each school while this view stays open. Press **C** to request a cast. If the shard asks for a target, use **Q** on a visible actor, **G** on the ground, **R** on yourself or **L** for the last visible target. **Esc** cancels a pending cursor.

| School | Try | Visual language |
| --- | --- | --- |
| Magery | Heal, Fireball | Interlocking circles and luminous rune strokes in the colour of the effect |
| Necromancy | Pain Spike | Two ghostly hands close through green mist |
| Chivalry | Close Wounds | Gold wings and a solar crown |
| Mysticism | Nether Bolt | Blue and violet prisms orbit the cast |
| Spellweaving | Gift of Renewal | Three interwoven light trails |
| NodeUO glasswork | A projected surface in the Arcane Stage | Raised glass patterns with local coloured reflections |

The selector uses the local spellbook catalogue, including the smaller Spellweaving and Mysticism lists. **N** opens the ordinary spellbook. The shard decides whether a spell is available and whether the character has learned it, has enough mana, reagents or tithing points and can reach the target.

The school affects the hand pose during a confirmed wind-up. The world effect waits for a graphic packet. The client matches a recent numbered cast, a visible matching target or its own missile. An explicit spell number on an effect can also identify the school. A classic shard may send an anonymous effect, a late reply or no graphic at all. Anonymous effects retain the graphic and hue treatment where available. Decorative patterns never resolve a hit. Private mosaics still require an approved stage projection.

The lighting path shares four local lights with combat. Reduced motion suppresses the extra effects, and **Weather flashes** controls the light contribution. The spellbook, macros, hotkeys and 3D deck use their existing packet types.

## Reproduce the WebGL examples

```sh
node apps/client/scripts/diorama-creatures-gallery.mjs --schools
pnpm --dir apps/client exec vitest run test/diorama-schools.test.js test/diorama-actions.test.js
```

The six files under `artifacts/diorama/schools/` are posed render studies with local release events and a sample glass mosaic. No live spell is cast.
