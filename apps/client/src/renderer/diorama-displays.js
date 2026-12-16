// Figurines share the animal's anatomy. Preserve a small table-top footprint
// and cache only a handful of meshes in each terrain worker.
import { drawBestiary } from './diorama-bestiary.js';
import { drawFigures } from './diorama-figures.js';
import { family } from './diorama-species.js';
import { createGeometry, STRIDE } from './diorama-geometry.js';
const displayBodies = new Map([
  ['large glowing beetl', 302],
  ['slime frame', 51],
  ['stone gargoyle', 67],
  ['gargoyle frame', 4],
  ['gargoyle sculpture (', 753],
  ['terathan matriarch', 72],
  ['sea serpent', 150],
  ['reaper', 47],
  ['moloch demon', 785],
  ['elf male', 605],
  ['bullfrog', 81],
  ['horse', 200],
  ['daemon', 9],
  ['solen warrior', 782],
  ['solen queen', 783],
  ['solen worker', 781],
  ['ridgeback', 187],
  ['kirin', 132],
  ['giant beetle', 791],
  ['silver wolf', 225],
  ['efreet', 131],
  ['giant scorpion', 48],
  ['silverback gorilla', 1308],
  ['horde demon', 40],
  ['exodus minion', 757],
  ['lizardman frame', 33],
  ['juggernaut', 768],
  ['gorilla', 29],
  ['lord blackthorn', 400],
  ['exodus overseer', 756],
  ['sand vortex', 790],
  ['terathan warrior', 70],
  ['sphinx', 788],
  ['silver serpent', 92],
  ['devourer of souls', 303],
  ['gore fiend', 305],
  ['impaler', 306],
  ['ettin frame', 2],
  ['ogre frame', 1],
  ['shadow knight', 311],
  ['abyssmal horror', 312],
  ['darknight creeper', 313],
  ['demon knight', 149],
  ['wanderer of the voi', 316],
  ['flesh renderer', 315],
  ['ravager', 314],
  ['hydra', 265],
  ['changeling', 264],
  ['chief paroxysmus', 256],
  ['lady melisande', 258],
  ['monstrous interred', 259],
  ['troll frame', 53],
  ['fire elemental', 15],
  ['knight', 400],
]);
const cache = new Map();
let work;
function carve(body, o) {
  const m = { x: 0, y: 0, z: 0, body, dir: 3, serial: o.id, gear: {}, stride: 0, breath: 0 };
  if (!work) work = createGeometry(4500);
  work.reset();
  const species = family(body);
  if (species === 'person' || species === 'humanoid' || body === 187 || body === 132 || body === 200) {
    if (body === 400) m.gear[6] = { id: 0x1412 };
    drawFigures(work, [m]);
  } else drawBestiary(work, m, true);
  const { data, animated } = work.snapshot(0);
  let width = 0,
    min = Infinity,
    max = -Infinity;
  for (let i = 0; i < data.length; i += STRIDE) {
    width = Math.max(width, Math.abs(data[i]), Math.abs(data[i + 2]));
    min = Math.min(min, data[i + 1]);
    max = Math.max(max, data[i + 1]);
  }
  const full = o.name === 'knight' || o.name === 'gargoyle sculpture (';
  const size = full ? 1.32 : 0.23;
  const k = Math.min(size / Math.max(0.01, width), (full ? 2.36 : 0.35) / Math.max(0.01, max - min));
  for (let i = 0; i < data.length; i += STRIDE) {
    data[i] *= k;
    data[i + 1] = (data[i + 1] - min) * k;
    data[i + 2] *= k;
    if (full || o.name === 'stone gargoyle') {
      const v = data[i + 4] * 0.55 + 0.29;
      data[i + 3] = v;
      data[i + 4] = v * 0.99;
      data[i + 5] = v * 0.92;
      data[i + 6] = 1;
      data[i + 7] = 1;
      data[i + 8] = 4;
    }
  }
  return { data, animated };
}
export function drawDisplayFigure(g, o) {
  const body = displayBodies.get(o.name);
  if (!body) return false;
  const key = o.id + '/' + o.name;
  let part = cache.get(key);
  if (!part) {
    part = carve(body, o);
    if (cache.size >= 20) cache.delete(cache.keys().next().value);
    cache.set(key, part);
  }
  const full = o.name === 'knight' || o.name === 'gargoyle sculpture (';
  const base = full ? 0.31 : 0.042;
  const radius = full ? 0.47 : 0.159;
  g.cone(o.x, o.y, o.z, radius, radius * 0.82, base, 0x86735b, 7, 0.82, full ? 4 : 16);
  g.append(part, o.x, o.y + base, o.z);
  return true;
}
