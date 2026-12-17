import { bankBox, bankGold, canBank, issueCheck } from '../../_bank.js';
// [checks <amount> — write a bank check from your bank balance.
//
// ServUO `Gumps/BankerGump.cs` "Check" button: split a chunk of bank
// gold into a portable BankCheck item that holds the requested amount.
// Min amount = 5,000gp, max single check = 1,000,000gp (ServUO caps).
//
// Requires that the player has previously opened their bank (`[bank`)
// near a banker — the bank box must exist on the player.

const MIN_CHECK = 5_000;
const MAX_CHECK = 1_000_000;

export default function (api) {
  const { commands } = api;

  commands.register({
    name: 'checks',
    help: '[checks <amount> — write a bank check (min 5000, max 1,000,000gp).',
    access: 'Player',
    run: (ctx) => {
      const state = ctx.state;
      const mob = state?.mobile;
      if (!mob) return;
      const amount = Number(ctx.args[0]);
      if (!Number.isSafeInteger(amount) || amount < MIN_CHECK || amount > MAX_CHECK) {
        state.sendSystemMessage?.(`Check amount must be between ${MIN_CHECK} and ${MAX_CHECK} gold.`);
        return;
      }
      if (!canBank(api, state)) return;
      const bank = bankBox(api, mob, false);
      if (!bank || !state.openContainers?.has(bank.serial)) {
        state.sendSystemMessage?.('Open your bank with [bank near a banker first.');
        return;
      }
      const balance = bankGold(api, bank);
      if (balance < amount) {
        state.sendSystemMessage?.(`Insufficient balance: ${balance}/${amount}gp.`);
        return;
      }
      if (!issueCheck(api, mob, bank, amount)) {
        state.sendSystemMessage?.('The transaction could not be completed.');
        return;
      }
      state.sendSystemMessage?.(`A check for ${amount}gp lies in your bank.`);
    },
  });

  return () => commands.unregister('checks');
}
