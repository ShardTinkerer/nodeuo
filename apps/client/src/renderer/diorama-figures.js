import { canRenderWearables, isDeadBody } from '../shared/bodies.js';
import { staticEntry } from '../shared/tiledata.js';
import { mobilePosition } from './diorama-walk.js';
import { rig, tint } from './diorama-craft.js';

const iron = 0x657488,
  brass = 0xe0ac52,
  leather = 0x6a3922;
const colours = [0x476d7a, 0x897148, 0x904743, 0x295344, 0x633f72, 0x644232];
// The paperdoll uses a texture lookup. For opaque geometry use the local
// hues.mul range, which is also present when the WebGL preview opens offline.
export function swatch(assets, hue) {
  const i = (hue & 0x3fff) - 1;
  if (i < 0) return;
  const table = assets?.huesMeta?.hues?.[i];
  if (!table?.tableEnd) return;
  const channel = (shift) => {
    const low = ((table.tableStart ?? 0) >> shift) & 31,
      high = (table.tableEnd >> shift) & 31;
    return Math.round(((low * 0.2 + high * 0.8) * 255) / 31);
  };
  return (channel(10) << 16) | (channel(5) << 8) | channel(0);
}

export function sampleFigure(m, world, assets, origin) {
  const p = mobilePosition(m);
  const body = m.body || m.bodyId || 0;
  const ghost = !!m.dead || isDeadBody(body);
  const humanoid = ghost || canRenderWearables(body);
  const gear = {};
  // Transformed characters retain their real inventory on the server.
  // Do not sample clothing, hair or a mount while showing a creature body.
  if (humanoid && !ghost) {
    for (const [layer, item] of m.equipment ?? []) {
      if (!item || layer < 1 || layer > 25 || layer === 21) continue;
      const id = item.itemId ?? item.artId;
      const meta = staticEntry(assets?.tiledata, id);
      gear[layer] = { id, color: swatch(assets, item.hue), name: meta?.name?.toLowerCase() ?? '' };
    }
  }
  const dir = (m.direction ?? m.dir ?? 0) & 7;
  // Match the projected travel rather than advancing an independent clock.
  const distance =
    (dir % 2 ? Math.SQRT1_2 : 1) *
    (dir % 4 === 0 ? p.y : dir % 4 === 2 ? p.x : dir % 4 === 1 ? p.x - p.y : p.x + p.y);
  return {
    x: p.x - origin.ox,
    y: (p.z - origin.height) / 7,
    z: p.y - origin.oz,
    self: m.serial === world.player?.serial,
    serial: m.serial,
    dir,
    body,
    hue: m.hue ?? 0,
    color: swatch(assets, m.hue),
    humanoid,
    ghost,
    mounted: !!gear[25],
    gear,
    stride: p.moving ? Math.sin(distance * Math.PI) * (m.moveRunning ? 0.31 : 0.21) : 0,
  };
}
function humanoid(g, m, stone = false) {
  const r = rig(
    g,
    m.x,
    m.y + (m.mounted ? 0.85 : 0),
    m.z,
    Math.PI - ((m.dir ?? 0) * Math.PI) / 4,
    stone ? 1.09 : (m.size ?? 1),
  );
  const { taper, link, oval, block, quad, tri } = r;
  const eq = m.gear ?? {},
    statue = 0x9da7a2;
  const n = m.serial >>> 0,
    step = m.stride ?? 0;
  const hat = eq[6],
    hair = eq[11],
    beard = eq[16];
  const robe = eq[22],
    chest = robe ?? eq[13] ?? eq[17] ?? eq[5],
    apron = eq[19];
  const wizard = hat?.id === 0x1718 || hat?.name?.includes('wizard');
  const metal = /plate|chain|ringmail|metal/.test(chest?.name);
  const skin = stone
    ? statue
    : m.ghost
      ? 0x739595
      : (m.color ?? [0xde9b6b, 0xb87454, 0xbd8660, 0x875338][n % 4]);
  const base = stone
    ? 0x838f89
    : m.ghost
      ? 0xb7d2d7
      : (chest?.color ?? (metal ? iron : m.self ? 0x218687 : colours[n % colours.length]));
  const edge = stone ? statue : m.ghost ? 0xa9d6d7 : brass;
  const hide = stone ? 0x727d7b : m.ghost ? 0x71898e : leather;
  const pants = stone ? 0x626e70 : (eq[4]?.color ?? 0x403443);
  const boots = stone ? hide : (eq[3]?.color ?? 0x412b28);
  const hairColor = stone ? 0x798986 : (hair?.color ?? [0x4c291e, 0x342118, 0x97683c, 0x7d4923][n % 4]);
  const hood = m.ghost || (!hat && robe?.name?.includes('shroud'));
  const skirt = robe || eq[23] || m.ghost || stone;
  const cloth = stone ? 4 : metal ? 16 : 15;
  const feminine = [401, 606, 667].includes(m.body);
  const shoulder = feminine ? 0.216 : 0.25;
  const torso = 1.3;
  if (!m.ghost) {
    for (const side of [-1, 1]) {
      const hip = [side * 0.116, 0.89, -0.016],
        ride = m.mounted;
      const knee = [
        side * (ride ? 0.335 : 0.122),
        ride ? 0.63 : 0.51,
        ride ? 0.215 : 0.035 + step * 0.52 * side,
      ];
      const ankle = [
        side * (ride ? 0.35 : 0.122),
        ride ? 0.305 : 0.115 + Math.max(0, step * side * 0.38),
        ride ? 0.01 : step * side,
      ];
      if (!skirt || ride) {
        link(hip, knee, 0.123, 0.093, pants, cloth, 6);
        link(knee, ankle, 0.095, 0.075, boots, stone ? 4 : 3, 6);
        link(knee, [knee[0], knee[1] - 0.084, knee[2]], 0.117, 0.106, hide, stone ? 4 : 3, 6);
      }
      taper(
        ankle[0],
        ankle[1] - 0.115,
        ankle[2] + 0.051,
        0.095,
        0.164,
        0.081,
        0.12,
        0.143,
        boots,
        stone ? 4 : 3,
        6,
      );
    }
  }
  if (skirt && !m.mounted) {
    const c = eq[23]?.color ?? base;
    taper(0, 0.15, 0, 0.353, 0.294, 0.2, 0.151, 0.748, c, cloth, 9);
    taper(0, 0.148, 0, 0.36, 0.298, 0.352, 0.29, 0.051, edge, stone ? 4 : 16, 9);
    tri([-0.158, 0.196, 0.262], [0.158, 0.196, 0.262], [0, 0.91, 0.162], tint(c, 0.76), cloth);
  }
  taper(0, 0.76, 0, 0.249, 0.172, 0.181, 0.137, 0.187, tint(base, 0.92), cloth, 8);
  taper(0, 0.9, 0, 0.182, 0.146, shoulder, 0.163, 0.388, base, cloth, 8);
  taper(0, 1.288, 0, shoulder, 0.163, 0.123, 0.105, 0.093, base, cloth, 8);
  if (apron) {
    quad(
      [-0.137, 1.313, 0.154],
      [0.137, 1.313, 0.154],
      [0.212, 0.58, 0.21],
      [-0.212, 0.58, 0.21],
      apron.color ?? hide,
      cloth,
    );
    block(0, 0.784, 0.219, 0.248, 0.108, 0.021, hide, cloth);
  }
  if (eq[20] || stone) {
    const cape = eq[20]?.color ?? tint(base, 0.82);
    quad(
      [-0.21, 1.325, -0.12],
      [0.21, 1.325, -0.12],
      [0.368, 0.276, -0.327],
      [-0.368, 0.276, -0.327],
      cape,
      cloth,
    );
    tri([-0.36, 0.28, -0.33], [0, 0.2, -0.44], [0, 1.312, -0.157], tint(cape, 0.9), cloth);
  }
  taper(0, 0.884, 0, 0.232, 0.183, 0.22, 0.17, 0.091, hide, cloth, 8);
  block(0, 0.901, 0.184, 0.092, 0.063, 0.029, edge, stone ? 4 : 16);
  if (!stone && !m.ghost && !m.mounted) block(0.213, 0.796, 0.038, 0.129, 0.15, 0.166, hide, 3);
  for (const side of [-1, 1]) {
    const arm = side * shoulder;
    const elbow = [arm * 1.27, 1.036, 0.025 - side * step * 0.56];
    const wrist = [arm * 1.31, 0.8, 0.115 - side * step];
    if (m.mounted || stone) {
      wrist[0] = arm * 0.84;
      wrist[1] = 1.01;
      wrist[2] = 0.313;
    }
    link([arm, torso, 0], elbow, 0.116, 0.087, base, cloth, 6);
    link(elbow, wrist, 0.081, 0.062, tint(base, 0.9), cloth, 6);
    oval(arm, 1.275, 0, 0.136, 0.112, 0.164, metal ? iron : tint(base, 1.08), cloth, 6);
    const glove = eq[7]?.color ?? skin;
    oval(...wrist, 0.07, 0.105, 0.071, glove, stone ? 4 : 17, 5);
    taper(arm * 1.3, wrist[1] + 0.045, wrist[2] - 0.01, 0.082, 0.084, 0.093, 0.092, 0.066, hide, cloth, 6);
  }
  // Neck, tapered jaw, cheeks, nose, eyes and brows.
  taper(0, 1.324, 0, 0.097, 0.083, 0.086, 0.084, 0.132, skin, 17, 7);
  taper(0, 1.411, 0.027, 0.09, 0.107, 0.165, 0.161, 0.152, skin, 17, 8, 0, -0.027, 3);
  taper(0, 1.563, 0, 0.165, 0.161, 0.144, 0.146, 0.164, skin, 17, 8);
  oval(0, 1.729, 0, 0.148, 0.064, 0.148, skin, 17, 7);
  for (const side of [-1, 1]) {
    block(
      side * 0.064,
      1.58,
      0.149,
      0.046,
      0.023,
      0.014,
      m.ghost ? 0xafebe5 : stone ? 0x556460 : 0x301f1d,
      m.ghost ? 1 : 0,
    );
    block(side * 0.065, 1.623, 0.148, 0.067, 0.012, 0.014, hairColor);
    const elf = m.body === 605 || m.body === 606;
    link(
      [side * 0.137, 1.55, 0],
      [side * (elf ? 0.265 : 0.181), elf ? 1.7 : 1.602, -0.025],
      0.057,
      0.011,
      skin,
      17,
      5,
    );
  }
  tri([-0.028, 1.53, 0.152], [0, 1.6, 0.151], [0, 1.535, 0.192], skin, 17);
  tri([0, 1.535, 0.192], [0, 1.6, 0.151], [0.028, 1.53, 0.152], skin, 17);
  block(0, 1.485, 0.144, 0.074, 0.011, 0.014, stone ? hide : 0x7c4030);
  if (beard || stone) {
    const c = beard?.color ?? hairColor;
    taper(0, 1.28, 0.116, 0.02, 0.036, 0.142, 0.08, 0.23, c, stone ? 4 : 0, 7, 0, -0.052, 3);
    block(0, 1.5, 0.153, 0.143, 0.037, 0.04, c);
  }
  if (hood) {
    taper(0, 1.298, -0.145, 0.24, 0.15, 0.177, 0.16, 0.431, base, cloth, 7);
    oval(0, 1.72, -0.035, 0.22, 0.15, 0.213, base, cloth, 7);
    for (const side of [-1, 1])
      link([0.171 * side, 1.31, 0.068], [0.16 * side, 1.718, 0.051], 0.112, 0.084, base, cloth, 6);
  } else if (hat || stone) {
    const color = stone ? hide : (hat.color ?? base);
    if (wizard || hat?.name?.includes('hat')) {
      taper(0, 1.694, 0, 0.364, 0.335, 0.326, 0.311, 0.035, color, cloth, 10, 0, 0, 3);
      taper(
        0,
        1.729,
        0,
        0.22,
        0.224,
        wizard ? 0.112 : 0.18,
        wizard ? 0.11 : 0.18,
        wizard ? 0.276 : 0.176,
        color,
        cloth,
        9,
      );
      if (wizard) taper(0, 2.005, 0, 0.112, 0.11, 0, 0, 0.305, color, cloth, 9, -0.185, -0.097);
      taper(0, 1.743, 0, 0.223, 0.227, 0.211, 0.208, 0.052, edge, 16, 9);
    } else {
      oval(0, 1.704, -0.012, 0.202, 0.176, 0.207, color, 16, 8);
      taper(0, 1.636, 0, 0.21, 0.21, 0.211, 0.208, 0.041, edge, 16, 8);
    }
  } else if (hair) {
    oval(0, 1.716, -0.019, 0.178, 0.111, 0.169, hairColor, 0, 7);
    const long = hair.name?.includes('long');
    taper(0, long ? 1.276 : 1.51, -0.103, 0.139, 0.065, 0.165, 0.084, long ? 0.438 : 0.2, hairColor, 0, 7);
    for (const side of [-1, 1])
      link([side * 0.157, 1.56, 0.024], [side * 0.151, 1.705, 0.034], 0.034, 0.061, hairColor, 0, 5);
  }
  const staff = [eq[1], eq[2]].find((t) => /staff|crook|wand/.test(t?.name));
  if (staff) {
    link([0.367, 0.06, 0.142], [0.409, 1.76, 0.11], 0.03, 0.047, staff.color ?? hide, 3);
    oval(0.409, 1.829, 0.11, 0.08, 0.14, 0.08, 0x89e7ea, 18);
  }
}

const horses = new Set([200, 204, 226, 228, 220, 218, 219, 210, 116, 122, 0x317, 0x78, 0x84]);
const flying = new Set([12, 59, 46, 60, 61, 62, 103, 104, 89, 106, 180, 197, 0x2cc]);
function beast(g, m, ride = false) {
  const id = m.body,
    horse = ride || horses.has(id),
    sheep = id === 207 || id === 223;
  const cow = [216, 232, 233].includes(id),
    deer = [234, 237].includes(id);
  const canine = [217, 23, 25, 34, 98, 99, 225, 250].includes(id);
  const bear = [167, 211, 212, 213].includes(id);
  const dragon = !ride && flying.has(id),
    rabbit = id === 205,
    bird = id === 208 || id === 6 || id === 5;
  const scale = horse
    ? 1
    : cow
      ? 0.93
      : deer
        ? 0.78
        : sheep
          ? 0.63
          : dragon
            ? 1.67
            : rabbit
              ? 0.28
              : bird
                ? 0.32
                : bear
                  ? 0.84
                  : 0.54;
  const { taper, oval, link, tri, block } = rig(
    g,
    m.x,
    m.y,
    m.z,
    Math.PI - ((m.dir ?? 0) * Math.PI) / 4,
    scale,
  );
  const pelt =
    (ride ? m.gear?.[25]?.color : m.color) ??
    (sheep || id === 122
      ? 0xf6e6c8
      : cow
        ? 0xead8b4
        : dragon
          ? 0x397d67
          : horse
            ? 0xae6944
            : canine
              ? 0x94816e
              : 0x86614a);
  const skin = tint(pelt, 0.78),
    dark = tint(pelt, 0.39),
    step = m.stride ?? 0;
  if (bird) {
    oval(0, 0.82, 0, 0.49, 0.5, 0.75, pelt);
    oval(0, 1.42, 0.51, 0.29, 0.29, 0.29, pelt);
    link([0, 1.4, 0.74], [0, 1.39, 1.15], 0.12, 0, brass);
    for (const s of [-1, 1]) link([0.19 * s, 0.67, 0], [0.19 * s, 0, 0], 0.07, 0.05, brass);
    return;
  }
  const foot = cow || horse || deer ? 0x39251f : dark;
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const h = [i * 0.219, 0.895, j * 0.48];
      const k = [i * 0.235, 0.465, j * 0.454 + step * i * j * 0.53];
      const f = [i * 0.233, 0.135, j * 0.51 + step * i * j];
      link(h, k, 0.144, 0.084, pelt, 0, 6);
      link(k, f, 0.083, 0.051, skin, 0, 6);
      taper(f[0], 0, f[2] + 0.025, 0.105, 0.129, 0.072, 0.088, 0.155, foot, 0, 6);
    }
  oval(0, 0.911, 0, cow ? 0.44 : 0.37, sheep ? 0.49 : 0.363, 0.799, pelt, 0, 9);
  if (ride) {
    block(0, 1.189, 0, 0.771, 0.133, 0.683, leather, 3);
    block(0, 1.265, 0.23, 0.485, 0.122, 0.125, leather, 3);
  }
  const height = horse || deer || dragon ? 1.69 : 1.324;
  link([0, 1.032, 0.446], [0, height, 0.812], 0.322, 0.179, skin, 0, 7);
  if (horse) link([0, 1.117, 0.23], [0, height + 0.031, 0.633], 0.125, 0.078, dark);
  oval(0, height, 0.826, 0.216, 0.224, 0.254, pelt);
  const muzzleY = height - (horse ? 0.273 : 0.108),
    muzzleZ = horse ? 1.184 : 1.12;
  link([0, height, 0.9], [0, muzzleY, muzzleZ], 0.198, 0.149, pelt, 0, 7);
  oval(0, muzzleY, muzzleZ, 0.158, 0.138, 0.139, dark);
  if (id === 122) link([0, height + 0.13, 0.93], [0, height + 0.68, 1.214], 0.071, 0, brass, 16, 6);
  for (const i of [-1, 1]) {
    link(
      [i * 0.102, height + 0.11, 0.792],
      [i * (cow ? 0.448 : 0.207), height + (rabbit ? 0.81 : cow ? 0.186 : 0.391), 0.646],
      0.109,
      0,
      skin,
    );
    oval(i * 0.156, height + 0.055, 0.978, 0.041, 0.039, 0.037, 0x211c1c, 0, 4);
    if (cow || dragon || deer)
      link([i * 0.148, height + 0.129, 0.784], [i * 0.349, height + 0.458, 0.592], 0.072, 0, 0xffdb91);
    if (deer) link([i * 0.276, height + 0.315, 0.665], [i * 0.562, height + 0.632, 0.718], 0.05, 0, 0xfcdcac);
    if (cow) oval(i * 0.316, 1.027, i * 0.193, 0.11, 0.226, 0.312, 0x553f38);
    if (dragon) {
      const wing = [i * 1.35, 1.97, -0.21];
      link([i * 0.29, 1.17, 0.23], wing, 0.092, 0.043, dark);
      for (let j = 0; j < 4; j++) {
        const u = j / 4,
          v = u + 0.25;
        const edge = (k) => [i * (0.25 + 1.52 * k), 1.04 + 0.48 * k, -1.16 + 0.38 * k];
        tri(wing, edge(u), edge(v), j % 2 ? pelt : skin);
        link(wing, edge(u), 0.04, 0.014, dark);
      }
    }
  }
  const end = dragon
    ? [0.24, 0.31, -2.16]
    : canine
      ? [0.13, 1.491, -1.218]
      : [0.06, horse ? 0.19 : 0.61, -1.038];
  link([0, 1.065, -0.596], [0, 0.94, -0.893], 0.119, 0.09, dark);
  link([0, 0.94, -0.893], end, 0.097, 0.032, dark);
  if (sheep)
    for (let i = 0; i < 8; i++)
      oval(0.27 * Math.cos(i), 1.16, 0.524 * Math.sin(i), 0.21, 0.221, 0.24, pelt, 0, 5);
}

export function drawStatue(g, o) {
  g.box(o.x, o.y, o.z, 0.88, 0.204, 0.88, 0x727d7b, 1, 4);
  g.box(o.x, o.y + 0.204, o.z, 0.727, 0.384, 0.727, 0x909a91, 1, 4);
  g.box(o.x, o.y + 0.588, o.z, 0.85, 0.138, 0.85, 0xb6b8a8, 1, 4);
  humanoid(g, { x: o.x, y: o.y + 0.715, z: o.z, dir: o.id % 2 ? 3 : 5 }, true);
}
export function drawFigures(g, people) {
  for (const m of people) {
    if (g.full) break;
    if (m.humanoid ?? (canRenderWearables(m.body) || isDeadBody(m.body))) {
      if (m.mounted) beast(g, m, true);
      humanoid(g, m);
    } else if (!creature(g, m)) beast(g, m);
  }
}

const orcs = new Set([7, 17, 18, 53, 55, 138, 140, 181, 182, 189]);
const undead = new Set([3, 24, 26, 50, 57, 79, 146, 147, 148, 153, 154, 155]);
const giants = new Set([1, 2, 29, 75, 76, 83, 135, 193]);
const elementals = new Set([13, 14, 15, 16, 107, 108, 109, 111, 112, 113, 158, 161, 162, 163, 164, 166]);
function creature(g, m) {
  const { body: id, x, y, z } = m;
  const orc = orcs.has(id),
    giant = giants.has(id),
    ghost = undead.has(id);
  if (orc || giant || ghost) {
    humanoid(g, {
      ...m,
      gear: {},
      size: giant ? 1.45 : orc ? 1.08 : 1,
      color: m.color ?? (orc ? 0x809058 : giant ? 0xbc956d : 0x9cae84),
      ghost,
    });
    return true;
  }
  if (id === 58 || id === 165) {
    const { oval } = rig(g, x, y, z);
    oval(0, 1.21, 0, 0.19, 0.25, 0.19, m.color ?? 0x89e2f1, 18);
    for (let i = 0; i < 6; i++)
      oval(0.29 * Math.cos(i), 0.91 + i * 0.096, 0.29 * Math.sin(i), 0.038, 0.052, 0.038, 0xdfffff, 1, 4);
    return true;
  }
  if (elementals.has(id)) {
    const { oval } = rig(g, x, y, z);
    const c =
      m.color ??
      { 13: 0xbad2e9, 14: 0x967043, 15: 0xfa823a, 16: 0x468abb, 161: 0x8dd3f2, 162: 0x46aa64, 163: 0xc2d6e8 }[
        id
      ] ??
      0x9c937b;
    for (let i = 0; i < 9; i++) {
      const r = 0.14 + 0.032 * i;
      oval(
        0.083 * Math.cos(2 * i),
        0.198 + i * 0.189,
        0.094 * Math.sin(2 * i),
        r,
        r * 0.81,
        r,
        tint(c, 0.87 + 0.04 * i),
        id === 15 ? 18 : 4,
        6,
      );
    }
    oval(0, 2.14, 0, 0.246, 0.263, 0.236, c, 4);
    for (const s of [-1, 1]) {
      oval(s * 0.094, 2.165, 0.212, 0.049, 0.034, 0.035, 0xffbb60, 1, 4);
      oval(s * 0.552, 1.603, 0, 0.271, 0.245, 0.209, c, 4, 6);
      oval(s * 0.677, 1.132, 0.125, 0.192, 0.248, 0.18, c, 4, 6);
    }
    return true;
  }
  if (id === 20 || id === 28 || id === 48) {
    const { oval, link } = rig(g, x, y, z, Math.PI - ((m.dir ?? 0) * Math.PI) / 4);
    const color = m.color ?? (id === 20 ? 0x9ba9b6 : 0x613530);
    oval(0, 0.381, -0.195, 0.372, 0.352, 0.456, color);
    oval(0, 0.292, 0.37, 0.242, 0.232, 0.298, color);
    for (const i of [-1, 1]) {
      oval(i * 0.083, 0.351, 0.648, 0.051, 0.041, 0.045, 0xff713b, 1, 4);
      for (let j = 0; j < 4; j++) {
        const joint = [i * 0.674, 0.567, j * 0.34 - 0.53];
        link([i * 0.098, 0.34, 0], joint, 0.057, 0.044, color);
        link(joint, [i * 0.962, 0, j * 0.461 - 0.712], 0.044, 0, color);
      }
    }
    return true;
  }
  return false;
}
