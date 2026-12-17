import { setRuntimeSolidAt, setRuntimeSurfaceAt, staticHeightFor, tileDataTable } from './movement.js';
import { setSightGeometry, setStaticHeightResolver } from './los.js';

// Movement and sight must read the same live geometry: the map supplies
// art IDs, tiledata supplies flags and doors use the current world state.
export function bindWorldGeometry(world) {
  function* solids(facet, x, y) {
    for (const serial of world.sectors.itemSerialsAt(facet, x, y)) {
      const it = world.items.get(serial);
      if (it && it.x === x && it.y === y && (it.door || it.solid)) yield it;
    }
    yield* world.multiSpatial.blockersAt(facet, x, y);
  }
  setRuntimeSolidAt(solids);
  setSightGeometry((id) => tileDataTable().statics?.[id], solids);
  setStaticHeightResolver(staticHeightFor);
  setRuntimeSurfaceAt(function* surfaces(facet, x, y) {
    for (const serial of world.sectors.itemSerialsAt(facet, x, y)) {
      const it = world.items.get(serial);
      if (it?.surface && it.x === x && it.y === y) yield it;
    }
    yield* world.multiSpatial.surfacesAt(facet, x, y);
  });
}
