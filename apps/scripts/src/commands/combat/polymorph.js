// Text selection and spellbook casts use the same timed transformation.
import { POLYMORPH_FORMS } from '../../spells/magery/circle7/polymorph.js';

export default function register(api) {
  if (!api.commands) return () => {};
  const names = Object.keys(POLYMORPH_FORMS).join(', ');
  api.commands.register({
    name: 'polymorph',
    help: '[polymorph <form|list|revert> — change body. forms: ' + names,
    access: 'Player',
    run(ctx, args = ctx.args ?? []) {
      const sender = ctx.sender;
      const sub = String(args[0] ?? '').trim().toLowerCase();
      if (!sub || sub === 'list') return ctx.state.sendSystemMessage(`Forms: ${names}`);
      if (sub === 'revert') {
        // Only this spell owns the polymorph timer. A raw body write here
        // could cancel another transformation and leave its bonuses behind.
        if (!api.statusEffects?.remove?.(sender, 'polymorph', api.world)) {
          ctx.state.sendSystemMessage('You are not polymorphed.');
        }
        return;
      }
      if (!Object.hasOwn(POLYMORPH_FORMS, sub)) {
        return ctx.state.sendSystemMessage(`Unknown form: ${sub}. Try [polymorph list.`);
      }
      const dispatch = api.ctx?.handlers?.dispatchCast;
      if (!dispatch) return ctx.state.sendSystemMessage('Spell casting is unavailable.');
      dispatch(ctx.state, 56, { form: sub });
    },
  });
  return () => api.commands.unregister('polymorph');
}

export const _POLYMORPH_FORMS_FOR_TEST = POLYMORPH_FORMS;
