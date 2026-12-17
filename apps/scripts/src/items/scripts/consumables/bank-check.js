import { cashCheck } from '../../../_bank.js';

export default function buildBankCheckScript(api) {
  return {
    name: 'bank-check',
    onUse(world, item, user) {
      if (!user || world !== api.world) return false;
      const dest = cashCheck(api, user, item);
      const value = item.bankCheckAmount ?? item.value;
      user.client?.sendSystemMessage?.(
        !dest
          ? 'Unable to cash this check. Make sure it is in your backpack or bank and you have room for the gold.'
          : dest.layer === 0x1d
            ? `Deposited ${value} gold into your bank.`
            : `You cash the check for ${value} gold.`,
      );
      return true;
    },
  };
}
