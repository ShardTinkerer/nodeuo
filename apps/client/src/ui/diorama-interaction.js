import { dragDrop } from '../managers/drag-drop.js';
import { targetManager } from '../managers/target-manager.js';
import { buildPopupMenuRequest } from '../net/outgoing.js';
import { net } from '../net/net-client.js';
import { pointerRay } from '../renderer/diorama-camera.js';

export function routeAdventureKey(e) {
  const panel = e.target?.closest?.('.d-kit');
  if (!panel || e.key === 'Escape') return false;
  if (e.type === 'keydown' && e.key === 'Tab') {
    const choices = [...panel.querySelectorAll('input,button,select')].filter(
      (el) => el.offsetWidth && !el.disabled,
    );
    const next = choices.indexOf(e.target) + (e.shiftKey ? -1 : 1);
    choices[(next + choices.length) % choices.length]?.focus();
    e.preventDefault();
  }
  return true;
}

export function worldControls({ canvas, deck, world, scene, housing, camera, model, inspect }) {
  // The browser dispatches dblclick after both pointer gestures. An earlier
  // gesture may already have consumed a cursor or dropped a held item.
  let priorTarget, lastTarget;
  function skipClick() {
    priorTarget = lastTarget;
    lastTarget = null;
  }
  function ray(e) {
    const view = camera();
    if (!view) return null;
    if (document.pointerLockElement === canvas || !e) return view.first ? view : null;
    return pointerRay(view, canvas.getBoundingClientRect(), e.clientX, e.clientY);
  }
  function locate(e) {
    const line = ray(e);
    if (!line || !camera().first) return null;
    return deck.api.aim(line.eye, line.yaw, line.pitch, camera().origin);
  }
  function drop(held, e) {
    if (!held || !dragDrop.canDrop()) return false;
    const state = locate(e);
    const target = state?.target;
    if (target && target.serial !== held.serial) {
      dragDrop.dropToContainer(target.serial, 0xffff, 0xffff);
    } else if (state?.ground) {
      const t = state.ground;
      dragDrop.dropToGround(t.x, t.y, t.z);
    } else {
      deck.tell('Choose a visible surface or container. Esc returns the item to your pack.');
      return false;
    }
    return true;
  }
  function click(e, double = false) {
    if (double) {
      if (!lastTarget || (priorTarget !== undefined && priorTarget !== lastTarget)) return;
      if (dragDrop.isHolding() || housing.editing || e.shiftKey) return;
      const state = locate(e);
      if (!state?.prompt && state?.target?.serial === lastTarget) {
        deck.tell(deck.api.perform(state.war && state.target.kind === 'mobile' ? 'attack' : 'use'));
      }
      return;
    }
    skipClick();
    if (!camera()) return;
    if (dragDrop.isHolding()) return drop(dragDrop.held, e);
    if (housing.editing) return housing.place(model(), ray(e));
    const state = locate(e);
    if (!state) return;
    if (state.prompt) return deck.tell(deck.api.perform(state.prompt === 'multi' ? 'ground' : 'pick'));
    const t = state.target;
    // Resolve the pointer ray after a click, just like normal selection. An
    // active cursor, placement or drop always owns its gesture first.
    if (inspect && e.altKey && !e.shiftKey && t?.kind === 'mobile') return inspect(t.serial);
    if (t && !e.shiftKey) lastTarget = t.serial;
    if (e.shiftKey && t?.kind === 'item') {
      const item = world.items.get(t.serial);
      if (item && t.distance <= 2 && dragDrop.tryLift(item))
        deck.tell('Item lifted. Click to place or Esc to return.');
      else deck.tell('Move within reach to lift that item.');
    } else if (e.shiftKey && state.ground) {
      scene._beginAutowalk(state.ground.x, state.ground.y);
    } else if (t?.kind === 'mobile') {
      targetManager.selectEntity(t.serial);
      deck.tell('Selected ' + t.name + ' · Double-click to use');
    }
  }
  function context(e) {
    if (targetManager.active) return targetManager.cancel();
    const t = locate(e)?.target;
    if (!t) return;
    scene._lastRClickX = e.clientX;
    scene._lastRClickY = e.clientY;
    net.send(buildPopupMenuRequest(t.serial));
  }
  function returnItem() {
    if (!dragDrop.isHolding()) return false;
    const pack = world.player?.equipment?.get(21);
    if (pack) dragDrop.dropToContainer(pack.serial, 0xffff, 0xffff);
    return !!pack;
  }
  return { click, skipClick, drop, context, ray, returnItem };
}
