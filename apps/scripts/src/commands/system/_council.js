import { mobileBySerial } from '../../_entities.js';

// Civic records survive saves. Derive time on access instead of scanning the
// world on tick. Every pledge and vote belongs to one account per city.
export const DAY = 86400_000;
export const POLICIES = ['Free port','Guild halls','Lamplighters'];
export const PROJECTS = ['Trade','Craft','Night watch'];
const WEEK = 7 * DAY;
const termOf = now => Math.floor((now + 3*DAY) / WEEK); // Monday UTC
const dayOf = now => Math.floor(now / DAY);
export const closesAt = now => (termOf(now) + 1) * WEEK - 3*DAY;
const charter = () => ({ policy: -1, standing: [0,0,0], works: [0,0,0], votes: [0,0,0], history: [] });
const citizenKey = m => String(m?.accountName || m?.client?.accountName || '').toLowerCase();
const validName = city => ['Britain','Minoc','Vesper','Magincia','Trinsic','Yew','Moonglow'].includes(city);
const title = name => String(name || 'Traveler').replace(/[<>{}\p{C}]/gu,'').slice(0,26);
const resident = (town, person) => town?.members.find(row => row.account === citizenKey(person));

export function readTown(world, city, now = Date.now(), create = false) {
  if (!validName(city)) return null;
  let board = world._councils;
  if (!board && create) board = world._councils = { version:1, towns:{} };
  const term = termOf(now);
  let town = board?.towns[city];
  if (!town && create) town = board.towns[city] = { ...charter(),term,members:[] };
  if (!town || term <= town.term) return town;
  const best = Math.max(...town.votes);
  const elected = best && town.votes.filter(v => v === best).length === 1 ? town.votes.indexOf(best) : -1;
  const missed = term - town.term;
  if (town.works.some(Boolean)) {
    const champions = [...town.members].filter(m => m.contributed > 0)
      .sort((a,b) => b.contributed-a.contributed || a.at-b.at).slice(0,3).map(m => m.name);
    town.history.unshift({term:town.term, elected, champions, works:town.works, votes:town.votes});
    town.history.length = Math.min(12,town.history.length);
  }
  // An unattended city returns to its normal market. A week with no
  // ballots or a tied ballot never gives a free benefit.
  town.policy = missed === 1 ? elected : -1;
  town.standing = town.works.map((v,i) => Math.min(20,Math.floor((v + town.standing[i]) / 2**Math.min(10,missed))));
  town.works = [0,0,0];
  town.votes = [0,0,0];
  town.members = town.members.filter(m => termOf(m.at) >= term-5);
  for (const m of town.members) { m.vote = -1; m.contributed = 0; m.patrol = null; }
  town.term = term;
  world.mutationJournal?.markMetaDirty?.();
  return town;
}
export function localTown(api, point, now = Date.now(), create = false) {
  if (!create && !api.world?._councils) return null;
  const city = api.systems?.maginciaPlants?.district?.(point);
  return readTown(api.world,city,now,create);
}
export function residentOf(town, actor) { return resident(town,actor); }

function active(api, actor, city) {
  return actor?.isPlayer && !actor.isDead && !actor.dead && !actor.ghost && actor.hp > 0 &&
    !!citizenKey(actor) && actor.client?.mobile === actor &&
    !actor.client._closed && mobileBySerial(api,actor.serial) === actor && validName(city)
    && api.systems.maginciaPlants.district(actor) === city;
}
export function pledge(api, actor, city, now) {
  if (!active(api, actor, city)) return 'Visit the town in person to make your pledge.';
  const town = readTown(api.world,city,now,true);
  if (resident(town,actor)) return 'Your household already has a seat here.';
  if (town.members.length >= 2048) return 'The civic register is full.';
  town.members.push({ account:citizenKey(actor),name:title(actor.name), at:now,
    days:[-1,-1,-1],vote:-1,contributed:0,renown:0,patrol:null });
  api.world.mutationJournal?.markMetaDirty?.();
  return 'Your name is on the roll. Serve the town once to earn a vote.';
}
export function serveTown(api,actor,project,now = Date.now()) {
  if (!api.world?._councils || ![0,1,2].includes(project)) return false;
  const city = api.systems?.maginciaPlants?.district?.(actor);
  if (!active(api,actor,city)) return false;
  const town = readTown(api.world,city,now);
  const member = resident(town,actor);
  if (!member || member.days[project] >= dayOf(now)) return false;
  member.days[project] = dayOf(now);
  member.at = now;
  member.name = title(actor.name);
  member.contributed++;
  member.renown++;
  if (project === 2) member.patrol = null;
  town.works[project]++;
  api.world.mutationJournal?.markMetaDirty?.();
  const reward = town.policy === project ? 100 : 50;
  api.cityLoyalty?.award?.(actor.client.accountName || actor.accountName, city, reward);
  actor.client.sendSystemMessage?.(city + ' remembers your service. ' + PROJECTS[project] + ' +' + reward + ' loyalty.');
  return true;
}
export function patrol(api,actor,city,now) {
  if (!active(api,actor,city)) return 'Return to ' + city + '.';
  const town = readTown(api.world,city,now);
  const member = resident(town,actor);
  if (!member) return 'Pledge first.';
  if (member.days[2] >= dayOf(now)) return 'Your watch is complete today.';
  const hour = api.dayNight?.hourOfDay?.(now) ?? 12;
  if (hour >= 5 && hour < 21) return 'The watch serves from 21 to 05, shard time.';
  const start = member.patrol;
  if (!start || start.serial !== actor.serial || now-start.at > 300000) {
    member.patrol = {x:actor.x,y:actor.y,at:now,serial:actor.serial};
    api.world.mutationJournal?.markMetaDirty?.();
    return 'Walk 30 tiles across town and check in again in 15 to 300 seconds.';
  }
  if (now-start.at < 15000 || Math.max(Math.abs(start.x-actor.x),Math.abs(start.y-actor.y)) < 30) {
    return 'Check in 30 tiles away after 15 seconds.';
  }
  return serveTown(api,actor,2,now) ? 'Watch complete.' : 'The register is closed.';
}
export function ballot(api,actor,city,term,choice,now) {
  if (!active(api,actor,city)) return 'Return to the council district.';
  const town = readTown(api.world,city,now);
  const member = resident(town,actor);
  if (!member?.contributed || town.term !== term || ![0,1,2].includes(choice)) return 'Complete a duty in the current term.';
  if (member.vote >= 0) return 'Your household has already voted this term.';
  member.vote = choice;
  town.votes[choice]++;
  api.world.mutationJournal?.markMetaDirty?.();
  return 'Vote recorded for ' + POLICIES[choice] + '.';
}

export function civicGreeting(api, vendor, actor) {
  const town = localTown(api,vendor);
  const member = resident(town,actor);
  if (member?.renown >= 7) return 'The guilds speak of your long service, ' + title(actor.name) + '.';
  if (member?.contributed && member.vote < 0) return 'The council awaits your vote, ' + title(actor.name) + '. Ask for [council.';
  if (town?.policy >= 0) return POLICIES[town.policy] + ' won the ballot. Our guilds pay double loyalty for ' + PROJECTS[town.policy].toLowerCase() + '.';
  return null;
}
export function restockFactor(town,hour) {
  if (!town) return 1;
  const trade = Math.min(10, town.works[0] + town.standing[0]);
  const craft = Math.min(10, town.works[1] + town.standing[1]);
  const patrol = hour < 5 || hour >= 21 ? Math.min(10,town.works[2]+town.standing[2]) : 0;
  return 1 + .01 * (trade + craft + patrol) + (town.policy === 0 ? .1 : 0);
}
