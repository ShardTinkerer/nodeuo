import { family } from '../../../client/src/renderer/diorama-species.js';
import { indexModels, resolveVariant } from '../../../client/src/renderer/diorama-overrides.js';
import { VISUAL_KEY } from '../../../client/src/shared/model-rig.js';
const $ = (id) => document.getElementById(id);
const pageSize = 20;
const labels = {
  rig: 'Animated GLB',
  anatomy: 'Native rig',
  custom: 'Override',
  auto: 'Procedural',
  missing: 'Fallback',
};
const hex = (id) => '0x' + id.toString(16).padStart(4, '0').toUpperCase();
function el(tagName, text) {
  const node = document.createElement(tagName);
  node.textContent = text;
  return node;
}
export function attachBrowser({ request, getData, stock, open, publishPacks, readOnly }) {
  let page = 0,
    rows = [],
    records;
  function showRows() {
    const filter = $('find-body').value.trim().toLowerCase();
    const matches = rows.filter(
      (row) =>
        (!$('body-filter').value || $('body-filter').value === row.type) && row.search.includes(filter),
    );
    if (filter) {
      const score = (row) =>
        row.definitionId === filter ||
        String(row.bodyId) === filter ||
        hex(row.bodyId).toLowerCase() === filter
          ? 0
          : row.definitionId.startsWith(filter)
            ? 1
            : 2;
      matches.sort((a, b) => score(a) - score(b));
    }
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.max(0, Math.min(pages - 1, page));
    $('earlier').disabled = !page;
    $('later').disabled = page === pages - 1;
    $('page').textContent = `Page ${page + 1} of ${pages}`;
    $('coverage').textContent =
      `${matches.length.toLocaleString('en-US')} of ${rows.length.toLocaleString('en-US')} registered definitions · ${rows.filter((v) => v.type === 'missing').length} generic fallbacks`;
    $('creatures').replaceChildren();
    for (const { bodyId, definitionId, name, role, species, type } of matches.slice(
      page * pageSize,
      page * pageSize + pageSize,
    )) {
      const button = el('button', '');
      button.dataset.type = type;
      button.title = 'Preview ' + definitionId;
      const title = el('span', name || definitionId);
      title.append(el('small', definitionId + ' · ' + role));
      const badge = el('span', labels[type]);
      badge.append(el('small', species ?? 'unclassified'));
      button.append(el('code', hex(bodyId)), title, badge);
      button.onclick = () => {
        const selector =
          VISUAL_KEY.test(definitionId) && definitionId.length <= 96
            ? { variant: 'definition', match: definitionId }
            : {};
        if (open('body', bodyId, null, false, selector) !== false) $('bestiary').close();
      };
      $('creatures').append(button);
    }
    if (!matches.length) $('creatures').append(el('p', 'No matches. Try another body ID or filter.'));
    $('creatures').scrollTop = 0;
  }
  $('earlier').onclick = () => {
    page--;
    showRows();
  };
  $('later').onclick = () => {
    page++;
    showRows();
  };
  $('find-body').oninput = $('body-filter').onchange = () => {
    page = 0;
    showRows();
  };
  document
    .querySelectorAll('[data-close]')
    .forEach((button) => (button.onclick = () => button.closest('dialog').close()));
  $('browse').onclick = async () => {
    $('bestiary').showModal();
    $('coverage').textContent = 'Reading the live monster and NPC registries…';
    try {
      records ??= (await request('GET', undefined, '?bestiary=1')).rows;
      const index = indexModels(getData(), stock)?.body;
      rows = records
        .filter((row) => Number.isInteger(row.bodyId) && typeof row.definitionId === 'string')
        .map((row) => {
          const { definitionId, bodyId, name } = row;
          const species = family(bodyId, name, definitionId);
          const entry = resolveVariant(index?.get(bodyId), { species, visualKey: definitionId });
          const type = entry?.nativeSkin
            ? 'anatomy'
            : entry?.asset || entry?.mesh?.rig
              ? 'rig'
              : entry
                ? 'custom'
                : species
                  ? 'auto'
                  : 'missing';
          const search = [bodyId, hex(bodyId), definitionId, species, name, row.role].join(' ').toLowerCase();
          return { ...row, species, type, search };
        })
        .sort((a, b) => a.definitionId.localeCompare(b.definitionId));
      showRows();
    } catch (error) {
      $('coverage').textContent = error.message;
    }
  };
  $('manage').onclick = () => {
    const { entries, disabledPacks = [] } = getData();
    const groups = new Map();
    if (stock?.anatomy) groups.set('anatomy', stock.anatomy.entries.length);
    for (const entry of [...(stock?.entries ?? []), ...entries])
      if (entry.pack) groups.set(entry.pack, (groups.get(entry.pack) ?? 0) + 1);
    $('pack-list').replaceChildren();
    for (const pack of new Set([...groups.keys(), ...disabledPacks])) {
      const disabled = disabledPacks.includes(pack);
      const row = el('div', '');
      row.className = 'row';
      const text = el('span', pack);
      text.append(el('small', `${groups.get(pack) ?? 0} mappings · ${disabled ? 'Disabled' : 'Enabled'}`));
      const toggle = el('button', disabled ? 'Enable' : 'Disable');
      toggle.disabled = readOnly;
      toggle.onclick = () => {
        $('packs').close();
        void publishPacks(pack, disabled);
      };
      row.append(text, toggle);
      $('pack-list').append(row);
    }
    if (!groups.size && !disabledPacks.length)
      $('pack-list').append(el('p', 'No local groups yet. Add a pack name to any model and publish it.'));
    $('packs').showModal();
  };
  for (const entry of stock?.entries ?? []) {
    const label =
      entry.id === 1423 && entry.match === 'wolf'
        ? 'Blood Fox'
        : entry.id === 1400 && entry.match === 'dinosaur'
          ? 'Tyrannosaurus'
          : entry.match;
    const button = el('button', label ?? hex(entry.id));
    button.append(el('code', hex(entry.id)));
    button.dataset.body = String(entry.id);
    button.title = 'Preview starter rig · ' + (entry.credit ?? entry.match);
    button.onclick = () => open(entry.kind, entry.id, null, false, entry);
    $('starter').append(button);
  }
  return (id, match) => records?.find((row) => row.definitionId === match && row.bodyId === id);
}
