import { it, expect, vi, afterEach } from 'vitest';
import { World } from '../src/world/world.js';
import { createRegionalScenes } from '../src/systems/regional-scenes.js';
import { eventPlan, directEvent } from '../src/systems/event-direction.js';
import { registerLabRoutes } from '../src/admin/gm-land-routes.js';

const origin = { map: 1, x: 5760, y: 1152, z: 0 };
const plan = {
  title: 'Early rain',
  origin,
  steps: [
    { at: 4, kind: 'clear' },
    { at: 0, kind: 'rain', duration: 8 },
    { at: 1, kind: 'bell' },
    { at: 1, kind: 'bloom', duration: 6 },
  ],
};
function setup() {
  const ctx = { world: new World() };
  ctx.regionalScenes = createRegionalScenes(ctx);
  return ctx;
}
afterEach(() => vi.useRealTimers());
it('rejects invalid times, unknown actions, forged offsets and oversized scores', () => {
  for (const s of [
    { kind: 'script', at: 0 },
    { kind: 'rain', at: -1 },
    { kind: 'gate', at: 0, dx: 1.6 },
    { kind: 'herald', at: 0, text: 'a\nb' },
  ]) {
    expect(() => eventPlan({ ...plan, steps: [s] })).toThrow();
  }
  expect(() => eventPlan({ ...plan, steps: Array(41).fill(plan.steps[0]) })).toThrow();
});
it('previews without edits, respects equal cue order, and cleans up only its own effects', () => {
  vi.useFakeTimers();
  const ctx = setup();
  const existing = ctx.regionalScenes.trigger({ ...origin, kind: 'rut' });
  const preview = directEvent(ctx, { op: 'preview', plan });
  expect(preview.plan.steps.map((s) => s.kind)).toEqual(['rain', 'bell', 'bloom', 'clear']);
  expect(ctx.regionalScenes.list()).toHaveLength(1);
  expect(directEvent(ctx, { op: 'start', plan }).active).toBe(true);
  expect(() => directEvent(ctx, { op: 'start', plan })).toThrow();
  vi.advanceTimersByTime(1100);
  expect(ctx.regionalScenes.list()).toHaveLength(3);
  vi.advanceTimersByTime(4100);
  expect(ctx.regionalScenes.list()).toEqual([existing]);
  expect(directEvent(ctx, { op: 'stop' }).active).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
it('fails closed at private tiles and cancels future cues after an error', () => {
  vi.useFakeTimers();
  const ctx = setup();
  ctx.houses = { houseAt: () => true };
  directEvent(ctx, { op: 'start', plan });
  vi.advanceTimersByTime(1500);
  expect(directEvent(ctx, { op: 'status' })).toMatchObject({
    active: false,
    last: { reason: expect.stringMatching(/public/) },
  });
  expect(ctx.regionalScenes.list()).toHaveLength(0);
});
it('requires admin access, isolates rehearsal and requires explicit live confirmation', async () => {
  const ctx = setup(),
    routes = [],
    session = { accessLevel: 'Admin' };
  ctx.gmLand = { request: vi.fn(async () => ({ active: true })) };
  registerLabRoutes(routes, ctx, { saveDir: 'unused', scriptsDir: 'unused' });
  const { run } = routes.find((r) => r.path.endsWith('/direction'));
  const body = { target: 'lab', op: 'start', plan };
  expect((await run({ session: { accessLevel: 'GM' }, body })).error).toMatch(/Admin/);
  expect((await run({ session, body })).active).toBe(true);
  expect(ctx.gmLand.request).toHaveBeenCalledOnce();
  expect((await run({ session, body: { ...body, target: 'main' } })).error).toMatch(/confirmation/);
  expect(ctx.regionalScenes.list()).toHaveLength(0);
  expect((await run({ session, body: { ...body, target: 'main', confirm: 'RUN LIVE' } })).active).toBe(true);
  expect(ctx.regionalScenes.list()).toHaveLength(1);
  await run({ session, body: { op: 'stop', target: 'main' } });
  expect(ctx.regionalScenes.list()).toHaveLength(0);
});
