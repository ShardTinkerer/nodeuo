import { STRIDE } from './diorama-geometry.js';
import { portraitCamera, portraitMotion } from './portrait-camera.js';
import { portraitVertex, portraitFragment, plateVertex, plateFragment } from './portrait-shaders.js';

// One reusable drawing surface for paperdolls, NPCs and character screens.
// The caller copies the finished plate immediately, before control returns
// to the browser. No readPixels, main-world GL state changes or extra scene.
const SHADOW = 768;
function createStudio(canvas, gl) {
  const targets = [];
  function program(vs, fs) {
    const pipe = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      gl.attachShader(pipe, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(pipe);
    if (!gl.getProgramParameter(pipe, gl.LINK_STATUS)) {
      const info = gl
        .getAttachedShaders(pipe)
        .map((s) => gl.getShaderInfoLog(s))
        .join(' ');
      throw Error(info + ' ' + gl.getProgramInfoLog(pipe));
    }
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(pipe, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(pipe, i);
      uniforms[name] = gl.getUniformLocation(pipe, name);
    }
    return { pipe, u: uniforms };
  }
  const shadow = program(portraitVertex, '#version 300 es\nvoid main(){}');
  const pigment = program(portraitVertex, portraitFragment);
  const plate = program(plateVertex, plateFragment);
  const geo = gl.createVertexArray();
  gl.bindVertexArray(geo);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
  }
  gl.bindVertexArray(null);
  function bind(slot, tex) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }
  function target(sun) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    function texture(depth) {
      const tex = gl.createTexture();
      bind(0, tex);
      const filter = sun ? gl.LINEAR : gl.NEAREST;
      for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
      for (const mode of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, mode, filter);
      if (sun) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        depth ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        tex,
        0,
      );
      return tex;
    }
    const depth = texture(true),
      colour = sun ? null : texture(false);
    if (sun) {
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    const resize = (w, h) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      bind(0, depth);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        w,
        h,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null,
      );
      if (colour) {
        bind(0, colour);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Incomplete portrait surface.');
    };
    const value = { fb, depth, colour, resize };
    targets.push(value);
    return value;
  }
  const sun = target(true),
    lit = target(false);
  sun.resize(SHADOW, SHADOW);
  let previous,
    sw = 0,
    sh = 0;
  function draw(mesh, angle, w, h, options) {
    if (gl.isContextLost()) return;
    if (sw !== w || sh !== h) {
      canvas.width = sw = w;
      canvas.height = sh = h;
      lit.resize(w, h);
    }
    const style = options.illustrated ? 1 : 0;
    const { scale, centre, pan } = portraitCamera(mesh, w, h, options, angle);
    const motion = portraitMotion(options.time || 0, !!mesh.humanoid && !!options.time);
    const mid = 0.5 * (mesh.low + mesh.high);
    const reach = 1.02 * Math.hypot((mesh.high - mesh.low) * 0.5, mesh.radius) + 0.03;
    const count = mesh.data.length / STRIDE;
    gl.bindVertexArray(geo);
    if (previous?.deref() !== mesh.data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      previous = new WeakRef(mesh.data);
    }
    function prepare({ pipe, u }, isShadow) {
      gl.useProgram(pipe);
      gl.uniform4f(u.camera, (2 * scale) / w, (2 * scale) / h, centre, 1 / reach);
      gl.uniform1f(u.pan, pan);
      gl.uniform4f(u.spin, Math.cos(angle), Math.sin(angle), mid, mesh.eyes?.y ?? 1.5973);
      gl.uniform3fv(u.motion, motion);
      gl.uniform3f(u.keyLight, options.light?.side ?? -0.66, 0.86, 0.75);
      gl.uniform1i(u.shadowPass, isShadow ? 1 : 0);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sun.fb);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    prepare(shadow, true);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lit.fb);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    prepare(pigment, false);
    bind(0, sun.depth);
    gl.uniform1i(pigment.u.shadow, 0);
    gl.uniform2f(pigment.u.lamp, options.light?.warmth ?? 0, options.light?.exposure ?? 1);
    gl.uniform1f(pigment.u.painted, style);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.useProgram(plate.pipe);
    bind(0, lit.colour);
    bind(1, lit.depth);
    gl.uniform1i(plate.u.plate, 0);
    gl.uniform1i(plate.u.depth, 1);
    gl.uniform1f(plate.u.painted, style);
    gl.uniform1f(plate.u.radius, Math.max(3, Math.min(16, scale * 0.018)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  }
  function dispose() {
    for (const { fb, depth, colour } of targets) {
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(depth);
      if (colour) gl.deleteTexture(colour);
    }
    for (const p of [shadow, pigment, plate]) gl.deleteProgram(p.pipe);
    gl.deleteBuffer(vbo);
    gl.deleteVertexArray(geo);
    canvas.width = canvas.height = 1;
  }
  return { draw, dispose };
}

let studio,
  canvas,
  failed = false,
  reclaim;
export function renderPortrait(mesh, angle, w, h, options = {}) {
  if (failed || typeof document === 'undefined' || !globalThis.WebGL2RenderingContext || w <= 0 || h <= 0)
    return;
  try {
    if (!studio) {
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.addEventListener('webglcontextlost', (event) => {
          event.preventDefault();
          studio = null;
        });
        canvas.addEventListener('webglcontextrestored', () => {
          failed = false;
          studio = null;
        });
      }
      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: true,
        depth: false,
      });
      if (!gl || gl.isContextLost()) return;
      studio = createStudio(canvas, gl);
    }
    clearTimeout(reclaim);
    reclaim = setTimeout(() => {
      studio?.dispose();
      studio = null;
    }, 45000);
    const limit = Math.min(1, 1280 / w, 1600 / h);
    return studio.draw(
      mesh,
      angle,
      Math.max(1, Math.round(w * limit)),
      Math.max(1, Math.round(h * limit)),
      options,
    );
  } catch (e) {
    failed = true;
    console.warn('[Portrait] Using the canvas renderer.', e);
  }
}
