// Small, view-local pools. Spend the costly face and cloth work on actors
// the camera can actually inspect. Adjacent ranks overlap so moving one
// tile does not repeatedly rebuild the same two characters.
export function planActors(people, previous, { limited, quality, focus, hideSelf } = {}) {
  const [eye] = people;
  const candidates = [];
  const crowded = people.length > 22;
  limited ||= quality === 'low';
  const high = quality === 'high' || quality === 'ultra' || quality === 'cinematic';
  let portraits = crowded || limited ? 1 : high ? 3 : 2;
  let near = crowded || limited ? 3 : high ? 9 : 6;
  let supports = limited ? 4 : crowded ? 7 : high ? 16 : 12;
  for (const actor of people) {
    const last = previous.get(actor.serial)?.last;
    const prior = last?.body === actor.body ? (last.detailTier ?? 0) : 0;
    actor.detailTier = 0;
    actor.refine = false;
    actor.focused = !!focus && focus === actor.serial;
    if (actor.ghost || (actor.self && hideSelf)) continue;
    const d = (actor.x - eye.x) ** 2 + ((actor.y ?? 0) - (eye.y ?? 0)) ** 2 + (actor.z - eye.z) ** 2;
    const selected = actor.focused;
    if (d > (selected ? 100 : prior ? 64 : 49)) continue;
    const priority =
      (selected ? 144 : actor.self ? 80 : 0) +
      (actor.action ? 4 : 0) +
      (actor.gazeSerial || actor.talking ? 1 : 0) +
      prior * 0.8;
    candidates.push({ actor, d, prior, score: d - priority, selected });
  }
  candidates.sort((a, b) => a.score - b.score || a.actor.serial - b.actor.serial);
  for (const { actor, d, prior, selected } of candidates) {
    if (!supports) break;
    supports--;
    actor.detailTier = 1;
    if (!(actor.humanoid || actor.species === 'humanoid') || !near) continue;
    near--;
    actor.detailTier = 2;
    const portraitRadius = (limited ? 1.65 : high ? 3.6 : 2.8) + (prior === 3 ? 0.74 : 0);
    if (portraits && (d < portraitRadius ** 2 || (selected && d <= 25))) {
      portraits--;
      actor.detailTier = 3;
      actor.refine = !limited && !crowded;
    }
  }
}

const clamp = (x, bound) => Math.min(bound, Math.max(-bound, x));
const quant = (value, units) => Math.round(value * units) / units;

// Exact, critically damped integration for a constant target over dt.
// No per-frame substeps, even on a suspended tab or an idle actor.
function settle(state, key, target, frequency, dt) {
  const axis = (state[key] ??= { value: target, speed: 0 });
  const t = Math.min(0.25, dt / 1000);
  const delta = axis.value - target;
  const v = axis.speed + frequency * delta;
  const decay = Math.exp(-frequency * t);
  axis.value = target + (delta + v * t) * decay;
  axis.speed = (axis.speed - frequency * v * t) * decay;
  return axis.value;
}

// Coarse mouth shapes only. The timeline stores syllable weights, never
// dialogue strings, and still gives unrecognised languages a voiced pulse.
export function speechBeat(text, now) {
  const beats = [];
  if (typeof text === 'string') {
    for (const ch of text.slice(0, 144)) {
      if (beats.length >= 30) break;
      if (/\s|[,.;:!?]/u.test(ch)) {
        if (beats.length && beats.at(-1) !== 0) beats.push(0);
      } else if (/[oóuyöüôø]/iu.test(ch)) beats.push(2);
      else if (/[aeiąęäë]/iu.test(ch)) beats.push(1);
      else if (/[bmp]/iu.test(ch)) beats.push(3);
    }
  }
  if (beats.length < 2) beats.push(1, 2, 1, 3, 1, 0, 2, 1);
  return { beats, start: now, until: now + Math.max(840, beats.length * 119) };
}
function mouth(actor, voice, now) {
  const speaking = voice && now >= voice.start && now < voice.until;
  if (speaking) actor.talking = true;
  if (!speaking && actor.activity !== 'talking' && actor.action !== 'cast') return;
  const t = speaking
    ? ((now - voice.start) * voice.beats.length) / (voice.until - voice.start)
    : actor.action === 'cast'
      ? ((actor.frame ?? 0) * 4) / Math.max(1, actor.frames ?? 1)
      : now / 181;
  const syllable = speaking ? voice.beats[Math.floor(t)] : Math.floor(t) % 3 === 1 ? 2 : 1;
  const open = Math.sin(Math.PI * (t % 1));
  actor.lips = quant((syllable === 1 ? 1 : syllable === 2 ? 0.68 : 0) * open, 12);
  if (syllable === 2) actor.round = quant(open, 10);
  if (syllable === 3) actor.press = quant(open, 10);
}

// Collect a short, signed impulse on confirmed damage. It is independent
// of the swing animation: a miss never becomes a flinch on the target.
export function impact(actor, state, now) {
  if (!state?.impact) return;
  const u = (now - state.impact.start) / 420;
  if (u < 0 || u >= 1) {
    state.impact = undefined;
    return;
  }
  const strength = Math.sin(Math.sqrt(u) * Math.PI) * (1 - u) * state.impact.amount;
  actor.flinch = quant(strength, 24);
  actor.impactSide = state.impact.side;
}

export function secondaryMotion(actor, state, now, dt) {
  mouth(actor, state.speech, now);
  const angle = actor.turn ?? 0;
  const step = actor.stride ?? 0;
  const lift = actor.lift ?? 0;
  const moving = !!(step || lift);
  const speed = moving ? (actor.running ? 1 : 0.62) : 0;
  const force = (actor.flinch ?? 0) * (actor.impactSide ?? 1);
  const turn = clamp(angle, 1.3);
  const time = now * 0.001 + (actor.serial % 157) * 0.141;
  if (
    actor.detailTier >= 2 &&
    (actor.gear?.[20] || actor.gear?.[11] || actor.gear?.[22] || actor.gear?.[23] || actor.mounted)
  ) {
    const cross = 0.016 * Math.sin(time * 1.72) + 0.011 * Math.cos(time * 2.15);
    const gust = turn * 0.187 + lift * 0.519 + step * 0.294 + force * 0.092 + cross;
    actor.drape = quant(clamp(settle(state, 'hem', gust, 13, dt), 0.255), 160);
    actor.drag = quant(clamp(settle(state, 'trail', speed + Math.abs(turn) * 0.13, 10, dt), 1), 32);
    actor.lockSway = quant(clamp(settle(state, 'lock', gust * 0.49, 19, dt), 0.113), 200);
  }
  if (actor.mounted && actor.seating == null) {
    const angle = (actor.running ? 0.38 : 0.22) * lift + step * 0.058;
    actor.saddleRoll = quant(clamp(settle(state, 'roll', angle, 19, dt), 0.061), 240);
    actor.seatBob = quant(clamp(settle(state, 'seat', Math.abs(lift) * 0.5, 23, dt), 0.067), 240);
  }
  const response = clamp(-0.25 * turn + 0.081 * step - 0.112 * force, 0.27);
  const counter = settle(state, 'neck', response, 17, dt);
  if (Math.abs(counter) > 0.008) actor.follow = quant(counter, 90);
  if (actor.detailTier === 3) {
    const focus = actor.look ?? 0;
    const blink = (actor.flinch ?? 0) * 0.68;
    actor.eyelid = quant(actor.blink ? 1 : blink, 12);
    actor.eyeShift = quant(clamp(focus * 0.037 + counter * 0.062, 0.31), 48);
  }
  return !!(
    actor.talking ||
    actor.flinch ||
    Math.abs(counter) > 0.01 ||
    (actor.drag && !moving) ||
    (actor.seatBob && !moving)
  );
}
