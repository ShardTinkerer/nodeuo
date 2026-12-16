# Listening in 3D

The camera uses the game's existing Web Audio context. Interact with the game once to unlock sound in the browser. Enable environmental sounds and positional effects, then set the master, ambience, effects and footsteps levels to taste.

## Listening tour

* Face a town bell, forge or fountain and turn around. The camera rotates the stereo image of nearby sounds. Move behind a closed door or stone wall and listen for the change in distance and brightness.
* Leave town and walk towards trees. Bird calls give way to owls at night and branches rustle in rain. Shelter softens outdoor sounds.
* In an underground room, compare footsteps in a narrow corridor with a larger hall. The renderer estimates a short echo from the nearby walls. Occasional drips and wing beats sit behind movement sounds.
* Stand next to a visible horse, then ride. Quiet breaths give way to moving tack. The original footstep events still supply the hoofbeats.
* Cast a spell to hear a soft resonance on the first frame of the casting pose. A visible boss selected during combat can add a low growl. Nearby bard performances take priority over most accents.

## Mixer and limits

The camera listener reuses the game's distance and obstruction model. It updates live positions on movement and refreshes stationary barriers four times a second. Positional effects can be disabled independently. The terrain survey reads nearby visible scenery on scene or region changes and after moving more than two tiles. Four short probes estimate room width. The resulting single filtered reflection is an approximation, with no acoustic ray tracing or feedback loop. It is quieter when the regional convolver is already active.

Thirteen mono clips are generated locally on first use and cached for this camera. They require no downloads or extra protocol messages. At most six supplemental accents play at once. The existing regional score, music, weather, positional sounds and footsteps keep their own playback paths. Disabling environmental sounds turns off the whole additional layer. Ambience controls the landscape accents and effects controls the creature and magic accents. Horse accents also follow the footstep switch and volume. The boss accent respects the combat music setting.

A new camera never creates or resumes an audio context. The layer stops and disconnects its own nodes on closure, pause, context suspension, death, avatar change or facet transition. A shard that supplies no matching animation or no visible encounter target may have fewer accents. Local effects never reveal an unseen creature or a puzzle solution.

Run these checks from `apps/client`.

```sh
pnpm exec vitest run test/diorama-audio.test.js test/diorama-surface.test.js test/atmosphere-scenes.test.js test/world-acoustics.test.js
```
