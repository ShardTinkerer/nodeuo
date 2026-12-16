// A bounded, post-dye light pass. No baked art changes, no per-frame texture
// downloads and no duplicate actor: only the nearest visible layers receive it.
import { Filter, GlProgram, GpuProgram, UniformGroup, Graphics, defaultFilterVert } from 'pixi.js';
import { staticEntry } from '../shared/tiledata.js';
import { livingScene } from '../world/living-scene.js';
import { atmosphere } from './atmosphere-settings.js';
import { lightPoints } from './light-points.js';

const fragment = `
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec4 uInputClamp;
uniform vec4 uLight;
void main(){
  vec2 uv=vTextureCoord;
  vec4 pixel=texture(uTexture,uv);
  vec2 dir=vec2(uLight.x,-1.)*uInputSize.zw;
  vec4 side=texture(uTexture,clamp(uv+dir,uInputClamp.xy,uInputClamp.zw));
  vec4 back=texture(uTexture,clamp(uv-dir,uInputClamp.xy,uInputClamp.zw));
  float shine=max(0.,dot(side.rgb-back.rgb,vec3(.21,.72,.07)));
  float edge=max(0.,pixel.a-side.a);
  float snow=max(0.,uLight.z-1.);
  float reflection=edge*(.10+uLight.w*.15)+shine*(.04+uLight.w*.50+min(1.,uLight.z)*.24);
  vec3 illumination=mix(vec3(.77,.87,1.),vec3(1.,.72,.35),uLight.y);
  vec3 result=pixel.rgb*(1.-.055*(uLight.z-snow*2.))+illumination*pixel.a*(reflection+.075*uLight.y);
  result+=vec3(.70,.81,.94)*snow*edge*pixel.a*.48;
  finalColor=vec4(min(result,vec3(pixel.a)),pixel.a);
}`;
const shader = `
struct Globals {
  size:vec4f, pixel:vec4f, clampRect:vec4f, frame:vec4f, globalFrame:vec4f, textureSize:vec4f,
}
struct Uniforms { uLight:vec4f }
@group(0) @binding(0) var<uniform> g:Globals;
@group(0) @binding(1) var img:texture_2d<f32>;
@group(0) @binding(2) var linearSampler:sampler;
@group(1) @binding(0) var<uniform> lightUniforms:Uniforms;
struct Vertex { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn mainVertex(@location(0) aPosition:vec2f) -> Vertex {
  let p = aPosition*g.frame.zw+g.frame.xy;
  return Vertex(vec4f(p.x*(2./g.textureSize.x)-1.,p.y*(2.*g.textureSize.z/g.textureSize.y)-g.textureSize.z,0.,1.),
    aPosition*g.frame.zw*g.size.zw);
}
@fragment fn mainFragment(@location(0) uv:vec2f)->@location(0) vec4f {
  let l=lightUniforms.uLight;
  let p=textureSample(img,linearSampler,uv);
  let d=vec2f(l.x,-1.)*g.size.zw;
  let side=textureSample(img,linearSampler,clamp(uv+d,g.clampRect.xy,g.clampRect.zw));
  let back=textureSample(img,linearSampler,clamp(uv-d,g.clampRect.xy,g.clampRect.zw));
  let shine=max(0.,dot(side.rgb-back.rgb,vec3f(.21,.72,.07)));
  let edge=max(0.,p.a-side.a);
  let snow=max(0.,l.z-1.);
  let reflection=edge*(.10+l.w*.15)+shine*(.04+l.w*.50+min(1.,l.z)*.24);
  let illumination=mix(vec3f(.77,.87,1.),vec3f(1.,.72,.35),l.y);
  let result=p.rgb*(1.-.055*(l.z-snow*2.))+illumination*p.a*(reflection+.075*l.y)+vec3f(.70,.81,.94)*snow*edge*p.a*.48;
  return vec4f(min(result,vec3f(p.a)),p.a);
}`;

function createLight() {
  const values = new Float32Array(4);
  const filter = new Filter({
    // Both stages reference uInputSize. Its precision must match Pixi's
    // highp vertex declaration or ANGLE rejects the linked program.
    glProgram: GlProgram.from({
      vertex: defaultFilterVert,
      fragment,
      name: 'field-light',
      preferredFragmentPrecision: 'highp',
    }),
    gpuProgram: GpuProgram.from({
      vertex: { source: shader, entryPoint: 'mainVertex' },
      fragment: { source: shader, entryPoint: 'mainFragment' },
      name: 'field-light',
    }),
    padding: 1,
    resolution: 'inherit',
    resources: { lightUniforms: new UniformGroup({ uLight: { value: values, type: 'vec4<f32>' } }) },
  });
  return { filter, values };
}

export function specularity(name = '') {
  if (/glass|crystal|bottle|gem|mirror|silver|gold coin/i.test(name)) return 0.76;
  if (/leather|hide|boot|studded|quiver|wood|book/i.test(name)) return 0.34;
  if (
    /plate|mail|chain|helm|shield|iron|metal|steel|bronze|sword|blade|axe|mace|halberd|dagger|katana|sabre|spear/i.test(
      name,
    )
  )
    return 0.94;
  return 0.11;
}

export function lightBearing(mob, sun, lights) {
  let strength = 0,
    dx = -(sun?.skew ?? 0.45);
  for (const light of lights ?? []) {
    const x = light.tileX - mob.x,
      y = light.tileY - mob.y;
    if (Math.abs(light.tileZ - mob.z) > 8 || x * x + y * y > 30) continue;
    const attenuated = light.strength / (1 + 0.24 * (x * x + y * y));
    if (attenuated > strength) {
      strength = attenuated;
      dx = x - y;
    }
  }
  return { x: Math.sign(dx) || -1, warmth: Math.min(1, strength * 1.6) };
}

function detach(effect) {
  const { sp, filter } = effect;
  if (sp && !sp.destroyed && sp.filters?.includes(filter)) {
    const rest = sp.filters.filter((f) => f !== filter);
    sp.filters = rest.length ? rest : null;
  }
  effect.sp = null;
}

const sparkColors = {
  bloom: 0x9efe76,
  sanctuary: 0xffe6ac,
  hearth: 0xff9a5c,
  rain: 0x83ddff,
  arches: 0x92fff4,
};
const layers = [22, 17, 13, 6, 2, 1, 24, 5];

export class FieldLight {
  pool = [];
  contacts = [];
  motes = [];
  next = 0;
  count = 0;
  update(scene, world, assets, now, enabled) {
    if (enabled && now < this.next) return;
    const tier = enabled ? atmosphere() : null;
    const limit = tier?.id === 'cinematic' ? 10 : tier?.id === 'enhanced' ? 5 : 0;
    this.next = now + (tier?.sampleMs ?? 0);
    this.count = 0;
    let shadows = 0,
      motes = 0;
    const p = world.player;
    if (limit && p && !p.isDead) {
      const nearest = [];
      for (const [serial, vis] of scene._mobiles.sprites) {
        const mob = world.mobiles.get(serial);
        if (
          !mob ||
          !vis.container.visible ||
          mob.hidden ||
          mob.isDead ||
          !vis._sprite?.visible ||
          mob._outOfRangeNoColor
        )
          continue;
        const d = serial === p.serial ? -1 : (p.x - mob.x) ** 2 + (p.y - mob.y) ** 2;
        if (d > tier.radius ** 2) continue;
        nearest.push({ mob, vis, d });
      }
      nearest.sort((a, b) => a.d - b.d);
      const weather = scene._weather?.precipitation;
      const cover = world.playerIndoors ? 0 : weather === 2 ? 2 : Number(weather === 0 || weather === 1);
      for (const { mob, vis } of nearest) {
        if (shadows < tier.shadows && vis._shadow?.visible) {
          const contact = (this.contacts[shadows] ??= new Graphics()
            .ellipse(0, 0, 15, 6)
            .fill({ color: 0x120f16, alpha: 0.15 })
            .ellipse(0, 0, 10, 4)
            .fill({ color: 0x100c14, alpha: 0.29 }));
          shadows++;
          if (contact.parent !== vis.container) {
            if (contact.parent?._fieldContact === contact) contact.parent._fieldContact = null;
            vis.container.addChildAt(contact, 0);
            vis.container._fieldContact = contact;
          }
          contact.scale.set(
            vis._mountSprite?.visible ? 1.65 : Math.min(1.7, Math.max(0.7, vis._sprite.width / 42)),
          );
          contact.alpha = cover ? 0.66 : 1;
        }
        if (this.count >= limit || Math.abs(mob.z - p.z) > 12) continue;
        const bearing = lightBearing(mob, world.sun, lightPoints.visibleLights);
        let lit = 0;
        for (const layer of layers) {
          const sp = vis._equipSprites.get(layer),
            item = mob.equipment?.get(layer);
          if (!sp?.visible || !item) continue;
          const reflectivity = specularity(staticEntry(assets.tiledata, item.itemId)?.name);
          this.apply(sp, bearing, cover, reflectivity);
          if (++lit >= (mob === p ? 3 : 2) || this.count >= limit) break;
        }
        if (!lit) this.apply(vis._sprite, bearing, cover, 0.14);
      }
      // Reuse remaining passes on nearby dropped or placed objects. A coat,
      // dagger or glass flask keeps its response when it leaves the hand.
      if (this.count < limit)
        world.forEachItemNear?.(p.x, p.y, p.map ?? world.mapId, 5, (item) => {
          if (this.count >= limit) return false;
          if (item.parent || item.multiId != null || Math.abs(item.z - p.z) > 8) return;
          const sprite = scene._tiles.items.get(item.serial)?.sprite;
          if (
            !sprite?.parent ||
            !sprite.visible ||
            sprite.alpha < 0.7 ||
            sprite.width > 130 ||
            sprite.height > 160
          )
            return;
          const meta = staticEntry(assets.tiledata, item.itemId);
          const response = specularity(meta?.name);
          if (!meta?.layer && response < 0.3) return;
          this.apply(sprite, lightBearing(item, world.sun, lightPoints.visibleLights), cover, response);
        });
      for (const site of livingScene(world).sites) {
        const color = site.phase === 'burning' ? 0xff8238 : sparkColors[site.spell];
        if (!color) continue;
        for (const part of site.parts) {
          if (motes >= limit || Math.abs(part.z - p.z) > 10) continue;
          const sprite = scene._tiles.items.get(part.serial)?.sprite;
          if (!sprite?.visible || !sprite.parent || sprite.alpha < 0.5) continue;
          const g = (this.motes[motes] ??= new Graphics());
          motes++;
          if (!g.parent) scene._worldLayer.addChild(g);
          g.position.set(sprite.x, sprite.y - 16);
          g.zIndex = sprite.zIndex + 1;
          g.visible = true;
          g.clear();
          const t = now / 970 + (part.serial % 49);
          g.ellipse(0, 0, 20, 7).fill({ color, alpha: 0.12 });
          for (let k = 0; k < 6; k++) {
            const a = t + k * 2.4,
              x = 13 * Math.sin(a),
              y = 4 * Math.cos(a) - ((a * 0.45) % 1) * 29;
            g.circle(x, y, 3.8).fill({ color, alpha: 0.14 });
            g.circle(x, y, 1.3).fill({ color, alpha: 0.89 });
          }
        }
      }
    }
    for (let i = this.count; i < this.pool.length; i++) detach(this.pool[i]);
    for (let i = motes; i < this.motes.length; i++) this.motes[i].visible = false;
    for (let i = shadows; i < this.contacts.length; i++) {
      const g = this.contacts[i];
      if (g?.parent) {
        if (g.parent._fieldContact === g) g.parent._fieldContact = null;
        g.removeFromParent();
      }
    }
  }
  apply(sp, bearing, cover, material) {
    const index = this.count++;
    const effect = (this.pool[index] ??= createLight());
    if (effect.sp !== sp) detach(effect);
    effect.sp = sp;
    if (!sp.filters?.includes(effect.filter)) sp.filters = [...(sp.filters || []), effect.filter];
    const v = effect.values;
    v[0] = bearing.x;
    v[1] = bearing.warmth;
    v[2] = cover;
    v[3] = material;
  }
  destroy() {
    for (const entry of this.pool) {
      detach(entry);
      entry.filter.destroy();
    }
    for (const g of [...this.contacts, ...this.motes]) if (!g.destroyed) g.destroy();
    this.pool = [];
    this.contacts = [];
    this.motes = [];
  }
}
