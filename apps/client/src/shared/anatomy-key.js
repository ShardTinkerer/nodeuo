// The same body can describe unrelated creatures on a classic connection.
// Keep the discriminator independent of serial, animation, gear and display name.
export function anatomyKey(actor) {
  return JSON.stringify([
    actor.body,
    actor.species ?? 'person',
    actor.trait,
    actor.mark,
    actor.variant,
    !!actor.corvid,
  ]);
}
