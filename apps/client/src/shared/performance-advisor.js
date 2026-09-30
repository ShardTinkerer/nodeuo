// Recommendations use measured frame percentiles. Nothing is changed until
// the player explicitly applies a preset in Settings.
export function recommendGraphicsSettings(snapshot, current = {}) {
  const samples = Number(snapshot?.samples) || 0;
  if (samples < 60) return { ready: false, reason: 'Play for a few seconds, then measure again.' };
  const p95 = Number(snapshot.p95Ms) || 0;
  const p99 = Number(snapshot.p99Ms) || 0;
  const low = p95 > 33 || p99 > 60;
  const balanced = !low && (p95 > 20 || p99 > 36);
  const preset = low ? 'Smooth' : balanced ? 'Balanced' : 'Visual';
  const settings = low
    ? { 'graphics.effectsQuality': 'low', 'graphics.dynamicResolution': true,
      'graphics.dynamicResolutionMin': 0.65, 'graphics.weatherDensity': 0.5,
      'experimental.enableShadows': false, 'experimental.shadowsStatics': false }
    : balanced
      ? { 'graphics.effectsQuality': 'auto', 'graphics.dynamicResolution': true,
        'graphics.dynamicResolutionMin': 0.8, 'graphics.weatherDensity': 1,
        'experimental.shadowsStatics': false }
      : { 'graphics.effectsQuality': 'high', 'graphics.dynamicResolution': false,
        'graphics.weatherDensity': 1 };
  const changes = Object.entries(settings).filter(([key, value]) => current[key] !== value)
    .map(([key, value]) => ({ key, value }));
  return { ready: true, preset, p95Ms: p95, p99Ms: p99, changes };
}
