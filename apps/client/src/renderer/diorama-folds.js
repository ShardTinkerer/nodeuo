// Elliptical sections crossing a joint. Reuse the sleeve's existing loops,
// turning the rings around the hinge and gathering the cloth on its inside.
// The optional last two values give a ridge height and its diagonal bias.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const length = Math.hypot(...v);
  return length > 1e-6 ? v.map((x) => x / length) : null;
};
const axis = (p, q) => unit(q.map((v, k) => v - p[k]));

export function jointFolds(r, rows, joint, color, mat, sides) {
  if (!r.surface || (mat !== 15 && mat !== 37)) return false;
  const pivot = rows[joint][0];
  const upper = axis(rows[0][0], pivot);
  const lower = axis(pivot, rows.at(-1)[0]);
  if (!upper || !lower) return false;
  const [x, y, z] = upper;
  const front = unit([0, z, -y]) ?? [0, 0, 1];
  const across = [front[1] * z - front[2] * y, front[2] * x, -front[1] * x];
  const cos = Math.min(1, Math.max(-1, dot(upper, lower)));
  const inward = unit(lower.map((v, k) => v - upper[k] * cos)) ?? front;
  const acrossLoad = dot(across, inward),
    frontLoad = dot(front, inward);
  const bend = Math.acos(cos);
  const tension = Math.min(1, bend * 0.84);
  const grain = mat === 37 ? 0.81 : 1;
  const columns = Array.from({ length: sides }, (_, i) => {
    const theta = ((i + 0.5) * Math.PI * 2) / sides;
    const a = -Math.sin(theta),
      b = Math.cos(theta);
    const pressure = (a * acrossLoad + b * frontLoad) * tension;
    return [a, b, grain * (0.62 + 0.25 * tension + 0.61 * pressure)];
  });
  const rings = rows.map(([p, w, d = w, ridge = 0, slant = 0], j) => {
    // Spread the bend over adjacent rings. The cloth rotates with the
    // lower limb while the crease stays in the elbow or knee hollow.
    const tilt = bend * Math.max(0, Math.min(1, 0.5 + (j - joint) * 0.2));
    const turn = Math.cos(tilt) - 1,
      tuck = Math.sin(tilt);
    return columns.map(([a, b, load]) => {
      const rx = a * (w + ridge * load);
      const rz = b * (d + ridge * load);
      const along = slant * (a + 0.47 * b);
      const side = rx * acrossLoad + rz * frontLoad;
      const axial = along - side * tuck,
        turnIn = side * turn;
      return [
        p[0] + across[0] * rx + front[0] * rz + x * axial + inward[0] * turnIn,
        p[1] + across[1] * rx + front[1] * rz + y * axial + inward[1] * turnIn,
        p[2] + across[2] * rx + front[2] * rz + z * axial + inward[2] * turnIn,
      ];
    });
  });
  r.surface(rings, color, mat, true);
  return true;
}
