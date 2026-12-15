// Coordinates relative to Moonwell. The open building plot and all original
// teleport pads stay clear. No terrain changes or climate overrides on login.
export const climates = [
  { id: 'dunes', name: 'Amber dunes', x: -69, y: 68, hour: 15, weather: 254 },
  { id: 'frost', name: 'Frost hollow', x: -47, y: 68, hour: 9, weather: 2 },
  { id: 'marsh', name: 'Emerald marsh', x: -25, y: 68, hour: 23, weather: 0 },
  { id: 'grove', name: 'Whispering grove', x: -3, y: 68, hour: 5, weather: 254 },
];
export function plantClimates(free, place) {
  for (const [i, d] of climates.entries()) {
    for (let dx = -9; dx <= 9; dx++)
      for (let dy = -9; dy <= 9; dy++) {
        const x = d.x + dx,
          y = d.y + dy;
        const n = ((dx + 32) * 223 + (dy + 18) * 133 + dx * dy * 37 + i * 29) >>> 0;
        const r = dx * dx + dy * dy;
        if (!free(x, y) || !r || r > 68 + (n % 18)) continue;
        const put = (id, props) => place(x, y, id, { kind: 'static', ...props });
        const path = Math.abs(dx) < 2 || Math.abs(dy) < 2;
        if (i === 0) put(0x525 + (n % 4));
        if (i === 1) put(0x17bd + (n % 4));
        if (i === 2) put(path ? 0x519 + (n % 4) : 0x320d + (n % 5));
        if (i === 3 && path) put(0x515 + (n % 4));
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) {
          put(0xb20, { light: 1, name: d.name + ' lantern' });
          continue;
        }
        if (path) continue;
        if (i === 0 && n % 7 === 0) put([0xd25, 0xd26, 0xd27, 0xc95, 0xc99][n % 5]);
        if (i === 1) {
          if (dx === -3 && dy === -3) put(0x2328);
          else if (r > 29 && n % 6 === 0) {
            put(0xcd6);
            put(0xcd7, { hue: 0x481 });
          }
        }
        if (i === 2 && n % 5 === 0) put([0xd05, 0xca1, 0xd0c, 0xcf8][n % 4]);
        if (i === 3) {
          if (r > 24 && n % 6 === 0) {
            put(0xd94);
            put(0xd95);
          } else if (n % 4 === 0) put([0xc4a, 0xc9f, 0xd0d][n % 3]);
        }
      }
  }
}
