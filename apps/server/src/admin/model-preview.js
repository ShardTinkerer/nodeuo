// Build the real client geometry and WebGL shaders into the authenticated
// admin bundle. No connection to a game session, world mutation or Pixi app.
import { mountMesh } from '../../../client/src/renderer/diorama-gl.js';
import { createGeometry, STRIDE } from '../../../client/src/renderer/diorama-geometry.js';
import { rig } from '../../../client/src/renderer/diorama-craft.js';
import { drawModel } from '../../../client/src/renderer/diorama-model-kit.js';
import { drawLife, sampleFigure, drawFigures } from '../../../client/src/renderer/diorama-life.js';
import {
  buildingHints,
  drawBuildings,
  sampleBuilding,
} from '../../../client/src/renderer/diorama-buildings.js';
import { drawPaths } from '../../../client/src/renderer/diorama-ground.js';
import { buildHousedataAccessor } from '../../../client/src/shared/housedata.js';
import { staticEntry } from '../../../client/src/shared/tiledata.js';

const origin = { ox: 0, oz: 0, height: 0 };
const center = { x: 0, y: 0, z: 0, dir: 4 };
const assets = new Map();
async function asset(name) {
  if (!assets.has(name))
    assets.set(
      name,
      fetch('/assets/' + name + '.json')
        .then((res) => {
          if (!res.ok) throw Error('Missing local ' + name + '.json.');
          return res.json();
        })
        .catch((e) => {
          assets.delete(name);
          throw e;
        }),
    );
  return assets.get(name);
}
let access;
async function drawStock(g, kind, id, pose) {
  if (kind === 'body') {
    const actor = { ...center, body: id, serial: 1 };
    drawFigures(g, [{ ...sampleFigure(actor, {}, {}, origin), ...pose }]);
    return;
  }
  const [tiledata, housedata, multis] = await Promise.all([
    asset('tiledata'),
    asset('housedata').catch(() => null),
    kind === 'multi' ? asset('multi') : null,
  ]);
  if (!access) access = buildHousedataAccessor(housedata);
  const local = {
    tiledata,
    housedata,
    houseRole: access?.roleFor,
    doorPiece: access?.doorPiece,
    multiTiles: (i) => multis?.multis?.[i],
  };
  const scene = { ...origin, houses: [], objects: [], ground: [], half: 18 };
  if (kind === 'multi') {
    const house = sampleBuilding({ ...center, multiId: id }, local, origin);
    if (!house) throw Error('No matching multi in local assets.');
    scene.houses.push(house);
  } else {
    const row = staticEntry(tiledata, id);
    if (!row) throw Error('No local static for this ID.');
    scene.objects.push({
      ...center,
      id,
      ...buildingHints(id, local),
      name: row.name?.toLowerCase(),
      height: row.height,
      flags: row.flags,
    });
  }
  const handled = drawBuildings(g, scene);
  drawPaths(g, scene, handled);
  drawLife(g, scene, handled);
}

// A small freestanding platform. Brass marks indicate the horizontal axes.
// Preserve the model's pivot. Fit its bounds once when a new model is opened.
function dais(g, y) {
  g.cone(0, y - 0.48, 0, 2.4, 2.4, 0.15, 0x646869, 32, 1, 4);
  g.cone(0, y - 0.33, 0, 2.22, 2.18, 0.24, 0x39464a, 32, 1, 4);
  g.cone(0, y - 0.12, 0, 2.24, 2.24, 0.048, 0xc79954, 32, 1, 16);
  g.cone(0, y - 0.072, 0, 2.19, 2.19, 0.069, 0x788385, 32, 1, 11);
  for (let i = 0; i < 32; i++) {
    const angle = (Math.PI * i) / 16;
    const mark = (a, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
    g.quad(
      mark(angle, 1.88),
      mark(angle + 0.196, 1.88),
      mark(angle + 0.196, 1.92),
      mark(angle, 1.92),
      0xc9a76b,
      1,
      16,
    );
    g.face(
      mark(angle - 0.022, 2.1),
      mark(angle + 0.022, 2.1),
      mark(angle, i % 4 ? 1.95 : 1.55),
      0xebc577,
      1,
      16,
    );
  }
  g.box(0, y - 0.6, 0, 36, 0.12, 36, 0x344246, 1, 11);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - 0.11,
      x = Math.sin(a) * 9,
      z = Math.cos(a) * 9;
    const r = rig(g, x, y, z, a + Math.PI);
    r.taper(0, -0.48, 0, 1.1, 1.1, 0.81, 0.81, 4.2, 0x566162, 4, 8);
    r.taper(0, 3.72, 0, 0.97, 0.97, 0.97, 0.97, 0.35, 0x6d7070, 4, 8);
    r.taper(0, 4.07, 0, 1.1, 1.1, 0, 0, 1.84, 0x444f57, 6, 8);
    r.taper(0, 4.07, 0, 0.91, 0.91, 0.91, 0.91, 0.14, 0xc09c6d, 16, 8);
    r.block(0, 1.3, 0.904, 0.23, 1.01, 0.07, 0xffbd6e, 9);
    r.block(0, 1.23, 0.92, 0.42, 0.09, 0.19, 0x64646a, 4);
    r.taper(0, 2.31, 0.904, 0.115, 0.035, 0, 0, 0.24, 0xffbd6e, 9, 4);
    const parapet = rig(
      g,
      Math.sin(a + Math.PI / 16) * 8.83,
      y,
      Math.cos(a + Math.PI / 16) * 8.83,
      a + Math.PI / 16,
    );
    parapet.block(0, -0.48, 0, 2.57, 1.36, 0.5, 0x49575b, 4);
    parapet.block(0, 0.88, 0, 2.61, 0.14, 0.56, 0x697074, 4);
    for (const dx of [-0.72, 0, 0.72]) parapet.block(dx, 1.02, 0, 0.43, 0.31, 0.52, 0x697074, 4);
  }
}
function bounds(data) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += STRIDE)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], data[i + k]);
      hi[k] = Math.max(hi[k], data[i + k]);
    }
  return { lo, hi, size: hi.map((n, i) => n - lo[i]) };
}
export function createPreview(canvas, onError) {
  let frame = 0,
    token = 0,
    drag,
    ready = false,
    night = 0.56,
    pivot = 1.3,
    zoom = 1,
    yaw = -0.48,
    pitch = -0.235;
  const gpu = mountMesh(canvas, schedule);
  gpu.setLimit(1500);
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!ready) return;
        const d = (4.75 / zoom) * Math.max(1, canvas.clientHeight / canvas.clientWidth);
        const eye = {
          x: -d * Math.sin(yaw) * Math.cos(pitch),
          y: pivot - d * Math.sin(pitch),
          z: d * Math.cos(yaw) * Math.cos(pitch),
        };
        gpu.render({ first: true, eye, yaw, pitch, zoom: 1, night, time: 3100 });
      });
  }
  const observer = new ResizeObserver(() => {
    gpu.resize();
    schedule();
  });
  observer.observe(canvas);
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, yaw, pitch };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    yaw = drag.yaw + (e.clientX - drag.x) * 0.009;
    pitch = Math.max(-1.43, Math.min(0.13, drag.pitch + (e.clientY - drag.y) * 0.007));
    schedule();
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  function zoomBy(factor) {
    zoom = Math.max(0.4, Math.min(2.4, zoom * factor));
    schedule();
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoomBy(e.deltaY > 0 ? 0.92 : 1.09);
  };
  canvas.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') yaw += e.key === 'ArrowRight' ? 0.2 : -0.2;
    else if (e.key === '+' || e.key === '-') zoomBy(e.key === '+' ? 1.1 : 0.91);
    else return;
    e.preventDefault();
    schedule();
  };
  canvas.onwebglcontextlost = () => {
    ready = false;
    onError('Graphics context lost. Reload this page.');
  };
  const draft = createGeometry(6400);
  async function show(record, stock, phase) {
    const nonce = ++token;
    const g = stock ? createGeometry(70000) : draft;
    g.reset();
    const pose =
      phase === 'idle' ? {} : { frame: 4, frames: 8, action: phase, stride: phase === 'walk' ? 0.26 : 0 };
    try {
      if (stock) await drawStock(g, record.kind, record.id, pose);
      else drawModel(g, record, { ...center, ...pose });
      if (token !== nonce) return;
      if (!g.count) throw Error('No standalone 3D model for this ID.');
      if (g.full) throw Error('This multi exceeds the preview geometry budget.');
      const count = g.count;
      const { data } = g.finish();
      const { lo, hi, size } = bounds(data);
      // Keep relative scale legible when changing the slider, with a second
      // fit for unusually large pieces that would otherwise fill the camera.
      const fit = Math.min(2.8 / Math.max(0.01, ...size, hi[1]), 1.03);
      const y = Math.min(0, lo[1] * fit) - 0.005;
      pivot = (hi[1] * fit + y) / 2;
      for (let i = 0; i < data.length; i += STRIDE) {
        data[i] = (data[i] - (lo[0] + hi[0]) / 2) * fit;
        data[i + 1] *= fit;
        data[i + 2] = (data[i + 2] - (lo[2] + hi[2]) / 2) * fit;
      }
      dais(g, y);
      if (g.full) throw Error('Preview exceeds geometry budget.');
      const lamps = [
        { x: -1.7, y: 2.56, z: 2.3, magic: false },
        { x: 1.2, y: 0.6, z: -1.8, magic: true },
      ];
      gpu.setScene(origin, { ...g.finish(), lamps });
      ready = true;
      schedule();
      return { count, size, fit };
    } catch (error) {
      if (nonce === token) onError(error.message);
    }
  }
  return {
    show,
    light(n) {
      night = n;
      schedule();
    },
    reset() {
      yaw = -0.48;
      pitch = -0.235;
      zoom = 1;
      schedule();
    },
    destroy() {
      token++;
      ready = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
      canvas.onwebglcontextlost = null;
      gpu.release();
    },
  };
}
