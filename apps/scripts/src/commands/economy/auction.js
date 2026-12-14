import { itemBySerial } from '../../_entities.js';
import { isInPack } from '../../_inventory.js';
import { resolveItemArg } from '../_targeting-helpers.js';
// [auction list|consign|bid|info <id>|reclaim [id] — auction house commands.

export default function register(api) {
  if (!api.commands || !api.systems?.auctionHouse) return () => {};
  const A = api.systems.auctionHouse;

  function listItem(ctx, item, startingBid, buyoutPrice) {
    if (!item || !isInPack(api, item, ctx.sender)) {
      ctx.state.sendSystemMessage('Item must be in your pack.');
      return;
    }
    const r = A.consign(api.world, ctx.sender, item, { startingBid, buyoutPrice });
    if (r.ok) ctx.state.sendSystemMessage(`Listed as lot #${r.lotId}. Listing fee: ${r.fee}gp.`);
    else ctx.state.sendSystemMessage(`Consign failed: ${r.reason}`);
  }

  api.commands.register({
    name: 'auction',
    help: '[auction list [name]|sell <price>|buy <lotId>|consign <itemHex> <startingBid> [buyoutPrice]|bid <lotId> <amount>|info <lotId>|reclaim [lotId]',
    access: 'Player',
    run(ctx, args) {
      const sub = (args?.[0] ?? 'list').toLowerCase();
      const sender = ctx.sender;

      switch (sub) {
        case '':
        case 'list': {
          const query = args?.slice(1).join(' ').trim().toLowerCase();
          const open = A.listOpen(api.world).filter(lot => !query || String(lot.item.name).toLowerCase().includes(query));
          if (open.length === 0) { ctx.state.sendSystemMessage('No open auctions.'); return; }
          ctx.state.sendSystemMessage(`Open auctions (${open.length}). Use [auction buy <lot> or [auction bid <lot> <gold>.`);
          for (const lot of open.slice(0, 20)) {
            const remH = Math.ceil((lot.expiresAt - Date.now()) / 3_600_000);
            const cur = lot.currentBid > 0 ? `bid ${lot.currentBid}gp by ${lot.currentBidderName}` : `start ${lot.startingBid}gp`;
            const price = lot.buyoutPrice === lot.startingBid ? `buy ${lot.buyoutPrice}gp`
              : lot.buyoutPrice ? `${cur}  buy ${lot.buyoutPrice}gp` : cur;
            ctx.state.sendSystemMessage(`  #${lot.id}  ${lot.item.name}  ${price}  ${remH}h left`);
          }
          return;
        }
        case 'sell': {
          // A standard targeting cursor works on shards/clients without a
          // serial inspector. Equal start and buyout means one fixed price.
          const price = Number(args[1]);
          if (args.length !== 2 || !Number.isInteger(price) || price <= 0 || price > 0x7fffffff) {
            ctx.state.sendSystemMessage('Usage: [auction sell <price>');
            return;
          }
          resolveItemArg(api, { ...ctx, args }, 2, item => {
            if (item && ctx.state.mobile === sender) listItem(ctx, item, price, price);
          }, { promptText: `Target an item in your backpack to sell for ${price}gp. Listing fee: ${A.listingFee(price)}gp.` });
          return;
        }
        case 'buy': {
          const id = Number(args[1]);
          const lot = Number.isSafeInteger(id) && id > 0 && id <= 0x7fffffff && A.lotById(api.world, id);
          if (!lot || lot.status !== 'open' || !lot.buyoutPrice) {
            ctx.state.sendSystemMessage('No open buyout for that lot.');
            return;
          }
          const result = A.bid(api.world, sender, id, lot.buyoutPrice);
          if (!result.ok) ctx.state.sendSystemMessage(`Buy failed: ${result.reason}`);
          else if (!result.itemDelivered) ctx.state.sendSystemMessage(`Purchase saved. Use [auction reclaim ${id} with a backpack.`);
          else ctx.state.sendSystemMessage(`Purchased ${lot.item.name} for ${lot.buyoutPrice}gp.`);
          return;
        }
        case 'consign': {
          const itemHex = parseInt(args[1], 16) || 0;
          const startingBid = parseInt(args[2], 10) || 0;
          const buyoutPrice = parseInt(args[3], 10) || 0;
          if (!itemHex || startingBid <= 0) {
            ctx.state.sendSystemMessage('Usage: [auction consign <itemHex> <startingBid> [buyout]');
            return;
          }
          listItem(ctx, itemBySerial(api, itemHex), startingBid, buyoutPrice);
          return;
        }
        case 'bid': {
          const lotId = parseInt(args[1], 10) || 0;
          const amount = parseInt(args[2], 10) || 0;
          const r = A.bid(api.world, sender, lotId, amount);
          if (r.ok) ctx.state.sendSystemMessage(`Bid placed on lot #${lotId}.`);
          else ctx.state.sendSystemMessage(`Bid failed: ${r.reason}`);
          return;
        }
        case 'info': {
          const lotId = parseInt(args[1], 10) || 0;
          const lot = A.lotById(api.world, lotId);
          if (!lot) { ctx.state.sendSystemMessage('No such lot.'); return; }
          ctx.state.sendSystemMessage(`Lot #${lot.id} — ${lot.item.name} ×${lot.item.amount}`);
          ctx.state.sendSystemMessage(`  Consigner: ${lot.consignerName}`);
          ctx.state.sendSystemMessage(`  Starting:  ${lot.startingBid}gp${lot.buyoutPrice ? `  Buyout: ${lot.buyoutPrice}gp` : ''}`);
          ctx.state.sendSystemMessage(`  Current:   ${lot.currentBid > 0 ? `${lot.currentBid}gp by ${lot.currentBidderName}` : '(no bids)'}`);
          ctx.state.sendSystemMessage(`  Status:    ${lot.status}`);
          return;
        }
        case 'reclaim': {
          const lotId = parseInt(args[1], 10) || 0;
          const result = A.reclaim(api.world, sender, lotId);
          if (!result.ok) {
            ctx.state.sendSystemMessage(`Reclaim failed: ${result.reason}.`);
            return;
          }
          ctx.state.sendSystemMessage(
            `Auction claims delivered: ${result.items} item(s), ${result.gold} gold.`,
          );
          return;
        }
        default:
          ctx.state.sendSystemMessage('Usage: [auction list|sell|buy|consign|bid|info|reclaim');
      }
    },
  });
  api.commands.register({
    name: 'prices', access: 'Player',
    help: '[prices <item name> — recent settled auction prices.',
    run(ctx, args = []) {
      const query = args.join(' ').trim();
      const history = A.priceHistory(api.world, query, 10);
      if (!history.ok) return ctx.state.sendSystemMessage(`Prices: ${history.reason}.`);
      if (!history.count) return ctx.state.sendSystemMessage('No matching completed auction sales.');
      ctx.state.sendSystemMessage(
        `${query}: ${history.count} auction sale(s), median ${history.median}gp, range ${history.min}–${history.max}gp.`);
      for (const sale of history.sales) {
        const date = new Date(sale.soldAt);
        const when = Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : 'unknown date';
        ctx.state.sendSystemMessage(`  ${sale.name}: ${sale.amount}gp (${when}, lot #${sale.lotId})`);
      }
    },
  });
  return () => { api.commands.unregister('auction'); api.commands.unregister('prices'); };
}
