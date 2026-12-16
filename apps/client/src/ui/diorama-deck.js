import { createDioramaActions, schools } from '../renderer/diorama-actions.js';
import { spellIconId } from './gumps/spell-data.js';
import { bus } from '../core/event-bus.js';
import { party as partyManager } from '../managers/party-manager.js';
const keys = {
  KeyV: 'war',
  KeyX: 'attack',
  KeyC: 'cast',
  KeyU: 'use',
  KeyY: 'dismount',
  KeyQ: 'pick',
  KeyG: 'ground',
  KeyR: 'self',
  KeyL: 'last',
};
function icon(node, assets, spell) {
  const meta = assets.gumpAtlas?.tiles?.[spellIconId(spell)];
  if (!meta?.w || !meta.h || !Number.isInteger(meta.page)) return;
  const page = String(meta.page).padStart(3, '0');
  node.style.backgroundImage = 'url("/assets/gump-atlas-' + page + '.png")';
  node.style.backgroundSize =
    (assets.gumpAtlas.atlasW * 32) / meta.w + 'px ' + (assets.gumpAtlas.atlasH * 32) / meta.h + 'px';
  node.style.backgroundPosition = (-meta.u * 32) / meta.w + 'px ' + (-meta.v * 32) / meta.h + 'px';
}
function sigil(name) {
  const paths = {
    war: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z M12 6v12 M8 10l4 4 4-4',
    attack: 'M12 2v5m0 10v5M2 12h5m10 0h5 M12 4a8 8 0 1 1-0.01 0 M9 12l3-3 3 3-3 3Z',
    cast: 'M12 2 9 9l-7 3 7 3 3 7 3-7 7-3-7-3Z M12 8v8M8 12h8 M4 4l1 1M20 20l-1-1M4 20l1-1M20 4l-1 1',
    use: 'M6 17 2 12q-1-2 2-2l3 2V5q0-3 3-1v6-7q1-2 3 0v7-6q1-1 3 1v6-4q2-1 3 1v6l-3 5v2H8v-2Z',
  };
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>';
}
export function createDeck(root, scene, world, assets, prepare, placementRay) {
  const api = createDioramaActions(scene, world);
  const bar = document.createElement('div');
  bar.className = 'd-actions';
  bar.innerHTML = `<button data-act="war" title="Toggle war mode (V)"><kbd>V</kbd>${sigil('war')}<b>Peace</b></button>
 <button data-act="attack" title="Attack the character under the reticle (X)"><kbd>X</kbd>${sigil('attack')}<b>Attack</b></button>
 <div class="d-grimoire"><div class="d-quick"></div>
 <select aria-label="Magery spell" class="d-spell"></select>
 <select aria-label="Spell school" class="d-school"></select></div>
 <button data-act="cast" title="Cast selected spell (C)"><kbd>C</kbd>${sigil('cast')}<b>Cast</b></button>
 <button data-act="use" title="Use a character, mount or dismount (U)"><kbd>U</kbd>${sigil('use')}<b>Use</b></button>`;
  root.querySelector('.d-lower').insertBefore(bar, root.querySelector('.d-tools'));
  const centre = root.querySelector('.d-centre');
  centre.insertAdjacentHTML(
    'beforeend',
    `<div class="d-reticle"></div><div class="d-hit" hidden></div><div class="d-subject" hidden><b></b><small></small><meter min="0"></meter></div>`,
  );
  const ui = document.createElement('div');
  ui.className = 'd-feedback';
  ui.innerHTML = `<div class="d-notice" role="status"></div>
 <div class="d-request" hidden><strong></strong><button data-act="pick">Q · Target</button>
 <button data-act="ground">G · Ground</button><button data-act="self">R · Self</button>
 <button data-act="last">L · Last</button><button data-act="cancel">Esc · Cancel</button></div>`;
  root.querySelector('footer').prepend(ui);
  const $ = (s) => root.querySelector(s),
    select = bar.querySelector('select');
  const school = bar.querySelector('.d-school');
  for (const name of schools.keys()) school.append(new window.Option(name, name));
  const saved = new Map([['Magery', 18]]);
  let quick = [],
    quickButtons = [],
    spells = [];
  function populate() {
    select.replaceChildren();
    $('.d-quick').replaceChildren();
    select.setAttribute('aria-label', school.value + ' spell');
    const magery = school.value === 'Magery';
    spells = schools.get(school.value);
    for (let i = 1; i <= (magery ? 8 : 1); i++) {
      const circle = document.createElement('optgroup');
      circle.label = magery ? 'Circle ' + i : school.value;
      for (const spell of spells.filter((s) => !magery || s.circle === i)) {
        const option = document.createElement('option');
        option.value = String(spell.id);
        option.textContent = spell.name + ' · ' + spell.mana + ' mana';
        circle.append(option);
      }
      select.append(circle);
    }
    quick = magery ? [4, 5, 18, 30] : spells.slice(0, 4).map((s) => s.id);
    quickButtons = quick.map((id, i) => {
      const spell = spells.find((s) => s.id === id);
      const button = document.createElement('button');
      button.innerHTML = '<i></i><kbd>' + (i + 1) + '</kbd>';
      button.title = 'Select ' + spell.name + ' (' + (i + 1) + ')';
      button.setAttribute('aria-label', button.title);
      button.querySelector('i').textContent = spell.name[0];
      icon(button.querySelector('i'), assets, spell);
      button.onclick = () => choose(id);
      $('.d-quick').append(button);
      return button;
    });
    choose(saved.get(school.value) ?? quick[0]);
  }
  function choose(id) {
    saved.set(school.value, id);
    select.value = String(id);
    quickButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(quick[i] === id)));
    select.title = spells.find((s) => s.id === id)?.reagents || school.value;
    if (document.activeElement === select || document.activeElement === school)
      root.focus({ preventScroll: true });
  }
  select.onchange = () => choose(+select.value);
  school.onchange = populate;
  populate();
  let expires = 0,
    stamp = '',
    last = null,
    flashUntil = 0;
  const notice = $('.d-notice');
  const hit = $('.d-hit');
  let hitUntil = 0;
  function tell(msg, ms = 2300) {
    if (!msg) return;
    notice.textContent = String(msg).slice(0, 170);
    expires = performance.now() + ms;
  }
  const offs = [
    bus.on('damage:apply', (e) => {
      if (!root.classList.contains('first')) return;
      if (e.serial === world.player?.serial) {
        tell('−' + e.amount + ' health', 1150);
        root.classList.add('d-hurt');
        flashUntil = performance.now() + 280;
      } else if (e.serial === last?.target?.serial && e.amount > 0) {
        hit.hidden = false;
        hit.textContent = '−' + e.amount;
        hitUntil = performance.now() + 820;
      }
    }),
  ];
  function examine() {
    const camera = prepare();
    if (!camera) return null;
    return api.aim(camera.eye, camera.yaw, camera.pitch, camera.origin);
  }
  function act(kind) {
    const state = examine();
    if (!state) return;
    if (state.prompt === 'multi' && kind === 'ground' && placementRay) {
      const line = placementRay();
      if (!line) return tell('Choose a visible building site.');
      api.aim(line.eye, line.yaw, line.pitch, prepare()?.origin);
    }
    if (kind === 'use' && state.mounted && !state.target) kind = 'dismount';
    tell(api.perform(kind, +select.value, school.value));
  }
  for (const button of root.querySelectorAll('[data-act]')) button.onclick = () => act(button.dataset.act);
  function update(now) {
    const state = examine();
    if (!state) return;
    if (hitUntil && now >= hitUntil) {
      hit.hidden = true;
      hitUntil = 0;
    }
    if (expires && now >= expires) {
      notice.textContent = '';
      expires = 0;
    }
    if (flashUntil && now >= flashUntil) {
      root.classList.remove('d-hurt');
      flashUntil = 0;
    }
    last = state;
    const { target: t, war, mounted, prompt, flag, archery } = state;
    const ally = t?.kind === 'mobile' && partyManager.isMember(t.serial);
    const enemy = t?.kind === 'mobile' && !ally && [5, 6].includes(world.mobiles.get(t.serial)?.notoriety);
    const key = [
      ally, enemy,
      t?.serial,
      t?.name,
      t?.hp,
      t?.hpMax,
      t?.distance,
      t?.kind,
      archery,
      war,
      mounted,
      prompt,
      flag,
    ].join('/');
    if (key === stamp) return;
    stamp = key;
    root.dataset.mounted = String(mounted);
    root.dataset.war = String(war);
    root.dataset.ally = String(ally);
    root.dataset.enemy = String(enemy);
    const item = t?.kind === 'item';
    root.dataset.aim = String(item ? 0 : (t?.serial ?? 0));
    root.dataset.item = String(item ? t.serial : 0);
    root.dataset.archery = String(archery);
    root.dataset.prompt = prompt || '';
    centre.classList.toggle('aimed', !!t);
    $('[data-act=war] b').textContent = war ? 'War' : 'Peace';
    $('[data-act=attack] b').textContent = archery ? 'Shoot' : 'Attack';
    $('[data-act=use] b').textContent = mounted && !t ? 'Dismount' : 'Use';
    $('[data-act=use]').title = mounted
      ? 'Use target (U) · Dismount (Y)'
      : 'Use a person, object or mount (U)';
    $('.d-subject').hidden = !t;
    if (t) {
      $('.d-subject b').textContent = (ally ? '◆ Party · ' : enemy ? '⚔ Hostile · ' : '') + t.name;
      $('.d-subject small').textContent =
        t.distance +
        ' ' +
        (t.distance === 1 ? 'tile' : 'tiles') +
        (item ? '  ·  U to use' : t.hpMax ? '  ·  ' + (t.hp ?? 0) + ' / ' + t.hpMax : '');
      const hp = $('.d-subject meter');
      hp.hidden = !t.hpMax;
      hp.max = t.hpMax || 1;
      hp.value = t.hp || 0;
    }
    $('.d-request').hidden = !prompt;
    $('[data-act=ground]').hidden = prompt !== 'position' && prompt !== 'multi';
    $('[data-act=ground]').textContent = prompt === 'multi' ? 'G · Place' : 'G · Ground';
    for (const kind of ['pick', 'self', 'last']) $('[data-act=' + kind + ']').hidden = prompt === 'multi';
    $('.d-request strong').textContent =
      prompt === 'multi'
        ? 'Confirm placement'
        : (flag === 1 ? 'Harmful · ' : flag === 2 ? 'Beneficial · ' : '') + 'Choose a target';
  }
  function key(e) {
    if (e.code === 'Escape') {
      if (!examine()?.prompt) return false;
      act('cancel');
      return true;
    }
    if (e.repeat) return false;
    if (keys[e.code]) {
      act(keys[e.code]);
      return true;
    }
    if (/^Digit[1-4]$/.test(e.code)) {
      choose(quick[Number(e.code[5]) - 1]);
      return true;
    }
    return false;
  }
  return {
    api,
    tell,
    examine,
    act,
    update,
    key,
    pick() {
      if (!examine()?.prompt) return false;
      act('pick');
      return true;
    },
    reset() {
      api.clearActors();
      hitUntil = 0;
      hit.hidden = true;
      stamp = '';
      last = null;
      root.classList.remove('d-hurt');
      notice.textContent = '';
    },
    dispose() {
      for (const off of offs) off();
    },
  };
}
