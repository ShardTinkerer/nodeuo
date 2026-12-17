import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const tide = process.argv.includes('--tide');
const watch = process.argv.includes('--watch');
const aurora = process.argv.includes('--aurora');
const hunt = process.argv.includes('--hunt');
const event = watch || aurora || hunt;
const out = resolve(
  hunt
    ? 'artifacts/hunt'
    : aurora
      ? 'artifacts/aurora'
      : watch
        ? 'artifacts/watch'
        : tide
          ? 'artifacts/tide'
          : 'artifacts/realm',
);
await mkdir(out, { recursive: true });
const seasons = ['spring', 'summer', 'autumn', 'winter'];
const scenes = [
  [
    'britain-2d',
    'Bank street',
    '2D',
    'Trammel · Britain / 1444, 1698',
    'A shower over cobbles, earth and turf. Look along the edge of the road.',
  ],
  [
    'britain-3d',
    'Stone and rain',
    '3D',
    'Trammel · Britain / 1444, 1698',
    'Evening rain from the same crossing, facing northwest.',
  ],
  [
    'castle-3d',
    'The castle bridge',
    '3D',
    'Trammel · 1406, 1626, 28',
    'The high timber deck at sunset, facing west.',
  ],
  [
    'shelter-2d',
    'Taking shelter',
    '2D',
    'Trammel · 1439, 1691',
    'The bank roof is cut away. The rain stays outside.',
  ],
  [
    'yew-3d',
    'Ancient roots',
    '3D',
    'Trammel · Yew / 664, 859',
    'The original woodland camera, tilted down toward the forest floor.',
  ],
  [
    'moonwell-2d',
    'The watch',
    '2D',
    'GM Land · 5760, 1152',
    'A passing rain front, fresh tracks and a pair of sentries.',
  ],
  ['moonwell-3d', 'Lantern square', '3D', 'GM Land · 5760, 1152', 'Evening rain at the public waygate.'],
];
const original = scenes.length;
for (const mode of ['3D', '2D'])
  for (const name of seasons)
    scenes.push([
      name + '-' + mode.toLowerCase(),
      name[0].toUpperCase() + name.slice(1) + ' in Yew',
      mode,
      'Trammel · Yew / 664, 859',
      'The same woodland in daylight with the server calendar enabled.',
    ]);
scenes.push(
  ['docks-2d', 'The quays', '2D', 'Trammel · Britain / 1488, 1760', 'The riverfront in autumn.'],
  ['docks-3d', 'The waterfront', '3D', 'Trammel · Britain / 1488, 1760', 'Shallows and open water at dusk.'],
);
if (tide) {
  const sea = 'Trammel · Vesper Roads / 3076, 800';
  scenes.unshift(
    [
      'watch-3d',
      'Bell beneath the waves',
      '3D',
      sea,
      'Midnight aboard the pilot boat. The Meridian is at anchor.',
    ],
    [
      'meridian-2d',
      'Two ships in the fog',
      '2D',
      sea,
      'Standard hulls in the isometric world, with the crew on deck.',
    ],
    ['meridian-3d', 'The Pale Meridian', '3D', sea, 'The same vessel seen from the smaller ship at dusk.'],
    ['manifest', 'The manifest', '2D', sea, 'A standard server gump with local journal trim.'],
    ['aboard', 'Meet Edda', '2D', sea, 'Read the log and search the hold.'],
    ['decision', 'The lost name', '2D', sea, 'The first choice binds the whole crew.'],
    ['ending', 'The last watch', '2D', sea, 'A lantern for a sailor remembered.'],
  );
}
if (watch) {
  const port = 'Trammel · Britain south pier';
  scenes.splice(
    0,
    scenes.length,
    [
      'sweep-3d',
      'The watch at midnight',
      '3D',
      port,
      'Three lamps guide the Amber Tern through the fog. The crew lights the deck at anchor.',
    ],
    [
      'lit-2d',
      'The ship comes home',
      '2D',
      port,
      'Drag to see the unlit pier and the ship offshore at the start of the watch.',
    ],
    [
      'lit-3d',
      'On the pier',
      '3D',
      port,
      'Drag to compare the sightline towards the eastern post before and after the signal.',
    ],
    ['close-2d', 'Light on timber and water', '2D', port, 'A closer look at the same three lamps.'],
    ['deck-3d', 'The evening crossing', '3D', port, 'The same vessel and crew in sunset light.'],
    [
      'watch-menu',
      'The harbour master',
      '2D',
      port,
      'Read the order of the posts and the remaining time with [watch.',
    ],
    [
      'second-post',
      'Two lights burning',
      '2D',
      port,
      'One last lantern remains at the eastern head of the pier.',
    ],
    ['paid', 'Safe at anchor', '2D', port, 'The server confirms the payment for this keeper.'],
  );
}
if (aurora) {
  const cape = 'Trammel · Dagger Isle / 3994, 180';
  const sea = 'Trammel · Dagger Isle / 3994, 175';
  const bank = 'Trammel · Dagger Isle / 3991, 179';
  const south = 'Trammel · Dagger Isle / 3994, 183';
  scenes.splice(
    0,
    scenes.length,
    [
      'song-3d',
      'The last note',
      '3D',
      south,
      'Face north and drag the slider to compare the sky before the first phrase and after the third.',
    ],
    [
      'song-2d',
      'Three lights on the snow',
      '2D',
      cape,
      'The crystals stand on the headland. Look for the change in the water around them.',
    ],
    ['circle-3d', 'Tide, Star and Dawn', '3D', south, 'A closer look at the colours of the three voices.'],
    ['sky-3d', 'Beyond the cape', '3D', sea, 'Two moons and a shooting star over the open sea.'],
    [
      'coast-3d',
      'The western approach',
      '3D',
      bank,
      'The stones against the northern sky from the west bank.',
    ],
    ['coast-2d', 'Waterline', '2D', bank, 'A wider view of the headland, with the player beside Tide.'],
    ['still-2d', 'A quiet night', '2D', cape, 'Reduced motion keeps the colours and the crystal markers.'],
    [
      'score',
      'The first phrase',
      '2D',
      cape,
      'Open [aurora and choose Show score for a visual guide to the melody.',
    ],
    ['shard', 'A keepsake', '2D', cape, 'The server confirms delivery of the shard to the performer.'],
  );
}
if (hunt) {
  const ring = 'GM Land · Arena / 5718, 1157';
  scenes.splice(
    0,
    scenes.length,
    [
      'patrol-3d',
      'The mixed patrol',
      '3D',
      ring,
      'The orc closes in while the archer and mage keep their distance. Drag the slider to see the empty arena.',
    ],
    [
      'patrol-2d',
      'First contact',
      '2D',
      ring,
      'Amber marks a visible enemy turning its attention to you. The opening is brief.',
    ],
    [
      'pack-3d',
      'A pack on the scent',
      '3D',
      ring,
      'Three wolves enter the arena. Compare their silhouettes against the training dummies.',
    ],
    ['pack-2d', 'Pack call', '2D', ring, 'Watch the gaps between the wolves as they approach.'],
    ['flanks-3d', 'Surrounded', '3D', ring, 'A shoulder view of the three wolves taking separate places within reach.'],
    [
      'read-2d',
      'Reading intent',
      '2D',
      ring,
      'Use [gmland hunt read to inspect script, tick count, current target and resources in the journal.',
    ],
    [
      'menu',
      'Choose an encounter',
      '2D',
      'GM Land · Challenges',
      'Use [gmland hunt to start. These opponents can kill your character. End your own encounter with [gmland hunt stop.',
    ],
  );
}
const packs = [
  ['classic', 'Classic'],
  ['originals', 'NodeUO Originals'],
];
const present = (p) =>
  access(resolve(out, p)).then(
    () => true,
    () => false,
  );
const html = [];
for (const [i, [file, title, mode, location, detail]] of scenes.entries()) {
  const figures = [];
  for (const [folder, pack] of packs) {
    const src = (event ? '' : 'after/') + folder + '/' + file + '.png',
      before = hunt
        ? folder + '/arena-3d.png'
        : aurora
          ? folder + '/' + file.replace('song-', 'quiet-') + '.png'
          : watch
            ? folder + '/' + file.replace('lit-', 'dark-') + '.png'
            : 'before/' + folder + '/' + file + '.png';
    await access(resolve(out, src));
    const compare = hunt
      ? file === 'patrol-3d' || file === 'pack-3d'
      : aurora
        ? file.startsWith('song-')
        : watch
          ? file.startsWith('lit-')
          : (tide || i < original) && (await present(before));
    if (event && compare) await access(resolve(out, before));
    figures.push(`<figure><figcaption><span>${pack}</span><a href="${src}" target="_blank" rel="noopener">Full size ↗</a></figcaption>
    <div class="frame"><img src="${src}" alt="${pack}, ${title}" width="1440" height="940" loading="${i === 0 ? 'eager' : 'lazy'}">
    ${
      compare
        ? `<img class="before" src="${before}" loading="lazy" alt="Earlier view">
    <i></i><input aria-label="Reveal earlier ${pack} ${title}" type="range" min="0" max="100" value="0">`
        : ''
    }</div>
    ${compare ? `<div class="actions"><a href="${before}" target="_blank" rel="noopener">Before ↗</a><button data-pos="50">Compare</button><button data-pos="0">After</button></div>` : ''}</figure>`);
  }
  html.push(`<section data-mode="${mode}" id="${file}"><p class="meta">${String(i + 1).padStart(2, '0')} &nbsp; / &nbsp; ${mode} &nbsp; · &nbsp; ${location}</p><h2>${title}</h2><p>${detail}</p>
   <div class="pair">${figures.join('')}</div></section>`);
}
const admin = [];
for (const [file, title] of hunt
  ? []
  : [
      ...(aurora ? [['northern-lights', 'Melody editor']] : []),
      ...(watch ? [['lantern-watch', 'Watch editor']] : []),
      ...(tide ? [['haunted-tide', 'Route editor']] : []),
      ['event-score', 'World events'],
      ['seasons', 'Seasons & wildlife'],
    ]) {
  const href = '../director/' + file + '.png';
  if (await present(href)) admin.push(`<a href="${href}" target="_blank" rel="noopener">${title} ↗</a>`);
}
if (tide) {
  for (const [href, label] of [
    ['../performance-lab/history-1440.png', 'Performance lab · sample data'],
    ['new-haven.png', 'ServUO · New Haven'],
  ]) {
    if (await present(href)) admin.push(`<a href="${href}" target="_blank" rel="noopener">${label} ↗</a>`);
  }
}
await writeFile(
  resolve(out, 'index.html'),
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NodeUO • ${hunt ? 'The Hunt' : aurora ? 'The Northern Lights' : watch ? 'The Lantern Watch' : tide ? 'The Haunted Tide' : 'A year in Trammel'}</title>
<style>
*{box-sizing:border-box}body{max-width:2100px;margin:auto;background:radial-gradient(ellipse at 75% -5%,#1b3938,transparent 58vh),#0b1214;color:#f5e7cc;font:16px/1.45 system-ui,sans-serif;padding:42px 3.2vw}
header{margin-bottom:20px}h1,h2{font:normal clamp(38px,5vw,81px)/1.1 Georgia,serif;margin:7px 0 16px}
h2{font-size:clamp(28px,3vw,42px);margin-bottom:0}p{margin:8px 0;color:#afc0c6;max-width:77ch}
.meta,figcaption{color:#eec381;text-transform:uppercase;letter-spacing:1.75px;font-size:12px}
a{color:#94dbcc;text-transform:none;text-decoration:none;letter-spacing:.3px}a:hover{text-decoration:underline}
section{padding:32px 0;border-top:1px solid #5b5141;scroll-margin-top:70px}
nav,.actions,figcaption{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
nav{position:sticky;z-index:3;top:0;background:#0b1315ed;padding:12px 0;font-size:14px;border-bottom:1px solid #324342}
button{color:#e2d5c2;border:1px solid #50544d;border-radius:4px;padding:7px 15px;background:#1a2526;cursor:pointer;font:inherit}
button:hover,button[aria-pressed=true]{color:#fff3ca;border-color:#bc9556;background:#25403e}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
figure{margin:12px 0 0}figcaption{justify-content:space-between;margin-bottom:8px}.actions{font-size:13px;margin-top:8px}.actions a{margin-right:auto}
.frame{position:relative;overflow:hidden;border:1px solid #776448;border-radius:5px;--split:0%}img{width:100%;height:auto;display:block}
.before{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split)) 0 0)}
input{position:absolute;inset:0;width:100%;height:100%;cursor:ew-resize;opacity:0;margin:0}
.frame:focus-within{outline:2px solid #76ccbd}i{position:absolute;left:var(--split);top:0;bottom:0;border-left:2px solid #ffe4a9;transform:translateX(-2px)}
@media(max-width:850px){.pair{grid-template-columns:1fr}nav{gap:7px;position:static}body{padding-top:25px}}
</style>
<header><div class="meta">NodeUO &nbsp; / &nbsp; Field journal</div><h1>${hunt ? 'The Hunt' : aurora ? 'The Northern Lights' : watch ? 'The Lantern Watch' : tide ? 'The Haunted Tide' : 'A year in Trammel'}</h1>
<p>${hunt ? 'Live opponents on two rehearsal shards. The same scripts run in both views. The test character has extra health. Timing, movement and lighting vary between encounters.' : aurora ? 'Three crystal voices on a snowy cape. These captures follow the same melody on both art sets. Drag the sliders to reveal the quiet sky before the music.' : watch ? 'Britain at night, captured on a rehearsal shard with both art sets. Drag the sliders to follow the ship from its offshore position to the pier. The light moves independently in each recording.' : 'Two art sets, one journey. Drag across a comparable image to reveal the earlier build on the left. Weather, animation timing and passers-by vary between runs.'}</p></header>
<nav><button data-filter="All" aria-pressed="true">All</button><button data-filter="2D">2D</button><button data-filter="3D">3D</button>
<a href="#${hunt ? 'pack' : aurora ? 'song' : watch ? 'lit' : 'spring'}-3d" data-seasons>${hunt ? 'Track the wolves' : aurora ? 'Compare the sky' : watch ? 'Compare signals' : 'Four seasons'} ↓</a>${admin.join(' ')}</nav>
<main>${html.join('')}</main>
<script>
for(const f of document.querySelectorAll('figure')){
 const input=f.querySelector('input');if(!input)continue;
 input.oninput=()=>input.parentElement.style.setProperty('--split',input.value+'%');
 for(const b of f.querySelectorAll('button'))b.onclick=()=>{input.value=b.dataset.pos;input.oninput()};
}
for(const btn of document.querySelectorAll('[data-filter]'))btn.onclick=()=>{
 const mode=btn.dataset.filter;
 for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(btn===b));
 for(const section of document.querySelectorAll('section'))section.hidden=mode!=='All'&&section.dataset.mode!==mode;
 document.querySelector('[data-seasons]').href='#${hunt ? 'pack' : aurora ? 'song' : watch ? 'lit' : 'spring'}-'+(mode==='2D'?'2d':'3d');scrollTo(0,0);
};
</script></html>`,
);
console.log('Gallery written to', out);
