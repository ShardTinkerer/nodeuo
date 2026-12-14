// The entire campaign uses ordinary UO gumps and speech. All control IDs
// are resolved against the choices actually presented to this character.
import {
  PHASE, PRISM_RECIPE, SIGNALS, SITES, atSite, BEACON, inVesper,
  keepWatch, passTime, contribute, signalOrder, surcharge,
} from './_vesper.js';

const CLUES = ['the silver moon', 'the white foam', 'the red flame'];
const SHIFTS = ['Night watch', 'Morning landing', 'Open market', 'Evening tide'];
const OUTCOME = { ...PHASE, abandoned: 'Fleet diverted' };

function shift(api) {
  const hour = api.dayNight?.hourOfDay?.() ?? 12;
  return SHIFTS[hour < 5 || hour >= 21 ? 0 : hour < 9 ? 1 : hour < 17 ? 2 : 3];
}

function announce(api, watch) {
  api.world.mutationJournal?.markMetaDirty?.();
  const text = 'Vesper | ' + PHASE[watch.phase] + '. Open [vesper for the harbour orders.';
  for (const player of api.game?.onlineMobiles?.() ?? []) {
    if (!inVesper(player) && !watch.contributors.some(c => c.serial === player.serial)) continue;
    try {
      player.client?.sendSystemMessage?.(text);
      if (inVesper(player) && api.protocol?.playSound) {
        player.client?.send?.(api.protocol.playSound({
          soundId: watch.phase === 'restored' ? 0x0209 : 0x0053, x: player.x, y: player.y, z: player.z,
        }));
      }
    } catch (error) { api.log?.('Vesper notification: ' + error.message); }
  }
  api.events?.emit?.('vesper:phase', {
    season: watch.season, phase: watch.phase, supply: watch.supply, deadline: watch.deadline,
  });
}

function update(api, now) {
  const watch = keepWatch(api.world);
  if (passTime(watch, now)) announce(api, watch);
  return watch;
}

function orders(watch, actor) {
  const beacon = 'Beacon  |  Trammel  ' + BEACON.x + ', ' + BEACON.y + '  (10 paces)';
  switch (watch.phase) {
    case 'idle': return {
      lines: [
        'The last bell went silent. Two pilots never came home.',
        'Start a shared two-hour watch at the beacon.',
        'Unrest will raise the cost of imported reagents.',
        beacon,
      ],
      choices: [['start', 'Ring the bell']],
    };
    case 'search':
    case 'blockade': {
      const recovery = watch.phase === 'blockade';
      const ready = recovery && watch.visits === 3;
      return {
        lines: [
          recovery ? 'Find both manifest pages. Bargain for a safe route.' : 'Find Ines and Tomas before the tide turns.',
          ...SITES.map((s, i) => (watch.visits & (1 << i) ? '[Found] ' : '[Open] ')
            + s.name + '  |  ' + s.x + ', ' + s.y + (atSite(actor, s) ? '  (here)' : '')),
          ready ? beacon : 'Approach each quay on Trammel within ten paces.',
        ],
        choices: [ready ? ['truce', 'Sign truce'] : ['visit', 'Search quay']],
      };
    }
    case 'forge': return {
      lines: [
        'The crew saved the lens. A tinker must cut the prism.',
        'Use [craft 36007 with tinkering tools or buy a prism.',
        '2 iron ingots + 1 black pearl. Fitting consumes it.',
        beacon,
      ],
      choices: [['deliver', 'Fit prism']],
    };
    case 'ritual': {
      const order = signalOrder(watch.season);
      return {
        lines: [
          'Read the verse. Choose each mirror in order.',
          order.map(i => CLUES[i]).join(' / '),
          'Lights aligned  ' + watch.signal + ' / 3  |  Prism by ' + watch.maker,
          beacon,
        ],
        choices: SIGNALS.map((label, i) => ['signal' + i, label]),
      };
    }
    default: return {
      lines: [
        watch.phase === 'restored' ? 'The beacon shines. The fleet returns to Vesper.' : 'The contraband fleet now escorts merchant ships.',
        'The city has inscribed its heroes in the harbour roll.',
        'Contributors may collect a lantern at the beacon.',
        beacon,
      ],
      choices: [],
    };
  }
}

function openWatch(api, state, page = -1) {
  const actor = state.mobile;
  if (!actor || state._closed) return;
  const now = Date.now();
  const watch = update(api, now);
  const revision = watch.revision;
  const record = watch.history[page];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 520 434 }', '{ checkertrans 12 12 496 410 }'];
  const texts = [];
  const text = (x, y, value, hue = 1153) => {
    layout.push('{ text ' + x + ' ' + y + ' ' + hue + ' ' + texts.length + ' }');
    texts.push(value);
  };
  const button = (x, y, id, label) => {
    layout.push('{ button ' + x + ' ' + y + ' 4005 4007 1 0 ' + id + ' }');
    text(x + 34, y + 1, label);
  };
  text(24, 20, 'The Last Lighthouse of Vesper', 1153);
  text(24, 48, PHASE[watch.phase], 53);
  text(320, 48, shift(api), 70);
  const active = orders(watch, actor);
  if (record) {
    text(24, 88, 'Harbour roll  |  Watch ' + record.season + '  |  ' + new Date(record.at).toISOString().slice(0, 10), 53);
    text(24, 116, OUTCOME[record.outcome] + (record.maker ? '  |  Prism by ' + record.maker : ''));
    text(24, 144, 'Names engraved on the brass plate', 70);
    record.people.forEach((name, i) => text(24 + (i % 2) * 235, 170 + Math.floor(i / 2) * 25, name));
    if (!record.people.length) text(24, 170, 'The harbour fell silent.');
    if (page > 0) button(24, 290, 5, 'Newer');
    if (page + 1 < watch.history.length) button(188, 290, 6, 'Older');
    button(24, 383, 1, 'Orders');
  } else {
    const clock = watch.deadline ? Math.ceil((watch.deadline - now) / 60000) + ' min remaining' : 'Ready';
    text(24, 88, 'Watch ' + watch.season + '  |  ' + clock, 70);
    text(24, 113, 'Supply ' + watch.supply + '%  |  Reagent duty ' + surcharge(watch) + '% (rounded up)', 53);
    active.lines.forEach((line, i) => text(24, 151 + i * 26, line));
    active.choices.forEach(([, label], i) => button(24 + i * 155, 267, 100 + i, label));
    text(24, 316, 'Service marks  ' + (actor.vesperRenown?.marks ?? 0), 70);
    if (actor.vesperRenown?.vouchers) button(229, 315, 3, 'Claim lantern at beacon');
    button(24, 383, 1, 'Refresh');
    if (watch.history.length) button(177, 383, 2, 'Harbour roll');
  }
  button(390, 383, 0, 'Close');
  api.gumps.send(state, {
    definitionId: 'server:commands-system-vesper:open-watch',
    gumpId: 0x56455350, layout: layout.join(' '), texts,
  }, ({ buttonId }) => {
    if (!buttonId || state._closed || state.mobile !== actor || actor.client !== state) return;
    if (buttonId === 1) return openWatch(api, state);
    if (!record && buttonId === 2) return openWatch(api, state, 0);
    if (record && (buttonId === 5 || buttonId === 6)) return openWatch(api, state, page + (buttonId === 5 ? -1 : 1));
    if (record) return;
    const action = buttonId === 3 ? 'claim' : active.choices[buttonId - 100]?.[0];
    if (!action) return;
    const phase = watch.phase;
    const message = contribute(api, actor, action, revision, Date.now());
    if (watch.phase !== phase) announce(api, watch);
    state.sendSystemMessage(message);
    openWatch(api, state);
  });
}

export default function register(api) {
  api.commands.register({
    name: 'vesper', aliases: ['lighthouse', 'harbor'], access: 'Player',
    help: '[vesper [history] — rescue the fleet, deliver a prism, or recover the smuggling route.',
    run: ({ state, args }) => openWatch(api, state, args?.[0]?.toLowerCase() === 'history' ? 0 : -1),
  });
  // No world scan on tick. The two comparisons are independent of population.
  api.lifecycle?.setInterval?.(() => {
    if (api.world?._vesper?.deadline) update(api, Date.now());
  }, 15_000);
  api.lifecycle?.event?.(api.events, 'craft:completed', ({ player, recipe, result }) => {
    if (recipe?.id === PRISM_RECIPE && result?.ok) {
      player?.client?.sendSystemMessage?.('Trade this prism or offer it to the lighthouse during the forge phase. See [vesper.');
      if (result.item && api.protocol?.containerContentUpdate) {
        player?.client?.send?.(api.protocol.containerContentUpdate(result.item, result.item.parent));
      }
    }
  });
  return () => api.commands.unregister('vesper');
}
