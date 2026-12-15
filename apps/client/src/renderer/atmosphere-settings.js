// The advanced tier controls decoration only. No profile changes simulation,
// gameplay packets, targeting, collision, visible range or authored art.
import { profile } from '../managers/profile-manager.js';
import { clientRuntimeProfile, clientPerformanceGovernor } from '../shared/runtime-governor.js';

const classic = Object.freeze({ id:'classic', sampleMs:100, radius:0, surfaces:0, mirrors:0, shadows:0, wind:0, fade:0 });
const enhanced = Object.freeze({ id:'enhanced', sampleMs:70, radius:10, surfaces:54, mirrors:10, shadows:15, wind:0.6, fade:125 });
const cinematic = Object.freeze({ id:'cinematic', sampleMs:48, radius:15, surfaces:99, mirrors:32, shadows:45, wind:1, fade:190 });
const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

export function atmosphereTier(mode, device, pressure, reduce = false) {
  if (reduce || mode === 'classic' || pressure === 'critical') return classic;
  if (mode === 'enhanced') return enhanced;
  if (mode === 'cinematic') return pressure === 'degraded' ? enhanced : cinematic;
  if (device === 'low') return classic;
  return device === 'high' && pressure === 'nominal' ? cinematic : enhanced;
}

export function atmosphere() {
  const mode = profile.get('graphics.atmosphereProfile');
  return atmosphereTier(mode, clientRuntimeProfile.tier, clientPerformanceGovernor.level,
    media?.matches || profile.get('ui.reducedMotion') === true || profile.get('graphics.localAtmosphere') === false);
}
export function flashAllowed() {
  return !media?.matches && profile.get('ui.reducedMotion') !== true && profile.get('graphics.noFlicker') !== true;
}

// Project away from the strongest visible fixture at night. Use its ground
// position, not the flame above the pole. Return the sun unchanged on a miss.
export function shadowVector(sun, x, y, z, serial, lights) {
  let best = .04, dx = 0, dy = 0;
  if (!lights?.length) return sun;
  for (const light of lights) {
    if (light.attachedSerial && light.attachedSerial === serial) continue;
    if (Math.abs(light.tileZ - z) > 8) continue;
    const u = x - light.tileX, v = y - light.tileY;
    const d2 = u*u + v*v;
    if (d2 < .25 || d2 > 25) continue;
    const weight = light.strength / (1 + d2 * .33);
    if (weight <= best) continue;
    best = weight;
    dx = u-v;
    dy = u+v;
  }
  if (!dx && !dy) return sun;
  const length = Math.hypot(dx,dy);
  return {skew:dx/length * .62, height:-dy/length * .43 || .09,
    opacity:Math.min(.46, .18 + best*.4)};
}
