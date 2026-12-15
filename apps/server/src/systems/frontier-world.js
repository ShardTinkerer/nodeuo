// The script receives display strings and a single-use ticket, never the
// executable descriptors (quantities, coordinates, serials or prices).
import { alive, inform, link, online, screen, transaction } from './frontier-common.js';
import { caravanAct, caravanView, travelCaravans } from './frontier-caravans.js';
import { expireRaces, observeRegatta, regattaAct, regattaView } from './frontier-regatta.js';
import { growTowns, settlementAct, settlementView } from './frontier-town.js';
import { livesAct, livesView } from './frontier-lives.js';
import { tendReserve, wildlifeAct, wildlifeView } from './frontier-ecology.js';

const sections = {
  caravan: ['Road', caravanView, caravanAct],
  settlement: ['Town', settlementView, settlementAct],
  lives: ['Lives', livesView, livesAct],
  wildlife: ['Wilds', wildlifeView, wildlifeAct],
  regatta: ['Race', regattaView, regattaAct],
};

function atlas({ lab }) {
  return screen(
    'The Seven Ports',
    lab ? 'Green Acres    /    practice charter' : 'Trammel    /    field guide',
    [
      'Road    ·    Send a wagon or guide a merchant to market.',
      'Town    ·    Found a settlement and elect a mayor.',
      'Lives    ·    Befriend a local and start a joint venture.',
      'Wilds    ·    Track a herd through changing seasons.',
      'Race    ·    Sail a buoy course with your crew.',
      lab
        ? 'Try the short routes here before going to sea.'
        : 'Check each page for the nearest meeting point.',
    ],
    [
      link('Freight ledger', 'caravan', { page: 'log' }),
      link('Race records', 'regatta', { page: 'records' }),
    ],
  );
}
export function createFrontier(env) {
  const { world } = env;
  const sessions = new WeakMap();
  let next = 1;
  function display(actor, req, now) {
    if (!online(world, actor)) return null;
    if (!alive(actor)) {
      inform(actor, 'Return to the living to use the frontier register.');
      return null;
    }
    const section = Object.hasOwn(sections, req.section) ? req.section : 'frontier';
    const panel = (sections[section]?.[1] ?? atlas)(env, actor, req, now);
    const tabs = Object.entries(sections).map(([name, [label]]) => link(label, name));
    const { actions, ...text } = panel;
    const ticket = next++;
    sessions.set(actor, { ticket, client: actor.client, at: now, section, controls: [...actions, ...tabs] });
    return { ...text, section, ticket, actions: actions.map((v) => v.label), tabs: tabs.map((v) => v.label) };
  }
  function reply(actor, ticket, index, input = '', now = Date.now()) {
    const s = sessions.get(actor);
    if (!s || s.ticket !== ticket || s.client !== actor.client || !online(world, actor)) return null;
    sessions.delete(actor);
    const req = s.controls[index];
    if (!Number.isInteger(index) || !req || !alive(actor)) return null;
    if (now - s.at > 120_000) {
      inform(actor, 'The register has changed. Check the latest entry.');
      return display(actor, { section: s.section }, now);
    }
    if (req.op === 'open') return display(actor, req, now);
    const act = sections[s.section]?.[2];
    const text = transaction(world, () => act(env, actor, req, now, String(input).slice(0, 22)));
    if (text) inform(actor, text);
    return display(actor, { section: s.section, ...req.back }, now);
  }
  function tick(now = Date.now()) {
    if (!world._livingWorld?.frontier) return;
    transaction(world, () => {
      travelCaravans(env, now);
      growTowns(env, now);
      tendReserve(env, now);
      expireRaces(env, now);
    });
  }
  return {
    view: (actor, section = 'frontier', now = Date.now()) => display(actor, { section }, now),
    reply,
    tick,
    dispose: observeRegatta(env),
  };
}
