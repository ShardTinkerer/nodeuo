// Reproducible, offline WebGL poses, independent of server population.
// node apps/client/scripts/diorama-creatures-gallery.mjs [hunt crypt ...]
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { family } from '../src/renderer/diorama-species.js';
import { outfits } from './diorama-wardrobe-poses.mjs';
import { riders } from './diorama-rider-poses.mjs';
import { fauna } from './diorama-fauna-poses.mjs';

const atelier = process.argv.includes('--wardrobe');
const stable = process.argv.includes('--riders');
const wild = process.argv.includes('--fauna');
const magic = process.argv.includes('--schools');
const output = fileURLToPath(
  new URL(
    magic
      ? '../../../artifacts/diorama/schools/'
      : wild
        ? '../../../artifacts/diorama/fauna/'
        : stable
          ? '../../../artifacts/diorama/riders/'
          : atelier
            ? '../../../artifacts/diorama/wardrobe/'
            : '../../../artifacts/diorama/creatures/',
    import.meta.url,
  ),
);
await fs.mkdir(output, { recursive: true });
const defs = JSON.parse(
  await fs.readFile(new URL('../../scripts/src/data/config/monsters.json', import.meta.url), 'utf8'),
);
const records = defs.map(({ definitionId, bodyId, name }) => ({
  definitionId,
  bodyId,
  family: family(bodyId, name) ?? 'unknown',
}));
const groups = new Set(records.map((r) => r.family));
const summary = {
  definitions: records.length,
  bodies: new Set(records.map((r) => r.bodyId)).size,
  families: groups.size,
  unassigned: records.filter((r) => r.family === 'unknown').length,
};
await fs.writeFile(output + 'coverage.json', JSON.stringify({ summary, records }, null, 2) + '\n');
console.log(summary);
const scenes = {
  wyrm: {
    camera: [1.29, 4.84, 0.063],
    actors: [[197, -0.51, 0.09, 3, 'attack']],
    land: 'stone',
    sunset: 0.704,
    night: 0.191,
    haze: 0.427,
    stock: [
      [0x19ab, 0, 'fire', -2.91, 1.715],
      [0x19ab, 0, 'fire', 2.591, 1.671],
    ],
  },
  sanctuary: {
    camera: [2.186, 3.456, -0.386],
    land: 'stone',
    night: 0.534,
    haze: 0.217,
    actors: [[26, 0, -1.364, 4]],
    stock: [
      ...[0xfe7, 0xfe8, 0xfeb, 0xfe6, 0xfea, 0xfee, 0xfe9, 0xfec, 0xfed].map((id, i) => [
        id,
        0,
        'pentagram',
        (i % 3) - 1,
        Math.floor(i / 3) - 1,
      ]),
      [4, 0, 'ankh', -1.947, -0.917],
      [4, 0, 'ankh', 1.947, -0.917],
      [0x2206, 0, 'crystal', -2, 0.099, 0x539ea1],
      [0x220c, 0, 'crystal', 2, 0.099, 0x539ea1],
      [0x19ab, 0, 'fire', -1.46, 1.203],
      [0x19ab, 0, 'fire', 1.46, 1.203],
    ],
  },
  armoire: {
    camera: [1.36, 1.31, -0.818],
    land: 'wooden floor',
    actors: [],
    sunset: 0.327,
    stock: [
      [7028, 2, 'kite shield', -1.153, -0.304, 0x346353],
      [5138, 6, 'plate helm', -0.343, -0.369],
      [5141, 13, 'platemail', 0.429, -0.307],
      [5899, 3, 'boots', 1.227, -0.46],
      [5140, 7, 'platemail gloves', -0.936, 0.375],
      [5137, 4, 'platemail legs', -0.31, 0.389],
      [7026, 2, 'bronze shield', 0.48, 0.411],
      [4234, 8, 'ring', 0.965, 0.297],
    ],
  },
  vestments: {
    camera: [1.29, 1.31, -0.761],
    land: 'stone',
    actors: [],
    sunset: 0.233,
    stock: [
      [5912, 6, "wizard's hat", -0.778, -0.317, 0x3e4174],
      [3568, 2, 'black staff', -1.388, -0.211, 0x37291b],
      [7939, 22, 'robe', 0.054, -0.371, 0x523c68],
      [5397, 20, 'cloak', 1.097, -0.401, 0x7d3039],
      [4230, 14, 'bracelet', -0.881, 0.347],
      [11118, 6, 'circlet', -0.368, 0.388],
      [4246, 9, 'talisman', 0.125, 0.337],
      [3643, 1, 'spellbook', 0.606, 0.326],
      [4231, 18, 'earrings', 1.105, 0.304],
    ],
  },
  hunt: {
    camera: [1.279, 3.141, -0.178],
    actors: [
      [25, -1.69, -0.343, 3],
      [23, -0.398, 0.135, 4, 'attack'],
      [34, 1.48, -0.197, 5],
      [99, 0.68, -1.52, 4],
    ],
    sunset: 0.53,
    haze: 0.372,
  },
  frost: {
    camera: [1.384, 3.682, -0.137],
    actors: [
      [34, -1.793, -0.144, 3],
      [213, 0.391, -0.085, 5, 'attack'],
      [64, 1.736, 0.23, 5],
    ],
    land: 'snow',
    haze: 0.374,
  },
  herd: {
    camera: [1.513, 4.186, -0.174],
    actors: [
      [216, -2.16, -0.61, 3],
      [232, -0.41, 0.139, 3],
      [207, 1.373, 0.679, 5],
      [209, 2.369, -0.351, 5],
      [208, 0.713, 1.13, 5],
    ],
    sunset: 0.311,
  },
  timber: {
    camera: [1.227, 3.733, -0.03],
    actors: [
      [237, -1.529, -0.111, 3],
      [234, -0.316, 0.101, 3],
      [290, 1.696, 0.221, 5],
      [205, -0.878, 1.372, 3],
    ],
    sunset: 0.657,
    haze: 0.446,
  },
  vermin: {
    camera: [0.56, 1.817, -0.162],
    actors: [
      [215, -0.512, 0.021, 3, 'attack'],
      [238, 0.491, 0.553, 5],
      [238, 0.11, 0.853, 6],
      [215, 0.842, -0.311, 5],
    ],
    land: 'dirt',
    sunset: 0.371,
  },
  crawler: {
    camera: [1.339, 3.998, -0.183],
    actors: [
      [28, -2.371, -0.321, 3],
      [48, -0.149, 0.462, 3, 'attack'],
      [20, 2.016, 0.005, 5],
    ],
    land: 'stone',
    night: 0.318,
  },
  brood: {
    camera: [1.391, 4.066, -0.092],
    actors: [
      [11, -2.012, -0.124, 3],
      [72, -0.06, 0.023, 4, 'attack'],
      [717, 2.32, 0.314, 5],
    ],
    land: 'stone',
    night: 0.264,
    haze: 0.489,
  },
  beetles: {
    camera: [0.941, 3.64, -0.109],
    actors: [
      [781, -1.628, -0.127, 3],
      [244, 0.09, 0.442, 4],
      [806, 1.673, -0.17, 5],
    ],
    land: 'sand',
    sunset: 0.425,
  },
  crypt: {
    camera: [1.395, 3.471, -0.034],
    actors: [
      [3, -1.741, -0.226, 3],
      [24, -0.519, 0.415, 4, 'cast'],
      [154, 0.574, -0.084, 4],
      [26, 1.744, -0.41, 5],
    ],
    land: 'stone',
    night: 0.468,
    haze: 0.387,
  },
  gaze: {
    camera: [1.077, 2.324, 0.068],
    actors: [
      [22, 0, 0.094, 4],
      [778, -1.432, -0.434, 3],
      [778, 1.493, -0.507, 5],
    ],
    night: 0.348,
    haze: 0.481,
  },
  primordials: {
    camera: [1.507, 4.645, -0.025],
    actors: [
      [77, -2.762, -0.133, 3],
      [265, 0.101, 0.336, 4, 'attack'],
      [301, 2.651, -0.184, 5],
    ],
    night: 0.29,
    haze: 0.446,
  },
  aviary: {
    camera: [1.381, 4.246, 0.031],
    actors: [
      [5, -2.013, -0.185, 3],
      [832, 0.012, 0, 3],
      [317, 2.466, 0.057, 5],
      [208, 1.416, 0.629, 5],
      [95, -1.212, 0.773, 3],
    ],
    night: 0.176,
    sunset: 0.763,
  },
  dungeon: {
    camera: [1.349, 3.43, -0.032],
    actors: [
      [42, -1.86, 0.043, 3],
      [263, -0.462, 0.151, 4, 'attack'],
      [35, 1.091, -0.127, 4],
      [723, 1.85, 0.739, 5],
    ],
    land: 'stone',
    sunset: 0.218,
  },
  guardians: {
    camera: [1.354, 3.8, -0.02],
    actors: [
      [752, -1.635, 0.112, 3],
      [2, 0.147, 0.147, 4],
      [4, 2.079, -0.34, 5],
    ],
    land: 'stone',
    haze: 0.384,
  },
  mire: {
    camera: [1.318, 3.24, -0.221],
    actors: [
      [80, -1.855, 0.029, 3],
      [202, -0.264, 0.031, 3, 'attack'],
      [51, 1.624, 0.16, 5],
      [82, 0.914, 0.812, 5],
    ],
    land: 'swamp',
    haze: 0.35,
  },
};
const schools = Object.fromEntries(
  Object.entries({
    magery: 4,
    necromancy: 101,
    chivalry: 202,
    mysticism: 679,
    spellweaving: 601,
    mosaic: 0,
  }).map(([key, spell]) => [
    key,
    {
      spell,
      actors: [
        [
          spell === 101 ? 50 : 400,
          0,
          0,
          4,
          'cast',
          spell === 101
            ? {}
            : {
                22: { id: 0x1f03, color: 0x38456f, name: 'robe' },
                6: { id: 0x1718, color: 0x354069, name: "wizard's hat" },
              },
        ],
      ],
      camera: [2.26, 3.15, -0.371],
      land: 'stone',
      night: 0.673,
      haze: 0.277,
    },
  ]),
);
const choices = magic ? schools : wild ? fauna : stable ? riders : atelier ? outfits : scenes;
const names = process.argv
  .slice(2)
  .filter((s) => !['--wardrobe', '--riders', '--fauna', '--schools'].includes(s));
for (const key of names) if (!Object.hasOwn(choices, key)) throw Error('Unknown view ' + key);
const browser = await chromium.launch({ channel: process.env.DIORAMA_BROWSER || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname;
    if (url.origin !== 'http://preview.local') return route.abort();
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<style>*{margin:0}canvas{width:100%;height:100vh;display:block}</style><canvas></canvas>',
      });
    if (/^\/src\/[\w/-]+\.(?:js|json)$/.test(path))
      return route.fulfill({
        contentType: path.endsWith('.json') ? 'application/json' : 'application/javascript',
        path: fileURLToPath(new URL('..' + path, import.meta.url)),
      });
    return route.abort();
  });
  await page.goto('http://preview.local/');
  await page.evaluate(async () => {
    const { mountMesh } = await import('/src/renderer/diorama-gl.js');
    const { createGeometry } = await import('/src/renderer/diorama-geometry.js');
    const { drawFigures, drawLife } = await import('/src/renderer/diorama-life.js');
    const { sampleFigure, drawHorseView } = await import('/src/renderer/diorama-figures.js');
    const { drawGesture, drawHeld } = await import('/src/renderer/diorama-gesture.js');
    const { drawTerrain, contactField, terrainField } = await import('/src/renderer/diorama-ground.js');
    const { family } = await import('/src/renderer/diorama-species.js');
    const { createDioramaEffects } = await import('/src/renderer/diorama-effects.js');
    const { EventBus } = await import('/src/core/event-bus.js');
    const gl = mountMesh(document.querySelector('canvas'));
    let groundName;
    window.show = ({
      actors,
      camera,
      stock,
      hands,
      saddle,
      land = 'grass',
      sunset = 0,
      night = 0.097,
      haze = 0.286,
      spell,
    }) => {
      let items = 0;
      if (stock || land !== groundName) {
        groundName = stock ? undefined : land;
        const mock = {
          ox: 1349,
          oz: 1717,
          height: 0,
          half: 16,
          people: [],
          houses: [],
          ground: [],
          objects: [],
        };
        for (let x = -16; x <= 17; x++)
          for (let z = -16; z <= 17; z++) mock.ground.push({ x, y: 0, z, id: 3, name: land, known: true });
        const tree = (x, z, name) => mock.objects.push({ id: 0xcda, name, x, y: 0, z, height: 23 });
        for (let i = 0; i < 38; i++)
          tree(
            -13 + ((i * 13) % 28),
            -7 - (i % 10),
            ['oak tree', 'cedar tree', 'oak tree', 'cypress tree'][i % 4],
          );
        for (let i = 0; i < 9; i++) tree(i % 2 ? -6 : 6, -4 + i * 0.5, i % 2 ? 'oak tree' : 'cypress tree');
        for (let i = 0; i < 33; i++) tree(-11 + ((i * 3) % 23), -4 - (i % 9), 'bush');
        const g = createGeometry(210000);
        drawTerrain(g, mock);
        drawLife(g, mock);
        if (stock) {
          const before = g.count;
          const objects = stock.map(([id, layer, name, x, z, color]) => ({
            id,
            layer,
            name,
            x,
            y: 0,
            z,
            color,
            height: name === 'crystal' ? 10 : layer ? 2 : 0,
            flags: layer ? 0x400000 : 0,
          }));
          drawLife(g, { ...mock, objects });
          mock.objects.push(...objects);
          items = g.count - before;
        }
        for (const side of [-1, 1]) {
          const h = side < 0 ? 2.45 : 3.34;
          g.box(side * 4.5, 0, -3, 0.94, h, 0.94, 0x777264, 1, 4);
          g.box(side * 4.5, 0, -3, 1.27, 0.23, 1.27, 0x8c8271, 1, 4);
          g.box(side * 4.5, h, -3, 1.14, 0.2, 1.14, 0x736c5c, 1, 4);
          for (let i = 0; i < 3; i++)
            g.box(side * (4 - i), 0, -3, 1, h * 0.31 - 0.24 * i, 0.71, 0x686050, 1, 4);
        }
        gl.setScene(mock, {
          ...g.finish(),
          lamps: [
            { x: 3.81, y: 1.75, z: 2.9, magic: false },
            { x: -3.2, y: 1.75, z: 1.9, magic: false },
          ],
          field: terrainField(mock),
          contact: contactField(mock),
        });
      }
      const g = createGeometry(60000);
      const people = actors.map(([body, x, z, dir, action, gear, name, pose], i) => ({
        ...(gear || name
          ? sampleFigure({ body, name, x, y: z, z: 0, serial: i + 1 }, {}, {}, { ox: 0, oz: 0, height: 0 })
          : {}),
        body,
        x,
        y: 0,
        z,
        dir,
        action,
        species: family(body, name),
        gear,
        mounted: !!gear?.[25],
        serial: i + 1,
        frame: 2,
        frames: 8,
        stride: i % 2 ? 0.053 : -0.068,
        ...pose,
      }));
      drawFigures(g, people);
      const mesh = g.finish();
      if (mesh.limited || !mesh.data.every(Number.isFinite)) throw Error('Invalid actor mesh');
      gl.setActors(mesh, people);
      const [y, z, pitch] = camera;
      const actor = { humanoid: true, warMode: true, gear: hands?.gear ?? {} };
      const gesture = !hands
        ? null
        : hands.motion
          ? drawGesture(createGeometry(2600), actor, hands.motion)
          : drawHeld(createGeometry(2300), actor);
      if (hands && (!gesture || gesture.limited || !gesture.data.every(Number.isFinite)))
        throw Error('Invalid hand mesh');
      let horse;
      if (saddle) {
        const head = createGeometry(5000);
        drawHorseView(head, 830, saddle.color, saddle, {
          mounted: true,
          running: true,
          stride: 0.26,
          lift: 0.055,
          gear: saddle.gear,
        });
        horse = head.finish();
        if (horse.limited || !horse.data.every(Number.isFinite)) throw Error('Invalid mount mesh');
      }
      let fx;
      if (spell != null) {
        // A controlled release over the actor. No session or packets sent.
        const events = new EventBus();
        const player = { serial: 1, body: 400, x: 1349, y: 1717, z: 0 };
        const stage = { surfaces: new Map(), cues: new Map() };
        const origin = { map: 0, ox: player.x, oz: player.y, height: 0 };
        const effects = createDioramaEffects({ player, mapId: 0 }, events, stage);
        if (spell) {
          events.emit('diorama:spell', { id: spell });
          events.emit('fx:graphic', { type: 3, graphic: spell === 4 ? 0x376a : 0x3740, sourceSerial: 1 });
        } else {
          for (let j = 0; j < 5; j++)
            stage.surfaces.set(j, {
              x: player.x + [0, -1, 0, 1, 0][j],
              y: player.y + [0, 0, 1, 0, -1][j],
              map: 0,
              z: 0,
              colour: j,
              kind: 1,
              expires: 20000,
            });
        }
        fx = effects.frame(origin, spell ? performance.now() + 345 : 1375);
        if (!fx.data.length || !fx.bursts.length || !fx.data.every(Number.isFinite))
          throw Error('Missing or invalid school projection');
        effects.dispose();
      }
      gl.render({
        fx,
        flashes: true,
        gesture,
        horse,
        first: true,
        eye: { x: 0, y, z },
        yaw: 0,
        pitch,
        zoom: 1,
        night,
        time: 1311,
        dead: false,
        climate: { haze, sunset },
      });
      return mesh.count + items + (gesture?.count ?? 0);
    };
  });
  for (const key of names.length ? names : Object.keys(choices)) {
    const count = await page.evaluate((state) => window.show(state), choices[key]);
    await page.screenshot({ path: output + key + '.png' });
    console.log(key, count);
  }
} finally {
  await browser.close();
}
