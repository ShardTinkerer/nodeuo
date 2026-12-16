import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { NetState } from '../../apps/server/src/net/net-state.js';
import {
  createNodeUOMessage,
  NODEUO_JSON_SUBPROTOCOL,
  NodeUODelivery,
} from '../../apps/server/node_modules/@uo/nodeuo-protocol/src/index.js';

// Deterministic transport pressure. Real framing and queue code, with a
// controllable socket and scheduler to count individual flush callbacks.
function create(enhanced = false) {
  const timers = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1,
    bufferedAmount: 0,
    send: (data) => packets.push(data),
  });
  const packets = [];
  const state = new NetState(ws, {
    id: 1,
    config: {},
    world: { mobiles: new Map() },
    nodeUOTransportVersion: enhanced ? NODEUO_JSON_SUBPROTOCOL : '',
    scheduler: {
      once(name, ms, fn) {
        timers.push(fn);
        return { cancel() {} };
      },
    },
  });
  if (enhanced) {
    state.nodeUOProtocol = { major: 2, minor: 0, json: true };
    state.nodeUOFeatures.set('flow.qos', 1);
  }
  return { state, ws, packets, timers };
}
function move(id, seq) {
  const p = new Uint8Array(17);
  p[0] = 0x77;
  new DataView(p.buffer).setUint32(1, id);
  p[6] = seq;
  return p;
}
function removalTime() {
  const { state, ws, timers, packets } = create();
  for (let id = 1; id <= 4096; id++) state.sendEntityDelta(id, 1, move(id, 1));
  packets.length = 0;
  ws.bufferedAmount = state.backpressureLimits.soft + 1;
  for (let id = 1; id <= 512; id++) state.sendEntityDelta(id, 1, move(id, 2));
  const start = performance.now();
  for (let id = 1; id <= 512; id++) state.sendRemove(id);
  const elapsed = performance.now() - start;
  assert.equal(packets.length, 512);
  ws.bufferedAmount = 0;
  while (timers.length) timers.shift()();
  return { ms: +elapsed.toFixed(2), staleWrites: packets.length - 512 };
}
function reliable() {
  const { state, timers, packets } = create(true);
  let hold = true;
  state.nodeUOBandwidth.admit = () => (hold ? 'defer' : 'allow');
  for (let i = 1; i <= 2048; i++)
    state.sendNodeUOMessage(
      createNodeUOMessage({
        feature: 'flow.qos',
        seq: i,
        delivery: NodeUODelivery.Reliable,
        payload: { order: i },
      }),
    );
  assert.equal(packets.length, 0);
  let max = 0,
    turns = 0;
  hold = false;
  while (timers.length && turns < 512) {
    const before = packets.length;
    timers.shift()();
    turns++;
    max = Math.max(max, packets.length - before);
  }
  assert.equal(packets.length, 2048);
  for (const [index, text] of packets.entries()) assert.equal(JSON.parse(text).payload.order, index + 1);
  return { peakFramesPerTurn: max, turns };
}
const results = Array.from({ length: 5 }, removalTime);
const report = {
  removalMedianMs: results.map((r) => r.ms).sort((a, b) => a - b)[2],
  staleWrites: results.map((r) => r.staleWrites),
  ...reliable(),
};
console.log(report);
if (!process.argv.includes('--measure-only')) {
  assert.ok(report.staleWrites.every((n) => n === 0));
  assert.ok(report.peakFramesPerTurn <= 128);
}
