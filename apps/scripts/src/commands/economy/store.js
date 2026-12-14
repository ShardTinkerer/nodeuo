// `[store` — Ultima Store catalogue (sovereigns currency).
//   [store              → catalogue
//   [store balance      → your sovereigns
//   [store buy <id>     → spend sovereigns
import { openStandardList } from '../_standard-list-gump.js';

export default function register(api) {
  if (!api.commands) return () => {};
  const store = api.systems?.ultimaStore;
  if (!store) {
    api.log?.('store: ultima store system unavailable');
    return () => {};
  }
  api.commands.register({
    name: 'store',
    help: '[store | balance | buy <id> — Ultima Store (sovereigns).',
    access: 'Player',
    run(ctx, args) {
      const sub = String(args?.[0] ?? '').toLowerCase();
      const acc = ctx.state?.account ?? ctx.sender?.account;
      const buy = id => {
        const r = store.buy(acc, ctx.sender, id, api);
        ctx.state.sendSystemMessage(r.ok
          ? `Bought ${r.item.label}. ${r.remaining} sovereigns left.`
          : r.reason);
      };
      if (sub === 'gump') {
        if (!ctx.state.supportsNodeUO?.('ui.rich-gumps')) {
          const catalogue = store.catalogue().map(it => ({
            id: it.id, cost: it.cost, label: `${it.label} · ${it.cost} sovereigns (${it.category})`,
          }));
          openStandardList(api, ctx.state, {
            title: `Store · ${store.balance(acc)} sovereigns`, rows: catalogue, gumpId: 0x53544f52,
            onSelect: row => {
              if (ctx.state.mobile !== ctx.sender || ctx.state.account !== acc) return;
              let answered = false;
              openStandardList(api, ctx.state, {
                title: 'Confirm purchase', gumpId: 0x53544f43,
                rows: [{label: 'Buy ' + row.label, confirm: true}, {label: 'Cancel'}],
                onSelect: choice => {
                  if (answered || ctx.state.mobile !== ctx.sender || ctx.state.account !== acc) return;
                  answered = true;
                  if (!choice.confirm) return;
                  if (!store.catalogue().some(it => it.id === row.id && it.cost === row.cost)) {
                    ctx.state.sendSystemMessage('This offer changed. Please reopen the store.');
                    return;
                  }
                  buy(row.id);
                },
              });
            },
          });
          return;
        }
        const rows = store.catalogue().map((it) => `${it.id}|${it.label}|${it.cost}|${it.category}`).join(';');
        ctx.state.sendSystemMessage?.(`@@OPEN_STORE_GUMP@@${store.balance(acc)}|${rows}`);
        return;
      }
      if (sub === 'balance') {
        ctx.state.sendSystemMessage(`Sovereigns: ${store.balance(acc)}.`);
        return;
      }
      if (sub === 'buy') {
        buy(String(args?.[1] ?? ''));
        return;
      }
      ctx.state.sendSystemMessage(`Catalogue (${store.balance(acc)} sovereigns):`);
      for (const it of store.catalogue()) {
        ctx.state.sendSystemMessage(`  ${it.id} — ${it.label}  (${it.cost} sov, ${it.category})`);
      }
    },
  });
  return () => api.commands.unregister('store');
}
