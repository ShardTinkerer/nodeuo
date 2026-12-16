import { head } from './diorama-shaders.js';

// A query tests a padded box, never the object's just-drawn triangles.
// Reject results from old cameras, cutaways and streamed terrain. Never
// request a blocking read or make an occluded cell wait to be visible.
export function depthCells(gl, { own, program, stats }) {
  let generation = 0,
    previous,
    lastCut,
    stationary = false,
    cursor = 0,
    probe,
    vao;
  const pool = [],
    hidden = new Map(),
    output = [];
  const reset = () => {
    generation++;
    previous = null;
    stationary = false;
    hidden.clear();
    stats.hiddenCells = 0;
  };
  function init() {
    probe = program(
      head +
        `
    uniform vec3 lowerCorner;
    uniform vec3 upperCorner;
    const int corners[36]=int[36](0,1,2,2,1,3,4,6,5,5,6,7,0,4,1,1,4,5,2,3,6,6,3,7,0,2,4,4,2,6,1,5,3,3,5,7);
    void main(){
      int i=corners[gl_VertexID];
      gl_Position=project(mix(lowerCorner,upperCorner,vec3(i&1,(i>>1)&1,(i>>2)&1)));
    }`,
      `#version 300 es
    precision mediump float;
    out vec4 testColour;
    void main(){testColour=vec4(0.);}`,
    );
    vao = own(gl.createVertexArray(), gl.deleteVertexArray);
    for (let i = 0; i < 8; i++) pool.push({ query: own(gl.createQuery(), gl.deleteQuery) });
  }
  function filter(cells, camera, cut) {
    if (!cells || cells.length < 10 || !gl.createQuery) {
      reset();
      return cells;
    }
    // cameraFrame produces fresh immutable arrays, so keep just one previous
    // frame. Do not stringify 16 floating point values on every mouse move.
    const same = (v, p) => v.every((value, i) => value === p[i]);
    if (
      !previous ||
      lastCut !== cut ||
      !same(camera.eye, previous.eye) ||
      !same(camera.basis, previous.basis) ||
      !same(camera.lens, previous.lens)
    ) {
      reset();
      previous = camera;
      lastCut = cut;
      return cells;
    }
    stationary = true;
    if (!probe) init();
    for (const job of pool) {
      if (!job.cell || !gl.getQueryParameter(job.query, gl.QUERY_RESULT_AVAILABLE)) continue;
      if (job.generation === generation) {
        if (gl.getQueryParameter(job.query, gl.QUERY_RESULT)) hidden.delete(job.cell);
        else hidden.set(job.cell, stats.frames + 10);
      }
      job.cell = null;
    }
    output.length = 0;
    for (const c of cells) if (!(hidden.get(c) >= stats.frames)) output.push(c);
    stats.hiddenCells = cells.length - output.length;
    return output;
  }
  function issue(cells, cam) {
    if (!probe || !stationary || !cells?.length) return;
    let sent = 0,
      checked = 0;
    for (const job of pool) {
      if (job.cell) continue;
      let c;
      while (checked++ < cells.length) {
        const at = cells[cursor++ % cells.length];
        if (at.depth > 1 && at.count > 450) {
          c = at;
          break;
        }
      }
      if (!c) break;
      if (!sent) {
        gl.bindVertexArray(vao);
        gl.useProgram(probe.handle);
        gl.uniform3fv(probe.eye, cam.eye);
        gl.uniformMatrix3fv(probe.basis, false, cam.basis);
        gl.uniform4fv(probe.lens, cam.lens);
        gl.colorMask(false, false, false, false);
        gl.depthMask(false);
      }
      job.generation = generation;
      job.cell = c;
      gl.uniform3f(probe.lowerCorner, c.lo[0] - 0.32, c.lo[1] - 0.12, c.lo[2] - 0.32);
      gl.uniform3f(probe.upperCorner, c.hi[0] + 0.32, c.hi[1] + 0.12, c.hi[2] + 0.32);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, job.query);
      gl.drawArrays(gl.TRIANGLES, 0, 36);
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      stats.draws++;
      stats.triangles += 12;
      if (++sent === 4) break;
    }
    if (sent) {
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
    }
  }
  return { reset, filter, issue };
}
