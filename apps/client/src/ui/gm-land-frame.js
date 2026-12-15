import { Graphics } from 'pixi.js';
import { Button } from './controls/button.js';
import { CroppedText } from './controls/cropped-text.js';
import { ResizePic } from './controls/resize-pic.js';
import { TextInput } from './controls/text-input.js';
import { fitHud, hudViewport, watchHudLayout } from './gumps/hud-frame.js';
import { workbenchIcon, workbenchSymbol } from './gm-land-icons.js';
import { fitLabel } from './fit-label.js';
import { tooltips } from '../managers/tooltip-manager.js';

const illustrations = [
  'green-acres', 'drowned-crossing', 'drawing-room', 'mentor', 'armory-leather',
  'arcane-academy', 'valley-at-dawn', 'astral-archive', 'seven-ports', 'noticeboard',
];
const guideArt = new Map([
  ['Academy', 'arcane-academy'], ['Market', 'noticeboard'], ['Arena', 'armory-leather'],
  ['Building plot', 'drawing-room'], ['Crypt', 'drowned-crossing'], ['Lantern Row', 'vesper-night'],
  ['Stables', 'mentor'], ['Endurance track', 'vesper-dawn'], ['Thieves guild', 'gallery-at-dusk'],
  ['Open field', 'valley-at-dawn'], ['Sea trials', 'seven-ports'], ['Ember Vault', 'astral-archive'],
]);

// A custom layout can reuse the same server serial. Require the stock
// navigation rail, selected tab and two footer actions before skinning it.
export function workbenchPage(children) {
  const checker = children[1];
  if (checker?.x !== 10 || checker.y !== 10 || checker.width !== 590 || checker.height !== 480) return null;
  const buttons = children.filter(c => c instanceof Button);
  const at = (id, x, y) => buttons.find(b => b.buttonId === id && b.x === x && b.y === y);
  if (!at(50, 21, 454) || !at(51, 176, 454)) return null;
  let section;
  for (let i = 0; i < illustrations.length; i++) {
    const y = 100 + i * 33;
    if (!children.some(c => c instanceof CroppedText && c.x === 53 && c.y === y + 1)) return null;
    if (at(i + 10, 21, y)?.normalGumpId === 4006) section = i + 10;
  }
  if (!section) return null;
  const guide = section === 10 && children.some(c => c.x === 24 && c.y === 19 && c._rawText?.endsWith('Field guide'));
  const station = guide && children.find(c => c.x === 176 && c.y === 99)?._rawText?.split('·')[0].trim();
  return { section, guide, art: guideArt.get(station) ?? illustrations[section - 10] };
}

function compass(g, x, y, brass) {
  const line = { width: 1, color: brass, alpha: .58 };
  g.circle(x, y, 13).stroke(line).circle(x, y, 10).stroke(line);
  for (let i = 0; i < 8; i++) {
    const dx = Math.cos(i * Math.PI / 4), dy = Math.sin(i * Math.PI / 4);
    const r = i % 2 ? 8 : 17;
    g.poly([x - dy * 2, y + dx * 2, x + dx * r, y + dy * r, x + dy * 2, y - dx * 2], true)
      .fill({ color: brass, alpha: i % 2 ? .38 : .85 });
  }
  g.circle(x, y, 2).fill(0xffedb5);
}

function drawField(g, children, section, brass, accent) {
  if (section === 10) {
    // Let long or translated headings use the entire row.
    const heading = children.find(c => c.x === 176 && c.y === 99);
    if (heading?._label?.width < 325) {
      g.moveTo(506, 111).lineTo(544, 111).stroke({ width: 1, color: brass, alpha: .5 });
      compass(g, 568, 111, brass);
    }
  }
  for (const c of children) {
    if (c.width <= 48 && c.x >= 535 && c.y >= 164 && c.y < 395 && c.height >= 28) {
      g.roundRect(534, c.y, 52, 29, 4).fill({ color: 0x02070e, alpha: .65 })
        .stroke({ color: brass, width: 1, alpha: .45 });
    }
    if (section === 12 && c.x === 428 && c.y === 198 && c.width === 153) {
      // Isometric blueprint under the live multi. The bounds and all
      // house tiles still come from the server.
      g.roundRect(425, 197, 158, 158, 5).fill(0x102632).stroke({ color: brass, width: 1, alpha: .75 });
      for (let i = 0; i <= 12; i++) {
        const x = i * 6;
        g.moveTo(432 + x, 280 - x / 2).lineTo(504 + x, 316 - x / 2);
        g.moveTo(432 + x, 280 + x / 2).lineTo(504 + x, 244 + x / 2);
      }
      g.stroke({ width: 1, color: accent, alpha: .35 });
      for (let i = 0; i <= 28; i++) {
        g.moveTo(434 + i * 5, 347).lineTo(434 + i * 5, i % 4 ? 344 : 340);
      }
      g.stroke({ width: 1, color: brass, alpha: .8 });
    }
    if (section === 11 && c.x === 433 && c.y === 289 && c.width === 132) {
      g.ellipse(499, 407, 62, 15).fill({ color: accent, alpha: .09 })
        .stroke({ color: accent, width: 1, alpha: .6 });
      g.ellipse(499, 407, 51, 11).stroke({ color: brass, width: 1, alpha: .7 });
    }
  }
}

function typeset(c, hue, size = 14, weight = 600) {
  const label = c._label;
  label.setHue(hue);
  label.setTypography(size, weight);
  // CroppedText measured before the typography change. Fit again with a
  // small amount of horizontal compression before using an ellipsis.
  fitLabel(label, c._rawText, c.width / .88);
  label.node.scale.set(Math.min(1, c.width / Math.max(1, label.width)),
    Math.min(1, c.height / Math.max(1, label.height)));
  label.node.y = Math.max(0, Math.floor((c.height - label.height) / 2) - 1);
}

// Keep the full set of actions above the DOM journal/chat at high UI
// scales. Positions and pointer targets use the same logical coordinates.
export function fitWorkbench(gump) {
  const search = gump.children.find((c) => c instanceof Button && c.buttonId === 60);
  const query = gump.children.find((c) => c instanceof TextInput && c.entryId === 1);
  if (search && query) query.onSubmit = () => search.onClick(0);
  const stop = watchHudLayout(gump, () => {
    const viewport = hudViewport(gump);
    const journal = document.getElementById('uo-journal')?.getBoundingClientRect();
    if (journal?.height) viewport.height = Math.min(viewport.height, journal.top / viewport.scale);
    const commands = document.getElementById('uo-cmd-panel');
    if (commands) {
      const available = commands.getBoundingClientRect().left / viewport.scale;
      if (available > Math.min(gump.width * 0.8, viewport.width * 0.85)) viewport.width = available;
    }
    // Leave the toolbar and action deck visible whenever the text still
    // fits at a readable scale. On smaller displays prefer a larger menu.
    const top = gump._uiManager?.findGump(g => g.type === 'topbar');
    const deck = gump._uiManager?.findGump(g => g.type === 'actionbar');
    const start = top ? top.y + top.height * (top.contentScale || 1) + 6 : 4;
    const end = Math.min(viewport.height, deck?.y || viewport.height) - 5;
    const fit = Math.min(1, (end - start) / gump.height, (viewport.width - 8) / gump.width);
    if (fit >= 0.9) {
      gump.setPosition((viewport.width - gump.width * fit) / 2, (start + end - gump.height * fit) / 2);
      fitHud(gump, viewport, fit);
    } else fitHud(gump, viewport);
  });
  gump.node.once('destroyed', stop);
}

// Keep the server reply ID, text, entry fields and tab order intact. Only
// the stock GM Land frame widens the target to include its adjacent caption.
export function decorateWorkbench(children, base, panel, brass, accent, { section, guide }) {
  const labels = new Map(children.filter((c) => c instanceof CroppedText).map((c) => [c.x + ':' + c.y, c]));
  const navIds = new Set(children.filter(c => c instanceof Button && c.x === 21).map(c => c.y + 1));
  base.roundRect(13, 89, 152, 341, 5).fill({ color: 0x060f16, alpha: .78 })
    .stroke({ color: brass, width: 1, alpha: .42 });
  base.roundRect(14, 442, 582, 44, 5).fill({ color: panel, alpha: .4 });
  drawField(base, children, section, brass, accent);
  if (guide) {
    base.roundRect(171, 126, 422, 164, 6).fill({ color: 0x07121a, alpha: .8 })
      .stroke({ color: brass, alpha: .58, width: 1 });
    base.moveTo(179, 167).lineTo(583, 167).stroke({ color: brass, alpha: .5, width: 1 });
    for (const y of [180, 216, 252]) {
      base.roundRect(175, y - 3, 414, 29, 3).fill({ color: panel, alpha: .65 });
      base.roundRect(173, y + 3, 2, 17, 1).fill(accent);
    }
  }
  for (const c of children) {
    if (c instanceof ResizePic && c.gumpId === 9350) {
      c.node.visible = false;
      c.acceptMouseInput = false;
      base
        .roundRect(c.x + 1, c.y, c.width - 2, c.height, 4)
        .fill(0x050e14)
        .stroke({ color: brass, alpha: 0.75, width: 1 });
    }
    if (c instanceof CroppedText) {
      if (c.x === 53 && c.y >= 99 && c.y <= 402 && !navIds.has(c.y)) {
        typeset(c, 0xb7c2c7, 13);
        const lock = base.parent.addChild(workbenchIcon('lock'));
        lock.position.set(c.x - 30, c.y);
        lock.tint = 0x9aa2a8;
      }
      if (c.x === 176 && c.y === 99) typeset(c, 0xffdf9e, 16, 700);
      if (c.x === 24 && c.y === 19) typeset(c, 0xffe6af, 18, 700);
      if (c.x === 320 && c.y === 455) typeset(c, 0xf2d6a5, 13);
      if (guide && c.x === 178 && c.y === 136) typeset(c, 0xb5f2e3);
      if (guide && c.x === 178 && [180, 216, 252].includes(c.y)) typeset(c, 0xf4f3e8);
    }
    if (!(c instanceof Button) || ![4005, 4006].includes(c.normalGumpId)) continue;
    const text = labels.get(c.x + 32 + ':' + (c.y + 1));
    if (!text || text.width > 390) continue;
    const nav = c.x === 21 && c.y < 430;
    const selected = c.normalGumpId === 4006;
    const width = text.width + 32;
    const district = section === 10 && c.y >= 140 && c.y <= 390 && !nav;
    const color = selected ? accent : brass;
    base
      .roundRect(c.x - 3, c.y - 3, width + 3, 28, 4)
      .fill({ color: selected ? accent : nav ? 0x07121a : panel, alpha: selected ? .25 : nav ? .25 : .82 })
      .stroke({ color, width: 1, alpha: selected ? .85 : nav ? .12 : district ? .65 : .41 });
    if (selected) base.roundRect(c.x - 3, c.y + 1, 3, 20, 1).fill(accent);
    if (!nav) {
      base.moveTo(c.x + 26, c.y + 2).lineTo(c.x + 26, c.y + 20)
        .stroke({ color: brass, width: 1, alpha: .32 });
      base.moveTo(c.x + 2, c.y - 1).lineTo(c.x + width - 5, c.y - 1)
        .stroke({ color: 0xffe5a1, width: 1, alpha: .1 });
    }
    typeset(text, selected ? 0xa2ffe6 : nav || c.y >= 435 ? 0xffe6af : 0xedf4f3, 14, selected ? 700 : 600);
    text.acceptMouseInput = false;
    c.hitTest = (x, y) => x >= -3 && x < width && y >= -3 && y < 25;
    c._wrap.visible = false;
    const highlight = c.node.addChild(new Graphics().roundRect(-3, -3, width + 3, 28, 4)
      .fill({ color: accent, alpha: .14 }).stroke({ color: accent, width: 1 }));
    highlight.eventMode = 'none';
    const symbol = workbenchSymbol(section, c.buttonId, text._rawText);
    const glyph = c.node.addChild(workbenchIcon(symbol));
    const draw = (hover) => {
      highlight.visible = hover;
      glyph.tint = selected || hover ? accent : nav ? 0xe9bd78 : district ? 0x8edbc7 : 0xe5bd7f;
    };
    draw(false);
    const clipped = text._label._cachedText !== text._rawText;
    c.onMouseEnter = (event) => {
      draw(true);
      if (clipped && event) tooltips.showText(event.clientX, event.clientY, text._rawText);
    };
    c.onMouseLeave = () => {
      draw(false);
      if (clipped) tooltips.scheduleHide(80);
    };
  }
}
