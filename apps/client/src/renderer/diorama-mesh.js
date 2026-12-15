import { createGeometry } from './diorama-geometry.js';
import { drawTerrain, drawPaths, contactField } from './diorama-ground.js';
import { drawBuildings } from './diorama-buildings.js';
import { drawLife, drawFigures } from './diorama-life.js';

export function sceneLamps(objects) {
  return objects
    .filter((o) => [0xb20, 0xb22, 0xb24, 0xf6c, 0x1fd4, 0xfb1, 0xa15, 0xa18, 0xa1a, 0xa1d].includes(o.id))
    .map((o) => {
      const magic = o.id === 0xf6c || o.id === 0x1fd4;
      return { x: o.x, y: o.y + (o.id >= 0xb20 && o.id <= 0xb24 ? 2.6 : magic ? 1.6 : 1), z: o.z, magic };
    })
    .sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z))
    .slice(0, 48);
}
// Workers construct the neighbourhood once per streamed region. Actor
// geometry lives on a separate stream and never invalidates the static mesh.
export function buildDiorama(model, includePeople = true) {
  const start = performance.now();
  const g = createGeometry(210000);
  const missing = drawTerrain(g, model);
  const handled = drawBuildings(g, model);
  drawPaths(g, model, handled);
  drawLife(g, model, handled);
  if (includePeople) drawFigures(g, model.people);
  const lamps = sceneLamps(model.objects);
  const result = g.finish();
  return {
    ...result,
    missing,
    lights: lamps.length,
    contact: contactField(model),
    lamps,
    ms: performance.now() - start,
    limited: result.limited || model.objects.length >= 6000,
  };
}

export function actorStream() {
  const g = createGeometry(60000);
  return (people, first) => {
    g.reset();
    const ends = [];
    drawFigures(g, first ? people.filter((p) => !p.self) : people, ends);
    return { ...g.finish(), ends };
  };
}
