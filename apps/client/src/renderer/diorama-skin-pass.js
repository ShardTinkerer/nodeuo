// Animated assets share the world's lights, shadow maps and material pass.
// CPU spans remain authoritative for picking and the depth prepass.
import { head, solidFragment } from './diorama-shaders.js';

const vertex =
  head +
  `
layout(location=0) in vec3 rest;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 ids;
layout(location=3) in vec4 amount;
layout(location=4) in vec2 uv;
layout(location=5) in vec3 base;
uniform vec4 joints[144];
uniform vec3 dye;
uniform int surface;
uniform float texelScale;
out vec3 p;
out vec3 tint;
out vec2 skin;
out vec2 rigUV;
out vec3 smoothDirection;
flat out int kind;
void main(){
 vec4 r=vec4(0.),s=r,t=r;
 for(int k=0;k<4;k++){
   int j=int(ids[k])*3;
   r+=joints[j]*amount[k];s+=joints[j+1]*amount[k];t+=joints[j+2]*amount[k];
 }
 vec4 v=vec4(rest,1.);
 p=vec3(dot(r,v),dot(s,v),dot(t,v));
 vec3 n=vec3(dot(r.xyz,normal),dot(s.xyz,normal),dot(t.xyz,normal));
 smoothDirection=n*inversesqrt(max(dot(n,n),.0000001));
 rigUV=uv;
 skin=surface==26||surface==27?vec2(rest.x+rest.z*.67,rest.y)*texelScale:uv;
 tint=base*dye;kind=surface;
 gl_Position=project(p);
}`;

function geometry(gl, mesh, stats) {
  const { vertices, faces, rig } = mesh;
  const stride = 19,
    data = [],
    indices = [],
    keys = new Map();
  for (let i = 0; i < faces.length; i += 4) {
    const rgb = faces[i + 3];
    for (let k = 0; k < 3; k++) {
      const j = faces[i + k],
        key = j * 16777216 + rgb;
      if (!keys.has(key)) {
        keys.set(key, data.length / stride);
        for (let n = 0; n < 3; n++) data.push(vertices[j * 3 + n] / 10000);
        for (let n = 0; n < 3; n++) data.push(rig.normals[j * 3 + n] / 32767);
        for (let n = 0; n < 4; n++) data.push(rig.joints[j * 4 + n]);
        for (let n = 0; n < 4; n++) data.push(rig.weights[j * 4 + n] / 255);
        for (let n = 0; n < 2; n++)
          data.push(rig.texture && rig.uv[j * 2 + n] >= 0 ? rig.uv[j * 2 + n] / 65535 : -1);
        data.push(((rgb >> 16) & 255) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255);
      }
      indices.push(keys.get(key));
    }
  }
  const vao = gl.createVertexArray(),
    vbo = gl.createBuffer(),
    ibo = gl.createBuffer(),
    texture = gl.createTexture();
  const destroy = () => {
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(vbo);
    gl.deleteBuffer(ibo);
    gl.deleteTexture(texture);
  };
  try {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    let offset = 0;
    for (const [index, n] of [3, 3, 4, 4, 2, 3].entries()) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, n, gl.FLOAT, false, stride * 4, offset * 4);
      offset += n;
    }
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const t = rig.texture;
    const bytes = t
      ? Uint8Array.from(atob(t.rgba), (c) => c.charCodeAt(0))
      : new Uint8Array([255, 255, 255, 255]);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      t?.width ?? 1,
      t?.height ?? 1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bytes,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    stats.uploadBytes += data.length * 4 + indices.length * 2 + bytes.length;
    return { vao, texture, length: indices.length, destroy };
  } catch (err) {
    destroy();
    throw err;
  }
}

export function createSkinPass(gl, { program, stats, own }) {
  const cache = new Map();
  let pass,
    failed = false,
    actors = [],
    spans;
  const clear = () => {
    for (const entry of cache.values()) entry.destroy();
    cache.clear();
    actors = [];
    spans = undefined;
    stats.rigActors = 0;
  };
  own(null, clear);
  return {
    clear,
    set(mesh) {
      actors = [];
      spans = undefined;
      stats.rigActors = 0;
      if (!mesh.rigs?.length || failed) return;
      try {
        pass ??= program(
          vertex,
          solidFragment.replace('#version 300 es', '#version 300 es\n#define RIG_PASS'),
        );
        const next = [];
        let cursor = 0;
        for (const rig of mesh.rigs) {
          let entry = cache.get(rig.mesh);
          if (!entry) entry = geometry(gl, rig.mesh, stats);
          cache.delete(rig.mesh);
          cache.set(rig.mesh, entry);
          if (cursor < rig.start) next.push({ start: cursor * 3, count: (rig.start - cursor) * 3 });
          actors.push({ entry, rig });
          cursor = rig.end;
        }
        if (cursor < mesh.count) next.push({ start: cursor * 3, count: (mesh.count - cursor) * 3 });
        spans = next;
        stats.rigActors = actors.length;
        const active = new Set(actors.map((a) => a.rig.mesh));
        for (const [key, entry] of cache) {
          if (cache.size <= 12) break;
          if (!active.has(key)) {
            cache.delete(key);
            entry.destroy();
          }
        }
      } catch (error) {
        failed = true;
        clear();
        console.warn('[3D] Using CPU poses', error.message);
      }
    },
    draw(usePass, ordinary, solid) {
      ordinary.draw(spans);
      if (!actors.length) return;
      usePass(pass);
      gl.uniform1i(pass.skinMap, 7);
      gl.activeTexture(gl.TEXTURE7);
      for (const { entry, rig } of actors) {
        const c = rig.color ?? 0xffffff;
        gl.uniform3f(pass.dye, ((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
        gl.uniform3f(pass.finishParams, rig.roughness ?? 0.66, rig.metallic ?? 0, rig.emissive ?? 0);
        gl.uniform1i(pass.surface, rig.material ?? 0);
        gl.uniform1f(pass.texelScale, rig.record.scale);
        gl.uniform4fv(pass['joints[0]'], rig.palette);
        gl.bindTexture(gl.TEXTURE_2D, entry.texture);
        gl.bindVertexArray(entry.vao);
        gl.drawElements(gl.TRIANGLES, entry.length, gl.UNSIGNED_SHORT, 0);
        stats.draws++;
        stats.triangles += entry.length / 3;
        stats.uploadBytes += rig.palette.byteLength;
      }
      gl.useProgram(solid.handle);
    },
  };
}
