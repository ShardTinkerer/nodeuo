import { describe, it, expect } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { runScriptTrial } from '../src/lab/script-run.js';
import { projectMarket } from '../src/lab/market-trial.js';
import { scriptCosts } from '../src/admin/performance-lab-routes.js';

const scene = {
  seed: 11,
  walls: [],
  groups: [
    { side: 0, kind: 'dragon', count: 1 },
    { side: 1, kind: 'evil-mage', count: 2 },
    { side: 1, kind: 'orc', count: 5 },
  ],
};
describe('GM Land experiments', () => {
  it('uses the seed and AI scripts but leaves wall clock CPU time out of the replay', async () => {
    const one = await runScriptTrial(scene);
    const two = await runScriptTrial(scene);
    expect(one.digest).toBe(two.digest);
    expect(one.stats.damage).toBeGreaterThan(0);
    expect(one.stats.mana).toBeGreaterThan(0);
    expect(one.frames.length).toBeLessThanOrEqual(121);
    for (const frame of one.frames) {
      const live = frame.filter((row) => row[2] > 0);
      expect(new Set(live.map(([x, y]) => x + 17 * y)).size).toBe(live.length);
    }
    expect(one.events.length).toBeLessThanOrEqual(512);
    expect(() => runScriptTrial({ ...scene, walls: [1] })).toThrow();
    expect(() => runScriptTrial({ ...scene, groups: scene.groups.slice(1) })).toThrow();
    expect(() =>
      runScriptTrial({ ...scene, groups: scene.groups.concat({ kind: 'orc', side: 0, count: 20 }) }),
    ).toThrow();
  }, 15000);
  it('re-reads a changed behavior in the next worker', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'nodeuo-replay-'));
    try {
      await mkdir(path.join(dir, 'data/config'), { recursive: true });
      await mkdir(path.join(dir, 'npcs/ai'), { recursive: true });
      await writeFile(path.join(dir, 'package.json'), '{"type":"module"}');
      await writeFile(
        path.join(dir, 'data/config/monsters.json'),
        JSON.stringify(scene.groups.map((g) => ({ definitionId: g.kind }))),
      );
      const file = path.join(dir, 'npcs/ai/aggressive.js');
      const edit = (damage) =>
        writeFile(
          file,
          "export default api=>api.ai.registerBehavior({name:'aggressive',tick({world},m,s){api.combat.damage(world,world.mobiles.get(s.targetSerial)," +
            damage +
            ',m)}})',
        );
      await edit(0);
      const before = await runScriptTrial(scene, dir);
      await edit(30);
      const after = await runScriptTrial(scene, dir);
      expect(before.stats.damage).toBe(0);
      expect(after.stats.damage).toBeGreaterThan(0);
      expect(before.code).not.toBe(after.code);
      expect(before.digest).not.toBe(after.digest);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 15000);
  it('includes script lifecycle and AI sources when diagnosing costs', () => {
    const data = { errors: 0, calls: 3, totalMs: 5, maxMs: 2 };
    const ai = {
      behaviorSources: new Map([['mage', 'mage.js']]),
      behaviorDiagnostics: new Map([['mage', { ...data, errors: 1 }]]),
    };
    const runtime = {
      diagnostics: () => ({
        owners: [{ file: 'abc.js', resources: { callbacks: [{ ...data, kind: 'command', totalMs: 15 }] } }],
      }),
    };
    const result = scriptCosts(runtime, ai);
    expect(result.top.map((r) => r.file)).toEqual(['abc.js', 'mage.js']);
    expect(result.alerts.map((r) => r.file)).toEqual(['mage.js']);
  });
  it('projects actual tariffs and capped restocks without writing stock or gold', () => {
    const market = Object.freeze({ stock: 0, capacity: 100 });
    const params = { price: 10, demand: 4, production: 1, cost: 5, shipment: 100 };
    const r = projectMarket(market, params);
    expect(r.steps[0]).toMatchObject({ stock: 0, sold: 1, unit: 13, gold: 8 });
    expect(r.steps[11]).toMatchObject({ stock: 96, made: 0, sold: 4, unit: 10 });
    expect(r.gold).toBe(r.steps.reduce((n, s) => n + s.sales - s.expenses, 0));
    expect(() => projectMarket(market, { ...params, cost: -1 })).toThrow();
  });
});
