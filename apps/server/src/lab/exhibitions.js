import { huedEffect, playSound, playerAnimation, EffectKind } from '@uo/protocol';
import { PerformanceLab } from '../systems/performance-lab.js';
import { clientUpdateRange } from '../world/visibility.js';
import { sceneryItems } from '../net/handlers/scenery-window.js';
import { climates } from './climates.js';

const stages = [
  ['climates', 'Climate gardens'],
  ['gallery', 'Art & motion'],
  ['materials', 'Materials'],
  ['showcase', 'Spell parade'],
  ['arena-test', 'Load arena'],
  ['compatibility', 'Protocol bench'],
];
const finishes = [
  ['Paving', 0x519],
  ['Dark stone', 0x515],
  ['Sandstone', 0x525],
  ['Marble', 0x50d],
  ['Snow', 0x17bd],
  ['Marsh', 0x320d],
  ['River', 0x1797],
  ['Stone wall', 0x80],
  ['Wood door', 0x6a5],
  ['Arch', 0x16c],
  ['Lantern', 0xb20],
  ['Column', 0x194],
];
const videos = new WeakMap(),
  replays = new WeakMap();
function fx(s, id, hue) {
  const m = s.mobile;
  s.send(
    huedEffect({
      kind: EffectKind.FixedFrom,
      from: m.serial,
      fromX: m.x,
      fromY: m.y,
      fromZ: m.z,
      itemId: id,
      hue,
      duration: 14,
      speed: 8,
    }),
  );
}
export function stopParade(state) {
  clearTimeout(videos.get(state));
  videos.delete(state);
}
export function parade(state, definitions) {
  stopParade(state);
  const viewer = state.mobile;
  let i = 0;
  function step() {
    videos.delete(state);
    if (!viewer || state._closed || viewer.client !== state || state.mobile !== viewer) return;
    const d = definitions[i++];
    if (!d) return;
    state.sendSystemMessage(
      'Study ' + i + '/' + definitions.length + ' · ' + d.school + ' · ' + d.name + ' · ' + d.mana + ' mana',
    );
    // Registered effects can summon, move and damage. Never invoke a gameplay
    // callback in this viewer. Use its declared sound and a representative motif.
    const art = /fire|flame|burn|meteor/i.test(d.name)
      ? 0x36bd
      : /heal|cure|resur/i.test(d.name)
        ? 0x376a
        : /ice|frost|cold/i.test(d.name)
          ? 0x37cc
          : /poison|venom/i.test(d.name)
            ? 0x374a
            : [0x375a, 0x373a, 0x376a, 0x3728, 0x3709][d.id % 5];
    fx(state, d.effectId ?? art, 0);
    state.send(playerAnimation({ serial: viewer.serial, action: d.requiresTarget ? 16 : 17 }));
    if (d.soundId)
      state.send(playSound({ soundId: d.soundId, x: viewer.x, y: viewer.y, z: viewer.z, volume: 0xff }));
    if (i < definitions.length) {
      const timer = setTimeout(step, 1650);
      timer.unref?.();
      videos.set(state, timer);
    }
  }
  step();
}
export function compareWindows(state) {
  const base = clientUpdateRange(state);
  const measure = (enhanced) => {
    const probe = Object.assign(Object.create(state), {
      nodeUOProtocol: { json: enhanced },
      sceneryWindow: state.sceneryWindow ?? { across: 49, down: 29 },
    });
    return new Set([...sceneryItems(probe, base)].map((i) => i.serial));
  };
  const standard = measure(false),
    wide = measure(true);
  return {
    standard: standard.size,
    wide: wide.size,
    missing: [...standard].filter((id) => !wide.has(id)).length,
    base,
  };
}
export function showStudio(ui) {
  const {
    ctx,
    state,
    m,
    options,
    open,
    again,
    button,
    pair,
    row,
    heading,
    input,
    put,
    act,
    move,
    run,
    allowed,
    canEdit,
    layout,
    illustrated,
    field,
  } = ui;
  const studio = options.studio;
  const go = (id, opts) => open('travel', { studio: id, ...opts });
  const back = () => go('studio');
  if (studio !== 'studio') button(462, 98, 125, 'Studios', back, 68);
  if (studio === 'climates') {
    heading('Climate gardens');
    put(178, 140, 408, 'Travel only         /         GM · travel + climate', 70);
    for (const [i, d] of climates.entries()) {
      const visit = () => move(d.id);
      button(178, 176 + i * 36, 202, d.name, visit, 101 + 2 * i);
      if (canEdit)
        button(
          387,
          176 + i * 36,
          195,
          ['Hot afternoon', 'Snowfall', 'Night rain', 'First light'][i],
          () => {
            visit();
            act('climate', { hour: d.hour, weather: d.weather, intensity: d.weather === 254 ? 0 : 45 });
          },
          102 + 2 * i,
        );
    }
    row(6, 'Seaside   /   Board a boat', () => move('harbor'));
    put(178, 398, 405, 'Climate changes affect everyone in GM Land.', 53);
  } else if (studio === 'arena-test') {
    heading('Movement replay');
    if (!canEdit) {
      put(178, 146, 405, 'GM access required.');
      return;
    }
    if (!replays.has(ctx)) replays.set(ctx, new PerformanceLab());
    const lab = replays.get(ctx);
    for (const [i, count] of [100, 500, 1000].entries())
      row(i, count + ' NPC   /   24 runners', () => {
        const job = lab.start('arena' + count);
        job.done.then((r) => {
          if (m.client === state && !state._closed)
            state.sendSystemMessage('Replay / ' + r.profile + ' · ' + r.phase + ' · [gmland arena-test');
        });
        again('Worker started.');
      });
    const { active, history } = lab.status();
    row(3, 'Refresh results', () => again(''));
    const r = history[0];
    put(
      178,
      296,
      410,
      active ? active.phase + ' · ' + active.progress + '%' : 'Isolated worker · movement & visibility',
      70,
    );
    if (r) {
      put(178, 332, 410, r.profile + ' · ' + r.phase + ' · ' + (r.result?.elapsedMs ?? 0) + ' ms', 53);
      put(
        178,
        364,
        410,
        r.message ?? r.result?.stepsPerSecond + ' steps/s · ' + r.result?.packets + ' packets',
      );
      put(178, 396, 410, 'Stale objects · ' + (r.result?.stale ?? '—'));
    }
  } else if (studio === 'compatibility') {
    heading('Protocol bench');
    const r = compareWindows(state);
    put(
      178,
      141,
      409,
      'Live session · ' + (state.nodeUOProtocol?.json ? 'Negotiated NodeUO' : 'Standard UO'),
      70,
    );
    put(178, 178, 409, 'Standard · ' + r.standard + ' items / ' + r.base + ' tiles');
    put(178, 213, 409, 'Wide window · ' + r.wide + ' items / ' + r.missing + ' missing');
    put(178, 248, 409, 'Same world, read-only simulation. No reconnect.');
    if (canEdit) {
      row(4, 'Housing · standard gump', () => open('houses', { classic: true }));
      if (state.nodeUOProtocol?.json) row(5, 'Housing · enhanced gump', () => open('houses'));
    }
    row(7, 'Sample again', () => again(''));
  } else if (studio === 'showcase') {
    heading('Spell parade');
    const spells = ctx.systems.spells.allSpells().sort((a, b) => a.id - b.id);
    row(0, 'Play all ' + spells.length + ' studies', () => {
      parade(state, spells);
      again('Parade started.');
    });
    row(1, 'Stop', () => {
      stopParade(state);
      again('Stopped.');
    });
    const schools = [...new Set(spells.map((d) => d.school))];
    const start = (options.p ?? 0) * 8;
    for (const [i, s] of schools.slice(start, start + 8).entries())
      pair(4 + i, s, () => {
        parade(
          state,
          spells.filter((d) => d.school === s),
        );
        again('Playing ' + s);
      });
    if (start) pair(12, 'Previous', () => again('', { p: options.p - 1 }));
    if (start + 8 < schools.length) pair(13, 'More', () => again('', { p: start / 8 + 1 }));
    put(178, 406, 406, 'Study motifs only. Use Magic for real casts.', 70);
  } else if (studio === 'materials') {
    heading('Material workshop');
    for (const [i, [name, id]] of finishes.entries()) {
      const x = 178 + (i % 4) * 101,
        y = 135 + Math.floor(i / 4) * 87;
      if (illustrated) layout.push(`{ tilepicfit ${x + 22} ${y - 6} ${id} 0 42 42 }`);
      else if (i < 7) layout.push(`{ tilepic ${x + 19} ${y - 4} ${id} }`);
      put(x, y + 38, 98, name);
      button(x, y + 58, 100, id.toString(16), () => go('gallery', { art: id }), 101 + i);
    }
    if (allowed('architect')) button(182, 405, 208, 'Open architect', () => run('architect'), 64);
    if (canEdit) button(396, 405, 180, 'Housing', () => open('houses'), 67);
  } else if (studio === 'gallery') {
    heading('Art & motion');
    const art = options.art ?? 0xb20,
      hue = options.hue ?? 0;
    put(180, 137, 156, 'Art / FX ID');
    put(349, 137, 120, 'Hue');
    input(178, 162, 150, '0x' + art.toString(16));
    input(347, 162, 112, String(hue), 2);
    const get = (r, id, max, min = 0) => {
      const n = Number(field(r, id));
      if (!Number.isInteger(n) || n < min || n > max) throw Error('Choose ' + min + ' to ' + max);
      return n;
    };
    const show = (r) => again('', { art: get(r, 1, 0x3fff, 1), hue: get(r, 2, 0x3fff) });
    button(468, 164, 118, 'View', show, 101);
    if (illustrated) layout.push(`{ tilepicfit 188 208 ${art} ${hue} 92 94 }`);
    else layout.push(`{ tilepichue 198 201 ${art} ${hue} }`);
    button(
      326,
      217,
      246,
      'Play effect',
      (r) => {
        fx(state, get(r, 1, 0x3fff, 1), get(r, 2, 0x3fff));
        show(r);
      },
      102,
    );
    button(
      326,
      258,
      246,
      'Play sound ID',
      (r) => {
        state.send(playSound({ soundId: get(r, 1, 0xfff), x: m.x, y: m.y, z: m.z, volume: 0xff }));
        show(r);
      },
      103,
    );
    input(178, 320, 109, String(options.action ?? 16), 3);
    button(
      299,
      323,
      284,
      'Animate self · 0 to 99',
      (r) => {
        const action = get(r, 3, 99);
        state.send(playerAnimation({ serial: m.serial, action }));
        again('', { action });
      },
      104,
    );
    pair(12, 'Previous art', () => again('', { art: Math.max(1, art - 1) }));
    pair(13, 'Next art', () => again('', { art: Math.min(0x3fff, art + 1) }));
    put(178, 405, 410, 'Decimal or 0x… · try 0x375A, hue 53.', 70);
  } else {
    heading('Studios   /   GM Land');
    for (const [i, [id, name]] of stages.entries()) pair(i, name, () => go(id));
    row(4, 'Seven Ports & arcane arts', () => open('systems', { p: 3 }));
    put(178, 336, 410, 'NodeUO   ·   [film camera   /   [3d diorama', 70);
    put(178, 369, 410, '[inspectworld for visibility & automatic walk');
    put(178, 402, 410, 'Open Atelier in the admin panel to paint.');
  }
}
