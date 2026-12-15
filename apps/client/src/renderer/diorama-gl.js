import { bindMaterials, upgradeMaterials } from './diorama-materials.js';
import * as shader from './diorama-shaders.js';
import { STRIDE } from './diorama-geometry.js';
import { visibleGroups } from './diorama-visibility.js';
import { contactPainter } from './diorama-ground.js';
import { flightCamera } from './diorama-passage.js';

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
export function mountMesh(canvas, onMaterials = () => {}, atlas, pack) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw Error('WebGL 2 unavailable. Close the preview to continue playing.');
  const resources = [];
  const lifetime = new AbortController();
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
      'contact',
      'riding',
      'flash',
      'cells',
      'cavern',
      'climate',
      'gust',
      'bolt',
      'economy',
      'occlusion',
      'slices[0]',
      'approach',
    ];
    return {
      handle,
      ...Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(handle, name)])),
    };
  };
  const release = () => {
    lifetime.abort();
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
      upload(data, start = 0, end = data.length) {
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
          start = 0;
          end = data.length;
        }
        if (end > start)
          gl.bufferSubData(gl.ARRAY_BUFFER, start * data.BYTES_PER_ELEMENT, data, start, end - start);
      },
      draw(groups) {
        if (count) {
          gl.bindVertexArray(vao);
          if (groups)
            for (const { start, count: vertices } of groups) gl.drawArrays(gl.TRIANGLES, start, vertices);
          else gl.drawArrays(gl.TRIANGLES, 0, count);
        }
      },
    };
  }
  try {
    const depth = program(shader.depthVertex, shader.depthFragment);
    const solid = program(shader.solidVertex, shader.solidFragment);
    const sky = program(shader.skyVertex, shader.skyFragment);
    const halos = program(shader.haloVertex, shader.haloFragment);
    const particles = program(shader.particleVertex, shader.particleFragment);
    const weather = program(shader.weatherVertex, shader.weatherFragment);
    const fxVao = own(gl.createVertexArray(), gl.deleteVertexArray);
    const fxBuffer = own(gl.createBuffer(), gl.deleteBuffer);
    gl.bindVertexArray(fxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, fxBuffer);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
    }
    const horse = stream(true);
    const hands = stream(true);
    const doors = stream(true);
    const terrain = stream(false),
      actors = stream(true);
    const sheets = own(bindMaterials(gl), gl.deleteTexture);
    const contact = own(gl.createTexture(), gl.deleteTexture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, contact);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 256, 256);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const cells = own(gl.createTexture(), gl.deleteTexture);
    const occlusion = own(gl.createTexture(), gl.deleteTexture);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, occlusion);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8, 48, 48, 48);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, cells);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 64, 64);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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
    const slices = new Float32Array(12);
    let underground = false,
      groups;
    let baseContact,
      footprintKey = '';
    const contactData = new Uint8Array(256 * 256),
      stampFoot = contactPainter(contactData);
    function setScene(model, mesh) {
      baseContact = mesh.contact;
      footprintKey = '';
      terrain.upload(mesh.data);
      groups = mesh.groups;
      if (mesh.shade) {
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, occlusion);
        gl.texSubImage3D(
          gl.TEXTURE_2D_ARRAY,
          0,
          0,
          0,
          0,
          48,
          48,
          mesh.lamps.length,
          gl.RED,
          gl.UNSIGNED_BYTE,
          mesh.shade,
        );
      }
      underground = !!model.underground;
      if (mesh.field) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, cells);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, mesh.field);
      }
      if (mesh.contact) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, contact);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RED, gl.UNSIGNED_BYTE, mesh.contact);
      }
      dirty = true;
      lamps = mesh.lamps;
      anchor = [model.ox, model.height / 7, model.oz];
    }
    function setActors(mesh, people) {
      actors.upload(mesh.data, mesh.dirtyStart, mesh.dirtyEnd);
      if (baseContact && people) {
        const key = people.map((m) => [m.x, m.y, m.z, m.mounted, m.ghost, m.body].join('/')).join('|');
        if (key !== footprintKey) {
          footprintKey = key;
          contactData.set(baseContact);
          for (const m of people) {
            if (m.ghost || Math.abs(m.y) > 1.3) continue;
            const large = m.mounted || /dragon|giant|bear|troll|horse/.test(m.species);
            stampFoot(m.x, m.z, large ? 1.14 : m.humanoid ? 0.609 : 0.71, 196);
          }
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, contact);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 256, gl.RED, gl.UNSIGNED_BYTE, contactData);
        }
      }
      dirty = true;
    }
    function setDoors(mesh) {
      doors.upload(mesh.data);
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
      const cam = cameraFrame(
        view.flight?.lift ? { ...view, ...flightCamera(view, view.flight) } : view,
        width,
        height,
      );
      gl.enable(gl.DEPTH_TEST);
      const { rain = 0, snow = 0, haze = 0, sunset = 0, storm = 0 } = view.climate ?? {};
      const low = limit < 1400;
      const bolt =
        view.flashes && storm > 0.7 ? Math.max(0, 1 - Math.abs((time % 14700) - 8400) / 360) * 0.38 : 0;
      const values = [rain, snow, haze, sunset];
      if (hasShadow && dirty && night < 0.995 && !underground) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, mapSize, mapSize);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depth.handle);
        gl.uniform3fv(depth.anchor, anchor);
        gl.uniform1i(depth.sheets, 0);
        terrain.draw();
        doors.draw();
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
        slices[i] = l.index ?? 0;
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
        gl.uniform1i(pass.contact, 2);
        gl.uniform2f(pass.approach, view.flight?.lift || 0, eye?.y ?? 0);
        gl.uniform1i(pass.riding, 0);
        gl.uniform4fv(pass.flash, view.fx?.light ?? [0, 0, 0, 0]);
        gl.uniform1i(pass.shadowMap, 1);
        gl.uniform1i(pass.immersed, +first);
        gl.uniform1i(pass.ghost, +!!dead);
        gl.uniform1i(pass.shadows, +(hasShadow && !underground));
        gl.uniform1i(pass.cells, 3);
        gl.uniform1i(pass.occlusion, 4);
        gl.uniform1fv(pass['slices[0]'], slices);
        gl.uniform1i(pass.cavern, +underground);
        gl.uniform1i(pass.economy, +low);
        gl.uniform4fv(pass.climate, values);
        gl.uniform1f(pass.gust, view.still ? 0 : 0.45 + rain + storm);
        gl.uniform1f(pass.bolt, bolt);
        gl.uniform1f(pass.night, night);
        gl.uniform1f(pass.time, view.still ? 0 : time / 1000);
      }
      if (first) {
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(null);
        usePass(sky);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enable(gl.DEPTH_TEST);
      }
      usePass(solid);
      terrain.draw(first && groups ? visibleGroups(groups, cam) : null);
      doors.draw();
      actors.draw();
      if (first && view.horse) {
        gl.uniform1i(solid.riding, 1);
        horse.upload(view.horse.data);
        horse.draw();
      }
      if (first && view.gesture) {
        gl.uniform1i(solid.riding, 2);
        hands.upload(view.gesture.data);
        hands.draw();
      }
      const points = view.fx?.data;
      const instances =
        first && !view.still
          ? Math.floor((low ? 0.45 : 1) * (underground ? 190 : rain * 2200 + snow * 1200))
          : 0;
      if (count || points?.length || instances) {
        gl.bindVertexArray(null);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (instances) {
          usePass(weather);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instances);
        }
        if (count) {
          usePass(halos);
          gl.drawArrays(gl.POINTS, 0, count);
        }
        if (points?.length) {
          usePass(particles);
          gl.bindVertexArray(fxVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, fxBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, points, gl.STREAM_DRAW);
          gl.drawArrays(gl.POINTS, 0, points.length / 8);
        }
        gl.disable(gl.BLEND);
        gl.depthMask(true);
      }
    }
    upgradeMaterials(gl, sheets, lifetime.signal, atlas, pack)
      .catch(() => 0)
      .then((n) => {
        if (!lifetime.signal.aborted) onMaterials(n);
      });
    return {
      setScene,
      setActors,
      setDoors,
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
