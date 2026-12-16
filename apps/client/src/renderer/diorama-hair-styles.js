// Equipment carries a static graphic, not an animation or paperdoll gump ID.
// Most hair entries have no tiledata name. Classify them before using the
// optional description supplied by costumes and custom shards.
const haircuts = {
  0x203b: 'short',
  0x203c: 'long',
  0x203d: 'pony',
  0x2044: 'mohawk',
  0x2045: 'pageboy',
  0x2046: 'buns',
  0x2047: 'afro',
  0x2048: 'receding',
  0x2049: 'pigtails',
  0x204a: 'topknot',
  0x2fbf: 'medium',
  0x2fc0: 'feather',
  0x2fc1: 'short',
  0x2fc2: 'mullet',
  0x2fcc: 'flower',
  0x2fcd: 'long',
  0x2fce: 'knot',
  0x2fcf: 'braid',
  0x2fd0: 'bun',
  0x2fd1: 'spiked',
  0x2fd2: 'long',
  // Closest silhouettes for newer styles, grouped by race and sex.
  0xa1a4: 'mullet',
  0xa1a5: 'afro',
  0xa1a6: 'receding',
  0xa1a7: 'short',
  0xa1ac: 'braid',
  0xa1ad: 'medium',
  0xa1ae: 'pigtails',
  0xa1af: 'buns',
  0xa1b0: 'short',
  0xa1b1: 'spiked',
  0xa1b2: 'feather',
  0xa1b3: 'medium',
  0xa1b4: 'pony',
  0xa1b5: 'topknot',
  0xa1b6: 'long',
  0xa1b7: 'braid',
};

const beards = {
  0x203e: 'long',
  0x203f: 'short',
  0x2040: 'goatee',
  0x2041: 'moustache',
  0x204b: 'trimmed',
  0x204c: 'full',
  0x204d: 'vandyke',
  0x567f: 'long',
  0x5680: 'short',
  0x5681: 'goatee',
  0x5682: 'moustache',
  0xa1a8: 'full',
  0xa1a9: 'moustache',
  0xa1aa: 'trimmed',
  0xa1ab: 'vandyke',
};

// Some clients store the same jaw horns on layer 11, others on layer 16.
const horns = (id) =>
  (id >= 0x4258 && id <= 0x425f) ||
  id === 0x4261 ||
  id === 0x4262 ||
  (id >= 0x4273 && id <= 0x4275) ||
  id === 0x42aa ||
  id === 0x42ab ||
  (id >= 0x42ad && id <= 0x42b1) ||
  (id >= 0xa1b8 && id <= 0xa1c3);

function description(item) {
  return (item.name ?? '').toLowerCase().replace(/[_-]/g, ' ').trim();
}

export function hairStyle(item) {
  if (!item || item.id === 0) return 'none';
  const known = haircuts[item.id];
  if (known) return known;
  if (horns(item.id)) return 'horns';
  const name = description(item);
  if (/^(none|bald|shaved|no hair)$/.test(name)) return 'none';
  if (/horn/.test(name)) return 'horns';
  if (/krish?na|top ?knot/.test(name)) return 'topknot';
  if (/pig ?tails?|twin ?tails?/.test(name)) return 'pigtails';
  if (/pony/.test(name)) return 'pony';
  if (/braid|plait/.test(name)) return 'braid';
  if (/page ?boy/.test(name)) return 'pageboy';
  if (/feather/.test(name)) return 'feather';
  if (/medium|mid ?long/.test(name)) return 'medium';
  if (/knob|knot/.test(name)) return 'knot';
  if (/spik/.test(name)) return 'spiked';
  return name.match(/mohawk|mullet|buns?|flower|afro|receding|long/)?.[0] ?? 'short';
}

export function beardStyle(item) {
  if (!item || item.id === 0) return 'none';
  const known = beards[item.id];
  if (known) return known;
  if (horns(item.id)) return 'horns';
  const name = description(item);
  if (/^(none|clean shaven|shaved|no beard)$/.test(name)) return 'none';
  if (/horn/.test(name)) return 'horns';
  if (/van ?dyke/.test(name)) return 'vandyke';
  if (/goatee/.test(name)) return 'goatee';
  if (/full|medium ?long/.test(name)) return 'full';
  if (/long/.test(name)) return 'long';
  if (/trim|medium ?short|mo?ustache.*beard|beard.*mo?ustache/.test(name)) return 'trimmed';
  if (/mo?ustache/.test(name)) return 'moustache';
  return 'short';
}

// Include both directions of flippable graphics. Keep the model and its
// coverage on the same path so a renamed visor still hides the chin.
const headgear = new Map();
function register(shape, ids) {
  for (const id of ids) headgear.set(id, shape);
}
register('glasses', [0x2fb8, 0x3172]);
register('circlet', [0x2305, 0x2306, 0x268b, 0x268c, 0x2b6e, 0x2b6f, 0x2b70, 0x3165, 0x3166, 0x3167]);
register(
  'cap',
  [
    0x153f, 0x1540, 0x1543, 0x1544, 0x1715, 0x1719, 0x1db9, 0x1dba, 0x2691, 0x2692, 0x269d, 0x269e, 0x781a,
    0xa28f, 0xa290,
  ],
);
register('hat', [0x1713, 0x1714, 0x9ef9, 0x9efa, 0x9f47, 0x9f48, 0xb40a]);
register('straw', [0x1716, 0x1717, 0x2798, 0x27e3]);
register('wizard', [0x1718]);
register('feathered', [0x171a]);
register('tricorne', [0x171b]);
register('jester', [0x171c, 0x172e]);
register('hood', [0x4b9e, 0x4b9f, 0x4ba0, 0x9f3f, 0x9f40, 0xa410, 0xa411]);
register('veil', [0x26a3, 0x26a4, 0x278e, 0x278f, 0x27d9, 0x27da]);
register('pelt', [0x1545, 0x1546, 0x1547, 0x1548, 0x26a1, 0x26a2, 0xa42b, 0xa42c]);
register('mask', [0x141b, 0x141c, 0x1549, 0x154a, 0x154b, 0x154c, 0xa1c7, 0xa1c8, 0xa3ea]);
register(
  'horned',
  [
    0x140c, 0x140d, 0x1f0b, 0x1f0c, 0x236c, 0x236d, 0x268d, 0x268e, 0x2778, 0x2785, 0x2789, 0x27c3, 0x27d0,
    0x27d4,
  ],
);
register('winged', [0x2689, 0x268a, 0x2b71, 0x2b72, 0x2b73, 0x3168, 0x3169, 0x316a]);
register(
  'helmet',
  [
    0x13bb, 0x13c0, 0x140a, 0x140b, 0x2774, 0x2775, 0x2776, 0x2777, 0x2781, 0x2784, 0x27bf, 0x27c0, 0x27c1,
    0x27c2, 0x27cc, 0x27cf, 0x2b10, 0x2b11, 0x7828, 0x782d, 0xa7de, 0xa7df,
  ],
);
register(
  'closed',
  [
    0x1408, 0x1409, 0x140e, 0x140f, 0x1412, 0x1419, 0x1451, 0x1456, 0x2645, 0x2646, 0x268f, 0x2690, 0xae9d,
    0xaeac, 0xaebb, 0xaeca, 0xb2c7,
  ],
);

export function headwearType(item) {
  if (!item || item.id === 0) return 'none';
  const shape = headgear.get(item.id);
  if (shape) return shape;
  const name = description(item);
  if (/garland|circlet|tiara|crown|hachimaki|headband/.test(name)) return 'circlet';
  if (/glasses|spectacles|goggles/.test(name)) return 'glasses';
  if (/ninja|face veil/.test(name)) return 'veil';
  if (/kitsune|(?:bear|deer|feathered) mask/.test(name)) return 'pelt';
  if (/mask/.test(name)) return 'mask';
  if (/robin hood/.test(name)) return 'cap';
  if (/hood|shroud/.test(name)) return 'hood';
  if (/wizard/.test(name)) return 'wizard';
  if (/open face|raised visor|visor up|hatsuburi|jingasa/.test(name)) return 'helmet';
  if (/close|visor|full helm|plate|bascinet|mempo|dragon|bone helm/.test(name)) return 'closed';
  if (/wing|raven|vulture/.test(name)) return 'winged';
  if (/norse|horn|kabuto|orc helm/.test(name)) return 'horned';
  if (/helm|coif/.test(name)) return 'helmet';
  if (/jester/.test(name)) return 'jester';
  if (/tricorne|pirate/.test(name)) return 'tricorne';
  if (/cap|bandana|bonnet/.test(name)) return 'cap';
  if (/straw|kasa/.test(name)) return 'straw';
  if (/feather/.test(name)) return 'feathered';
  return 'hat';
}

export function headCover(item) {
  switch (headwearType(item)) {
    case 'none':
    case 'circlet':
    case 'glasses':
      return 'none';
    case 'closed':
    case 'veil':
    case 'mask':
      return 'closed';
    case 'helmet':
    case 'winged':
    case 'horned':
    case 'hood':
    case 'pelt':
      return 'helm';
    default:
      // A replacement mesh need not follow the dimensions of our cap.
      return item.custom ? 'helm' : 'cap';
  }
}
