import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from '../../apps/server/node_modules/ws/wrapper.mjs';
import { UOHuffmanStreamDecoder } from '../../apps/server/node_modules/@uo/protocol/src/index.js';
import { NetClient } from '../../apps/client/src/net/net-client.js';
import { frameServerStream } from '../../apps/client/src/net/incoming-table.js';
import {
  decodeMovementRej,
  decodeTargetCursor,
  decodeBuyList,
  decodeContainerContents,
  decodeContainerContentUpdate,
  decodeMobileUpdate,
  decodeLoginConfirm,
  decodeSkills,
  decodeCharacterList,
  decodePlayServerAck,
} from '../../apps/client/src/net/incoming.js';
import {
  buildTargetResponse,
  buildCastSpellModern,
  buildAttackReq,
  buildWarMode,
  buildUnicodeSpeech,
  buildSkillsRequest,
  buildBuyRequest,
  buildAccountLogin,
  buildCreateCharacter,
  buildGameLogin,
  buildLoginSeed,
  buildLoginSeedOld,
  buildMovementReq,
  buildPing,
  buildPlayCharacter,
  buildPlayServer,
  buildStatusRequest,
} from '../../apps/client/src/net/outgoing.js';

globalThis.WebSocket = WebSocket;

export async function waitFor(check, label, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    const value = check();
    if (value) return value;
    await sleep(10);
  } while (Date.now() < end);
  throw new Error(`Timed out waiting for ${label}`);
}

const observed = new Set([
  0x1b, 0x55, 0x82, 0x85, 0x8c, 0xa8, 0xa9, 0x11, 0x21, 0x22, 0x73, 0x20, 0x78, 0x25, 0x3c, 0x74, 0x6e, 0x72,
  0x3a, 0x0b, 0x6c,
]);
export class Participant {
  constructor(identity, timing) {
    this.identity = identity;
    this.timing = timing;
    this.received = new Map();
    this.nextSequence = 0;
    this.worldAcks = 0;
    this.worldDeltas = 0;
    this.rejected = 0;
    this.delivery = new Map();
  }
  receive(packet) {
    const opcode = packet[0];
    if (!observed.has(opcode)) return;
    if (opcode === 0x0b) {
      const damage = new DataView(packet.buffer, packet.byteOffset);
      if (damage.getUint32(1) === this.spellTarget && damage.getUint16(5) > 0)
        this.spellDamage = { at: performance.now(), amount: damage.getUint16(5) };
      return;
    }
    if (opcode === 0x25) {
      const row = decodeContainerContentUpdate(packet);
      this.delivery.set(row.itemId, row);
      return;
    }
    if (opcode === 0x6e) {
      const animation = new DataView(packet.buffer, packet.byteOffset);
      if (animation.getUint32(1) !== this.identity.serial || animation.getUint16(5) !== 0x09) return;
    }
    if (opcode === 0x78 && new DataView(packet.buffer, packet.byteOffset).getUint16(7) !== 197) return;
    if (opcode === 0x82 || opcode === 0x85) this.error = new Error(`login refused: ${packet[1]}`);
    // NetClient reuses its receive buffer. Timestamp before polling to measure real RTT.
    this.received.set(opcode, { packet: Uint8Array.from(packet), at: performance.now() });
  }
  take(...codes) {
    return waitFor(
      () => {
        if (this.error) throw this.error;
        for (const opcode of codes) {
          const response = this.received.get(opcode);
          if (response) {
            this.received.delete(opcode);
            return response;
          }
        }
      },
      this.identity.transport + ' ' + codes.map((id) => '0x' + id.toString(16)).join('/'),
    );
  }
  async openTcp(port, game = false) {
    const socket = net.connect({ host: '127.0.0.1', port });
    this.socket = socket;
    socket.setNoDelay(true);
    const decoder = game && new UOHuffmanStreamDecoder();
    let pending = Buffer.alloc(0);
    socket.on('error', (error) => {
      if (socket === this.socket) this.error = error;
    });
    socket.on('data', (chunk) => {
      try {
        pending = Buffer.concat([pending, decoder ? decoder.push(chunk) : chunk]);
        const { packets, warnings, consumed } = frameServerStream(pending);
        assert.equal(warnings.length, 0, warnings[0]);
        for (const packet of packets) this.receive(packet);
        pending = pending.subarray(consumed);
      } catch (error) {
        this.error = error;
      }
    });
    this.send = (packet) => socket.write(packet);
    await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  }
  async openWeb(port, enhanced) {
    const client = (this.client = new NetClient());
    for (const opcode of observed) client.on(opcode, (packet) => this.receive(packet));
    client.setNodeUOJsonHandler((message) => {
      const hit = message.payload;
      if (
        message.feature === 'combat.timeline' &&
        hit?.event === 'damage' &&
        hit.target === this.spellTarget &&
        hit.source === this.identity.serial &&
        hit.amount > 0
      )
        this.spellDamage = { at: performance.now(), amount: hit.amount };
      if (!['world.components', 'world.delta', 'world.progressive-snapshot'].includes(message.feature))
        return true;
      const { baseline, sequence = message.seq } = message.payload ?? {};
      if (!sequence || !baseline) return true;
      if (
        client.sendNodeUOMessage({
          kind: 'ack',
          feature: message.feature,
          ack: sequence,
          payload: { baseline },
        })
      ) {
        this.worldAcks++;
        if (message.kind === 'delta') this.worldDeltas++;
      }
      return true;
    });
    await client.connect(`ws://127.0.0.1:${port}/game`, { bridge: !enhanced });
    client.setServerHuffman(true);
    this.send = (packet) => client.send(packet);
  }
  async enter({ port, tcpPort }, reconnect) {
    const { transport, username, password, name } = this.identity;
    const start = performance.now();
    const tcp = transport === 'tcp',
      enhanced = transport === 'nodeuo';
    if (tcp) await this.openTcp(tcpPort);
    else await this.openWeb(port, enhanced);
    this.send(buildLoginSeed());
    this.send(buildAccountLogin(username, password));
    await this.take(0xa8);
    this.send(buildPlayServer(0));
    const { authKey } = decodePlayServerAck((await this.take(0x8c)).packet);
    if (tcp) {
      this.socket.destroy();
      await this.openTcp(tcpPort, true);
      this.send(buildLoginSeedOld(authKey));
    }
    this.send(buildGameLogin(authKey, username, tcp ? '' : password));
    const roster = decodeCharacterList((await this.take(0xa9)).packet);
    if (reconnect) assert.equal(roster.characters[0].name, name);
    this.send(reconnect ? buildPlayCharacter(name, 0) : buildCreateCharacter({ slot: 0, name }));
    const { packet } = await this.take(0x1b);
    this.spawn = decodeLoginConfirm(packet);
    this.identity.home ??= { x: this.spawn.x, y: this.spawn.y };
    this.x = this.spawn.x;
    this.facing = this.spawn.direction & 7;
    const serial = this.spawn.serial;
    if (reconnect) assert.equal(serial, this.identity.serial);
    else this.identity.serial = serial;
    const { at } = await this.take(0x55);
    this.timing[reconnect ? 'reconnect' : 'create'].push(at - start);
    if (enhanced)
      await waitFor(
        () => this.client.nodeUONegotiated && this.client.nodeUOJsonTransport,
        'NodeUO handshake',
      );
    else assert.ok(!this.client?.nodeUONegotiated);
  }
  async ping() {
    this.send(buildPing(191));
    const response = await this.take(0x73);
    assert.equal(response.packet[1], 191);
  }
  async step(i) {
    const seq = this.nextSequence;
    this.nextSequence = seq === 255 ? 1 : seq + 1;
    const start = performance.now();
    this.send(buildPing(seq));
    // Keep an identical two-tile patrol after a relog skips a turn.
    const outward = (this.identity.home.x & 7) === 7 ? 6 : 2;
    const direction = this.x === this.identity.home.x ? outward : outward === 2 ? 6 : 2;
    this.send(buildMovementReq(direction, seq));
    const ping = await this.take(0x73);
    assert.equal(ping.packet[1], seq);
    this.timing.ping.push(ping.at - start);
    const move = await this.take(0x21, 0x22);
    assert.equal(move.packet[1], seq);
    if (move.packet[0] === 0x21) {
      this.rejected++;
      const correction = decodeMovementRej(move.packet);
      if (this.rejected === 1)
        console.error('First movement rejection', {
          round: i,
          transport: this.identity.transport,
          direction,
          correction,
        });
      this.x = correction.x;
      this.facing = correction.direction & 7;
    } else {
      this.timing.move.push(move.at - start);
      if (direction === this.facing) this.x += direction === 2 ? 1 : -1;
      this.facing = direction;
    }
    if (i % 4 === 0) {
      this.received.delete(0x11);
      const statusStart = performance.now();
      this.send(buildStatusRequest(this.identity.serial));
      const status = await this.take(0x11);
      assert.equal(new DataView(status.packet.buffer).getUint32(3), this.identity.serial);
      this.timing.status.push(status.at - statusStart);
      this.received.delete(0x3a);
      const skillsStart = performance.now();
      this.send(buildSkillsRequest(this.identity.serial));
      const skills = await this.take(0x3a);
      assert.equal(decodeSkills(skills.packet).skills.length, 58);
      this.timing.skills.push(skills.at - skillsStart);
    }
  }
  speak(text) {
    this.send(buildUnicodeSpeech(text));
  }
  async teleport({ x, y, z }) {
    this.received.delete(0x20);
    const start = performance.now();
    this.speak('[go ' + [x, y, z].join(' '));
    await waitFor(() => {
      const packet = this.received.get(0x20)?.packet;
      if (!packet) return false;
      const updated = decodeMobileUpdate(packet);
      return updated.serial === this.identity.serial && updated.x === x && updated.y === y && updated.z === z;
    }, 'verified teleport');
    return performance.now() - start;
  }
  async buy() {
    this.received.delete(0x3c);
    const start = performance.now();
    this.speak('vendor buy');
    const prices = decodeBuyList((await this.take(0x74)).packet);
    const stock = decodeContainerContents((await this.take(0x3c)).packet).items;
    assert.equal(stock.length, prices.items.length);
    const index = prices.items.findIndex((item) => item.price > 0 && item.price <= 10);
    assert.ok(index >= 0, 'no affordable stock');
    const line = stock[index];
    this.delivery.clear();
    this.send(buildBuyRequest(prices.vendor, [{ serial: line.serial, amount: 1 }]));
    const received = await waitFor(() => this.delivery.get(line.itemId), 'purchased item', 5000);
    return { durationMs: performance.now() - start, serial: received.serial, itemId: line.itemId };
  }
  async magicArrow(serial) {
    this.received.delete(0x6c);
    const start = performance.now();
    this.send(buildCastSpellModern(5));
    const { packet } = await this.take(0x6c);
    const cursor = decodeTargetCursor(packet);
    assert.equal(cursor.cursorType, 0);
    this.spellDamage = undefined;
    this.spellTarget = serial;
    this.send(buildTargetResponse({ ...cursor, serial }));
    const hit = await waitFor(() => this.spellDamage, 'magic arrow damage on boss', 5000);
    this.spellTarget = undefined;
    return { durationMs: hit.at - start, damage: hit.amount };
  }
  async swing(serial) {
    this.send(buildWarMode(true));
    assert.equal((await this.take(0x72)).packet[1], 1);
    this.received.delete(0x6e);
    const start = performance.now();
    this.send(buildAttackReq(serial));
    const { at } = await this.take(0x6e);
    this.send(buildWarMode(false));
    assert.equal((await this.take(0x72)).packet[1], 0);
    return at - start;
  }
  async close() {
    this.socket?.destroy();
    const ws = this.client?.ws;
    this.client?.close();
    if (ws) await waitFor(() => ws.readyState === 3, 'WS disconnect', 5000);
  }
}
