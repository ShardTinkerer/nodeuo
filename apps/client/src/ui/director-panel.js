import { camera } from '../renderer/camera.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { clientPerformanceGovernor } from '../shared/runtime-governor.js';
import { PathPanorama, framePlan, album, encodeImage, ALBUM_LIMIT } from './path-panorama.js';
import './styles/director.css';

function add(parent, tag, text = '', cls = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
function download(blob, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `NodeUO-${type}-${Date.now()}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export class DirectorPanel {
  constructor(director) {
    this.director = director;
    this.scope = profile.storageScope;
    this.urls = [];
    this.root = add(document.body, 'section', '', 'nu-director');
    this.root.setAttribute('aria-label', 'Director camera');
    for (const event of ['pointerdown', 'mousedown', 'wheel', 'dblclick', 'contextmenu', 'keydown']) {
      this.root.addEventListener(event, (e) => e.stopPropagation());
    }
    const header = add(this.root, 'div', '', 'dc-row');
    add(header, 'strong', '✧  Director');
    this.select = add(header, 'select');
    this.select.setAttribute('aria-label', 'Follow subject');
    this.select.onchange = () => {
      director.serial = Number(this.select.value);
    };
    this.button(header, 'Wide', () => director.frame(17 / 22));
    this.button(header, 'Close-up', () => director.frame(2));
    this.button(header, 'Reset', () => director.home());
    this.button(header, 'Photo PNG', async () => {
      const photo = director.scene._voyage.media.photo(false);
      download(await encodeImage(photo), 'photo');
      this.notice('Clean photograph exported.');
    }).className = 'dc-accent';
    this.button(header, 'Walk', () => this.toggle());
    this.button(header, 'Album', () => this.library());
    this.button(header, '×', () => this.exit()).setAttribute('aria-label', 'Close camera');
    this.detail = add(this.root, 'div', '', 'dc-detail');
    this.status = add(this.root, 'output', 'Follow a nearby character or start a walk to stitch a panorama.');
    this.escape = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (this.viewer) {
          e.preventDefault();
          this.viewer.close();
          return;
        }
        this.exit();
      }
    };
    document.addEventListener('keydown', this.escape, true);
    this.nextUi = 0;
    this.nextShot = 0;
  }
  show(opts) {
    this.root.hidden = false;
    this.refresh(world.player);
    if (opts?.panorama && !this.walk) this.toggle();
  }
  button(parent, label, action) {
    const b = add(parent, 'button', label);
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try {
        await action();
      } catch (e) {
        this.notice(e.message || 'Operation unavailable.');
      } finally {
        b.disabled = false;
      }
    };
    return b;
  }
  notice(text) {
    this.status.textContent = text;
  }
  refresh(p) {
    const w = Math.min(camera.viewW - 14, innerWidth - 14, 810);
    const x = Math.min(innerWidth - w - 7, Math.max(7, camera.viewX + (camera.viewW - w) / 2));
    const b = Math.max(8, innerHeight - camera.viewY - camera.viewH + 10);
    Object.assign(this.root.style, { width: `${w}px`, left: `${x}px`, bottom: `${b}px` });
    if (!p || document.activeElement === this.select) return;
    const subjects = [['Player', 0]];
    for (const serial of this.director.scene._mobiles.sprites.keys()) {
      const m = this.director.subject(serial, p);
      if (!m) continue;
      const name = (m.name || 'Creature').slice(0, 30);
      subjects.push([`${name} · ${m.x},${m.y}`, serial]);
      if (subjects.length > 60) break;
    }
    const stamp = JSON.stringify(subjects);
    if (stamp !== this.stamp) {
      this.stamp = stamp;
      this.select.replaceChildren(...subjects.map(([name, id]) => new window.Option(name, String(id))));
    }
    this.select.value = String(this.director.serial);
  }
  clearDetail() {
    this.viewer?.close();
    this.viewer?.remove();
    this.viewer = null;
    this.detail.replaceChildren();
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls = [];
    this.inLibrary = false;
    this.page = (this.page || 0) + 1;
  }
  async library() {
    if (this.inLibrary) {
      this.clearDetail();
      if (this.walk) this.drawWalk();
      else this.notice('Choose Walk for a new panorama or Photo PNG for a single frame.');
      return;
    }
    this.recording = false;
    this.clearDetail();
    const page = this.page;
    this.inLibrary = true;
    const items = await album(this.scope);
    if (this.page !== page) return;
    this.notice(`${items.length} / ${ALBUM_LIMIT} panoramas · Stored in this browser for this character.`);
    const shelf = add(this.detail, 'div', '', 'dc-shelf');
    if (!items.length) add(shelf, 'p', 'Walk through a town, then choose Keep in album.');
    for (const [index, item] of items.reverse().entries()) {
      const card = add(shelf, 'article');
      const open = this.button(card, '', () => this.preview(items, index));
      open.className = 'dc-thumbnail';
      open.setAttribute('aria-label', `View panorama ${index + 1}`);
      const img = add(open, 'img');
      img.alt = `Facet ${item.map} · ${item.frames} frames`;
      img.src = URL.createObjectURL(item.blob);
      this.urls.push(img.src);
      add(card, 'small', `${new Date(item.created).toLocaleDateString()} · ${item.frames} frames`);
      this.button(card, 'PNG', () => download(item.blob, 'walk'));
      const del = this.button(card, 'Remove', async () => {
        if (del.textContent !== 'Confirm') {
          del.textContent = 'Confirm';
          return;
        }
        await album(this.scope, 'delete', item.id);
        if (this.page === page) {
          this.inLibrary = false;
          await this.library();
        }
      });
    }
  }
  preview(items, index) {
    const viewer = add(document.body, 'dialog', '', 'nu-panorama');
    this.viewer = viewer;
    viewer.setAttribute('aria-label', 'Panorama viewer');
    viewer.onclose = () => {
      viewer.remove();
      if (this.viewer === viewer) this.viewer = null;
    };
    const img = add(viewer, 'img');
    const controls = add(viewer, 'div');
    const caption = add(controls, 'output');
    const move = (delta) => {
      index = (index + delta + items.length) % items.length;
      const item = items[index];
      img.src = this.urls[index];
      img.alt = `Panorama · Facet ${item.map}`;
      caption.textContent = `${index + 1} / ${items.length} · ${new Date(item.created).toLocaleString()} · ${item.frames} frames`;
    };
    if (items.length > 1) {
      this.button(controls, '‹ Previous', () => move(-1));
      this.button(controls, 'Next ›', () => move(1));
    }
    this.button(controls, 'Export PNG', () => download(items[index].blob, 'walk'));
    this.button(controls, 'Close', () => viewer.close());
    viewer.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowLeft') move(-1);
      if (e.key === 'ArrowRight') move(1);
    };
    move(0);
    viewer.showModal();
  }
  toggle() {
    if (!this.walk) {
      this.walk = new PathPanorama(world.mapId);
      this.saved = 0;
      this.recording = true;
      this.nextShot = 0;
    } else if (!this.inLibrary) this.recording = !this.recording;
    this.drawWalk();
  }
  drawWalk() {
    this.clearDetail();
    const w = this.walk;
    const row = add(this.detail, 'div', '', 'dc-row');
    row.append(w.thumb);
    this.counter = add(row, 'strong', w.shots.length + ' frames');
    this.button(row, this.recording ? 'Pause' : 'Resume', () => this.toggle());
    const save = async (keep) => {
      this.recording = false;
      this.drawWalk();
      if (!w.shots.length) return this.notice('Wait for your first frame.');
      if (this.saving) return;
      this.saving = true;
      const frames = w.shots.length;
      try {
        const image = w.image();
        const blob = await encodeImage(image);
        if (keep) await album(this.scope, 'save', { frames, map: w.map, blob });
        else download(blob, 'walk');
        if (this.walk === w) {
          this.saved = frames;
          this.notice(keep ? 'Panorama saved in Album.' : 'Panorama exported.');
        }
      } finally {
        this.saving = false;
      }
    };
    this.button(row, 'Keep in album', () => save(true)).className = 'dc-accent';
    this.button(row, 'Export PNG', () => save(false));
    this.button(row, 'End walk', () => this.exit(true));
    this.notice(
      this.recording
        ? 'Walk slowly. Overlapping views are stitched automatically.'
        : 'Walk paused. Save or continue your panorama.',
    );
  }
  tick(now, p) {
    if (now >= this.nextUi) {
      this.nextUi = now + 650;
      this.refresh(p);
    }
    if (!this.recording || now < this.nextShot || this.raf || this.director.shot || document.hidden) return;
    this.nextShot = now + 1400;
    if (clientPerformanceGovernor.level === 'critical')
      return this.notice('Waiting for rendering to recover…');
    // Read the canvas between renders, after movement and terrain settled.
    this.raf = requestAnimationFrame(() => {
      this.raf = null;
      if (!this.recording || !this.walk) return;
      try {
        if (this.walk.map !== world.mapId)
          throw Error('Facet changed. Save this panorama and start a new walk.');
        const { scene } = this.director;
        const frame = framePlan(camera, scene.gc.world.position);
        const state = this.walk.append(frame, () => scene._voyage.media.photo(false, { panorama: true }));
        if (state === 'full') throw Error('56 frames. Save this walk, then begin a new one.');
        if (state === 'gap' || state === 'edge')
          throw Error('Outside the panorama. Walk back and resume, or save this walk.');
        this.counter.textContent = this.walk.shots.length + ' frames';
        this.notice('Walk slowly. Overlapping views are stitched automatically.');
      } catch (e) {
        this.recording = false;
        this.drawWalk();
        this.notice(e.message);
      }
    });
  }
  exit(walkOnly = false) {
    if ((this.walk?.shots.length || 0) > this.saved && !(performance.now() < this.confirmUntil)) {
      this.confirmUntil = performance.now() + 4000;
      this.notice('Unsaved panorama. Repeat to discard, or choose Keep in album.');
      return;
    }
    if (walkOnly) {
      this.recording = false;
      this.walk.destroy();
      this.walk = null;
      this.clearDetail();
      this.notice('Walk ended.');
    } else this.director.close();
  }
  destroy() {
    document.removeEventListener('keydown', this.escape, true);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.clearDetail();
    this.walk?.destroy();
    this.walk = null;
    this.root.remove();
  }
}
