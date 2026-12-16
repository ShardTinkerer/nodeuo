import { cameraFrame } from '../renderer/diorama-gl.js';
import { label, picture } from './diorama-loot.js';
import { FLAG_CONTAINER, FLAG_WEARABLE, FLAG_GENERIC, FLAG_LIGHT_SRC } from '../shared/tiledata-flags.js';
import { staticEntry } from '../shared/tiledata.js';
import { isLantern, litLantern } from '../renderer/diorama-wardrobe.js';
import './styles/diorama-field.css';

// Project from the actual eye, even when the arm of the shoulder camera
// retracts. Only screen positions are computed here. Picks remain mesh rays.
export function projectMark(cam, x, y, z) {
  const b = cam.basis,
    l = cam.lens;
  x -= cam.eye[0];
  y -= cam.eye[1];
  z -= cam.eye[2];
  const depth = x * b[6] + y * b[7] + z * b[8];
  if (depth < 0.1) return null;
  const u = ((x * b[0] + y * b[1] + z * b[2]) * l[0]) / depth;
  const v = ((x * b[3] + y * b[4] + z * b[5]) * l[1]) / depth + l[2];
  if (Math.abs(u) > 0.97 || Math.abs(v) > 0.93) return null;
  return { x: (1 + u) / 2, y: (1 - v) / 2 };
}

export function visibleDrop(o, item, model, world) {
  if (
    !item ||
    item.parent ||
    item.hidden ||
    item.flags & 0x80 ||
    o.id !== item.itemId ||
    model.map !== world.mapId ||
    (item.map ?? world.mapId) !== world.mapId ||
    item.x !== model.ox + o.x ||
    item.y !== model.oz + o.z ||
    Math.abs((item.z ?? 0) - model.height - 7 * o.y) > 0.01
  )
    return false;
  return Math.max(Math.abs(world.player.x - item.x), Math.abs(world.player.y - item.y)) <= 6;
}

export function mountField(root, world, assets, distance) {
  const holder = document.createElement('div'),
    tags = document.createElement('div');
  holder.className = 'd-grips';
  tags.className = 'd-scatter';
  holder.setAttribute('aria-label', 'In hand');
  tags.setAttribute('aria-label', 'Nearby items');
  root.append(tags, holder);
  const control = root.querySelector('[data-items]');
  const nodes = [];
  let on = false,
    lastKey = '',
    next = 0,
    drops = [];
  function toggle() {
    on = !on;
    control.setAttribute('aria-pressed', String(on));
    next = 0;
    tags.hidden = !on;
    return on;
  }
  function scene(model, mesh) {
    drops = [];
    for (const o of model.objects) {
      if (!o.serial) continue;
      const pos = mesh.itemPoses?.get(o.serial);
      if (pos || o.id === 0x2006 || o.flags & (FLAG_CONTAINER | FLAG_WEARABLE | FLAG_GENERIC))
        drops.push({ o, pos: pos ?? o });
    }
    next = 0;
    tags.hidden = true;
  }
  function equip() {
    const eq = world.player?.equipment;
    const items = [eq?.get(2), eq?.get(1)];
    const key = items.map((i) => i && [i.serial, i.itemId, i.name, i.amount].join('/')).join('|');
    if (key === lastKey) return;
    lastKey = key;
    holder.replaceChildren();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it) continue;
      const card = document.createElement('div'),
        icon = document.createElement('canvas'),
        name = document.createElement('b');
      icon.width = icon.height = 42;
      name.textContent = label(assets, it);
      const meta = staticEntry(assets.tiledata, it.itemId);
      const hand = { id: it.itemId, name: meta?.name?.toLowerCase() };
      if (isLantern(hand)) {
        const burning = meta?.flags != null ? !!(meta.flags & FLAG_LIGHT_SRC) : litLantern(hand);
        name.textContent += burning ? ' · Lit' : ' · Unlit';
      }
      card.append(icon, name);
      holder.appendChild(card);
      picture(icon, assets, it.itemId);
    }
  }
  function update(view, model, now, hidden) {
    if (!view.first || hidden || view.eye.dead || world.playerGhost) {
      holder.hidden = tags.hidden = true;
      next = 0;
      return;
    }
    if (now < next) return;
    next = now + (on ? 54 : 175);
    equip();
    holder.hidden = false;
    tags.hidden = !on;
    if (!on) return;
    const w = root.clientWidth,
      h = root.clientHeight;
    if (!w || !h) return;
    const cam = cameraFrame(view, w, h);
    const candidates = [];
    for (const { o, pos } of drops) {
      const item = world.items.get(o.serial);
      if (!visibleDrop(o, item, model, world)) continue;
      const y = pos.y + Math.max(0.13, Math.min(1.3, o.height / 7 + 0.07));
      const mark = projectMark(cam, pos.x, y, pos.z);
      if (!mark) continue;
      const d = Math.hypot(view.eye.x - pos.x, view.eye.y - y, view.eye.z - pos.z);
      candidates.push({ item, pos, y, mark, d });
    }
    candidates.sort((a, b) => a.d - b.d || a.item.serial - b.item.serial);
    const slots = [];
    const width = Math.min(148, Math.floor(w * 0.34));
    for (const { item, pos, y, mark } of candidates.slice(0, 20)) {
      if (slots.length >= 10) break;
      const covered = (eye, side) => {
        const dx = pos.x - eye.x + cam.basis[0] * side,
          dy = y - eye.y,
          dz = pos.z - eye.z + cam.basis[2] * side;
        const len = Math.hypot(dx, dy, dz);
        return len > 0.1 && distance(eye, dx / len, dy / len, dz / len, len, item.serial) < len - 0.035;
      };
      // Partial cover is common in piles. Require one clear sightline from
      // both the camera and character to the same part of this object.
      if (![0, 0.12, -0.12].some((s) => !covered(view.eye, s) && (!view.origin || !covered(view.origin, s))))
        continue;
      const x = Math.min(w - width / 2 - 5, Math.max(width / 2 + 5, Math.round(mark.x * w)));
      let top = Math.min(h - 135, Math.round(mark.y * h) - 30);
      for (let i = 0; i < 4; i++) {
        const bump = slots.find((s) => Math.abs(s.x - x) < width && Math.abs(s.top - top) < 29);
        if (!bump) break;
        top = bump.top - 30;
      }
      if (top < 95 || slots.some((s) => Math.abs(s.x - x) < width && Math.abs(s.top - top) < 29)) continue;
      let node = nodes[slots.length];
      if (!node) {
        node = document.createElement('span');
        node.append(document.createElement('b'));
        tags.append(node);
        nodes.push(node);
      }
      const text = label(assets, item) + (item.amount > 1 ? ' ×' + item.amount : '');
      if (node.firstChild.textContent !== text) node.firstChild.textContent = text;
      node.dataset.serial = String(item.serial);
      node.hidden = false;
      node.style.transform = 'translate(' + x + 'px,' + top + 'px)';
      node.style.setProperty('--leader', Math.max(8, Math.round(mark.y * h) - top + 6) + 'px');
      slots.push({ x, top });
    }
    for (let i = slots.length; i < nodes.length; i++) nodes[i].hidden = true;
  }
  return { toggle, scene, update };
}
