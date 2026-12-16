import { Graphics, GraphicsPath } from 'pixi.js';
import * as layer from '../../shared/layers.js';

// Each pair forms a row, ordered from the head down. Hair, faces, mounts
// and internal containers are deliberately absent from the editable slots.
export const EQUIPMENT_RACKS = [
  [
    [layer.LAYER_HELM, 'Head', 'helm'], [layer.LAYER_NECK, 'Neck', 'collar'],
    [layer.LAYER_TORSO, 'Chest', 'chest'], [layer.LAYER_ARMS, 'Arms', 'arms'],
    [layer.LAYER_GLOVES, 'Hands', 'glove'], [layer.LAYER_WAIST, 'Waist', 'belt'],
    [layer.LAYER_LEGS, 'Legs', 'legs'], [layer.LAYER_SHOES, 'Feet', 'boot'],
    [layer.LAYER_ONE_HANDED, 'Main hand', 'blade'], [layer.LAYER_TWO_HANDED, 'Off hand', 'shield'],
  ], [
    [layer.LAYER_EARRINGS, 'Earrings', 'earrings'], [layer.LAYER_TALISMAN, 'Talisman', 'amulet'],
    [layer.LAYER_CLOAK, 'Cloak', 'cloak'], [layer.LAYER_ROBE, 'Robe', 'robe'],
    [layer.LAYER_TUNIC, 'Tunic', 'tunic'], [layer.LAYER_SHIRT, 'Shirt', 'shirt'],
    [layer.LAYER_PANTS, 'Pants', 'pants'], [layer.LAYER_SKIRT, 'Skirt', 'skirt'],
    [layer.LAYER_BRACELET, 'Bracelet', 'cuff'], [layer.LAYER_RING, 'Ring', 'ring'],
  ],
];

// Original line drawings in 24 × 24 coordinates. Keep the shape distinct
// from item art and the strokes legible on a 1× backbuffer.
export const equipmentPaths = {
  helm: 'M4 13V9Q4 3 12 2Q20 3 20 9V13L18 14V19L14 22V14L17 12H7L10 14V22L6 19V14Z M4 10Q12 8 20 10 M12 2V9',
  collar: 'M5 5Q12 1 19 5L21 13L12 21L3 13Z M5 5Q12 10 19 5 M4 10L12 16L20 10 M12 16V21',
  chest: 'M4 3L8 2Q12 8 16 2L20 3L19 9L21 11L17 16V20L12 22L7 20V16L3 11L5 9Z M4 10L12 14L20 10 M12 6V14 M7 17L12 19L17 17',
  arms: 'M3 9Q4 2 11 2L15 5L11 12Z M5 10L4 14L11 16L13 12 M6 15L5 20L10 22L12 16 M14 9L20 10L21 16L16 18L13 14 M16 18L17 22L21 21L20 17',
  glove: 'M7 17L3 11Q2 8 5 9L8 12L7 5Q7 3 9 4L11 9V3Q12 1 13 3L14 9L15 4Q16 3 17 5L17 10L19 7Q21 6 21 9L18 16L17 18V22H8Z M8 18H17',
  belt: 'M2 7Q12 10 22 7V15Q12 19 2 15Z M8 9V17 M16 9V17 M13 13H18 M5 12V13 M20 11V12',
  legs: 'M4 3L11 2V9L9 12L10 20L5 22L4 13L3 10Z M3 9L7 12L11 9 M13 2L20 3L21 10L20 13L19 22L14 20L15 12L13 9Z M13 9L17 12L21 9',
  boot: 'M5 3H17L15 12L21 16Q23 19 20 20H13L8 18V20H4L5 13Z M5 7H16 M5 14L13 17H21 M13 11L16 9',
  blade: 'M7 14L17 4L22 2L20 7L10 17 M4 11L13 20 M7 16L3 20 M2 19L5 22 M10 14L18 6',
  shield: 'M3 5L12 2L21 5V11Q21 17 12 22Q3 17 3 11Z M6 7L12 5L18 7V11Q18 15 12 18Q6 15 6 11Z M12 5V18',
  earrings: 'M4 5C4 1 10 2 8 6L6 9L2 15L6 21L10 15L6 9 M4 8H8 M16 5C16 1 22 2 20 6L18 9L14 15L18 21L22 15L18 9 M16 8H20',
  amulet: 'M3 3Q4 9 10 12 M21 3Q20 9 14 12 M12 9L18 15L12 22L6 15Z M12 12L15 15L12 18L9 15Z',
  cloak: 'M7 6Q8 1 13 2Q18 3 17 7L21 20Q16 23 11 20Q7 18 3 21L6 9Z M8 7L13 11L17 7 M10 10L7 19 M14 11L16 20',
  robe: 'M9 2L4 5L2 14L6 15L8 9L6 21Q12 23 18 21L16 9L18 15L22 14L20 5L15 2L10 11 M9 2L12 7 M8 12H16 M12 12L11 21',
  tunic: 'M6 3L9 2L12 6L15 2L18 3Q16 9 19 10L17 13L20 20L13 22L12 18L11 22L4 20L7 13L5 10Q8 9 6 3Z M7 13H17 M12 6V10',
  shirt: 'M8 3Q12 9 16 3L22 6L20 11L17 10V21H7V10L4 11L2 6Z M7 18H17',
  pants: 'M6 3H18L21 21H15L12 10L9 21H3Z M6 6H18 M12 6V10 M4 18H9 M15 18H20',
  skirt: 'M7 4H17Q18 12 22 19Q12 23 2 19Q6 12 7 4Z M7 7H17 M10 9L8 20 M14 9L16 20',
  cuff: 'M3 8Q5 4 12 4Q19 4 21 8V16Q12 23 3 16Z M3 8Q12 15 21 8 M6 11V17 M18 11V17 M12 12L14 15L12 18L10 15Z',
  ring: 'M6 5L9 2H15L18 5L12 11Z M6 5H18 M10 5L12 11L14 5 M8 8C1 12 5 22 12 22C19 22 23 12 16 8 M10 10C5 12 8 19 12 19C16 19 19 12 14 10',
  book: 'M2 5Q7 2 12 6Q17 2 22 5V19Q17 16 12 20Q7 16 2 19Z M12 6V20',
  status: 'M3 21H21 M6 17V11H9V17 M11 17V4H14V17 M16 17V8H19V17',
  skills: 'M2 22L16 8 M6 17L7 10L14 3L22 2L20 10L16 14H12L13 16Z',
  profile: 'M8 8C8 2 16 2 16 8C16 14 8 14 8 8Z M4 20Q5 14 12 14Q19 14 20 20Z',
  options: 'M2 6H13 M17 6H22 M2 12H6 M10 12H22 M2 18H13 M17 18H22 M13 4H17V8H13Z M6 10H10V14H6Z M13 16H17V20H13Z',
  help: 'M3 12C3 0 21 0 21 12C21 24 3 24 3 12Z M9 9Q9 6 12 6Q15 6 15 9Q15 11 12 12V14 M12 17V17.5',
  logout: 'M12 3H4V21H12 M10 12H22L17 7 M22 12L17 17',
  close: 'M5 5L19 19 M19 5L5 19',
  classic: 'M4 20V10C4 0 20 0 20 10V20H4Z M9 20V12Q12 8 15 12V20 M2 10H6 M18 10H22',
  list: 'M3 5H5 M9 5H21 M3 12H5 M9 12H21 M3 19H5 M9 19H21',
  peace: 'M4 21L16 9 M7 18Q6 5 21 3Q20 18 7 18Z M11 13V9 M11 13H16',
  virtue: 'M12 1L15 8L22 6L18 12L22 18L15 16L12 23L9 16L2 18L6 12L2 6L9 8Z M9 12L12 9L15 12L12 15Z',
  bag: 'M4 20V9Q4 5 8 5H16Q20 5 20 9V20Z M4 10H20 M9 5V2H15V5 M9 10V14H15V10',
};

const paths = equipmentPaths;
const cache = new Map();
export function paperdollSymbol(key, size = 25) {
  if (!cache.has(key)) cache.set(key, new GraphicsPath(paths[key]));
  const icon = new Graphics().path(cache.get(key)).stroke({
    width: size < 20 ? 2 : 1.4, color: 0xffffff, cap: 'round', join: 'round',
  });
  icon.scale.set(size / 24);
  return icon;
}
