// The only site-bound exposure is the photographer's own six-second echo.
// Never persist a mobile, item serial, backpack contents or a client image.
const BODIES = new Map([[400,12],[401,13],[605,14],[606,15],[666,666],[667,665]]);
const LAYERS = [20,5,4,3,24,19,13,17,8,14,15,7,23,22,12,10,11,16,18,6,1,2];
const TERRAIN = [
  [/water|sea|ocean/,0x1796,'Tidewater'], [/snow|ice/,0x17bd,'Snowfall'],
  [/sand|desert/,0x245e,'Dunes'], [/lava/,0x12ee,'Embers'],
  [/rock|stone|paving|cobble/,0x04fc,'Stone'], [/mud|dirt|road|path/,0x1b27,'Old road'],
  [/grass|forest|wood|moss/,0x177d,'Meadow'],
];
const scenery = new Set(TERRAIN.map(t => t[1]));
// Printed terrain symbols are decorative. They are never sampled from
// live items, house contents, resources or mobiles.
const ornaments = new Map([
  [0x177d,[0x0c37,0x0d16,0x0c45]], [0x1796,[0x0d06,0x0d08]],
  [0x245e,[0x0d25,0x0fc8,0x0d28]], [0x04fc,[0x1773,0x1366]],
  [0x1b27,[0x1366,0x0d17]], [0x17bd,[0x1771,0x1773]], [0x12ee,[0x19ab,0x1773]],
]);
const TRIM = /[^\p{L}\p{M}\p{N} '-]/gu;

export const PLATE_ID = 0x53474c53;
export const EXPOSURE = 24;
export const DEEDS = Object.freeze({
  strike:'Strike', injury:'Wound', craft:'Craft', victory:'Victory',
  spell:'Magic', practice:'Training', music:'Music',
});
export const nameOf = actor => String(actor?.name ?? '').replace(TRIM,'').trim().slice(0,24) || 'Traveler';
const hue = value => (value | 0) & 0x3fff;

export function portrait(actor, worn, statics) {
  const body = BODIES.get(actor.body);
  if (!body) return null;
  const female = body === 13 || body === 15;
  const layers = new Map();
  for (const item of worn) {
    if (!LAYERS.includes(item.layer) || item.hidden || item.visible === false) continue;
    const plate = Number((female ? item.paperdollFemaleGumpId : item.paperdollMaleGumpId) ?? item.paperdollGumpId);
    const anim = statics?.[item.itemId]?.animId | 0;
    const id = plate || (anim > 0 && anim < 5500 ? anim + (female ? 60000 : 50000) : 0);
    if (Number.isInteger(id) && id > 0 && id < 65536) layers.set(item.layer,[id,hue(item.hue)]);
  }
  return {
    version:1, date:new Date().toISOString().slice(0,10), subject:nameOf(actor),
    plates:[[body,hue(actor.hue)], ...LAYERS.map(layer => layers.get(layer)).filter(Boolean)],
  };
}

// A five-by-five miniature based on the public land layer. Only the terrain
// classes are retained. Even indoors it cannot reveal items or structures.
export function landscape(provider, land, actor) {
  if (!provider?.landAt || !land) return null;
  const tiles = [];
  for (let y=-2; y<=2; y++) for (let x=-2; x<=2; x++) {
    const sample = provider.landAt(actor.map,actor.x+x,actor.y+y);
    const ground = String(land[sample?.tileId]?.name ?? '').toLowerCase();
    tiles.push(TERRAIN.find(([pattern]) => pattern.test(ground))?.[1] || 0);
  }
  if (!tiles.some(Boolean)) return null;
  const main = tiles[12] || tiles.find(Boolean);
  return {version:1, date:new Date().toISOString().slice(0,10),
    subject:TERRAIN.find(row => row[1] === main)[2], tiles:tiles.map(id => id || main)};
}

// Only stock UO instructions. A classic client receives every plate and
// the ordered constellation of steps even without any extension support.
export function develop(photo) {
  if (photo?.version !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(photo.date)) return null;
  const walk = photo.steps;
  const scene = Array.isArray(photo.tiles);
  const title = scene ? 'Landscape' : walk ? 'Echo of the past' : 'Portrait';
  const lines = ['{ page 0 }','{ resizepic 0 0 5054 500 350 }','{ checkertrans 10 10 480 330 }'];
  if (scene) {
    if (photo.tiles.length !== 25 || !photo.tiles.every(t => scenery.has(t))) return null;
    // Painter order by depth, not row index.
    for (let d=0; d<=8; d++) for (let x=0; x<5; x++) {
      const y = d-x;
      if (y<0 || y>4) continue;
      lines.push(`{ tilepic ${110+(x-y)*22} ${64+d*22} ${photo.tiles[y*5+x]} }`);
    }
    for (const i of [6,8,11,13,17,19]) {
      const x = i%5, y = Math.floor(i/5);
      const icons = ornaments.get(photo.tiles[i]);
      lines.push(`{ tilepic ${110+(x-y)*22} ${64+(x+y)*22} ${icons[i%icons.length]} }`);
    }
  } else {
    if (!Array.isArray(photo.plates) || !photo.plates.length || photo.plates.length>LAYERS.length+1) return null;
    for (const layer of photo.plates) {
      if (!Array.isArray(layer) || !Number.isInteger(layer[0]) || layer[0] <= 0 || layer[0] > 65535) return null;
      lines.push(`{ gumppic 42 69 ${layer[0]} hue=${hue(layer[1])} }`);
    }
  }
  const texts = ['Silverglass',title,nameOf({name:photo.subject}),photo.date,
    walk ? 'Six seconds in starlight' : scene ? 'A fragment of the land' : 'A moment held in silver',
    'Close'];
  lines.push('{ text 264 50 53 0 }','{ text 264 85 1153 1 }','{ croppedtext 264 117 208 23 1153 2 }',
    '{ text 264 146 70 3 }','{ text 264 178 1153 4 }','{ button 381 301 4017 4019 1 0 0 }','{ text 418 301 1153 5 }');
  if (walk) {
    if (!Array.isArray(walk) || walk.length !== EXPOSURE+1) return null;
    texts.push('·');
    for (const point of walk) {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(n => Number.isInteger(n) && Math.abs(n)<=7)) return null;
      lines.push(`{ text ${362+(point[0]-point[1])*6} ${239+(point[0]+point[1])*3} 70 6 }`);
    }
    if (photo.scene) {
      const {origin,events}=photo.scene;
      if (!Array.isArray(origin) || origin.length!==4 || !origin.every(Number.isInteger) ||
        !Array.isArray(events) || events.length>12) return null;
      const kinds=new Set();
      for (const mark of events) {
        if (!Array.isArray(mark) || !Object.hasOwn(DEEDS,mark[1]) || !walk[mark[0]]) return null;
        const [x,y]=walk[mark[0]];
        lines.push(`{ text ${362+(x-y)*6} ${239+(x+y)*3} 53 7 }`);
        kinds.add(DEEDS[mark[1]]);
      }
      if (kinds.size) texts[4]=[...kinds].slice(0,2).join(' · ')+(kinds.size>2?' +'+(kinds.size-2):'');
      texts.push('*','Replay on site',`Map ${origin[0]} · ${origin[1]}, ${origin[2]}`);
      lines.push('{ button 24 303 4005 4007 1 0 1 }','{ text 61 303 1153 8 }','{ text 205 303 70 9 }');
    }
  }
  return {definitionId:'server:commands-system-photography:develop-1',gumpId:PLATE_ID,layout:lines.join(' '),texts};
}
