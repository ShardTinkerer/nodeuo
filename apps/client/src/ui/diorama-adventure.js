import { attachBenchmark } from './diorama-benchmark.js';
import { profile } from '../managers/profile-manager.js';
import { activeIcons } from '../managers/active-icons-manager.js';
import { party as partyManager } from '../managers/party-manager.js';
import { net } from '../net/net-client.js';
import { buildStatusRequest } from '../net/outgoing.js';
import './styles/diorama-adventure.css';

const windows = [
  ['backpack', 'Backpack', 'B'],
  ['paperdoll', 'Equipment', 'P'],
  ['status', 'Attributes', 'I'],
  ['skills', 'Skills', 'K'],
  ['spellbook', 'Spellbook', 'N'],
  ['actionbar', 'Action bar', 'Z'],
  ['buffs', 'Effects'],
  ['quests', 'Quests'],
  ['journal', 'Journal', 'J'],
  ['minimap', 'Radar'],
  ['worldmap', 'World map'],
  ['party', 'Party'],
  ['macros', 'Macros'],
  ['house', 'House tools'],
  ['options', 'Options'],
];
const defaults = {
  fov: 65,
  sensitivity: 100,
  gait: 100,
  invert: false,
  quality: 'auto',
  scale: 100,
  look: false,
  minimal: false,
  motion: true,
  flashes: true,
  closeFocus: false,
  frameHero: false,
  horizon: true,
};
const commands = [
  ['Companions', 'all follow me', 'all stay', 'all guard me', 'all stop', 'stable', 'claim'],
  ['Town', 'bank', 'vendor buy', 'vendor sell', 'train', 'guards'],
  ['Helm', 'forward', 'slow forward', 'turn left', 'turn right', 'stop', 'drop anchor', 'raise anchor'],
];
const quality = ['auto', 'low', 'medium', 'high', 'ultra', 'cinematic'];
export function mountAdventure({ root, overlay, chat, pause, configure, world, deck, shoulder, replay }) {
  const panel = document.createElement('aside');
  panel.className = 'd-kit';
  panel.hidden = true;
  root.appendChild(panel);
  const nav = root.querySelector('nav');
  nav.insertAdjacentHTML(
    'afterbegin',
    '<button data-kit aria-expanded="false" title="Character, world and display (Tab)">Adventure</button>',
  );
  const toggle = nav.querySelector('[data-kit]');
  const settings = { ...defaults };
  const saved = profile.get('ui.diorama') ?? {};
  for (const k in settings) if (typeof saved[k] === typeof defaults[k]) settings[k] = saved[k];
  if (saved.gait == null && saved.bob === false) settings.gait = 0;
  if (!quality.includes(settings.quality)) settings.quality = 'auto';
  const ranges = [
    ['fov', 'Vertical field of view', 48, 96],
    ['sensitivity', 'Mouse sensitivity', 35, 200],
    ['gait', 'Footstep motion', 0, 150],
    ['scale', 'HUD scale', 80, 125],
  ];
  for (const [k, , a, b] of ranges)
    settings[k] = Math.min(b, Math.max(a, Number.isFinite(settings[k]) ? settings[k] : defaults[k]));
  const flags = [
    ['invert', 'Invert vertical look'],
    ['look', 'Turn to speakers'],
    ['minimal', 'Compact HUD'],
    ['motion', 'Ambient motion'],
    ['flashes', 'Weather flashes'],
    ['closeFocus', 'Widen view in close combat'],
    ['frameHero', 'Center character with hidden HUD (T then H)'],
    ['horizon', 'Distant terrain'],
  ];
  panel.innerHTML = `<div class="d-kit-title">Adventurer’s kit<button aria-label="Close adventure menu" data-dismiss>×</button></div>
    <div class="d-pages"><button data-tab="Character">Character</button><button data-tab="Speech">Speech</button><button data-tab="Display">Display</button></div>
    <div data-page="Character"><div class="d-k-grid">${windows
      .map(
        ([k, label, code]) =>
          `<button data-window="${k}">${label}${code ? '<kbd>' + code + '</kbd>' : ''}</button>`,
      )
      .join('')}</div>
    <button data-observe>Bestiary &amp; wardrobe · 2D / 3D</button>
    <p>Right-click a person for their menu. Double-click to use. Alt-click to inspect a creature. Shift-click ground to walk or an item to lift it. M captures the mouse. Alt frees it.</p></div>
    <div data-page="Speech"><p>Choose a phrase, then press Enter to say it. The shard decides who can hear you.</p>
    ${commands
      .map(
        ([label, ...lines]) =>
          `<h4>${label}</h4><div class="d-k-grid">${lines
            .map((line) => `<button data-say="${line}">${line}</button>`)
            .join('')}</div>`,
      )
      .join('')}</div>
    <div data-page="Display"><button data-rig>T · Switch shoulder view</button>
    <div class="d-studio-controls"><label>2D + 3D<select data-preset><option value="" disabled selected>Choose profile</option></select></label>
    <div><button data-benchmark>Measure 4 s</button> <button data-record>Record replay</button> <button data-replay disabled>Director</button></div>
    <small data-metrics role="status">Measure in a busy area before choosing a profile.</small><small data-duration></small></div>
    <label>Detail<select name="quality">${quality.map((name) => `<option>${name}</option>`).join('')}</select></label>
    ${ranges.map(([k, label, min, max]) => `<label>${label}<b></b><input name="${k}" type="range" min="${min}" max="${max}"></label>`).join('')}
    ${flags.map(([k, label]) => `<label>${label}<input type="checkbox" name="${k}"></label>`).join('')}
    <small data-perf></small><button data-report>Save local model report</button></div>`;
  function apply() {
    root.classList.toggle('d-compact', settings.minimal);
    root.style.setProperty('--d-scale', String(settings.scale / 100));
    configure(settings);
  }
  for (const el of panel.querySelectorAll('input[name],select[name]')) {
    if (el.type === 'checkbox') el.checked = settings[el.name];
    else el.value = settings[el.name];
    const label = el.parentElement.querySelector('b');
    if (label) label.textContent = el.value;
    el.oninput = () => {
      settings[el.name] = el.type === 'checkbox' ? el.checked : label ? +el.value : el.value;
      if (label) label.textContent = el.value;
      apply();
    };
    el.onchange = () => profile.set('ui.diorama', { ...settings });
  }
  const benchmark = attachBenchmark(panel, settings, profile, apply);
  const record = panel.querySelector('[data-record]'),
    watch = panel.querySelector('[data-replay]');
  function recorder() {
    if (!replay) return;
    record.textContent = replay.recording ? 'Stop recording' : 'Record replay';
    watch.disabled = !replay.ready;
    panel.querySelector('[data-duration]').textContent = replay.label;
  }
  recorder();
  function page(name) {
    for (const el of panel.querySelectorAll('[data-page]')) el.hidden = el.dataset.page !== name;
    for (const el of panel.querySelectorAll('[data-tab]'))
      el.setAttribute('aria-pressed', String(el.dataset.tab === name));
  }
  function dismiss() {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    root.focus({ preventScroll: true });
  }
  function open(kind) {
    dismiss();
    pause();
    if (!overlay.open(kind))
      deck.tell(kind === 'house' ? 'Start design mode at your house sign first.' : 'Window unavailable.');
  }
  toggle.onclick = () => {
    if (!panel.hidden) return dismiss();
    pause();
    root.classList.remove('view-open');
    root.querySelector('[data-view]').setAttribute('aria-expanded', 'false');
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
  };
  panel.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    if (d.benchmark != null) return;
    if (d.record != null) {
      replay?.toggle();
      recorder();
      return;
    }
    if (d.replay != null) {
      dismiss();
      pause();
      replay?.open();
      return;
    }
    if (d.report != null) {
      const report = new Blob([JSON.stringify(overlay.diagnostics(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(report);
      a.download = 'nodeuo-3d-coverage.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return;
    }
    if (d.tab) return page(d.tab);
    dismiss();
    if (d.observe != null) {
      pause();
      const target = Number(root.dataset.aim);
      import('./field-glass.js').then(({ openGlass }) => {
        if (root.isConnected) openGlass(target);
      });
      return;
    }
    if (d.window) open(d.window);
    if (d.say) chat.open(d.say);
    if (d.rig != null) shoulder();
  };
  const line = document.createElement('button');
  line.className = 'd-burden';
  line.onclick = () => open('buffs');
  root.querySelector('.d-vitals').appendChild(line);
  const death = document.createElement('div');
  death.className = 'd-return';
  death.hidden = true;
  root.appendChild(death);
  const dismissReturn = document.createElement('button');
  dismissReturn.type = 'button';
  dismissReturn.textContent = '×';
  dismissReturn.setAttribute('aria-label', 'Dismiss return marker');
  dismissReturn.onclick = () => {
    world.lastFall = null;
    death.hidden = true;
    root.focus({ preventScroll: true });
  };
  page('Character');
  apply();
  if (world.player?.serial && world.player.weight == null)
    net.send(buildStatusRequest(world.player.serial, 4));
  let next = 0;
  return {
    settings,
    benchmark,
    dismiss,
    get active() {
      return !panel.hidden;
    },
    key(e) {
      if (e.code === 'Tab' && !e.repeat && (panel.hidden || !panel.contains(e.target))) {
        toggle.onclick();
        if (!panel.hidden) panel.querySelector('[data-dismiss]').focus();
        return true;
      }
      if (!panel.hidden && e.key === 'Escape') {
        dismiss();
        return true;
      }
      const kind = windows.find((row) => row[2] && 'Key' + row[2] === e.code)?.[0];
      if (!kind || e.repeat) return false;
      open(kind);
      return true;
    },
    update(now, dead, stats) {
      if (next > now) return;
      next = now + 490;
      if (!panel.hidden) recorder();
      const p = world.player,
        buffs = activeIcons.list(),
        n = partyManager.size();
      const label = [
        p.weight != null ? 'Load ' + p.weight + ' / ' + (p.weightMax ?? p.maxWeight ?? '—') : '',
        'Effects ' + buffs.length,
        n ? 'Party ' + n : '',
      ]
        .filter(Boolean)
        .join('   ·   ');
      if (line.textContent !== label) line.textContent = label;
      line.title = buffs.map((b) => b.title || b.name || 'Active effect').join(', ') || 'View active effects';
      const grave = world.lastFall;
      const here = grave && grave.serial === p?.serial && grave.map === world.mapId;
      const distance = here ? Math.max(Math.abs(grave.x - p.x), Math.abs(grave.y - p.y)) : null;
      if (here && !dead && distance <= 1) world.lastFall = null;
      death.hidden = !dead && !(here && distance > 1);
      if (!death.hidden) {
        const label = dead ? 'Spirit world   ·   Seek a healer' : 'Return to your last fall';
        const range = distance === 1 ? '1 tile' : distance + ' tiles';
        const mark = here ? '   ·   ' + grave.x + ', ' + grave.y + (distance ? '   ·   ' + range : '') : '';
        if (death.firstChild?.nodeValue !== label + mark || death.contains(dismissReturn) === dead) {
          death.replaceChildren(label + mark);
          if (!dead) death.append(dismissReturn);
        }
      }
      if (!panel.hidden) panel.querySelector('[data-perf]').textContent = stats();
    },
  };
}
