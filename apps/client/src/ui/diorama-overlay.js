// The WebGL camera owns the world. The existing Pixi renderer owns the
// windows in both views, including the shard's original response handlers.
import { bus } from '../core/event-bus.js';
import { dragDrop } from '../managers/drag-drop.js';
import { houseCustomization } from '../managers/house-customization-manager.js';
import { targetManager } from '../managers/target-manager.js';
import { net } from '../net/net-client.js';
import { buildQuestMenuRequest } from '../net/outgoing.js';
import { editingText } from '../shared/hotkey-combo.js';
import { world } from '../world/world.js';
import { BuffGump } from './gumps/buff-gump.js';
import { cancelShortcutDrag, hasSpellShortcutDrag } from './gumps/spell-shortcut-drag.js';
import './styles/diorama-overlay.css';

const passive = new Set(['topbar', 'actionbar', 'infobar', 'counterbar', 'buffs', 'party-health-sidebar']);
const prompts = new Set([
  'house-customization',
  'trading',
  'text-entry-dialog',
  'buy-shop',
  'sell-shop',
  'resurrect-offer',
]);
const shortcuts = new Set([
  'skills',
  'status',
  'journal',
  'minimap',
  'worldmap',
  'party',
  'options',
  'macros',
  'help',
  'spellbook',
  'virtues',
  'racial-abilities',
]);
const transparent = [0, 0, 0, 0];

export function mountDioramaOverlay({ root, scene, pause, exit, loot, drop }) {
  const ui = scene._ui;
  const host = scene.gc.mountPoint;
  const events = new AbortController();
  const zones = new Map();
  const shown = new Set();
  const visibleNodes = new Set([ui._focusRing]);
  const masked = new Set();
  let actionbar;
  const layer = document.createElement('div');
  layer.className = 'd-window-layer';
  layer.hidden = true;
  document.body.appendChild(layer);
  let disposed = false;
  const listen = (target, type, fn, capture = false) =>
    target.addEventListener(type, fn, { capture, signal: events.signal });
  const top = () => ui.gumps.findLast((g) => shown.has(g) && g.node.visible && ui.canReceiveInput(g));

  function suspend() {
    if (layer.hidden) return;
    layer.hidden = true;
    host.classList.remove('d-window-host');
    root.classList.remove('d-has-windows');
    layer.classList.remove('d-capture', 'd-modal');
    for (const node of masked) if (!node.destroyed) node.renderable = true;
    masked.clear();
  }

  function show(g) {
    if (disposed || g?._uiManager !== ui || shown.has(g)) return;
    pause();
    shown.add(g);
    visibleNodes.add(g.node);
    if (ui.focused && ui.canReceiveInput(g) && !ui._isAncestor(g, ui.focused)) ui._setFocused(null, false);
    if (g.type === 'actionbar') {
      actionbar = g;
      root.classList.add('d-quickbar-open');
    }
    ui._invalidatePickCache();
    if (g === ui._modalGump && !ui.focused) ui._focusFirst(g);
    if (g.type === 'npc-dialog') return;
    // The Pixi canvas stays transparent to input outside each visible
    // window. Ordinary browser mouse events still reach UIManager, including
    // controls with their own drag listeners and native context menus.
    const node = document.createElement('div');
    node.className = 'd-window-hit';
    node.dataset.window = g.type;
    layer.appendChild(node);
    zones.set(g, { node });
  }

  function opened({ gump: g }) {
    if (g._uiManager !== ui || passive.has(g.type) || g.type?.startsWith('health-bar:')) return;
    if (g.type === 'container') {
      // The drawer gets first refusal for nearby world chests. The same
      // container:open event creates its native counterpart synchronously.
      queueMicrotask(() => {
        if (disposed || g._uiManager !== ui) return;
        if (loot?.visible && loot.check() === g.containerSerial) return;
        show(g);
      });
    } else show(g);
  }
  function removed({ gump: g }) {
    masked.delete(g.node);
    if (!shown.delete(g)) return;
    if (ui._isAncestor(g, ui.focused)) ui._setFocused(null, false);
    if (ui._isAncestor(g, ui.hovered)) ui.clearHover();
    if (g === actionbar) {
      actionbar = null;
      root.classList.remove('d-quickbar-open');
    }
    ui._invalidatePickCache();
    visibleNodes.delete(g.node);
    zones.get(g)?.node.remove();
    zones.delete(g);
    if (!shown.size) {
      suspend();
      if (root.isConnected && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    }
  }

  function syncZones() {
    layer.classList.toggle('d-modal', ui.isModalOpen());
    for (const [g, zone] of zones) {
      const { node } = zone;
      const hidden = !g.node.visible || !ui.canReceiveInput(g);
      if (node.hidden !== hidden) node.hidden = hidden;
      if (hidden) continue;
      const scale = ui.scale * (g.contentScale || 1);
      const x = g.x * ui.scale,
        y = g.y * ui.scale;
      const width = g.width * scale,
        height = g.height * scale;
      if (x !== zone.x || y !== zone.y) {
        node.style.transform = `translate(${x}px, ${y}px)`;
        zone.x = x;
        zone.y = y;
      }
      if (width !== zone.width || height !== zone.height) {
        node.style.width = `${width}px`;
        node.style.height = `${height}px`;
        zone.width = width;
        zone.height = height;
      }
    }
  }
  function render(renderer) {
    try {
      // Exclude the isometric toolbar, action bar, and already-open 2D
      // windows. Never alter visibility used by the gumps' own page logic.
      for (const node of ui.parent.children) {
        if (visibleNodes.has(node)) {
          if (masked.delete(node)) node.renderable = true;
        } else if (node.renderable) {
          masked.add(node);
          node.renderable = false;
        }
      }
      syncZones();
      renderer.render({ container: ui.parent, clear: true, clearColor: transparent });
      if (layer.hidden) {
        host.classList.add('d-window-host');
        root.classList.add('d-has-windows');
        layer.hidden = false;
      }
    } catch (error) {
      // Keep every prompt alive in 2D if compositing becomes unavailable.
      console.warn('[3D] Returning to the isometric interface', error);
      suspend();
      exit();
    }
  }

  function open(kind) {
    const player = world.player;
    if (disposed || !player || ui.isModalOpen()) return false;
    const pack = player.equipment?.get(21)?.serial;
    const id = houseCustomization.targetSerial;
    const existing = ui.findGump((g) => {
      if (kind === 'backpack') return !!pack && g.type === 'container' && g.containerSerial === pack;
      if (kind === 'paperdoll') return g._toggleKey === kind && g.mobileSerial === player.serial;
      if (kind === 'house') return !!id && g.type === 'house-customization' && g.houseSerial === id;
      if (kind === 'quests') return g._toggleKey === 'mlquests-overlay';
      return g._toggleKey === kind || g.type === kind;
    });
    if (existing) {
      if (existing === actionbar) {
        removed({ gump: existing });
        return true;
      }
      ui.bringToFront(existing);
      show(existing);
    } else if (kind === 'backpack' || kind === 'paperdoll') {
      const serial = kind === 'backpack' ? pack : player.serial;
      if (!serial) return false;
      scene._sendWorldUse(serial);
    } else if (kind === 'quests') {
      if (net.nodeUONegotiated) bus.emit('ui:mlquests-overlay:open', {});
      else net.send(buildQuestMenuRequest(player.serial));
    } else if (kind === 'buffs') {
      show(ui.addGump(new BuffGump()));
    } else if (shortcuts.has(kind)) {
      bus.emit('macro:gump', { kind });
    } else return false;
    return true;
  }

  function key(e) {
    if (disposed) return false;
    // DOM editors, NPC dialogue and context menus own their key listeners.
    if (
      e.target?.closest?.('.uo-vn, [role="menu"], dialog[open]') ||
      (editingText(e.target) && !root.contains(e.target))
    )
      return true;
    const g = top();
    if (!g || g.type === 'npc-dialog' || g._captureHandler) return !!g;
    const modal = ui.isModalOpen();
    if (!modal && e.target?.closest?.('.d-kit')) return false;
    if (!modal && passive.has(g.type) && !ui._focusVisible && e.key === 'Tab') return false;
    if (
      actionbar &&
      !modal &&
      !ui.focused?.acceptKeyboardInput &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.shiftKey &&
      /^[0-9]$/.test(e.key)
    ) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) actionbar.activate((Number(e.key) + 9) % 10);
      return true;
    }
    const submit = e.key === 'Enter' || e.key === ' ';
    if (
      !modal &&
      !ui.focused?.acceptKeyboardInput &&
      !(submit && ui._focusVisible && ui.focused?.keyboardFocusable) &&
      e.key !== 'Tab' &&
      e.key !== 'Escape'
    )
      return false;
    if (!modal && e.key === 'Escape' && targetManager.active) return false;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown' || e.isComposing) return true;
    if (e.key === 'Tab') pause();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.repeat) return true;
      if (hasSpellShortcutDrag()) cancelShortcutDrag();
      else if (dragDrop.isHolding()) {
        const pack = world.player?.equipment?.get(21);
        if (pack) dragDrop.dropToContainer(pack.serial, 0xffff, 0xffff);
      } else if (g === actionbar || g.type === 'buffs') removed({ gump: g });
      else ui.dismissGump(g, true);
    } else ui._onKeyDown(e);
    return true;
  }

  function dropOutside(e) {
    if (!dragDrop.isHolding() || ui.isModalOpen() || ui.pickAtScreen(e.clientX, e.clientY)) return false;
    return !!drop?.(dragDrop.held, e);
  }

  const off = [
    bus.on('gump:opened', opened),
    bus.on('gump:disposed', removed),
    bus.on('paperdoll:open', ({ serial }) => {
      const g = ui.findGump((g) => g._toggleKey === 'paperdoll' && g.mobileSerial === serial);
      if (g) show(g);
    }),
  ];
  // Stop held movement before a text box starts consuming key-up events.
  listen(layer, 'mousedown', () => {
    pause();
    layer.classList.add('d-capture');
  });
  listen(
    root,
    'pointerdown',
    () => {
      if (ui.focused && !ui.isModalOpen()) ui._setFocused(null, false);
    },
    true,
  );
  listen(layer, 'contextmenu', (e) => e.preventDefault());
  listen(layer, 'mouseleave', () => ui.clearHover());
  listen(window, 'mouseup', () => layer.classList.remove('d-capture'), true);
  listen(window, 'blur', () => {
    layer.classList.remove('d-capture');
    cancelShortcutDrag();
    ui.setWindowFilter(allowed);
    if (ui._modalGump) ui._focusFirst(ui._modalGump);
  });
  const allowed = (g) => shown.has(g);
  ui.setWindowFilter(allowed);
  for (const g of ui.gumps) {
    if (g.isModal || g === ui._modalGump || g.isServerLayout || prompts.has(g.type)) show(g);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    suspend();
    cancelShortcutDrag();
    root.classList.remove('d-quickbar-open');
    events.abort();
    for (const unsubscribe of off) unsubscribe();
    ui.setWindowFilter(null);
    if (ui._modalGump) ui._focusFirst(ui._modalGump);
    layer.remove();
    zones.clear();
    shown.clear();
    visibleNodes.clear();
    if (scene.viewOverlay === overlay) scene.viewOverlay = null;
  }
  const overlay = {
    open,
    show,
    key,
    render,
    suspend,
    dispose,
    drop: dropOutside,
    get active() {
      return shown.size > 0;
    },
  };
  scene.viewOverlay = overlay;
  return overlay;
}
