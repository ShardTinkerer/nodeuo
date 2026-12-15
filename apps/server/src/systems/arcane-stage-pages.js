import { manaUpdate } from '@uo/protocol';
import { ready, skyAt, requireThat, sendGlass } from './arcane-stage-light.js';
import { newPattern, newRooms, readPattern } from './arcane-stage-projects.js';
import { prism, clockwork, demesne, observatory } from './arcane-stage-workshop.js';
import { epochs, theatre } from './arcane-stage-scenes.js';

const chapters = {
  prism: ['Glass', 'The Glass Atelier', prism],
  clockwork: ['Wires', 'The Clockwork Bench', clockwork],
  demesne: ['House', 'The Folded House', demesne],
  epochs: ['Eras', 'Harbour of Two Ages', epochs],
  observatory: ['Sky', 'The Observatory', observatory],
  theatre: ['Stage', 'The Lantern Theatre', theatre],
};
const controls = (note) => {
  const layout = ['{ page 0 }{ resizepic 0 0 5054 620 502 }{ checkertrans 10 10 600 482 }'];
  const texts = [],
    buttons = new Map();
  function label(x, y, w, value, hue = 1152) {
    layout.push(`{ croppedtext ${x} ${y} ${w} 23 ${hue} ${texts.push(String(value)) - 1} }`);
  }
  function button(x, y, w, name, fn, hue = 1152) {
    // A delayed reply to a prior act can never purchase a ticket or
    // consume a scroll on the new page. Keep zero for closing.
    const id = 1000 + (note.nextId = ((note.nextId ?? 0) % 0x3ffffffe) + 1);
    buttons.set(id, fn);
    layout.push(`{ button ${x} ${y} 4005 4006 1 0 ${id} }`);
    label(x + 33, y + 1, w - 33, name, hue);
  }
  function input(x, y, w, value, limit, id = 1) {
    layout.push(
      `{ resizepic ${x} ${y} 9350 ${w} 28 }{ textentrylimited ${x + 5} ${y + 3} ${w - 10} 22 0 ${id} ${texts.push(value) - 1} ${limit} }`,
    );
  }
  function tile(x, y, art, hue = 0) {
    layout.push(hue ? `{ tilepichue ${x} ${y} ${art} ${hue} }` : `{ tilepic ${x} ${y} ${art} }`);
  }
  function lines(x, y, width, value, n = 34, hue = 1152) {
    let line = '';
    for (const word of String(value).split(' ')) {
      if (line && line.length + word.length > n) {
        label(x, y, width, line, hue);
        y += 22;
        line = '';
      }
      if (word.length > n) {
        for (let i = 0; i < word.length; i += n) {
          label(x, y, width, word.slice(i, i + n), hue);
          y += 22;
        }
      } else line += (line ? ' ' : '') + word;
    }
    if (line) label(x, y, width, line, hue);
  }
  return { label, button, input, tile, lines, texts, layout, buttons };
};

// Standard layout primitives and 0xB1 replies are authoritative. Only a
// live matching entry may repaint an open spectator window. A closed
// window, another character or a replacement gump is never resurrected.
export function createStageWindows(ctx) {
  const { world, dayNight, company, projects } = ctx;
  const notebooks = new WeakMap(),
    live = new Map(),
    tuning = new WeakMap();
  function attune(m) {
    requireThat(m._starChart?.ink > 0, 'Distil one drop of stellar ink first.');
    requireThat(!(tuning.get(m)?.end > Date.now()), 'You are already attuned.');
    m._starChart.ink--;
    world.markEntityProperties(m, 'mobile');
    tuning.set(m, { remaining: 3, client: m.client, end: Date.now() + 300000 });
  }
  function cast({ player: m }) {
    const v = tuning.get(m);
    if (!v || !ready(world, m) || v.client !== m.client || v.end <= Date.now() || !(m.mana < m.manaMax))
      return;
    if (!--v.remaining) tuning.delete(m);
    m.mana = Math.min(m.mana + 2, m.manaMax);
    world.markMobileVitals?.(m);
    m.client.send(manaUpdate({ serial: m.serial, current: m.mana, max: m.manaMax }));
    sendGlass(
      m,
      [
        [m.x, m.y, m.z, 3, 2],
        [m.x, m.y + 1, m.z, 0, 1],
      ],
      'tide',
    );
  }
  world.events?.on?.('spell:resolved', cast);
  world.events?.on?.('schema:cast', cast);
  function open(state, mode, gumps) {
    const m = state.mobile;
    if (!ready(world, m) || m.client !== state || !Object.hasOwn(chapters, mode))
      return state.sendSystemMessage('A living adventurer must open this atelier.');
    const h = projects.home(m);
    const glass = h?.ownerSerial === m.serial && projects.plan(h)?.glass;
    let note = notebooks.get(state);
    if (!note || note.m !== m) {
      note = {
        m,
        draft: glass ? readPattern(glass.draft) : newPattern(),
        sample: 12,
        rooms: newRooms(),
        floor: 0,
        pos: 24,
        brush: 1,
        fixture: 0,
        scroll: 0,
        act: 0,
        choice: 0,
        scoreAt: 0,
      };
      notebooks.set(state, note);
    }
    note.mode = mode;
    note.choice = 0;
    paint(state, note, gumps);
  }
  function paint(state, note, gumps, message = '') {
    const { mode, m } = note;
    const now = Date.now();
    const token = { state, note, m, gumps, expires: now + 90000 };
    note.token = token;
    live.delete(state);
    const sky = skyAt(dayNight, now, m.map);
    const g = controls(note);
    const h = projects.home(m);
    const session = company.current(m);
    const shown = chapters[mode];
    g.label(24, 16, 480, shown[1], 0x35);
    g.label(24, 44, 556, '');
    const nav = (key) => {
      note.mode = key;
      note.choice = 0;
    };
    const check = (fn) => () => {
      requireThat(Date.now() >= note.scoreAt, 'Wait for the last echo.');
      note.scoreAt = Date.now() + 2000;
      fn();
    };
    const model = { ...ctx, ...g, h, m, now, sky, note, session, tuning, attune, nav, check, token, live };
    let help = '';
    try {
      help = shown[2](model);
    } catch (e) {
      message = e.message;
    }
    if (message) state.sendSystemMessage?.(message);
    g.label(24, 419, 567, message || help || 'Choose another page to continue.', 0x35);
    Object.entries(chapters).forEach(([name, [label]], idx) => {
      g.button(20 + idx * 98, 458, 94, label, () => nav(name), name === mode ? 0x59d : 1152);
    });
    const id = gumps.send(
      state,
      {
        definitionId: 'server:housing:arcane-stage',
        gumpId: 0x41524353,
        x: 10,
        y: 15,
        layout: g.layout.join(' '),
        texts: g.texts,
        lifetimeMs: 90000,
      },
      (reply) => {
        if (note.token !== token || !ready(world, m) || state.mobile !== m || m.client !== state) return;
        live.delete(state);
        note.token = null;
        const act = g.buttons.get(reply?.buttonId);
        if (!act || Date.now() > token.expires) return;
        let result = '';
        try {
          const value = act((id) => reply.textEntries?.find?.((e) => e.entryId === id)?.text);
          if (typeof value === 'string') result = value;
        } catch (e) {
          result = e.message;
        }
        paint(state, note, gumps, result);
      },
    );
    token.entry = state.activeGumps?.get(id);
    if (token.entry && token.changed) live.set(state, token);
  }
  function tick(now) {
    for (const [state, t] of [...live]) {
      if (
        state.activeGumps?.get(0x41524353) !== t.entry ||
        now >= t.expires ||
        !ready(world, t.m) ||
        t.m.client !== state ||
        t.note.token !== t
      )
        live.delete(state);
      else if (t.changed(now)) paint(state, t.note, t.gumps);
    }
  }
  return { open, tick };
}
