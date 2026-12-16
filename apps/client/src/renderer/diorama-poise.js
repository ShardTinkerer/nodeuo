// All time and physiology here are presentation state. A shard can omit
// vitals entirely, or update them much less often than it sends movement.
const unit = (v) => Math.min(1, Math.max(0, v));
const quant = (v, n) => Math.round(v * n) / n;
function deficit(value, max) {
  return Number.isFinite(value) && max > 0 ? unit(1 - value / (0.4 * max)) : 0;
}

// Start only after a continuous spell at rest. The clock stays local to
// the viewport and never enters a mesh key. A busy hand always wins.
function settleGear(m, state, dt, seed) {
  const gear = m.gear;
  state.atRest = state.last?.refine ? (state.atRest ?? 0) + dt : 0;
  const age = state.atRest - 4200 - (seed % 6100);
  const period = 18000 + (seed % 5700);
  if (!gear || age < 0 || age % period >= 1800) return;
  const choices = [];
  if (gear[7]) choices.push('glove');
  if (gear[12] && !gear[22]) choices.push('belt');
  if (gear[20] && !/quiver|backpack/i.test(gear[20].name)) choices.push('cloak');
  if (!choices.length) return;
  const kind = choices[(seed + Math.floor(age / period)) % choices.length];
  const t = quant((age % period) / 1800, 54);
  const reach = unit(Math.min(t / 0.39, (1 - t) / 0.41));
  const tug = unit(1 - Math.abs(t - 0.5) * 9);
  m.adjust = { kind, reach: reach * reach * (3 - 2 * reach), tug };
}

export function adjustPalm(target, pitch, side, { kind, reach, tug }) {
  if (kind !== 'glove' && side < 0) return { pitch, roll: 0 };
  // Lead the fingertips around the front of the garment on the way up.
  const [x, y, z, angle, roll] =
    kind === 'cloak'
      ? [0.168, 1.266 - tug * 0.017, 0.21, 3.36, -0.11]
      : kind === 'belt'
        ? [0.13 - tug * 0.019, 0.964, 0.202, 3.25, -1.83]
        : side > 0
          ? [0.048, 1.036, 0.282, 0.83, 0.83]
          : [-0.025, 1.079 + tug * 0.019, 0.265, 3.28, -1.52];
  target[0] += (x - target[0]) * reach;
  target[1] += (y - target[1]) * reach;
  target[2] += (z - target[2] + 0.274 * (1 - reach)) * reach;
  return { pitch: pitch + (angle - pitch) * reach, roll: roll * reach };
}

function settlePosture(m, state, dt, vitals, cold, moving, seed, time, resting) {
  const effort = m.mounted
    ? 0
    : moving && m.running
      ? 1
      : deficit(vitals?.stam ?? vitals?.st, vitals?.stamMax ?? vitals?.stMax);
  const pain = deficit(vitals?.hp ?? vitals?.hits, vitals?.hpMax ?? vitals?.hitsMax);
  // Integrate the extra cycles. Changing the breath frequency directly
  // against wall time would flip the chest on every new stamina packet.
  const wind = state.wind ?? 0;
  const decay = effort > wind ? 830 : 2100;
  state.wind = wind + (effort - wind) * (1 - Math.exp(-dt / decay));
  state.cycles = (state.cycles ?? 0) + (dt * effort - decay * (state.wind - wind)) * 0.00155;
  if (!resting) return 0;
  const strain = quant(Math.max(state.wind * 0.72, pain), 8);
  if (strain) m.strain = strain;
  // A slow shift of the pelvis with a longer pause on the favoured leg.
  // Leave the ankles at exactly the same world coordinates.
  const side = seed & 1 ? 1 : -1;
  const beat = time / (1480 + (seed % 510));
  const lean = quant(side * (0.65 * Math.sin(beat) + 0.35 * Math.cos(beat * 0.5)), 8);
  if (lean) m.lean = lean;
  // Empty hands can draw together in the cold. Space out the gesture
  // across a crowd and give a new equipment packet immediate precedence.
  if (cold && !m.gear?.[1] && !m.gear?.[2] && m.equip == null) {
    const cycle = time % (9600 + (seed % 4600));
    const draw = quant(unit((1350 - Math.abs(cycle - 1350)) / 930), 24);
    if (draw) m.warmHands = draw * draw * (3 - 2 * draw);
  }
  // Unhurried glance across the street, then back to the resting line.
  const glance = time % (8400 + (seed % 3500));
  return side * 0.16 * unit((1080 - Math.abs(glance - 3600)) / 430);
}

export function poise(m, state, now, dt, moving, vitals, cold, bearing, elevation) {
  const seed = Math.imul(m.serial, 2654435761) >>> 0;
  const time = now + (seed % 5767);
  const phase = time * 0.00165;
  const period = 3150 + (seed % 2100);
  const blink = time % period;
  const close = m.detailTier === 3;
  const sleeping = m.activity === 'sleeping';
  if (m.activity || m.talking || (now >= state.speech?.start && now < state.speech?.until))
    m.idle = quant(Math.sin(phase * 3.1), 6);
  const detailed = close && m.refine && !sleeping;
  const resting =
    detailed &&
    !moving &&
    !m.action &&
    !m.warMode &&
    !m.sitting &&
    !m.mounted &&
    m.seating == null &&
    m.idle == null;
  const idle = detailed ? settlePosture(m, state, dt, vitals, cold, moving, seed, time, resting) : 0;
  if (
    resting &&
    m.humanoid &&
    !cold &&
    m.equip == null &&
    !m.gear?.[1] &&
    !m.gear?.[2] &&
    !m.strain &&
    !m.flinch &&
    !m.turn &&
    bearing == null
  )
    settleGear(m, state, dt, seed);
  else state.atRest = 0;
  m.breath = quant(Math.sin(phase + (state.cycles ?? 0)), 5);
  if (sleeping || (!close && blink < 160)) m.blink = true;
  if (close && !sleeping && blink < 190) {
    m.eyelid = quant(unit(Math.min(blink / 60, (190 - blink) / 110)), 12);
    if (m.eyelid === 1) m.blink = true;
  }
  const angle = sleeping ? 0 : (bearing ?? (m.adjust ? 0.063 * m.adjust.reach : idle));
  state.look += (angle - state.look) * (1 - Math.exp(-dt / 145));
  if (Math.abs(state.look) > 0.02) m.look = quant(state.look, 28);
  if (close && !sleeping) {
    // The eyes acquire a target first. The neck takes up the angle as
    // it catches up, so holding a conversation never pins the pupils.
    m.eyeShift = (angle - state.look) * 0.46 + state.look * 0.09;
    m.eyeRise = m.activity === 'reading' ? -0.22 : -0.15 * (m.warmHands ?? m.adjust?.reach ?? 0) + elevation;
  }
  // Idle sampling runs every 150 ms. Ask for the faster cadence just
  // before the blink, otherwise the first sample may miss closure.
  const blinking = dt > 0 && dt < 225 && (blink < 190 || (m.refine && period - blink <= 150));
  return (
    close &&
    !sleeping &&
    (blinking || !!m.adjust || (m.warmHands > 0 && m.warmHands < 1) || Math.abs(angle - state.look) > 0.025)
  );
}
