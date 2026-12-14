// Presentation and private travel notes. No game actions and no network access.
export const THEMES = Object.freeze({
  Classic: [0x111c21, 0xad8954, 0x65c5ae, 0x172b2d, 'valley-at-dawn'],
  Royal:   [0x241219, 0xd4a15b, 0xf2bc83, 0x4a1f2c, 'vesper-dawn'],
  Arcane:  [0x0b1626, 0x77a4b9, 0x73eddd, 0x163346, 'arcane-academy'],
  Ranger:  [0x161e16, 0xb39465, 0xb8db87, 0x2b3923, 'gallery-at-dusk'],
  Minimal: [0x14191c, 0x76868e, 0xa3daea, 0x232e33, 'vesper-night'],
});
export const ROLES = ['Explorer', 'Mage', 'Warrior', 'Artisan'];
export const hex = color => '#' + color.toString(16).padStart(6, '0');
export const themeFor = name => Object.hasOwn(THEMES, name) ? THEMES[name] : THEMES.Classic;
export const scoreIds = ['vesper-nocturne', 'vesper-daybreak'];
export const artIds = ['vesper-night', 'vesper-dawn', 'seven-ports', 'mentor', 'noticeboard', 'drawing-room'];
export const chapterScenes = new Map([
  [0x43495649,'seven-ports'], [0x57415946,'noticeboard'], [0x4b494e53,'mentor'],
]);
export function lighthouseScene({ gumpSerial, textLines } = {}) {
  if (gumpSerial !== 0x56455350 || textLines?.[0] !== 'The Last Lighthouse of Vesper') return null;
  switch (textLines[1]) {
    case 'Light restored': case 'Safe passage': return artIds[1];
    case 'Dark waters': case 'The lost crew': case 'The prism forge':
    case 'The beacon ritual': case 'Smugglers’ haven': case "Smugglers' haven": return artIds[0];
    default: return null;
  }
}
export function localPage(lines, dictionary = {}) {
  return (Array.isArray(lines) ? lines : []).slice(0, 512).filter(s => typeof s === 'string').map(line => {
    const source = line.slice(0, 4096).replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]{1,256}>/g, '').replace(/&nbsp;/gi, ' ').trim();
    const gloss = Object.hasOwn(dictionary, source) ? dictionary[source] : '';
    return { source, gloss: typeof gloss === 'string' ? gloss.slice(0, 500) : '' };
  }).filter(line => line.source);
}

export function dictionaryFrom(value) {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new Error('Expected a JSON dictionary.');
  const entries = Object.entries(value);
  if (entries.length > 1000 || entries.some(([k,v]) => !k || k.length > 500 || typeof v !== 'string' || v.length > 500)) {
    throw new Error('Use up to 1000 pairs of texts, 500 letters each.');
  }
  return Object.fromEntries(entries);
}

export function layoutSnapshot(gumps, width, height, scale) {
  const states = [];
  for (const g of gumps) {
    if (!g.canMove || g.isServerLayout || g.type === 'generic' || g.type === 'topbar' || !g.positionKey) continue;
    const w = g.width * (g.contentScale || 1), h = g.height * (g.contentScale || 1);
    const x = g.x / Math.max(1, width / scale - w);
    const y = g.y / Math.max(1, height / scale - h);
    states.push({ id: String(g.positionKey), x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) });
  }
  return states.slice(0, 96);
}

export function restoreLayout(states, gumps, width, height, scale) {
  if (!Array.isArray(states)) return 0;
  const unused = states.slice(0, 96);
  let applied = 0;
  for (const g of gumps) {
    if (!g.canMove || g.isServerLayout || !g.positionKey || g.type === 'topbar') continue;
    const index = unused.findIndex(s => s?.id === String(g.positionKey));
    if (index < 0) continue;
    const [row] = unused.splice(index, 1);
    if (!row || ![row.x,row.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) continue;
    const x = row.x * Math.max(0, width / scale - g.width * (g.contentScale || 1));
    const y = row.y * Math.max(0, height / scale - g.height * (g.contentScale || 1));
    g.setPosition(Math.round(x), Math.round(y));
    g.persistPosition?.();
    applied++;
  }
  return applied;
}

export function markOf(item) {
  return [item.serial >>> 0, item.itemId | 0, item.hue | 0].join('-');
}

export function newPin(point, note, picture = '', now = Date.now()) {
  const { x, y, map } = point ?? {};
  if (![x, y, map].every(Number.isInteger) || map < 0 || map > 5 || x < 0 || y < 0 || x > 65535 || y > 65535) return null;
  if (typeof note !== 'string' || (!picture && !note.trim())) return null;
  if (picture && (typeof picture !== 'string' || picture.length > 100000 || !/^data:image\/(?:webp|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(picture))) return null;
  return { x, y, map, note: note.trim().slice(0, 360), picture, now };
}

// Bound the amount retained for long play sessions. A full contents packet
// replaces earlier sightings. Closed containers are only historical evidence.
export class PackIndex {
  constructor() { this.bags = new Map(); }
  update(container, items, itemName) {
    const key = container >>> 0;
    this.bags.delete(key);
    if (this.bags.size >= 32) this.bags.delete(this.bags.keys().next().value);
    const entries = [];
    for (const item of items) {
      entries.push({ serial: item.serial >>> 0, name: String(itemName(item)).slice(0, 100),
        amount: item.amount ?? 1, container: key, mark: markOf(item) });
      if (entries.length === 512) break;
    }
    this.bags.set(key, entries);
  }
  list(open, marks, query = '') {
    const seen = new Set(), rows = [];
    const q = query.trim().toLowerCase();
    const byId = new Map();
    const ordered = [...this.bags].reverse().sort(([a],[b]) => Number(open.has(b)) - Number(open.has(a)));
    for (const [, entries] of ordered) for (const row of entries) {
      if (!byId.has(row.serial)) byId.set(row.serial, row);
    }
    for (const [bag, entries] of ordered) for (const row of entries) {
      if (seen.has(row.serial)) continue;
      seen.add(row.serial);
      const note = marks[row.mark]?.note ?? '';
      if (q && ![row.name, note, row.serial.toString(16)].join(' ').toLowerCase().includes(q)) continue;
      const path = [];
      let id = bag;
      const visited = new Set();
      while (id && !visited.has(id) && visited.size < 12) {
        visited.add(id);
        const outer = byId.get(id);
        path.unshift(outer?.name ?? ('#' + id.toString(16)));
        id = outer?.container;
      }
      rows.push({ ...row, path: path.join(' › '), note, live: open.has(bag), favorite: !!marks[row.mark]?.favorite });
    }
    return rows.sort((a,b) => Number(b.favorite) - Number(a.favorite) || Number(b.live) - Number(a.live));
  }
}
