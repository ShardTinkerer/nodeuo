import { Gump } from '../gump.js';
import { NodeUOJsonKind, NodeUONpcDialogMessage } from '@uo/nodeuo-protocol';
import { net } from '../../net/net-client.js';
import { world } from '../../world/world.js';
import { bus } from '../../core/event-bus.js';
import { renderPaperdollPortrait } from '../npc-paperdoll-portrait.js';
import { conversationArtwork, NPC_DIALOG_ART } from '../npc-dialog-art.js';
import { camera } from '../../renderer/camera.js';
import { Rectangle } from 'pixi.js';
import '../styles/npc-dialog.css';

function equipmentOf(mobile) {
  return [...(mobile?.equipment?.entries?.() ?? [])].map(([layer, item]) => ({ ...item, layer }));
}

// Full-screen, negotiated NodeUO visual novel. Portraits are assembled once
// from paperdoll layers or the actor's idle sprite.
export class NpcDialogGump extends Gump {
  constructor(message = {}, { renderer, stage } = {}) {
    super();
    this.renderer = renderer ?? globalThis.__uo?.gc?.app?.renderer;
    this._sceneStage = stage ?? globalThis.__uo?.gc?.app?.stage;
    this.canMove = false;
    this.canCloseWithRMB = false;
    this.anchorable = false;
    this.isModal = true;
    this._skipCloseHistory = true;
    this._actionControls = [];
    this._previousFocus = document.activeElement;
    this._root = document.createElement('section');
    this._root.className = 'uo-panel uo-vn';
    this._root.dataset.npcDialog = '';
    this._root.setAttribute('role', 'dialog');
    this._root.setAttribute('aria-modal', 'true');
    this._root.setAttribute('aria-labelledby', 'uo-vn-name');
    this._root.tabIndex = -1;
    // Static trusted markup. All server text is assigned with textContent.
    this._root.innerHTML = `
      <div class="uo-vn-vignette" aria-hidden="true"></div>
      <header class="uo-vn-top"><span>BRITANNIA <b>/</b> CONVERSATION</span>
        <button type="button" data-vn-models aria-pressed="false">3D portraits</button>
        <button type="button" data-vn-close aria-label="End conversation">Close <kbd>Esc</kbd></button></header>
      <div class="uo-vn-actors" aria-hidden="true">
        <div class="uo-vn-actor uo-vn-actor--npc" data-vn-npc></div>
        <div class="uo-vn-actor uo-vn-actor--player" data-vn-player></div>
      </div>
      <div class="uo-vn-choices"><p data-vn-hint></p><div data-vn-actions role="group" aria-label="Conversation choices"></div></div>
      <article class="uo-vn-dialogue">
        <div class="uo-vn-speaker"><h2 id="uo-vn-name"></h2><span data-vn-title></span></div>
        <div class="uo-vn-text" data-vn-text aria-live="polite" tabindex="0"></div>
        <form class="uo-vn-prompt" data-vn-prompt hidden><label class="uo-vn-sr" for="uo-vn-question">Your question</label>
          <input id="uo-vn-question" maxlength="1000" placeholder="Ask the character in your own words…" autocomplete="off">
          <button type="submit">Ask</button></form>
        <footer><span data-vn-status role="status"></span><nav aria-label="Conversation controls">
          <button type="button" data-vn-history aria-pressed="false">History</button>
          <button type="button" data-vn-hide>Hide UI</button>
        </nav></footer>
      </article>
      <button class="uo-vn-show" type="button" data-vn-show hidden>Show dialogue</button>`;
    const find = (name) => this._root.querySelector(`[data-vn-${name}]`);
    this._name = this._root.querySelector('#uo-vn-name');
    for (const name of ['title', 'text', 'actions', 'hint', 'status', 'history', 'prompt']) this[`_${name}`] = find(name);
    this._askInput = this._prompt.querySelector('input');
    this._askButton = this._prompt.querySelector('button');
    find('close').onclick = () => this.close();
    this._modelsButton = find('models');
    this._modelsButton.onclick = () => this._setModelPortraits(!this._showModels);
    this._history.onclick = () => {
      this._historyMode = !this._historyMode;
      this._history.textContent = this._historyMode ? 'Back to dialogue' : 'History';
      this._history.setAttribute('aria-pressed', String(this._historyMode));
      this._renderDialogue();
    };
    find('hide').onclick = () => this._hideUi(true);
    find('show').onclick = () => this._hideUi(false);
    this._prompt.onsubmit = (event) => { event.preventDefault(); void this._askGenerated(); };
    this._onKey = (event) => this._handleKey(event);
    window.addEventListener('keydown', this._onKey, true);
    this._onResize = () => this._fitViewport();
    window.addEventListener('resize', this._onResize);
    (document.querySelector('#dom-ui') ?? document.body).appendChild(this._root);
    document.body.classList.add('uo-vn-open');
    this._unsubGenerated = bus.on('nodeuo:npc-generated', (line) => {
      if (!line?.ok || (line.npcSerial >>> 0) !== this.npcSerial) return;
      this._payload = { ...this._payload,
        history: [...(this._payload?.history ?? []), { speaker: line.speaker ?? this._payload?.name,
          text: line.text, generated: true }].slice(-16),
        dialogue: { ...this._payload?.dialogue, text: line.text, expression: line.expression } };
      this._historyMode = false;
      this._history.textContent = 'History';
      this._history.setAttribute('aria-pressed', 'false');
      this._renderDialogue();
    });
    this._fitViewport();
    this.applyMessage(message);
    this._root.focus({ preventScroll: true });
  }

  get type() { return 'npc-dialog'; }
  get positionKey() { return null; }
  restorePosition() { this._fitViewport(); }
  persistPosition() {}
  onClientGumpDefinitionApplied() {
    this._fitViewport();
    if (this._artworkFailed) this._captureWorldBackdrop();
  }
  _updateArtwork(payload) {
    const key = conversationArtwork(payload);
    if (this._artworkKey === key) return;
    this._artworkKey = key;
    this._artworkFailed = false;
    delete this._root.dataset.artwork;
    this._artwork ??= document.createElement('img');
    const image = this._artwork;
    image.className = 'uo-vn-backdrop uo-vn-artwork';
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    image.decoding = 'async';
    this._root.prepend(image);
    const generation = this.captureAsyncGeneration();
    const valid = () => this.asyncGenerationValid(generation) && this._artworkKey === key;
    image.onload = async () => {
      try { await image.decode?.(); }
      catch { if (valid()) image.onerror?.(); return; }
      if (!valid()) return;
      image.classList.add('uo-vn-artwork--ready');
      this._root.dataset.artwork = key;
      if (this._backdropRaf) cancelAnimationFrame(this._backdropRaf);
      this._backdropRequested = false;
      this._worldBackdrop?.remove();
      this._worldBackdrop = null;
    };
    image.onerror = () => {
      if (!valid()) return;
      this._artworkFailed = true;
      image.classList.remove('uo-vn-artwork--ready');
      delete this._root.dataset.artwork;
      this._captureWorldBackdrop();
    };
    image.src = NPC_DIALOG_ART[key];
  }
  _captureWorldBackdrop() {
    if (!this._sceneStage || this._backdropRequested) return;
    this._backdropRequested = true;
    const generation = this.captureAsyncGeneration();
    // Capture after the next world frame has applied any closed service /
    // light changes. A static backdrop fills the VN stage without black HUD
    // rails and without repeatedly copying the world or blurring live pixels.
    this._backdropRaf = requestAnimationFrame(() => {
      if (!this.asyncGenerationValid(generation)) return;
      try {
        const canvas = this.renderer.extract.canvas({ target: this._sceneStage,
          frame: new Rectangle(camera.viewX, camera.viewY + 34, camera.viewW, Math.max(1, camera.viewH - 34)), resolution: 1 });
        canvas.className = 'uo-vn-backdrop';
        canvas.setAttribute('aria-hidden', 'true');
        this._root.prepend(canvas);
        this._worldBackdrop = canvas;
      } catch (error) { console.warn('[npc-dialog] backdrop:', error?.message ?? error); }
    });
  }
  _fitViewport() {
    const scale = this._uiManager?.scale || 1;
    this.width = (globalThis.innerWidth || 1024) / scale;
    this.height = (globalThis.innerHeight || 768) / scale;
    this.setPosition(0, 0);
    this._backgroundGumps ??= new Map();
    for (const gump of this._uiManager?.gumps ?? []) {
      if (gump === this || this._backgroundGumps.has(gump.node)) continue;
      this._backgroundGumps.set(gump.node, gump.node.visible);
      gump.node.visible = false;
    }
  }

  applyMessage({ requestId = this.requestId, payload = {} } = {}) {
    this.requestId = requestId >>> 0;
    this.npcSerial = payload.npcSerial >>> 0;
    this._closeSent = false;
    this._selectionPending = false;
    this._messageRevision = (this._messageRevision ?? 0) + 1;
    this._askPending = false;
    this._askButton.disabled = false;
    this._payload = payload;
    this._updateArtwork(payload);
    this._historyMode = false;
    this._history.textContent = 'History';
    this._history.setAttribute('aria-pressed', 'false');
    this._name.textContent = payload.name || 'Unknown';
    this._title.textContent = [payload.title, payload.dialogue?.expression].filter(Boolean).join(' · ');
    this._status.textContent = '';
    this._prompt.hidden = !net.supportsNodeUO?.('npc.generative');
    this._renderDialogue();
    this._rebuildActions(payload.actions ?? [], !!payload.dialogue?.terminal);
    this._portraits();
  }

  _setModelPortraits(active) {
    this._showModels = active;
    this._modelsButton.setAttribute('aria-pressed', String(active));
    if (!active) {
      this._models?.dispose();
      this._models = null;
    }
    this._portraits();
  }

  _portraits() {
    const payload = this._payload;
    const mobile = world.mobiles.get(this.npcSerial);
    const body = payload.portrait?.body ?? mobile?.body ?? 0x190;
    this._updatePortrait('npc', { body,
      definitionId: payload.portrait?.definitionId ?? (body === mobile?.body ? mobile.definitionId : undefined),
      hue: payload.portrait?.hue ?? mobile?.hue ?? 0,
      equipment: (payload.portrait?.equipment ?? equipmentOf(mobile))
        .map((item) => ({ ...mobile?.equipment?.get?.(item.layer), ...item })) });
    this._updatePortrait('player', { body: world.player?.body ?? 0x190, hue: world.player?.hue ?? 0,
      equipment: equipmentOf(world.player) });
  }

  async _updatePortrait(actor, appearance) {
    const model = !!this._showModels;
    const npc = actor === 'npc';
    const mobile = npc ? world.mobiles.get(this.npcSerial) : world.player;
    const identity = model ? {
      serial: npc ? this.npcSerial : mobile?.serial, npc, name: npc ? this._payload.name : mobile?.name,
      visualKey: appearance.definitionId ?? mobile?.visualKey, visualBody: mobile?.visualBody,
    } : null;
    const key = JSON.stringify([appearance, identity]);
    if (this[`_${actor}Appearance`] === key || !this.renderer) return;
    this[`_${actor}Appearance`] = key;
    const request = this[`_${actor}Request`] = {};
    const generation = this.captureAsyncGeneration();
    const valid = () => this.asyncGenerationValid(generation) && this[`_${actor}Request`] === request;
    try {
      let canvas;
      if (model) {
        this._portraitLoader ??= import('../illustrated-portrait.js');
        const { illustratedSession } = await this._portraitLoader;
        if (!valid()) return;
        this._models ??= illustratedSession();
        canvas = this._models.render(actor, { ...appearance, ...identity },
          { angle: npc ? 0.36 : -0.36, dialogue: true }).canvas;
      } else canvas = await renderPaperdollPortrait(this.renderer, appearance, valid);
      if (!canvas || !valid()) return;
      canvas.setAttribute('aria-hidden', 'true');
      const actorNode = this._root.querySelector(`[data-vn-${actor}]`);
      actorNode.classList.toggle('uo-vn-actor--creature', canvas.classList.contains('uo-vn-portrait--creature'));
      actorNode.replaceChildren(canvas);
    } catch (error) {
      if (!valid()) return;
      if (model) {
        this._portraitLoader = null;
        this._setModelPortraits(false);
        this._status.textContent = '3D portraits unavailable. Showing 2D.';
      } else console.warn('[npc-dialog] portrait:', error?.message ?? error);
    }
  }

  _renderDialogue() {
    if (this._historyMode) {
      this._text.textContent = (this._payload?.history ?? []).slice(-16)
        .map((line) => `${line.speaker || 'NPC'}: ${line.text || ''}`).join('\n\n') || 'No previous lines.';
    } else {
      const rewards = (this._payload?.dialogue?.rewards ?? [])
        .map((entry) => entry.label ?? entry.name ?? entry.type).filter(Boolean);
      this._text.textContent = `${this._payload?.dialogue?.text || '…'}${rewards.length ? `\n\nRewards: ${rewards.join(', ')}` : ''}`;
    }
    this._text.scrollTop = 0;
  }

  _rebuildActions(actions, terminal) {
    this._actions.replaceChildren();
    this._actionControls = [];
    for (const [index, action] of actions.slice(0, 24).entries()) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'uo-vn-choice';
      button.dataset.actionId = String(action.id ?? '');
      button.disabled = action.enabled === false;
      const number = document.createElement('span');
      number.className = 'uo-vn-choice-number'; number.textContent = String(index + 1).padStart(2, '0');
      const label = document.createElement('span'); label.textContent = action.label || 'Continue';
      button.append(number, label);
      if (button.disabled && action.reason) {
        const reason = document.createElement('small'); reason.textContent = action.reason; button.append(reason);
      }
      button.onclick = () => { if (!button.disabled) this._select(action.id); };
      this._actions.appendChild(button); this._actionControls.push(button);
    }
    this._actions.scrollTop = 0;
    this._hint.textContent = actions.length ? (terminal ? 'What would you like to do next?' : 'Choose your response') : '';
    if (!actions.length) this._status.textContent = 'The conversation has ended.';
  }

  _hideUi(hidden) {
    this._root.classList.toggle('uo-vn--hidden', hidden);
    const show = this._root.querySelector('[data-vn-show]'); show.hidden = !hidden;
    if (hidden) show.focus(); else this._root.focus();
  }
  _handleKey(event) {
    const editing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (event.key === 'Escape') { event.preventDefault(); this.close(); }
    else if (event.key === 'Tab') {
      const controls = [...this._root.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex="0"]')]
        .filter((element) => element.getClientRects().length > 0);
      const index = controls.indexOf(document.activeElement);
      controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
      event.preventDefault();
    } else if (!editing && /^[1-9]$/.test(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey
        && !this._root.classList.contains('uo-vn--hidden')) {
      this._actionControls[Number(event.key) - 1]?.click(); event.preventDefault();
    }
    event.__uoUiHandled = true;
    event.stopPropagation();
  }
  _select(actionId) {
    if (!actionId || this._selectionPending) return;
    try {
      net.sendNodeUOMessage({ kind: NodeUOJsonKind.Event, feature: 'npc.dialog',
        payload: { operation: 'select', eventKind: NodeUONpcDialogMessage.Select,
          requestId: this.requestId, data: { actionId: String(actionId) } } });
      this._selectionPending = true;
      for (const button of this._actionControls) button.disabled = true;
      this._status.textContent = 'Waiting for the character…';
    } catch { this._status.textContent = 'The connection closed before your choice was sent.'; }
  }
  async _askGenerated() {
    const prompt = this._askInput.value.trim();
    if (!prompt || this._askPending || !net.supportsNodeUO?.('npc.generative')) return;
    this._askPending = true; this._askButton.disabled = true;
    const requestId = this.requestId, generation = this.captureAsyncGeneration(), revision = this._messageRevision;
    const valid = () => this.asyncGenerationValid(generation) && this._messageRevision === revision;
    this._status.textContent = 'The character considers your question…';
    try {
      const result = await net.sendNodeUORequest({ capability: 'npc.generative', payload: { prompt },
        timeoutMs: 15_000, ttlMs: 15_000, idempotencyKey: `npc:${requestId}:${Date.now()}` });
      if (!valid()) return;
      if (!result?.ok) this._status.textContent = result?.error ?? 'The character has no answer.';
      else { this._askInput.value = ''; this._status.textContent = ''; }
    } catch (error) { if (valid()) this._status.textContent = error?.message ?? 'Dialogue request failed.'; }
    finally { if (valid()) { this._askPending = false; this._askButton.disabled = false; } }
  }
  closeFromServer() { this._closeSent = true; super.close(); }
  close() {
    if (!this._closeSent) {
      this._closeSent = true;
      try {
        net.sendNodeUOMessage({ kind: NodeUOJsonKind.Event, feature: 'npc.dialog',
          payload: { operation: 'close', eventKind: NodeUONpcDialogMessage.Close,
            requestId: this.requestId, data: { npcSerial: this.npcSerial } } });
      } catch { /* disconnected */ }
    }
    super.close();
  }
  dispose() {
    this._models?.dispose();
    this._models = null;
    this._unsubGenerated?.();
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('resize', this._onResize);
    if (this._backdropRaf) cancelAnimationFrame(this._backdropRaf);
    if (this._artwork) {
      this._artwork.onload = this._artwork.onerror = null;
      this._artwork.removeAttribute('src');
    }
    this._root.remove();
    document.body.classList.remove('uo-vn-open');
    for (const [node, visible] of this._backgroundGumps ?? []) if (!node.destroyed) node.visible = visible;
    if (this._previousFocus?.isConnected) this._previousFocus.focus?.({ preventScroll: true });
    super.dispose();
  }
}
