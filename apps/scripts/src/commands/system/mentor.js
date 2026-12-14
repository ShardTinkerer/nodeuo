import { FAMILY, completeLesson, conversation, respond } from './_families.js';
import { PORTS, portNews } from './_port-news.js';

function speak(api, state, page = 'meet', offset = 0, pending = null) {
  const actor = state.mobile;
  if (!actor || state._closed) return;
  const { local, here, record, lines, choices } = conversation(api, actor);
  const revision = record.revision;
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 562 458 }', '{ checkertrans 12 12 538 434 }'];
  const texts = [];
  const controls = new Map();
  const text = (x, y, value, hue = 1153, width = 535 - x) => {
    layout.push('{ croppedtext ' + x + ' ' + y + ' ' + width + ' 22 ' + hue + ' ' + texts.length + ' }');
    texts.push(value);
  };
  const button = (x, y, label, callback, width = 160) => {
    const id = controls.size + 1;
    controls.set(id, callback);
    layout.push('{ button ' + x + ' ' + y + ' 4005 4007 1 0 ' + id + ' }');
    text(x + 33, y, label, 1153, width - 33);
  };
  const act = request => {
    const journal = api.world.mutationJournal;
    const commit = () => respond(api, actor, request);
    state.sendSystemMessage(journal?.withWorldMeta ? journal.withWorldMeta(commit) : commit());
    speak(api, state);
  };
  const news = page === 'ports';
  text(24, 19, news ? 'Gazette of the Seven Ports' : 'The Harbour Families', 53);
  text(24, 50, news ? 'Council decisions, open routes and market reports'
    : 'Trust   |   ' + FAMILY.map((m, i) => m.name + ' ' + record.trust[i]).join('    /    '), 70);
  if (news) {
    const city = PORTS[offset];
    const lines = portNews(api, city);
    text(24, 88, city + '    /    ' + (offset + 1) + ' of ' + PORTS.length, 53);
    if (!lines.length) text(24, 134, 'No fresh news. Visit the district to join [council.');
    lines.forEach((value, i) => text(24, 127 + i * 32, value));
    button(24, 351, 'Previous', () => speak(api, state, page, (offset + PORTS.length - 1) % PORTS.length));
    button(201, 351, 'Refresh', () => speak(api, state, page, offset));
    button(373, 351, 'Next', () => speak(api, state, page, (offset + 1) % PORTS.length));
  } else if (pending) {
    text(24, 98, 'Your decision is permanent', 53);
    text(24, 137, pending.action === 'peace'
      ? 'Both workshops will recognise your family seal.'
      : 'Your master will refuse to certify your work.');
    text(24, 166, 'Your name and the verdict will reach the rumour roll.');
    text(24, 195, 'Your private conversations stay between you.');
    button(24, 266, 'Confirm decision', () => act(pending), 233);
    button(290, 266, 'Reconsider', () => speak(api, state));
  } else if (page === 'rumors') {
    const rumors = api.world._harbourRumors?.lines ?? [];
    text(24, 88, 'News from the three workshops', 53);
    if (!rumors.length) text(24, 132, 'No public decisions yet. Visit Owyn or Annette.');
    rumors.slice(offset, offset + 4).forEach(({ at, tale, name }, index) => {
      text(24, 127 + index * 56, new Date(at).toISOString().slice(0, 10) + '   |   ' + name, 70);
      text(24, 151 + index * 56, tale);
    });
    if (offset > 0) button(24, 357, 'Newer', () => speak(api, state, page, offset - 4));
    if (offset + 4 < rumors.length) button(345, 357, 'Older', () => speak(api, state, page, offset + 4));
  } else if (page === 'memory') {
    text(24, 88, 'Your private journal', 53);
    if (!record.memory.length) text(24, 129, 'Begin by choosing a teacher from either workshop.');
    record.memory.forEach((value, i) => text(24, 125 + 31 * i, value));
  } else {
    text(24, 87, local ? local.name + '   |   ' + local.town + '   |   ' + here.channel : 'Letters of introduction', 53);
    lines.forEach((value, i) => text(24, 122 + 26 * i, value));
    choices.forEach(({ action, label, serial }, i) => button(24 + i * 254, 273, label, () => {
      const request = { id: here.id, revision, action, serial };
      if (action === 'testify' || action === 'peace') speak(api, state, 'meet', 0, request);
      else act(request);
    }, 249));
    FAMILY.forEach((m, i) => {
      const x = 24 + i * 173;
      text(x, 330, m.name + ' | ' + m.town, 70, 170);
      text(x, 354, m.x + ', ' + m.y);
    });
  }
  button(24, 409, 'Talk', () => speak(api, state), 104);
  button(139, 409, 'Journal', () => speak(api, state, 'memory'), 126);
  button(263, 409, 'Rumours', () => speak(api, state, 'rumors'), 120);
  button(386, 409, 'Ports', () => openPorts(api, state), 101);
  layout.push('{ button 490 409 4017 4019 1 0 0 }');
  api.gumps.send(state, {
    definitionId: 'server:commands-system-mentor:speak',
    gumpId: 0x4B494E53, layout: layout.join(' '), texts,
  }, ({ buttonId }) => {
    if (state.mobile !== actor || actor.client !== state || state._closed) return;
    controls.get(buttonId)?.();
  });
}

function openPorts(api, state) {
  const city = api.systems?.maginciaPlants?.district?.(state.mobile);
  speak(api, state, 'ports', Math.max(0, PORTS.indexOf(city)));
}

export default function register(api) {
  api.commands.register({
    name: 'mentor', aliases: ['kin'], access: 'Player',
    help: '[mentor — join a family workshop, hear its secrets and earn a maker’s seal.',
    run: ({ state }) => speak(api, state),
  });
  api.commands.register({
    name: 'rumors', aliases: ['rumours'], access: 'Player',
    help: '[rumors — news of the three harbour families.',
    run: ({ state }) => speak(api, state, 'rumors'),
  });
  api.commands.register({
    name: 'ports', aliases: ['townnews'], access: 'Player',
    help: '[ports — current public news about the seven councils, regional farms and trade routes.',
    run: ({ state }) => openPorts(api, state),
  });
  api.lifecycle?.event?.(api.events, 'craft:completed', event => completeLesson(api, event));
  return () => {
    api.commands.unregister('mentor');
    api.commands.unregister('rumors');
    api.commands.unregister('ports');
  };
}
