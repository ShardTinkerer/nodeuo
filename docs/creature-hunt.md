# Creature Hunt

**Real combat in a shared arena.** Your character can die. The creatures use
the normal spawn factory and AI scheduler and can choose another player.
GM Land has its own world save.

## Run a hunt

1. As an Admin, open **GM Land → Start town**. Once online, choose **Play in browser**.
   All hunt commands require GM access or higher in GM Land.
2. Enter `[gmland` and choose **Character → Restore vitals** or **Resurrect**.
   You must be alive and visible to start.
3. Open **Challenges → Hunt · live AI** or enter `[gmland hunt`. Each encounter
   moves you to the arena with opponents six tiles north of you.

| Command | What to watch |
| --- | --- |
| `[gmland hunt melee` | Back away and watch the orc pursue you. |
| `[gmland hunt archer` | Close the gap and watch the ratman archer adjust its distance. |
| `[gmland hunt mage` | Watch the orcish mage cast and check its mana. |
| `[gmland hunt pack` | Compare the three wolves' targets. |
| `[gmland hunt patrol` | Compare the orc, mage and archer side by side. |

Use `[gmland hunt read` twice, a few seconds apart. Compare behavior, status,
tick count, target, distance, HP, mana and any script error flag. Try hiding
and check again. Starting another encounter or using `[gmland hunt stop`
removes only your surviving, uncontrolled hunt creatures. Heal before restarting.

## Catch the first moment of combat

In [Enhanced 2D](2d-enhanced.md), press **Alt+Shift+2** and choose
**View → Enhanced**. Look for an amber mark pointing from an enemy's feet
toward you. Violet marks indicate casting, gold marks an incoming swing.

Press **F8** for 3D, face north and look slightly down. Press **Enter** and
start a fresh patrol. Watch for amber crescents at ground level and light
gathering around the caster's hands. Press **T** to watch the wolves close in
from over your shoulder. In open space they spread around a target. Press **F8** to return.

The world prepares its terrain and skeletal shaders together on entry.
Browsers with parallel WebGL compilation can keep handling input during
the first load. Use **Esc** or **F8** to cancel. First-load time varies by GPU.

The focus cue lasts 1.7 seconds and signals target acquisition. Damage still
depends on combat resolution. Only the threatened player receives this cue
when their client negotiates `combat.telegraphs`. Standard UO packets are unchanged.

## Server changes and local checks

A creature’s natural melee attack now uses its configured damage range before buffs and armor.
Partial spawn and save data now inherit missing AI timers, so pursuit and
attacks can start. Restored creatures recover their behavior bindings.
Casters inherit mana from intelligence when unspecified. Target selection
filters hidden, dead and out-of-layer characters. Sight checks resolve static
tile flags and respect door state. Peacemaking and provocation expire.

Run from the repository root.

```sh
node tools/audit/hunt-pressure.mjs
node tools/audit/gm-land.mjs --hunt
node tools/audit/diorama-browser.mjs --hunt
node tools/audit/diorama-browser.mjs --hunt --originals
node tools/audit/realm-gallery.mjs --hunt
```

The first check compares selected targets and counts visibility checks across
256 synthetic queries with 128 players. It measures filter work only.
The GM Land check starts a mage encounter over classic TCP and verifies its animation and removal.
The browser runs require local game assets, plus NodeUO Originals for the
last command. They check pursuit, patrol roles and live combat cues with a
boosted test character. Captures go to `artifacts/hunt/classic` and
`artifacts/hunt/originals`. Open `artifacts/hunt/index.html` after the gallery step to compare both sets.

Add `--profile` to a Chromium browser run to print the most expensive call paths.
Use the focus packet ages and long task durations to distinguish late frames from
missing AI ticks. The profiler affects timing. Packet age includes clock skew.
