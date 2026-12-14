const gargoyleBodies = new Set([0x029a, 0x029b]);
const flightGroups = new Set([62, 63, 64, 65]);
const directions = [0, 1, 2, 3, 4];

export const GARGOYLE_FLIGHT_FRAME_COUNT = 10;

/** The People animation catalogue has a distinct flight bank for Gargoyles. */
export function originalsGargoyleFlightAction(wearer, action, flying, warMode) {
  if (!flying || !gargoyleBodies.has(wearer)) return null;
  if (action === 'idle' || action === 'flyIdle' || action === 'fidget') return warMode ? 65 : 64;
  if (action === 'walk' || action === 'fly') return 62;
  if (action === 'run') return 63;
  return null;
}

export function validOriginalsFitSupplementalActions(actions, frames, wearer) {
  if (actions === undefined) return true;
  return gargoyleBodies.has(wearer) && Array.isArray(actions) && actions.length === flightGroups.size
    && new Set(actions).size === flightGroups.size && actions.every(action => flightGroups.has(action)
      && directions.every(direction => {
        const clip = frames?.[wearer]?.[action]?.[direction];
        return Array.isArray(clip) && clip.length === GARGOYLE_FLIGHT_FRAME_COUNT && clip.every(row => row != null);
      }));
}
