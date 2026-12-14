import { isOriginalsRecordMap } from './original-art-index.js';

const validKey = (key, min, max) => {
  const id = Number(key);
  return Number.isInteger(id) && id >= min && id <= max && String(id) === key;
};

export function originalsFitEquipmentChoices(requirement) {
  return Array.isArray(requirement) ? requirement : [requirement];
}

// Each choice requires visible equipment on all its layers. An action can
// accept several choices when equivalent choreography uses different slots.
export function validOriginalsFitActionEquipment(requirements, frames, wearer) {
  if (requirements === undefined) return true;
  if (!isOriginalsRecordMap(requirements)) return false;
  return Object.entries(requirements).every(([action, requirement]) =>
    validKey(action, 0, 255) && isOriginalsRecordMap(frames[wearer]?.[action])
    && originalsFitEquipmentChoices(requirement).length > 0
    && originalsFitEquipmentChoices(requirement).every(layers =>
      isOriginalsRecordMap(layers) && Object.keys(layers).length > 0
      && Object.entries(layers).every(([layer, bodies]) =>
        validKey(layer, 1, 24) && Array.isArray(bodies) && bodies.length > 0
        && new Set(bodies).size === bodies.length && bodies.every(body =>
          Number.isInteger(body) && body >= 1 && body <= 65535 && body !== wearer
          && isOriginalsRecordMap(frames[body]?.[action])))));
}

export function matchesOriginalsFitActionEquipment(requirements, action, equipment) {
  const requirement = requirements?.[action];
  return !requirement || originalsFitEquipmentChoices(requirement).some(layers =>
    Object.entries(layers).every(([layer, bodies]) => equipment.some(slot =>
      slot.layer === Number(layer) && (bodies.includes(slot.body) || bodies.includes(slot.track)))));
}

// Opt-in equipment timelines authored for the wearer's current action, even
// when a sparse stock equipment bank resolves that action to another group.
export function validOriginalsFitEquipmentActionOverrides(overrides, frames, wearer) {
  if (overrides === undefined) return true;
  if (!isOriginalsRecordMap(overrides)) return false;
  return Object.entries(overrides).every(([body, actions]) =>
    validKey(body, 1, 65535) && Number(body) !== wearer && Array.isArray(actions) && actions.length > 0
    && new Set(actions).size === actions.length && actions.every(action => {
      if (!Number.isInteger(action) || action < 0 || action > 255) return false;
      const wearerTracks = frames[wearer]?.[action];
      const equippedTracks = frames[body]?.[action];
      if (!isOriginalsRecordMap(wearerTracks) || !isOriginalsRecordMap(equippedTracks)) return false;
      const directions = Object.entries(wearerTracks);
      return directions.length > 0 && directions.every(([direction, rows]) =>
        validKey(direction, 0, 4) && Array.isArray(rows) && rows.length > 0 && rows.length <= 64
        && Array.isArray(equippedTracks[direction]) && equippedTracks[direction].length === rows.length);
    }));
}

const riderActions = [23, 24, 25, 26, 27, 28, 29];
const riderDirections = [0, 1, 2, 3, 4];
export function validOriginalsDirectEquipmentActions(actions, frames, wearer) {
  if (actions === undefined) return true;
  return Array.isArray(actions) && actions.length > 0 && new Set(actions).size === actions.length
    && actions.every(action => Number.isInteger(action) && action >= 0 && action <= 255
      && riderDirections.every(direction => {
        const rows = frames[wearer]?.[action]?.[direction];
        return Array.isArray(rows) && rows.length > 0 && rows.length <= 64;
      }));
}

const rangedRiderTracks = {
  27: { ground: 18, opposite: 28, frames: 5, weapons: [649, 950] },
  28: { ground: 19, opposite: 27, frames: 7, weapons: [651, 939] },
};

export function validOriginalsMountedRider(enabled, frames, wearer, requirements, mountedTracks) {
  if (enabled === undefined) return mountedTracks === undefined;
  if (enabled !== true) return false;
  if (mountedTracks !== undefined && (!Array.isArray(mountedTracks) || !mountedTracks.length
    || new Set(mountedTracks).size !== mountedTracks.length || mountedTracks.some(body =>
      !Number.isInteger(body) || body < 1 || body > 65535 || body === wearer || !isOriginalsRecordMap(frames[body])))) return false;
  const tracks = mountedTracks === undefined ? Object.values(frames) : mountedTracks.map(body => frames[body]);
  // The seven-action union is required for partial coverage. Exact armed
  // fits keep the narrower timeline for a single already-supported weapon.
  const singleWeapon = mountedTracks === undefined && Object.entries(rangedRiderTracks).find(([action, { ground, opposite, weapons }]) => {
    const mountedWeapons = requirements?.[action]?.[2];
    const groundWeapons = requirements?.[ground]?.[2];
    return mountedWeapons?.length === 1 && weapons.includes(mountedWeapons[0])
      && groundWeapons?.length === 1 && groundWeapons[0] === mountedWeapons[0]
      && tracks.every(track => isOriginalsRecordMap(track) && !Object.hasOwn(track, opposite));
  });
  const requiredActions = singleWeapon
    ? [...riderActions.filter(action => action !== singleWeapon[1].opposite), singleWeapon[1].ground]
    : riderActions;
  const requiredFrameCounts = singleWeapon ? { [singleWeapon[0]]: singleWeapon[1].frames, [singleWeapon[1].ground]: 7 } : {};
  return requiredActions.every(action => riderDirections.every(direction => {
    const body = frames[wearer]?.[action]?.[direction];
    return Array.isArray(body) && body.length >= 1 && body.length <= 64
      && body.length === (requiredFrameCounts[action] ?? body.length)
      && tracks.every(track => {
        const rows = track?.[action]?.[direction];
        return Array.isArray(rows) && rows.length === body.length;
      });
  }));
}
