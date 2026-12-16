// Line icons remain available on a clean Classic installation.
const paths = {
  user: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a7 6 0 0 1 7-6h2a7 6 0 0 1 7 6v2Z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3"/>',
  eye: '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="uo-hide-line" d="M3 3l18 18"/>',
  world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-6 4-6 14 0 18M12 3c6 4 6 14 0 18"/>',
  arrow: '<path d="M3 12h18m-6-6 6 6-6 6M2 9l3 3-3 3"/>',
  tower: '<path d="M6 21H2l2-10-2-2V4h3v2h3V4h2v4h4V4h2v2h3V4h3v5l-2 2 2 10H6ZM9 21v-5a3 3 0 0 1 6 0v5M6 11v2m12-2v2"/>',
  star: '<path d="M12 1l2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5ZM5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>',
  dice: '<rect transform="rotate(-15 12 12)" x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h.4M16 14h.4M12 12h.4" stroke-width="2.6"/>',
};

export function loginIcon(kind) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind]}</svg>`;
}

export const compass = `<span class="uo-compass" aria-hidden="true">${loginIcon('star')}</span>`;

// Shared interface art is independent of the selected world textures.
// Reveal each replacement after decoding to keep the Classic fallback visible.
export function loadInterfaceArt(scene, kind) {
  if (typeof Image === 'undefined' || !scene._bg) return;
  const background = scene._bg;
  scene._artLoads ??= new Set();
  if (scene._artLoads.has(kind)) return;
  scene._artLoads.add(kind);
  const image = new Image();
  image.onload = () => {
    if (background !== scene._bg) return;
    background.classList.add('with-' + kind);
    scene._panel?.classList.add('with-' + kind);
  };
  image.onerror = () => {
    if (background !== scene._bg) return;
    scene._artLoads.delete(kind);
    if (kind === 'valley-at-dawn') background.classList.add('with-town');
  };
  image.src = '/custom/ui/' + kind + '.webp';
}

export const professions = {
  warrior: 0, mage: 1, blacksmith: 2, necromancer: 3, paladin: 4, samurai: 5, ninja: 6, advanced: 7,
};

export function professionMark(name) {
  const key = String(name).trim().toLowerCase();
  const i = Object.hasOwn(professions, key) ? professions[key] : null;
  const style = i == null ? '' : `style="--px:${i % 4 * (100 / 3)}%;--py:${Math.floor(i / 4) * 100}%"`;
  return `<div class="uo-prof-mark ${style ? 'painted' : ''}" ${style} aria-hidden="true">${loginIcon('star')}</div>`;
}

const locations = ['new haven','britain','trinsic','moonglow','yew','magincia','skara brae','vesper','minoc'];
export function cityMark(name) {
  const index = locations.indexOf(String(name).trim().toLowerCase());
  const style = index < 0 ? '' : `style="--px:${index % 3 * 50}%;--py:${Math.floor(index / 3) * 50}%"`;
  return `<span class="uo-city-pin ${style ? 'painted' : ''}" ${style} aria-hidden="true">${loginIcon('tower')}</span>`;
}

// Keep native dropdowns accessible for the full palette. The adjacent swatch
// reflects the extracted hue table including race-specific skin and hair.
export function updateSwatches(panel, palette) {
  if (!palette) return;
  for (const id of ['cc-skin', 'cc-hair-hue', 'cc-beard-hue', 'cc-shirt-hue', 'cc-pants-hue']) {
    const select = panel.querySelector('#' + id);
    if (!select) continue;
    const sample = palette[Number(select.value) & 0x3fff];
    if (sample == null) continue;
    select.parentElement.classList.add('uo-swatch');
    select.parentElement.style.setProperty('--sample', '#' + sample.toString(16).padStart(6,'0'));
  }
}
