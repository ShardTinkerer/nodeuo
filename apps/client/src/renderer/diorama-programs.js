// Querying COMPILE_STATUS or LINK_STATUS immediately after submitting a
// large material shader can stall the entire JS thread for several seconds.
// Submit both variants first. Only the interactive world warms the rig pass.
export function linkProgram(gl, vertex, fragment) {
  const handle = gl.createProgram();
  if (!handle) throw Error('Unable to allocate a WebGL program');
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('Unable to allocate a WebGL shader');
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(handle, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    gl.linkProgram(handle);
    return handle;
  } catch (e) {
    gl.deleteProgram(handle);
    throw e;
  }
}

export function checkLink(gl, handle) {
  if (gl.getProgramParameter(handle, gl.LINK_STATUS)) return;
  const logs = (gl.getAttachedShaders(handle) ?? []).map((shader) => gl.getShaderInfoLog(shader));
  throw Error(
    [...logs, gl.getProgramInfoLog(handle)].filter(Boolean).join('\n') || 'WebGL program link failed',
  );
}

export async function preparePrograms(gl, pairs, signal) {
  const jobs = [];
  if (signal.aborted) return null;
  try {
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    for (const [vertex, fragment] of pairs) {
      jobs.push({ vertex, fragment, handle: linkProgram(gl, vertex, fragment) });
    }
    if (ext) {
      while (!signal.aborted) {
        if (gl.isContextLost()) throw Error('WebGL context lost during shader loading');
        if (jobs.every((job) => gl.getProgramParameter(job.handle, ext.COMPLETION_STATUS_KHR))) break;
        await new Promise((resolve) => setTimeout(resolve, 32));
      }
    } else {
      // Drivers without asynchronous completion queries compile on entry.
      // Keep failed optional rigs on the established CPU path.
      for (const job of jobs) gl.getProgramParameter(job.handle, gl.LINK_STATUS);
    }
    if (!signal.aborted) return jobs;
  } catch (error) {
    for (const job of jobs) gl.deleteProgram(job.handle);
    throw error;
  }
  for (const job of jobs) gl.deleteProgram(job.handle);
  return null;
}
