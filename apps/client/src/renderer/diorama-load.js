// Query one frame in eight. Poll in a later frame and never wait for the GPU.
// A lost context, unsupported extension or disjoint result has no timing value.
export function gpuProbe(gl, own, stats) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const query = ext && gl.createQuery();
  stats.gpuSamples = 0;
  stats.gpuMs = null;
  if (!query) return;
  own(query, gl.deleteQuery);
  let pending = false;
  return {
    begin() {
      if (stats.frames % 8) return false;
      const invalid = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (invalid) {
        stats.gpuMs = null;
        pending = false;
        return false;
      }
      if (pending) {
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return false;
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        if (ms > 0 && ms < 500) {
          stats.gpuMs = stats.gpuMs == null ? ms : stats.gpuMs * 0.7 + ms * 0.3;
          stats.gpuSamples++;
        }
      }
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      pending = true;
      return true;
    },
    end() {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
    },
  };
}

// A slow frame need not mean a slow GPU. Protect the resolution of the main
// image by curbing cosmetic work first. Manual quality profiles stay fixed.
export function adaptiveDetail() {
  let high = 0,
    low = 0,
    cpu = 0,
    age = 0,
    samples = 0;
  return function sample(stats, elapsed, sustained, previousCpu) {
    const active = sustained && elapsed > 0 && elapsed < 500;
    if (active) {
      cpu += 0.25 * (Math.max(0, Math.min(150, previousCpu || 0)) - cpu);
      stats.cpuMs = cpu;
    } else {
      high = low = 0;
    }
    if (stats.quality !== 'auto') {
      stats.easeActors = stats.easeMirrors = false;
      high = low = 0;
      return false;
    }
    if (!active) return false;
    age = stats.gpuSamples === samples ? age + 1 : 0;
    samples = stats.gpuSamples;
    const gpu = age < 32 ? stats.gpuMs : null;
    const cpuBound = cpu > 14 && cpu > elapsed * 0.48 && (gpu == null || cpu > gpu * 1.2);
    high = elapsed > 27 ? high + 1 : Math.max(0, high - 2);
    low = elapsed < 21 ? low + 1 : 0;
    if (high >= 10) {
      if (cpuBound) stats.easeActors = true;
      else stats.easeMirrors = true;
      high = 0;
    }
    if (low >= 180) {
      if (stats.easeMirrors) stats.easeMirrors = false;
      else stats.easeActors = false;
      low = 0;
    }
    // When timings are unavailable the original pixel governor remains
    // authoritative, after a short grace period for the mirror downgrade.
    return elapsed < 24 || (!cpuBound && !!stats.easeMirrors);
  };
}
