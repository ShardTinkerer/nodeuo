import { world } from '../world/world.js';
import { net } from '../net/net-client.js';
import { bus } from '../core/event-bus.js';
import { camera } from '../renderer/camera.js';
import { lightPoints } from '../renderer/light-points.js';
import { staticJobs } from '../assets/static-block-pool.js';
import { requestNodeUODiagnosticTrace, updateNodeUOConsent } from '../net/nodeuo-services.js';

let dispose;
const hex = (n) => '0x' + (n >>> 0).toString(16);
const sleep = (n) => new Promise((resolve) => setTimeout(resolve, n));
const lamps = new Set([0xb20, 0xb22, 0xb24]);
function rowFor(scene, serial, fixed) {
  const item = fixed ?? world.items.get(serial);
  const object = item ?? world.mobiles.get(serial) ?? (world.player?.serial === serial ? world.player : null);
  const vis = fixed
    ? scene._tiles.visuals.get(((item.y >> 3) << 16) | (item.x >> 3))
    : item
      ? scene._tiles.items.get(serial)
      : scene._mobiles.sprites.get(serial);
  const sprite = fixed
    ? vis?._sprites.find(
        (s) =>
          s._uoKind === 'static' &&
          s._worldX === item.x &&
          s._worldY === item.y &&
          s._worldZ === item.z &&
          s._uoStaticArt === item.itemId,
      )
    : (vis?.sprite ?? vis?._sprite ?? vis?.children?.[0]);
  const p = sprite?.getBounds?.();
  const inside =
    !!p &&
    p.x + p.width >= camera.viewX &&
    p.x < camera.viewX + camera.viewW &&
    p.y + p.height >= camera.viewY &&
    p.y < camera.viewY + camera.viewH;
  const state = !object
    ? 'absent'
    : !vis
      ? 'pending'
      : !sprite || !sprite.texture || sprite.destroyed
        ? 'texture'
        : !sprite.visible || !sprite.renderable || !sprite.parent || sprite.worldAlpha <= 0.005
          ? 'hidden'
          : !inside
            ? 'outside'
            : 'rendered';
  const tile = lightPoints.inspectedTile;
  const light = lamps.has(item?.itemId)
    ? lightPoints._skipLighting || !lightPoints._intensity
      ? 'disabled'
      : tile?.serial === serial
        ? tile.result
        : 'pending'
    : 'none';
  return {
    serial,
    fixed,
    state,
    light: light || 'pending',
    zoom: camera.zoom,
    chunks: scene._tiles.visuals.size,
    objects: scene._tiles.items.size,
    lights: lightPoints.lightFrameStats.visible,
    level: world.lightLevel | 0,
  };
}
export function inspectWorld(scene, initial) {
  bus.emit('world-inspector:open');
  dispose?.();
  const root = document.createElement('section');
  root.setAttribute('aria-label', 'World inspector');
  root.className = 'nodeuo-inspector';
  root.innerHTML = `<style>
  .nodeuo-inspector{position:fixed;z-index:2000;right:16px;top:76px;width:min(338px,93vw);max-height:70vh;overflow:auto;box-sizing:border-box;padding:16px;color:#ebdfc6;background:linear-gradient(155deg,#173b3e,#0b171c 40%,#10181e);border:1px solid #b69155;border-radius:10px;box-shadow:0 12px 40px #000b;font:14px/1.5 system-ui;pointer-events:auto}
  .nodeuo-inspector header{display:flex;justify-content:space-between;align-items:center;font:bold 21px Georgia;color:#ffdea1;margin-bottom:12px}
  .nodeuo-inspector input,.nodeuo-inspector button,.nodeuo-inspector select{box-sizing:border-box;border:1px solid #827350;background:#0a1a1e;border-radius:4px;padding:6px;color:#f5e6ca;font:inherit;max-width:100%}
  .nodeuo-inspector button:hover{background:#21545a}.nodeuo-inspector select{width:100%;margin:7px 0}
  .nodeuo-inspector output{display:block;color:#9be0ca;white-space:pre-line;margin:8px 0}
  .nodeuo-inspector footer{font-size:12px;white-space:pre-line;color:#ffe0a6}
  .nodeuo-inspector nav{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
  </style><header>World Inspector<button data-close aria-label="Close">×</button></header>
  <input aria-label="Object serial" size="13" placeholder="Serial or 0x…" /> <button data-find>Trace</button> <button data-near>Nearby</button>
  <button data-pick>Pick in world</button><select aria-label="Nearby objects"></select><output></output>
  <nav><button data-zoom>Compare zoom</button><button data-walk>GM Land walk</button>
  <button data-share>Share sample</button><button data-save>Export</button></nav>
  <footer>Local only. Select an object to inspect its current frame.</footer>`;
  document.body.appendChild(root);
  const $ = (sel) => root.querySelector(sel);
  const log = (text) => {
    $('footer').textContent = text;
  };
  const chat = $('input');
  let serial = initial,
    busy = false,
    original,
    stopped = false,
    sample,
    history = [],
    fixed = null,
    armed = false;
  function pick(id, tile = null) {
    fixed = tile;
    serial = id >>> 0;
    chat.value = fixed ? '' : hex(serial);
    const it = fixed ?? world.items.get(serial);
    lightPoints.inspectedTile = it ? { x: it.x, y: it.y, z: it.z ?? 0, serial } : null;
    refresh();
  }
  function nearby() {
    const player = world.player;
    const dist = (o) => Math.max(Math.abs(o.x - player.x), Math.abs(o.y - player.y));
    const list = [...world.items.values(), ...world.mobiles.values()].filter(
      (o) => !o.parent && Number.isFinite(o.x) && dist(o) <= 64,
    );
    const weight = (o) => dist(o) + (lamps.has(o.itemId) ? 0 : o.body || o.bodyId ? 50 : 100);
    list.sort((a, b) => weight(a) - weight(b));
    $('select').replaceChildren(
      ...list
        .slice(0, 320)
        .map(
          (o) =>
            new window.Option(
              (o.name || (lamps.has(o.itemId) ? 'Lantern' : 'Art ' + hex(o.itemId ?? o.body))) +
                ' · ' +
                o.x +
                ', ' +
                o.y,
              String(o.serial),
            ),
        ),
    );
    if (list.some((o) => o.serial === serial)) $('select').value = String(serial);
    pick(serial || list[0]?.serial || player.serial);
  }
  function refresh() {
    if (!world.player || !scene._tiles || !scene._mobiles || !root.isConnected) return close();
    sample = rowFor(scene, serial, fixed);
    const it = fixed ?? world.items.get(serial) ?? world.mobiles.get(serial);
    const mem = scene._tiles.retentionWarning;
    $('output').textContent = [
      (fixed ? 'Static ' + hex(fixed.itemId) : hex(serial)) +
        '   ·   ' +
        (it ? [it.x, it.y, it.z].join(', ') : 'No local entity'),
      'Sprite   ' + sample.state + '     /     Light   ' + sample.light,
      'Zoom   ' + sample.zoom + '×     ·     Darkness   ' + sample.level + '/30',
      sample.objects + ' items   ·   ' + sample.lights + ' emitters   ·   ' + sample.chunks + ' chunks',
      'Workers   ' + staticJobs.blocks + ' blocks   ·   ' + staticJobs.retries + ' fallbacks',
      mem ? 'Check retained resources   +' + mem.extra + ' objects' : '',
    ].join('\n');
  }
  const check = () => {
    if (stopped || !world.player) throw Error('Stopped');
  };
  async function run(walk) {
    if (busy) return;
    const start = world.player;
    if (
      walk &&
      (!net.nodeUONegotiated ||
        world.mapId !== 1 ||
        Math.abs(start.x - 5760) > 96 ||
        Math.abs(start.y - 1152) > 96 ||
        !scene._cmdPanel?._commands?.some((c) => c.name === 'gmland'))
    ) {
      log('Open GM Land as staff, type [gmland gate and wait for the command list.');
      return;
    }
    busy = true;
    original = camera.zoom;
    history = [];
    try {
      const stages = walk
        ? [
            ['gate', 5760, 1152],
            ['lamps', 5782, 1173],
            ['market', 5782, 1132],
            ['doorway'],
            ['academy', 5738, 1132],
            ['gate', 5760, 1152],
          ]
        : [['here']];
      for (const [zone, x, y] of stages) {
        check();
        if (walk) {
          const before = [world.player.x, world.player.y];
          net.sendCommand('gmland ' + zone);
          const arrived = () =>
            zone === 'doorway'
              ? world.player?.x !== before[0] || world.player?.y !== before[1]
              : world.player?.x === x && world.player?.y === y;
          for (let i = 0; i < 50 && !arrived(); i++) await sleep(100);
          check();
          if (!arrived()) throw Error('Travel unavailable at ' + zone);
          if (zone !== 'doorway')
            for (let i = 0; i < 4; i++) {
              check();
              bus.emit('macro:walk', { direction: 2, run: false });
              await sleep(470);
            }
          check();
          serial = 0;
          nearby();
        }
        for (const z of [1, 0.5, 1]) {
          check();
          camera.setZoom(z);
          log('Measuring ' + zone + '   ·   ' + z + '×');
          await sleep(1200);
          check();
          refresh();
          history.push({ ...sample, zone, x: world.player.x, y: world.player.y });
        }
      }
      const failures = history.filter((h) => ['absent', 'pending', 'texture'].includes(h.state));
      log(
        history.length +
          ' samples   ·   ' +
          failures.length +
          ' missing or pending\n' +
          history
            .slice(-6)
            .map((h) => h.zone + ' ' + h.zoom + '×   ' + h.state + ' / ' + h.light)
            .join('\n'),
      );
    } catch (e) {
      log(e.message);
    } finally {
      if (!stopped) camera.setZoom(original);
      busy = false;
    }
  }
  function close() {
    if (stopped) return;
    stopped = true;
    if (busy) camera.setZoom(original);
    window.removeEventListener('pointerdown', onPick, true);
    clearInterval(timer);
    off();
    root.remove();
    lightPoints.inspectedTile = null;
    dispose = null;
  }
  dispose = close;
  root.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
  };
  root.onpointerdown = (e) => e.stopPropagation();
  $('select').onchange = (e) => pick(e.target.value);
  $('[data-close]').onclick = close;
  function onPick(e) {
    if (!armed || root.contains(e.target) || e.button !== 0 || e.target.tagName !== 'CANVAS') return;
    e.stopImmediatePropagation();
    e.preventDefault();
    armed = false;
    const hit = scene._pickWorldEntity(e.clientX, e.clientY) ?? scene._pickWorldItem(e.clientX, e.clientY);
    if (hit?.serial) {
      pick(hit.serial);
      log('Live entity · use its serial in Atelier.');
      return;
    }
    const tile = scene._worldPicker.pickStatic(e.clientX, e.clientY);
    if (!tile) {
      log('No object at that point. Try another location.');
      return;
    }
    pick(0, { x: tile.x, y: tile.y, z: tile.z, itemId: tile.graphic, map: world.mapId });
    log('Static map art is local. No server serial or packet.');
  }
  window.addEventListener('pointerdown', onPick, true);
  $('[data-pick]').onclick = () => {
    armed = !armed;
    log(armed ? 'Click an object in the game view.' : 'Cancelled.');
  };
  $('[data-find]').onclick = () => pick(Number(chat.value));
  $('[data-near]').onclick = () => {
    serial = 0;
    nearby();
  };
  $('[data-zoom]').onclick = () => run(false);
  $('[data-walk]').onclick = () => run(true);
  $('[data-save]').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ sample, history }, null, 2)], { type: 'application/json' }),
    );
    a.download = 'world-inspector.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('[data-share]').onclick = async () => {
    if (!sample?.serial) return log('Select a live object first.');
    if (!net.supportsNodeUO('diagnostics.trace'))
      return log('This shard does not support diagnostic traces.');
    try {
      const consent = await updateNodeUOConsent(net);
      if (!consent.categories?.diagnostics) {
        if (
          !window.confirm(
            'Enable diagnostics for this character and share one rendering sample with this shard?',
          )
        )
          return;
        if (!(await updateNodeUOConsent(net, 'diagnostics', true, consent.revision)).ok)
          throw Error('Consent changed. Retry.');
      }
      const r = await requestNodeUODiagnosticTrace(net, {
        label: 'World Inspector',
        feature: 'visibility',
        sample,
      });
      log(r.ok ? 'Sample sent. Open Admin → Atelier → Inspector.' : r.error);
    } catch (e) {
      log(e.message);
    }
  };
  const off = bus.on('net:session-reset', close);
  const timer = setInterval(refresh, 350);
  nearby();
}
