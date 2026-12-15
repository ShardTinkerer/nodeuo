// All public lines are assembled from aggregate, server-owned facts. No
// player text, voter identity, membership, private contract or account is
// included, even when a bystander hears a vendor's greeting.
import { POLICIES, PROJECTS, readTown, restockFactor } from './_council.js';
import { PHASE, surcharge } from './_vesper.js';

export const PORTS = Object.freeze(['Britain', 'Minoc', 'Vesper', 'Magincia', 'Trinsic', 'Yew', 'Moonglow']);

export function portRestockRate(town, supplied, hour) {
  return restockFactor(town, hour) * (supplied ? 1.5 : 1);
}

export function portNews(api, city, now = Date.now(), withOrders = true) {
  if (!PORTS.includes(city)) return [];
  const town = readTown(api.world, city, now);
  const market = api.world?._farming?.markets?.[city];
  const supplied = market?.until > now;
  const lines = [];
  const watch = city === 'Vesper' ? api.world?._vesper : null;
  if (watch && watch.phase !== 'idle' && watch.deadline > now && Object.hasOwn(PHASE, watch.phase)) {
    const duty = surcharge(watch);
    lines.push('Vesper | ' + PHASE[watch.phase] + '. ' + (duty ? 'Reagent duty ' + duty + '%.' : 'Cargo moves duty free.'));
  }
  if (supplied) {
    const minutes = Math.ceil((market.until - now) / 60000);
    lines.push(city + ' growers supply our merchants for ' + minutes + ' more min.');
  }
  if (town?.policy >= 0) {
    lines.push(city + ' | ' + POLICIES[town.policy] + '. Double loyalty for ' + PROJECTS[town.policy].toLowerCase() + '.');
  } else if (town && town.history[0]?.term === town.term - 1) {
    const votes = town.history[0].votes;
    if (votes.some(Boolean)) lines.push(city + ' | A tied ballot. No special mandate this week.');
    else lines.push(city + ' | No votes last week. The assembly stays open.');
  }
  if (town?.works?.some(Boolean)) {
    lines.push(city + ' duties | Trade ' + town.works[0] + ', craft ' + town.works[1] + ', patrol ' + town.works[2] + '.');
  }
  const hour = api.dayNight?.hourOfDay?.(now) ?? 12;
  const rate = portRestockRate(town, supplied, hour);
  if (rate > 1) lines.push(city + ' | Our merchants receive ' + Math.round(100 * (rate - 1)) + '% larger shipments.');
  if (withOrders) {
    let count = 0;
    for (const order of api.world?._commissions?.orders ?? []) {
      if (!order.guild && order.expires > now && order.points?.length
        && api.systems?.maginciaPlants?.district?.(order.points[0]) === city) count++;
    }
    if (count) lines.push('Open public routes from ' + city + ' | ' + count + '. See [commission.');
  }
  const headline = api.systems?.livingWorld?.headline?.(city, now);
  if (headline && lines.length < 7) lines.push(headline);
  return lines;
}

export function portHeadline(api, vendor, now = Date.now()) {
  const city = api.systems?.maginciaPlants?.district?.(vendor);
  if (!city) return null;
  const lines = portNews(api, city, now, false);
  if (!lines.length) return null;
  return lines[(Math.floor(now / 45000) + (vendor.serial >>> 0)) % lines.length];
}
