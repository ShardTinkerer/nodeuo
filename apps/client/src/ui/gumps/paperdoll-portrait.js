// Use the world renderer's equipped model for the wardrobe. This tiny,
// orthographic pass draws only when clothing or the viewing angle changes.
// It shares the existing Pixi context, even when the 3D camera is running.
import { Sprite, Texture } from 'pixi.js';
import { assets } from '../../assets/asset-manager.js';
import { dragDrop } from '../../managers/drag-drop.js';
import { drawFigures, sampleFigure } from '../../renderer/diorama-figures.js';
import { bindEquipment } from '../../renderer/diorama-hand-model.js';
import { loadDioramaOverrides } from '../../renderer/diorama-overrides.js';
import { createGeometry, STRIDE, TRIANGLE_SIZE } from '../../renderer/diorama-geometry.js';
import { Control } from '../control.js';
import { FolioButton } from './folio-controls.js';

export function portraitFigure(mobile, catalog = assets) {
  const { body, hue, equipment, serial, name, dead } = mobile;
  const pose = { x: 0, y: 0, z: 0, direction: 4, body, hue, equipment, serial, name, dead };
  const actor = sampleFigure(pose, { player: pose }, catalog, { ox: 0, oz: 0, height: 0 });
  delete actor.gear[25];
  actor.mounted = false;
  return actor;
}

export function portraitMesh(actor) {
  const geometry = createGeometry(10000);
  drawFigures(geometry, [actor]);
  const { data } = geometry.finish();
  if (!data.length || geometry.full) throw Error('This outfit cannot be previewed.');
  let low = Infinity,
    high = -Infinity,
    radius = 0.01;
  for (let i = 0; i < data.length; i += STRIDE) {
    low = Math.min(low, data[i + 1]);
    high = Math.max(high, data[i + 1]);
    radius = Math.max(radius, Math.hypot(data[i], data[i + 2]));
  }
  return { data, low, high, radius };
}

// Decode the same optional octahedral direction as the WebGL renderer.
// Evaluate the light at three corners, then interpolate it with depth.
function cornerLight(value, ca, sa, fallback) {
  if (value >= 0) return fallback;
  const code = (-value - 1) & 65535;
  const u = (code & 255) / 127.5 - 1;
  const v = (code >> 8) / 127.5 - 1;
  const z = 1 - Math.abs(u) - Math.abs(v);
  const x = z < 0 ? (1 - Math.abs(v)) * (u < 0 ? -1 : 1) : u;
  const y = z < 0 ? (1 - Math.abs(u)) * (v < 0 ? -1 : 1) : v;
  const key = 0.66 * (z * ca - x * sa) - 0.46 * (x * ca + z * sa) + 0.59 * y;
  return Math.max(0, key / Math.hypot(x, y, z));
}

// Keep a fixed framing throughout the turn. Resolve crossing triangles per
// pixel so a cloak or shield occludes the right limb from either side.
export function drawPortrait({ data, low, high, radius }, angle, image, depth) {
  const { width, height, data: pixels } = image;
  const scale = Math.min((width * 0.48) / radius, (height * 0.94) / (high - low + radius * 0.22));
  const ca = Math.cos(angle),
    sa = Math.sin(angle),
    vertices = new Float32Array(9);
  pixels.fill(0);
  depth.fill(-Infinity);
  for (let i = 0; i < data.length; i += TRIANGLE_SIZE) {
    for (let v = 0, j = i; v < 9; v += 3, j += STRIDE) {
      const z = data[j + 2] * ca - data[j] * sa;
      const y = data[j + 1] - (high + low) / 2;
      vertices[v] = width / 2 + scale * (data[j] * ca + data[j + 2] * sa);
      vertices[v + 1] = height / 2 + scale * (z * 0.11 - y);
      vertices[v + 2] = scale * (z + y * 0.11);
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
    const light = ((0.66 * nz - 0.46 * nx - 0.59 * ny) * Math.sign(nz)) / norm;
    const rim = (1 - Math.abs(nz) / norm) ** 3;
    const skinned = data[i + 8] === 26 || data[i + 8] === 27;
    const shade = 255 * (skinned ? 1 : data[i + 6]);
    const j = i + (skinned ? 5 : 7);
    const flat = Math.max(0, light);
    const l0 = cornerLight(data[j], ca, sa, flat);
    const dl1 = cornerLight(data[j + STRIDE], ca, sa, flat) - l0;
    const dl2 = cornerLight(data[j + STRIDE * 2], ca, sa, flat) - l0;
    const r = data[i + 3] * 1.06;
    const g = data[i + 4];
    const blue = data[i + 5];
    const b = (blue < 0 ? Math.floor((-blue - 1) / 65536) / 255 : blue) * 0.95;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const u = ((x - ax) * vy - (y - ay) * vx) / nz;
        const v = ((y - ay) * ux - (x - ax) * uy) / nz;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + uz * u + vz * v;
        const p = y * width + x;
        if (z <= depth[p]) continue;
        depth[p] = z;
        const f = shade * (0.76 + 0.56 * (l0 + u * dl1 + v * dl2));
        pixels[4 * p] = r * f + 26 * rim;
        pixels[4 * p + 1] = g * f + 54 * rim;
        pixels[4 * p + 2] = b * f + 62 * rim;
        pixels[4 * p + 3] = 255;
      }
    }
  }
}

export class PaperdollPortrait extends Control {
  constructor({ x, y, w, h }, equip) {
    super();
    this.setLayoutId('portrait-model');
    this.setPosition(x, y);
    this.setSize(w, h);
    this.onDrop = this.onClick = equip;
    this.angle = -0.33;
    this.models = loadDioramaOverrides(() => {
      this.key = null;
      this.update(this.mobile);
    });
    const canvas = document.createElement('canvas');
    const width = (canvas.width = 2 * w),
      height = (canvas.height = 2 * h);
    this.ctx = canvas.getContext('2d');
    const light = this.ctx.createRadialGradient(w, 0.7 * h, 0, w, h, h + 18);
    light.addColorStop(0, '#385454');
    light.addColorStop(0.7, '#132528');
    light.addColorStop(1, '#091214');
    this.ctx.fillStyle = light;
    this.ctx.fillRect(0, 0, width, height);
    this.image = this.ctx.createImageData(width, height - 46);
    this.depth = new Float32Array(width * this.image.height);
    this.figure = document.createElement('canvas');
    this.figure.width = width;
    this.figure.height = this.image.height;
    this.texture = Texture.from(canvas, true);
    const picture = this.node.addChild(new Sprite(this.texture));
    picture.scale.set(0.5);
    const hint = this.add(new FolioButton('Inspect', Math.min(87, w-83), async () => {
      const { openGlass } = await import('../field-glass.js');
      if (this.mobile && !this.node.destroyed) openGlass(this.mobile.serial);
    }, {height:21,size:12}));
    hint.setLayoutId('label-portrait-turn');
    hint.tooltip = 'Inspect the full model. Drag the portrait to turn.';
    hint.setPosition((w - hint.width) / 2, h - 24);
    for (const dir of [-1, 1]) {
      const direction = dir < 0 ? 'left' : 'right';
      const button = this.add(
        new FolioButton(dir < 0 ? '‹' : '›', 30, () => this.turn((dir * Math.PI) / 4), {
          height: 21,
          size: 18,
        }),
      );
      button.setLayoutId('action-portrait-' + direction).setPosition(dir < 0 ? 8 : w - 38, h - 24);
      button._lbl.setLayoutId('label-portrait-' + direction);
    }
  }

  update(mobile) {
    if (!mobile) return;
    this.mobile = mobile;
    const actor = portraitFigure(mobile);
    bindEquipment(actor, this.models?.value);
    const key = JSON.stringify(actor);
    if (key === this.key) return;
    this.model = portraitMesh(actor);
    this.key = key;
    this.turn(0);
  }

  turn(delta) {
    this.angle = (this.angle + delta) % (2 * Math.PI);
    if (this.frame || !this.model) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      drawPortrait(this.model, this.angle, this.image, this.depth);
      this.figure.getContext('2d').putImageData(this.image, 0, 0);
      const { width, height } = this.image;
      const ctx = this.ctx;
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      for (const r of [0.32, 0.29, 0.22]) {
        ctx.beginPath();
        ctx.ellipse(width / 2, height * 0.948, width * r, height * r * 0.12, 0, 0, 2 * Math.PI);
        ctx.strokeStyle = '#937651';
        ctx.fillStyle = '#101719';
        ctx.fill();
        ctx.stroke();
      }
      ctx.shadowColor = '#040b0d';
      ctx.shadowBlur = 12;
      ctx.drawImage(this.figure, 0, 0);
      ctx.restore();
      this.texture.source.update();
    });
  }

  onWheel(delta) {
    this.turn((Math.sign(delta) * Math.PI) / 8);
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
    if (this.frame) cancelAnimationFrame(this.frame);
    super.dispose();
    this.texture.destroy(true);
  }
}
