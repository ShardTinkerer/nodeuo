// HouseCustomizationManager — drives the house-builder edit flow.
// Mirrors the action surface of CUO `Game/Managers/HouseCustomizationManager.cs`.
// The gump reads the extracted housedata catalogue; this manager keeps the
// draft state and emits byte-for-byte standard 0xD7 authoring commands.
//
// Server protocol: every authoring action is a 0xD7 packet with:
//   u8 op (0xD7)
//   u16 length
//   u32 playerSerial
//   u16 subopId
//   <field bytes — most subops use 0x00 separators between u32s>
//   u8 0x0A terminator
//
// The state machine sits idle until the player enters edit mode (server
// emits 0xBF 0x20 HouseCustomization with start). The HouseCustomizationGump
// places drag-tools, picks tiles, and calls our builders to send 0xD7
// commands. The actual rendering happens elsewhere (multi-ghost overlay).

import { PacketWriter } from '@uo/protocol';
import { NodeUOFeature, NodeUOHouseToolsMessage, NodeUOJsonKind } from '@uo/nodeuo-protocol';
import { assets } from '../assets/asset-manager.js';
import { net } from '../net/net-client.js';
import { buildCustomHouseDataRequest } from '../net/outgoing.js';
import { world } from '../world/world.js';
import { bus } from '../core/event-bus.js';

export const HouseCustomState = Object.freeze({
  Idle:    0,
  Editing: 1,
  Erasing: 2,
});

// ---------- 0xD7 builder helpers --------------------------------------

function _open(subopId) {
  const w = new PacketWriter(64);
  w.writeU8(0xD7);
  w.writeU16(0);            // length patched at flush
  w.writeU32((world.player?.serial ?? 0) >>> 0);
  w.writeU16(subopId & 0xffff);
  return w;
}
function _close(w) {
  w.writeU8(0x0A);
  const len = w.length;
  // Patch the u16 length field at byte 1.
  w.setU16At(1, len);
  return w.bytes();
}

// Subop catalogue (CUO `OutgoingPackets.Send_CustomHouse*`).
function buildHouseBackup()         { return _close(_open(0x02)); }
function buildHouseRestore()        { return _close(_open(0x03)); }
function buildHouseCommit()         { return _close(_open(0x04)); }
function buildHouseDeleteItem(g, x, y, z) {
  const w = _open(0x05);
  w.writeU8(0x00); w.writeU32(g >>> 0);
  w.writeU8(0x00); w.writeU32(x >>> 0);
  w.writeU8(0x00); w.writeU32(y >>> 0);
  w.writeU8(0x00); w.writeI32(z | 0);
  return _close(w);
}
function buildHouseAddItem(g, x, y) {
  const w = _open(0x06);
  w.writeU8(0x00); w.writeU32(g >>> 0);
  w.writeU8(0x00); w.writeU32(x >>> 0);
  w.writeU8(0x00); w.writeU32(y >>> 0);
  // Keep 0xD7 byte-for-byte standard so this client can customize on ServUO,
  // POL and other emulators. NodeUO derives the piece role from housedata.
  return _close(w);
}
function buildHouseExit()           { return _close(_open(0x0C)); }
function buildHouseAddStair(g, x, y){
  const w = _open(0x0D);
  w.writeU8(0x00); w.writeU32(g >>> 0);
  w.writeU8(0x00); w.writeU32(x >>> 0);
  w.writeU8(0x00); w.writeU32(y >>> 0);
  return _close(w);
}
function buildHouseSync()           { return _close(_open(0x0E)); }
function buildHouseClear()          { return _close(_open(0x10)); }
function buildHouseGoToFloor(floor) {
  const w = _open(0x12);
  w.writeU32(0);
  w.writeU8(floor & 0xff);
  return _close(w);
}
function buildHouseAddRoof(g, x, y, z) {
  const w = _open(0x13);
  w.writeU8(0x00); w.writeU32(g >>> 0);
  w.writeU8(0x00); w.writeU32(x >>> 0);
  w.writeU8(0x00); w.writeU32(y >>> 0);
  w.writeU8(0x00); w.writeI32(z | 0);
  return _close(w);
}
function buildHouseDeleteRoof(g, x, y, z) {
  const w = _open(0x14);
  w.writeU8(0x00); w.writeU32(g >>> 0);
  w.writeU8(0x00); w.writeU32(x >>> 0);
  w.writeU8(0x00); w.writeU32(y >>> 0);
  w.writeU8(0x00); w.writeI32(z | 0);
  return _close(w);
}
function buildHouseRevert()         { return _close(_open(0x1A)); }

// ---------- Manager ----------------------------------------------------

const TOOL_NAMES = new Map([
  [NodeUOHouseToolsMessage.Undo, 'undo'], [NodeUOHouseToolsMessage.Redo, 'redo'],
  [NodeUOHouseToolsMessage.Validate, 'validate'], [NodeUOHouseToolsMessage.Copy, 'copy'],
  [NodeUOHouseToolsMessage.Paste, 'paste'], [NodeUOHouseToolsMessage.SaveTemplate, 'save-template'],
  [NodeUOHouseToolsMessage.ApplyTemplate, 'apply-template'],
]);

function emptyTools() {
  return { history: null, templates: [], validation: null, message: '' };
}

function foundationFloors(foundation) {
  const tiles = foundation?.multiId != null && assets.multiTiles(foundation.multiId);
  let minX = 0, minY = 0, maxX = 0, maxY = 0;
  for (const tile of tiles || []) {
    minX = Math.min(minX, tile.x); maxX = Math.max(maxX, tile.x);
    minY = Math.min(minY, tile.y); maxY = Math.max(maxY, tile.y);
  }
  return maxX - minX >= 13 || maxY - minY >= 13 ? 4 : 3;
}

class HouseCustomizationManager {
  constructor() {
    this.state = HouseCustomState.Idle;
    this.targetSerial = 0;
    this._installed = false;
    this._requestId = 0;
    this._session = 0;
    this._reset();
  }

  _reset() {
    this._session++;
    this.currentFloor = 1;
    this.maxFloors = 3;
    this.soloFloor = false;
    this.roofOffset = 0;
    this.brush = 0;
    this.brushKind = 'item';
    this.target = null;
    this.clipboardFloor = null;
    this.clearPreviewTile();
    this.toolState = emptyTools();
    this.draftTiles = [];
    this._lastCollaborationCursorAt = 0;
    this._commitPending = false;
    clearTimeout(this._commitTimer);
  }

  get enhanced() { return net.supportsNodeUO?.(NodeUOFeature.HouseTools) === true; }
  get foundation() { return world.items.get(this.targetSerial); }
  get floorZ() { return (this.foundation?.z | 0) + 7 + (this.currentFloor - 1) * 20; }
  get planeZ() {
    return this.floorZ + (this.state === HouseCustomState.Editing
      && this.brushKind === 'roof' && !this.target ? this.roofOffset : 0);
  }
  get commitPending() { return this._commitPending; }

  install() {
    if (this._installed) return;
    this._installed = true;
    bus.on('net:close', () => this._finishLocal());
    bus.on('house:custom-start', ({ serial }) => this.beginEdit(serial));
    bus.on('house:custom-end', ({ serial }) => {
      if ((serial >>> 0) === this.targetSerial) this._finishLocal();
    });
    bus.on('house:design', ({ serial, tiles }) => {
      if (this.state === HouseCustomState.Idle || (serial >>> 0) !== this.targetSerial) return;
      const foundation = this.foundation;
      if (!foundation || !Array.isArray(tiles)) return;
      this.draftTiles = tiles.map((tile) => ({
        graphic: tile.graphic >>> 0,
        kind: tile.kind ?? assets.houseRole(tile.graphic) ?? 'item',
        x: (foundation.x | 0) + (tile.x | 0),
        y: (foundation.y | 0) + (tile.y | 0),
        z: (foundation.z | 0) + (tile.z | 0),
      }));
      this._draftChanged();
    });
    // 0xD7 authoring can also produce a negotiated Event. Explicit tool
    // requests are handled by their own promise, including timeout/errors.
    bus.on('nodeuo:house-tools', ({ payload }) => {
      if (payload?.operation && ![...TOOL_NAMES.values()].includes(payload.operation)) {
        this._receive(payload);
      }
    });
  }

  _receive(payload) {
    if (this.state === HouseCustomState.Idle || !this.enhanced) return;
    if (payload.houseSerial != null && (payload.houseSerial >>> 0) !== this.targetSerial) return;
    const history = payload.history;
    if (history?.maxFloors === 3 || history?.maxFloors === 4) this.maxFloors = history.maxFloors;
    // ACKs for earlier edits may arrive after a local floor switch.
    if (payload.operation === 'floor' && history?.floor >= 1 && history.floor <= this.maxFloors
        && (history.floor !== this.currentFloor || this.currentFloor > this.maxFloors)) {
      this.currentFloor = history.floor | 0;
      if (this.soloFloor) this._draftChanged();
    }
    if (payload.operation === 'commit') {
      this._commitPending = false;
      clearTimeout(this._commitTimer);
    }
    this.toolState = {
      operation: payload.operation,
      architect: payload.architect ?? this.toolState.architect,
      history: history ?? this.toolState.history,
      templates: Array.isArray(payload.templates) ? payload.templates : this.toolState.templates,
      validation: payload.validation ?? null,
      message: payload.message || payload.error || '',
      ok: payload.ok,
    };
    bus.emit('house:tools-result', this.toolState);
    if (payload.operation === 'commit' && payload.ok) this._finishLocal();
  }

  onCurrentFloor(tile) {
    const z = this.floorZ;
    return tile.z >= z - 3 && tile.z < z + 17;
  }
  toggleSoloFloor() {
    this.soloFloor = !this.soloFloor;
    this._draftChanged();
    this._publishState();
  }
  _draftChanged() {
    const tiles = this.soloFloor ? this.draftTiles.filter(tile => this.onCurrentFloor(tile)) : this.draftTiles;
    bus.emit('house:draft-changed', { tiles });
  }
  _publishState() { bus.emit('house:custom-state', { state: this.state, target: this.target }); }
  _notify(message, ok = true) { bus.emit('house:tool-hint', { message, ok }); }

  beginEdit(serial) {
    // BF/20 and the lazy window constructor can both reach us.
    if (!serial || this.targetSerial === (serial >>> 0)) return;
    if (this.targetSerial) this._finishLocal();
    this._reset();
    this.targetSerial = serial >>> 0;
    this.state = HouseCustomState.Editing;
    this.maxFloors = foundationFloors(this.foundation);
    this._draftChanged();
    this._publishState();
    this._collaborate('join');
    // Editing designs may have different fixtures even at the same revision.
    this._send(buildCustomHouseDataRequest(this.targetSerial));
  }

  _send(bytes) {
    if (this.state === HouseCustomState.Idle || this._commitPending) return false;
    try { if (net.send(bytes) !== false) return true; } catch { /* socket */ }
    this._notify('Could not send this change. Check your connection.', false);
    return false;
  }

  exit() {
    if (this.state === HouseCustomState.Idle) return;
    this._send(buildHouseExit());
    this._finishLocal();
  }

  _finishLocal() {
    if (this.state === HouseCustomState.Idle) return;
    this._collaborate('leave');
    this.state = HouseCustomState.Idle;
    this.targetSerial = 0;
    this._reset();
    this._draftChanged();
    this._publishState();
    bus.emit('house:brush-changed', null);
  }

  setBrush(graphic, kind = 'item', preview = graphic) {
    if (this.state === HouseCustomState.Idle) return;
    this.brush = graphic | 0;
    this.brushKind = kind;
    this.target = null;
    this.state = HouseCustomState.Editing;
    bus.emit('house:brush-changed', this.brush ? { graphic: preview, kind } : null);
    this._publishState();
  }

  setRoofOffset(z) {
    if (!Number.isInteger(z) || z < -3 || z > 12 || z % 3 !== 0) return;
    this.roofOffset = z;
    this._publishState();
  }

  setPreviewTile(x, y) {
    this.previewX = x | 0;
    this.previewY = y | 0;
    this.previewZ = this.planeZ;
    const now = performance.now();
    if (now - this._lastCollaborationCursorAt >= 100) {
      this._lastCollaborationCursorAt = now;
      this._collaborate('cursor', { x: this.previewX, y: this.previewY, z: this.previewZ,
        tool: this.target?.mode ?? this.brushKind });
    }
  }

  clearPreviewTile() {
    this.previewX = null;
    this.previewY = null;
    this.previewZ = 0;
  }

  isPreviewActive() {
    return this.state === HouseCustomState.Editing && !this.target && this.brush !== 0
      && this.previewX != null && this.previewY != null;
  }

  toggleEraser() {
    if (this.state === HouseCustomState.Idle) return;
    this.target = null;
    this.state = this.state === HouseCustomState.Erasing
      ? HouseCustomState.Editing : HouseCustomState.Erasing;
    this._publishState();
  }

  goToFloor(floor) {
    if (!Number.isInteger(floor) || floor < 1 || floor > this.maxFloors) return;
    if (!this._send(buildHouseGoToFloor(floor))) return;
    this.currentFloor = floor;
    this.target = null;
    this.clearPreviewTile();
    if (this.soloFloor) this._draftChanged();
    this._publishState();
  }

  // Restore, clear and revert receive authoritative D8 designs. Never empty
  // a local draft optimistically when the server can reject the command.
  backup()  { return this._send(buildHouseBackup()); }
  restore() { return this._send(buildHouseRestore()); }
  sync()    { return this._send(buildHouseSync()); }
  clear()   { return this._send(buildHouseClear()); }
  revert()  { return this._send(buildHouseRevert()); }
  commit() {
    if (!this._send(buildHouseCommit())) return false;
    // ServUO opens ConfirmCommitGump and keeps editing on cancellation.
    // Wait for BF/20 end or a successful negotiated commit response.
    if (this.enhanced) {
      this._commitPending = true;
      this._commitTimer = setTimeout(() => {
        this._commitPending = false;
        this._publishState();
        this._notify('No commit receipt. Sync before trying again.', false);
      }, 10000);
      this._publishState();
    }
    return true;
  }

  _tool(eventKind, data = {}) {
    if (!this.enhanced || this.state === HouseCustomState.Idle || this._commitPending) return false;
    const session = this._session;
    const requestId = ++this._requestId;
    const operation = TOOL_NAMES.get(eventKind);
    const floor = this.currentFloor;
    // The feature dispatcher replies only to Request. Sending Event here
    // silently discarded validation, history and template results.
    net.sendNodeUORequest({
      capability: NodeUOFeature.HouseTools,
      payload: { eventKind, requestId, data: { ...data, houseSerial: this.targetSerial } },
      idempotencyKey: `house:${this.targetSerial}:${requestId}`,
    }).then(result => {
      if (session !== this._session) return;
      if (eventKind === NodeUOHouseToolsMessage.Copy) this.clipboardFloor = result.ok ? floor : null;
      this._receive({ ...result, operation });
    }).catch(error => {
      if (session === this._session) this._receive({ operation, ok: false, message: error.message });
    });
    return true;
  }

  _collaborate(operation, payload = {}) {
    if (!net.supportsNodeUO?.('housing.collaboration')) return false;
    return net.sendNodeUOMessage({ kind: NodeUOJsonKind.Event, feature: 'housing.collaboration',
      delivery: operation === 'cursor' ? 'latest' : 'reliable',
      replace: operation === 'cursor' ? 'house-cursor' : undefined,
      ttlMs: operation === 'cursor' ? 1000 : undefined,
      payload: { operation, data: { ...payload, houseSerial: this.targetSerial } },
    });
  }

  async architect(command,revision,change) {
    if (!this.enhanced || !this.toolState.architect || !this.targetSerial || this._commitPending) {
      throw new Error('The architect is unavailable for this workshop.');
    }
    const session=this._session;
    const result=await net.sendNodeUORequest({
      capability:NodeUOFeature.HouseTools,
      payload:{operation:'architect',command,revision,change,houseSerial:this.targetSerial},
      idempotencyKey:'architect:'+this.targetSerial+':'+(++this._requestId),
    });
    if (session!==this._session || result.houseSerial!==this.targetSerial) throw new Error('Workshop session changed.');
    if (!result.ok || !result.plan) throw new Error(result.message || 'The shard could not prepare the plan.');
    if (result.applied) this._receive(result);
    return result;
  }

  undo() { return this._tool(NodeUOHouseToolsMessage.Undo); }
  redo() { return this._tool(NodeUOHouseToolsMessage.Redo); }
  validate() { return this._tool(NodeUOHouseToolsMessage.Validate); }
  copyArea(x1, y1, x2, y2, zMin = -20, zMax = 100) {
    return this._tool(NodeUOHouseToolsMessage.Copy, { x1, y1, x2, y2, zMin, zMax });
  }
  pasteAt(x, y, zOffset = 0, replace = false) {
    return this._tool(NodeUOHouseToolsMessage.Paste, { x, y, zOffset, replace });
  }
  saveTemplate(name, rect = null) {
    return this._tool(NodeUOHouseToolsMessage.SaveTemplate, { name, rect });
  }
  applyTemplate(name, x, y, zOffset = 0, replace = false) {
    return this._tool(NodeUOHouseToolsMessage.ApplyTemplate, { name, x, y, zOffset, replace });
  }

  toggleTarget(mode, name = '') {
    if (!this.enhanced || this.state === HouseCustomState.Idle) return;
    this.state = HouseCustomState.Editing;
    this.target = this.target?.mode === mode ? null : { mode, name };
    this._publishState();
  }

  _placeTarget(x, y) {
    const { mode, name, start } = this.target;
    if (mode === 'copy' && !start) {
      this.target.start = { x, y };
      this._publishState();
      return;
    }
    const base = this.floorZ;
    this.target = null;
    this._publishState();
    if (mode === 'copy') {
      // Include lowered roofs without capturing the floor below.
      this.copyArea(start.x, start.y, x, y, base - 3, base + 16);
    } else if (mode === 'paste' && this.clipboardFloor) {
      this.pasteAt(x, y, (this.currentFloor - this.clipboardFloor) * 20);
    } else if (mode === 'template' && name) {
      this.applyTemplate(name, x, y);
    }
  }

  _relativeToFoundation(x, y, z = 0) {
    const foundation = this.foundation;
    return {
      x: (x | 0) - (foundation?.x | 0), y: (y | 0) - (foundation?.y | 0),
      z: (z | 0) - (foundation?.z | 0),
    };
  }

  place(x, y) {
    if (this.state !== HouseCustomState.Editing || this._commitPending) return;
    if (this.target) return this._placeTarget(x, y);
    if (!this.brush) return;
    const relative = this._relativeToFoundation(x, y);
    // ServUO adds GetLevelZ itself. Only AddRoof takes a floor-relative
    // offset, both delete commands use foundation-relative elevation.
    if (this.brushKind === 'stair') {
      if (this._send(buildHouseAddStair(this.brush, relative.x, relative.y)) && this.foundation && !this.enhanced) {
        this.sync(); // The server expands a stair multi into individual tiles.
      }
      return;
    }
    const z = this.planeZ;
    if (this.draftTiles.some(t => t.x === x && t.y === y && t.z === z && t.graphic === this.brush)) return;
    const packet = this.brushKind === 'roof'
      ? buildHouseAddRoof(this.brush, relative.x, relative.y, this.roofOffset)
      : buildHouseAddItem(this.brush, relative.x, relative.y);
    if (!this._send(packet)) return;
    this.draftTiles.push({ graphic: this.brush, kind: this.brushKind, x, y, z });
    this._draftChanged();
  }

  erase(graphic, x, y, z) {
    if (this.state === HouseCustomState.Idle) return;
    let index = -1;
    for (let i = this.draftTiles.length - 1; i >= 0; i--) {
      const t = this.draftTiles[i];
      if (t.x !== x || t.y !== y || (graphic && graphic !== t.graphic)) continue;
      if (!this.onCurrentFloor(t)) continue;
      if (index < 0 || t.z > this.draftTiles[index].z) index = i;
    }
    const tile = this.draftTiles[index];
    if (!tile && !graphic) {
      this._notify('No component here on this floor.', false);
      return;
    }
    const relative = this._relativeToFoundation(x, y, tile?.z ?? z);
    const remove = (tile?.kind ?? this.brushKind) === 'roof' ? buildHouseDeleteRoof : buildHouseDeleteItem;
    if (!this._send(remove(tile?.graphic ?? graphic, relative.x, relative.y, relative.z))) return;
    if (tile) {
      this.draftTiles.splice(index, 1);
      this._draftChanged();
    }
  }
}

export const houseCustomization = new HouseCustomizationManager();
