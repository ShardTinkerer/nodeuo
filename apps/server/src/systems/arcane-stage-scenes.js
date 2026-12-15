import { board, city, scenery } from './arcane-stage-board.js';
import { songs } from './arcane-stage-light.js';
import { defaultPlay, sets, roles, prices, directions, scriptText } from './arcane-stage-company.js';

function watch({ token, company, session: s, m }) {
  const revision = s.revision;
  token.changed = () => company.current(m) !== s || s.revision !== revision;
}
function occupied({ texts, nav, session, label, button }) {
  const eras = session.kind === 'epochs';
  texts[1] = 'You are still on another stage';
  label(25, 118, 551, 'Leave the previous performance before accepting a new invitation.');
  button(25, 166, 264, eras ? 'Back to the harbour' : 'Back to the play', () => nav(session.kind));
  return 'Reservations last up to five minutes. Leave to release your place.';
}
function boxOffice({ company, note, m, button, label }, kind, y) {
  const shows = company.nearby(m, kind);
  const show = shows[note.choice % shows.length];
  if (!show) {
    label(343, y, 247, 'No invitations nearby.');
    button(343, y + 32, 247, kind === 'epochs' ? 'Look for a partner' : 'Find a performance', () => {
      note.choice = 0;
    });
    return false;
  }
  button(343, y, 247, 'Next   /   ' + show.host.name, () => {
    note.choice = (note.choice + 1) % shows.length;
  });
  const price = show.play && prices[show.play.price];
  if (show.play) label(343, y + 31, 247, show.play.title, 0x35);
  button(
    343,
    y + (show.play ? 61 : 34),
    247,
    price == null ? 'Enter the ruins' : price ? 'Reserve   /   ' + price + ' gold' : 'Reserve a free seat',
    () => {
      company.join(show, m);
    },
    0x59d,
  );
  return true;
}
export function epochs(g) {
  const { company, session: s, m, button, label, texts, tile, lines } = g;
  if (s && s.kind !== 'epochs') return occupied(g);
  if (!s) {
    texts[1] = 'The city of mirrors    /    Two explorers, one harbour';
    label(24, 93, 298, 'BEFORE THE TIDE', 0x35);
    board(tile, city());
    label(343, 93, 252, 'WALK BETWEEN ERAS', 0x35);
    lines(
      343,
      127,
      254,
      'Stand within six tiles of a friend. One turns mirrors. The other deciphers the ruins.',
      29,
    );
    button(
      343,
      226,
      249,
      'Invite a partner',
      () => {
        company.create(m, 'epochs');
      },
      0x59d,
    );
    button(343, 262, 249, 'Solo rehearsal', () => {
      company.create(m, 'epochs', true);
    });
    boxOffice(g, 'epochs', 327);
    return 'Each partner can earn one ink per day. Solo mode is for practice.';
  }
  watch(g);
  const future = company.side(s, m);
  texts[1] =
    (s.solved ? 'Harbour restored' : future ? 'After the tide' : 'Before the tide') +
    (s.solo ? '   /   Rehearsal' : '   /   ' + [...s.seats.keys()].map((a) => a.name).join('   +   '));
  label(
    24,
    93,
    298,
    s.solved ? 'A GATE IN THE SQUARE' : future ? 'THE DROWNED CITY' : 'THE SUN TEMPLE',
    0x35,
  );
  board(tile, city(future, s.solved));
  label(24, 367, 305, 'I   ' + directions[s.angles[0]] + '         II   ' + directions[s.angles[1]]);
  if (s.solved) {
    label(343, 99, 249, 'A city rises from the sea', 0x35);
    lines(
      343,
      149,
      247,
      'One mirror turned a century ago. The other caught a ray from tomorrow. Between them, the drowned streets return.',
      29,
    );
    if (!s.solo) label(343, 286, 247, 'Ink   ' + (m._starChart?.ink ?? 0) + ' / 8');
  } else if (!s.solo && s.seats.size < 2) {
    label(343, 105, 253, 'Waiting for the far shore', 0x35);
    lines(
      343,
      145,
      250,
      'Ask another account to open [epochs beside you and choose Enter the ruins. This invitation lasts five minutes.',
      29,
    );
  } else if (future) {
    label(343, 99, 246, 'THE INSCRIPTION', 0x35);
    label(343, 140, 246, 'I   ' + directions[s.goals[0]] + '       II   ' + directions[s.goals[1]]);
    label(343, 180, 246, 'Send the angles to the past.');
    button(343, 218, 247, 'Signal the past', () => company.change(s, m, 'hint'));
    button(343, 258, 247, 'Open the cache', () => company.change(s, m, 'open'), 0x59d);
  } else {
    label(343, 99, 246, 'ALIGN BOTH MIRRORS', 0x35);
    label(343, 142, 246, s.hint || 'Await a signal from the ruins.');
    button(343, 202, 247, 'Rotate I   /   ' + directions[s.angles[0]], () => company.change(s, m, 0));
    button(343, 246, 247, 'Rotate II   /   ' + directions[s.angles[1]], () => company.change(s, m, 1));
  }
  if (s.solo && !s.solved) button(343, 314, 247, 'Switch era', () => company.change(s, m, 'switch'));
  button(343, 366, 247, 'Leave the harbour', () => company.leave(s, m));
  return s.solved
    ? 'The gate is open. Leave to begin another voyage.'
    : 'The ruins hold the key. Signal, turn both mirrors, then open the cache.';
}

function backstage(g) {
  const { world, note, m, input, button, label, texts, company, check, melody } = g;
  const script = m._stagePlay ?? defaultPlay();
  const act = script.acts[note.act];
  texts[1] = 'Backstage   /   Write a three-act play, set the score and invite an audience';
  const save = (fn) => (read) => {
    const title = scriptText(read(1), 26);
    const line = scriptText(read(2), 66);
    script.title = title;
    act.line = line;
    fn?.();
    m._stagePlay = script;
    world.markEntityProperties(m, 'mobile');
    return 'Saved to your character.';
  };
  // Save form fields before changing a setting, so editing the music or
  // rotating the cast never loses an unfinished line.
  const cycle = (field, values) =>
    save(() => {
      act[field] = (act[field] + 1) % values.length;
    });
  label(25, 93, 282, 'TITLE    /    26 CHARACTERS', 0x35);
  input(25, 121, 282, script.title, 26);
  button(
    25,
    165,
    282,
    'Edit next act   /   ' + (note.act + 1) + ' of 3',
    save(() => {
      note.act = (note.act + 1) % 3;
    }),
  );
  label(25, 203, 282, 'LINE    /    66 CHARACTERS', 0x35);
  input(25, 230, 282, act.line, 66, 2);
  button(25, 274, 282, 'Role   /   ' + roles[act.role], cycle('role', roles));
  button(25, 306, 282, 'Set   /   ' + sets[act.set], cycle('set', sets));
  button(25, 338, 282, 'Music   /   ' + songs[act.song], cycle('song', songs));
  button(25, 370, 145, 'Audition', save(check(() => melody(m, act.song))));
  button(180, 370, 130, 'Save', save());
  label(343, 93, 241, 'BOX OFFICE', 0x35);
  button(
    343,
    126,
    247,
    'Ticket   /   ' + prices[script.price] + ' gold',
    save(() => {
      script.price = (script.price + 1) % prices.length;
    }),
  );
  const publish = (solo) => (read) => {
    save()(read);
    company.create(m, 'theatre', solo);
  };
  button(343, 165, 247, 'Start rehearsal', publish(true));
  button(343, 204, 247, 'Invite audience', publish(false), 0x59d);
  label(343, 272, 249, 'NEARBY PRODUCTIONS', 0x35);
  const offers = boxOffice(g, 'theatre', 308);
  return offers
    ? 'Reserve to pay at curtain rise. Leave the play before then to cancel.'
    : 'Three scenes of seven seconds. Stay near the director to see and hear them.';
}
export function theatre(g) {
  const { company, m, session: s, button, tile, label, texts, lines } = g;
  if (!s) return backstage(g);
  if (s.kind !== 'theatre') return occupied(g);
  watch(g);
  const director = m === s.host;
  const { play } = s,
    act = play.acts[s.act];
  texts[1] = play.title + '    /    ' + (s.solo ? 'Rehearsal' : s.host.name);
  label(25, 93, 280, sets[act.set].toUpperCase() + '    /    ' + songs[act.song], 0x35);
  const scene = scenery[act.set];
  board(tile, { style: scene.style, cells: { ...scene.cells, 24: 0 } });
  const figure = [0x2106, 0x210d, 0x2107, 0x210c, 0x2106][act.role];
  tile(150, 227, figure, [0x489, 0x59d, 0x482, 0x21, 0x35][act.role]);
  if (s.started) {
    label(343, 105, 247, 'ACT ' + (s.act + 1) + '    /    ' + roles[act.role], 0x35);
    lines(343, 151, 247, act.line, 25);
    if (!director) label(343, 305, 247, 'Ticket   ' + prices[play.price] + ' gold');
  } else {
    label(343, 105, 247, 'Seats taken   ' + (s.seats.size - 1) + ' / 16', 0x35);
    label(343, 145, 247, 'Ticket   ' + prices[play.price] + ' gold');
    if (director) {
      lines(343, 182, 246, 'Ask friends within six tiles to open [theatre and reserve seats.', 27);
      button(343, 292, 247, 'Raise the curtain', () => company.start(s, m), 0x59d);
    } else
      lines(343, 182, 246, 'Reserved. Gold is taken at curtain rise. Leave now to cancel your seat.', 26);
  }
  // Once a ticket has been bought, the score runs even if the director
  // closes the gump. Do not offer a paid show a discretionary stop button.
  if (!s.started || !director || s.solo)
    button(343, 368, 247, director ? 'End performance' : 'Leave performance', () => company.leave(s, m));
  return s.started
    ? 'Curtain falls after the third act. Stay within six tiles of the stage.'
    : 'Only the director can raise the curtain. Reservations last five minutes.';
}
