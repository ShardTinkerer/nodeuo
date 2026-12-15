// The same decoded UO events feed both cameras. Positions are kept in
// absolute shard coordinates until upload, including during terrain swaps.
import { bus } from '../core/event-bus.js';
import { gestureKind } from './diorama-figures.js';
import { mobilePosition } from './diorama-walk.js';
import { archeryItem } from './diorama-wardrobe.js';
const TAU = Math.PI * 2;
const colours = {
  fire: [1, 0.34, 0.055],
  frost: [0.24, 0.58, 1],
  restore: [0.48, 1, 0.62],
  poison: [0.53, 0.81, 0.21],
  arcane: [0.67, 0.43, 1],
  hit: [1, 0.47, 0.12],
  swing: [0.74, 0.72, 0.61],
  archery: [1, 0.786, 0.524],
};
function palette(id) {
  if ([0x36bd, 0x36b0, 0x36e4, 0x36d4, 0x36fe, 0x3709, 0x398c].includes(id)) return 'fire';
  if ([0x3728, 0x376a, 0x376a + 1, 0x373a].includes(id)) return 'restore';
  if ([0x374a, 0x374b].includes(id)) return 'poison';
  if ([0x3779, 0x37cc, 0x3818].includes(id)) return 'frost';
  return 'arcane';
}
const between = (a, b, t) => a + (b - a) * t;
const mix = (a, b, t) => [between(a[0], b[0], t), between(a[1], b[1], t), between(a[2], b[2], t)];
export function createDioramaEffects(world, events = bus) {
  const queue = [],
    buffer = new Float32Array(2200 * 8);
  const point = (serial, x, y, z) => {
    const m = world.mobiles?.get(serial) ?? (world.player?.serial === serial ? world.player : null);
    if ((m?.hidden && m !== world.player) || (m?.map ?? world.mapId) !== world.mapId) return null;
    if (m) {
      const p = mobilePosition(m);
      return [p.x, p.z / 7 + (m.isMounted || m.equipment?.has?.(25) ? 1.89 : 1.04), p.y];
    }
    if (![x, y].every(Number.isFinite) || (!x && !y)) return null;
    return [x, (z ?? 0) / 7 + 0.6, y];
  };
  function add(type, source, target, style, ms, follow, delay = 0) {
    if (!source || !target || !world.player) return;
    if (
      Math.min(
        ...[source, target].map((v) =>
          Math.max(Math.abs(v[0] - world.player.x), Math.abs(v[2] - world.player.y)),
        ),
      ) > 22
    )
      return;
    if (queue.length >= 22) queue.shift();
    queue.push({
      type,
      source,
      target,
      style,
      ms,
      follow,
      start: performance.now() + delay,
      map: world.mapId,
    });
  }
  let gesture, attackTarget, incantation;
  const isArcher = (m) => archeryItem(m?.equipment?.get?.(1)) || archeryItem(m?.equipment?.get?.(2));
  function trail(attacker, defender, delay = 0) {
    if (!attacker || !defender) return;
    const a = point(attacker),
      b = point(defender);
    if (!a || !b) return;
    // Swing and actor animation may announce the same release. Consume
    // one visual cue without inventing a hit or sending any action.
    const now = performance.now();
    if (
      queue.some(
        (e) =>
          e.type === 'archery' &&
          e.follow === defender &&
          e.start > now - 165 &&
          e.source[0] === a[0] &&
          e.source[2] === a[2],
      )
    )
      return;
    a[1] += 0.294;
    add(
      'archery',
      a,
      b,
      'archery',
      246 + Math.min(390, Math.hypot(a[0] - b[0], a[2] - b[2]) * 34),
      defender,
      delay,
    );
  }
  const clear = () => {
    queue.length = 0;
    gesture = attackTarget = incantation = null;
  };
  const offs = [
    events.on('diorama:spell', ({ id }) => {
      const tint = [5, 18, 28, 43, 51].includes(id)
        ? 0xed973e
        : [4, 11, 29, 59].includes(id)
          ? 0x72d495
          : [20, 39].includes(id)
            ? 0x81b544
            : [30, 42, 49].includes(id)
              ? 0x8db6de
              : 0xb798df;
      incantation = { tint, until: performance.now() + 3600 };
    }),
    events.on('diorama:attack-target', (e) => {
      attackTarget = e.serial;
    }),
    events.on('target:attack-changed', (e) => {
      attackTarget = e?.serial;
    }),
    events.on('fx:graphic', (e) => {
      if (!e || e.type === 4) return;
      const a = point(e.sourceSerial, e.sx, e.sy, e.sz),
        b = point(e.targetSerial, e.tx, e.ty, e.tz);
      const id = e.graphic & 65535;
      if (e.type === 0 && a && b) {
        if ([0xf3f, 0x1bfb, 0x1bfe].includes(id) && e.targetSerial && e.sourceSerial) {
          trail(e.sourceSerial, e.targetSerial);
          return;
        }
        const length = Math.hypot(a[0] - b[0], a[2] - b[2]);
        if (e.sourceSerial === world.player?.serial) a[1] += 0.31;
        add(
          'bolt',
          a,
          b,
          e.hue === 0x40 ? 'poison' : palette(id),
          Math.min(1050, 425 + length * 51),
          e.targetSerial,
        );
      } else if (e.type === 1 || id === 0x3779) {
        add('storm', a ?? b, a ?? b, 'frost', 510);
      } else {
        const hit = e.type === 3 && e.targetSerial ? (b ?? a) : (a ?? b);
        add(
          'aura',
          hit,
          hit,
          palette(id),
          Math.min(1600, Math.max(740, (e.duration || 9) * 92)),
          e.type === 3 ? e.targetSerial || e.sourceSerial : 0,
        );
      }
    }),
    events.on('damage:apply', (e) => {
      const at = point(e.serial);
      if (e.amount > 0) add('hit', at, at, 'hit', 355);
    }),
    events.on('combat:swing', (e) => {
      const own = e.attacker === world.player?.serial;
      if (own) attackTarget = e.defender;
      const ranged = isArcher(own ? world.player : world.mobiles?.get(e.attacker));
      if (ranged) trail(e.attacker, e.defender, 340);
      else add('swing', point(e.attacker), point(e.defender), 'swing', 245);
      if (own && !gesture)
        gesture = {
          kind: ranged ? 'archery' : 'attack',
          map: world.mapId,
          start: performance.now(),
          ms: ranged ? 620 : 490,
        };
    }),
    events.on('anim:custom', (e) => {
      if (!world.player || e.serial !== world.player.serial || e.staticFrame != null) return;
      const kind = gestureKind(e.action);
      if (kind) {
        const now = performance.now();
        gesture = {
          kind,
          map: world.mapId,
          start: now,
          ms: kind === 'cast' ? 780 : kind === 'archery' ? 620 : 490,
        };
        if (kind === 'archery') trail(e.serial, attackTarget, 365);
        if (kind === 'cast' && incantation?.until > now) {
          gesture.tint = incantation.tint;
          incantation = null;
        }
      }
    }),
    events.on('player:teleported', clear),
    events.on('net:session-reset', clear),
  ];
  function frame(origin, now, reduced = false) {
    let size = 0;
    let light = [0, 0, 0, 0];
    const local = (a) => [a[0] - origin.ox, a[1] - origin.height / 7, a[2] - origin.oz];
    function emit(p, c, width, intensity) {
      if (size >= buffer.length || intensity <= 0) return;
      buffer[size++] = p[0];
      buffer[size++] = p[1];
      buffer[size++] = p[2];
      buffer[size++] = c[0];
      buffer[size++] = c[1];
      buffer[size++] = c[2];
      buffer[size++] = width;
      buffer[size++] = intensity;
    }
    for (let k = queue.length - 1; k >= 0; k--) {
      const e = queue[k],
        t = Math.max(0, (now - e.start) / e.ms);
      if (t >= 1 || e.map !== origin.map) {
        queue.splice(k, 1);
        continue;
      }
      if (size >= buffer.length || now < e.start) continue;
      const target = e.follow ? point(e.follow) : e.target;
      if (e.type === 'archery' && !target) continue;
      const a = local(e.source),
        b = local(target || e.target);
      const c = colours[e.style],
        fade = Math.min(1, (1 - t) * 4);
      const at =
        e.type === 'bolt' ? mix(a, b, Math.min(1, t * 1.27)) : e.type === 'archery' ? mix(a, b, t) : b;
      if (reduced) {
        emit(at, c, 0.4, 0.6 * fade);
        continue;
      }
      if (e.type === 'archery') {
        for (let i = 0; i < 20; i++) {
          const u = Math.max(0, t - i * 0.005);
          const p = mix(a, b, u);
          p[1] += 0.142 * Math.sin(Math.PI * u);
          emit(p, i > 15 ? colours.swing : c, i === 0 ? 0.077 : 0.042, fade * (1 - i * 0.035));
        }
        continue;
      }
      if (e.type !== 'swing' && !light[3])
        light = [
          ...at,
          (e.style === 'fire' || e.style === 'hit' ? 1 : -1) * fade * (e.type === 'hit' ? 1.5 : 3.1),
        ];
      if (e.type === 'bolt') {
        for (let i = 0; i < 42; i++) {
          const p = mix(a, b, Math.max(0, Math.min(t * 1.27, 1) - i * 0.007));
          p[1] += 0.14 * Math.sin(Math.PI * t) + Math.sin(i * 2.7 + t * 16) * 0.002 * i;
          p[0] += 0.0017 * i * Math.cos(i * 1.71 + t * 17);
          emit(p, c, 0.205 - i * 0.004, fade * (1 - i / 43) * 0.21);
        }
        emit(at, c, 0.91, fade * 0.35);
        if (t > 0.77) {
          const f = (t - 0.77) / 0.23;
          for (let i = 0; i < 42; i++) {
            const phi = i * 2.39996,
              u = i / 21 - 1;
            const d = f * (0.426 + 0.091 * Math.sin(i * 9));
            emit([b[0] + Math.cos(phi) * d, b[1] + u * d, b[2] + Math.sin(phi) * d], c, 0.112, 0.692 * fade);
          }
        }
      } else if (e.type === 'storm') {
        for (let i = 0; i < 150; i++) {
          const y = i * 0.044,
            x = 0.085 * Math.sin(5.2 * y) + 0.034 * Math.cos(y * 13) + 0.18 * Math.sin(y * 2.7);
          emit([at[0] + x, at[1] + y, at[2] + 0.16 * Math.sin(y * 2.7)], c, 0.22, fade * 0.8);
        }
      } else if (e.type === 'swing') {
        for (let i = 0; i < 22; i++) {
          const r = t - i * 0.011;
          if (r < 0) break;
          const p = mix(a, b, 0.38 + r * 0.62);
          p[1] += 0.39 * Math.sin(r * 3.9);
          emit(p, c, 0.074, fade * (1 - i / 22) * 0.45);
        }
      } else {
        const spark = e.type === 'hit';
        for (let i = 0; i < (spark ? 20 : 70); i++) {
          const ph = (i * 0.618 + t) % 1;
          const rad = spark ? t * (i % 6) * 0.18 : 0.45 + 0.15 * Math.sin(i * 8 + t * 4);
          const angle = i * 2.4 + (spark ? 0 : t * 4);
          const y = spark ? t * (i % 4) * 0.36 - 1.6 * t * t : -0.92 + 2.35 * ph;
          const p = [at[0] + rad * Math.cos(angle), at[1] + y, at[2] + rad * Math.sin(angle)];
          emit(p, c, spark ? 0.08 : 0.096, fade * (1 - ph) * 1.6);
        }
        if (!spark)
          for (let i = 0; i < 104; i++) {
            const theta = (TAU * i) / 104 + t,
              rad = 0.65 + 0.11 * Math.cos(6 * theta + t * 4);
            emit(
              [at[0] + Math.cos(theta) * rad, at[1] - 0.74, at[2] + Math.sin(theta) * rad],
              c,
              0.157,
              fade * 0.62,
            );
            if (i % 2 === 0 && e.style === 'restore') {
              const s = theta - 2.5 * t;
              emit(
                [at[0] + Math.cos(s) * 0.356, at[1] - 0.813 + 1.972 * (i / 104), at[2] + Math.sin(s) * 0.356],
                c,
                0.067,
                fade * 0.588,
              );
            }
          }
      }
    }
    if (gesture && (reduced || gesture.map !== origin.map || now >= gesture.start + gesture.ms))
      gesture = null;
    const motion = gesture
      ? { kind: gesture.kind, t: Math.max(0, (now - gesture.start) / gesture.ms), tint: gesture.tint }
      : null;
    return { data: buffer.subarray(0, size), light, motion };
  }
  return {
    get active() {
      return !!gesture || queue.length > 0;
    },
    frame,
    dispose() {
      clear();
      for (const off of offs) off();
    },
  };
}
