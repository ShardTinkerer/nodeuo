// Polymorph (circle 7). The optional form is selected by the server-side
// command, never encoded in UO's standard cast packet.
import { aura, broadcastEffect, broadcastSound, broadcastBodyChange } from '../../_helpers.js';

export const POLYMORPH_FORMS = Object.freeze({
  cat:       { body: 0xC9, name: 'cat' },
  dog:       { body: 0xD9, name: 'dog' },
  wolf:      { body: 0xE1, name: 'wolf' },
  horse:     { body: 0xC8, name: 'horse' },
  orc:       { body: 0x11, name: 'orc' },
  ratman:    { body: 0x2A, name: 'ratman' },
  lizardman: { body: 0x21, name: 'lizardman' },
  skeleton:  { body: 0x32, name: 'skeleton' },
  giantrat:  { body: 0xD7, name: 'giant rat' },
  ettin:     { body: 0x02, name: 'ettin' },
  troll:     { body: 0x36, name: 'troll' },
  daemon:    { body: 0x09, name: 'daemon' },
  gargoyle:  { body: 0x04, name: 'gargoyle' },
});
const defaults = Object.values(POLYMORPH_FORMS).slice(0, 8);

function canCast({ caster, options }) {
  if (caster._origBody != null) return { ok: false, reason: 'already-transformed' };
  if (caster.mountedFrom || caster._mountItemSerial || caster.flying) return { ok: false, reason: 'dismount-first' };
  if (options?.form != null && !Object.hasOwn(POLYMORPH_FORMS, options.form)) {
    return { ok: false, reason: 'invalid-form' };
  }
  return { ok: true };
}

export default {
  name: 'polymorph',
  canCast,
  cast(api, ctx) {
    const caster = ctx.sender;
    const gate = canCast({ caster, options: ctx.options });
    if (!gate.ok) return ctx.state.sendSystemMessage(`Cannot transform: ${gate.reason}.`);
    const choice = ctx.options?.form != null
      ? POLYMORPH_FORMS[ctx.options.form]
      : defaults[(caster.serial >>> 0) % defaults.length];
    caster._origBody = caster.body;
    caster.body = choice.body;
    caster.polymorphed = true;
    api.statusEffects.apply(caster, {
      name: 'polymorph',
      durationMs: 90_000,
      onRemove(mob) {
        if (mob._origBody == null) return;
        mob.body = mob._origBody;
        delete mob._origBody;
        mob.polymorphed = false;
        broadcastBodyChange(api, api.world, mob);
        mob.client?.sendSystemMessage?.('You return to your natural form.');
      },
    });
    broadcastBodyChange(api, api.world, caster);
    broadcastEffect(api, api.world, caster, aura(api, caster, { itemId: 0x375A, hue: 0 }));
    broadcastSound(api, api.world, caster, 0x0218);
    ctx.state.sendSystemMessage(`You assume the form of a ${choice.name}.`);
  },
};
