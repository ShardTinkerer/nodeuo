// Use the equipped world model in a shared orthographic studio. Only
// rebuild the mesh for a changed appearance. Pixi receives a colour plate.
import { PortraitStage } from '../portrait-stage.js';
import { portraitCamera } from '../../renderer/portrait-camera.js';
import { renderPortrait } from '../../renderer/portrait-gl.js';
import { Graphics, Sprite, Texture } from 'pixi.js';
import { assets } from '../../assets/asset-manager.js';
import { dragDrop } from '../../managers/drag-drop.js';
import { drawFigures, sampleFigure } from '../../renderer/diorama-figures.js';
import { bindEquipment } from '../../renderer/diorama-hand-model.js';
import { loadDioramaOverrides } from '../../renderer/diorama-overrides.js';
import { createGeometry, STRIDE, TRIANGLE_SIZE } from '../../renderer/diorama-geometry.js';
import { Control } from '../control.js';
import { FolioButton } from './folio-controls.js';

export function portraitFigure(mobile, catalog = assets) {
  const { body, hue, equipment, serial, name, dead, visualBody, definitionId } = mobile;
  const visualKey = mobile.visualKey ?? definitionId;
  const pose = {
    x: 0,
    y: 0,
    z: 0,
    direction: 4,
    body,
    hue,
    equipment,
    serial,
    name,
    dead,
    visualBody,
    visualKey,
    definitionId,
  };
  const actor = sampleFigure(pose, mobile.npc ? {} : { player: pose }, catalog, { ox: 0, oz: 0, height: 0 });
  delete actor.gear[25];
  actor.mounted = false;
  actor.detailTier = 3;
  actor.refine = true;
  actor.portrait = true;
  return actor;
}

export function portraitMesh(actor) {
  const geometry = createGeometry(80000);
  drawFigures(geometry, [actor]);
  const { data } = geometry.finish();
  if (!data.length || geometry.full) throw Error('This outfit cannot be previewed.');
  let low = Infinity,
    high = -Infinity,
    radius = 0.01;
  let eyeX = 0,
    eyeY = 0,
    eyeZ = 0,
    samples = 0;
  for (let i = 0; i < data.length; i += STRIDE) {
    low = Math.min(low, data[i + 1]);
    high = Math.max(high, data[i + 1]);
    radius = Math.max(radius, Math.hypot(data[i], data[i + 2]));
    if (data[i + 8] === 42) {
      eyeX += data[i];
      eyeY += data[i + 1];
      eyeZ += data[i + 2];
      samples++;
    }
  }
  // The actual eye vertices track the weight shift and head turn of the
  // current pose. Ignore unrelated creature materials in a humanoid close-up.
  const humanoid = actor.humanoid && !actor.ghost;
  const eyes = humanoid && samples ? { x: eyeX / samples, y: eyeY / samples, z: eyeZ / samples } : null;
  return { data, low, high, radius, humanoid, eyes };
}

// Decode the same optional octahedral direction as the WebGL renderer.
// Evaluate the light at three corners, then interpolate it with depth.
function cornerLight(value, ca, sa, fallback, side) {
  if (value >= 0) return fallback;
  const code = (-value - 1) & 65535;
  const u = (code & 255) / 127.5 - 1;
  const v = (code >> 8) / 127.5 - 1;
  const z = 1 - Math.abs(u) - Math.abs(v);
  const x = z < 0 ? (1 - Math.abs(v)) * (u < 0 ? -1 : 1) : u;
  const y = z < 0 ? (1 - Math.abs(u)) * (v < 0 ? -1 : 1) : v;
  const key = 0.66 * (z * ca - x * sa) + side * (x * ca + z * sa) + 0.59 * y;
  return Math.max(0, key / Math.hypot(x, y, z));
}

// Keep a fixed framing throughout the turn. Resolve crossing triangles per
// pixel so a cloak or shield occludes the right limb from either side.
export function drawPortrait(mesh, angle, image, depth, options = {}) {
  const { data } = mesh;
  const painted = !!options.illustrated;
  const side = (options.light?.side ?? -0.66) * 0.697;
  const warmth = options.light?.warmth ?? 0;
  const { width, height, data: pixels } = image;
  const { scale, centre, pan } = portraitCamera(mesh, width, height, options, angle);
  const ca = Math.cos(angle),
    sa = Math.sin(angle),
    vertices = new Float32Array(9);
  pixels.fill(0);
  depth.fill(-Infinity);
  for (let i = 0; i < data.length; i += TRIANGLE_SIZE) {
    for (let v = 0, j = i; v < 9; v += 3, j += STRIDE) {
      const z = data[j + 2] * ca - data[j] * sa;
      const y = data[j + 1] - centre;
      vertices[v] = width / 2 + scale * (data[j] * ca + data[j + 2] * sa - pan);
      vertices[v + 1] = height / 2 + scale * (z * 0.045 - y);
      vertices[v + 2] = scale * (z + y * 0.045);
    }
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = vertices;
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (Math.abs(nz) < 0.001) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(width - 1, Math.max(ax, bx, cx));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(height - 1, Math.max(ay, by, cy));
    const norm = Math.hypot(nx, ny, nz);
    const light = ((0.66 * nz + side * nx - 0.59 * ny) * Math.sign(nz)) / norm;
    const rim = (1 - Math.abs(nz) / norm) ** 3;
    const mat = data[i + 8];
    const skinned = mat === 26 || mat === 27 || mat === 38 || mat === 39 || mat === 41;
    const shade = 255 * (options.light?.exposure ?? 1);
    const s0 = skinned ? 1 : data[i + 6];
    const ds1 = skinned ? 0 : data[i + STRIDE + 6] - s0;
    const ds2 = skinned ? 0 : data[i + STRIDE * 2 + 6] - s0;
    const j = i + (skinned ? 5 : 7);
    const flat = Math.max(0, light);
    const l0 = cornerLight(data[j], ca, sa, flat, side);
    const dl1 = cornerLight(data[j + STRIDE], ca, sa, flat, side) - l0;
    const dl2 = cornerLight(data[j + STRIDE * 2], ca, sa, flat, side) - l0;
    const r = data[i + 3] * (1.06 + warmth * 0.14);
    const g = data[i + 4];
    const blue = data[i + 5];
    const b = (blue < 0 ? Math.floor((-blue - 1) / 65536) / 255 : blue) * (0.95 - warmth * 0.18);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = ((x - ax) * vy - (y - ay) * vx) / nz;
        const v = ((y - ay) * ux - (x - ax) * uy) / nz;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + uz * u + vz * v;
        const p = y * width + x;
        if (z <= depth[p]) continue;
        depth[p] = z;
        const lambert = l0 + u * dl1 + v * dl2;
        const luster = mat === 16 || mat === 38 || mat === 39 || mat === 40;
        const highlight = luster ? Math.max(0, lambert - 0.65) ** 2 * 2.3 : 0;
        const fibre = painted && (mat === 37 || mat === 15) ? Math.sin((x + y * 1.6) * 0.79) * 0.035 : 0;
        const f = shade * (s0 + u * ds1 + v * ds2) * (0.64 + 0.65 * lambert + highlight + fibre);
        pixels[4 * p] = r * f + 26 * rim;
        pixels[4 * p + 1] = g * f + 54 * rim;
        pixels[4 * p + 2] = b * f + 62 * rim;
        pixels[4 * p + 3] = 255;
      }
    }
  }
}

const fallback = new WeakMap();
export function paintPortrait(ctx, mesh, angle, options = {}) {
  const { width, height } = ctx.canvas;
  const source = renderPortrait(mesh, angle, width, height, options);
  if (source) {
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    return 'webgl2';
  }
  let store = fallback.get(ctx);
  if (!store || store.image.width !== width || store.image.height !== height) {
    store = { image: ctx.createImageData(width, height), depth: new Float32Array(width * height) };
    fallback.set(ctx, store);
  }
  drawPortrait(mesh, angle, store.image, store.depth, options);
  ctx.putImageData(store.image, 0, 0);
  return 'canvas';
}

export class PaperdollPortrait extends Control {
  constructor({ x, y, w, h }, equip, illustrated = false) {
    super();
    this.setLayoutId('portrait-model');
    this.setPosition(x, y);
    this.setSize(w, h);
    this.onDrop = this.onClick = equip;
    this.models = loadDioramaOverrides(() => {
      this.key = null;
      this.update(this.mobile);
    });
    const canvas = document.createElement('canvas');
    canvas.width = w * 3;
    canvas.height = (h - 25) * 3;
    // Resolve each 2x2 group before sending the plate to Pixi. Classic can
    // otherwise skip a whole seam or eye glint when reducing the 3x image.
    // This also quarters the per-frame upload without blurring the 2D layers.
    const plate = document.createElement('canvas');
    plate.width = Math.ceil(canvas.width / 2);
    plate.height = Math.ceil(canvas.height / 2);
    const output = plate.getContext('2d', { alpha: false });
    this.texture = Texture.from(plate, true);
    this.texture.source.scaleMode = 'linear';
    this.texture.source.autoGenerateMipmaps = false;
    const picture = this.node.addChild(new Sprite(this.texture));
    picture.scale.set(w / plate.width, (h - 25) / plate.height);
    this.stage = new PortraitStage(
      canvas,
      paintPortrait,
      () => {
        output.drawImage(canvas, 0, 0, plate.width, plate.height);
        this.texture.source.update();
      },
      () => !!this.node.parent && this.node.visible && !document.querySelector('.uo-fit[open]'),
    );
    this.stage.illustrated = illustrated;
    this.stage.canvas.dataset.portrait = illustrated ? 'illustrated' : '3d';
    const zoom = this.add(new FolioButton('Zoom', 47, () => this.zoom(1), { height: 21, size: 11 }));
    zoom.setLayoutId('action-portrait-zoom').setPosition(38, h - 24);
    zoom._lbl.setLayoutId('label-portrait-zoom');
    this.zoomButton = zoom;
    zoom.tooltip = 'Switch between full body, gear and face. Scroll to zoom.';
    const hint = this.add(
      new FolioButton(
        'Inspect',
        56,
        async () => {
          const { openGlass } = await import('../field-glass.js');
          if (this.mobile && !this.node.destroyed) openGlass(this.mobile.serial);
        },
        { height: 21, size: 12 },
      ),
    );
    hint.setLayoutId('label-portrait-turn');
    hint.tooltip = 'Inspect the full model. Drag the portrait to turn.';
    hint.setPosition(90, h - 24);
    const expand = this.add(
      new FolioButton(
        '',
        24,
        async () => {
          const { openPortraitStudio } = await import('../portrait-studio.js');
          if (this.mobile) openPortraitStudio(this.stage, this.mobile.name, this.mobile.equipment);
        },
        { height: 23 },
      ),
    );
    expand.setLayoutId('action-portrait-expand').setPosition(w - 29, 5);
    expand.tooltip = 'Open full-screen portrait studio';
    const corners = expand.node.addChild(new Graphics());
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        corners
          .moveTo(12 + x * 2, 11 + y * 6)
          .lineTo(12 + x * 6, 11 + y * 6)
          .lineTo(12 + x * 6, 11 + y * 2);
      }
    corners.stroke({ color: 0xffdf98, width: 1.5 });
    for (const dir of [-1, 1]) {
      const direction = dir < 0 ? 'left' : 'right';
      const button = this.add(
        new FolioButton(dir < 0 ? '‹' : '›', 27, () => this.turn((dir * Math.PI) / 6), {
          height: 21,
          size: 17,
        }),
      );
      button.setLayoutId('action-portrait-' + direction).setPosition(dir < 0 ? 6 : w - 34, h - 24);
      button._lbl.setLayoutId('label-portrait-' + direction);
    }
  }

  update(mobile) {
    if (!mobile) return;
    this.mobile = mobile;
    const actor = portraitFigure(mobile);
    bindEquipment(actor, this.models?.value);
    const key = JSON.stringify(actor);
    if (key === this.key) {
      this.stage.location();
      return;
    }
    this.model = portraitMesh(actor);
    this.key = key;
    this.stage.set(this.model);
  }

  get frame() {
    return this.stage.frame;
  }
  get angle() {
    return this.stage.angle;
  }
  setStyle(illustrated) {
    this.stage.illustrated = illustrated;
    this.stage.canvas.dataset.portrait = illustrated ? 'illustrated' : '3d';
    this.stage.draw();
  }
  turn(delta) {
    this.stage.turn(delta);
  }
  zoom(delta, loop = true) {
    const steps = ['full', 'detail', 'face'];
    const index = steps.indexOf(this.stage.focus) + delta;
    this.stage.focus = steps[loop ? (index + 3) % 3 : Math.min(2, Math.max(0, index))];
    this.stage.layer = 13;
    this.zoomButton.setLabel({ full: 'Zoom', detail: 'Face', face: 'Full' }[this.stage.focus]);
    this.stage.draw();
  }

  onWheel(delta) {
    this.zoom(-Math.sign(delta), false);
  }

  onMouseDown(button, _x, _y, event) {
    if (button || dragDrop.isHolding()) return;
    this.drag?.abort();
    const drag = (this.drag = new AbortController());
    const options = { signal: drag.signal };
    let x = event.clientX;
    window.addEventListener(
      'mousemove',
      (e) => {
        this.turn((e.clientX - x) * 0.022);
        x = e.clientX;
      },
      options,
    );
    for (const name of ['mouseup', 'blur']) window.addEventListener(name, () => drag.abort(), options);
  }

  dispose() {
    this.models?.destroy();
    this.mobile = null;
    this.drag?.abort();
    this.stage.dispose();
    this.model = null;
    super.dispose();
    this.texture.destroy(true);
  }
}
