import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createConnection } from 'node:net';
import { once } from 'node:events';
import { readFile, rm } from 'node:fs/promises';
import { LabSupervisor } from '../../apps/server/src/lab/supervisor.js';
import WebSocket from '../../apps/server/node_modules/ws/wrapper.mjs';
import { NetClient } from '../../apps/client/src/net/net-client.js';
import {
  decodePlayServerAck,
  decodeOpenGump,
  decodeCompressedGump,
  decodeContainerContentUpdate,
  decodePersonalLight,
  decodeTargetCursor,
  decodeWeather,
} from '../../apps/client/src/net/incoming.js';
import {
  buildAccountLogin,
  buildCreateCharacter,
  buildGameLogin,
  buildLoginSeed,
  buildPlayCharacter,
  buildPlayServer,
  buildUnicodeSpeech,
  buildUseReq,
  buildGumpResponse,
  buildTargetResponse,
} from '../../apps/client/src/net/outgoing.js';

globalThis.WebSocket = WebSocket;
const lab = new LabSupervisor({
  scriptsDir: 'apps/scripts/src',
  saveDir: path.join('artifacts', randomUUID()),
});
async function control(action, params) {
  lab.run(action, params);
  await lab.task;
  assert.equal(lab.error, '');
  console.log(action, lab.phase, lab.info?.scripts, lab.info?.items, lab.info?.houses);
  if (lab.info?.scriptErrors?.length) console.log(lab.info.scriptErrors);
  if (lab.info) assert.equal(lab.info.failed, 0);
}
let current;
async function checkClassicRelay({ username, password }, create = true, name = 'Kellen', onReady) {
  const socket = createConnection({ host: '127.0.0.1', port: lab.ports.tcp });
  socket.setTimeout(8000, () => socket.destroy(Error('TCP shard selection timed out.')));
  const read = async (n) => {
    const chunks = [];
    let bytes = 0;
    while (bytes < n) {
      if (socket.readableEnded || socket.destroyed) throw Error('TCP relay closed early.');
      const [data] = await once(socket, 'data');
      chunks.push(data);
      bytes += data.length;
    }
    return Buffer.concat(chunks);
  };
  try {
    await once(socket, 'connect');
    const list = read(46);
    socket.write(Buffer.concat([buildLoginSeed(), buildAccountLogin(username, password)]));
    const servers = await list;
    assert.equal(servers[0], 0xa8);
    assert.equal(servers.readUInt16BE(4), 1);
    const relay = read(11);
    socket.write(buildPlayServer(0));
    const packet = await relay;
    assert.equal(packet[0], 0x8c);
    const address = decodePlayServerAck(packet);
    assert.equal(address.port, lab.ports.tcp);
    assert.equal(address.ip, '127.0.0.1');
    socket.destroy();
    const game = createConnection({ host: address.ip, port: address.port });
    const client = new NetClient();
    const seen = new Map();
    for (const id of [0xa9, 0x1b, 0x55, 0x82]) client.on(id, (p) => seen.set(id, p.slice()));
    game.on('data', (chunk) => client._onMessage(chunk));
    const wait = async (id) => {
      for (let i = 0; i < 250 && !seen.has(id) && !game.destroyed && !seen.has(0x82); i++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      assert(seen.has(id), 'Missing TCP packet ' + id.toString(16) + ', received ' + [...seen.keys()]);
    };
    try {
      await once(game, 'connect');
      const login = buildGameLogin(address.authKey, username, password);
      const seed = Buffer.alloc(4);
      seed.writeUInt32BE(address.authKey >>> 0);
      game.write(seed.subarray(0, 2));
      game.write(Buffer.concat([seed.subarray(2), login]));
      await wait(0xa9);
      game.write(
        create ? buildCreateCharacter({ slot: 0, name }) : buildPlayCharacter(name, 0),
      );
      await wait(0x55);
      assert(seen.has(0x1b));
      console.log('Classic TCP relay, character list and login OK');
      if(onReady)await onReady(client, game);
      return Buffer.from(seen.get(0x1b)).readUInt32BE(1);
    } finally {
      game.destroy();
    }
  } finally {
    socket.destroy();
  }
}
// No feature negotiation. Start a live encounter through the stock gump
// and match the cast and despawn to the creature we actually received.
async function checkClassicHunt(client, game) {
  const gumps = [], casters = new Set(), removed = new Set();
  let mage;
  for (const id of [0xb0, 0xdd]) client.on(id, (p) => gumps.push(p.slice()));
  client.on(0x78, (p) => {
    const packet = Buffer.from(p);
    if (packet.readUInt16BE(7) === 140) mage = packet.readUInt32BE(3);
  });
  client.on(0x6e, (p) => {
    const packet = Buffer.from(p);
    if (packet.readUInt16BE(5) === 12) casters.add(packet.readUInt32BE(1));
  });
  client.on(0x1d, (p) => removed.add(Buffer.from(p).readUInt32BE(1)));
  async function until(fn, label) {
    for (let i=0; i<160; i++) {
      const result = await fn();
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    throw Error('Missing ' + label + ' in classic Hunt');
  }
  async function open(packet) {
    gumps.length = 0;
    game.write(packet);
    return until(async () => {
      while (gumps.length) {
        const p = gumps.shift();
        const doc = await (p[0] === 0xb0 ? decodeOpenGump : decodeCompressedGump)(p);
        if (doc.gumpSerial === 0x474d4c42) return doc;
      }
    }, 'gump');
  }
  const main = await open(buildUnicodeSpeech('[gmland'));
  const trials = await open(workbenchReply(main, 'Challenges'));
  const menu = await open(workbenchReply(trials, 'Hunt · live AI'));
  game.write(workbenchReply(menu, 'Mage · casting'));
  try {
    await until(() => mage, 'orcish mage');
    await until(() => casters.has(mage), 'cast animation');
  } finally {
    game.write(buildUnicodeSpeech('[gmland hunt stop'));
  }
  await until(() => removed.has(mage), 'despawn');
  console.log('Classic Hunt over TCP: stock menu, spawn, cast and despawn OK');
}

// A TCP character plays through the watch without accepting any NodeUO features.
async function checkClassicWatch(client, game) {
  const lamps = new Map(),
    gumps = [];
  client.on(0xf3, (bytes) => {
    const packet = Buffer.from(bytes);
    const art = packet.readUInt16BE(8);
    if (art === 0xb21 || art === 0xb20) {
      const xy = packet.readUInt16BE(15) + ',' + packet.readUInt16BE(17);
      lamps.set(xy, { art, serial: packet.readUInt32BE(4) });
    }
  });
  for (const id of [0xb0, 0xdd]) client.on(id, (p) => gumps.push(p.slice()));
  async function response(request) {
    gumps.length = 0;
    game.write(request);
    for (let i = 0; i < 180; i++) {
      while (gumps.length) {
        const p = gumps.shift();
        const doc = await (p[0] === 0xb0 ? decodeOpenGump : decodeCompressedGump)(p);
        if (doc.gumpSerial === 0x57415443) return doc;
      }
      await new Promise((resolve) => setTimeout(resolve, 35));
    }
    throw Error('Missing Lantern Watch gump over TCP');
  }
  const speech = (text) => game.write(buildUnicodeSpeech(text));
  speech('[gmland watch');
  try {
    const menu = await response(buildUnicodeSpeech('[watch'));
    assert(menu.textLines.includes('Light North post'), menu.textLines.join(' | '));
    for (const [x, y, px, py] of [
      [1480, 1764, 1481, 1764],
      [1480, 1770, 1481, 1769],
      [1484, 1770, 1483, 1769],
    ]) {
      const key = x + ',' + y;
      assert.equal(lamps.get(key)?.art, 0xb21);
      speech('[go ' + px + ' ' + py + ' -2');
      const reply = await response(buildUseReq(lamps.get(key).serial));
      assert.equal(lamps.get(key)?.art, 0xb20, reply.textLines.join(' | '));
    }
    let claim;
    for (let i = 0; i < 26; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      claim = await response(buildUnicodeSpeech('[watch'));
      if (claim.textLines.includes('Collect 35 gold')) break;
    }
    assert(claim.textLines.includes('Collect 35 gold'), claim.textLines.join(' | '));
    const buttonId = Number(claim.layout.match(/4005 4007 1 0 (\d+)/)[1]);
    const paid = await response(buildGumpResponse({ ...claim, buttonId }));
    assert(paid.textLines.includes('You received 35 gold.'), paid.textLines.join(' | '));
    assert(!paid.textLines.includes('Collect 35 gold'));
    console.log('Lantern Watch over native TCP: three double-clicks, lamp packets, arrival and payment OK');
  } finally {
    await lab.request('direction', { op: 'stop' });
    speech('[gmland gate');
  }
}
// Native TCP only. Read the changing button IDs from the visible score
// and check the sound, effect and backpack packets sent by the shard.
async function checkClassicAurora(client, game) {
  const tones = [1181, 1186, 1190], hues = [0x48d, 0x48e, 0x489];
  const voices = ['Tide', 'Star', 'Dawn'];
  const motif317 = [2, 1, 0, 2, 0];
  const crystals = new Map(), gumps = [], sounds = [], flashes = [], shards = [];
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  client.on(0xf3, bytes => {
    const p = Buffer.from(bytes);
    if (p.readUInt16BE(8) !== 0x2fe6) return;
    const xy = p.readUInt16BE(15) + ',' + p.readUInt16BE(17);
    crystals.set(xy, p.readUInt32BE(4));
  });
  client.on(0x54, bytes => {
    const id = Buffer.from(bytes).readUInt16BE(2);
    if (tones.includes(id)) sounds.push(id);
  });
  client.on(0xc0, bytes => {
    const p = Buffer.from(bytes);
    if (p.readUInt16BE(10) === 0x375a && hues.includes(p.readUInt32BE(28))) flashes.push(p.readUInt32BE(28));
  });
  client.on(0x25, bytes => {
    const item = decodeContainerContentUpdate(bytes);
    if (item.itemId === 0x1f19) shards.push(item);
  });
  for (const id of [0xb0, 0xdd]) client.on(id, p => gumps.push(p.slice()));
  async function response(packet) {
    gumps.length = 0;
    game.write(packet);
    for (let i = 0; i < 180 && !game.destroyed; i++) {
      while (gumps.length) {
        const p = gumps.shift();
        const doc = await (p[0] === 0xb0 ? decodeOpenGump : decodeCompressedGump)(p);
        if (doc.gumpSerial === 0x534b5953) return doc;
      }
      await wait(35);
    }
    throw Error('Missing Northern Lights gump over TCP');
  }
  const read = () => response(buildUnicodeSpeech('[aurora'));
  let page;
  const has = (text) => assert(page.textLines.some(line => line.includes(text)), text + ': ' + page.textLines.join(' | '));
  function reply(label) {
    const buttons = page.layout.matchAll(/\{\s*button\s+\d+\s+\d+\s+4005 4007 1 0 (\d+)\s*\}\s*\{\s*croppedtext\s+(?:\d+\s+){5}(\d+)\s*\}/g);
    for (const [, id, index] of buttons) {
      if (page.textLines[+index] === label) return buildGumpResponse({ ...page, buttonId: +id });
    }
    throw Error('Missing Northern Lights action ' + label + ': ' + page.textLines.join(' | '));
  }
  assert(!client.nodeUONegotiated);
  game.write(buildUnicodeSpeech('[gmland aurora'));
  try {
    page = await read();
    has('Phrase 1 of 3');
    const serials = ['3992,179', '3994,177', '3996,179'].map(xy => crystals.get(xy));
    assert(serials.every(Boolean) && new Set(serials).size === 3, 'Missing the three crystals on TCP');
    const played = [];
    for (let length = 3; length <= 5; length++) {
      has('Phrase ' + (length - 2) + ' of 3');
      if (page.textLines.includes('Show score')) page = await response(reply('Show score'));
      const score = motif317.slice(0, length);
      has(score.map(note => voices[note]).join('   ·   '));
      for (const [step, note] of score.entries()) {
        if (played.length) await wait(260);
        // The opening three notes are distinct. Double-click a different
        // physical crystal each phrase and use visible controls for the rest.
        if (step === length - 3) {
          game.write(buildUseReq(serials[note]));
          page = await read();
        } else page = await response(reply('Play ' + voices[note]));
        played.push(note);
        if (step + 1 < length) has('Notes played    ' + (step + 1) + ' / ' + length);
      }
    }
    has('Coda');
    assert.deepEqual(sounds, played.map(n => tones[n]));
    assert.deepEqual(flashes, played.map(n => hues[n]));
    const claim = reply('Collect shard');
    page = await response(claim);
    has('A shard of the northern lights is in your pack.');
    assert(!page.textLines.includes('Collect shard'));
    game.write(claim);
    page = await read();
    assert(!page.textLines.includes('Collect shard'));
    assert.equal(shards.length, 1);
    assert.equal(shards[0].amount, 1);
    assert.equal(shards[0].hue, hues[2]);
    assert(shards[0].parent > 0);
    assert(!client.nodeUONegotiated);
    console.log('Northern Lights over native TCP: motif 317, three phrases, 12 sounds and effects, one shard OK');
  } finally {
    await lab.request('direction', { op: 'stop' });
    game.write(buildUnicodeSpeech('[gmland gate'));
  }
}

// Exercise the actual UO layout, including the text entries a client sends
// back with each click. Resolve actions by visible caption, not list index.
function workbenchReply(gump, caption, edits = {}) {
  const controls = [...gump.layout.matchAll(/\{\s*(croppedtext|button|textentrylimited)\s+([^}]+)\}/g)];
  const textEntries = [];
  let label, buttonId;
  for (const [, type, args] of controls) {
    const values = args.trim().split(/\s+/).map(Number);
    if (type === 'croppedtext') label = gump.textLines[values[5]];
    if (type === 'button' && (caption instanceof RegExp ? caption.test(label) : caption === label)) {
      buttonId = values[6];
    }
    if (type === 'textentrylimited') {
      const [, , , , , id, index, limit] = values;
      const text = edits[id] ?? gump.textLines[index];
      assert(text.length <= limit, 'Field ' + id + ' is too long');
      textEntries.push({ id, text });
    }
  }
  assert(buttonId, 'Missing button ' + caption + ' in ' + gump.textLines.join(' | '));
  for (const id of Object.keys(edits)) assert(textEntries.some(entry => entry.id === +id), 'Missing field ' + id);
  return buildGumpResponse({ ...gump, buttonId, textEntries });
}

async function checkWorkbench({ c, receive, messages, next, player }) {
  const id = 0x474d4c42;
  let page;
  const show = async packet => { page = await receive(packet, id); };
  const open = (tab = '') => show(buildUnicodeSpeech(('[gmland ' + tab).trim()));
  const click = (label, edits) => show(workbenchReply(page, label, edits));
  const send = label => c.send(workbenchReply(page, label));
  const search = text => click('Search', { 1: text });
  const has = text => assert(page.textLines.includes(text), 'Missing ' + text + ' in ' + page.textLines.join(' | '));
  const poll = async () => {
    await lab.request('poll');
    return lab.info.players.find(m => m.serial === player.serial);
  };
  await open();
  has('GM Land   /   Travel');
  has('Bestiary Island');
  await click('Studios');
  await click('Protocol bench');
  has('Housing · standard gump');
  await click('Housing · standard gump');
  assert(!page.layout.includes('multipic'), 'Fallback must use the stock layout');
  await open('gallery');
  await click('View', {1:'0x375A', 2:'53'});
  has('Art & motion');
  await open('materials');
  has('Sandstone');
  await open('showcase');
  has('Stop');
  await click('Stop');
  await open('climates');
  send('Frost hollow');
  await open();
  assert.equal((await poll()).x, 5713);
  send('Moonwell');
  await open();
  await click('Field guide');
  has('Moonwell   ·   1 / 13');
  await click('Previous');
  has('Ember Vault   ·   13 / 13');
  await click('Next');
  has('Moonwell   ·   1 / 13');
  await open('guide lamps');
  has('Lantern Row   ·   7 / 13');
  const mira = lab.info.sample.find(m => m.kind === 'moonwell-guide');
  assert(mira);
  await show(buildUseReq(mira.serial));
  has('Moonwell   ·   1 / 13');
  await open('guide lamps');
  send('Visit district');
  const finn = lab.info.sample.find(m => m.kind === 'moonwell-lamplighter');
  assert(finn);
  await show(buildUseReq(finn.serial));
  has('Lantern Row   ·   7 / 13');
  send('Moonwell');
  await open();
  await click('Creatures');
  await click('Next');
  has('Previous');
  await click('Previous');
  await search('no-such-kind-found');
  has('No matches. Clear the search and try again.');
  await search('OgRe');
  await click('ogre');
  const baseline = lab.info.entities;
  messages.delete(0x6c);
  send('Point · 3');
  const cursor = decodeTargetCursor(await next(0x6c));
  assert.equal(cursor.cursorType, 1);
  c.send(buildTargetResponse({ ...cursor, x: player.x + 12, y: player.y + 12 }));
  await open('trials');
  await poll();
  assert.equal(lab.info.entities, baseline + 3);
  await click('Clear summoned waves');
  await poll();
  assert.equal(lab.info.entities, baseline + 3, 'Clearing requires confirmation');
  await click('Confirm clear waves');
  has('Waves removed.');
  await poll();
  assert.equal(lab.info.entities, baseline);

  await click('Character');
  await click('Rename', { 1: 'X' });
  assert.equal((await poll()).name, player.name, 'Invalid rename changed the character');
  await click('Rename', { 1: 'Marion' });
  has('Name updated.');
  assert.equal((await poll()).name, 'Marion');
  await click('Rename', { 1: player.name });
  assert.equal((await poll()).name, player.name);
  await click('Find a skill by name');
  await search('Magery');
  await click(/^26\s+Magery /);
  await click('Apply stats and refill vitals', { 2: '91', 3: '87', 4: '98', 6: '100' });
  has('Stats updated.');
  assert(page.textLines.some(t => t.startsWith('Magery   ·   100.0')));
  const edited = await poll();
  assert.deepEqual([edited.str, edited.dex, edited.int, edited.mana], [91, 87, 98, 98]);
  await click('Equipment');
  await search('dagger');
  messages.delete(0x25);
  await click('dagger');
  has('Added dagger');
  assert(decodeContainerContentUpdate(await next(0x25)).parent, 'Dagger must arrive in a container');

  await click('Weather');
  for (const [phase, level] of [['Sunrise', 12], ['Noon', 0], ['Sunset', 12]]) {
    messages.delete(0x4f);
    await click(phase);
    has('Climate updated.');
    assert.equal((await next(0x4f))[1], level);
  }
  messages.delete(0x4f);
  await click('Midnight');
  assert.equal((await next(0x4f))[1], 24);
  messages.delete(0x65);
  await click('Snow');
  has('Climate updated.');
  assert.deepEqual(decodeWeather(await next(0x65)), {kind:2, particles:26, temperature:-10});
  messages.delete(0x65);
  await click('Blizzard');
  assert.deepEqual(decodeWeather(await next(0x65)), {kind:2, particles:65, temperature:-10});
  await poll();
  assert.equal(lab.info.hour, 0);
  assert.equal(lab.info.weather, 2);
  await click('Lamps off');
  has('Lights updated.');
  await click('Lamps on');
  await click('Magic');
  await search('night sight');
  messages.delete(0x4e);
  send(/Night Sight/);
  assert.deepEqual(decodePersonalLight(await next(0x4e)), { serial: player.serial, level: 25 });

  await open('systems');
  has('Dreamwalking');

  const houses = lab.info.houses;
  await click('Housing');
  await search('0x64');
  await click(/0x64$/);
  send('Build on the reserved plot');
  await open('houses');
  assert.equal((await poll()).x, 5803);
  assert.equal(lab.info.houses, houses + 1);
  await click('Undo last');
  await poll();
  assert.equal(lab.info.houses, houses + 1, 'Undo requires confirmation');
  await click('Confirm undo');
  has('House removed.');
  await poll();
  assert.equal(lab.info.houses, houses);
  assert(!page.textLines.includes('Undo last'));
  send('Moonwell');
  await open('travel');
  assert.equal((await poll()).x, player.x);

  await click('Commands');
  await search('gmland');
  await click('[gmland');
  has('Arguments');
  await click('Run [gmland', { 1: 'weather' });
  has('Midnight');
  // Lower the role with the privileged page still open. A stale click must
  // return to Travel without applying a change or offering staff buttons.
  await lab.request('role', { serial: player.serial, role: 'Player' });
  await click('Noon');
  has('GM Land   /   Travel');
  has('Bestiary Island');
  has('Weather · GM');
  await poll();
  assert.equal(lab.info.hour, 0);
  await lab.request('role', { serial: player.serial, role: player.role });
  console.log('GM Land UO tabs, search, cursor, waves, housing, rename, equipment, weather, magic and roles OK');
}

async function enter(create = true) {
  const c = (current = new NetClient());
  const messages = new Map();
  for (const id of [0x1b, 0x25, 0x4e, 0x4f, 0x55, 0x65, 0x6c, 0x82, 0x85, 0x86, 0x8c, 0xa8, 0xa9, 0xb0, 0xdd])
    c.on(id, (p) => messages.set(id, p.slice()));
  async function next(id) {
    const until = Date.now() + 10000;
    while (!messages.has(id) && Date.now() < until) {
      assert(!messages.has(0x82), 'Login rejected');
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert(messages.has(id), 'Missing packet 0x' + id.toString(16));
    return messages.get(id);
  }
  // Verify 0x4f and 0x65 on the classic path. The browser test exercises
  // the negotiated timeline, where these packets are deliberately absent.
  await c.connect('ws://127.0.0.1:' + lab.ports.ws + '/game', { bridge: true });
  c.send(buildLoginSeed());
  c.send(buildAccountLogin('architect', lab.pass));
  await next(0xa8);
  c.send(buildPlayServer(0));
  const relay = decodePlayServerAck(await next(0x8c));
  c.send(buildGameLogin(relay.authKey, 'architect', lab.pass));
  await next(0xa9);
  c.send(create ? buildCreateCharacter({ slot: 0, name: 'Tamsin' }) : buildPlayCharacter('Tamsin', 0));
  await next(0x1b);
  await next(0x55);
  await lab.request('poll');
  const player = lab.info.players[0];
  assert(player && player.x === 5760 && player.y === 1152, 'Green Acres login');
  const receive = async (send, id) => {
    messages.delete(0xb0);
    messages.delete(0xdd);
    c.send(send);
    for (let i = 0; i < 120; i++) {
      for (const op of [0xb0, 0xdd]) {
        if (!messages.has(op)) continue;
        const info = await (op === 0xb0 ? decodeOpenGump : decodeCompressedGump)(messages.get(op));
        if (info.gumpSerial === id) return info;
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    throw Error('Missing standard UO gump ' + id.toString(16));
  };
  if (create) {
    const travel = await receive(buildUnicodeSpeech('[lab'), 0x474d4c42);
    assert(travel.textLines.includes('Academy'));
    const guide = await receive(buildUnicodeSpeech('[lab tour'), 0x474d4c42);
    assert(guide.textLines.includes('Dreamwalking'));
    const title = await receive(buildGumpResponse({ ...guide, buttonId: 103 }), 0x41535452);
    const scene = await receive(buildGumpResponse({ ...title, buttonId: 101 }), 0x41535452);
    assert(scene.textLines.some((t) => t.includes('Runes')));
    await checkWorkbench({ c, receive, next, messages, player });
  }
  return player.serial;
}
try {
  // Match pnpm --filter @uo/server dev, including its working directory.
  const repo = process.cwd();
  try {
    process.chdir(path.join(repo, 'apps/server'));
    await control('start');
  } finally {
    process.chdir(repo);
  }
  assert(lab.info.houses >= 5);
  assert(lab.info.sample.some((m) => m.kind === 'blacksmith'));
  const serial = await enter();
  const base = 'http://127.0.0.1:' + lab.ports.admin;
  const post = (route, data, cookie = '') =>
    fetch(base + route, {
      method: cookie ? 'PUT' : 'POST',
      headers: { origin: base, 'content-type': 'application/json', cookie },
      body: JSON.stringify(data),
    });
  const login = await post('/api/auth/login', { username: 'architect', password: lab.pass });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert(cookie.startsWith('uo_lab_admin='));
  const guest = await lab.request('invite', { name: 'Visitor' });
  assert.equal(guest.username, 'lab_visitor');
  await assert.rejects(lab.request('invite', { name: 'visitor' }), /already in use/);
  await assert.rejects(lab.request('invite', { name: 'Invalid.Name' }), /letters/);
  assert.equal((await post('/api/auth/login', guest)).status, 401);
  const guestSerial = await checkClassicRelay(guest);
  const staffLogin = () => lab.launch(
    { token: 'gm-test', source: 'account', account: 'Leader', freshUntil: Date.now() + 60_000 },
    () => 'GM', 'classic',
  );
  const staffPass = await staffLogin();
  assert.match(staffPass.username, /^staff_[a-f0-9]{20}$/);
  const staffSerial = await checkClassicRelay(
    staffPass, true, 'Edwin', async (client, game) => {
      if (process.argv.includes('--hunt')) await checkClassicHunt(client, game);
      if (process.argv.includes('--watch')) await checkClassicWatch(client, game);
      if (process.argv.includes('--aurora')) await checkClassicAurora(client, game);
    },
  );
  assert.notEqual(staffSerial, guestSerial);
  lab.revokeSession('gm-test');
  for (const route of ['/api/studio/server-source', '/api/assets/editor/patches']) {
    assert.equal((await post(route, {}, cookie)).status, 403);
  }
  const act = (op, data = {}) => lab.request(op, { serial, ...data });
  await act('kit');
  const wardrobe = await act('wardrobe');
  assert(wardrobe.names.includes('dagger'));
  assert.equal((await act('gear', { name: 'dagger', hue: 33 })).layer, 1);
  await assert.rejects(act('gear', { name: 'blank-scroll', hue: 33 }), /wearable/);
  assert((await act('light', { lit: false })).changed >= 20);
  await act('light', { lit: true });
  await act('go', { zone: 'run' });
  assert.equal(lab.info.players[0].x, 5730);
  await act('role', { role: 'Player' });
  await act('stats', { str: 97, dex: 85, int: 95, skill: 90 });
  assert.equal(lab.info.players[0].role, 'Player');
  await act('climate', { hour: 22, weather: 2 });
  assert.equal(lab.info.weather, 2);
  assert.equal(lab.info.hour, 22);
  await act('go', { zone: 'arena' });
  assert.equal(lab.info.players[0].x, 5718);
  const arenaSize = lab.info.entities;
  await act('spawn', { zone: 'arena', kind: 'ogre', count: 32 });
  assert.equal(lab.info.entities, arenaSize + 32, 'The paved arena should fit a full wave.');
  await act('clear');
  assert.equal(lab.info.entities, arenaSize);
  await act('go', { zone: 'crypt' });
  await act('die');
  assert(lab.info.players[0].ghost);
  await act('resurrect');
  assert(!lab.info.players[0].ghost);
  await act('go', { zone: 'build' });
  await act('build', { multiId: 100 });
  await act('go', { zone: 'harbor' });
  assert.equal(lab.info.players[0].x, 3076);
  const afterLaunch = lab.info.items;
  await act('go', { zone: 'harbor' });
  assert.equal(lab.info.items, afterLaunch, 'Board the existing ship twice without duplicating it');
  await assert.rejects(act('rebuild', { seed: 314 }), /game master/);
  await act('role', { role: 'GM' });
  await act('rebuild', { seed: 314 });
  assert.equal(lab.info.vault.rooms, 6);
  assert.equal(lab.info.vault.seed, 314);
  await act('go', { zone: 'gate' });
  const request = {
    seed: 1234,
    samples: 30,
    groups: [
      { kind: 'orc', count: 3 },
      { kind: 'ogre', count: 1 },
    ],
  };
  const firstTrial = await act('trial-run', request);
  assert.deepEqual(firstTrial, await act('trial-run', request));
  console.log('WS, control, AI, death, housing, sea and worker OK');
  await act('spawn', { zone: 'arena', kind: 'ogre', count: 2 });
  await control('snapshot', { label: 'gate' });
  const [checkpoint] = lab.index.checkpoints;
  current = null;
  await control('reset', { layout: 'field' });
  assert.equal(lab.info.houses, 0);
  assert.equal(lab.info.items, 0);
  await control('restore', { id: checkpoint.id });
  assert.equal(await enter(false), serial);
  for (const kind of ['moonwell-guide', 'moonwell-lamplighter'])
    assert.equal(lab.info.sample.filter(m => m.kind === kind).length, 1);
  assert.equal(lab.info.players[0].str, 97);
  assert.equal(lab.info.vault.seed, 314);
  assert(lab.child?.connected && lab.root.includes('.gm-land'));
  const closed = once(lab.child, 'close');
  lab.child.kill('SIGKILL');
  await closed;
  current.close();
  current = null;
  assert.equal(lab.phase, 'stopped');
  lab.run('snapshot', { label: 'interrupted' });
  await lab.task;
  assert.match(lab.error, /Resume the interrupted/);
  assert.equal(lab.index.checkpoints.length, 1);
  await control('start');
  assert.equal(await enter(false), serial);
  assert.equal(lab.info.players[0].str, 97);
  assert.equal(lab.info.vault.seed, 314);
  console.log('Forced worker exit and player reconnect from last save OK');
  assert.equal(await checkClassicRelay(guest, false), guestSerial);
  assert.equal(await checkClassicRelay(await staffLogin(), false, 'Edwin'), staffSerial);
  const total = lab.info.entities;
  await act('clear');
  assert.equal(lab.info.entities, total - 2);
  if (process.argv.includes('--render')) {
    current.close();
    const { renderLab } = await import('../../apps/client/scripts/smoke-live-green-acres.mjs');
    const { compareRender, imageOptions } = await import('./gm-land-images.mjs');
    await compareRender(() => renderLab(lab), imageOptions(process.argv.slice(2).filter(arg => !['--walk', '--watch', '--aurora', '--hunt'].includes(arg))));
  }
  const marker = JSON.parse(
    await readFile(path.join(lab.root, lab.index.world, 'save/green-acres.json'), 'utf8'),
  );
  assert(marker.buildings.length >= 5);
  console.log('Isolated reset, save and recovery OK');
} finally {
  current?.close?.();
  await lab.dispose();
  if (
    path.dirname(lab.root) === path.resolve('apps/scripts/.gm-land') &&
    /^[a-f0-9]{16}$/.test(path.basename(lab.root))
  )
    await rm(lab.root, { recursive: true, force: true, maxRetries: 3 });
}
