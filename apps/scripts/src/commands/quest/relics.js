import { atSite } from '../system/_vesper.js';
import { mobileBySerial } from '../../_entities.js';
const SITES = [
  { title: 'The bell in the sand', x: 2876, y: 657, town: 'Vesper',
    clue: 'A green bell. Its lower lip bears the mark of a wave.',
    choices: ['Sun', 'Tide', 'Tree'], answer: 1,
    lines: ['We followed the tide', 'past a buried bell.', 'One face of the bronze', 'still wore sea-green.'] },
  { title: 'The orchard ledger', x: 640, y: 817, town: 'Empath Abbey',
    clue: 'A seed impression lies between two pressed leaves.',
    choices: ['Root', 'Wing', 'Foam'], answer: 0,
    lines: ['Beneath the abbey', 'the roots sheltered', 'a page of figures', 'and one amber seed.'] },
  { title: 'The caravan seal', x: 3713, y: 2113, town: 'Magincia',
    clue: 'Two ships face a scale above a merchant seal.',
    choices: ['Moon', 'Feather', 'Trade'], answer: 2,
    lines: ['The civic seal joins', 'the ships of our coast.', 'The old caravan rode', 'by lantern light.'] },
];

function heirs(api, state) {
  const author = state.mobile;
  const account = String(author.accountName ?? '').toLowerCase();
  if (!account) return [];
  return (state.account?.characters ?? []).slice(0, 7).map(slot => mobileBySerial(api, slot?.mobileSerial))
    .filter(m => m?.isPlayer && m !== author && String(m.accountName ?? '').toLowerCase() === account);
}

function bindLegacy(api, author, heir, archive) {
  if (archive.bound || archive.binding || archive.found.length !== SITES.length) return false;
  const pages = [
    ['A register of wrecks', 'and coastal gardens.', '', 'Recorded by', author.name, '', 'Entrusted to', heir.name],
    ...SITES.map(site => [site.title, '', ...site.lines]),
    ['Watch marks', String(author.vesperRenown?.marks ?? 0),
      'Routes completed', String(author.commissionBook?.wins ?? 0), 'May the next keeper', 'add to our story.'],
  ];
  archive.binding = true;
  try {
    const item = api.game.mobile.giveItem(heir, {
      name: 'The Amber Register', itemId: 0x0FF1, hue: 0x0489, title: 'The Amber Register',
      script: 'readable-book', author: author.name, writable: false, readOnly: true, pages,
      stackable: false, accountBound: true,
    }, { notify: false });
    if (!item) return false;
    archive.bound = { serial: item.serial, heir: heir.name, at: Date.now() };
    archive.heritage = true;
    const recipient = heir.coastalLegacy ??= { found: [] };
    recipient.heritage = true;
    recipient.mentor = author.name;
    api.world.markEntityProperties?.(author, 'mobile');
    api.world.markEntityProperties?.(heir, 'mobile');
    if (api.protocol?.containerContentUpdate) heir.client?.send?.(api.protocol.containerContentUpdate(item, item.parent));
    return true;
  } finally { delete archive.binding; }
}

function openArchive(api, state, chooseHeir = false) {
  const actor = state.mobile;
  if (!actor || state._closed) return;
  const archive = actor.coastalLegacy ??= { found: [] };
  const complete = archive.found.length === SITES.length;
  const siteIndex = SITES.findIndex((site, i) => atSite(actor, site) && !archive.found.includes(i));
  const site = SITES[siteIndex];
  const options = [actor, ...heirs(api, state)];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 535 430 }', '{ checkertrans 12 12 511 406 }'];
  const texts = [];
  const text = (x, y, value, hue = 1153) => {
    layout.push('{ text ' + x + ' ' + y + ' ' + hue + ' ' + texts.length + ' }');
    texts.push(value);
  };
  const button = (x, y, label, id) => {
    layout.push('{ button ' + x + ' ' + y + ' 4005 4007 1 0 ' + id + ' }');
    text(x + 33, y, label);
  };
  text(24, 22, 'The Amber Register   |   Coastal archaeology', 53);
  if (chooseHeir && complete && !archive.bound) {
    text(24, 61, 'Choose who receives your only copy. This is permanent.', 70);
    text(24, 86, 'Both you and your heir will learn the amber crop.');
    options.forEach((heir, i) => button(24, 121 + 34 * i, i ? heir.name : 'Keep it myself', 100 + i));
  } else {
    text(24, 58, 'Survey each site on Trammel within ten paces.', 70);
    SITES.forEach((s, i) => text(24, 95 + 31 * i,
      (archive.found.includes(i) ? '[Read] ' : '[Seek] ') + s.town + '  |  ' + s.x + ', ' + s.y + '  |  ' + s.title));
    if (archive.bound) {
      text(24, 210, 'Your register belongs to ' + archive.bound.heir + '.', 53);
    } else if (complete) {
      text(24, 210, 'Bind a family book with your field notes and service record.');
      button(24, 246, 'Choose the keeper', 2);
    } else if (site) {
      text(24, 210, 'Read the inscription   |   ' + site.title, 53);
      text(24, 240, site.clue);
      site.choices.forEach((choice, i) => button(24 + i * 152, 280, choice, 10 + i));
    } else text(24, 210, 'Stand by an unread site and refresh to study the marks.');
    if (archive.heritage) text(24, 329, 'You may now use [garden seed heritage.', 70);
    else text(24, 329, 'Record all three sites to pass on a family heirloom.', 70);
  }
  button(24, 378, chooseHeir ? 'Back' : 'Refresh', 1);
  button(416, 378, 'Close', 0);
  api.gumps.send(state, {
    definitionId: 'server:commands-quest-relics:open-archive',
    gumpId: 0x414D4252, layout: layout.join(' '), texts,
  }, ({ buttonId }) => {
    if (!buttonId || state.mobile !== actor || actor.client !== state || state._closed) return;
    if (actor.dead || actor.ghost || actor.hp <= 0) return state.sendSystemMessage('Return to life before studying relics.');
    if (buttonId === 2 && complete && !archive.bound) return openArchive(api, state, true);
    if (chooseHeir && buttonId >= 100) {
      const heir = options[buttonId - 100];
      if (!heir || (heir !== actor && !heirs(api, state).includes(heir))) return;
      const commit = () => bindLegacy(api, actor, heir, archive);
      const journal = api.world.mutationJournal;
      const bound = journal?.withWorldMeta ? journal.withWorldMeta(commit) : commit();
      state.sendSystemMessage(bound ? 'Your family register is complete.' : 'The register needs a keeper with a backpack.');
    }
    if (site && atSite(actor, site) && buttonId >= 10 && buttonId <= 12 && !archive.found.includes(siteIndex)) {
      if (buttonId - 10 === site.answer) {
        archive.found.push(siteIndex);
        api.world.markEntityProperties?.(actor, 'mobile');
        state.sendSystemMessage('Recorded. ' + site.lines.join(' '));
      } else state.sendSystemMessage('That reading does not match the inscription.');
    }
    openArchive(api, state);
  });
}

export default function register(api) {
  api.commands.register({
    name: 'relics', aliases: ['archaeology'], access: 'Player',
    help: '[relics — survey three sites, unlock a heritage seed and pass on a family book.',
    run: ({ state }) => openArchive(api, state),
  });
  return () => api.commands.unregister('relics');
}
