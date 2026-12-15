import { Assets, Container, FillGradient, Graphics, Sprite } from 'pixi.js';
import { profile } from '../managers/profile-manager.js';
import { Button } from './controls/button.js';
import { CroppedText } from './controls/cropped-text.js';
import { ResizePic } from './controls/resize-pic.js';
import { StaticPic } from './controls/static-pic.js';
import { CheckerTrans } from './controls/checker-trans.js';
import { fitLabel } from './fit-label.js';
import { fitWorkbench } from './gm-land-frame.js';
import { workbenchIcon } from './gm-land-icons.js';
import { tooltips } from '../managers/tooltip-manager.js';

const volumes = new Map([
  ['The Glass Atelier', ['arcane-academy', 'spark']],
  ['The Clockwork Bench', ['drawing-room', 'rune']],
  ['The Folded House', ['gallery-at-dusk', 'house']],
  ['Harbour of Two Ages', ['vesper-dawn', 'tower']],
  ['The Observatory', ['astral-archive', 'moon']],
  ['The Lantern Theatre', ['vesper-night', 'quill']],
]);
const facets = { Sea: 0x5be6df, Amber: 0xffbd4d, Rose: 0xff739b, Indigo: 0x8c9aff, Jade: 0x91f898 };
const gold = 0xdeaf65,
  sea = 0x83eccf;
const edge = { color: gold, alpha: 0.53, width: 1 };
let veil;

function typography(c, hue, size = 14, weight = 600) {
  const l = c._label;
  l.setHue(hue);
  l.setTypography(size, weight);
  fitLabel(l, c._rawText, c.width / 0.87);
  l.node.scale.set(
    Math.min(1, c.width / Math.max(1, l.width)),
    Math.min(1, c.height / Math.max(1, l.height)),
  );
  l.node.y = Math.max(0, Math.floor((c.height - l.height) / 2) - 1);
}

function pane(g, x, y, w, color) {
  const cx = x + w / 2,
    cy = y + 8;
  g.poly([x, cy, cx - 18, cy - 29, cx + 18, cy - 29, x + w, cy, cx + 18, cy + 29, cx - 18, cy + 29], true)
    .fill(0x0b161f)
    .stroke(edge);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      b = a + Math.PI / 8,
      d = a + Math.PI / 4;
    g.poly(
      [
        cx,
        cy,
        cx + 38 * Math.cos(a),
        cy + 25 * Math.sin(a),
        cx + 39 * Math.cos(b),
        cy + 27 * Math.sin(b),
        cx + 38 * Math.cos(d),
        cy + 25 * Math.sin(d),
      ],
      true,
    )
      .fill({ color, alpha: i % 2 ? 0.54 : 0.27 })
      .stroke({ color: 0xb5e0dc, width: 0.8, alpha: 0.33 });
  }
  g.circle(cx, cy, 20).fill({ color: 0x04101a, alpha: 0.47 }).stroke(edge);
  g.poly([cx, cy - 23, cx + 23, cy, cx, cy + 23, cx - 23, cy], true).stroke({ color, alpha: 0.74, width: 1 });
  g.roundRect(x, cy - 12, w, 25, 8)
    .fill({ color: 0x07121b, alpha: 0.94 })
    .stroke({ color, width: 0.8, alpha: 0.66 });
}

function moon(g, x, y, phase, colour) {
  const phases = [
    'New',
    'Waxing Crescent',
    'First Quarter',
    'Waxing Gibbous',
    'Full',
    'Waning Gibbous',
    'Last Quarter',
    'Waning Crescent',
  ];
  const angle = (phases.findIndex((p) => phase.endsWith(p)) * Math.PI) / 4;
  g.circle(x, y, 33).fill({ color: colour, alpha: 0.12 }).circle(x, y, 27).fill(0x050c17).stroke(edge);
  const limb = [],
    shadow = [];
  for (let j = 0; j <= 32; j++) {
    const theta = (j * Math.PI) / 32,
      dx = 25 * Math.sin(theta) * (angle > Math.PI ? -1 : 1),
      dy = 25 * Math.cos(theta);
    limb.push(x + dx, y + dy);
    shadow.unshift(x + dx * Math.cos(angle), y + dy);
  }
  if (angle) g.poly([...limb, ...shadow], true).fill(colour);
}
function sky(g, texts) {
  for (let i = 0; i < 65; i++) {
    const x = 27 + ((i * 127) % 269),
      y = 128 + ((i * 43) % 150);
    g.circle(x, y, i % 7 === 1 ? 1.6 : 0.8).fill({ color: 0xfff3c9, alpha: 0.25 + ((i * 19) % 5) / 9 });
  }
  g.ellipse(167, 203, 125, 68)
    .stroke(edge)
    .ellipse(167, 203, 112, 60)
    .stroke({ ...edge, alpha: 0.22 });
  moon(g, 105, 206, texts.find((s) => s.startsWith('Trammel ')) ?? 'New', 0xffe6a1);
  moon(g, 223, 206, texts.find((s) => s.startsWith('Felucca ')) ?? 'New', 0xb7e5ff);
  if (texts[1].startsWith('Comet')) {
    g.poly([179, 170, 267, 125, 186, 174], true).fill({ color: 0xffe9ae, alpha: 0.6 });
    g.circle(181, 172, 4).fill(0xffebce);
  } else if (texts[1].startsWith('Solar')) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      g.moveTo(165 + 13 * Math.cos(a), 161 + 13 * Math.sin(a))
        .lineTo(165 + 20 * Math.cos(a), 161 + 20 * Math.sin(a))
        .stroke(edge);
    }
    g.circle(165, 161, 12).fill(0x0c1520).stroke({ color: 0xffd285, width: 2 });
  }
}

const actions = [
  [/^(North|South|West|East|Facing|Advance|Next|Switch|Rotate)/, 'compass'],
  [/^(Play|Listen|Audition|Music|Role)/, 'mask'],
  [/^(Find|Trace|Project|Target|Rune)/, 'focus'],
  [/^(Sell|Ticket|Reserve|Distil|Scribe)/, 'market'],
  [/^(Invite|Attune|Access)/, 'person'],
  [/^(End|Leave|Reset|Back|Pause)/, 'back'],
  [/^(Brush|Paint|Edit|Save)/, 'quill'],
  [/^(Style|Set|Install|Bind|Move|X |Y )/, 'plan'],
  [/^(Raise|Enter|Start|Wire)/, 'next'],
];
function control(g, c, label, symbol, selected, glass) {
  const { x, y } = c;
  const tint = glass || (selected ? sea : gold);
  const w = label.width + 32;
  if (glass) pane(g, x, y, w, glass);
  else
    g.roundRect(x - 2, y - 2, w + 2, 27, 4)
      .fill({ color: selected ? 0x175044 : 0x122632, alpha: 0.86 })
      .stroke({ color: tint, alpha: selected ? 0.93 : 0.4, width: 1 });
  typography(label, glass || (selected ? 0xb7ffe9 : 0xffecc9), 14, selected ? 700 : 600);
  c.hitTest = (px, py) => px >= -2 && px < w && py >= -2 && py < 25;
  c._wrap.visible = false;
  const mark = c.node.addChild(workbenchIcon(symbol));
  const hover = c.node.addChild(
    new Graphics()
      .roundRect(-2, -2, w + 2, 27, 4)
      .fill({ color: sea, alpha: 0.12 })
      .stroke({ color: sea, width: 1 }),
  );
  hover.eventMode = 'none';
  hover.visible = false;
  mark.tint = tint;
  c.onMouseEnter = (e) => {
    mark.tint = sea;
    hover.visible = true;
    if (e && label._label._cachedText !== label._rawText)
      tooltips.showText(e.clientX, e.clientY, label._rawText);
  };
  c.onMouseLeave = () => {
    mark.tint = tint;
    hover.visible = false;
    tooltips.scheduleHide(80);
  };
}

// Require the original navigation rail, size and title. A local gump
// override or a foreign shard reusing this serial keeps its own layout.
export function decorateArcaneStage(gump, info) {
  const [back, checker] = gump.children;
  const title = info.textLines?.[0],
    chapter = volumes.get(title);
  if (
    !chapter ||
    !(back instanceof ResizePic) ||
    back.gumpId !== 5054 ||
    back.width !== 620 ||
    back.height !== 502 ||
    back.x ||
    back.y ||
    !(checker instanceof CheckerTrans) ||
    checker.width !== 600 ||
    checker.height !== 482
  )
    return;
  const labels = new Map(
    gump.children.filter((c) => c instanceof CroppedText).map((c) => [c.x + ':' + c.y, c]),
  );
  const buttons = gump.children.filter((c) => c instanceof Button);
  if (
    !['Glass', 'Wires', 'House', 'Eras', 'Sky', 'Stage'].every(
      (name, i) =>
        labels.get(53 + i * 98 + ':459')?._rawText === name &&
        buttons.some((c) => c.x === 20 + i * 98 && c.y === 458 && c.normalGumpId === 4005),
    )
  )
    return;
  fitWorkbench(gump);
  if (profile.get('ui.illustratedGumps') === false) return;
  const page = [...volumes.keys()].indexOf(title);
  const ruins = page === 3 && info.textLines[1]?.startsWith('After');
  const art = ruins ? 'drowned-crossing' : chapter[0];
  const layer = new Container();
  layer.eventMode = 'none';
  gump.node.addChildAt(layer, gump.node.getChildIndex(checker.node) + 1);
  const base = layer.addChild(new Graphics());
  base
    .roundRect(1, 1, 618, 500, 8)
    .fill(0x071117)
    .stroke({ color: gold, width: 1.6 })
    .roundRect(5, 5, 610, 492, 6)
    .stroke(edge);
  const image = layer.addChild(new Container());
  image.mask = layer.addChild(new Graphics().roundRect(9, 9, 602, 393, 5).fill(0xffffff));
  const g = layer.addChild(new Graphics());
  veil ??= new FillGradient({
    type: 'linear',
    start: { x: 0, y: 0 },
    end: { x: 1, y: 0 },
    colorStops: [
      { offset: 0, color: '#030b16fa' },
      { offset: 0.4, color: '#071722cc' },
      { offset: 1, color: '#07172226' },
    ],
  });
  g.roundRect(9, 9, 602, 64, 5).fill(veil);
  g.rect(9, 73, 602, 330).fill({ color: ruins ? 0x051224 : 0x07131a, alpha: 0.84 });
  g.roundRect(15, 80, 312, 322, 6)
    .fill({ color: ruins ? 0x132340 : 0x101f2a, alpha: 0.7 })
    .stroke(edge);
  for (const y of [73, 409, 448]) {
    g.moveTo(15, y).lineTo(605, y).stroke(edge);
    g.poly([302, y, 310, y - 3, 318, y, 310, y + 3], true).fill(gold);
  }
  if (page === 1) {
    g.moveTo(91, 106).lineTo(91, 321).stroke(edge);
    for (let i = 0; i < 6; i++) {
      const y = 108 + 42 * i;
      g.moveTo(91, y).lineTo(111, y).stroke(edge);
      g.circle(91, y, 5).fill(0x0c1a21).stroke(edge).circle(91, y, 2).fill(sea);
    }
  } else if (page === 4) sky(g, info.textLines);
  for (const c of gump.children) {
    if (c instanceof StaticPic && page === 0 && c.itemId === 0xf26) c.node.visible = false;
    if (c instanceof StaticPic && page === 5 && [0x2106, 0x210d, 0x2107, 0x210c].includes(c.itemId)) {
      const beam = c.node.addChildAt(new Graphics(), 0);
      beam.eventMode = 'none';
      const y = 262 - c.y;
      beam.poly([19, y - 94, 26, y - 94, 43, y, 1, y], true).fill({ color: 0xffdf8f, alpha: 0.31 });
      beam.ellipse(22, y, 21, 12).fill({ color: 0xffedb5, alpha: 0.62 }).stroke(edge);
    }
    if (c instanceof StaticPic && c.itemId === 0x17cf && [2, 3, 5].includes(page)) {
      const portal = c.node.addChild(new Graphics());
      portal.eventMode = 'none';
      portal
        .ellipse(22, 22, 18, 10)
        .fill(0x063e50)
        .stroke({ color: sea, width: 1.5 })
        .ellipse(22, 22, 11, 6)
        .fill(0x37b4af)
        .stroke({ color: 0xe4fdf8, width: 1 })
        .ellipse(22, 22, 5, 3)
        .fill(0xffffcc);
      for (let i = 0; i < 5; i++) {
        const x = 11 + i * 5,
          y = 11 - (i % 3) * 6;
        portal
          .moveTo(x, 18)
          .lineTo(x, y)
          .stroke({ color: sea, width: 1.6, alpha: 0.6 })
          .circle(x, y, 1.3)
          .fill(0xfaffee);
      }
    }
    if (c instanceof StaticPic && [2, 5].includes(page) && c.itemId === 0xf26) {
      const tone = c.hue === 0x35 ? 0xffce65 : sea;
      const mark = c.node.addChild(new Graphics());
      mark.ellipse(22, 14, 15, 8).fill({ color: 0x05111a, alpha: 0.8 }).stroke({ color: tone, width: 1.75 });
      mark.poly([22, -9, 29, 1, 22, 13, 15, 1], true).fill(tone).stroke({ color: 0x06121b, width: 1.3 });
      mark.poly([22, -6, 26, 1, 22, 7], true).fill(0xffffff);
      mark.eventMode = 'none';
    }
    if (c instanceof ResizePic && c.gumpId === 9350) {
      c.node.visible = false;
      c.acceptMouseInput = false;
      g.roundRect(c.x, c.y, c.width, c.height, 4).fill(0x050c12).stroke(edge);
    }
    if (c instanceof CroppedText) {
      const heading = c.y === 16 || c.y === 93 || c.y === 92;
      typography(
        c,
        c.y === 44 ? sea : heading || c.y === 419 ? 0xffde9d : 0xecf3ef,
        c.y === 16 ? 18 : 14,
        heading ? 700 : 500,
      );
    }
  }
  // Mirror bearings come from the same two captions as the classic
  // client. The private inscription stays on the server until signalled.
  const bearings = page === 3 && labels.get('24:367')?._rawText.match(/North|East|South|West/g);
  if (bearings?.length === 2) {
    const ray = gump.node.addChild(new Graphics());
    ray.eventMode = 'none';
    const tone = ruins ? 0x66eeff : 0xffdf7c;
    for (let i = 0; i < 2; i++) {
      const x = 172 + 88 * i,
        y = 210 + 52 * i;
      const [dx, dy] = { North: [22, -13], East: [22, 13], South: [-22, 13], West: [-22, -13] }[bearings[i]];
      for (const width of [9, 4, 1.5])
        ray
          .moveTo(x, y)
          .lineTo(x + dx * 2, y + dy * 2)
          .stroke({ color: tone, width, alpha: 1 / width });
      ray.circle(x, y, 9).fill(0x0b161f).stroke({ color: tone, width: 1.7 });
      ray
        .moveTo(x - dy / 5, y + dx / 5)
        .lineTo(x + dy / 5, y - dx / 5)
        .stroke({ color: tone, width: 2 });
      ray
        .circle(x + dx * 2, y + dy * 2, 3)
        .fill(tone)
        .stroke({ color: 0xffffff, width: 1 });
    }
  }
  for (const b of buttons) {
    const label = labels.get(b.x + 33 + ':' + (b.y + 1));
    if (!label || b.normalGumpId !== 4005) continue;
    const nav = b.y === 458,
      idx = (b.x - 20) / 98;
    const tint = page === 0 && Object.hasOwn(facets, label._rawText) ? facets[label._rawText] : 0;
    const symbol = actions.find(([test]) => test.test(label._rawText))?.[1] ?? chapter[1];
    control(
      g,
      b,
      label,
      nav ? ([...volumes.values()][idx]?.[1] ?? 'rune') : symbol,
      nav && idx === page,
      tint,
    );
  }
  const token = gump.captureAsyncGeneration();
  Assets.load('/custom/ui/' + art + '.webp')
    .then((texture) => {
      if (!texture || texture.destroyed || !gump.asyncGenerationValid(token) || image.destroyed) return;
      const bg = image.addChild(new Sprite(texture));
      bg.scale.set(Math.max(602 / texture.width, 393 / texture.height));
      bg.position.set(310 - bg.width / 2, 9);
    })
    .catch(() => {});
}
