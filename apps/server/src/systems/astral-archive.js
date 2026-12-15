// The expedition lives in a shared tactical map. Positions, costs, answers
// and rewards are on the shard. Gump buttons only identify proposed actions.
import { randomInt, randomUUID } from 'node:crypto';
import { manaUpdate, staminaUpdate, playSound } from '@uo/protocol';
import { resolveBackpack, notifyInventory } from './economy/market-delivery.js';
import { containerChildrenRecursive, createItem, destroyItem } from '../world/items.js';
import { canCarry } from '../world/weight.js';

const DAY = 86400000;
const climates = ['Flood', 'Cinders', 'Starlight'];
const pilgrims = ['Mira the ferrier', 'Ilex the scribe', 'Ash the keeper'];
const climatesText = [
  'Flood · steps in battle cost +1 stamina',
  'Cinders · dispel costs +2 mana',
  'Starlight · magic costs 2 less mana',
];
function intent(run) {
  const patterns = [
    [0, 1, 2],
    [1, 1, 0, 2],
    [2, 0, 2, 1, 0],
  ];
  const pattern = patterns[run.enemy];
  return pattern[run.turn % pattern.length];
}
export const tiles = [
  'Vault',
  'Wall',
  'Rune',
  'Guard',
  'Spring',
  'Cipher',
  'Mirror',
  'Bell',
  'Crown',
  'Gate',
];
const riddles = [
  ['What returns every call without a voice?', 'Echo', 'Ember', 'Mist'],
  ['What grows shorter while giving light?', 'Candle', 'Shadow', 'Moon'],
  ['What has a mouth but never eats?', 'River', 'Lantern', 'Oar'],
  ['What has keys but no locks?', 'Harp', 'Anchor', 'Scroll'],
  ['What fills a room but takes no space?', 'Light', 'Water', 'Stone'],
];
const guardians = ['The Ferryman', 'Keeper of Ash', 'The Glass Stag'];
function rng(seed) {
  let x = seed >>> 0;
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function adjacent(n) {
  return [n - 4, n + 4, ...(n % 4 ? [n - 1] : []), ...(n % 4 === 3 ? [] : [n + 1])].filter(
    (i) => i >= 0 && i < 16,
  );
}
export function validateDungeon(cells) {
  if (
    !Array.isArray(cells) ||
    cells.length !== 16 ||
    cells[0] !== 9 ||
    cells[15] !== 8 ||
    cells.slice(1, 15).some((x) => !Number.isInteger(x) || x < 0 || x > 7)
  )
    return 'The entrance and guardian must stay in their corners.';
  const count = (t) => cells.filter((x) => x === t).length;
  if (count(2) !== 2 || !count(3) || !count(5) || count(4) > 3)
    return 'Place two runes, a guard, a cipher and up to three springs.';
  // A locked guardian may never be the only way to reach a required rune.
  const seen = new Set([0]);
  for (const n of seen) for (const i of adjacent(n)) if (cells[i] !== 1 && i !== 15) seen.add(i);
  if (!seen.has(11) && !seen.has(14)) return 'The guardian is unreachable.';
  if (cells.some((v, i) => i !== 15 && v !== 1 && !seen.has(i)))
    return 'An open room cannot be reached from the gate.';
  return null;
}
export function generateDungeon(seed) {
  const random = rng(seed);
  const cells = [9, 2, 2, 3, 3, 5, 4, 0, 6, 7, 0, 0, 1, 1, 1, 8];
  for (let tries = 0; tries < 40; tries++) {
    for (let i = 14; i > 1; i--) {
      const k = 1 + Math.floor(random() * i);
      [cells[i], cells[k]] = [cells[k], cells[i]];
    }
    if (!validateDungeon(cells)) return cells;
  }
  return [9, 0, 2, 1, 3, 1, 0, 6, 5, 4, 3, 1, 7, 2, 0, 8];
}
function archive(world) {
  return (world._astral ??= { version: 1, editions: [], fleets: [] });
}
function ledger(actor) {
  return (actor._dreamLog ??= { completions: 0, stamp: -1, draft: null, solo: null, history: [] });
}
function identity(m) {
  return String(m.accountName || m.client?.account?.username || m.serial).toLowerCase();
}
function createRun(mode, seed, edition) {
  const cells = edition?.cells?.slice() ?? generateDungeon(seed);
  const enemy = edition?.guardian ?? seed % guardians.length;
  const climate = edition?.climate ?? (seed >>> 3) % climates.length;
  const puzzle = edition?.puzzle ?? (seed >>> 4) % riddles.length;
  return {
    id: randomUUID(),
    revision: 0,
    mode,
    seed,
    cells,
    edition: edition?.id,
    climate,
    puzzle,
    designed: edition?.puzzle != null,
    passage: false,
    helper: (seed >>> 7) % pilgrims.length,
    enemy,
    bossHp: [9, 11, 13][enemy],
    stability: 12,
    turn: 0,
    location: 0,
    visited: [0],
    cleared: [],
    runes: 0,
    mirror: false,
    bell: false,
    code: (seed >>> 4) % riddles.length,
    completed: false,
    log: ['Two runes unlock the last guardian.'],
  };
}
function mark(run, index = run.location) {
  if (!run.cleared.includes(index)) run.cleared.push(index);
}
function activeFleet(world, actor, now) {
  const guild = actor._guild;
  if (!guild?.members?.has(actor.serial)) return null;
  return (
    archive(world).fleets.find(
      (f) => f.guild === guild.name && f.members.includes(actor.serial) && f.deadline > now,
    ) ?? null
  );
}
function consumeSupplies(world, actor) {
  const pack = resolveBackpack(world, actor);
  if (!pack) throw Error('Equip a backpack first.');
  const available = [...containerChildrenRecursive(world, pack.serial)];
  const costs = [
    [0x1bdd, 5],
    [0xe21, 3],
    [0xf86, 2],
  ];
  const plan = [];
  for (const [id, count] of costs) {
    let remaining = count;
    for (const it of available) {
      if (it.itemId !== id || it.movable === false || it.amount < 1) continue;
      const units = Math.min(it.amount, remaining);
      plan.push({ it, units });
      remaining -= units;
      if (!remaining) break;
    }
    if (remaining) throw Error('Each crossing needs 5 logs, 3 bandages and 2 mandrake roots.');
  }
  for (const { it, units } of plan) {
    it.amount -= units;
    if (!it.amount) destroyItem(world, it.serial);
    notifyInventory(actor, it, !it.amount);
  }
}
function spend(actor, isSpell, amount) {
  const key = isSpell ? 'mana' : 'stam';
  if (!Number.isFinite(actor[key]) || actor[key] < amount)
    throw Error('You need ' + amount + ' ' + (isSpell ? 'mana' : 'stamina') + '.');
  actor[key] -= amount;
  actor._world?.markMobileVitals?.(actor);
  actor.client?.send?.(
    (isSpell ? manaUpdate : staminaUpdate)({
      serial: actor.serial,
      current: actor[key],
      max: actor[key + 'Max'],
    }),
  );
}
function award(world, actor, run, now) {
  const log = ledger(actor);
  if (!run.completed || log.history.some((h) => h.id === run.id))
    throw Error('This chapter has already been recorded.');
  const day = Math.floor(now / DAY);
  if (log.stamp !== day) {
    const pack = resolveBackpack(world, actor);
    if (!pack || !canCarry(world, actor, 1)) throw Error('Make room in your backpack and try again.');
    const trophy = createItem(world, {
      itemId: 0x1f19,
      name: run.mirror ? 'Silver memory of the Archive' : 'Ember of the Archive',
      parent: pack.serial,
      hue: run.bell ? 0x48f : 0x489,
      gridX: 65,
      gridY: 80,
    });
    log.stamp = day;
    notifyInventory(actor, trophy);
  }
  log.completions++;
  log.history.unshift({ id: run.id, seed: run.seed, at: now, ending: run.ending });
  log.history.length = Math.min(12, log.history.length);
}
export function createAstralArchive(world, { clock = Date.now, seed = () => randomInt(0x100000000) } = {}) {
  const now = () => clock();
  function view(actor, mode = 'delve') {
    const log = ledger(actor),
      book = archive(world);
    if (mode === 'dungeon') {
      log.draft ??= { cells: generateDungeon(seed()), revision: 0, brush: 0 };
      return {
        draft: structuredClone(log.draft),
        error: validateDungeon(log.draft.cells),
        edition: book.editions.find((e) => e.author === actor.serial)?.id,
      };
    }
    const group = mode === 'expedition';
    const fleet = group ? activeFleet(world, actor, now()) : null;
    const run = group ? fleet?.run : log.solo;
    const summary = {
      history: log.history.slice(0, 3),
      completions: log.completions,
      fleet: fleet
        ? { leg: fleet.leg, deadline: fleet.deadline, sails: fleet.sails, people: fleet.crew.length }
        : null,
    };
    if (!run) return summary;
    const here = run.location,
      stage = run.cells[here];
    const visible = new Set(run.visited);
    for (const i of run.visited) for (const j of adjacent(i)) visible.add(j);
    const grid = run.cells.map((kind, i) => (visible.has(i) ? kind : -1));
    const canMove =
      run.stability > 0 && !run.completed && (![3, 5, 8].includes(stage) || run.cleared.includes(here));
    const choices = canMove
      ? adjacent(here).filter((i) => run.cells[i] !== 1 && (i !== 15 || run.runes >= 2))
      : [];
    if (canMove && run.mode === 'dreamwalk' && run.mirror && here !== 0) choices.push(0);
    const opponent = stage === 8 ? guardians[run.enemy] : 'Sentinel';
    const index = run.designed ? run.puzzle : (run.code + here) % riddles.length;
    const question = riddles[index],
      answerOrder = (run.seed + here) % 3;
    const answers = [0, 1, 2].map((n) => question[1 + ((n + answerOrder) % 3)]);
    const stance = intent(run);
    const climate = run.climate ?? 0;
    const magicCost = run.mode === 'dreamwalk' ? 3 : [6, 8, 4][climate];
    const stepCost = climate === 0 ? 5 : 4;
    const helper = pilgrims[run.helper ?? 0];
    const passageFrom = run.cells.indexOf(5),
      passageTo = run.cells.lastIndexOf(2);
    if (canMove && run.passage && (here === passageFrom || here === passageTo)) {
      const peer = here === passageFrom ? passageTo : passageFrom;
      if (!choices.includes(peer)) choices.push(peer);
      grid[peer] = run.cells[peer];
    }
    const contributor = !!fleet?.crew.includes(identity(actor));
    return {
      ...summary,
      run: {
        id: run.id,
        mode: run.mode,
        revision: run.revision,
        grid,
        here,
        stage,
        cleared: run.cleared.slice(),
        choices,
        title:
          run.mode === 'dreamwalk'
            ? 'The Sleeping Library'
            : run.mode === 'expedition'
              ? 'The Drowned Crossing'
              : 'The Astral Archive',
        stageName: tiles[stage],
        magicCost,
        stepCost,
        helper,
        passage: !!run.passage,
        environment: climates[climate],
        condition: run.mode === 'dreamwalk' ? 'Dream · dispel costs 3 mana' : climatesText[climate],
        canSeek: here === passageFrom && run.cleared.includes(here) && !run.passage,
        needsPartner: group && run.seekBy === identity(actor),
        canFold: run.mode === 'dreamwalk' && canMove && here !== 0 && !run.folded,
        goal: run.passage
          ? 'The hidden ferry links Cipher and Rune.'
          : group
            ? 'Read both seals at the first cipher.'
            : 'Free the ferrier at the first cipher.',
        opponent,
        bossHp: run.bossHp,
        runes: run.runes,
        stability: run.stability,
        question: question[0],
        answers,
        stance: ['charge', 'ward', 'drain'][stance],
        log: run.log.slice(-3),
        ending: run.ending,
        completed: run.completed,
        claimed: log.history.some((h) => h.id === run.id),
        contributor,
        clue:
          group && stage === 5 && contributor
            ? fleet.crew.indexOf(identity(actor)) % 2 === 0
              ? 'The word starts with ' + question[1][0]
              : 'The word ends with ' + question[1].slice(-1)
            : null,
      },
    };
  }
  function change(actor, mode, op, value, version) {
    if (!actor?.isPlayer || actor.ghost || actor.dead || !(actor.hp > 0))
      throw Error('A living player is required.');
    const book = archive(world),
      log = ledger(actor),
      ts = now();
    if (mode === 'dungeon') {
      const d = log.draft;
      if (!d || d.revision !== version?.revision) throw Error('Reopen the design before editing.');
      if (op === 'brush' && Number.isInteger(value) && value >= 0 && value <= 7) d.brush = value;
      else if (op === 'paint' && Number.isInteger(value) && value >= 1 && value <= 14)
        d.cells[value] = d.brush;
      else if (op === 'shuffle') d.cells = generateDungeon(seed());
      else if (op === 'chapter' && Number.isInteger(value) && value >= 0 && value <= 2) {
        const key = ['climate', 'guardian', 'puzzle'][value];
        d[key] = ((d[key] ?? 0) + 1) % (key === 'puzzle' ? riddles.length : 3);
      } else if (op === 'publish') {
        const invalid = validateDungeon(d.cells);
        if (invalid) throw Error(invalid);
        const row = {
          author: actor.serial,
          id: randomUUID().replaceAll('-', '').slice(0, 12),
          cells: d.cells.slice(),
          guardian: d.guardian ?? 0,
          climate: d.climate ?? 0,
          puzzle: d.puzzle ?? 0,
          at: ts,
        };
        book.editions = book.editions.filter((e) => e.author !== actor.serial).slice(0, 255);
        book.editions.unshift(row);
      } else throw Error('Invalid edit.');
      d.revision++;
      return;
    }
    const group = mode === 'expedition';
    let fleet = group ? activeFleet(world, actor, ts) : null;
    if (group && op === 'launch') {
      const guild = actor._guild;
      if (!guild?.members?.has(actor.serial) || guild.members.size < 2 || guild.members.size > 256)
        throw Error('Join a guild with at least two members.');
      book.fleets = book.fleets.filter((f) => f.deadline > ts);
      if (fleet || book.fleets.some((f) => f.guild === guild.name) || book.fleets.length >= 64)
        throw Error('An expedition is already under way or the harbour is full.');
      const run = createRun(mode, seed());
      consumeSupplies(world, actor);
      book.fleets.push({
        guild: guild.name,
        members: [...guild.members],
        crew: [identity(actor)],
        sails: ts,
        deadline: ts + 4 * DAY,
        leg: 1,
        run,
      });
      return;
    }
    if (!group && op === 'begin') {
      if (log.solo && !log.solo.completed) throw Error('Finish or abandon your open chapter first.');
      const e = value ? book.editions.find((x) => x.id === value) : null;
      if (value && !e) throw Error('Unknown or retired design code.');
      if (!['dreamwalk', 'delve'].includes(mode)) throw Error('Invalid chapter.');
      log.solo = createRun(mode, seed(), e);
      return;
    }
    const run = group ? fleet?.run : log.solo;
    if (!run || version?.id !== run.id || version?.revision !== run.revision)
      throw Error('The chapter changed. Refresh the map.');
    if (group && op === 'join') {
      if (fleet.crew.includes(identity(actor)) || run.completed)
        throw Error('This party is already registered.');
      fleet.crew.push(identity(actor));
      run.revision++;
      return;
    }
    if (group && (!fleet.crew.includes(identity(actor)) || fleet.crew.length < 2))
      throw Error('Two separate guild accounts must sign the log.');
    if (group && op === 'sail') {
      if (!run.completed || fleet.leg >= 3 || ts < fleet.sails + DAY)
        throw Error('Finish the crossing and wait until the next tide.');
      const next = createRun(mode, seed());
      consumeSupplies(world, actor);
      fleet.sails = ts;
      fleet.leg++;
      fleet.run = next;
      return;
    }
    if (op === 'claim') {
      if (group && fleet.leg !== 3) throw Error('Reach the third shore first.');
      if (group && !run.contributors?.includes(identity(actor)))
        throw Error('Help the crew on the last crossing.');
      award(world, actor, run, ts);
      run.revision++;
      return;
    }
    if (!group && op === 'leave') {
      log.solo = null;
      return;
    }
    if (run.completed) throw Error('The chapter is closed.');
    if (op === 'retry' && run.stability <= 0) {
      const reset = createRun(run.mode, run.seed, {
        cells: run.cells,
        id: run.edition,
        guardian: run.enemy,
        climate: run.climate,
        puzzle: run.designed ? run.puzzle : undefined,
      });
      if (group) fleet.run = reset;
      else log.solo = reset;
      return;
    }
    if (run.stability <= 0) throw Error('The dream collapsed.');
    const current = view(actor, mode).run;
    const i = run.location;
    const stage = run.cells[i];
    let detail = '';
    const clear = () => mark(run);
    if (op === 'fold' && current.canFold) {
      spend(actor, true, 5);
      run.folded = true;
      run.location = 0;
      detail = 'The page folds. Your path returns to the gate.';
    } else if (op === 'seek' && current.canSeek) {
      if (group && run.seekBy === identity(actor))
        throw Error('A different crew member must read the second seal.');
      if (group && !run.seekBy) {
        run.seekBy = identity(actor);
        detail = 'First seal lifted. A companion must read the second.';
      } else {
        run.passage = true;
        run.stability = Math.min(12, run.stability + 2);
        detail = current.helper + ' opens a passage to the far rune.';
      }
    } else if (op === 'move' && current.choices.includes(value)) {
      if (run.mode === 'dreamwalk' && value === 0 && !adjacent(i).includes(0)) run.mirror = false;
      run.location = value;
      if (!run.visited.includes(value)) run.visited.push(value);
      detail = 'Entered ' + tiles[run.cells[value]] + '.';
      if (!run.cleared.includes(value)) {
        switch (run.cells[value]) {
          case 2:
            run.runes++;
            clear();
            detail = 'The stone yields a rune.';
            break;
          case 4:
            run.stability = Math.min(12, run.stability + 4);
            clear();
            detail = 'The spring mends four fractures.';
            break;
          case 6:
            run.mirror = true;
            clear();
            detail = 'The mirror will bend a path or a blow.';
            break;
          case 7:
            run.bell = true;
            clear();
            detail = 'You hear a hidden bell.';
            break;
        }
      }
    } else if (
      op === 'answer' &&
      stage === 5 &&
      !run.cleared.includes(i) &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 2
    ) {
      const correct = (value + run.seed + i) % 3 === 0;
      if (correct) {
        clear();
        detail = 'The cipher dissolves.';
      } else {
        run.stability -= 3;
        detail = 'False word. Three fractures.';
      }
    } else if (
      op === 'fight' &&
      [3, 8].includes(stage) &&
      !run.cleared.includes(i) &&
      [0, 1, 2].includes(value)
    ) {
      const mage = value === 1;
      spend(actor, mage, mage ? current.magicCost : current.stepCost);
      const effective = value === intent(run);
      const stat = mage ? actor.int : value === 0 ? actor.dex : actor.str;
      const power =
        (effective ? 4 : 1) +
        Math.min(3, Math.floor((stat || 0) / 55)) +
        (run.passage && stage === 8 ? 1 : 0);
      if (!effective) {
        if (run.mirror) run.mirror = false;
        else run.stability -= stage === 8 ? 3 : 2;
      }
      if (stage === 3) clear();
      else run.bossHp = Math.max(0, run.bossHp - power);
      detail =
        ['Parry', 'Dispel', 'Strike'][value] +
        ' / ' +
        (effective ? 'countered' : 'glancing') +
        ' / ' +
        power +
        ' power.';
      if (run.bossHp === 0 && run.stability > 0) {
        clear();
        run.completed = true;
        run.ending =
          run.bell && run.mirror
            ? 'The two skies reunited'
            : run.bell
              ? 'The lost choir returns'
              : run.mirror
                ? 'The silver road opens'
                : 'The library sleeps again';
        if (run.passage) run.ending = 'The ferrier sails home · ' + run.ending;
        detail = run.ending;
      }
      run.turn++;
    } else throw Error('That path is sealed.');
    if (group) {
      run.contributors ??= [];
      if (!run.contributors.includes(identity(actor))) run.contributors.push(identity(actor));
    }
    run.log.push(detail);
    run.log = run.log.slice(-6);
    run.revision++;
    actor.client?.send?.(
      playSound({ soundId: run.completed ? 0x1f3 : 0x55, x: actor.x, y: actor.y, z: actor.z }),
    );
  }
  return { view, change };
}
