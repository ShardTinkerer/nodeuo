const titles = ['Vault', 'Wall', 'Rune', 'Guard', 'Spring', 'Cipher', 'Mirror', 'Bell', 'Crown', 'Gate'];
const help = {
  delve: '[delve [design code] — enter a new or player-authored labyrinth.',
  dungeon: '[dungeon — paint a maze and publish a validated design.',
  dreamwalk: '[dreamwalk — explore the library and fold paths through a mirror.',
  expedition: '[expedition — sign the guild log and supply three tides.',
};
function open(api, state, mode, code, page = 'map') {
  const actor = state.mobile;
  if (!actor || state._closed) return;
  const system = api.systems.astralArchive;
  const { run, draft, fleet, error, edition, history, completions } = system.view(actor, mode);
  const parts = ['{ page 0 }{ resizepic 0 0 5054 592 468 }{ checkertrans 10 10 572 448 }'];
  const texts = [],
    buttons = new Map();
  function line(x, y, s, w = 566 - x, hue = 1153) {
    parts.push('{ croppedtext ' + x + ' ' + y + ' ' + w + ' 23 ' + hue + ' ' + texts.length + ' }');
    texts.push(String(s));
  }
  function button(x, y, text, op, data, w = 548 - x, art = 4005) {
    const id = 101 + buttons.size;
    buttons.set(id, { op, data });
    parts.push('{ button ' + x + ' ' + y + ' ' + art + ' ' + (art + 1) + ' 1 0 ' + id + ' }');
    if (text) line(x + 35, y, text, w);
  }
  const group = mode === 'expedition';
  const heading = draft
    ? 'The mapmaker’s desk'
    : group
      ? 'The drowned crossing'
      : mode === 'dreamwalk'
        ? 'The sleeping library'
        : 'The Astral Archive';
  line(24, 22, run?.title ?? heading, 406, 53);
  line(
    24,
    54,
    draft
      ? 'Ink a safe path through sixteen rooms'
      : group
        ? fleet
          ? 'Tide ' + fleet.leg + ' / 3    ·    Crew ' + fleet.people
          : 'A four-day guild voyage'
        : run
          ? 'Runes ' + run.runes + ' / 2     ·     Stability ' + run.stability + ' / 12'
          : 'Memories collected   /   ' + completions,
    480,
    70,
  );
  if (page === 'chapter' && draft) {
    line(24, 118, 'Choose the story. Press each arrow to cycle through options.', 542, 53);
    button(24, 164, 'Climate   /   ' + ['Flood', 'Cinders', 'Starlight'][draft.climate ?? 0], 'chapter', 0);
    button(
      24,
      216,
      'Guardian   /   ' + ['The Ferryman', 'Keeper of Ash', 'The Glass Stag'][draft.guardian ?? 0],
      'chapter',
      1,
    );
    button(
      24,
      268,
      'Cipher   /   ' +
        ['A returning voice', 'A dying flame', 'An endless stream', 'Keys in a row', 'The empty room'][
          draft.puzzle ?? 0
        ],
      'chapter',
      2,
    );
    line(24, 321, 'The climate changes combat costs. Each guardian has a distinct pattern.');
    line(24, 352, 'The first cipher also guards a secret crossing.');
    button(24, 423, 'Return to the layout', 'map');
  } else if (page === 'story' && run) {
    line(24, 107, 'Chronicle   /   ' + run.environment + '   ·   ' + run.helper, 520, 53);
    // Keep this space legible on unmodified clients as well.
    line(24, 143, run.completed ? 'Daybreak' : 'Beneath the water', 520, 53);
    line(
      24,
      170,
      run.completed ? 'The bells of the abbey ring again.' : 'A lamp moves through the flooded abbey.',
    );
    line(24, 205, run.condition);
    line(24, 230, run.goal);
    line(
      24,
      255,
      run.completed
        ? run.ending
        : run.passage
          ? 'The small boat waits between the two rooms.'
          : 'The Ferryman holds a soul between two shores.',
    );
    line(24, 284, 'Last movements', 500, 53);
    run.log.forEach((s, i) => line(24, 310 + i * 25, s));
    button(24, 425, 'Back to the crossing', 'map');
  } else if (draft || run) {
    const grid = draft?.cells ?? run.grid;
    for (let i = 0; i < 16; i++) {
      const x = 22 + (i % 4) * 78,
        y = 115 + Math.floor(i / 4) * 63;
      const active = run?.here === i;
      const k = grid[i];
      const ready = draft ? i !== 0 && i !== 15 : run.choices.includes(i);
      if (ready) button(x + 13, y, '', draft ? 'paint' : 'move', i, 1, 4005);
      else if (k !== -1)
        line(
          x + 13,
          y,
          active ? 'YOU' : k === 1 ? '///' : run?.cleared.includes(i) ? 'Done' : '·',
          54,
          active ? 53 : 2101,
        );
      line(x, y + 24, titles[k] ?? '?', 72, active ? 53 : ready ? 70 : 1153);
    }
    const x = 340;
    if (draft) {
      line(x, 110, 'Brush  /  ' + titles[draft.brush], 215, 53);
      for (let i = 0; i < 8; i++)
        button(x + 110 * (i % 2), 145 + 32 * Math.floor(i / 2), titles[i], 'brush', i, 75);
      button(x, 287, 'New layout', 'shuffle');
      if (!error) button(x, 325, 'Publish this map', 'publish');
      if (edition) line(24, 376, 'Published  /  [delve ' + edition);
      button(x, 372, 'Write the story', 'chapter-page');
      line(24, 425, error ?? 'Valid route. Share the published code with other players.');
    } else {
      line(x, 109, run.stageName + '  /  room ' + (run.here + 1), 215, 53);
      if (run.completed) {
        line(x, 145, 'The final door opens.');
        if (group && fleet.leg < 3) {
          line(x, 182, 'Next tide · UTC');
          line(x, 205, new Date(fleet.sails + 86400000).toISOString().slice(0, 16).replace('T', ' '));
          button(x, 255, 'Provision and sail', 'sail');
        } else if (!run.claimed) button(x, 220, 'Keep the memory', 'claim');
        else line(x, 209, 'Recorded in your log.');
      } else if (group && (!run.contributor || fleet.people < 2)) {
        line(x, 155, 'Two guild accounts');
        line(x, 178, 'must sign this journey.');
        if (!run.contributor) button(x, 231, 'Sign the log', 'join');
      } else if (run.stability <= 0) {
        line(x, 161, 'The dream collapsed.');
        button(x, 220, 'Retry this route', 'retry');
      } else if (run.stage === 5 && !run.cleared.includes(run.here)) {
        const words = run.question.split(' ');
        let row = '',
          y = 142;
        for (const word of words) {
          if (row.length + word.length > 24) {
            line(x, y, row);
            row = '';
            y += 22;
          }
          row += word + ' ';
        }
        line(x, y, row);
        run.answers.forEach((v, i) => button(x, 221 + i * 31, v, 'answer', i));
        if (run.clue) line(x, 324, run.clue);
      } else if ([3, 8].includes(run.stage) && !run.cleared.includes(run.here)) {
        line(x, 141, run.opponent + (run.stage === 8 ? ' · ' + run.bossHp + ' HP' : ''));
        line(x, 169, 'Intent  /  ' + run.stance, 220, 53);
        button(x, 207, 'Parry a charge', 'fight', 0);
        button(x, 240, 'Dispel a ward', 'fight', 1);
        button(x, 273, 'Strike on drain', 'fight', 2);
        line(x, 314, 'Dispel costs ' + run.magicCost + ' mana.');
        line(x, 336, 'Other moves cost ' + run.stepCost + ' stam.');
      } else {
        line(x, 145, run.environment + ' · ' + run.helper);
        line(x, 176, 'Rune · unlock the crown');
        line(x, 204, 'Mirror · reflect a blow');
        line(x, 232, 'Spring · restore stability');
        line(x, 260, 'Bell · change the ending');
        if (run.canSeek) {
          if (run.needsPartner) line(x, 289, 'Wait for a second reader.');
          else button(x, 289, group ? 'Read the seal' : 'Free the ferrier', 'seek');
        } else if (run.passage) line(x, 289, 'Cipher ↔ Rune shortcut');
        else line(x, 289, 'Seek the first cipher.');
        if (run.canFold) button(x, 325, 'Fold to gate · 5 mana', 'fold');
      }
      line(24, 373, run.log.at(-1), 542, 70);
      button(24, 425, 'Refresh', 'refresh', null, 110);
      button(167, 425, 'Chronicle', 'story', null, 148);
      if (!group) button(366, 425, run.completed ? 'Close chapter' : 'Abandon chapter', 'confirm', null, 164);
    }
  } else if (group) {
    line(24, 131, 'Beyond the tide gate', 515, 53);
    line(24, 176, 'Two guild accounts share one map, a log and a guardian.');
    line(24, 206, 'Each crossing costs 5 logs, 3 bandages and 2 mandrake roots.');
    line(24, 236, 'Wait one day between crossings. Finish all three within four days.');
    line(24, 266, 'Every crew member must help on the final leg to claim a memory.');
    button(24, 333, 'Provision the first crossing', 'launch');
    button(24, 425, 'Refresh', 'refresh');
  } else {
    line(24, 130, code ? 'A sealed chart   /   ' + code : 'Where the lost books float', 534, 53);
    line(24, 170, 'Follow the arrows, gather both runes and face the crown.');
    line(24, 198, 'Read the guardian’s intent before committing mana or stamina.');
    line(24, 226, 'Carry the bell and the mirror for a different ending.');
    line(24, 254, 'The first ending each UTC day yields a tradeable keepsake.');
    button(24, 306, code ? 'Explore this design' : 'Begin the crossing', 'begin', code);
    button(24, 349, 'Make your own map', 'design');
    line(24, 425, history[0]?.ending ?? 'Enter a shared design with [delve followed by its code.');
  }
  function send(confirm = false) {
    api.gumps.send(
      state,
      {
        definitionId: 'server:astral-archive:map',
        gumpId: 0x41535452,
        layout: parts.join(' '),
        texts,
        x: 58,
        y: 58,
      },
      ({ buttonId }) => {
        if (!buttonId || state._closed || state.mobile !== actor || actor.client !== state) return;
        const command = buttons.get(buttonId);
        if (!command) return;
        const { op, data } = command;
        if (op === 'map' || op === 'story' || op === 'chapter-page')
          return open(api, state, mode, code, op === 'chapter-page' ? 'chapter' : op);
        if (op === 'design') return open(api, state, 'dungeon');
        if (op === 'confirm' && !confirm) {
          buttons.clear();
          parts.splice(1);
          texts.splice(0);
          line(24, 22, 'Close this chapter?', 480, 53);
          line(24, 145, 'You will lose this route and any unclaimed memory.');
          button(24, 210, 'Close the chapter', 'leave');
          button(24, 260, 'Return to map', 'refresh');
          return send(true);
        }
        if (op !== 'refresh') {
          try {
            system.change(actor, mode, op, data, run ?? draft);
          } catch (e) {
            state.sendSystemMessage(e.message);
          }
        }
        open(api, state, mode, op === 'leave' ? null : code, op === 'chapter' ? 'chapter' : 'map');
      },
    );
  }
  send();
}
export default function register(api) {
  for (const [name, description] of Object.entries(help)) {
    api.commands.register({
      name,
      access: 'Player',
      help: description,
      run({ state }, args = []) {
        if (name === 'delve' && args.length && !/^[a-f0-9]{12}$/i.test(args[0]))
          return state.sendSystemMessage('Use [delve or [delve followed by a twelve digit map code.');
        open(api, state, name, name === 'delve' ? args[0]?.toLowerCase() : undefined);
      },
    });
  }
  return () => {
    for (const name of Object.keys(help)) api.commands.unregister(name);
  };
}
