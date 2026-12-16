import { boatOffset } from '../managers/boat-motion.js';
import { sampleBuilding } from './diorama-buildings.js';
import { createGeometry } from './diorama-geometry.js';
import { drawModel } from './diorama-model-kit.js';
import { resolveVariant } from './diorama-overrides.js';
import { buildShip } from './diorama-roofs.js';
import { markHull } from './diorama-harbour.js';

// Keep a small immutable hull per live multi. The moving fixture buffer
// translates these vertices without regenerating the deck, sail or rigging.
// In particular, a new terrain snapshot must not reset a mid-step boat.
export function createFleet(model, assets) {
  const ships = [];
  let scratch;
  for (const h of model.houses ?? []) {
    if (h.boat && h.serial) ships.push({ h });
  }
  if (!ships.length) return;

  function prepare(state) {
    const { h } = state;
    scratch ??= createGeometry(8192);
    scratch.reset();
    const override = resolveVariant(model.overrides?.multi?.get(h.id), h, model.map);
    if (override) drawModel(scratch, override, h);
    const standard = !scratch.count || scratch.full;
    if (standard) {
      scratch.reset();
      buildShip(scratch, h);
    }
    state.hull = scratch.snapshot(0);
    if (standard) markHull(state.hull, state.spectral);
  }
  function update(world, now) {
    let changed = false;
    for (const state of ships) {
      const item = world.items?.get(state.h.serial);
      if (
        !item ||
        item.hidden ||
        item.parent ||
        item.multiId == null ||
        (item.map ?? model.map) !== model.map
      ) {
        if (state.visible) changed = true;
        state.visible = false;
        state.span = null;
        continue;
      }
      if (item.multiId !== state.h.id && assets) {
        // A turn selects a different UO multi. Its origin and silhouette
        // can both change, even when the network position stays fixed.
        const turned = sampleBuilding(item, assets, model);
        if (turned?.boat) {
          state.h = turned;
          state.hull = null;
        } else {
          if (state.visible) changed = true;
          state.visible = false;
          state.span = null;
          continue;
        }
      }
      const drift = boatOffset(item, now);
      const spirit = world.maritime?.ghostShip;
      const spectral = !!(
        spirit &&
        spirit.serial === state.h.serial &&
        spirit.map === model.map &&
        spirit.intensity > 0
      );
      if (spectral !== state.spectral) {
        state.spectral = spectral;
        state.hull = null;
      }
      const x = item.x - model.ox + (drift?.x ?? 0);
      const z = item.y - model.oz + (drift?.y ?? 0);
      const y = ((item.z ?? 0) - model.height + (drift?.z ?? 0)) / 7;
      if (
        state.visible &&
        state.hull &&
        state.x === x &&
        state.y === y &&
        state.z === z &&
        state.object.id === item.itemId &&
        state.object.x === item.x - model.ox &&
        state.object.z === item.y - model.oz &&
        state.object.y === ((item.z ?? 0) - model.height) / 7
      )
        continue;
      if (!state.hull) prepare(state);
      state.visible = true;
      state.span = null;
      state.x = x;
      state.y = y;
      state.z = z;
      // Interaction checks use the authoritative tile, never the interpolant.
      state.object = {
        serial: item.serial,
        id: item.itemId,
        x: item.x - model.ox,
        z: item.y - model.oz,
        y: ((item.z ?? 0) - model.height) / 7,
        name: 'Boat',
      };
      changed = true;
    }
    return changed;
  }
  function draw(g, ends) {
    for (const state of ships) {
      if (!state.visible) continue;
      const { h, x, y, z } = state;
      state.span = g.section(state.span, () =>
        g.append(state.hull, x - (h.originX ?? h.x), y - h.y, z - (h.originZ ?? h.z)),
      );
      if (state.span.end > state.span.start) ends.push({ end: g.count, object: state.object });
    }
  }
  return { update, draw };
}
