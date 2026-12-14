import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INCOMING_OPCODES, frameIncoming } from '../../packages/protocol/src/opcodes.js';
import { buildHandlers } from '../../apps/server/src/net/handlers.js';
import {
  buildBookPage, buildChatLeaveConf, buildChatMessage, buildGuildMenuRequest,
  buildLogoutRequest, buildNameRequest, buildPopupMenuChoice, buildPopupMenuRequest,
  buildProfileRequest, buildProfileUpdate, buildQuestMenuRequest, buildUseCombatAbility,
} from '../../apps/client/src/net/outgoing.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = path => read(`../../templates/ServUO/${path}.cs`)
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const servuo = source('Server/Network/PacketHandlers');
const handlers = read('../../apps/server/src/net/handlers.js');

// Several standard gameplay packets are registered by ServUO scripts.
// Read just those registrations, excluding RemoteAdmin and other protocols.
const scriptFiles = [
  'Items/Books/BaseBook', 'Items/Containers/Mahjong/MahjongPacketHandlers', 'Items/Functional/BulletinBoards',
  'Misc/HardwareInfo', 'Misc/ProtocolExtensions', 'Services/Chat/ChatSystem', 'Services/UltimaStore/UltimaStore',
];
const classic = new Map();
const modern = new Map();
function register(text) {
  const pattern = /\bRegister(6017)?\s*\(\s*(0x[\da-f]+)\s*,\s*(0x[\da-f]+|\d+)\s*,\s*(true|false)\s*,/gi;
  for (const [, newer, code, size, ingame] of text.matchAll(pattern)) {
    const entry = { size: Number(size), ingame: ingame === 'true' };
    if (!newer) classic.set(Number(code), entry);
    modern.set(Number(code), entry);
  }
}
register(servuo);
const coreCount = modern.size;
assert.ok(coreCount >= 70, 'ServUO packet registration table should be discoverable');
for (const path of scriptFiles) {
  const registrations = source(`Scripts/${path}`).match(/PacketHandlers\.Register(?:6017)?\s*\([^;]+;/g);
  assert.ok(registrations?.length, `missing gameplay registrations in ${path}`);
  register(registrations.join('\n'));
}
const dispatch = buildHandlers();
const implemented = Object.keys(dispatch).map(Number);
for (const opcode of implemented) {
  assert.ok(INCOMING_OPCODES[opcode], `server handler 0x${opcode.toString(16)} lacks framer metadata`);
}
for (const opcode of Object.keys(INCOMING_OPCODES)) {
  assert.equal(typeof dispatch[opcode], 'function', `opcode 0x${Number(opcode).toString(16)} lacks a handler`);
}

for (const [mode, table] of [['classic', classic], ['6017+', modern]]) {
  const settings = { dropReqSize: table.get(0x08).size };
  const frames = [];
  for (const [op, expected] of table) {
    const label = `${mode} opcode 0x${op.toString(16)}`;
    const actual = INCOMING_OPCODES[op];
    assert.ok(actual, `${label} is missing`);
    assert.equal(actual.ingame, expected.ingame, `${label} game stage`);
    if (mode !== 'classic' || op !== 8) assert.equal(actual.size, expected.size, `${label} size`);
    const packet = Buffer.alloc(expected.size || 11, 0x73);
    packet[0] = op;
    if (!expected.size) packet.writeUInt16BE(packet.length, 1);
    assert.equal(frameIncoming(packet.subarray(0, -1), settings).consumed, 0, `${label} truncated`);
    frames.push(packet);
  }
  const bytes = Buffer.concat(frames);
  const result = frameIncoming(bytes, settings);
  assert.equal(result.consumed, bytes.length, `${mode} trailing bytes`);
  assert.deepEqual(result.packets.map(p => Buffer.from(p)), frames, `${mode} frame boundaries`);
}

// Direction and field ordering matter even when the size table agrees.
// Independent examples based on ClassicUO Network/OutgoingPackets.cs.
const serial = 0x01020304;
for (const [actual, hex] of [
  [buildPopupMenuRequest(serial), 'bf0009001301020304'],
  [buildPopupMenuChoice(serial, 7), 'bf000b0015010203040007'],
  [buildNameRequest(serial), '98000701020304'],
  [buildProfileRequest(serial), 'b800080001020304'],
  [buildProfileUpdate(serial, 'Ą'), 'b8000e0101020304000100010104'],
  [buildBookPage(serial, 2, ['Ą']), '66001001020304000100020001c48400'],
  [buildChatLeaveConf(), 'b30009454e55000043'],
  [buildChatMessage('Ą'), 'b3000d454e5500006101040000'],
  [buildGuildMenuRequest(serial), 'd7000a0102030400280a'],
  [buildQuestMenuRequest(serial), 'd7000a01020304003200'],
  [buildUseCombatAbility(7, serial), 'd7000f01020304001900000000070a'],
  [buildLogoutRequest(), 'd100'],
]) assert.equal(Buffer.from(actual).toString('hex'), hex);

// Keep the standard 0xBF handler independent of negotiated extensions.
assert.match(handlers, /0xBF:\s*handleExtendedCommand/);
assert.doesNotMatch(handlers, /^\s*0xF1:\s*handleNodeUO/gm);

const ignored = Object.values(dispatch).filter(fn => fn.name === 'handleNoOp').length;
console.log(`[audit:protocol-differential] ok core=${coreCount} script=${modern.size-coreCount} classic=${classic.size} modern=${modern.size} handlers=${implemented.length} handleNoOp=${ignored}`);
