import { Graphics } from 'pixi.js';
import { world } from '../world/world.js';
import { gameHour, sunProjection } from '../world/sky.js';
import { assets } from '../assets/asset-manager.js';
import { camera } from './camera.js';
import { profile } from '../managers/profile-manager.js';
import { landEntry } from '../shared/tiledata.js';
import { FLAG_WET } from '../shared/tiledata-flags.js';
import { clientPerformanceGovernor } from '../shared/runtime-governor.js';
import { isWeatherSheltered } from './weather.js';

export function surfaceKind(id, meta) {
  const name = meta?.name || '';
  if (/lava|acid/i.test(name)) return '';
  if ((meta?.flags & FLAG_WET) || (id >= 0xa8 && id <= 0xab) || /water/i.test(name)) return 'water';
  if (/snow/i.test(name) || (id >= 0x11a && id <= 0x11d)) return 'snow';
  if (/swamp|marsh|bog/i.test(name)) return 'marsh';
  if (/grass|forest|leaves|meadow/i.test(name) || (id >= 3 && id <= 6)) return 'grass';
  return '';
}

// One batched overlay. Sample a deterministic subset of an 18x18 square from
// already-resident land data. No texture reads, sector requests or timers.
export class TerrainAtmosphere {
  constructor(parent, project) {
    this.project = project;
    this.gfx = parent.addChild(new Graphics());
    this.gfx.eventMode = 'none';
    this.samples = [];
    this.prints = [];
    this.nextSample = this.nextFrame = 0;
    this.reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  }
  sample(p, now) {
    this.samples.length = 0;
    this.nextSample = now + 800;
    this.px = p.x;
    this.py = p.y;
    for (let dx = -9; dx < 9; dx++) for (let dy = -9; dy < 9; dy++) {
      const x = p.x + dx, y = p.y + dy;
      const hash = (Math.imul(x,73856093) ^ Math.imul(y,19349663)) >>> 0;
      if (hash % 5 || x < 0 || y < 0) continue;
      const tile = assets.landAt?.(x,y);
      if (!tile) continue;
      const kind = surfaceKind(tile.id, landEntry(assets.tiledata,tile.id));
      if (kind) this.samples.push({x,y,z:tile.z ?? 0,kind,phase: (hash % 997) / 997});
    }
  }
  tick(now, weather) {
    if (now < this.nextFrame) return;
    const quality = clientPerformanceGovernor.qualityScale();
    if (now >= (this.nextSun ?? 0)) {
      this.nextSun = now + 250;
      world.sun = world.skyClock && profile.get('graphics.localAtmosphere') !== false
        ? sunProjection(gameHour(world.skyClock, Date.now()), world.lightLevel) : null;
    }
    this.nextFrame = now + (quality >= .9 ? 40 : 80);
    const p = world.player;
    const enabled = !!p && quality >= .65 && !this.reduced?.matches && !document.hidden
      && profile.get('graphics.localAtmosphere') !== false && profile.get('graphics.weatherFx') !== false
      && !isWeatherSheltered(world.playerIndoors,world.lastRegionKind);
    const g = this.gfx;
    if (!enabled) {
      if (g.visible) g.clear();
      g.visible = false;
      this.prints.length = 0;
      this.last = null;
      return;
    }
    const map = p.map ?? world.mapId;
    if (map !== this.map) {
      this.map = map;
      this.prints.length = 0;
      this.last = null;
      this.nextSample = 0;
    }
    if (now >= this.nextSample || Math.abs(p.x-this.px) > 3 || Math.abs(p.y-this.py) > 3) this.sample(p, now);
    const previous = this.last;
    if (!previous || previous.x !== p.x || previous.y !== p.y) {
      if (previous && Math.max(Math.abs(p.x-previous.x),Math.abs(p.y-previous.y)) === 1) {
        const land = assets.landAt?.(previous.x,previous.y);
        if (land && Math.abs(land.z - previous.z) <= 3 &&
            (surfaceKind(land.id, landEntry(assets.tiledata, land.id)) === 'snow' || weather === 2)) {
          this.prints.push({ ...previous, born:now });
          if (this.prints.length > 12) this.prints.shift();
        }
      }
      this.last = { x:p.x, y:p.y, z:p.z ?? 0 };
    }
    while (this.prints.length && now - this.prints[0].born > 5600) this.prints.shift();
    const night = world.lightLevel >= 12, rain = weather === 0 || weather === 1;
    const {viewX, viewY, viewW, viewH, zoom:s} = camera;
    const pad = 32 * s;
    g.visible = true;
    g.clear();
    const count = Math.min(this.samples.length, Math.floor(52 * quality));
    for (let i=0; i<count; i++) {
      const tile = this.samples[i];
      const {x,y} = this.project(tile.x,tile.y,tile.z);
      if (x < viewX+pad || x > viewX+viewW-pad || y < viewY+pad || y > viewY+viewH-pad) continue;
      const t = now * .001 + tile.phase * 17;
      if (tile.kind === 'water') {
        if (rain) {
          const phase = (t * 1.65) % 1;
          g.ellipse(x,y,(2+phase*9)*s,(1+phase*4.5)*s).stroke({color:0xc9f0ff,width:s,alpha:.42*(1-phase)});
        } else {
          const glint = Math.max(0, Math.sin(t*1.9)) ** 4;
          if (glint > .15) g.ellipse(x,y,5*s*glint,.65*s).fill({color:night ? 0xbfeaff : 0xffe6a3,alpha:glint*.4});
        }
      } else if (tile.kind === 'marsh') {
        g.ellipse(x + Math.sin(t*.62)*s*8,y - 6*s,22*s,6*s).fill({color:0xadcec2,alpha:.055});
      } else if (tile.kind === 'grass' && !rain && tile.phase < .32 && weather !== 2) {
        const cx = x + s * 10 * Math.cos(t), cy = y - s * (11 + 6 * Math.sin(t * 1.31));
        if (night && profile.get('graphics.noFlicker') !== true) {
          const light = .5 + .44*Math.sin(t * 2);
          g.circle(cx,cy,4.8*s).fill({color:0x9ffa65,alpha:.1*light});
          g.circle(cx,cy,1.1*s).fill({color:0xf2ff90,alpha:light});
        } else if (!night && tile.phase < .09) {
          g.ellipse(cx,cy,2*s,.9*s).fill({color:0xc09b4e,alpha:.56});
        }
      }
    }
    for (const step of this.prints) {
      const {x,y} = this.project(step.x,step.y,step.z);
      if (x < viewX+pad || x > viewX+viewW-pad || y < viewY+pad || y > viewY+viewH-pad) continue;
      g.ellipse(x-2*s,y,1.6*s,2.4*s).ellipse(x+2*s,y+3*s,1.6*s,2.4*s)
        .fill({color:0x274159,alpha:.44*(1-(now-step.born)/5600)});
    }
  }
  destroy() { this.gfx.destroy(); world.sun = null; }
}
