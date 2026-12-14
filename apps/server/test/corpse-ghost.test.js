// Regression tests for S-03: death/resurrection must infer gender from the
// mobile's live body id (or `sex` flag) rather than the `mob.female`
// attribute that was never set anywhere in the codebase. The old code
// produced male ghosts and male-resurrected bodies for every female player.

import { describe, it, expect } from 'vitest';
import { World } from '../src/world/world.js';
import { killMobile, resurrectMobile } from '../src/corpse.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';

const MALE_ALIVE     = 0x0190;
const FEMALE_ALIVE   = 0x0191;
const MALE_GHOST     = 0x0192;
const FEMALE_GHOST   = 0x0193;

function makePlayer(world, body) {
  const mob = world.createMobile({ name: 'tester', body, hue: 0, x: 10, y: 10, z: 0, map: 1 });
  mob.hpMax = 50;
  mob.hp = 50;
  // Stub .client so killMobile takes the player-death branch (no world delete)
  // but don't emit packets.
  mob.client = { send: () => {}, sendSystemMessage: () => {} };
  return mob;
}

describe('killMobile — gender-aware ghost body', () => {
  it('turns a male body into a male ghost', () => {
    const w = new World();
    const mob = makePlayer(w, MALE_ALIVE);
    killMobile(w, mob);
    expect(mob.body).toBe(MALE_GHOST);
    expect(mob.ghost).toBe(true);
  });

  it('turns a female body into a female ghost', () => {
    const w = new World();
    const mob = makePlayer(w, FEMALE_ALIVE);
    killMobile(w, mob);
    expect(mob.body).toBe(FEMALE_GHOST);
  });

  it('honours mob.sex=1 when the body id is ambiguous', () => {
    const w = new World();
    const mob = makePlayer(w, MALE_ALIVE);
    mob.sex = 1; // marked female via account flag
    killMobile(w, mob);
    expect(mob.body).toBe(FEMALE_GHOST);
  });

  it('is idempotent when two damage sources deliver death concurrently', () => {
    const w = new World();
    const mob = makePlayer(w, MALE_ALIVE);
    mob._spiritSpeakUntil = Date.now() + 60_000;
    const first = killMobile(w, mob);
    const itemCount = w.items.size;

    expect(killMobile(w, mob)).toBeNull();
    expect(w.items.size).toBe(itemCount);
    expect(first?.itemId).toBe(0x2006);
    expect(mob._spiritSpeakUntil).toBe(0);
  });
});

describe('resurrectMobile — gender-aware living body', () => {
  it('resurrects a male ghost back to the male human body', () => {
    const w = new World();
    const mob = makePlayer(w, MALE_ALIVE);
    killMobile(w, mob);
    resurrectMobile(w, mob);
    expect(mob.body).toBe(MALE_ALIVE);
    expect(mob.ghost).toBe(false);
    expect(mob.hp).toBeGreaterThan(0);
  });

  it('resurrects a female ghost back to the female human body', () => {
    const w = new World();
    const mob = makePlayer(w, FEMALE_ALIVE);
    Object.assign(mob, { isPlayer: true, race: 'human' });
    killMobile(w, mob);
    resurrectMobile(w, mob);
    expect(mob.body).toBe(FEMALE_ALIVE);
  });

  it.each([
    ['elf', 0, 605, MALE_GHOST], ['elf', 1, 606, FEMALE_GHOST],
    ['gargoyle', 0, 666, MALE_GHOST], ['gargoyle', 1, 667, FEMALE_GHOST],
  ])(
    'resurrects a %s player after a save and load (sex %i)', (race, sex, living, ghost) => {
      const world = new World();
      // A pre-fix race change can leave the stored body id at the old race.
      const player = makePlayer(world, sex ? FEMALE_ALIVE : MALE_ALIVE);
      Object.assign(player, { body: living, sex, race, isPlayer: true, accountName: race });
      killMobile(world, player);
      expect(player.body).toBe(ghost);
      const saved = JSON.parse(JSON.stringify(snapshotWorld(world)));
      expect(saved.mobiles.find(row => row.serial === player.serial)).toMatchObject({ sex, race, ghost: true, isPlayer: true });

      const restarted = new World();
      restoreWorld(restarted, saved);
      const restored = restarted.mobiles.get(player.serial);
      const packets = [];
      restored.client = { send: packet => packets.push(Buffer.from(packet)), sendSystemMessage() {} };
      resurrectMobile(restarted, restored);
      expect(restored).toMatchObject({ body: living, bodyId: living, race, sex, ghost: false });
      expect(packets.find(packet => packet[0] === 0x20)?.readUInt16BE(5)).toBe(living);
    },
  );

  it.each([606, 667])('restores a legacy player using stored canonical body %i when race is absent', living => {
    const world = new World();
    const player = makePlayer(world, living);
    // Older characters with no saved sex entered the shared default ghost body.
    Object.assign(player, { body: MALE_GHOST, ghost: true, isPlayer: true, sex: undefined });
    delete player.race;
    resurrectMobile(world, player);
    expect(player.body).toBe(living);
  });

  it.each(['elf', 'gargoyle'])('retains the human resurrection behavior for a %s NPC', race => {
    const world = new World();
    const npc = world.createMobile({ name: 'NPC', body: MALE_GHOST, x: 11, y: 10, map: 1 });
    Object.assign(npc, { race, ghost: true, isPlayer: false, sex: 0 });
    resurrectMobile(world, npc);
    expect(npc.body).toBe(MALE_ALIVE);
  });
});
