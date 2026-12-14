import { ORIGINALS_FILE, ORIGINALS_ROOT } from '../assets/original-art-index.js';
import { FLAG_IMPASSABLE, FLAG_LIGHT_SRC } from '../shared/tiledata-flags.js';
import { TILE_HALF_H } from './iso.js';

const lanterns = new Map([
  [0x24bb, { height: 41, rise: 25, radius: 3 }],
  [0x24bd, { height: 41, rise: 19, radius: 3 }],
  [0x24bf, { height: 88, rise: 66, radius: 5 }],
  [0x24c1, { height: 110, rise: 84, radius: 4 }],
  [0x24c3, { height: 110, rise: 84, radius: 4 }],
  [0x24c5, { height: 110, rise: 83, radius: 4 }],
  [0x24c7, { height: 110, rise: 81, radius: 4 }],
  [0x24c9, { height: 29, rise: 16, radius: 2 }],
]);

const animatedFixtures = new Map([
  [0x09fd, 44, 29, 3], // Brass wall sconce
  [0x0a02, 44, 29, 3], // Forged wall sconce
  [0x0b1d, 44, 32, 4], // Table candelabrum
  [0x0b26, 96, 80, 5], // Tall candelabrum
].flatMap(([base, height, rise, radius]) =>
  [base, base + 1, base + 2].map(id => [id, { height, rise, radius }])));

// Native tabletop candles share mask 2. Their archive light flag is set,
// but the explicit light-index field is zero. The three unlit peers are
// outside these nine authored frames.
const workshopCandles = new Map([
  [0x142c, 37, 30], [0x1430, 33, 27], [0x1434, 36, 30],
].flatMap(([base, height, rise]) =>
  [base, base + 1, base + 2].map(id => [id, { height, rise, radius: 2 }])));

// The mapped lighthouse burner uses three light-flagged art frames with
// zero explicit light indices. The reward tower has no native light flag.
const lighthouseBurner = { width: 133, height: 133, rise: 47, radius: 6 };
const lighthouseFlames = new Set([0x1ad0, 0x1ad1, 0x1ad2]);

const switchableFixtures = new Map([
  [0x0b20, 22, 100], [0x0b22, 22, 100], [0x0b24, 26, 103],
].flatMap(([id, width, height]) => [
  [id, { width, height, rise: height - 16, radius: 5, lit: true }],
  [id + 1, { width, height, lit: false }],
]));
const unlitLantern = '729097fbc8e71695bfee20091ef912e7f17df1932bd9e7e9dd6bdd3527ae6d9a.png';
switchableFixtures.set(0x0a27, {
  width: 44, height: 42, lit: false, flags: FLAG_IMPASSABLE,
  files: [`${ORIGINALS_ROOT}art/catalog/72/${unlitLantern}`, `${ORIGINALS_ROOT}art/${unlitLantern}`],
});

const freshGreenLadybugs = new Map([
  [0x2d02, { width: 45, height: 38, rise: 24 }],
  [0x2d04, { width: 45, height: 39, rise: 26 }],
]);
const eastCedarTorch = { width: 46, height: 83, rise: 78, radius: 300 / (4 * TILE_HALF_H), lightIndex: 29 };

export function paperLanternGeometry(id) {
  return lanterns.get(id) ?? null;
}

export function animatedFireFixtureGeometry(id) {
  return animatedFixtures.get(id) ?? null;
}

function hasAuthoredFixtureArt(form, version, texture) {
  return version === 'originals' && form && texture?.width === (form.width ?? 44)
    && texture.height === form.height && ORIGINALS_FILE.test(texture._uoGfxV2File ?? '');
}

function authoredLight(form, version, texture) {
  if (!hasAuthoredFixtureArt(form, version, texture)) return null;
  return {
    radius: form.radius, color: 0xffd080, lightIndex: form.lightIndex ?? 2, flicker: 0.035,
    // Position the mask at the candle on screen while retaining the native
    // floor elevation for visibility and occlusion.
    screenOffsetY: 2 * TILE_HALF_H - form.rise,
  };
}

// A verified off pose returns null to override the shared light lookup.
export function originalsSwitchableFixtureLight(id, version, texture, flags) {
  const form = switchableFixtures.get(id);
  if (!hasAuthoredFixtureArt(form, version, texture) || form.lit !== Boolean(flags & FLAG_LIGHT_SRC)) return undefined;
  if ((form.files && !form.files.includes(texture._uoGfxV2File)) || (form.flags != null && flags !== form.flags)) return undefined;
  return form.lit ? authoredLight(form, version, texture) : null;
}

export function originalsCandleWorkshopLight(id, version, texture, flags) {
  return flags & FLAG_LIGHT_SRC ? authoredLight(workshopCandles.get(id), version, texture) : null;
}

export function originalsFreshGreenLadybugLight(id, version, texture, flags, dynamic = false) {
  const form = freshGreenLadybugs.get(id);
  if (!(flags & FLAG_LIGHT_SRC) || !hasAuthoredFixtureArt(form, version, texture)) return null;
  // Baked East and South lamps use native tiledata layer 29 (Circle300).
  // The loose FreshGreenLadyBug item uses the server's Circle225 light.
  return {
    radius: (dynamic ? 225 : 300) / (4 * TILE_HALF_H),
    color: 0xc5ed9a,
    lightIndex: dynamic ? 1 : 29,
    screenOffsetY: 2 * TILE_HALF_H - form.rise,
  };
}

export function originalsStaticFixtureLight(id, version, texture, flags) {
  const beacon = lighthouseFlames.has(id) && (flags & FLAG_LIGHT_SRC) ? lighthouseBurner : null;
  // The baked East torch carries Circle300 in tiledata's layer field.
  const torch = id === 0x088c && (flags & FLAG_LIGHT_SRC) ? eastCedarTorch : null;
  return authoredLight(paperLanternGeometry(id) ?? animatedFireFixtureGeometry(id), version, texture)
    ?? originalsCandleWorkshopLight(id, version, texture, flags)
    ?? authoredLight(beacon, version, texture)
    ?? authoredLight(torch, version, texture)
    ?? originalsFreshGreenLadybugLight(id, version, texture, flags);
}
