export const $=id=>document.getElementById(id);
export const esc=value=>globalThis.AdminCore.escapeHtml(String(value??''));
export const toast=(message,kind='info')=>globalThis.AdminCore.toast(message,kind);
export const basename=file=>file.split('/').at(-1);
const paths={
  brand:'M12 2 22 8v9l-10 5-10-5V8zM2 8l10 5 10-5m-10 5v9M7 5l10 5v5M7 11v4l2 1',
  menu:'M3 5h18M3 12h18M3 19h18',panel:'M3 4h18v16H3zM15 4v16',
  layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  history:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2',api:'M8 3H4v18h4m8-18h4v18h-4M9 10l-2 2 2 2m6-4 2 2-2 2',
  plus:'M12 4v16M4 12h16',close:'M5 5l14 14M19 5 5 19',find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  refresh:'M3 10a9 9 0 0 1 17-3l1 2M21 4v5h-5M21 14a9 9 0 0 1-17 3l-1-2M3 20v-5h5',
  text:'M4 5h16M4 10h10M4 15h6M19 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m-1 2 3 3',
  collapse:'M5 5h15v14H5zM8 12h9',folder:'M2 5h7l3 3h10v12H2zM2 10h20',
  code:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',flow:'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3V6h3M12 12v6h3',
  tree:'M3 3h6v5H3zM13 10h8v4h-8zM13 18h8v4h-8zM6 8v12h7M6 12h7',
  diff:'M2 4h20v16H2zM12 4v16M5 12h4m6 0h4m-2-2v4',
  format:'M3 4h18M11 9h10m-10 6h10M3 20h18M3 9l4 3-4 3',
  check:'M3 12l6 6L21 6',send:'M21 3 3 10l8 3 3 8zM11 13 21 3',trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  item:'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10m-5-17 9 5',
  mobile:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-6 8-6t8 6',
  ai:'M12 2 14 9l7 3-7 2-2 8-2-8-7-2 7-3zM18 1v5m-2-3h5',
  command:'M3 5h18v14H3zM6 9l3 3-3 3m6 0h5',region:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15',
  event:'M14 2 4 14h7l-1 8 10-13h-7z',service:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 3',
  up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',play:'M6 4l13 8-13 8z',arrow:'M3 12h16m-6-6 6 6-6 6',
};
export function icon(name){
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]??paths.code}"/></svg>`;
}
export function decorate() {
  for(const node of document.querySelectorAll('[data-icon]')) node.insertAdjacentHTML('afterbegin',icon(node.dataset.icon));
  const rays=Array.from({length:48},(_,i)=>`<path transform="rotate(${i*7.5})" d="M0 -105v${i%4?4:10}"/>`).join('');
  $('hero-art').innerHTML=`<svg viewBox="0 0 300 260" fill="none" stroke="currentColor" aria-hidden="true">
    <g transform="translate(155 132)"><g opacity=".45">
      <circle r="126"/><circle r="111"/><circle r="90"/><circle r="69"/>${rays}
      <path d="M-78-78H78V78H-78zM0-110 110 0 0 110-110 0zM0-126V126M-126 0H126"/>
      <path d="M0-89 78 44H-78zM0 89 78-44H-78z" stroke="#92d1d1"/></g>
      <g fill="#eac992" stroke="#182a31">${[0,60,120,180,240,300].map(a=>`<circle transform="rotate(${a})" cy="-89" r="4"/>`).join('')}</g>
      <path d="M0-58 52-28V28L0 58-52 28V-28z" fill="#10232a" stroke-width="2"/>
      <path d="M0-58V58M-52-28 0 1 52-28M-52 28 0 1 52 28" stroke-width="1.5"/>
      <path d="M0-44 10-10 42 0 10 10 0 44-10 10-42 0-10-10Z" fill="#6ec7ba" stroke="#fef0c2" stroke-width="1.5"/>
      <path d="M0-16 8 0 0 16-8 0z" fill="#fff1bc" stroke="none"/>
    </g></svg>`;
}

export function options(object,current) {
  return Object.entries(object).map(([key,title])=>`<option value="${esc(key)}" ${String(current)===key?'selected':''}>${esc(title)}</option>`).join('');
}

export function dialog(title,content,wide=false) {
  $('title').textContent=title;
  $('body').innerHTML=content;
  $('modal').classList.toggle('large',wide);
  if(!$('modal').open) $('modal').showModal();
}
