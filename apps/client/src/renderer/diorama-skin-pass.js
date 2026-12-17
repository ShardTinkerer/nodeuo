// Animated assets share the world's lights, shadow maps and material pass.
// CPU spans remain authoritative for picking and the depth prepass.
import { head, solidFragment } from './diorama-shaders.js';

import { SKIN_STRIDE, skinBuffers } from './diorama-rig-packet.js';
import { decodeBytes } from '../shared/model-rig.js';
const vertex =
  head +
  `
layout(location=0) in vec3 rest;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 ids;
layout(location=3) in vec4 amount;
layout(location=4) in vec2 uv;
layout(location=5) in vec3 base;
layout(location=6) in float coating;
uniform vec4 joints[144];
uniform int surface;
uniform float texelScale;
out vec3 p;
out vec3 tint;
out vec2 skin;
out vec2 rigUV;
out vec3 localPoint;
flat out int detailSurface;
flat out int dyeRegion;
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
  dyeRegion=max(0,int(coating))>>5;
  detailSurface=int(coating)&31;
  if(detailSurface==31)detailSurface=-1;
  kind=detailSurface<0?surface:detailSurface;
 localPoint=rest*texelScale;
 skin=vec2(localPoint.x+localPoint.z*.67,localPoint.y);
 tint=base;
 gl_Position=project(p);
}`;

export const skinSources = [vertex, solidFragment.replace('#version 300 es', '#version 300 es\n#define RIG_PASS')];

function atlasCache(gl, stats) {
  const textures = new Map();
  return function acquire(source) {
    const cached = textures.get(source);
    if (cached) {
      cached.count++;
      return cached;
    }
    const texture = gl.createTexture();
    try {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      const bytes = source ? decodeBytes(source.rgba) : new Uint8Array([255, 255, 255, 255]);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        source?.width ?? 1,
        source?.height ?? 1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bytes,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      stats.uploadBytes += bytes.byteLength;
      const size = Math.ceil((bytes.byteLength * 4) / 3);
      stats.rigGpuBytes += size;
      const entry = {
        texture,
        count: 1,
        release() {
          if (--entry.count) return;
          gl.deleteTexture(texture);
          textures.delete(source);
          stats.rigGpuBytes -= size;
        },
      };
      textures.set(source, entry);
      return entry;
    } catch (err) {
      gl.deleteTexture(texture);
      throw err;
    }
  };
}
function geometry(gl, mesh, stats, acquire) {
  const { data, indices } = skinBuffers(mesh);
  const size = data.byteLength + indices.byteLength;
  const vao = gl.createVertexArray(),
    vbo = gl.createBuffer(),
    ibo = gl.createBuffer();
  let atlas;
  const destroy = () => {
    gl.deleteVertexArray(vao);
    gl.deleteBuffer(vbo);
    gl.deleteBuffer(ibo);
    if (atlas) {
      atlas.release();
      stats.rigGpuBytes -= size;
    }
  };
  try {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    let offset = 0;
    for (const [index, n] of [3, 3, 4, 4, 2, 3, 1].entries()) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, n, gl.FLOAT, false, SKIN_STRIDE * 4, offset * 4);
      offset += n;
    }
    atlas = acquire(mesh.rig.texture);
    stats.rigGpuBytes += size;
    stats.uploadBytes += size;
    return { vao, texture: atlas.texture, length: indices.length, destroy };
  } catch (err) {
    destroy();
    throw err;
  }
}
export function createSkinPass(gl, { program, stats, own }) {
  const cache = new Map();
  stats.rigGpuBytes = 0;
  const acquire = atlasCache(gl, stats);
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
        pass ??= program(...skinSources);
        const next = [];
        let cursor = 0;
        for (const rig of mesh.rigs) {
          let entry = cache.get(rig.mesh);
          if (!entry) entry = geometry(gl, rig.mesh, stats, acquire);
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
          if (cache.size <= 12 && stats.rigGpuBytes <= 12 * 1024 * 1024) break;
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
        const c = rig.dye ?? rig.color ?? 0xffffff;
        gl.uniform4f(
          pass.dye,
          ((c >> 16) & 255) / 255,
          ((c >> 8) & 255) / 255,
          (c & 255) / 255,
          rig.dye == null ? 0 : (rig.dyeSurface ?? -2),
        );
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
