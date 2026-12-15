// Only successful one-tile sails can clear a mark. An event from the hull
// controller also catches every intermediate tile of [boat forward 20.
import { EffectKind, huedEffect, playSound } from '@uo/protocol';
import { honour, remember } from './living-legends.js';
import {
  action,
  alive,
  cancel,
  changed,
  clean,
  distance,
  ground,
  inform,
  ledger,
  link,
  online,
  point,
  screen,
  showItem,
  transaction,
  where,
} from './frontier-common.js';

const buoy = (name, x, y, layover = false) => ({ ...point(x, y, -5), name, layover });
const harbor = buoy('Vesper Start', 3076, 800);
const circuit = [
  harbor,
  buoy('South', 3076, 816),
  buoy('Reef', 3092, 816),
  buoy('Beacon', 3092, 800),
  harbor,
];
const crossing = [
  harbor,
  buoy('Outer Shoal', 3076, 940),
  buoy('Moonglow Roads', 4220, 940, true),
  buoy('East Passage', 4220, 1700),
  buoy('Silver Channel', 3750, 1700),
  buoy('Magincia Roads', 3750, 1970, true),
  buoy('Silver Channel', 3750, 1700),
  buoy('West Passage', 3076, 1700),
  harbor,
];
const course = (env) => (env.lab ? circuit : crossing);
const races = (w) => w._livingWorld?.frontier?.races ?? [];
const clock = (ms) => (ms / 1000).toFixed(1) + ' s';
function bearing(origin, p) {
  const dx = p.x - origin.x,
    dy = p.y - origin.y;
  return [
    (dy < 0 ? 'N' : dy > 0 ? 'S' : '') + (dx < 0 ? 'W' : dx > 0 ? 'E' : ''),
    Math.max(Math.abs(dx), Math.abs(dy)),
  ].join(' ');
}
function weather(env, now) {
  const wind = ['N', 'E', 'S', 'W'][Math.floor(now / 45_000) % 4];
  const storm = [1, 3].includes(env.dayNight?.weatherKind);
  const fog = storm || env.dayNight?.weatherKind === 2 || Math.floor(now / 60_000) % 4 === 1;
  return {
    wind,
    storm,
    fog,
    label: 'Wind to ' + wind + '    ·    ' + (storm ? 'Storm' : fog ? 'Sea fog' : 'Clear water'),
  };
}
function aboard(env, m, b) {
  return (
    online(env.world, m) &&
    alive(m) &&
    !!b?.boat &&
    !b.boat.wrecked &&
    b.map === 1 &&
    m._boardedBoat === b.serial &&
    b.boat.riders.has(m.serial) &&
    distance(m, b) <= 16 &&
    Math.abs(m.z - b.z) <= 20 &&
    env.boats.footprintAt(b).some(([x, y]) => m.x === x && m.y === y)
  );
}
function crew(env, b) {
  return Array.from(b.boat.riders, (id) => env.world.mobiles.get(id))
    .filter((m) => aboard(env, m, b))
    .slice(0, 8);
}
function chart(env) {
  const route = course(env);
  return screen(
    'Sailing orders',
    'Start at ' + where(harbor) + '    /    Trammel    /    pass within 2 tiles',
    route
      .slice(1)
      .map(
        (p, i) =>
          i +
          1 +
          '   ' +
          bearing(route[i], p) +
          '   ·   ' +
          p.name +
          '   ' +
          where(p) +
          (p.layover ? '   /   stop' : ''),
      ),
    [cancel('regatta')],
  );
}
function entrant(w, actor) {
  return races(w).find((r) => r.captain === actor.serial || r.team.includes(actor.serial));
}
export function regattaView(env, actor, req, now) {
  const { world: w, lab } = env;
  if (req.page === 'chart') return chart(env);
  if (req.page === 'records') {
    const records = w._livingWorld?.frontier?.records ?? [];
    return screen(
      'Fastest crossings',
      'Best corrected times by captain',
      records.length
        ? records
            .slice(0, 7)
            .map((v, i) => `${i + 1}     ${v.name}    /    ${clock(v.time)}    /    ${v.crew} aboard`)
        : ['The first trophy awaits its captain.'],
      [cancel('regatta')],
    );
  }
  const r = entrant(w, actor);
  const b = w.items.get(r?.boat ?? actor._boardedBoat);
  const conditions = weather(env, now);
  const buttons = [
    link('Chart', 'regatta', { page: 'chart' }),
    link('Records', 'regatta', { page: 'records' }),
    link('Refresh', 'regatta'),
  ];
  if (!r)
    return screen(
      lab ? 'Cup of Green Acres' : 'The Three Harbours',
      conditions.label,
      [
        'Board a boat at ' + where(harbor) + ' in Trammel.',
        lab
          ? 'Face south. Sail 16, turn left, repeat for four sides.'
          : 'Three stages. Rest a shard day at each port.',
        'Pilot starts the clock. Take up to 7 sailors aboard.',
        'Crew can reef in storms or spread sail downwind.',
        'A correct trim earns a time bonus at the next bell.',
        'Finish aboard to earn a title in your chronicle.',
      ],
      [action('Start with crew', 'start', { serial: b?.serial }), ...buttons],
    );
  const dest = course(env)[r.index];
  const captain = r.captain === actor.serial;
  if (r.resumeAt && captain) buttons.unshift(action('Start next stage', 'resume', { id: r.id }));
  if (!r.resumeAt && !r.trim)
    buttons.unshift(
      action('Reef sails', 'reef', { id: r.id }),
      action('Spread sail', 'spread', { id: r.id }),
    );
  buttons.push(action(captain ? 'Retire' : 'Leave crew', 'retire', { id: r.id }));
  return screen(
    'Mark ' + r.index + ' of ' + (course(env).length - 1) + '   /   ' + dest.name,
    conditions.label,
    [
      'Next    ' + where(dest) + '    /    ' + (b ? bearing(b, dest) : 'ship missing'),
      'Elapsed   ' +
        clock(r.elapsed + (r.resumeAt ? 0 : Math.max(0, now - r.start))) +
        '    /    bonus   ' +
        clock(r.bonus),
      'Crew    ' + r.team.length + '    /    ' + (r.trim ? 'trim set' : 'awaiting trim'),
      r.resumeAt
        ? now >= r.resumeAt
          ? 'Ready. Captain must restart here.'
          : 'Layover   ' + Math.ceil((r.resumeAt - now) / 60_000) + ' min'
        : 'Pass within 2 tiles of the beacon.',
      'Reef in storms. Spread with a tailwind.',
      'Rules    ·    Remain on deck until the next port.',
    ],
    buttons,
  );
}
function buoys(env, on) {
  const { world: w } = env,
    f = ledger(w);
  if (on && !f.buoys?.length) {
    f.buoys = [];
    const seen = new Set();
    for (const p of course(env)) {
      if (seen.has(where(p))) continue;
      seen.add(where(p));
      const name = 'Race beacon - ' + p.name;
      for (const [art, z, hue] of [
        [0xe77, -5, 0x489],
        [0xa15, 0, 0x47e],
      ]) {
        const it = ground(w, point(p.x - 3, p.y + 3, z), art, name, hue);
        f.buoys.push({ id: it.serial, x: it.x, y: it.y, z, name, art });
      }
    }
  } else if (!on) {
    for (const row of f.buoys ?? []) {
      const it = w.items.get(row.id);
      if (
        !it ||
        it.name !== row.name ||
        it.parent != null ||
        it.movable !== false ||
        it.x !== row.x ||
        it.y !== row.y ||
        it.z !== row.z ||
        it.map !== 1 ||
        it.itemId !== row.art ||
        w._childrenByParent?.get(row.id)?.size
      )
        continue;
      showItem(w, it, true);
      w.destroyItem(row.id);
    }
    delete f.buoys;
  }
}
function end(env, r, text) {
  const w = env.world,
    rows = races(w);
  rows.splice(rows.indexOf(r), 1);
  if (!rows.length) buoys(env, false);
  changed(w);
  for (const id of r.team) inform(w.mobiles.get(id), text);
}
export function regattaAct(env, actor, req, now) {
  const { world: w, lab, boats } = env;
  const b = w.items.get(actor._boardedBoat);
  const r = entrant(w, actor);
  if (req.op === 'start') {
    if (
      !b ||
      b.serial !== req.serial ||
      !aboard(env, actor, b) ||
      !boats.hasPilotRights(b, actor) ||
      distance(b, harbor) > 2
    )
      return 'Board as pilot at ' + where(harbor) + ' in Trammel.';
    const f = ledger(w),
      rows = (f.races ??= []);
    if (rows.length >= 16 || r || rows.some((v) => v.boat === b.serial))
      return 'The boat, captain or course is busy.';
    const team = [
      actor.serial,
      ...crew(env, b)
        .filter((m) => m !== actor && !entrant(w, m))
        .slice(0, 7)
        .map((m) => m.serial),
    ];
    rows.push({
      id: f.next++,
      captain: actor.serial,
      team,
      boat: b.serial,
      index: 1,
      start: now,
      elapsed: 0,
      bonus: 0,
      expires: now + (lab ? 900_000 : 3 * 86_400_000),
      x: b.x,
      y: b.y,
    });
    buoys(env, true);
    changed(w);
    for (const id of team)
      inform(w.mobiles.get(id), 'Race started. Sail south. Open [regatta to trim or leave.');
    return;
  }
  if (!r || r.id !== req.id) return 'Your crew has changed.';
  if (req.op === 'retire') {
    if (r.captain === actor.serial) end(env, r, 'The captain retired.');
    else {
      r.team = r.team.filter((id) => id !== actor.serial);
      changed(w);
    }
    return;
  }
  if (!b || r.boat !== b.serial || !aboard(env, actor, b)) return 'Return to your deck.';
  if (
    req.op === 'resume' &&
    r.captain === actor.serial &&
    r.resumeAt &&
    now >= r.resumeAt &&
    boats.hasPilotRights(b, actor) &&
    distance(b, course(env)[r.index - 1]) <= 2
  ) {
    Object.assign(r, { x: b.x, y: b.y, start: now, resumeAt: 0 });
    changed(w);
    return 'Stage started.';
  }
  if (!r.resumeAt && !r.trim && ['reef', 'spread'].includes(req.op)) {
    const { storm, wind } = weather(env, now);
    const tailwind = bearing(course(env)[r.index - 1], course(env)[r.index]).split(' ')[0] === wind;
    r.trim = (req.op === 'reef' ? storm : !storm && tailwind) ? 'fast' : 'steady';
    changed(w);
    return r.trim === 'fast' ? 'The sails catch the wind.' : 'Trim set. No bonus this leg.';
  }
  return 'Check the layover clock and return to the port mark.';
}
function signal(m, p, fog) {
  try {
    m.client.send(playSound({ soundId: fog ? 0x2f : 0x1f3, x: m.x, y: m.y, z: m.z, volume: 0xff }));
    m.client.send(
      huedEffect({
        kind: EffectKind.FixedXYZ,
        itemId: fog ? 0x3728 : 0x375a,
        fromX: p.x - 3,
        fromY: p.y + 3,
        fromZ: 2,
        speed: 5,
        duration: 12,
        hue: 0x47e,
      }),
    );
  } catch {
    /* a disconnect does not invalidate the captain's result */
  }
}
function sailed(env, r, b, now) {
  const { world: w, boats } = env,
    captain = w.mobiles.get(r.captain);
  if (
    now >= r.expires ||
    !aboard(env, captain, b) ||
    !boats.hasPilotRights(b, captain) ||
    Math.abs(b.x - r.x) + Math.abs(b.y - r.y) !== 1
  ) {
    end(env, r, 'Race cancelled. The captain or boat left the course.');
    return;
  }
  r.x = b.x;
  r.y = b.y;
  r.team = r.team.filter((id) => aboard(env, w.mobiles.get(id), b));
  changed(w);
  const route = course(env),
    p = route[r.index];
  if (distance(b, p) > 2) return;
  for (const id of r.team) signal(w.mobiles.get(id), p, weather(env, now).fog);
  if (r.trim === 'fast') r.bonus += r.team.length > 1 ? 2000 : 1000;
  delete r.trim;
  if (++r.index === route.length) {
    const total = r.elapsed + Math.max(0, now - r.start);
    const time = total - Math.min(r.bonus, Math.floor(total / 3));
    const f = ledger(w);
    const records = (f.records ??= []);
    const old = records.findIndex((v) => v.id === r.captain);
    if (old < 0 || records[old].time > time) {
      if (old >= 0) records.splice(old, 1);
      records.push({ id: r.captain, name: clean(captain.name, 18), time, crew: r.team.length, at: now });
      records.sort((a, b) => a.time - b.time);
      records.length = Math.min(20, records.length);
    }
    for (const id of r.team) {
      const m = w.mobiles.get(id);
      honour(w, m, env.lab ? 'Beacon runner' : 'Mariner of the Three Harbours', now);
      remember(w, m, 'Finished the regatta in ' + clock(time) + ' with ' + r.team.length + ' aboard.', now);
    }
    end(env, r, 'Finish! Corrected time ' + clock(time) + '. See [regatta for records.');
    return;
  }
  if (p.layover) {
    r.elapsed += Math.max(0, now - r.start);
    r.resumeAt = now + Math.min(86_400_000, env.dayNight?.cyclePeriodMs ?? 1_440_000);
    boats.dropAnchor(b);
  }
  for (const id of r.team)
    inform(
      w.mobiles.get(id),
      p.layover
        ? 'Layover. Return here for the next stage.'
        : 'Bell! Next mark ' + where(route[r.index]) + '   /   ' + bearing(b, route[r.index]) + '.',
    );
}
export function observeRegatta(env) {
  const w = env.world;
  return w.events?.on('boat:moved', ({ boat }) => {
    const r = races(w).find((v) => v.boat === boat.serial);
    if (r && !r.resumeAt && w.items.get(r.boat) === boat)
      transaction(w, () => sailed(env, r, boat, Date.now()));
  });
}
export function expireRaces(env, now) {
  for (const r of [...races(env.world)]) {
    const boat = env.world.items.get(r.boat);
    if (!boat?.boat || boat.boat.wrecked || r.expires <= now) end(env, r, 'The regatta entry expired.');
  }
}
