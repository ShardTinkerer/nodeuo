import { bus } from '../core/event-bus.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { assets } from '../assets/asset-manager.js';
import { net } from '../net/net-client.js';
import { buildUnicodeSpeech } from '../net/outgoing.js';
import { requestNodeUOCinematic } from '../net/nodeuo-services.js';
import { stopCinematics } from '../net/nodeuo-modern.js';
import { audio } from '../managers/audio-manager.js';
import { artIds, scoreIds, lighthouseScene, chapterScenes, PackIndex, dictionaryFrom } from './voyage.js';
import { camera } from '../renderer/camera.js';
import { nameOverheadManager } from '../managers/name-overhead-manager.js';
import { worldTextManager } from '../managers/world-text-manager.js';
import { shardActivities } from './shard-activities.js';

export class VoyageMedia {
  constructor(gc) { this.gc = gc; }
  photo(small, { panorama = false } = {}) {
    const { app, ui, scene } = this.gc;
    const restore=[];
    const hide=node=>{ if (node?.visible) { node.visible=false; restore.push(node); } };
    try {
      hide(ui);
      hide(scene?._frame);
      hide(scene?._resizeHandle);
      hide(scene?._zoomInBtn);
      hide(scene?._zoomOutBtn);
      hide(scene?._healthLines?.container);
      for (const name of nameOverheadManager._labels.values()) hide(name.text);
      for (const entry of worldTextManager._entries) hide(entry.text);
      for (const mobile of scene?._mobiles?.sprites?.values() ?? []) {
        if (panorama) hide(mobile.container);
        hide(mobile._label);
        hide(mobile._aura);
      }
      if (panorama) {
        // A mosaic is assembled over several seconds. Exclude people,
        // their reflections and short-lived actors, labels and weather.
        const air = scene?._terrainAtmosphere;
        hide(air?.echo?.node);
        for (const mesh of air?.pass?.mirrors ?? []) hide(mesh);
        // Keep the actual lighting and darkness of every visited place.
        hide(scene?._weather?._gfx);
        hide(air?.gfx);
        for (const pane of scene?._arcaneStage?.surfaces?.values() ?? []) hide(pane.node);
        for (const fx of scene?._effects?.effects ?? []) {
          for (const layer of ['sprite', '_trace', '_drag', '_lightning', '_burst', '_element', '_refraction']) hide(fx[layer]);
        }
        for (const halo of scene?._effects?._halos?.values() ?? []) hide(halo.g);
        air?.habitat?.hideForCapture?.(hide);
        for (const mark of air?.tracks?.marks ?? []) hide(mark.g);
        for (const mist of air?.veil?.pool ?? []) hide(mist);
        for (const g of scene?._field?.magic?.pool ?? []) hide(g);
      }
      for (const entry of scene?._worldText?.entries ?? []) hide(entry.node);
      app.render();
      const { viewX, viewY, viewW, viewH } = camera;
      const scale = app.renderer.resolution || 1;
      const image = document.createElement('canvas');
      const ratio = small ? Math.min(360 / viewW, 218 / viewH)
        : panorama ? Math.min(scale, 840 / viewW, 560 / viewH) : scale;
      image.width = Math.max(1, Math.round(viewW * ratio));
      image.height = Math.max(1, Math.round(viewH * ratio));
      image.getContext('2d').drawImage(app.canvas, viewX * scale, viewY * scale,
        viewW * scale, viewH * scale, 0, 0, image.width, image.height);
      return small ? image.toDataURL('image/webp', .76) : image;
    } finally {
      for (const node of restore) node.visible=true;
      app.render();
    }
  }
  get canRecord() { return !!globalThis.MediaRecorder && !!this.gc.app.canvas?.captureStream; }
  get recording() { return !!this.recorder; }
  get canReplay() {
    return !!(globalThis.MediaStreamTrackProcessor && globalThis.VideoEncoder && this.gc.app.canvas?.captureStream);
  }
  stopReplay() {
    this.replay?.stop();
    this.replay=null;
  }
  toggle() {
    if (this.closed || this.replay) return;
    if (this.recorder) {
      if (this.recorder.state !== 'inactive') this.recorder.stop();
      return;
    }
    const stream = this.gc.app.canvas.captureStream(24);
    const chunks = [];
    let size = 0;
    try {
      const recorder = new globalThis.MediaRecorder(stream, { videoBitsPerSecond: 2500000 });
      recorder.ondataavailable = ({data}) => {
        if (!data.size) return;
        chunks.push(data);
        size += data.size;
        if (size >= 48000000 && recorder.state !== 'inactive') recorder.stop();
      };
      recorder.onstop = () => {
        clearTimeout(this.timer);
        stream.getTracks().forEach(t => t.stop());
        if (!this.closed && size) {
          this.clip = new Blob(chunks, { type: recorder.mimeType || chunks[0].type });
          bus.emit('chat:system', { text:'Video ready. Save it in Folio → Studio before logout.' });
          this.onChange?.();
        }
      };
      recorder.start(1000);
      this.recorder = recorder;
      const finish = recorder.onstop;
      recorder.onstop = () => { this.recorder = null; finish(); };
      this.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 120000);
    } catch (e) { stream.getTracks().forEach(t => t.stop()); throw e; }
  }
  destroy() {
    this.closed = true;
    clearTimeout(this.timer);
    this.stopReplay();
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.clip = null;
  }
}

export class VoyageService {
  constructor(gc, ui, locate) {
    this.ui = ui;
    this.locate = locate;
    this.media = new VoyageMedia(gc);
    this.bind();
    this.off = [
      bus.on('profile:bound', () => this.bind()),
      bus.on('gump:open', info => this.story(info)),
      bus.on('gump:disposed', ({gump}) => this.remember(gump)),
      bus.on('macro:gump', ({kind}) => { if (kind === 'folio') void this.toggle(); }),
      bus.on('cinematic:cue', cue => this.showCue(cue)),
      bus.on('profile:changed', ({path, value}) => {
        if (path === 'ui.storyCards' && value === false) this.skip();
      }),
    ];
  }
  bind() {
    this.closePanel?.();
    this.activityGroup = 'All';
    this.seenChapters = new Set();
    this.sceneId = null;
    this.packs = new PackIndex();
    this.dictionary = {};
    try { this.dictionary = dictionaryFrom(JSON.parse(localStorage.getItem(profile.storageScope + ':voyage:dictionary'))); }
    catch { /* first visit or private storage */ }
  }
  activities() {
    return shardActivities(net.nodeUONegotiated,world.commandCatalogue);
  }
  openActivity(command) {
    // Re-check the active session in case the permission set changed while open.
    const action = this.activities().find(row=>row.command===command);
    if (!action) return false;
    this.closePanel?.();
    net.send(buildUnicodeSpeech(action.line, { type: 0, hue: 0x03b2 }));
    return true;
  }
  remember(gump) {
    if (gump?.type !== 'container' || !gump.listedItems) return;
    this.packs.update(gump.containerSerial, gump.listedItems(), item =>
      item.name || assets.tiledata?.statics?.[item.itemId]?.name || ('Item ' + item.itemId));
  }
  snapshotBags() {
    const opened = new Set();
    for (const gump of this.ui.gumps) {
      if (gump.type !== 'container') continue;
      opened.add(gump.containerSerial >>> 0);
      this.remember(gump);
    }
    return opened;
  }
  async toggle() {
    if (this.closePanel) return this.closePanel();
    if (this.pending || this.destroyed) return;
    this.pending = true;
    try {
      const { openFolio } = await import('./voyage-panel.js');
      if (!this.destroyed) openFolio(this, this.lastTab);
    } catch (error) {
      this.closePanel?.();
      console.warn('Folio could not open',error);
      bus.emit('chat:system', { text: 'Folio could not open. Check the client files.' });
    } finally { this.pending = false; }
  }
  story(info) {
    if (!net.nodeUONegotiated || profile.get('ui.storyCards') === false) return;
    const id = lighthouseScene(info);
    if (!id) {
      const chapter = info?.gumpSerial===0x4b494e53 && info?.textLines?.[0]==='Gazette of the Seven Ports'
        ? 'seven-ports' : chapterScenes.get(info?.gumpSerial);
      if (chapter && !this.seenChapters.has(chapter) && net.supportsNodeUO('cinematic.timeline')) {
        this.seenChapters.add(chapter);
        requestNodeUOCinematic(net,chapter).catch(() => this.seenChapters.delete(chapter));
      }
      return;
    }
    if (id === this.sceneId) return;
    this.sceneId = id;
    const local = () => {
      if (this.destroyed || this.sceneId !== id || profile.get('ui.storyCards') === false) return;
      this.showCue({ type:'artwork', asset:id, text:info.textLines[1] });
      this.play(scoreIds[artIds.indexOf(id)]);
    };
    if (!net.supportsNodeUO('cinematic.timeline')) return local();
    requestNodeUOCinematic(net,id).then(response => {
      const result = response?.payload ?? response;
      if (result?.ok === false || !result?.cues?.length) local();
    }).catch(local);
  }
  play(id) { audio.playScore(id); }
  stopScore() { audio.stopScore(); }
  showCue({ type, asset, text, value, durationMs }) {
    if (this.destroyed || profile.get('ui.storyCards') === false) return;
    if (type === 'music') {
      if (scoreIds.includes(asset)) this.play(asset);
      else if (/^\d{1,5}$/.test(String(asset ?? value)) && Number(asset ?? value) <= 65535)
        bus.emit('atmosphere:music', { musicId: Number(asset ?? value) });
      return;
    }
    if (type === 'camera-pan') {
      if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) camera.storyPan(value);
      return;
    }
    if (!['caption','artwork','fade'].includes(type)) return;
    const art = type === 'artwork';
    const fade = type === 'fade';
    if (art && !artIds.includes(asset)) return;
    const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced && fade) return;
    const card = this.card ??= document.createElement('aside');
    if (!card.isConnected) document.body.append(card);
    card.setAttribute('role','status');
    if (art || !card.childElementCount || fade) {
      card.replaceChildren();
      card.style.cssText = fade
        ? 'position:fixed;inset:0;background:#03070b5c;z-index:8;pointer-events:none'
        : 'position:fixed;bottom:80px;right:18px;z-index:9;pointer-events:none;width:min(380px,42vw);padding:18px;box-sizing:border-box;background:#071219ed;color:#ffe9ba;border:1px solid #aa9366;box-shadow:0 10px 36px #000b;border-radius:8px;font:19px/1.3 Georgia,serif;text-shadow:0 2px 6px black';
      if (art) {
        card.style.background = 'linear-gradient(transparent 25%,#030f19f2),url("/custom/ui/' + asset + '.webp") center/cover';
        card.style.paddingTop = 'min(113px,14vw)';
      }
      if (!fade) {
        const label = document.createElement('div');
        label.style.cssText = 'letter-spacing:2px;font:600 10px/2 system-ui;color:#98e9dd';
        label.textContent = art && asset.startsWith('vesper-') ? 'THE LAST LIGHTHOUSE OF VESPER' : 'CHRONICLE';
        const dismiss = document.createElement('button');
        dismiss.dataset.uoOverlay = 'story';
        dismiss.style.cssText = 'position:absolute;top:4px;right:4px;border:0;border-radius:4px;color:white;background:#091620aa;cursor:pointer;pointer-events:auto;font:20px/1 system-ui;width:30px;height:30px';
        dismiss.setAttribute('aria-label','Skip cinematic');
        dismiss.textContent = '×';
        dismiss.onclick = () => this.skip();
        card.append(label, dismiss, document.createElement('div'));
      }
      if (!reduced) card.animate?.([{opacity:0},{opacity:1}],{ duration:440 });
    }
    if (card.lastElementChild) card.lastElementChild.textContent = String(text ||
      ({'vesper-dawn':'Safe passage','vesper-night':'Dark waters','seven-ports':'The Seven Ports',
        mentor:'The master’s workshop',noticeboard:'The noticeboard','drawing-room':'The drawing room'})[asset] || '').slice(0,240);
    clearTimeout(this.timer);
    const lifetime = fade ? 700 : Math.min(14000, Math.max(2000, Number(durationMs) || 6200));
    this.timer = setTimeout(() => { card.remove(); this.card = null; },lifetime);
  }
  skip() {
    camera.endStoryPan();
    clearTimeout(this.timer);
    this.card?.remove();
    this.card = null;
    stopCinematics();
    this.stopScore();
  }
  destroy() {
    this.destroyed = true;
    for (const off of this.off) off();
    this.closePanel?.();
    this.skip();
    this.media.destroy();
  }
}
