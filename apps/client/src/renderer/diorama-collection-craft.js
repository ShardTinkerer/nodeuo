// Shared construction methods for loose inventory pieces. Coordinates are in
// tiles. Keep the same outline at a distance, omitting joints and small inlays.
export const wood = 0x875538,
  dark = 0x402c25,
  ivory = 0xe5cc98,
  gold = 0xc5934a,
  iron = 0x808689,
  bronze = 0x987044,
  stone = 0x928576,
  slate = 0x544f50,
  jade = 0x528965,
  red = 0x9e4541,
  ocean = 0x43838f,
  paper = 0xe0c582;
export const sides = [-1, 1];
const enamel = [0x92bcd0, 0x966ba2, 0xc97961, 0x69aea7, 0xd5a645, 0xbe536c, 0x769654];

export function crafter(r, o, near) {
  const { taper, link } = r;
  const accent = o.color ?? enamel[o.id % enamel.length];
  const n = near ? 10 : 5;
  function round(x, y, z, rx, ry, rz, c, m = 0) {
    if (near) r.oval(x, y, z, rx, ry, rz, c, m, Math.max(rx, ry, rz) > 0.07 ? 9 : 6);
    else taper(x, y - ry, z, rx, rz, rx * 0.6, rz * 0.6, ry * 2, c, m, 4);
  }
  function disc(x, y, z, w, h, c, m = 0, d = w) {
    taper(x, y, z, w, d, w, d, h, c, m, n);
  }
  function line(a, b, thick, c, m = 0, end = thick) {
    link(a, b, thick, end, c, m, near ? 5 : 3);
  }
  function ring(x, y, z, rx, rz, size, c, m = 0, upright = false) {
    let a;
    for (let i = 0; i <= n; i++) {
      const u = (i * Math.PI * 2) / n;
      const v = Math.sin(u) * rz;
      const b = [x + Math.cos(u) * rx, y + (upright ? v : 0), z + (upright ? 0 : v)];
      if (i) line(a, b, size, c, m);
      a = b;
    }
  }
  return { ...r, round, disc, line, ring, accent, n, near, id: o.id, name: o.name ?? '', dye: o.color };
}
