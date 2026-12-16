// Particle overlays for already projected, negotiated NodeUO effects.
// Share the existing depth-tested glow buffer and the four local lights.
// Spend at most 900 points on the validated scene.
import { addBurst } from './diorama-sorcery.js';
const TAU = Math.PI * 2;
const glass = [
  [0.4, 0.93, 0.9],
  [1, 0.76, 0.28],
  [1, 0.36, 0.57],
  [0.53, 0.58, 1],
  [0.67, 1, 0.52],
];
const [teal, amber, , indigo] = glass;
const ivory = [1, 0.92, 0.71];

// A public phase change can ring the player's immediate surroundings.
// Do not read event text, positions, custom environment data or objectives.
export function phaseChange(payload, player, map, previous) {
  const event = payload?.ok && payload.event;
  if (event?.status === 'withdrawn' && event.id === previous?.id) return null;
  if (
    !player ||
    !event ||
    !['active', 'completed'].includes(event.status) ||
    typeof event.id !== 'string' ||
    !event.id ||
    event.id.length > 96 ||
    !Number.isSafeInteger(event.revision) ||
    event.revision < 1 ||
    (event.status === 'active' &&
      (!Array.isArray(event.phases) ||
        event.phases.length > 64 ||
        typeof event.currentPhase !== 'string' ||
        !event.phases.some((row) => row?.id === event.currentPhase))) ||
    event.startsAt > Date.now() ||
    (event.endsAt && event.endsAt < Date.now()) ||
    (previous?.id === event.id && previous.revision >= event.revision)
  )
    return previous;
  const start = performance.now();
  return {
    id: event.id,
    revision: event.revision,
    finale: event.status === 'completed',
    x: player.x,
    y: player.y,
    z: player.z,
    map,
    start,
    expires: start + 3500,
  };
}

export function paintArcana(stage, phase, origin, now, reduced, buffer, start, bursts = []) {
  const end = Math.min(buffer.length, start + 900 * 8);
  let offset = start;
  const dot = (x, y, z, ink, width, opacity) => {
    if (offset >= end || opacity <= 0) return;
    buffer[offset++] = x;
    buffer[offset++] = y;
    buffer[offset++] = z;
    buffer[offset++] = ink[0];
    buffer[offset++] = ink[1];
    buffer[offset++] = ink[2];
    buffer[offset++] = width;
    buffer[offset++] = opacity;
  };
  const visible = (row) =>
    row.map === origin.map &&
    now < row.expires &&
    Math.max(Math.abs(row.x - origin.ox), Math.abs(row.y - origin.oz)) <= (origin.half ?? 18);
  const circle = (x, y, z, r, count, colour, fade, angle = 0) => {
    for (let i = 0; i < count; i++) {
      const a = angle + (TAU * i) / count;
      dot(x + Math.cos(a) * r, y, z + Math.sin(a) * r, colour, i % 4 ? 0.1 : 0.17, fade);
    }
  };

  if (phase && visible(phase)) {
    const x = phase.x - origin.ox,
      z = phase.y - origin.oz,
      y = (phase.z - origin.height) / 7;
    const t = reduced ? 0.45 : Math.max(0, (now - phase.start) / 3500);
    const fade = reduced ? 0.6 : Math.sin(Math.PI * t);
    const colour = phase.finale ? amber : indigo;
    // A widening constellation for a new act. Its closing cadence descends
    // towards the ground. Both stay clear of the centre of the first-person view.
    for (let i = 0; i < 36; i++) {
      const a = (TAU * i) / 36 + t * 0.33;
      const r = 2.6 + t * 1.2 + 0.4 * Math.cos(6 * a);
      const h = (phase.finale ? 1 - t : t) * (1.7 + 1.2 * Math.cos(i * 3.2) ** 2);
      const sx = x + r * Math.cos(a),
        sz = z + r * Math.sin(a);
      dot(sx, y + h, sz, i % 3 ? colour : ivory, 0.16, fade);
      if (!reduced) dot(sx, y + h + (phase.finale ? 0.12 : -0.12), sz, colour, 0.11, fade * 0.65);
    }
  }
  if (!stage) return offset;
  for (const row of stage.cues.values()) {
    if (offset >= end) break;
    if (!visible(row)) continue;
    const x = row.x - origin.ox,
      z = row.y - origin.oz,
      y = (row.z - origin.height) / 7;
    const t = reduced ? 0 : Math.max(0, (now - row.start) * 0.001);
    if (row.kind === 'lantern') {
      // Two successive chimes starting at the lamp glass, then rising ash.
      const h = y + 2.6,
        fade = Math.min(1, (row.expires - now) / 900);
      dot(x, h, z, amber, 0.9, fade * 0.85);
      if (reduced) continue;
      for (const delay of [0, 0.64]) {
        const f = (t - delay) / 1.9;
        if (f >= 0 && f < 1) circle(x, h + f * 0.42, z, 0.16 + 1.9 * f, 64, amber, (1 - f) * 0.92);
      }
      for (let i = 0; i < 42; i++) {
        const f = (i * 0.618 + t * 0.44) % 1,
          a = i * 2.4 + t;
        dot(
          x + Math.cos(a) * f,
          h + f * 1.8,
          z + Math.sin(a) * f,
          i % 4 ? amber : ivory,
          0.09,
          (1 - f) * fade,
        );
      }
      continue;
    }
    const gate = row.kind === 'portal';
    const passage = gate || row.kind === 'guide';
    if (!reduced && passage)
      addBurst(
        bursts,
        [x, y + 0.61, z],
        teal,
        Math.min(1, (row.expires - now) / 650) * (1.14 + 0.11 * Math.cos(t * 3)),
      );
    circle(x, y + (gate ? 0.38 : 0.09), z, passage ? 0.65 : 0.46, 28, passage ? teal : amber, 0.74, t * 0.18);
    if (passage) {
      // Interlocking lunar arcs remain legible when seen edge-on.
      for (let i = 0; i < 72; i++) {
        const a = (TAU * i) / 72 + t * 0.42;
        const u = Math.cos(a) * (gate ? 0.9 : 0.68);
        const v = Math.sin(a * 2) * 0.27;
        const h = y + (gate ? 1.637 + 1.31 * Math.sin(a) : 1.21 + 1.11 * Math.sin(a));
        dot(x + u, h, z + v, i % 6 ? teal : ivory, 0.13, 0.88);
        dot(x - v, h, z + u, indigo, 0.12, 0.68);
      }
    }
    if (!row.actor || reduced) continue;
    // Filaments trace the waking figure. A quiet seal remains at its feet.
    const strength = Math.max(0, 1 - t / 2.8);
    if (strength > 0)
      for (let i = 0; i < 54; i++) {
        const a = i * 0.32 + t * 3.2;
        dot(
          x + Math.cos(a) * 0.43,
          y + i * 0.032,
          z + Math.sin(a) * 0.43,
          i % 5 ? amber : ivory,
          0.1,
          strength,
        );
      }
  }

  for (const row of stage.surfaces.values()) {
    if (offset >= end) break;
    if (!visible(row)) continue;
    const x = row.x - origin.ox,
      z = row.y - origin.oz,
      y = (row.z - origin.height) / 7 + 0.086;
    const fade = Math.min(1, (row.expires - now) / 700);
    const colour = glass[row.colour];
    if (!colour) continue;
    if (!reduced && colour && bursts.length < 4) addBurst(bursts, [x, y + 0.39, z], colour, fade * 0.71);
    dot(x, y, z, colour, 0.78, fade * 0.62);
    for (let i = 0; i < 24; i++) {
      const a = (TAU * i) / 24;
      const r = 0.29 + 0.12 * Math.cos(a * 4);
      dot(x + r * Math.cos(a), y, z + r * Math.sin(a), colour, 0.16, fade * 0.82);
    }
    if (row.kind) {
      if (row.kind === 2) {
        // A cut pane is a square with bright bevels and a turning inner
        // diamond. Keep the glow inside the negotiated tile even in motion.
        const t = reduced ? 0 : now * 0.001;
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (let i = 0; i < 4; i++) {
          const [sx, sz] = corners[i],
            [ex, ez] = corners[(i + 1) % 4];
          for (let j = 0; j < 9; j++) {
            const u = j / 9;
            dot(
              x + 0.436 * (sx + (ex - sx) * u),
              y + 0.036,
              z + 0.436 * (sz + (ez - sz) * u),
              j ? colour : ivory,
              j ? 0.083 : 0.171,
              fade * 0.81,
            );
            if (reduced) continue;
            const angle = (i + u) * Math.PI * 0.5 + t * 0.82;
            const r = 0.27 / (Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)));
            dot(
              x + r * Math.cos(angle),
              y + 0.17 + Math.sin(2 * t + i * 1.57) * 0.092,
              z + r * Math.sin(angle),
              j ? ivory : colour,
              0.081,
              fade * 0.84,
            );
          }
        }
        continue;
      }
      circle(x, y + 0.04, z, 0.45, 28, ivory, fade, reduced ? 0 : now * 0.0007);
      // Keep every course of the glasswork within its validated tile.
      if (!reduced)
        for (let i = 0; i < 32; i++) {
          const a = (i * TAU) / 32 + now * 0.00047;
          const r = 0.31 + 0.084 * Math.cos(4 * a + now * 0.002);
          dot(
            x + Math.sin(a) * r,
            y + 0.11 + 0.088 * Math.sin(4 * a),
            z + Math.cos(a) * r,
            colour,
            0.132,
            fade,
          );
        }
      if (!reduced)
        for (let i = 0; i < 9; i++) {
          const f = (now * 0.00062 + i * 0.618) % 1;
          dot(x + 0.22 * Math.sin(i * 3), y + f, z + 0.22 * Math.cos(i * 3), colour, 0.1, fade * (1 - f));
        }
    }
  }
  return offset;
}
