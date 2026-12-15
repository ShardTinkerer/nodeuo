// A 7×7 game board rendered only with classic tilepichue directives.
// The same cells are used for navigation, room editing and co-op puzzles.
const props = [
  null,
  [0xa97, 22, 74],
  [0xc37, 22, 16],
  [0x1f14, 22, 7],
  [0x1224, 22, 19],
  [0xa15, 22, 22],
  [0x14f5, 22, 9],
  [0xeb1, 41, 41],
  [0xe2d, 22, 11],
  [0x17cf, 22, 22],
  [0x277, 22, 34],
  [0x1bd7, 22, 12],
  [0x1940, 22, 27],
  [0x1225, 22, 20],
  [0x1b7a, 22, 12],
  [0xdb, 22, 46],
  [0x11b, 22, 84],
  [0xc9a, 19, 51],
  [0x14f7, 22, 36],
  [0x45b, 22, 32],
  [0x1aa4, 22, 9],
  [0x459, 22, 32],
  [0x17d0, 22, 22],
];
const floorArt = [0x519, 0x4fc, 0x495, 0x50e];
export function board(tile, { cells, style = 0 }, position = -1, visitors = []) {
  for (let n = 0; n < 49; n++) {
    const col = n % 7,
      row = Math.floor(n / 7);
    const x = 172 + (col - row) * 22,
      y = 184 + (row + col) * 13;
    tile(
      x - 22,
      y - 22,
      floorArt[style],
      n === position ? 0x35 : visitors.includes(n) ? 0x489 : [0, 0x59d, 0x482, 0x489][style],
    );
    const art = props[cells[n]];
    if (art) tile(x - art[1], y - art[2], art[0]);
  }
  for (const n of new Set([...visitors, position])) {
    if (n < 0) continue;
    const col = n % 7,
      row = Math.floor(n / 7);
    tile(150 + (col - row) * 22, 170 + (row + col) * 13, 0xf26, n === position ? 0x35 : 0x489);
  }
}
export const city = (future = false, restored = false) => ({
  style: future && !restored ? 2 : 0,
  cells:
    future && !restored
      ? {
          0: 10,
          1: 11,
          2: 10,
          3: 12,
          4: 10,
          5: 10,
          6: 13,
          7: 10,
          8: 3,
          11: 11,
          12: 3,
          14: 10,
          19: 12,
          21: 11,
          24: 8,
          31: 11,
          35: 10,
          40: 3,
          42: 10,
          46: 10,
          48: 10,
        }
      : {
          0: 15,
          1: 15,
          2: 15,
          3: 5,
          4: 16,
          5: 17,
          6: 17,
          7: 15,
          8: 14,
          12: 14,
          14: 15,
          16: 2,
          18: 2,
          21: 5,
          24: restored ? 9 : 8,
          30: 2,
          32: 2,
          35: 16,
          40: 3,
          42: 17,
          44: 19,
          46: 18,
          48: 20,
        },
});
export const scenery = [
  city(),
  {
    style: 1,
    cells: {
      0: 4,
      1: 2,
      2: 2,
      3: 5,
      4: 2,
      5: 2,
      6: 4,
      8: 5,
      10: 3,
      11: 2,
      14: 2,
      17: 9,
      21: 2,
      24: 3,
      31: 3,
      42: 2,
      48: 2,
    },
  },
  {
    style: 2,
    cells: {
      0: 4,
      2: 5,
      3: 6,
      4: 5,
      6: 4,
      8: 8,
      12: 8,
      14: 5,
      17: 9,
      21: 13,
      28: 5,
      30: 2,
      32: 2,
      36: 8,
      40: 8,
      42: 4,
      48: 4,
    },
  },
  {
    style: 3,
    cells: {
      0: 1,
      1: 1,
      2: 1,
      3: 5,
      4: 1,
      5: 1,
      6: 1,
      7: 1,
      12: 4,
      14: 1,
      20: 5,
      21: 5,
      24: 3,
      28: 1,
      31: 8,
      35: 1,
      42: 1,
      48: 6,
    },
  },
];
