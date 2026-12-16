import { resolveVariant } from './diorama-overrides.js';

// Local, bounded per-view coverage. Never put player names, serials,
// coordinates, packet data or chat in an exported report.
export function createCoverage() {
  const unknown = new Map(),
    relief = new Map(),
    missing = new Map();
  let sceneCount = 0,
    lastActors = 0,
    imported = 0;
  function count(table, id) {
    if (Number.isInteger(id) && (table.has(id) || table.size < 512)) table.set(id, (table.get(id) ?? 0) + 1);
  }
  function snapshot(table) {
    return [...table]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([id, samples]) => ({ graphic: '0x' + id.toString(16).padStart(4, '0'), samples }));
  }
  return {
    scene(unlisted, extras) {
      sceneCount++;
      const found = new Set(extras.map((e) => e.o));
      for (const o of unlisted ?? []) count(found.has(o) ? relief : missing, o.id);
    },
    actors(people, tables) {
      lastActors = people.length;
      imported = 0;
      for (const m of people) {
        if (m.humanoid || m.ghost) continue;
        if (resolveVariant(tables?.body?.get(m.body), m)) imported++;
        else if (!m.species) count(unknown, m.body);
      }
    },
    report: () => ({
      sceneCount,
      lastActors,
      imported,
      unknownBodies: snapshot(unknown),
      reliefArt: snapshot(relief),
      unresolvedArt: snapshot(missing),
    }),
    label: () =>
      unknown.size +
      ' unknown bodies · ' +
      relief.size +
      ' reliefs · ' +
      missing.size +
      ' unresolved art IDs',
  };
}
