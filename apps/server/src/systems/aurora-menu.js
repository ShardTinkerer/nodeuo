import { currentSong, playSong, motif, voices } from './aurora.js';
import { online, inform, transaction } from './frontier-common.js';

export function createAurora(ctx) {
  const { world } = ctx,
    menus = new WeakMap();
  let sequence = 0;
  function act(m, op) {
    try {
      return transaction(world, () => playSong(world, m, op));
    } catch (error) {
      return error.message;
    }
  }
  function open(state, show = false, notice = '') {
    const m = state.mobile;
    if (!online(world, m)) return;
    const s = currentSong(world);
    if (!s || s.expires <= Date.now())
      return inform(m, 'No circle is singing. Wait for the northern lights.');
    const phase = s.phase,
      done = phase === 3;
    const lines = [],
      layout = [
        '{ page 0 }{ resizepic 0 0 5054 558 390 }{ checkertrans 10 10 538 370 }{ gumppic 22 17 10460 }',
      ];
    const put = (x, y, w, text, hue = 1153) =>
      layout.push(`{ croppedtext ${x} ${y} ${w} 24 ${hue} ${lines.push(text) - 1} }`);
    put(
      65,
      21,
      465,
      'THE NORTHERN LIGHTS    /    ' + (done ? 'Coda' : 'Phrase ' + (phase + 1) + ' of 3'),
      53,
    );
    put(
      29,
      68,
      500,
      (s.map ? 'Trammel' : 'Felucca') +
        '   /   ' +
        s.x +
        ', ' +
        s.y +
        '    ·    ' +
        Math.ceil((s.expires - Date.now()) / 1000) +
        's left',
      70,
    );
    const score = motif(s.seed).slice(0, Math.min(5, 3 + phase));
    put(
      29,
      97,
      500,
      done
        ? 'You hear the last echoes over the snow.'
        : 'Listen, then repeat the notes in order. Play together or solo.',
    );
    put(
      29,
      126,
      500,
      score.map((n, k) => (done || show || k < s.step ? voices[n] : '?')).join('   ·   '),
      53,
    );
    put(
      29,
      155,
      500,
      done
        ? 'Look north after nightfall.'
        : 'Notes played    ' + s.step + ' / ' + score.length + '    ·    Missed notes keep your progress.',
    );
    put(
      29,
      184,
      500,
      done ? 'Performers    ' + s.players.length : 'West   Tide         North   Star         East   Dawn',
    );
    put(
      29,
      221,
      510,
      notice ||
        (done ? 'Each performer may keep one shard.' : 'Double-click a crystal or use the controls below.'),
      70,
    );
    const buttons = new Map();
    function button(op, label) {
      const i = buttons.size,
        x = 27 + (i % 2) * 254,
        y = 262 + Math.floor(i / 2) * 34;
      const id = (sequence = (sequence % 0x3ffffffe) + 1);
      layout.push(`{ button ${x} ${y} 4005 4007 1 0 ${id} }`);
      put(x + 35, y, 213, label, 53);
      buttons.set(id, op);
    }
    if (!done) {
      voices.forEach((v, i) => button(i, 'Play ' + v));
      button('listen', 'Listen');
      button('score', show ? 'Hide score' : 'Show score');
    } else if (s.players.includes(m.serial) && !s.paid.includes(m.serial)) button('claim', 'Collect shard');
    button('read', 'Read circle');
    menus.set(state, buttons);
    ctx.scriptRuntime.api.gumps.send(
      state,
      {
        definitionId: 'server:world:northern-lights',
        gumpId: 0x534b5953,
        x: 36,
        y: 84,
        layout: layout.join(' '),
        texts: lines,
        lifetimeMs: 90000,
      },
      (reply) => {
        if (menus.get(state) !== buttons || state.mobile !== m || !online(world, m)) return;
        menus.delete(state);
        const op = buttons.get(reply?.buttonId);
        if (op === undefined) return;
        if (currentSong(world) !== s || phase !== s.phase)
          return open(state, show, 'The song has changed. Read the new score.');
        if (op === 'read' || op === 'score') return open(state, op === 'score' ? !show : show);
        open(state, show, act(m, op));
      },
    );
  }
  ctx.commands.register({
    name: 'aurora',
    access: 'Player',
    help: '[aurora opens the score of the singing crystals.',
    run: ({ state }) => open(state),
  });
  return {
    use(state, serial) {
      const s = currentSong(world);
      if (!s || !state.mobile) return false;
      const i = s.stones.findIndex((p) => p.serial === serial);
      if (i < 0) return false;
      if (s.phase === 3) open(state);
      else {
        const step = s.step;
        const msg = act(state.mobile, i);
        if (step === s.step) inform(state.mobile, msg);
      }
      return true;
    },
    dispose() {
      ctx.commands.unregister('aurora');
    },
  };
}
