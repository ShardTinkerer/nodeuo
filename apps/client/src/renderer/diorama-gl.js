import { bindMaterials } from './diorama-materials.js';
import * as shader from './diorama-shaders.js';
import { STRIDE } from './diorama-geometry.js';

// The lens uses the same north (+UO X east, +UO Y south) as movement.
export function cameraFrame({ first, yaw, pitch, zoom, eye }, w, h) {
  const sa = Math.sin(yaw),
    ca = Math.cos(yaw),
    sb = Math.sin(pitch),
    cb = Math.cos(pitch);
  const forward = [sa * cb, sb, -ca * cb];
  const basis = [ca, 0, sa, -sa * sb, cb, ca * sb, ...forward];
  const aspect = w / h;
  const f = first ? 1.58 * zoom : zoom * 2.08 * Math.min(1, aspect);
  return {
    basis,
    eye: first ? [eye.x, eye.y, eye.z] : [-forward[0] * 61, -0.5 - forward[1] * 61, -forward[2] * 61],
    lens: [f / aspect, f, first ? 0 : 0.16 * Math.min(1, aspect), h],
  };
}
export function mountMesh(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw Error('WebGL 2 unavailable. Close the preview to continue playing.');
  const resources = [];
  const own = (object, release) => {
    resources.push(() => release.call(gl, object));
    return object;
  };
  const program = (vertex, fragment) => {
    const handle = own(gl.createProgram(), gl.deleteProgram);
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const code = gl.createShader(type);
      gl.shaderSource(code, src);
      gl.compileShader(code);
      if (!gl.getShaderParameter(code, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(code));
      gl.attachShader(handle, code);
      gl.deleteShader(code);
    }
    gl.linkProgram(handle);
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle));
    const names = [
      'basis',
      'lens',
      'eye',
      'night',
      'time',
      'sheets',
      'shadowMap',
      'lamps[0]',
      'lightCount',
      'anchor',
      'immersed',
      'ghost',
      'shadows',
    ];
    return {
      handle,
      ...Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(handle, name)])),
    };
  };
  const release = () => {
    for (const drop of resources.splice(0).reverse()) drop();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  function stream(dynamic) {
    const vao = own(gl.createVertexArray(), gl.deleteVertexArray);
    gl.bindVertexArray(vao);
    const buffer = own(gl.createBuffer(), gl.deleteBuffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, 12 * i);
    }
    let size = 0,
      count = 0;
    return {
      upload(data) {
        count = data.length / STRIDE;
        if (!count) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if (!dynamic || data.byteLength > size) {
          if (!dynamic) {
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            return;
          }
          size = data.byteLength * 2;
          gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      },
      draw() {
        if (count) {
          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLES, 0, count);
        }
      },
    };
  }
  try {
    const depth = program(shader.depthVertex, shader.depthFragment);
    const solid = program(shader.solidVertex, shader.solidFragment);
    const sky = program(shader.skyVertex, shader.skyFragment);
    const halos = program(shader.haloVertex, shader.haloFragment);
    const terrain = stream(false),
      actors = stream(true);
    own(bindMaterials(gl), gl.deleteTexture);
    const shadow = own(gl.createTexture(), gl.deleteTexture),
      fbo = own(gl.createFramebuffer(), gl.deleteFramebuffer);
    const mapSize = 1536;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadow);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, mapSize, mapSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const hasShadow = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let dirty = true,
      lamps = [],
      anchor = [0, 0, 0],
      width = 0,
      height = 0,
      limit = 1920;
    const lampData = new Float32Array(12 * 4);
    function setScene(model, mesh) {
      terrain.upload(mesh.data);
      dirty = true;
      lamps = mesh.lamps;
      anchor = [model.ox, model.height / 7, model.oz];
    }
    function setActors(mesh) {
      actors.upload(mesh.data);
      dirty = true;
    }
    function resize() {
      const ratio = Math.min(
        1.5,
        window.devicePixelRatio || 1,
        limit / Math.max(canvas.clientWidth, canvas.clientHeight, 1),
      );
      width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }
    function render(view) {
      const { first, night, eye, time, dead } = view;
      if (!width) resize();
      const cam = cameraFrame(view, width, height);
      gl.enable(gl.DEPTH_TEST);
      if (hasShadow && dirty && night < 0.995) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, mapSize, mapSize);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depth.handle);
        terrain.draw();
        actors.draw();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        dirty = false;
      }
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const count = Math.min(lamps.length, 12);
      if (first && lamps.length > 12) {
        const d = (o) => (eye.x - o.x) ** 2 + (eye.z - o.z) ** 2 + (eye.y - o.y) ** 2;
        lamps.sort((a, b) => d(a) - d(b));
      }
      for (let i = 0; i < count; i++) {
        const l = lamps[i];
        lampData.set([l.x, l.y, l.z, +l.magic], i * 4);
      }
      function usePass(pass) {
        gl.useProgram(pass.handle);
        gl.uniformMatrix3fv(pass.basis, false, cam.basis);
        gl.uniform3fv(pass.eye, cam.eye);
        gl.uniform3fv(pass.anchor, anchor);
        gl.uniform4fv(pass.lens, cam.lens);
        gl.uniform4fv(pass['lamps[0]'], lampData);
        gl.uniform1i(pass.lightCount, count);
        gl.uniform1i(pass.sheets, 0);
        gl.uniform1i(pass.shadowMap, 1);
        gl.uniform1i(pass.immersed, +first);
        gl.uniform1i(pass.ghost, +!!dead);
        gl.uniform1i(pass.shadows, +hasShadow);
        gl.uniform1f(pass.night, night);
        gl.uniform1f(pass.time, time / 1000);
      }
      if (first) {
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(null);
        usePass(sky);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.DEPTH_TEST);
      }
      usePass(solid);
      terrain.draw();
      actors.draw();
      if (count) {
        usePass(halos);
        gl.bindVertexArray(null);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
    }
    return {
      setScene,
      setActors,
      render,
      resize,
      release,
      setLimit(pixels) {
        limit = pixels;
        resize();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}
