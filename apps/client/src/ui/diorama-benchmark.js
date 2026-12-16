export const presets = {
  Classic: { quality: 'low', enhanced: false, gait: 0, flashes: false },
  Enhanced: { quality: 'auto', enhanced: true, gait: 75, flashes: true },
  Performance: { quality: 'low', enhanced: false, gait: 68, flashes: false },
  Balanced: { quality: 'medium', enhanced: true, gait: 80, flashes: true },
  High: { quality: 'high', enhanced: true, gait: 100, flashes: true },
  Ultra: { quality: 'ultra', enhanced: true, gait: 100, flashes: true },
  Cinematic: { quality: 'cinematic', enhanced: true, gait: 85, flashes: true },
};

// Separate scene activity from consecutive frames. A gap at rest must never
// make the next view blurry. Spend fewer pixels first and restore slowly.
export function frameGovernor() {
  const steps = [960, 1190, 1440, 1680, 1920];
  let level = steps.length - 1,
    over = 0,
    under = 0;
  return function sample(elapsed, sustained) {
    if (!sustained || elapsed <= 0 || elapsed > 500) return;
    over = elapsed > 38 ? Math.min(18, over + (elapsed > 65 ? 2 : 1)) : Math.max(0, over - 1);
    under = elapsed < 24 ? Math.min(100, under + 1) : Math.max(0, under - 4);
    const target =
      over >= 18
        ? Math.max(0, level - (elapsed > 65 ? 2 : 1))
        : under >= 100
          ? Math.min(steps.length - 1, level + 1)
          : level;
    if (target === level) return;
    level = target;
    over = under = 0;
    return steps[level];
  };
}
export function summarizeFrames(samples) {
  const times = samples.filter((t) => t > 0 && Number.isFinite(t)).sort((a, b) => a - b);
  if (!times.length) return null;
  const rank = (p) => times[Math.ceil(p * times.length) - 1];
  const p95 = rank(0.95),
    p50 = rank(0.5);
  const preset =
    p95 > 55 ? 'Performance' : p95 > 29 ? 'Balanced' : p95 > 19 ? 'High' : p95 > 13 ? 'Ultra' : 'Cinematic';
  return { frames: times.length, p50, p95, preset, stalls: times.filter((t) => t > 50).length };
}
export function attachBenchmark(panel, settings, profile, apply) {
  const find = (name) => panel.querySelector('[data-' + name + ']');
  const select = find('preset'),
    run = find('benchmark'),
    info = find('metrics');
  const save = () => profile.set('ui.diorama', { ...settings });
  for (const name of Object.keys(presets)) select.add(new window.Option(name, name));
  // Reflect saved profiles on re-open and clear a stale label after a manual edit.
  const syncProfile = () => {
    const enhanced = profile.get('video.enhanced2D') === true;
    select.value =
      Object.keys(presets).find((key) => {
        const p = presets[key];
        return (
          p.enhanced === enhanced &&
          p.quality === settings.quality &&
          p.flashes === settings.flashes &&
          p.gait === settings.gait
        );
      }) ?? '';
  };
  syncProfile();
  panel.addEventListener('input', (e) => {
    if (e.target !== select) syncProfile();
  });
  panel.addEventListener('change', syncProfile);
  select.onchange = () => {
    const chosen = presets[select.value];
    if (!chosen) return;
    const { enhanced, ...rest } = chosen;
    profile.set('video.enhanced2D', enhanced);
    Object.assign(settings, rest);
    for (const k in rest) {
      const el = panel.querySelector('[name="' + k + '"]');
      if (el.type === 'checkbox') el.checked = rest[k];
      else el.value = rest[k];
      const label = el.parentElement.querySelector('b');
      if (label) label.textContent = el.value;
    }
    save();
    apply();
    info.textContent = '2D · ' + (enhanced ? 'Enhanced' : 'Classic') + '   /   3D · ' + settings.quality;
  };
  let start = 0,
    last = 0,
    active = false,
    result;
  const samples = [];
  run.onclick = () => {
    active = !active;
    samples.length = 0;
    last = 0;
    start = 0;
    run.textContent = active ? 'Stop sample' : 'Measure 4 s';
    info.textContent = active ? 'Sampling the current view…' : 'Sample stopped';
  };
  return {
    get active() {
      return active;
    },
    get result() {
      return result;
    },
    tick(now, hidden) {
      if (!active) return;
      if (hidden) {
        last = start = 0;
        samples.length = 0;
        return;
      }
      if (!start) start = now;
      // Warm the render path and omit intentional idle gaps before sampling.
      if (now - start >= 350 && last) samples.push(now - last);
      last = now;
      if (now - start < 4350 || samples.length < 3) return;
      result = summarizeFrames(samples);
      active = false;
      run.textContent = 'Measure 4 s';
      if (!result) return;
      const { p95, p50, frames, stalls, preset } = result;
      info.textContent = `${frames} frames · p50 ${p50.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms · ${stalls} over 50 ms · Try ${preset}`;
    },
  };
}
