// Drawing details used only by the two HUD strips and their maps.
// The brass furniture is vector art. Radar pixels and spell icons retain
// their original textures, filtering and colours.
import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { Label } from '../controls/label.js';
import { profile } from '../../managers/profile-manager.js';
import { bus } from '../../core/event-bus.js';
import { themeFor } from '../voyage.js';

export const BRASS = 0xad8954;
export const IVORY = 0xf1dfbf;
export const JADE = 0x65c5ae;
export const INK = 0x111c21;
export const FACETS = ['Felucca', 'Trammel', 'Ilshenar', 'Malas', 'Tokuno', 'Ter Mur'];

export function paintHudFrame(g, w, h) {
  const [ink, brass, , panel] = themeFor(profile.get('ui.theme'));
  g.clear()
    .roundRect(1, 3, w, h, 5).fill({ color: 0x030605, alpha: 0.6 })
    .roundRect(0, 0, w, h, 5).fill(ink).stroke({ width: 1, color: brass })
    .roundRect(2, 2, w - 4, h - 4, 4).stroke({ width: 1, color: panel })
    .moveTo(6, 1).lineTo(w - 6, 1).stroke({ width: 1, color: 0xf6d991, alpha: .36 });
  for (const x of [4, w - 4]) {
    for (const y of [4, h - 4]) {
      const dx = x > 4 ? -1 : 1, dy = y > 4 ? -1 : 1;
      g.moveTo(x, y + dy * 6).lineTo(x, y).lineTo(x + dx * 6, y)
        .stroke({ width: 1, color: brass })
        .circle(x, y, 1.4).fill(0xe4c181);
    }
  }
  return g;
}

/** Two-tone compass rose, oriented north like both radar textures. */
export function compassRose(radius = 10) {
  const g = new Graphics();
  g.circle(0, 0, radius * .71).stroke({ width: 1, color: BRASS });
  for (let i = 0; i < 8; i++) {
    const t = i * Math.PI / 4;
    const dx = Math.sin(t), dy = -Math.cos(t);
    const len = radius * (i % 2 ? .56 : 1);
    const half = radius * (i % 2 ? .11 : .18);
    g.poly([0, 0, len * dx, len * dy, half * (dx - dy), half * (dy + dx)])
      .fill(i === 0 ? JADE : 0xe3c281)
      .poly([0, 0, len * dx, len * dy, half * (dx + dy), half * (dy - dx)])
      .fill(i === 0 ? 0x337f72 : 0x8c6631);
  }
  return g.circle(0, 0, radius * .13).fill(IVORY);
}

export function playerPin() {
  return new Graphics().circle(0, 0, 6).fill({ color: INK, alpha: .87 })
    .stroke({ width: 1, color: IVORY })
    .poly([0, -4, 4, 0, 0, 4, -4, 0]).fill(0xffda73);
}

export function fitHudLabel(label, x, y, w, h, align = 'center') {
  const scale = Math.min(1, w / Math.max(1, label.width), h / Math.max(1, label.height));
  label.node.scale.set(scale);
  const gap = w - label.width * scale;
  label.setPosition(Math.round(x + (align === 'left' ? 0 : align === 'right' ? gap : gap / 2)),
    Math.round(y + (h - label.height * scale) / 2));
}

export function addHudFrame(gump, width, height, title) {
  gump.setSize(width, height);
  const chrome = paintHudFrame(new Graphics(), width, height);
  gump.node.addChild(chrome);
  const handle = new Control();
  handle.setSize(width, height);
  handle.isDragHandle = true;
  gump.add(handle);
  const rose = compassRose(10);
  rose.position.set(19, 14);
  gump.node.addChild(rose);
  const heading = gump.add(new Label(title, { font: 'Georgia', fontSize: 14, hue: IVORY }));
  fitHudLabel(heading, 33, 5, width - 41, 18, 'left');
  return chrome;
}

/** A 1.25× UI still uses logical coordinates. A large map can shrink to
 * fit, but the clickable area and drag math must always use the same scale. */
export function hudViewport(gump) {
  const scale = gump._uiManager?.scale || Number(profile.get('ui.scale')) || 1.25;
  return { scale, width: (globalThis.innerWidth || 1024) / scale,
    height: ((globalThis.innerHeight || 768) - 60) / scale };
}

export function fitHud(gump, viewport = hudViewport(gump), maxScale = 1) {
  const scale = Math.max(.1, Math.min(maxScale, (viewport.width - 8) / gump.width,
    (viewport.height - 8) / gump.height));
  gump.contentScale = scale;
  gump.node.scale.set(scale);
  gump.setPosition(Math.max(0, Math.min(gump.x, viewport.width - gump.width * scale - 4)),
    Math.max(0, Math.min(gump.y, viewport.height - gump.height * scale - 4)));
  gump._invalidateUiPickCache();
}

export function watchHudLayout(gump, layout) {
  const unsubs = [
    bus.on('ui:viewport-resized', layout),
    bus.on('profile:changed', ({ path } = {}) => { if (path === 'ui.scale' || path === 'ui.theme') layout(); }),
    bus.on('profile:bound', layout),
    bus.on('profile:reset', layout),
    // UIManager restores saved positions right before this event.
    bus.on('gump:opened', ({ gump: opened }) => { if (opened === gump) layout('opened'); }),
  ];
  return () => { for (const unsub of unsubs) unsub(); };
}
