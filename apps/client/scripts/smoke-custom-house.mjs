import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { PacketWriter } from '@uo/protocol';
import { decodeCustomHouse } from '../src/net/incoming.js';
import { net } from '../src/net/net-client.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { bus } from '../src/core/event-bus.js';
import { houseManager } from '../src/managers/house-manager.js';
import { HouseCustomState, houseCustomization as editor } from '../src/managers/house-customization-manager.js';
import { GameWorldPicker } from '../src/scenes/game-world-picker.js';

function plane(mode, zPlane, raw) {
  const compressed = new Uint8Array(deflateSync(raw));
  return { mode, zPlane, raw, compressed };
}

function packetFor(planes, tileCount) {
  const length = 18 + planes.reduce((sum, value) => sum + 4 + value.compressed.length, 0);
  const writer = new PacketWriter(length);
  writer.writeU8(0xD8);
  writer.writeU16(length);
  writer.writeU8(3);
  writer.writeU8(1);
  writer.writeU32(0x40000123);
  writer.writeU32(7);
  writer.writeU16(tileCount);
  writer.writeU16(length - 17);
  writer.writeU8(planes.length);
  for (const value of planes) {
    writer.writeU8(((value.mode & 0x0F) << 4) | (value.zPlane & 0x0F));
    writer.writeU8(value.raw.length & 0xFF);
    writer.writeU8(value.compressed.length & 0xFF);
    writer.writeU8(((value.raw.length >> 4) & 0xF0) | ((value.compressed.length >> 8) & 0x0F));
    writer.writeBytes(value.compressed);
  }
  return writer.bytes();
}

const explicit = new Uint8Array([0x31, 0xF4, 0xFF, 0x02, 0x07]);
const sparse = new Uint8Array([0x06, 0xA5, 0x03, 0xFE]);
const dense = new Uint8Array([0x00, 0x00, 0x17, 0xB2]);
const decoded = await decodeCustomHouse(packetFor([
  plane(0, 9, explicit),
  plane(1, 2, sparse),
  plane(2, 1, dense),
], 3), { bounds: { minX: -1, minY: -1, maxY: 1 } });

assert.equal(decoded.serial, 0x40000123);
assert.equal(decoded.revision, 7);
assert.deepEqual(decoded.tiles, [
  { graphic: 0x31F4, x: -1, y: 2, z: 7 },
  { graphic: 0x06A5, x: 3, y: -2, z: 27 },
  { graphic: 0x17B2, x: 0, y: 1, z: 7 },
]);

await assert.rejects(
  () => decodeCustomHouse(packetFor([plane(2, 1, dense)], 1)),
  /requires foundation bounds/,
);

// The web editor sends native 0xD7 commands on either transport. Use an
// elevated foundation and negative coordinates to catch mixed reference planes.
const serial = 0x40000123;
world.player = { serial: 0x01020304, z: 12 };
Object.assign(world.ensureItem(serial), { x: 100, y: 200, z: 5, multiId: 5100 });
assets.multis = { multis: { 5100: [{ x: -3, y: -3 }, { x: 3, y: 3 }] } };
assets.housedata = { roofs: [{ styles: [{ pieces: [0x2c32] }] }] };
const sent = [], requests = [];
net.send = bytes => { sent.push(Buffer.from(bytes)); return true; };
net.supportsNodeUO = () => false;
net.sendNodeUORequest = async options => {
  requests.push(options);
  return { ok: true, houseSerial: serial, history: { canUndo: true, maxFloors: 4 } };
};
houseManager.install();
editor.install();
bus.emit('house:custom-start', { serial });
editor.beginEdit(serial);
assert.deepEqual(sent.map(p => p.toString('hex')), ['bf0009001e40000123']);
editor.goToFloor(4);
assert.equal(editor.currentFloor, 1, 'small foundation has only three floors');
editor.goToFloor(2);
assert.equal(sent.at(-1).toString('hex'), 'd7000f01020304001200000000020a');

const camera = { cx: 12, cy: 100, zoom: 1.25, viewX: 16, viewY: 28, viewW: 810, viewH: 700 };
const picker = new GameWorldPicker({ world, camera, assets: { landAt: () => ({ z: -7 }) } });
const screen = picker.worldScreenPoint(98, 201, 32);
assert.deepEqual(picker.pickTile(screen.x, screen.y, editor.planeZ), { x: 98, y: 201, z: 32 });
assert.equal(picker.pickTile(screen.x, screen.y).z, -7, 'ordinary targets still pick the terrain');
editor.setBrush(7, 'wall');
editor.setPreviewTile(98, 201, -7);
assert.equal(editor.previewZ, 32);
editor.place(98, 201, -7);
assert.equal(sent.at(-1).toString('hex'), 'd70019010203040006000000000700fffffffe00000000010a');
editor.setRoofOffset(-3);
editor.setBrush(0x2c32, 'roof');
editor.place(99, 202, -7);
assert.equal(editor.draftTiles.at(-1).z, 29);
assert.equal(sent.at(-1).toString('hex'), 'd7001e0102030400130000002c3200ffffffff000000000200fffffffd0a');
const tiles = [
  { graphic: 0x2c32, x: -1, y: 2, z: 24 },
  { graphic: 7, x: -1, y: 2, z: 47 },
];
let shown;
bus.on('house:draft-changed', info => { shown = info.tiles; });
bus.emit('house:design', { serial, tiles });
editor.toggleSoloFloor();
assert.deepEqual(shown.map(t => t.graphic), [0x2c32]);
assert.equal(editor.draftTiles.length, 2, 'solo view never deletes design data');
editor.setBrush(7, 'wall');
editor.toggleEraser();
editor.erase(0, 99, 202, -7);
assert.equal(sent.at(-1).toString('hex'), 'd7001e0102030400140000002c3200ffffffff000000000200000000180a');
assert.equal(editor.draftTiles[0].graphic, 7, 'eraser does not delete the floor above');
const count = sent.length;
editor.erase(0, 99, 202, -7);
assert.equal(editor.undo(), false);
assert.equal(sent.length, count, 'never send wildcard erases or use restore as unsupported undo');
editor.setBrush(1849, 'item');
editor.place(98, 201, 0);
assert.equal(sent.at(-1)[8], 6);
editor.setBrush(7600, 'stair', 1849);
editor.place(96, 201, 0);
assert.deepEqual(sent.slice(-2).map(p => p[8]), [0x0d, 0x0e]);
editor.commit();
assert.equal(editor.state, HouseCustomState.Editing, 'ServUO can ask to confirm the price');
bus.emit('house:custom-end', { serial: serial + 1 });
assert.equal(editor.targetSerial, serial);
bus.emit('house:custom-end', { serial });
assert.equal(editor.state, HouseCustomState.Idle);
assert.equal(sent.at(-1).toString('hex'), 'bf0009001e40000123');
assert.equal(requests.length, 0);

net.supportsNodeUO = feature => feature === 'housing.tools';
editor.beginEdit(serial);
assert.equal(editor.brush, 0);
editor.validate();
await Promise.resolve();
assert.equal(editor.maxFloors, 4);
editor.toggleTarget('copy');
editor.place(90, 190);
editor.place(91, 192);
await Promise.resolve();
assert.deepEqual(requests.at(-1).payload.data,
  { houseSerial: serial, x1: 90, y1: 190, x2: 91, y2: 192, zMin: 9, zMax: 28 });
editor.goToFloor(4);
editor.toggleTarget('paste');
editor.place(93, 195);
await Promise.resolve();
assert.deepEqual(requests.at(-1).payload.data,
  { houseSerial: serial, x: 93, y: 195, zOffset: 60, replace: false });
assert.deepEqual(requests.map(r => r.payload.eventKind), [4, 5, 6]);
editor.commit();
assert.equal(editor.commitPending, true);
bus.emit('nodeuo:house-tools', { payload: { operation: 'commit', ok: false, houseSerial: serial } });
assert.equal(editor.commitPending, false);
assert.equal(editor.state, HouseCustomState.Editing);
editor.undo();
editor.exit();
editor.beginEdit(serial);
await Promise.resolve();
assert.equal(editor.toolState.history, null, 'ignore late replies to the previous edit session');
assert.equal(editor.clipboardFloor, null);
editor.exit();
console.log('custom-house packets, targeting and tool sessions: ok');
