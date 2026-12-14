import { THEMES, ROLES, layoutSnapshot, restoreLayout, dictionaryFrom, hex, localPage, newPin, themeFor } from './voyage.js';
import { profile } from '../managers/profile-manager.js';
import { startReplay } from './voyage-replay.js';
import { world } from '../world/world.js';
import { journalManager } from '../managers/journal-manager.js';
import { FACETS } from './gumps/hud-frame.js';
import { Label } from './controls/label.js';
import { HtmlControl } from './controls/html-control.js';
import { CroppedText } from './controls/cropped-text.js';
import './styles/voyage.css';

function el(parent, tag, text, cls = '') {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (cls) element.className = cls;
  parent.append(element);
  return element;
}
function button(parent, text, action, active) {
  const b = el(parent, 'button', text);
  b.type = 'button';
  b.onclick = action;
  if (active != null) b.setAttribute('aria-pressed', String(active));
  return b;
}
function input(parent, prompt, limit, value = '') {
  const box = el(parent, 'input');
  box.setAttribute('aria-label', prompt);
  box.placeholder = prompt;
  box.maxLength = limit;
  box.value = value;
  return box;
}
function row(parent) { return el(parent, 'div', '', 'vf-row'); }
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function pickJSON(parent, text, handler, notify) {
  const file = el(parent, 'input');
  file.type = 'file';
  file.accept = '.json';
  file.hidden = true;
  file.onchange = async () => {
    try {
      const data = file.files[0];
      if (!data || data.size > 256000) throw new Error('Choose a JSON file smaller than 250 KB.');
      handler(JSON.parse(await data.text()));
    } catch (e) { notify(e.message); }
    finally { file.value = ''; }
  };
  button(parent, text, () => file.click());
}
function visibleWords(gump) {
  return gump.children.filter(c => c.node?.visible && (c instanceof Label || c instanceof CroppedText || c instanceof HtmlControl))
    .sort((a,b) => a.y - b.y || a.x - b.x)
    .map(c => c._rawText ?? c._cachedText ?? c._textObjects?.map(t => t.text).join(' '));
}
const chapters = {
  Travels: 'Places worth returning to', Pack: 'Things carried', Reader: 'Letters & conversations',
  Studio: 'Sound & pictures', Appearance: 'Make it yours',
};
const journeys = [
  ['vesper', 'The last lighthouse', 'Vesper  ·  2895, 676', 'Light the beacon before the tide turns. Bring a tinker and a black pearl.', 'vesper-night'],
  ['council','Chamber of the Seven Ports','City government','Pledge your household, patrol the streets and vote on this week’s mandate.', 'seven-ports'],
  ['commission','The noticeboard','Player commissions','Post a journey or a crafting order. The board holds the reward until delivery.', 'noticeboard'],
  ['relics','A family legacy','Coastal archaeology','Trace the relics of the coast and pass an inheritance down through your family.', 'vesper-dawn'],
  ['garden','The kitchen garden','Farming & husbandry','Tend a plot, cross-pollinate crops and supply a nearby market.', 'valley-at-dawn'],
  ['house','The drawing room','Architects & co-owners','Review changes to the current house draft together.', 'drawing-room'],
  ['mentor','The harbour families','Apprenticeship','Meet the artisans of Vesper, Yew and Magincia and learn their secrets.', 'mentor'],
  ['ports','The port gazette','News & commerce','Read what changed at the docks and how local decisions affect merchants.', 'seven-ports'],
];
const locations = p => [FACETS[p.map], p.x + ', ' + p.y].join('  ·  ');
const pageKey = () => profile.storageScope + ':voyage';
function pins() {
  try {
    const data = JSON.parse(localStorage.getItem(pageKey()));
    if (Array.isArray(data)) return data.slice(0, 60).map(p => newPin(p, p?.note, p?.picture, Number(p?.now))).filter(Boolean);
  } catch { /* unavailable storage */ }
  return [];
}

export function openFolio(service, initial = 'Travels') {
  const { ui, media, packs } = service;
  const offers = journeys.filter(([command]) => service.offered(command));
  const headings = offers.length ? { ...chapters, Shard:'Tales of the coast' } : chapters;
  const root = el(document.body, 'dialog', '', 'vf-book');
  root.setAttribute('aria-label', 'Traveler’s folio');
  const cover = el(root, 'header');
  const close = () => { root.close(); root.remove(); service.closePanel = null; media.onChange = null; };
  media.onChange = () => { if (service.lastTab === 'Studio') switchTo('Studio'); };
  service.closePanel = close;
  button(cover, '×', close).setAttribute('aria-label', 'Close folio');
  el(cover, 'small', 'NODEUO     /     TRAVELER’S FOLIO');
  const title = el(cover, 'h1');
  const tabs = el(root, 'nav');
  const content = el(root, 'section');
  const status = el(root, 'footer');
  status.setAttribute('role','status');
  const notify = msg => { status.textContent = msg; };
  const controls = new Map();
  function switchTo(page) {
    service.lastTab = page;
    const [bg, edge, accent, panel, image] = themeFor(profile.get('ui.theme'));
    for (const [k,v] of Object.entries({ bg, edge, accent, panel })) root.style.setProperty('--' + k, hex(v));
    const landscape = page === 'Travels' ? service.sceneId || 'vesper-night' : page === 'Shard' ? 'seven-ports' : image;
    cover.style.backgroundImage = 'linear-gradient(90deg, #040811ed 0%, #0610178f 45%, transparent),url("/custom/ui/' + landscape + '.webp")';
    title.textContent = headings[page];
    for (const [name, tab] of controls) tab.setAttribute('aria-pressed', String(name === page));
    content.replaceChildren();
    content.scrollTop = 0;
    notify('Private to this character on this device');
    pages[page]();
  }
  const pages = {
    Shard() {
      const grid = el(content, 'div', '', 'vf-offers');
      for (const [command, label, kind, detail, image] of offers) {
        const card = button(grid, '', () => service.openActivity(command));
        card.style.backgroundImage = 'linear-gradient(180deg,transparent 0%,#030f19da 46%,#040c13 100%),url("/custom/ui/' + image + '.webp")';
        el(card,'small',kind.toUpperCase());
        el(card,'strong',label);
        el(card,'span',detail);
      }
      notify('Choose an activity to open its shard command.');
    },
    Travels() {
      const list = pins();
      const p = world.player;
      if (!p) return;
      const here = () => ({ x: p.x, y: p.y, map: p.map ?? world.mapId ?? 0 });
      el(content, 'h2', locations(here()));
      const note = input(content, 'A name, a landmark or a memory…', 360);
      function store(rows) {
        try {
          localStorage.setItem(pageKey(), JSON.stringify(rows));
          switchTo('Travels');
        } catch { notify('Not saved. Your browser storage is full or disabled.'); }
      }
      const bar = row(content);
      function add(photo) {
        if (list.length >= 60) return notify('Your journal is full. Remove one of the 60 pages first.');
        try {
          const pin = newPin(here(), note.value, photo ? media.photo(true) : '');
          if (!pin) return notify(photo ? 'Unable to save this picture.' : 'Write a note first.');
          store([pin,...list]);
        } catch { notify('Photo unavailable in this renderer.'); }
      }
      button(bar, 'Pin location', () => add(false));
      button(bar, 'Pin with picture', () => add(true));
      button(bar, 'World map', () => { close(); service.locate(here()); });
      if (!list.length) el(content, 'p', 'Your first entry will appear here. Pictures capture the game world without the interface.');
      for (const pin of list) {
        const card = el(content, 'article');
        if (pin.picture) {
          const img = el(card, 'img');
          img.src = pin.picture;
          img.alt = locations(pin);
        }
        const body = el(card, 'div');
        el(body, 'small', new Date(pin.now).toLocaleDateString() + '   /   ' + locations(pin));
        el(body, 'p', pin.note);
        const actions = row(body);
        button(actions, 'Show on map', () => { close(); service.locate(pin); });
        button(actions, 'Remove', e => {
          if (e.currentTarget.textContent === 'Confirm removal') store(list.filter(entry => entry !== pin));
          else e.currentTarget.textContent = 'Confirm removal';
        });
      }
    },
    Pack() {
      const search = input(content, 'Search names, notes or serial numbers', 80);
      const list = el(content, 'div');
      const opened = service.snapshotBags();
      const render = () => {
        list.replaceChildren();
        const marks = profile.get('ui.itemMarks') ?? {};
        const rows = packs.list(opened, marks, search.value);
        notify(rows.length + ' items  ·  ' + opened.size + ' open containers  ·  ★ asks before lifting');
        if (!rows.length) el(list, 'p', 'Open your backpack or a chest to inspect its contents. Closed bags show their last known contents for this session.');
        let offset = 0;
        function more() {
          for (const item of rows.slice(offset, offset + 35)) {
            const card = el(list,'article');
            const left = el(card, 'div');
            el(left, 'small', (item.live ? 'OPEN' : 'LAST SEEN') + '   /   ' + item.path);
            el(left, 'strong', item.name + ' × ' + item.amount);
            const actions = row(left);
            const note = input(actions, 'Private note', 100, item.note);
            const save = favorite => {
              const next = { ...marks };
              if (favorite || note.value.trim()) next[item.mark] = { favorite, note: note.value.trim() };
              else delete next[item.mark];
              if (Object.keys(next).length > 512) return notify('You have reached the limit of 512 marked items.');
              profile.set('ui.itemMarks', next);
              render();
            };
            button(actions, 'Save', () => save(item.favorite));
            button(actions, item.favorite ? '★ Protected' : '☆ Protect', () => save(!item.favorite), item.favorite);
          }
          offset += 35;
          if (rows.length > offset) button(list,'More items', e => { e.currentTarget.remove(); more(); });
        }
        more();
      };
      search.oninput = render;
      render();
    },
    Reader() {
      const bar = row(content);
      let conversation = false;
      const query = input(content, 'Find words on this page', 80);
      const list = el(content, 'div', '', 'vf-reader');
      const render = () => {
        list.replaceChildren();
        const gump = [...ui.gumps].reverse().find(g => g.isServerLayout && g.node?.visible);
        const lines = conversation ? journalManager.history().slice(-200).reverse()
          .map(m => [m.name, m.text].filter(Boolean).join(' — ')) : gump ? visibleWords(gump) : [];
        const words = localPage(lines, service.dictionary);
        list.style.fontSize = (profile.get('ui.readSize') || 19) + 'px';
        for (const {source,gloss} of words) {
          if (!(source + gloss).toLowerCase().includes(query.value.toLowerCase())) continue;
          const line = el(list, 'p', source);
          if (gloss) el(line, 'em', gloss);
        }
        if (!list.childElementCount) el(list, 'p', 'No matching text. Open a server window or select the journal.');
        notify('Read-only  ·  ' + words.length + ' lines  ·  Dictionary format {"Hello":"Witaj"}');
      };
      button(bar, 'Top gump', () => { conversation = false; render(); });
      button(bar, 'Journal', () => { conversation = true; render(); });
      for (const sign of [-1,1]) button(bar, sign < 0 ? 'A−' : 'A+', () => {
        profile.set('ui.readSize', Math.max(14,Math.min(32, (profile.get('ui.readSize') || 19) + 2 * sign)));
        render();
      });
      pickJSON(bar, 'Dictionary', data => {
        const dictionary = dictionaryFrom(data);
        localStorage.setItem(pageKey() + ':dictionary', JSON.stringify(dictionary));
        service.dictionary = dictionary;
        render();
      }, notify);
      button(bar, 'Reset', () => {
        try { localStorage.removeItem(pageKey() + ':dictionary'); } catch { /* session only */ }
        service.dictionary = {};
        render();
      });
      query.oninput = render;
      render();
    },
    Studio() {
      el(content, 'h2', 'The Last Lighthouse of Vesper');
      const scores = row(content);
      for (const [title, key] of [['I   Night watch','vesper-nocturne'],['II   Daybreak','vesper-daybreak']]) {
        button(scores, title, () => { service.play(key); notify('Playing ' + title + '  ·  uses the Music and Master volume sliders'); });
      }
      button(scores, 'Stop score', () => service.stopScore());
      el(content,'p','Original music for the harbor, played with strings, harp, bells and a reed melody.');
      el(content,'h2','Capture the moment');
      const buttons = row(content);
      button(buttons, 'Save picture', () => {
        try { media.photo(false).toBlob(blob => { if (blob) download(blob, 'NodeUO-' + Date.now() + '.png'); }); }
        catch { notify('Capture unavailable.'); }
      });
      if (media.canRecord && !media.replay) button(buttons, media.recording ? 'Stop recording' : 'Record game', () => {
        try { media.toggle(); switchTo('Studio'); }
        catch { notify('Video recording is unavailable on this device.'); }
      }, media.recording);
      if (media.clip) button(buttons, 'Save last clip', () => download(media.clip, 'NodeUO-' + Date.now() + (media.clip.type.includes('mp4') ? '.mp4' : '.webm')));
      el(content,'p','Pictures omit the HUD. Video records the game canvas with its HUD for up to two minutes, without your microphone. Reopen Studio to save a finished clip before logout.');
      if (media.canReplay && !media.recording) {
        const replay = row(content);
        button(replay, media.replay ? 'Turn replay off' : 'Enable instant replay', () => {
          if (media.replay) media.stopReplay();
          else {
            const failed = () => {
              media.stopReplay();
              media.onChange?.();
              notify('This device could not start a VP8 replay.');
            };
            try { media.replay = startReplay(media.gc.app.canvas,failed); }
            catch { failed(); return; }
          }
          switchTo('Studio');
        },!!media.replay);
        if (media.replay) button(replay,'Save replay',()=>{
          const movie=media.replay?.snapshot();
          if (!movie) return notify('Waiting for the first frame.');
          download(movie,'NodeUO-replay-'+Date.now()+'.webm');
        });
        el(content,'p','Replay keeps up to the last 30 seconds in memory, including on-screen chat. No audio. It can reduce frame rate. Turning it off or logging out clears the buffer.');
      }
      for (const [path, name] of [['ui.storyCards','Cinematic cards and soundtracks'],['graphics.localAtmosphere','Environmental details']]) {
        const on = profile.get(path) !== false;
        button(content, name + (on ? ' · On' : ' · Off'), () => { profile.set(path,!on); switchTo('Studio'); }, on);
      }
    },
    Appearance() {
      const themes = row(content);
      for (const name of Object.keys(THEMES)) {
        const b = button(themes, name, () => {
          profile.set('ui.theme', name);
          try { localStorage.setItem('uo.login.theme', name); } catch { /* session only */ }
          switchTo('Appearance');
        }, name === (profile.get('ui.theme') ?? 'Classic'));
        b.style.borderTop = '3px solid ' + hex(themeFor(name)[2]);
      }
      el(content, 'p', 'Changes the toolbar, folio, next sign-in scene and newly opened window headings and character frames.');
      const illustrated = profile.get('ui.illustratedGumps') !== false;
      button(content, 'Illustrate NodeUO quests · ' + (illustrated ? 'On' : 'Off'), () => {
        profile.set('ui.illustratedGumps',!illustrated);
        switchTo('Appearance');
      },illustrated);
      el(content, 'h2', 'Arrange your windows');
      el(content, 'p', 'Save the positions of open client windows. Recall adapts them to your current screen.');
      const bounds = () => [ui.gumps, innerWidth, innerHeight, ui.scale];
      for (const name of ROLES) {
        const line = row(content);
        const key = 'ui.voyageLayouts.' + name;
        el(line,'strong', name);
        button(line,'Save', () => {
          const snapshot = layoutSnapshot(...bounds());
          if (!snapshot.length) return notify('Open at least one movable client window first.');
          profile.set(key, snapshot);
          switchTo('Appearance');
          notify('Saved ' + name + '  ·  ' + snapshot.length + ' windows');
        });
        const saved = profile.get(key);
        button(line, 'Recall', () => notify('Restored ' + restoreLayout(saved,...bounds()) + ' windows')).disabled = !saved?.length;
      }
      const share = row(content);
      button(share, 'Export layouts', () => download(new Blob([JSON.stringify({ version: 1, roles: profile.get('ui.voyageLayouts') ?? {} })],
        {type:'application/json'}), 'NodeUO-layouts.json'));
      pickJSON(share, 'Import layouts', data => {
        if (data.version !== 1 || !data.roles) throw new Error('Wrong file format.');
        const roles = {};
        for (const role of ROLES) {
          const rows = data.roles[role];
          if (Array.isArray(rows)) roles[role] = rows.slice(0,96).filter(s => typeof s?.id === 'string'
            && s.id.length <= 96 && [s.x,s.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
            .map(({id,x,y}) => ({id,x,y}));
        }
        if (!Object.values(roles).some(rows => rows.length)) throw new Error('No valid windows.');
        profile.set('ui.voyageLayouts', { ...profile.get('ui.voyageLayouts'), ...roles });
        switchTo('Appearance');
      }, notify);
      button(share,'Recover windows', () => ui.recoverGumps());
    },
  };
  for (const page of Object.keys(headings)) controls.set(page, button(tabs, page, () => switchTo(page)));
  root.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  root.addEventListener('cancel', e => { e.preventDefault(); close(); });
  root.addEventListener('click', e => {
    if (e.target !== root) return;
    const r = root.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  switchTo(Object.hasOwn(headings,initial) ? initial : 'Travels');
  root.showModal();
}
