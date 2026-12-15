import { Graphics, GraphicsPath } from 'pixi.js';

// Original 24-unit pen drawings. Only the bounded set of paths below is
// parsed and cached. Server captions and command arguments stay plain text.
const paths = {
  compass: 'M12 1V5 M12 19V23 M1 12H5 M19 12H23 M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12 M17 7L14 14L7 17L10 10Z M10 10L14 14',
  paw: 'M4 17Q4 14 10 10Q12 8 14 10Q20 14 20 17Q20 22 15 20Q12 19 9 20Q4 22 4 17Z M3 7Q0 9 4 12Q8 11 3 7Z M9 3Q5 3 8 8Q12 9 9 3Z M15 3Q19 3 16 8Q12 9 15 3Z M21 7Q24 9 20 12Q16 11 21 7Z',
  house: 'M2 12L12 3L22 12 M5 10V21H19V10 M10 21V14H14V21 M16 6V3H19V9 M11 10H13',
  person: 'M8 8Q8 3 12 3Q16 3 16 8Q16 13 12 13Q8 13 8 8Z M3 21Q3 16 8 15L12 19L16 15Q21 16 21 21Z',
  shield: 'M3 5L12 2L21 5V11Q21 17 12 22Q3 17 3 11Z M12 6V18 M8 10H16',
  spark: 'M10 2Q10 10 2 11Q10 12 10 21Q11 12 19 11Q11 10 10 2Z M18 2V7 M15.5 4.5H20.5 M19 16V20 M17 18H21',
  weather: 'M7 12A5 5 0 1 1 15 7 M10 1V3 M2 9H4 M4 3L6 5 M16 5L18 3 M8 20Q2 19 6 14Q8 12 10 13C12 6 20 9 19 14Q25 19 18 20Z',
  trophy: 'M6 3H18Q18 14 12 15Q6 14 6 3Z M6 6H2Q2 12 8 12 M18 6H22Q22 12 16 12 M12 15V20 M7 21H17',
  book: 'M12 6Q7 3 2 4V19Q7 18 12 21Q17 18 22 19V4Q17 3 12 6V21 M5 9L9 10 M15 10L19 9 M5 13L9 14 M15 14L19 13',
  quill: 'M3 22L17 8 M6 19Q3 7 21 2L20 9L15 12H19Q16 18 6 19Z',
  moon: 'M16 3A9 9 0 1 0 21 16A9 9 0 0 1 16 3Z M18 7V12 M15.5 9.5H20.5',
  tower: 'M3 21H21 M6 21L8 10H16L18 21 M5 10L12 2L19 10Z M11 21V16Q12 14 13 16V21 M12 2H17',
  market: 'M5 4H19L22 10Q20 14 17 11Q14 14 12 11Q9 14 7 11Q4 14 2 10Z M5 13V21H19V13 M5 16H19 M9 5L7 11 M15 5L17 11',
  arena: 'M3 3L7 4L20 20 M21 3L17 4L4 20 M12 18L18 12 M6 12L12 18 M3 18L6 21 M18 21L21 18',
  crypt: 'M3 21H21 M6 21V9C6 1 18 1 18 9V21 M9 10H15 M12 7V15',
  lantern: 'M10 5V3H14V5 M5 9L8 5H16L19 9Z M7 9L8 19H16L17 9 M6 21H18 M12 12V16',
  track: 'M9 4L15 6L16 4L22 6L20 10L16 9L14 13L21 19V21H9L7 16L5 18L2 15L7 11Z M7 16L14 13 M9 4L8 10',
  mask: 'M2 7Q7 5 12 9Q17 5 22 7L20 15Q17 20 12 16Q7 20 4 15Z M6 11L9 13 M15 13L18 11',
  tree: 'M12 2L5 11H8L3 18H21L16 11H19Z M12 18V22',
  ship: 'M3 16H21L18 20H6Z M12 16V2L20 13H12 M9 5L4 13H9Z',
  fire: 'M10 2C19 7 15 12 19 10C25 24 1 26 5 11L8 13Q13 10 10 2Z M12 14Q6 22 12 21Q18 21 12 14Z',
  bag: 'M8 7Q8 1 12 2Q16 1 16 7 M5 6H19L21 21H3Z M4 10Q12 16 20 10 M12 12V16',
  lock: 'M5 10H19V21H5Z M8 10V7Q8 3 12 3Q16 3 16 7V10 M12 14V17',
  lens: 'M3 10A7 7 0 1 0 17 10A7 7 0 1 0 3 10 M15 15L21 21',
  back: 'M11 5L4 12L11 19 M4 12H20',
  next: 'M13 5L20 12L13 19 M4 12H20',
  focus: 'M12 2V8 M12 16V22 M2 12H8 M16 12H22 M4 12A8 8 0 1 1 20 12A8 8 0 1 1 4 12',
  plan: 'M3 8L12 3L21 8L12 13Z M3 12L12 17L21 12 M3 16L12 21L21 16',
  sun: 'M7 12A5 5 0 1 1 17 12A5 5 0 1 1 7 12 M12 2V4 M12 20V22 M2 12H4 M20 12H22 M5 5L6 6 M18 18L19 19 M5 19L6 18 M18 6L19 5',
  dawn: 'M2 17H22 M6 20H18 M6 14A6 6 0 0 1 18 14 M12 2V5 M4 6L6 8 M20 6L18 8 M2 13H3 M21 13H22',
  dusk: 'M2 15H22 M7 15A5 5 0 0 1 17 15 M5 18H19 M9 21H15 M12 2V7 M9 5L12 8L15 5',
  rain: 'M6 15Q0 14 4 9L7 8Q12 0 17 8Q24 9 20 15Z M8 18L7 21 M13 18L12 21 M18 18L17 21',
  storm: 'M6 14Q0 13 4 8L7 7Q12 0 17 7Q24 8 20 14H18 M12 10L8 16H15L11 22',
  snow: 'M12 2V22 M3 7L21 17 M3 17L21 7 M9 4L12 7L15 4 M9 20L12 17L15 20 M4 11L7 9L7 5 M17 19V15L20 13 M4 13L7 15V19 M17 5V9L20 11',
  wind: 'M4 8H14Q18 7 16 4Q13 2 12 5 M2 12H19Q24 11 21 8 M5 16H14Q18 17 16 20Q13 22 12 19',
  heal: 'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
  rune: 'M4 12H19 M14 7L19 12L14 17',
};

const navigation = ['compass', 'paw', 'house', 'person', 'shield', 'spark', 'weather', 'trophy', 'book', 'quill'];
const named = new Map([
  ['Moonwell', 'moon'], ['Academy', 'tower'], ['Market', 'market'], ['Arena', 'arena'],
  ['Building plot', 'plan'], ['Crypt', 'crypt'], ['Lantern Row', 'lantern'], ['Stables', 'paw'],
  ['Endurance track', 'track'], ['Thieves guild', 'mask'], ['Open field', 'tree'], ['Sea trials', 'ship'],
  ['Ember Vault', 'fire'], ['Field guide', 'book'], ['Field kit', 'bag'], ['Search', 'lens'],
  ['Previous', 'back'], ['Next', 'next'], ['Rename', 'quill'], ['Restore vitals', 'heal'],
  ['Visit district', 'compass'], ['Back to travel', 'back'], ['Architect workshop', 'plan'],
  ['Resurrect', 'heal'], ['Test death', 'crypt'], ['Find a skill by name', 'lens'],
  ['All districts', 'compass'], ['Systems', 'book'], ['Character', 'person'], ['Challenges', 'trophy'],
  ['Housing', 'house'], ['Weather', 'weather'], ['Magic', 'spark'], ['Equipment', 'shield'],
  ['Visit Lantern Row', 'lantern'], ['Lighting guide', 'book'], ['Lamps off', 'moon'],
  ['Sunrise', 'dawn'], ['Noon', 'sun'], ['Sunset', 'dusk'], ['Midnight', 'moon'],
  ['Clear', 'sun'], ['Rain', 'rain'], ['Storm', 'storm'], ['Gathering storm', 'weather'],
  ['Snow', 'snow'], ['Blizzard', 'wind'],
]);

export function workbenchSymbol(section, id, label) {
  if (id >= 10 && id <= 19) return navigation[id - 10];
  if (named.has(label)) return named.get(label);
  if (/^(Back to|Choose a different|Choose another|Undo)/i.test(label)) return 'back';
  if (/^(Arena ·|Manage waves)/.test(label)) return 'arena';
  if (/^Point ·|cursor/.test(label)) return 'focus';
  if (/^Lamps/.test(label)) return 'lantern';
  if (section === 12) return /grass|Visit/.test(label) ? 'compass' : 'house';
  return 'rune';
}

const pathsByKey = new Map();
export function workbenchIcon(symbol) {
  if (!pathsByKey.has(symbol)) pathsByKey.set(symbol, new GraphicsPath(paths[symbol]));
  const mark = new Graphics().path(pathsByKey.get(symbol)).stroke({
    width: 1.8, color: 0xffffff, cap: 'round', join: 'round',
  });
  mark.eventMode = 'none';
  mark.scale.set(0.84);
  mark.position.set(2, 1);
  return mark;
}
