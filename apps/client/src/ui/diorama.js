import { world } from '../world/world.js';
import { assets } from '../assets/asset-manager.js';
import { originalArtReplacement } from '../assets/gfxv2.js';
import { houseManager } from '../managers/house-manager.js';
import { bus } from '../core/event-bus.js';
import { samplePeople } from '../renderer/diorama-model.js';
import { actorStream } from '../renderer/diorama-mesh.js';
import { doorStream } from '../renderer/diorama-doors.js';
import { camera } from '../renderer/camera.js';
import { passage } from '../renderer/diorama-passage.js';
import { prepareReliefs } from '../renderer/diorama-relief.js';
import { createSceneStream, needsOrigin } from '../renderer/diorama-stream.js';
import { createEyeWalk, playerYaw } from '../renderer/diorama-walk.js';
import { mountMesh } from '../renderer/diorama-gl.js';
import { nearDoor } from '../renderer/diorama-buildings.js';
import { createGeometry } from '../renderer/diorama-geometry.js';
import { drawHorseView } from '../renderer/diorama-figures.js';
import { drawGesture } from '../renderer/diorama-gesture.js';
import { createDioramaEffects } from '../renderer/diorama-effects.js';
import { createDeck } from './diorama-deck.js';
import { lootDrawer } from './diorama-loot.js';
import { mountDioramaChat } from './diorama-chat.js';
import { isViewHotkey, viewHotkeyLabel } from '../managers/view-hotkey.js';
import { skyConditions } from '../renderer/diorama-climate.js';
import { flashAllowed } from '../renderer/atmosphere-settings.js';
import { profile } from '../managers/profile-manager.js';
import './styles/diorama.css';
import './styles/diorama-deck.css';
import './styles/diorama-chat.css';
import './styles/diorama-passage.css';

let current;
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const radians = Math.PI / 180;
const facets = ['Felucca', 'Trammel', 'Ilshenar', 'Malas', 'Tokuno', 'Ter Mur'];
export function openDiorama(scene, eyes = false) {
  if (!world.player) return;
  if (current?.scene === scene && current.switchView(eyes)) return;
  current?.close();
  scene.releaseWorldInput?.();
  const root = document.createElement('section');
  root.className = 'uo-diorama';
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '3D world');
  root.innerHTML = `<canvas aria-label="Drag to look around. Scroll to zoom."></canvas>
 <header><div class="d-place">
 <svg viewBox="0 0 52 52" width="46" height="46" aria-hidden="true">
 <circle r="23" cx="26" cy="26" fill="#10232699" stroke="#cfb580"/>
 <path d="M26 0 29 22 50 26 29 30 26 52 23 30 2 26 23 22Z" fill="#d8ae6b"/>
 <path d="M26 8 26 26 20 29Z" fill="#fff3cd"/><path d="M26 8 26 26 32 29Z" fill="#b9eedc"/>
 <circle r="3" cx="26" cy="26" fill="#102326" stroke="#efce81"/></svg>
 <div><small data-realm></small><h2></h2></div></div>
 <div class="d-heading"><div data-bearing></div><i></i><b></b></div>
 <nav><button data-orbit title="Orbit view (F)">Diorama</button><button data-eyes title="First person (F)">First person</button>
 <button data-chat aria-expanded="false" title="Chat and commands (Enter)">Chat</button>
 <button data-view aria-expanded="false">Camera</button><button data-close aria-label="Close 3D view" title="Exit (Esc)">×</button></nav></header>
 <div class="d-centre"><i></i><button data-door hidden>E · Door</button></div>
 <div class="d-wait" role="status">Surveying the area…</div>
 <footer><div class="d-lower"><div class="d-vitals">
 <div><span>Health</span><meter min="0"></meter><b></b></div>
 <div><span>Mana</span><meter min="0"></meter><b></b></div>
 <div><span>Stamina</span><meter min="0"></meter><b></b></div>
 </div><div class="d-tools">
 <button data-minus aria-label="Zoom out">−</button><button data-plus aria-label="Zoom in">+</button>
 <button data-reset title="Reset camera">Reset</button>
 <button data-look title="Capture mouse (M)">Mouse look</button>
 <button data-refresh title="Reload nearby scenery">Refresh</button>
 <button data-hide title="Hide controls (H)">Hide UI</button></div></div>
 <div class="d-help"></div><output hidden></output></footer>`;
  document.body.appendChild(root);
  const $ = (q) => root.querySelector(q),
    canvas = $('canvas'),
    out = $('output'),
    wait = $('.d-wait');
  const ui = new AbortController(),
    bind = (target, type, fn, capture = false) =>
      target.addEventListener(type, fn, { capture, signal: ui.signal });
  const walk = createEyeWalk(scene, world);
  const figures = actorStream();
  const leaves = doorStream();
  const journey = passage(root, scene.gc.app.canvas, camera);
  let flight,
    bodyVisible = false;
  const effects = createDioramaEffects(world);
  const mount = createGeometry(5000);
  const hands = createGeometry(1600);
  let playerFigure;
  let horseColor,
    horseId,
    lastHorse,
    moveHorse = false;
  let gpu,
    stream,
    model,
    closed = false,
    frame = 0,
    grab,
    first = eyes,
    clean = false,
    failed = false,
    eye,
    door;
  let yaw = 0,
    pitch = 0,
    zoom = 1,
    night = 0,
    changed = true,
    actorsDue = 0,
    actorKey = '',
    clock = 0,
    bearing = -1,
    weather = -1,
    lastInfo = '';
  let metric = null,
    lastFrame = 0,
    drewLastFrame = false,
    slow = 0,
    fast = 0,
    limited = false,
    effectsDue = 0,
    animationDue = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let climate,
    still = false,
    lastSky = '';
  const deck = createDeck(root, scene, world, assets, () =>
    first &&
    !failed &&
    !journey.active &&
    model &&
    world.player &&
    eye &&
    !needsOrigin(model, world.player, world.mapId, 10)
      ? { eye, yaw, pitch }
      : null,
  );
  // Interactive windows are managed by Pixi. Never leave a server prompt
  // hidden beneath a modal canvas after using an NPC or casting a spell.
  const loot = lootDrawer({
    root,
    scene,
    world,
    assets,
    unlock,
    exit: close,
    enabled: () => first && !failed,
  });
  const chat = mountDioramaChat(root, scene, () => {
    walk.stop();
    unlock();
    grab = null;
    loot.dismiss();
    if (clean) hide();
    root.classList.remove('view-open');
    $('[data-view]').setAttribute('aria-expanded', 'false');
  });
  const offs = [
    'cinema:open',
    'world-inspector:open',
    'ui:admin:open',
    'gump:credits',
    'gump:inspector',
    'gump:chat',
    'gump:user-marker',
    'gump:network-stats',
    'net:session-reset',
    'nodeuo:npc-dialog',
    'shop:buy',
    'shop:sell',
    'gump:open',
    'book:open',
    'menu:open',
    'dye:open',
    'house:custom-start',
    'spellbook:content',
  ].map((event) => bus.on(event, close));
  function unlock() {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  function close() {
    if (closed) return;
    closed = true;
    journey.restore();
    if (scene.opaqueView === root) scene.opaqueView = null;
    current = null;
    for (const off of offs) off();
    chat.dispose();
    loot.dispose();
    ui.abort();
    unlock();
    cancelAnimationFrame(frame);
    stream?.destroy();
    walk.dispose();
    effects.dispose();
    deck.dispose();
    gpu?.release();
    root.remove();
  }
  function leave() {
    if (closed || journey.exiting) return;
    if (failed || !eye || !model) return close();
    chat.dismiss();
    unlock();
    walk.stop();
    grab = null;
    loot.dismiss();
    if (scene.opaqueView === root) scene.opaqueView = null;
    journey.leave();
    changed = true;
  }
  function error(e) {
    if (closed || failed) return;
    journey.restore();
    chat.dismiss();
    failed = true;
    if (scene.opaqueView === root) scene.opaqueView = null;
    walk.stop();
    unlock();
    wait.hidden = false;
    wait.textContent = e.message || String(e);
    root.dataset.ready = 'false';
    root.classList.remove('clean');
  }
  function daylight() {
    night = clamp(((world.lightLevel ?? 0) - 1) / 20, 0, 1);
    still = reducedMotion.matches || profile.get('ui.reducedMotion') === true;
    climate = skyConditions(world, night, model?.underground);
    const signature = JSON.stringify(climate);
    if (signature !== lastSky) {
      changed = true;
      lastSky = signature;
    }
    if (weather !== night) {
      root.classList.toggle('night', night > 0.5);
      changed = true;
      weather = night;
    }
  }
  function updateDeck() {
    root.classList.toggle('first', first);
    $('[data-orbit]').setAttribute('aria-pressed', String(!first));
    $('[data-eyes]').setAttribute('aria-pressed', String(first));
    const shortcut = viewHotkeyLabel();
    $('[data-close]').title = shortcut ? `Back to 2D (${shortcut} or Esc)` : 'Back to 2D (Esc)';
    const controls = first
      ? 'WASD Move · Shift Run · M Mouse · U Use · Y Dismount · 1–4 Spell · F Orbit'
      : 'Drag to orbit · Scroll to zoom · F First person';
    $('.d-help').textContent = `${controls} · Enter Chat · [ Commands · H Hide UI · ${shortcut || 'Esc'} 2D`;
    root.dataset.mode = first ? 'eyes' : 'orbit';
  }
  function reset() {
    loot.dismiss();
    yaw = first ? playerYaw(world.player) : -0.71;
    pitch = first ? -0.023 : -0.65;
    zoom = 1;
    grab = null;
    walk.stop();
    if (!first) unlock();
    actorsDue = 0;
    actorKey = '';
    bearing = -1;
    door = null;
    deck.reset();
    root.classList.remove('view-open');
    $('[data-view]').setAttribute('aria-expanded', 'false');
    changed = true;
    updateDeck();
    updateCompass();
    root.focus({ preventScroll: true });
  }
  function toggle(next) {
    first = next;
    reset();
  }
  function scale(v) {
    zoom = first ? clamp(zoom * v, 0.76, 1.9) : clamp(zoom * v, 0.63, 3.8);
    changed = true;
  }
  function rotate(x, y) {
    yaw += x;
    pitch = first ? clamp(pitch + y, -1.47, 1.42) : clamp(pitch + y, -1.5, -0.17);
    changed = true;
  }
  function status(people, actorCount) {
    const lines = [
      (metric.count + actorCount).toLocaleString('en-US') + ' triangles',
      model.objects.length + ' objects',
      model.houses.length ? model.houses.length + ' multis' : '',
      people.length + ' figures',
      metric.lights + ' lights',
      Math.round(metric.ms) + ' ms mesh',
      metric.threaded ? 'Worker' : 'Local',
      metric.missing ? metric.missing + ' terrain gaps' : '',
      metric.limited ? 'Budget reached' : '',
    ];
    out.textContent = lines.filter(Boolean).join('   ·   ');
  }
  function updateCompass() {
    const deg = ((Math.round(yaw / radians) % 360) + 360) % 360;
    if (deg === bearing) return;
    bearing = deg;
    const nearest = Math.round(deg / 45);
    const dial = $('[data-bearing]');
    if (dial.dataset.sector !== String(nearest)) {
      dial.dataset.sector = String(nearest);
      dial.textContent = '';
      for (let i = -2; i <= 2; i++) {
        const label = document.createElement('span');
        label.textContent = compass[(nearest + i + 8) % 8];
        dial.append(label);
      }
    }
    dial.style.transform = 'translateX(' + (nearest * 45 - deg) * 1.95 + 'px)';
    $('.d-heading b').textContent = deg + '°';
    $('.d-place svg').style.transform = 'rotate(' + -yaw + 'rad)';
  }
  function updateInfo() {
    const m = world.player;
    const vals = [
      [m.hp ?? m.hits, m.hpMax ?? m.hitsMax],
      [m.mana, m.manaMax],
      [m.stam ?? m.st, m.stamMax ?? m.stMax],
    ];
    const key = [world.mapId, m.x, m.y, m.z, ...vals.flat()].join(',');
    if (key === lastInfo) return;
    lastInfo = key;
    $('[data-realm]').textContent =
      (facets[world.mapId] ?? 'Facet ' + world.mapId) + '   /   ' + m.x + ', ' + m.y;
    $('h2').textContent = m.name || 'Traveller';
    root.querySelectorAll('.d-vitals>div').forEach((row, i) => {
      const [v, max] = vals[i],
        meter = row.querySelector('meter');
      meter.max = Math.max(1, max || 1);
      meter.value = v ?? 0;
      row.querySelector('b').textContent = max ? v + ' / ' + max : '—';
    });
  }
  function actorUpdate(now) {
    const people = samplePeople(scene, world, assets, model);
    playerFigure = people[0];
    const hue = people[0]?.gear?.[25]?.color;
    const mountId = playerFigure?.gear?.[25]?.id;
    if (hue !== horseColor || horseId !== mountId) {
      lastHorse = null;
      horseId = mountId;
      horseColor = hue;
      changed = true;
    }
    // The player is the first entry. Moving the first-person camera must
    // not rebuild the crowd or its shadow map on every step.
    const visible = first && !bodyVisible ? people.slice(1) : people;
    const key = JSON.stringify(visible);
    if (key !== actorKey) {
      const actors = figures(visible, false, model.overrides);
      gpu.setActors(actors, visible);
      if (first) deck.api.setActors(visible, actors);
      status(people, actors.count);
      actorKey = key;
      changed = true;
    }
    actorsDue = now + (visible.some((m) => m.stride || m.action) ? 50 : 160);
  }
  function apply(next, mesh) {
    if (closed || failed) return;
    model = next;
    gpu.setScene(model, mesh);
    deck.api.setScene(model, mesh);
    const extras = prepareReliefs(mesh.unlisted, assets);
    leaves.setScene(model, mesh.doorLeaves, extras);
    root.dataset.reliefs = String(extras.length);
    root.dataset.origin = [model.map, model.ox, model.oz].join(',');
    root.dataset.underground = String(model.underground);
    const { count, lights, ms, missing, limited, threaded } = mesh;
    metric = { count, lights, ms, missing, limited, threaded, animated: mesh.animated };
    actorKey = '';
    actorsDue = 0;
    changed = true;
    clock = 0;
  }
  function loop(now) {
    if (closed || failed) return;
    if (!world.player || !root.isConnected || scene.gc.scene !== scene) return close();
    try {
      stream.tick(now);
      if (!model || needsOrigin(model, world.player, world.mapId, 10)) {
        if (journey.exiting) return close();
        wait.hidden = false;
        delete root.dataset.ready;
        walk.stop();
        frame = requestAnimationFrame(loop);
        return;
      }
      const pos = walk.tick(now, yaw, model);
      if (first && (!eye || pos.moving || eye.x !== pos.x || eye.y !== pos.y || eye.z !== pos.z))
        changed = true;
      if (eye?.dead !== pos.dead || eye?.mounted !== pos.mounted) changed = true;
      eye = pos;
      if (journey.active) {
        flight = journey.frame(now, first, still, pos, yaw);
        if (journey.exiting && !flight) return close();
        const show = !!(first && flight?.lift > (pos.mounted ? 1.54 : 0.92));
        if (show !== bodyVisible) {
          bodyVisible = show;
          actorsDue = 0;
        }
        changed = true;
      }
      const leafMesh = leaves.frame(world, now, still, loot.check(), loot.preview);
      if (leafMesh) {
        gpu.setDoors(leafMesh);
        deck.api.setDoors(leafMesh);
        changed = true;
      }
      if (now >= actorsDue) actorUpdate(now);
      if (now >= clock) {
        clock = now + 140;
        updateInfo();
        daylight();
        if (first) deck.update(now);
        door = first ? nearDoor(model, eye, yaw) : null;
        $('[data-door]').hidden = !door;
        if (door) $('[data-door]').textContent = 'E · ' + (door.doorOpen ? 'Close' : 'Open') + ' door';
      }
      const timed =
        (first &&
          (metric.animated ||
            model.underground ||
            climate.rain ||
            climate.snow ||
            climate.storm ||
            metric.lights) &&
          !still &&
          now >= animationDue) ||
        (effects.active && now >= effectsDue);
      // Timing between actual draws includes intentional idle gaps. Only
      // consecutive frames tell us if the GPU is falling behind.
      const elapsed = now - lastFrame;
      lastFrame = now;
      const sustained = drewLastFrame && (changed || timed) && elapsed < 500;
      drewLastFrame = !!(changed || timed);
      if (changed || timed) {
        updateCompass();
        if (sustained && elapsed > 65) slow++;
        else slow = Math.max(0, slow - 1);
        fast = limited && sustained && elapsed < 32 ? fast + 1 : 0;
        if (!limited && slow > 12) {
          gpu.setLimit(1190);
          limited = true;
        } else if (limited && fast >= 120) {
          gpu.setLimit(1920);
          limited = false;
          slow = 0;
        }
        effectsDue = now + (still ? 100 : 32);
        animationDue = now + (limited ? 132 : climate.rain || climate.snow ? 33 : 84);
        if (first && eye.mounted) {
          const moving = eye.moving && !still;
          if (!lastHorse || moving || moveHorse) {
            mount.reset();
            drawHorseView(mount, moving ? now : 0, horseColor, playerFigure?.gear?.[25]);
            lastHorse = mount.finish();
            moveHorse = moving;
          }
        }
        const fx = effects.active ? effects.frame(model, now, still) : null;
        hands.reset();
        const gesture = first && !eye.dead && fx?.motion ? drawGesture(hands, playerFigure, fx.motion) : null;
        gpu.render({
          first,
          yaw,
          pitch,
          zoom,
          night,
          climate,
          still,
          flashes: !still && flashAllowed(),
          eye,
          flight,
          time: now,
          dead: eye.dead,
          fx,
          gesture,
          horse: first && eye.mounted && !bodyVisible ? lastHorse : null,
        });
        // Stop drawing the map as soon as the incoming flight fully covers it.
        if (!journey.active || (!journey.exiting && flight?.opacity === 1)) scene.opaqueView = root;
        const motion = gesture ? fx.motion.kind : '';
        const fxActive = String(fx?.data.length > 0);
        if (root.dataset.motion !== motion) root.dataset.motion = motion;
        if (root.dataset.fx !== fxActive) root.dataset.fx = fxActive;
        changed = false;
        if (!journey.active && root.dataset.ready !== 'true') {
          wait.hidden = true;
          root.dataset.ready = 'true';
        }
        if (root.dataset.threaded !== String(metric.threaded))
          root.dataset.threaded = String(metric.threaded);
      }
      frame = requestAnimationFrame(loop);
    } catch (e) {
      error(e);
    }
  }
  function hide() {
    clean = !clean;
    root.classList.toggle('clean', clean);
  }
  function mouse() {
    if (!first) return;
    if (document.pointerLockElement === canvas) return unlock();
    if (!canvas.requestPointerLock) return;
    try {
      canvas.requestPointerLock()?.catch(() => {});
    } catch {
      /* drag works without mouse capture */
    }
  }
  function useDoor() {
    if (!first || !model || !eye) return;
    const d = nearDoor(model, eye, yaw);
    if (d && world.items.has(d.serial)) scene._sendWorldUse(d.serial);
  }
  function keys(e) {
    if (chat.owns(e.target)) return;
    e.stopImmediatePropagation();
    const down = e.type === 'keydown';
    if (e.isComposing || e.keyCode === 229) return;
    if (down && isViewHotkey(e)) {
      e.preventDefault();
      return leave();
    }
    if (journey.active) {
      if (down && !e.repeat && e.key === 'Escape') leave();
      e.preventDefault();
      return;
    }
    if (down && (e.ctrlKey || e.altKey || e.metaKey)) return;
    const enter = e.key === 'Enter' && !e.target?.matches?.('button,select');
    if (down && (enter || e.key === '[' || e.key === '/')) {
      e.preventDefault();
      if (!e.repeat) chat.open(enter ? '' : e.key);
      return;
    }
    if (down && e.target?.tagName === 'SELECT' && e.key !== 'Tab') {
      if (e.key === 'Escape') {
        root.focus();
        return;
      }
      if (!/^(Key[WASDCQRGUXVFMHEY]|Digit[1-4])$/.test(e.code)) return;
      root.focus({ preventScroll: true });
    }
    if (first && !e.repeat && walk.key(e.code, down)) {
      e.preventDefault();
      return;
    }
    if (!down) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (document.pointerLockElement === canvas) return unlock();
      if (loot.visible) return loot.dismiss();
      if (first && deck.key(e)) return;
      return leave();
    }
    if (e.key === 'Tab') {
      if (clean) hide();
      const buttons = [...root.querySelectorAll('button,select')].filter((b) => b.offsetWidth);
      const i = buttons.indexOf(document.activeElement);
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      e.preventDefault();
      return;
    }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      rotate(
        e.key === 'ArrowRight' ? 0.1 : e.key === 'ArrowLeft' ? -0.1 : 0,
        e.key === 'ArrowUp' ? 0.075 : e.key === 'ArrowDown' ? -0.075 : 0,
      );
    }
    if (e.repeat) return;
    if (first && deck.key(e)) {
      e.preventDefault();
      return;
    }
    if (e.code === 'KeyF') toggle(!first);
    if (e.code === 'KeyM') mouse();
    if (e.code === 'KeyH') hide();
    if (e.code === 'KeyE') useDoor();
  }
  current = {
    scene,
    close,
    switchView(next) {
      if (failed || journey.exiting) return false;
      if (!journey.active && next !== first) toggle(next);
      return true;
    },
  };
  bind(window, 'keydown', keys, true);
  bind(window, 'keyup', keys, true);
  // Pointer clicks should not leave a button armed for the next Enter.
  // Keyboard activation keeps its normal focus order.
  bind(root, 'click', (e) => {
    if (e.detail && !closed && root.contains(document.activeElement) &&
        document.activeElement.matches('button') && !chat.active) root.focus({ preventScroll: true });
  });
  bind(window, 'resize', () => {
    gpu?.resize();
    changed = true;
  });
  bind(document, 'pointerlockchange', () => {
    grab = null;
    $('[data-look]').textContent = document.pointerLockElement === canvas ? 'Release mouse' : 'Mouse look';
  });
  bind(canvas, 'mousemove', (e) => {
    if (first && document.pointerLockElement === canvas) rotate(e.movementX * 0.003, -e.movementY * 0.003);
  });
  // The isometric client accepts clicks on any canvas at document level.
  // Browsers dispatch compatibility mouse events even after pointer events.
  root.oncontextmenu = (e) => {
    if (!chat.owns(e.target)) e.preventDefault();
  };
  for (const type of [
    'pointerdown',
    'pointerup',
    'pointermove',
    'pointercancel',
    'click',
    'dblclick',
    'contextmenu',
    'wheel',
    'mousedown',
    'mouseup',
    'mousemove',
    'touchstart',
    'touchmove',
    'touchend',
    'touchcancel',
  ]) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  canvas.onpointerdown = (e) => {
    if (journey.active || e.button !== 0) return;
    if (chat.active) return chat.dismiss();
    root.focus({ preventScroll: true });
    if (document.pointerLockElement === canvas) {
      if (first) deck.pick();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0 };
  };
  canvas.onpointermove = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const dx = e.clientX - grab.x,
      dy = e.clientY - grab.y;
    grab.x = e.clientX;
    grab.y = e.clientY;
    grab.travel += Math.abs(dx) + Math.abs(dy);
    rotate(dx * (first ? 0.005 : 0.009), -dy * (first ? 0.004 : 0.005));
  };
  canvas.onpointerup = (e) => {
    if (first && grab?.id === e.pointerId && grab.travel < 4) deck.pick();
    grab = null;
  };
  canvas.onlostpointercapture = () => {
    grab = null;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (journey.active || chat.active) return;
    if (e.ctrlKey && first && e.deltaY > 0 && zoom <= 0.76) return leave();
    scale(Math.exp(-clamp(e.deltaY, -150, 150) * 0.002));
  };
  canvas.ondblclick = () => {
    if (clean) hide();
    else mouse();
  };
  $('[data-plus]').onclick = () => scale(1.2);
  $('[data-minus]').onclick = () => scale(1 / 1.2);
  $('[data-orbit]').onclick = () => toggle(false);
  $('[data-eyes]').onclick = () => toggle(true);
  $('[data-look]').onclick = mouse;
  $('[data-view]').onclick = () => {
    const show = root.classList.toggle('view-open');
    $('[data-view]').setAttribute('aria-expanded', String(show));
  };
  $('[data-door]').onclick = useDoor;
  $('[data-hide]').onclick = hide;
  $('[data-reset]').onclick = reset;
  $('[data-refresh]').onclick = () => {
    if (failed) return openDiorama(scene, first);
    stream?.refresh();
  };
  $('[data-close]').onclick = leave;
  canvas.addEventListener('webglcontextlost', () =>
    error(Error('WebGL context lost. Use Refresh to restore the view.')),
  );
  reset();
  daylight();
  try {
    gpu = mountMesh(
      canvas,
      (count) => {
        root.dataset.materials = String(count);
        changed = true;
      },
      assets.texmapAtlas,
      assets.graphicsVersion === 'originals' && assets._originalArt
        ? {
            index: assets._originalArt,
            resolve: (file) => originalArtReplacement(assets, file),
            used: (count) => {
              root.dataset.originals = String(count);
            },
          }
        : undefined,
    );
    stream = createSceneStream({ scene, world, assets, custom: houseManager, apply, onError: error });
    frame = requestAnimationFrame(loop);
  } catch (e) {
    error(e);
  }
}
