import { folio } from './living-world.js';

const position = point => point.x + ', ' + point.y;
const LANTERN_HUES = { Amber: 0x35, Pearl: 0x481, Jade: 0x48f, Ruby: 0x21 };
const TITLES = {
  wonders: 'Civic wonders', carnival: 'The Seven Bells travelling pageant',
  society: 'The unmarked door', resign: 'Surrender the seal',
};

function open(api, state, screen, index = 0) {
  const panel = folio(api, state, TITLES[screen]);
  if (!panel) return;
  const { service, actor, text, icon, button, show } = panel;
  const go = (key, selected = 0) => open(api, state, key, selected);
  const act = request => {
    const message = service.festivalAction(actor, request);
    if (message) state.sendSystemMessage(message);
    go(screen === 'resign' ? 'society' : screen, index);
  };
  if (screen === 'wonders') {
    const plans = service.projects(actor);
    const p = plans[index];
    if (p) {
      text(24, 63, p.town + '   /   ' + p.name, 53);
      text(24, 92, p.benefit, 70);
      p.costs.forEach((cost, i) => {
        text(24, 137 + 30 * i, cost.resource, 1153, 184);
        text(225, 137 + 30 * i, cost.deposited + ' / ' + cost.goal, 1153, 110);
        text(354, 137 + 30 * i, cost.deposited === cost.goal ? 'Ready' :
          p.wanted === cost.resource ? 'Collecting now' : 'Next stage', cost.deposited === cost.goal ? 70 : 53);
      });
      if (p.complete) {
        text(24, 238, 'Open to all   /   ' + position(p.position), 70);
        if (p.id === 'well' && p.near) button(24, 273, 'Rest by the grove', () => act({ action: 'rest' }));
      } else {
        text(24, 238, 'Collecting at the town square   /   ' + position(p.position), 70);
        if (!p.near) text(24, 273, 'Approach the square with five ' + p.wanted + '.');
        else if (!p.stack) text(24, 273, 'Put five plain ' + p.wanted + ' together at the top of your pack.');
        else button(24, 273, 'Donate five ' + p.wanted, () => act({ ...p, action: 'build' }));
      }
      button(24, 312, 'Other project', () => go(screen, 1 - index));
    } else text(24, 81, 'Visit a port on Trammel or Green Acres to build a landmark.');
  } else if (screen === 'carnival') {
    const game = service.carnival(actor);
    const { round, step, at, score } = game;
    text(24, 64, game.town + '   /   ' + position(game.point) + '   /   ' + game.remaining + ' min remaining', 53);
    text(24, 96, 'Next port   /   ' + game.next, 70);
    if (game.won) {
      text(24, 150, 'You have already won this performance. Enjoy the pageant!');
    } else if (!game.near) {
      text(24, 148, 'Visit the square within twelve paces to play the lanterns.');
      text(24, 178, 'Remember five colours and ring the bells in order.');
      button(24, 247, 'Check my location', () => go(screen));
    } else if (step === null) {
      text(24, 148, 'Lumi remembers every performance. Can you do the same?');
      text(24, 177, 'Match five colours in 90 seconds to win a souvenir.', 70);
      button(24, 240, 'Start the show', () => act({ action: 'begin', round }));
    } else if (score) {
      text(24, 138, 'Listen and remember the colours from left to right.', 70);
      score.forEach((bell, i) => {
        icon(47 + 102 * i, 174, 0x0a25, LANTERN_HUES[bell]);
        text(39 + 102 * i, 226, bell, 53, 92);
      });
      button(24, 280, 'Hide the score', () => act({ action: 'hide', round, at, step }));
    } else {
      text(24, 150, 'Play bell ' + (step + 1) + ' of 5', 70);
      game.bells.forEach((bell, note) => {
        icon(54 + note * 129, 184, 0x0a25, LANTERN_HUES[bell]);
        button(24 + note * 129, 244, bell, () => act({ action: 'note', round, at, step, note }), 129);
      });
    }
  } else if (screen === 'resign') {
    text(24, 100, 'Resigning removes your rank and all completed watches.', 53);
    button(24, 184, 'Resign permanently', () => act({ action: 'resign', order: index }), 258);
    button(298, 184, 'Stay', () => go('society'));
  } else {
    const r = service.society(actor);
    if (r.member) {
      const { id, duties } = r.member;
      const rank = duties >= 7 ? 'Keeper' : duties >= 3 ? 'Warden' : 'Initiate';
      text(24, 62, r.orders[id] + '   /   ' + rank + '   /   ' + duties + ' watches', 53);
      text(24, 95, r.chamber ? r.town + '   /   ' + position(r.chamber) + '   /   21:00 - 06:00' : 'Visit a town.', 70);
      if (r.night && r.chamber) button(24, 131, 'Stand watch', () => act({ action: 'watch', order: id }), 203);
      button(318, 131, 'Return your seal', () => go('resign', id));
      text(24, 176, 'Private roll   /   last four watches', 53);
      r.messages.forEach((m, i) => text(24, 205 + i * 28, m.town + '   /   ' + m.name));
    } else if (r.clue) {
      text(24, 62, r.orders[r.order] + '   /   cipher of admission', 53);
      text(24, 96, 'After dark at ' + r.target + '    ' + position(r.chamber) + '   /   21:00 - 06:00', 70);
      text(24, 140, r.clue);
      r.choices.forEach((choice, answer) => button(24 + 150 * answer, 191, choice,
        () => act({ action: 'solve', answer, at: r.at }), 140));
      text(24, 258, 'The seal lasts thirty minutes. A wrong answer breaks it.', 70);
    } else if (r.square) {
      text(24, 62, 'Request an invitation in ' + r.town + '   /   ' + position(r.square), 53);
      text(24, 107, 'When night falls, solve the cipher at the hidden door.');
      text(24, 135, 'Keep watch to rise through the order and sign its private roll.', 70);
      r.orders.forEach((order, i) => button(24, 193 + 42 * i, order, () => act({ action: 'seek', order: i })));
    } else text(24, 80, 'Ask in one of the Seven Ports on Trammel or in Green Acres.');
  }
  button(24, 359, 'Wonders', () => go('wonders'), 154);
  button(197, 359, 'Carnival', () => go('carnival'), 154);
  button(378, 359, 'Societies', () => go('society'));
  show();
}

export function visitFestival(api, state, item) {
  const screen = api.systems?.livingWorld?.festivalMarker(state.mobile, item);
  if (screen) open(api, state, screen);
}

export default function register(api) {
  const commands = [
    ['wonders', 'Supply shared landmarks and use their public services.'],
    ['carnival', 'Find the travelling pageant and play its bells.'],
    ['society', 'Seek a cipher, attend an initiation or stand watch.'],
  ];
  for (const [command, label] of commands) {
    api.commands.register({ name: command, access: 'Player', help: '[' + command + ' — ' + label,
      run: ({ state }) => open(api, state, command) });
  }
  return () => { for (const [name] of commands) api.commands.unregister(name); };
}
