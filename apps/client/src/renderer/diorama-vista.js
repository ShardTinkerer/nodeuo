import { bus } from '../core/event-bus.js';
import { staticEntry, landEntry, isNoDrawStatic } from '../shared/tiledata.js';
import {
  FLAG_WALL,
  FLAG_ROOF,
  FLAG_WINDOW,
  FLAG_SURFACE,
  FLAG_WET,
  FLAG_IMPASSABLE,
  FLAG_NOSHOOT,
  FLAG_BRIDGE,
} from '../shared/tiledata-flags.js';
import { classify, noise } from './diorama-ground.js';
import { head } from './diorama-shaders.js';

// Every page is immutable in facet space. No live items, houses or mobiles
// are requested or sampled outside the normal scene. Moving four tiles can
// rebuild the local scene without touching most of the horizon.
const STRIDE = 10;
const WATER = 1,
  CANOPY = 2,
  WINDOW = 3,
  MASONRY = 4,
  SLATE = 5;
const PAGE_TRIANGLES = 920;
const pageKey = (x, z) => x * 65536 + z;
export function vistaProfile(pixels) {
  return pixels < 1400 ? 0 : pixels < 1800 ? 44 : pixels < 2400 ? 64 : 80;
}

// The cached colour encodes the unlit material. The fragment shader supplies
// weather, night and mist, so time changes never invalidate a page.
function silhouette(row, id) {
  const name = row.name?.trim().toLowerCase() || '',
    h = row.height || 0,
    f = row.flags | 0;
  if (f & FLAG_WET || /^(water|river|sea)$/.test(name)) return [WATER, 0x23626b, 0];
  if (/tree|cypress|palm/.test(name) && !/leaves|needles|stump|fallen|dead|burnt/.test(name))
    return [CANOPY, /pine|cedar|cypress|fir tree/.test(name) ? 0x324d3b : 0x556139, h];
  if (f & FLAG_ROOF || /roof|shingles/.test(name))
    return [
      SLATE,
      /slate|stone/.test(name) ? 0x66696a : /thatch/.test(name) ? 0x927438 : 0x95513a,
      Math.max(1, h),
    ];
  // Passable lintels and walkable wall/bridge tiles are horizontal. They
  // must never become solid towers on the other side of a river.
  if ((f & FLAG_SURFACE || /planks?|boards|bridge|paver|floor|deck/.test(name)) && h <= 3)
    return [0, /wood|plank|board|deck/.test(name) ? 0x875f38 : 0xa59981, h];
  if (
    f & FLAG_SURFACE &&
    f & FLAG_BRIDGE &&
    h <= 10 &&
    /stairs|step|^stone$|^wood$|marble|sandstone/.test(name)
  )
    return [MASONRY, /wood/.test(name) ? 0x84633e : 0xa59c8d, h === 10 ? h / 2 : h];
  if (f & FLAG_WALL && !(f & (FLAG_IMPASSABLE | FLAG_NOSHOOT)) && [0x88, 0x89, 0x171, 0x172].includes(id))
    return [MASONRY, 0x908679, h, Math.max(0, h - 4)];
  // The colonnade in Yew and several castle walls rest on one or two
  // three-step parapet courses. Omitting these makes the columns float.
  if (f & FLAG_WALL && h > 0 && h < 4 && /(?:stone |brick |sandstone )?(?:wall|arch|parapet)$/.test(name))
    return [MASONRY, 0x908679, h];
  if (
    h < 4 ||
    !(f & (FLAG_WINDOW | FLAG_WALL) || /wall|battlement|turret|chimney|pillar|foundation/.test(name)) ||
    /painting|tapestry|lamp|sconce|carpet|hanging|archway|sign|torch|banner/.test(name)
  )
    return null;
  return [
    f & FLAG_WINDOW || /window/.test(name) ? WINDOW : MASONRY,
    /wood|timber|logs/.test(name)
      ? 0x785337
      : /sandstone|stucco|plaster/.test(name)
        ? 0xc7ab75
        : /brick/.test(name)
          ? 0x975a42
          : 0x908679,
    h,
  ];
}

export function vistaPage(assets, map, cx, cz, palette = new Map()) {
  const data = new Uint8Array(PAGE_TRIANGLES * 3 * STRIDE);
  const pos = new Uint16Array(data.buffer);
  const slopes = new Uint8Array(81);
  function gradient(x, z) {
    const u = x - left + 0.5,
      v = z - top + 0.5,
      k = u * 9 + v;
    if (!slopes[k]) {
      const sample = (i, j) =>
        (i >= 0 && i < 9 && j >= 0 && j < 9 ? samples[i * 9 + j] : assets.landAt(left + i, top + j, map))
          ?.z ?? samples[k].z;
      const a = sample(u - 1, v) - sample(u + 1, v),
        b = sample(u, v - 1) - sample(u, v + 1);
      slopes[k] = 1 + Math.round(98 / Math.sqrt(196 + a * a + b * b));
    }
    return slopes[k] - 1;
  }
  let length = 0,
    trees = 0,
    buildings = 0,
    water = 0;
  function vertex(x, y, z, c, k, light) {
    const i = length;
    // 1/8-tile X/Z modulo 8192, 1/8 of an elevation step Y. The shader
    // unwraps using the local camera origin, also on oversized facets.
    pos[i >> 1] = Math.round(x * 8) + 32;
    pos[(i >> 1) + 1] = Math.round(y * 56) + 2048;
    pos[(i >> 1) + 2] = Math.round(z * 8) + 32;
    data[i + 6] = Math.min(255, (c >> 16) * light);
    data[i + 7] = Math.min(255, ((c >> 8) & 255) * light);
    data[i + 8] = Math.min(255, (c & 255) * light);
    // Three spare material bits carry the gradient across a triangle.
    // UO corner heights often turn one cliff into alternating grass
    // and sand wedges. This joins the rock strata at their shared edge.
    data[i + 9] = k >= 16 ? 8 * (k - 15) + gradient(x, z) : k;
    length += STRIDE;
  }
  function triangle(a, b, c, col, kind, l = 1) {
    vertex(a[0], a[1], a[2], col, kind, l);
    vertex(b[0], b[1], b[2], col, kind, l);
    vertex(c[0], c[1], c[2], col, kind, l);
  }
  function quad(a, b, c, d, col, kind, l = 1) {
    triangle(a, b, c, col, kind, l);
    triangle(a, c, d, col, kind, l);
  }
  const left = cx * 8,
    top = cz * 8;
  const samples = new Array(81);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 9; j++) samples[i * 9 + j] = assets.landAt(left + i, top + j, map);
  const land = (t) => {
    const key = -t.id - 1;
    if (!palette.has(key))
      palette.set(key, classify({ known: true, id: t.id, ...landEntry(assets.tiledata, t.id) }));
    return palette.get(key);
  };
  // Flat ocean and grassland can be reduced exactly. Never simplify
  // a shore, ridge or change of material into a long stretched triangle.
  const covered = new Uint8Array(64);
  function flat(i, j, side, h, material) {
    for (let u = 0; u <= side; u++)
      for (let v = 0; v <= side; v++) {
        const q = samples[(i + u) * 9 + j + v];
        if (q?.z !== h || (u < side && v < side && land(q)[1] !== material)) return false;
      }
    return true;
  }
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      if (covered[i * 8 + j]) continue;
      const idx = i * 9 + j,
        a = samples[idx],
        b = samples[idx + 9],
        c = samples[idx + 10],
        d = samples[idx + 1];
      if (!a || !b || !c || !d) continue;
      const [col, mat] = land(a),
        x = left + i - 0.5,
        z = top + j - 0.5;
      const pool = mat === 2,
        kind = pool ? WATER : mat + 16;
      if (i % 2 === 0 && j % 2 === 0) {
        const size =
          i % 4 === 0 && j % 4 === 0 && flat(i, j, 4, a.z, mat) ? 4 : flat(i, j, 2, a.z, mat) ? 2 : 0;
        if (size) {
          if (pool) water += size * size;
          const h = a.z / 7;
          quad([x, h, z], [x + size, h, z], [x + size, h, z + size], [x, h, z + size], col, kind);
          for (let u = i; u < i + size; u++) for (let v = j; v < j + size; v++) covered[u * 8 + v] = 1;
          continue;
        }
      }
      if (pool) water++;
      const p = [x, a.z / 7, z],
        q = [x + 1, (pool ? a : b).z / 7, z],
        r = [x + 1, (pool ? a : c).z / 7, z + 1],
        s = [x, (pool ? a : d).z / 7, z + 1];
      if (Math.abs(a.z - c.z) <= Math.abs(b.z - d.z)) quad(p, q, r, s, col, kind);
      else quad(q, r, s, p, col, kind);
    }
  const landBytes = length;
  if (!length) return null;
  const forest = new Set(),
    roofs = new Map(),
    walls = new Set();
  const items = assets.staticsAt(cx, cz, map) ?? [];
  const course = (i, j, z) => (i * 16 + j) * 1024 + z;
  for (const item of items) {
    const id = item.id;
    if (!palette.has(id)) {
      const row = staticEntry(assets.tiledata, id);
      palette.set(id, row && !isNoDrawStatic(assets.tiledata, id) ? silhouette(row, id) : null);
    }
    const model = palette.get(id);
    if (!model) continue;
    if (model[0] === SLATE) {
      const key = item.x * 8 + item.y;
      if ((roofs.get(key)?.z ?? -Infinity) < item.z) roofs.set(key, item);
    } else if (model[0] === MASONRY || model[0] === WINDOW) walls.add(course(item.x, item.y, item.z));
  }
  for (const item of items) {
    const model = palette.get(item.id);
    if (!model || length > data.byteLength - 48 * 3 * STRIDE) continue;
    const [kind, col, h] = model;
    const x = left + item.x,
      z = top + item.y,
      y = item.z / 7;
    const key = item.x * 8 + item.y,
      n = noise(x, z);
    if (kind === CANOPY) {
      if (forest.has(key)) continue;
      forest.add(key);
      trees++;
      const pine = col === 0x324d3b;
      const crown = y + (pine ? 1.84 : 2.55) + 1.55 * n,
        radius = pine ? 1.26 : 1.04 + n * 0.34;
      // Real stems and branches carry a scatter of small leaf clusters.
      // Encode projected offset and size in the otherwise unused RGB.
      const bark = 0x59452e;
      quad([x - 0.17, y, z], [x + 0.17, y, z], [x + 0.1, crown, z], [x - 0.1, crown, z], bark, 0);
      quad([x, y, z - 0.17], [x, y, z + 0.17], [x, crown, z + 0.1], [x, crown, z - 0.1], bark, 0);
      for (let j = 0; j < 10; j++) {
        const angle = j * 2.3999 + n * 5;
        const spread = pine ? radius * (0.61 - j * 0.062) : radius * (1.09 - j * 0.109);
        const u = x + spread * Math.cos(angle),
          v = z + spread * Math.sin(angle);
        const height = crown + (pine ? j * 0.291 : j * 0.192 - 0.45 + 0.19 * Math.cos(angle * 2));
        if (!pine && j < 5)
          triangle(
            [x, y + 1, z],
            [u, height, v],
            [x + 0.12 * Math.sin(angle), y + 1.47, z - 0.12 * Math.cos(angle)],
            bark,
            0,
          );
        const size = pine ? 1.042 - j * 0.044 : radius * (0.74 + 0.11 * Math.cos(angle));
        const bit = Math.round(size * 88) + (pine ? 128 : 0);
        for (const offset of [0, 0xff0000, 0xffff00, 0xffff00, 0x00ff00, 0])
          vertex(u, height, v, bit + offset, kind, 1);
      }
    } else {
      const wall = kind === MASONRY || kind === WINDOW;
      const high = y + h / 7,
        depth = 0.5;
      const lo = kind === SLATE ? Math.min(high - 0.12, y) : y + (model[3] || 0) / 7;
      const a = [x - depth, high, z - 0.5],
        b = [x + depth, high, z - 0.5],
        c = [x + depth, high, z + 0.5],
        d = [x - depth, high, z + 0.5];
      if (kind === SLATE) {
        // Keep only the upper skin of overlapping roof sections.
        if (roofs.get(key) !== item) continue;
      }
      if (kind === WATER) water++;
      if (wall || kind === SLATE) buildings++;
      if (!wall || !walls.has(course(item.x, item.y, item.z + h)))
        quad(a, b, c, d, col, wall ? MASONRY : kind, 0.94 + n * 0.09);
      if (wall || kind === SLATE) {
        const edge = (u, v, l, dx, dz) => {
          const i = item.x + dx,
            j = item.y + dz;
          if (
            wall
              ? walls.has(course(i, j, item.z))
              : i >= 0 && i < 8 && j >= 0 && j < 8 && roofs.get(i * 8 + j)?.z === item.z
          )
            return;
          quad(u, v, [v[0], lo, v[2]], [u[0], lo, u[2]], col, kind, l);
        };
        edge(a, b, 1, 0, -1);
        edge(b, c, 0.69, 1, 0);
        edge(c, d, 0.71, 0, 1);
        edge(d, a, 1.04, -1, 0);
      }
    }
  }
  return { data: data.slice(0, length), landBytes, trees, buildings, water };
}

function vicinity(origin, range) {
  const x = Math.round(origin.ox / 8),
    z = Math.round(origin.oz / 8);
  return { x, z, range, map: origin.map };
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

// Work is deliberately queued by columns. The asset manager coalesces
// adjacent byte ranges, including the shared corner samples on two sides.
export async function surveyVista(assets, centre, cache, stale) {
  const { x, z, map, range } = centre,
    r = Math.ceil(range / 8) + 1;
  const wanted = new Map(),
    palette = new Map(),
    columns = new Map();
  for (let cx = Math.max(0, x - r); cx < x + r; cx++)
    for (let cz = Math.max(0, z - r); cz < z + r; cz++) {
      const dx = Math.abs(cx + 0.5 - x),
        dz = Math.abs(cz + 0.5 - z);
      if (Math.max(dx, dz) < 1.9 || Math.hypot(dx, dz) > range / 8 + 1.57) continue;
      const k = pageKey(cx, cz);
      wanted.set(k, { k, cx, cz, d: dx * dx + dz * dz });
      if (cache.has(k)) continue;
      if (!columns.has(cx)) columns.set(cx, []);
      columns.get(cx).push(cz);
    }
  for (const key of cache.keys()) if (!wanted.has(key)) cache.delete(key);
  let when = performance.now();
  for (const [cx, rows] of columns) {
    if (stale()) return null;
    const jobs = [];
    for (const cz of rows) {
      if (!assets.staticsAt(cx, cz, map)) jobs.push(assets.fetchStatics?.(cx, cz, map));
    }
    for (let i = cx; i <= cx + 1; i++)
      for (let j = rows[0]; j <= rows.at(-1) + 1; j++) {
        if (!assets.landAt(i * 8, j * 8, map)) jobs.push(assets.fetchBlock?.(i, j, map));
      }
    if (jobs.length) await Promise.allSettled(jobs);
    for (const cz of rows) {
      if (stale()) return null;
      const p = vistaPage(assets, map, cx, cz, palette);
      if (p) cache.set(pageKey(cx, cz), p);
      if (performance.now() - when > 2.25) {
        await wait();
        when = performance.now();
      }
    }
  }
  if (stale()) return null;
  const pages = [...wanted.values()]
    .sort((a, b) => a.d - b.d)
    .map(({ k }) => cache.get(k))
    .filter(Boolean);
  if (!pages.length) return null;
  // Always retain the entire coast and terrain. Crowded cities sacrifice
  // the farthest skyline first. A 3.6 MB upload ceiling applies even at 4K.
  const ceiling = (range <= 44 ? 29000 : range <= 64 ? 65000 : 120000) * 3 * STRIDE;
  const size = pages.reduce((total, p) => total + p.data.byteLength, 0);
  const bytes = new Uint8Array(Math.min(size, ceiling));
  let i = 0,
    trees = 0,
    buildings = 0,
    water = 0;
  for (const p of pages) {
    bytes.set(p.data.subarray(0, p.landBytes), i);
    i += p.landBytes;
    water += p.water;
  }
  for (const p of pages) {
    if (i + p.data.byteLength - p.landBytes > bytes.length) break;
    bytes.set(p.data.subarray(p.landBytes), i);
    i += p.data.byteLength - p.landBytes;
    trees += p.trees;
    buildings += p.buildings;
  }
  return { bytes: bytes.subarray(0, i), trees, buildings, water, pages: pages.length, cpuBytes: size };
}

const vertex =
  head +
  `
layout(location=0) in vec3 position;
layout(location=1) in vec4 coat;
out vec3 local;
out vec2 leaf;
out float slope;
flat out vec4 paint;
void main(){
 local=(position-vec3(32.,2048.,32.))/vec3(8.,56.,8.)-anchor;
 local.xz-=round(local.xz/8192.)*8192.;
 leaf=vec2(0.);
 if(coat.a==2.){
   leaf=coat.rg/127.5-1.;
   float scale=mod(coat.b,128.)/88.;
   local+=scale*(basis[0]*leaf.x+basis[1]*leaf.y*(coat.b>127.?.82:1.));
 }
 gl_Position=project(local);
 paint=vec4(coat.rgb/255.,coat.a);
 slope=1.;
 if(coat.a>=8.){
   paint.a=floor(coat.a/8.)+15.;
   slope=mod(coat.a,8.)/7.;
 }
}`;
const fragment =
  head +
  `
in vec3 local;
in vec2 leaf;
in float slope;
flat in vec4 paint;
out vec4 colour;
void main(){
 if(max(abs(local.x),abs(local.z))<25.499)discard;
 vec3 rel=local-eye;
 float d=length(rel);
 if(d>vistaRange)discard;
 vec3 p=local+anchor;
 vec3 base=paint.rgb;
 float grit=noise2(p.xz*1.6+p.y*.83);
 float w=.72+.18*grit;
 if(paint.a==2.){
   vec2 folded=leaf+vec2(.293*leaf.y,-.121*leaf.x);
   float leaves=.37*noise2(folded*6.)+.36*noise2(folded*19.)+.27*noise2(folded*37.);
   if(dot(leaf,leaf)>.047+1.56*leaves||leaves<.286)discard;
   base=paint.b>.5?vec3(.152,.272,.17):vec3(.307,.362,.143);
   w=(.32+leaves*1.17)*(.81+.43*leaf.y);
 }
 if(paint.a>=3.){
   vec3 norm=normalize(cross(dFdx(local),dFdy(local)));
   if(norm.y<0.)norm=-norm;
   vec3 n=abs(norm);
   vec2 raw=n.y>.65?p.xz:vec2(n.x>n.z?p.z:p.x,-p.y);
   vec2 uv=raw;
   float coast=noise2(raw*.68+vec2(.51,7.));
   float wear=.48*coast+.31*noise2(raw*3.1)+.21*noise2(raw*11.);
   int mat=int(paint.a)-16;
   float layer=0.;
   if(mat==4||paint.a==3.||paint.a==4.){layer=2.;uv*=.46;}
   if(mat==6||paint.a==5.){layer=4.;uv*=vec2(.42,.38);}
   if(mat==11){layer=5.;uv*=vec2(.45,.475);}
   if(mat==12){layer=6.;uv=uv*.39+vec2(coast,wear)*.053;}
   if(mat==21){layer=7.;uv=uv*.33+vec2(wear,coast)*.084;}
   if(mat==14||mat==23){layer=8.;uv=uv*.38+vec2(wear,coast)*.036;}
   if(mat==22){layer=9.;uv=uv*.35+vec2(coast,wear)*.023;}
   if(layer>0.){
     vec4 tex=texture(sheets,vec3(uv,layer));
     base*=.128+1.142*tex.r;
     base*=vec3(1.+.42*(tex.b-.5),1.+.38*(1.-tex.a),1.-.53*(tex.b-.5));
   }
   w=(.736+.45*max(0.,dot(norm,sun)))*(.853+.216*wear+.223*grit);
   float damp=1.-smoothstep(.20,.62,wear);
   if(mat==12)base=mix(base,vec3(.281,.205,.132)*(.63+grit*.55),smoothstep(.48,.93,damp)*.8);
   if(mat==22)w*=1.24;
   if((mat==12||mat==14||mat==22)&&slope<.94)base=exposedRock(base,p,slope,wear);
   if(paint.a==4.)base*=mix(vec3(.64,.74,.57),vec3(1.09,1.05,.95),smoothstep(.21,.5,wear));
 }
 vec3 ambient=mix(vec3(.97,.94,.87),vec3(.56,.62,.68),climate.z);
 ambient=mix(ambient,vec3(1.,.61,.39),climate.w);
 vec3 result=base*w*(mix(ambient,vec3(.157,.254,.369),night)+bolt);
 if(paint.a==1.)result=distantWater(p,rel/d);
 if(paint.a==3.){
   vec2 panel=abs(fract(vec2(p.x+p.z+.5,p.y*.35))-.5);
   float light=(1.-smoothstep(.14,.26,panel.x))*(1.-smoothstep(.16,.27,panel.y));
   result+=light*vec3(.86,.43,.139)*night;
 }
 float fog=distanceFog(d);
 float veil=climate.z*(1.-smoothstep(-2.,4.,rel.y+grit));
 fog+=veil*(1.-fog)*.86;
 result=mix(result,mistColour(),fog);
 vec2 q=gl_FragCoord.xy/lens.w;
 result*=1.-.265*pow(clamp(length(q-vec2(lens.y/lens.x,.99)*.5),0.,1.),2.);
 colour=vec4(grade(result),1.);
}`;

export function createVista(gl, { program, own, stats, signal }, source) {
  if (!source?.assets) return;
  const { assets, changed } = source;
  const cache = new Map();
  let scene,
    request,
    resident,
    pass,
    vao,
    buffer,
    count = 0,
    facet,
    failed = false;
  function reset() {
    request = resident = null;
    cache.clear();
    count = 0;
    stats.vistaRadius = stats.vistaTriangles = stats.vistaBytes = stats.vistaPages = 0;
    stats.vistaTrees = stats.vistaBuildings = stats.vistaWater = 0;
    stats.vistaCacheBytes = 0;
    if (buffer && !signal.aborted) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, 0, gl.STATIC_DRAW);
    }
  }
  const invalidate = bus.on('chunk:invalidate', (event) => {
    if (event?.facet != null && event.facet !== facet) return;
    reset();
    changed();
  });
  signal.addEventListener(
    'abort',
    () => {
      invalidate();
      reset();
    },
    { once: true },
  );
  async function load(target) {
    request = target;
    const stale = () => request !== target || signal.aborted;
    try {
      // Do not block a draw waiting for terrain, even when it is on disk.
      await wait();
      if (stale()) return;
      const bundle = await surveyVista(assets, target, cache, stale);
      if (!bundle || stale()) return;
      const { bytes, pages, trees, buildings, water, cpuBytes } = bundle;
      if (!pass) pass = program(vertex, fragment);
      if (!vao) {
        vao = own(gl.createVertexArray(), gl.deleteVertexArray);
        buffer = own(gl.createBuffer(), gl.deleteBuffer);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, false, STRIDE, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, STRIDE, 6);
        gl.bindVertexArray(null);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
      stats.uploadBytes += bytes.byteLength;
      count = bytes.byteLength / STRIDE;
      stats.vistaTriangles = count / 3;
      stats.vistaBytes = bytes.byteLength;
      stats.vistaCacheBytes = cpuBytes;
      stats.vistaPages = pages;
      stats.vistaTrees = trees;
      stats.vistaBuildings = buildings;
      stats.vistaWater = water;
      resident = target;
      changed();
    } catch (error) {
      if (!stale()) {
        if (!pass) failed = true;
        reset();
        console.warn('[3D] Horizon unavailable', error);
      }
    }
  }
  return {
    scene(model) {
      scene = model;
      if (!model || model.map !== facet || model.underground) reset();
      facet = model?.map;
    },
    frame(view, pixels) {
      stats.vistaRadius = 0;
      const range = vistaProfile(pixels);
      if (!range || view.horizon === false) {
        if (request) reset();
        return 0;
      }
      if (failed || !view.first || !scene || scene.half !== 25 || scene.underground || view.flight?.lift)
        return 0;
      if (
        request?.range !== range ||
        request.x !== Math.round(scene.ox / 8) ||
        request.z !== Math.round(scene.oz / 8)
      )
        void load(vicinity(scene, range));
      if (!resident || Math.max(Math.abs(resident.x * 8 - scene.ox), Math.abs(resident.z * 8 - scene.oz)) > 8)
        return 0;
      stats.vistaRadius = resident.range;
      return resident.range;
    },
    draw(usePass) {
      usePass(pass);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      stats.draws++;
      stats.triangles += count / 3;
    },
  };
}
