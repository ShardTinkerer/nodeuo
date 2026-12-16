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
export function singleShadowVector(sun, x, y, z, serial, lights) {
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

// Sum incident light in isometric screen space. Opposed lamps shorten the
// projection rather than flipping it from one wall to the other. The soft
// shoulder blends back to the sun at the five-tile boundary.
export function lightField(x,y,z,serial,lights) {
  if(!lights?.length)return null;
  let sx=0,sy=0,total=0,warm=0;
  for(const light of lights) {
    if(light.attachedSerial && light.attachedSerial===serial)continue;
    if(Math.abs(light.tileZ-z)>8)continue;
    const u=x-light.tileX,v=y-light.tileY,d2=u*u+v*v;
    if(!(d2>0 && d2<25 && light.strength>0))continue;
    const edge=Math.min(1,(25-d2)/10,d2*4);
    const weight=light.strength*edge*edge*(3-2*edge)/(1+d2*.33);
    const direction=weight/Math.sqrt(2*d2);
    sx+=(u-v)*direction;
    sy+=(u+v)*direction;
    total+=weight;
    const color=light.color??0xffac55;
    const heat=((color>>>16&255)-(color&255))/160;
    warm+=weight*Math.max(0,Math.min(1,.5+heat));
  }
  if(!total)return null;
  return {x:sx/total,y:sy/total,warmth:warm/total,power:total/(total+.14)};
}

export function shadowVector(sun,x,y,z,serial,lights) {
  const field=lightField(x,y,z,serial,lights);
  if(!field)return sun;
  const {power,x:u,y:v}=field;
  const coherence=Math.sqrt(u*u+v*v);
  return {
    skew:(sun?.skew??0)*(1-power)+power*u*.62,
    height:(sun?.height??0)*(1-power)+power*(-v*.43+.055*(1-coherence)),
    opacity:(sun?.opacity??0)*(1-power)+power*(.15+.31*coherence),
  };
}

// Shadows are rendered on pooled sprites. Never inherit a previous object's
// direction when a sprite is reassigned or returns after a long interruption.
const projections=new WeakMap();
export function settleShadow(sp,lease,target,now){
  if(!target){projections.delete(sp);return target;}
  let s=projections.get(sp);
  if(!s||s.lease!==lease||now<s.at||now-s.at>350){
    s={lease,at:now,skew:target.skew,height:target.height,opacity:target.opacity};
    projections.set(sp,s);
  }else{
    const blend=1-Math.exp((s.at-now)/84);
    s.at=now;
    s.skew+=(target.skew-s.skew)*blend;
    s.height+=(target.height-s.height)*blend;
    s.opacity+=(target.opacity-s.opacity)*blend;
  }
  return s;
}
