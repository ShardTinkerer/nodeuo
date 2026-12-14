// Per-gump interior rect — the rectangular area inside each container
// art where items are visually allowed to sit. Mirrors CUO's
// `ContainerManager.cs` `_data` table. Coordinates are LOCAL to the
// container's gump sprite (top-left of the art at 0,0). Containers
// not listed fall back to the full chrome rect (legacy behaviour);
// `_resolveInterior()` also has heuristics for unknown ids. User
// asked to "dostosuj inne kontenery: skrzynia, bank, woreczek" so
// every container art now sets its drop area to the visible bag/bin
// interior, not the wood frame / lid / handles.
const CONTAINER_INTERIOR = {
  // Backpack / cloth bag family ----------------------------------------
  0x003C: { x: 44, y: 65,  w: 142, h: 94 },   // standard backpack
  0x775E: { x: 44, y: 65,  w: 142, h: 94 },   // suede backpack
  0x7760: { x: 44, y: 65,  w: 142, h: 94 },   // polar bear backpack
  0x7762: { x: 44, y: 65,  w: 142, h: 94 },   // ghoul skin backpack
  0x003D: { x: 29, y: 34,  w: 108, h: 94 },   // small bag
  0x003E: { x: 33, y: 36,  w: 109, h: 58 },   // pouch
  0x003F: { x: 19, y: 47,  w: 163, h: 60 },   // square cloth pouch
  0x004A: { x: 18, y: 105, w: 142, h: 65 },   // leather / cloth bag (wide)
  0x004B: { x: 16, y: 51,  w: 159, h: 54 },   // book / journal container
  // Wooden / metal chest + box family ---------------------------------
  0x0040: { x: 16, y: 51,  w: 145, h: 79 },   // wooden box (small)
  0x0041: { x: 35, y: 38,  w: 110, h: 80 },   // small wooden crate
  0x0042: { x: 18, y: 105, w: 162, h: 65 },   // wooden box (large)
  0x0043: { x: 16, y: 51,  w: 168, h: 73 },   // metal chest
  0x0044: { x: 20, y: 10,  w: 170, h: 100 },  // metal locked chest
  0x0048: { x: 16, y: 51,  w: 168, h: 73 },   // wooden chest
  0x0049: { x: 20, y: 10,  w: 150, h: 90 },   // small chest / gold chest
  0x004C: { x: 18, y: 105, w: 162, h: 65 },   // covered chest
  0x004D: { x: 18, y: 105, w: 162, h: 65 },   // drawer
  0x004E: { x: 16, y: 47,  w: 147, h: 60 },   // drawer
  0x004F: { x: 16, y: 47,  w: 147, h: 60 },   // armoire / drawer
  0x0050: { x: 18, y: 105, w: 162, h: 65 },   // chess board container
  0x0051: { x: 18, y: 105, w: 162, h: 65 },   // jewelry / chess
  0x009B: { x: 18, y: 105, w: 145, h: 75 },   // generic chest (custom shards)
  0x09A8: { x: 18, y: 105, w: 127, h: 55 },   // metal chest (gold-rim)
  0x09AA: { x: 18, y: 105, w: 127, h: 55 },   // wooden chest (alt)
  // Tall storage hoppers share the same narrow opening.
  0x06D3: { x: 10, y: 65, w: 115, h: 95 },
  0x06D4: { x: 10, y: 65, w: 115, h: 95 },
  0x06D5: { x: 10, y: 65, w: 115, h: 95 },
  0x06D6: { x: 10, y: 65, w: 115, h: 95 },
  // Compact caskets and travelling chests.
  0x266A: { x: 16, y: 51, w: 168, h: 73 },
  0x266B: { x: 16, y: 51, w: 168, h: 73 },
  0x2A63: { x: 60, y: 33, w: 400, h: 315 }, // crystal reliquary
  0x4D0C: { x: 25, y: 65, w: 195, h: 90 },
  0x777A: { x: 32, y: 40, w: 152, h: 76 },  // gift packing case
  0x9CD9: { x: 10, y: 10, w: 150, h: 95 },
  // Estate trays share the same interior within their 601 × 373 sprites.
  0x9CDB: { x: 50, y: 60, w: 498, h: 248 },
  0x9CDD: { x: 50, y: 60, w: 498, h: 248 },
  0x9CDF: { x: 50, y: 60, w: 498, h: 248 },
  0x9CE3: { x: 50, y: 60, w: 498, h: 248 },
  0x9CE4: { x: 44, y: 65, w: 142, h: 94 },  // explorer pack
  0x9CE5: { x: 44, y: 65, w: 142, h: 94 },  // leather case
  // Bank box — most shards send 0x003C (backpack art), some use 0x09B6
  // (vault). Both rects below match CUO's BankGump bounds.
  0x09B6: { x: 18, y: 30,  w: 175, h: 100 },  // bank-vault style
  // Corpse art — CUO ships 0x0009 as the body container; some shards
  // use 0x009B as a "decay corpse" alt sprite.
  0x0009: { x: 20, y: 85,  w: 104, h: 111 },
};

// Cargo well of each painted container in fractional sprite coordinates.
const ORIGINALS_CONTAINER_INTERIOR = {
  0x0009: [.16, .28, .68, .60],
  0x0042: [.11, .42, .78, .35],
  0x0044: [.09, .23, .83, .54],
  0x0048: [.11, .24, .78, .49],
  0x004b: [.09, .21, .82, .53],
  0x004c: [.09, .36, .82, .47],
  0x004d: [.28, .20, .64, .49],
  0x004e: [.12, .18, .76, .67],
  0x004f: [.13, .20, .74, .64],
  0x0047: [.24, .22, .52, .24],
  0x0050: [.26, .23, .60, .20],
  0x0051: [.11, .26, .78, .49],
  0x0102: [.20, .24, .60, .42],
  0x0103: [.19, .09, .49, .13],
  0x0104: [.12, .28, .76, .29],
  0x0105: [.12, .27, .76, .30],
  0x0106: [.12, .29, .76, .27],
  0x0107: [.12, .26, .76, .31],
  0x0108: [.17, .25, .66, .30],
  0x0109: [.12, .27, .76, .28],
  0x010a: [.12, .28, .76, .26],
  0x010b: [.12, .23, .76, .50],
  0x010c: [.12, .25, .76, .30],
  0x010d: [.12, .33, .76, .37],
  0x010e: [.12, .28, .76, .26],
  0x0116: [.21, .27, .58, .45],
  0x011a: [.19, .30, .62, .54],
  0x011b: [.15, .26, .70, .31],
  0x011c: [.16, .43, .68, .15],
  0x011d: [.16, .41, .68, .15],
  0x011e: [.13, .30, .74, .34],
  0x011f: [.20, .29, .60, .26],
  0x0120: [.25, .42, .50, .22],
  0x0121: [.26, .36, .48, .23],
  0x0122: [.18, .24, .64, .28],
  0x0123: [.25, .23, .50, .56],
  0x0484: [.20, .39, .60, .34],
  0x058e: [.17, .39, .66, .43],
};

/** Resolve the interior rect for a given container gump id. Falls
 *  back to a sensible inset when the id isn't in the table — most
 *  unknown server-shipped containers use a roughly-centred interior
 *  with ~16 px chrome padding on all sides. */
export function resolveContainerInterior(gumpId, naturalW, naturalH, originals = false) {
  const well = originals && ORIGINALS_CONTAINER_INTERIOR[gumpId];
  if (well && naturalW && naturalH) {
    const [x, y, w, h] = well;
    return { x: Math.round(x * naturalW), y: Math.round(y * naturalH),
      w: Math.round(w * naturalW), h: Math.round(h * naturalH) };
  }
  const explicit = CONTAINER_INTERIOR[gumpId];
  if (explicit) return explicit;
  if (!naturalW || !naturalH) return null;
  const inset = 16;
  return {
    x: inset,
    y: inset,
    w: Math.max(0, naturalW  - inset * 2),
    h: Math.max(0, naturalH - inset * 2),
  };
}
