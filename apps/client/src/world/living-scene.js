// A snapshot describes effects on visible objects only. It never writes to the
// authoritative UO entity tables. Keep the render path allocation-free.
const EMPTY = Object.freeze({ sites: Object.freeze([]), residents: Object.freeze([]) });
const phases = new Set(['whole', 'damaged', 'burning', 'ruined', 'rebuilding']);
const spells = new Set(['', 'hearth', 'rain', 'bloom', 'arches', 'sanctuary']);
const tasks = new Set(['hammer', 'trade', 'read', 'cook', 'sleep', 'shelter', 'rebuild', 'walk']);
const modes = new Set(['work', 'home', 'rest', 'shelter', 'rebuild']);
const label = (v, max = 72) => (typeof v === 'string' ? v.slice(0, max) : '');
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const point = (p) => p && integer(p.x, 0, 65535) && integer(p.y, 0, 65535) && integer(p.z, -128, 127);
const position = ({ x, y, z }) => ({ x, y, z });
const take = (a, max) => (Array.isArray(a) ? a.slice(0, max) : []);

export function acceptLivingScene(world, payload, now = Date.now()) {
  const { viewer, map } = payload ?? {};
  if (
    !integer(viewer, 1, 0x3fffffff) ||
    !integer(map, 0, 255) ||
    !Array.isArray(payload.sites) ||
    !Array.isArray(payload.residents)
  )
    return false;
  const sites = [],
    residents = [];
  for (const s of take(payload.sites, 8)) {
    if (
      !point(s) ||
      s.map !== map ||
      !phases.has(s.phase) ||
      !spells.has(s.spell) ||
      !integer(s.health, 0, 100) ||
      !integer(s.radius, 1, 12)
    )
      continue;
    const parts = [];
    for (const p of take(s.parts, 32)) {
      if (
        !point(p) ||
        !phases.has(p.phase) ||
        !integer(p.serial, 0x40000000, 0x7fffffff) ||
        Math.max(Math.abs(p.x - s.x), Math.abs(p.y - s.y)) > s.radius
      )
        continue;
      parts.push({ ...position(p), serial: p.serial, kind: label(p.kind, 20), phase: p.phase });
    }
    const history = take(s.history, 8)
      .filter((h) => Number.isSafeInteger(h?.at))
      .map((h) => ({ at: h.at, text: label(h.text, 120) }));
    sites.push({
      ...position(s),
      id: label(s.id, 48),
      name: label(s.name),
      map,
      phase: s.phase,
      health: s.health,
      radius: s.radius,
      spell: s.spell,
      parts,
      history,
    });
  }
  for (const r of take(payload.residents, 24)) {
    if (
      !integer(r?.serial, 1, 0x3fffffff) ||
      !modes.has(r.mode) ||
      !point(r.destination) ||
      r.destination.map !== map
    )
      continue;
    residents.push({
      serial: r.serial,
      name: label(r.name),
      activity: label(r.activity),
      mode: r.mode,
      destination: { ...position(r.destination), map },
      next: label(r.next),
      ...(tasks.has(r.task) ? { task: r.task, lit: r.lit === true, seated: r.seated === true } : {}),
    });
  }
  world.nodeUOLiving = { viewer, map, sites, residents, expires: now + 20_000 };
  return true;
}

export function livingScene(world, now = Date.now()) {
  const scene = world?.nodeUOLiving;
  return scene && scene.map === world.mapId && scene.viewer === world.player?.serial && scene.expires > now
    ? scene
    : EMPTY;
}
