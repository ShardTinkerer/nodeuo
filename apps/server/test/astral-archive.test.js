import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { validateGumpDefinition } from '../src/net/gump-security.js';
import { createAstralArchive, generateDungeon, validateDungeon } from '../src/systems/astral-archive.js';
import register from '../../scripts/src/commands/quest/astral-archive.js';

function setup() {
  let now = 1000;
  const w = new World();
  function player(name) {
    const m = w.createMobile({
      name,
      hp: 100,
      str: 110,
      dex: 110,
      int: 110,
      stam: 150,
      stamMax: 150,
      mana: 150,
      manaMax: 150,
    });
    m.isPlayer = true;
    m.accountName = name;
    const bag = w.createItem({ itemId: 0xe75, parent: m.serial, layer: 21, gumpId: 0x3c });
    const client = (m.client = {
      mobile: m,
      send: vi.fn(),
      sendSystemMessage: vi.fn(),
      account: { username: name },
    });
    return { m, bag, client };
  }
  const a = player('Mira'),
    b = player('Ruan');
  const guild = { name: 'Harbour', members: new Set([a.m.serial, b.m.serial]) };
  a.m._guild = b.m._guild = guild;
  const game = createAstralArchive(w, { clock: () => now, seed: () => 3125 });
  const go = (m, mode, op, val) => {
    const state = game.view(m, mode);
    game.change(m, mode, op, val, state.draft ?? state.run);
  };
  return {
    a,
    b,
    w,
    game,
    go,
    addDay() {
      now += 86400000;
    },
  };
}
function finish(game, m, mode, go) {
  for (let turn = 0; turn < 90; turn++) {
    const r = game.view(m, mode).run;
    if (r.completed) return r;
    if (r.stage === 5 && !r.cleared.includes(r.here)) {
      go(m, mode, 'answer', (3 - ((3125 + r.here) % 3)) % 3);
      continue;
    }
    if ([3, 8].includes(r.stage) && !r.cleared.includes(r.here)) {
      go(m, mode, 'fight', ['charge', 'ward', 'drain'].indexOf(r.stance));
      continue;
    }
    const cells = mode === 'expedition' ? m._world._astral.fleets[0].run.cells : m._dreamLog.solo.cells;
    const queue = [[r.here]],
      seen = new Set([r.here]);
    let target = null;
    while (queue.length) {
      const path = queue.shift(),
        n = path.at(-1);
      if (r.runes < 2 ? cells[n] === 2 && !r.cleared.includes(n) : n === 15) {
        target = path[1];
        break;
      }
      for (const i of [n - 4, n + 4, ...(n % 4 ? [n - 1] : []), ...(n % 4 === 3 ? [] : [n + 1])]) {
        if (i < 0 || i > 15 || seen.has(i) || cells[i] === 1 || (i === 15 && r.runes < 2)) continue;
        queue.push([...path, i]);
        seen.add(i);
      }
    }
    expect(r.choices).toContain(target);
    go(m, mode, 'move', target);
  }
  throw Error('Run did not reach its guardian');
}
describe('Astral Archive', () => {
  it('reserves the ferry for two different crew members, even after refreshing the gump', () => {
    const { w, a, b, go, game } = setup();
    const mode = 'expedition';
    for (const [itemId, amount] of [
      [0x1bdd, 5],
      [0xe21, 3],
      [0xf86, 2],
    ])
      w.createItem({ itemId, amount, parent: a.bag.serial });
    go(a.m, mode, 'launch');
    go(b.m, mode, 'join');
    const run = w._astral.fleets[0].run;
    run.location = run.cells.indexOf(5);
    expect(game.view(a.m, mode).run.clue).not.toEqual(game.view(b.m, mode).run.clue);
    expect(() => go(a.m, mode, 'seek')).toThrow();
    run.cleared.push(run.location);
    go(a.m, mode, 'seek');
    expect(() => go(a.m, mode, 'seek')).toThrow(/different/);
    go(b.m, mode, 'seek');
    const ferry = game.view(a.m, mode).run;
    expect(ferry.passage).toBe(true);
    expect(ferry.choices).toContain(run.cells.lastIndexOf(2));
    expect(() => go(b.m, mode, 'seek')).toThrow();
  });
  it('charges five mana once for folding a dream and never accepts a fold in an ordinary run', () => {
    const {
      a: { m },
      game,
      go,
    } = setup();
    go(m, 'dreamwalk', 'begin');
    const r = m._dreamLog.solo;
    r.location = 1;
    r.cells[1] = 0;
    const mana = m.mana;
    expect(game.view(m, 'dreamwalk').run.canFold).toBe(true);
    go(m, 'dreamwalk', 'fold');
    expect(m.mana).toBe(mana - 5);
    expect(r.location).toBe(0);
    r.location = 1;
    expect(() => go(m, 'dreamwalk', 'fold')).toThrow();
    r.folded = false;
    r.mode = 'delve';
    expect(() => go(m, 'delve', 'fold')).toThrow();
  });
  it('generates connected maps with both runes accessible before the guardian', () => {
    const seen = new Set();
    for (let n = 0; n < 1000; n++) {
      const c = generateDungeon(n);
      expect(validateDungeon(c)).toBe(null);
      expect(generateDungeon(n)).toEqual(c);
      seen.add(c.join(''));
    }
    expect(seen.size).toBeGreaterThan(900);
  });
  it('protects the current turn, hides distant chambers and pays one memory per day', () => {
    const {
      w,
      a: { m },
      game,
      go,
    } = setup();
    go(m, 'dreamwalk', 'begin');
    const before = game.view(m, 'dreamwalk').run;
    expect(before.grid[15]).toBe(-1);
    expect(() => go(m, 'dreamwalk', 'move', 15)).toThrow();
    go(m, 'dreamwalk', 'move', before.choices[0]);
    expect(() => game.change(m, 'dreamwalk', 'move', 0, before)).toThrow(/changed/);
    const result = finish(game, m, 'dreamwalk', go);
    expect(result.runes).toBe(2);
    expect(m.stam < 150 || m.mana < 150).toBe(true);
    go(m, 'dreamwalk', 'claim');
    expect(() => go(m, 'dreamwalk', 'claim')).toThrow();
    go(m, 'delve', 'begin');
    finish(game, m, 'delve', go);
    go(m, 'delve', 'claim');
    expect([...w.items.values()].filter((it) => it.itemId === 0x1f19)).toHaveLength(1);
    expect(game.view(m, 'delve').completions).toBe(2);
  });
  it('publishes valid snapshots only and retains authored maps across saves', () => {
    const {
      a: { m },
      b,
      w,
      go,
      game,
    } = setup();
    for (const i of [0, 1, 2]) go(m, 'dungeon', 'chapter', i);
    go(m, 'dungeon', 'publish');
    const { edition } = game.view(m, 'dungeon');
    go(b.m, 'delve', 'begin', edition);
    expect(game.view(b.m, 'delve').run).toMatchObject({ environment: 'Cinders', magicCost: 8 });
    expect(b.m._dreamLog.solo).toMatchObject({ enemy: 1, puzzle: 1, designed: true });
    const saved = b.m._dreamLog.solo.cells.slice();
    go(m, 'dungeon', 'brush', 1);
    go(m, 'dungeon', 'paint', 1);
    go(m, 'dungeon', 'paint', 4);
    expect(() => go(m, 'dungeon', 'publish')).toThrow();
    const mirror = new World();
    restoreWorld(mirror, snapshotWorld(w));
    expect(mirror._astral.editions[0].cells).toEqual(saved);
    expect(mirror.mobiles.get(b.m.serial)._dreamLog.solo.cells).toEqual(saved);
  });
  it('requires supplies, guild membership, two accounts and three daily legs', () => {
    const { a, b, w, game, go, addDay } = setup(),
      mode = 'expedition';
    const stock = (itemId, amount) => w.createItem({ itemId, amount, parent: a.bag.serial });
    const logs = stock(0x1bdd, 15);
    expect(() => go(a.m, mode, 'launch')).toThrow(/logs/);
    expect(logs.amount).toBe(15);
    stock(0xe21, 9);
    stock(0xf86, 6);
    go(a.m, mode, 'launch');
    expect(() => go(a.m, mode, 'move', 1)).toThrow(/accounts/);
    b.m.accountName = a.m.accountName;
    expect(() => go(b.m, mode, 'join')).toThrow();
    b.m.accountName = 'Ruan';
    go(b.m, mode, 'join');
    for (let leg = 0; leg < 3; leg++) {
      finish(game, a.m, mode, go);
      if (leg < 2) {
        expect(() => go(a.m, mode, 'sail')).toThrow(/tide/);
        expect(() => go(a.m, mode, 'claim')).toThrow();
        addDay();
        go(a.m, mode, 'sail');
      }
    }
    go(a.m, mode, 'claim');
    expect(() => go(b.m, mode, 'claim')).toThrow(/Help/);
    expect(w.items.has(logs.serial)).toBe(false);
  });
  it('sends standard validated gumps that respond to travel, play and editing', () => {
    const { a, game } = setup();
    const commands = new Map();
    let sheet, click;
    register({
      commands: { register: (c) => commands.set(c.name, c) },
      systems: { astralArchive: game },
      gumps: {
        send: (s, gump, cb) => {
          sheet = validateGumpDefinition(gump);
          click = cb;
        },
      },
    });
    for (const cmd of ['dungeon', 'delve', 'dreamwalk', 'expedition']) {
      commands.get(cmd).run({ state: a.client });
      expect(sheet.gumpId).toBe(0x41535452);
      expect(sheet.texts.length).toBeGreaterThan(4);
      if (cmd === 'delve') {
        click({ buttonId: 101 });
        expect(sheet.texts[1]).toContain('Runes');
      }
    }
  });
});
