import { isOriginalsRecordMap } from './original-art-index.js';
import { paperdollBodyGump } from '../shared/bodies.js';

const validId = value => Number.isInteger(value) && value >= 1 && value <= 65535;

export function validOriginalsFitItemOverrides(overrides, frames, paperdolls, wearer, directActions) {
  if (overrides === undefined) return true;
  if (!isOriginalsRecordMap(overrides)) return false;
  const bodyGump = paperdollBodyGump(wearer);
  return Object.entries(overrides).every(([item, binding]) => {
    const itemId = Number(item);
    if (!validId(itemId) || String(itemId) !== item || !isOriginalsRecordMap(binding)
      || !validId(binding.gumpId) || binding.gumpId === bodyGump || !isOriginalsRecordMap(paperdolls[binding.gumpId])) return false;
    if (binding.body === undefined) return true;
    if (!validId(binding.body) || binding.body === wearer || !isOriginalsRecordMap(frames[binding.body])) return false;
    const itemFrames = frames[binding.body];
    if (!Object.keys(itemFrames).length) return false;
    return Object.entries(frames[wearer]).every(([action, directions]) => {
      const itemAction = itemFrames[action];
      // A phased wearer expansion may leave an older raw item unsupported
      // for an entire action, which uses the native outfit atomically.
      if (itemAction === undefined && directActions?.includes(Number(action))) return true;
      return isOriginalsRecordMap(directions) && Object.entries(directions).every(([direction, bodyCycle]) => {
        const cycle = itemAction?.[direction];
        return Array.isArray(bodyCycle) && Array.isArray(cycle) && cycle.length === bodyCycle.length;
      });
    });
  });
}
