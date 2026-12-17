import { bankBox, bankGold, canBank, showBank } from '../../_bank.js';

export default function (api) {
  const { commands } = api;

  commands.register({
    name: 'bank',
    help: 'Open your personal bank box.',
    access: 'Player',
    run: (ctx) => {
      const state = ctx.state;
      if (!state?.mobile || !canBank(api, state)) return;
      const mob = state.mobile;
      const box = bankBox(api, mob);
      if (!box) return state.sendSystemMessage?.('Your bank box is unavailable.');
      showBank(api, state, box);
      state.sendSystemMessage?.(`@@OPEN_BANKER_GUMP@@${bankGold(api, box)}`);
    },
  });

  return () => commands.unregister('bank');
}
