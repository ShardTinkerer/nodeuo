import { Assets, FillGradient, Graphics, Sprite } from 'pixi.js';
import { Control } from './control.js';
import { themeFor } from './voyage.js';
import { profile } from '../managers/profile-manager.js';

export const ORIGINALS_SERIF = 'Georgia, "Times New Roman", serif';
export const ORIGINALS_INK = 0xf0dfbd;
export const ORIGINALS_BRASS = 0x978064;

const ARMORY_TEXTURE = '/custom/ui/armory-leather.webp';
const GALLERY_TEXTURE = '/custom/ui/gallery-at-dusk.webp';
export function paperdollChromeLayout(player, originals = true) {
  if (player) return {
    width: 412, height: 476, originals,
    portrait: { x: 113, y: 53, w: 186, h: 255 },
    body: { x: 114, y: 59 },
    name: { x: 85, y: 10, w: 242, h: 35 },
    racks: [16, 307], slot: 42, slotSpacing: 47, slotTop: 79,
    actions: [
      [210, 435, 'help'], [113, 435, 'options'], [307, 435, 'logout'],
      [210, 403, 'book'], [113, 403, 'skills'], [307, 403, 'profile'],
      [16, 435, 'peace'], [16, 403, 'status'],
    ],
  };
  return {
    width: 262, height: 314,
    portrait: { x: 9, y: 13, w: 242, h: 248 },
    name: { x: 15, y: 271, w: 176, h: 25 },
    backpack: { x: 199, y: 251, width: 48, height: 42 },
  };
}

function inset(g, x, y, w, h, color = 0x101416) {
  return g.roundRect(x, y, w, h, 5).fill(color)
    .stroke({ color: 0x61513d, width: 1 });
}

/** Small recessed plate for a caption or a dock, in the same finish as the frame. */
export function drawOriginalsPlaque(g, { x, y, w, h, fill = 0x171b1c }) {
  g.roundRect(x, y + 1, w, h, 3).fill({ color: 0x090b0d, alpha: .8 });
  g.roundRect(x, y, w, h, 3).fill(fill).stroke({ color: 0x756047, width: 1 });
  g.moveTo(x + 5, y + 1.5).lineTo(x + w - 5, y + 1.5)
    .stroke({ color: 0xe7c69a, alpha: .22, width: 1 });
  return g;
}

export function drawOriginalsAction(g, width, height, { enabled, pressed, highlighted, selected }) {
  const cut = Math.min(3, height / 4);
  const face = !enabled ? 0x222525 : pressed ? 0x191b1d : selected ? 0x553229 : highlighted ? 0x40382e : 0x282b2b;
  const edge = !enabled ? 0x53504a : selected ? 0xd19272 : highlighted ? 0xdac095 : 0x746047;
  g.clear().poly([cut, 1, width - cut, 1, width - 1, cut, width - 1, height - cut,
    width - cut, height - 1, cut, height - 1, 1, height - cut, 1, cut])
    .fill(face).stroke({ color: edge, width: 1 });
  g.moveTo(cut + 1, 2.5).lineTo(width - cut - 1, 2.5)
    .stroke({ color: 0xf3d7ab, alpha: !enabled || pressed ? .08 : .25, width: 1 });
  g.moveTo(cut + 1, height - 2.5).lineTo(width - cut - 1, height - 2.5)
    .stroke({ color: 0x0b0c0d, alpha: .75, width: 1 });
}

/** Visual frame with the same rectangular event surface as the classic gump. */
export class OriginalsPaperdollFrame extends Control {
  constructor(layout) {
    super();
    const { width, height, portrait, name } = layout;
    this.setSize(width, height);
    this.isDragHandle = true;
    if (layout.racks) {
      this._mountEquipmentFrame(layout);
      return;
    }
    const base = new Graphics();
    base.roundRect(.5, .5, width - 1, height - 1, 8).fill(0x161b1f)
      .stroke({ color: 0x0b0d10, width: 1 });
    inset(base, portrait.x, portrait.y, portrait.w, portrait.h, 0x282b2e);
    this.node.addChild(base);

    const vignette = new Graphics();
    // A soft key light keeps grey equipment readable against the leather.
    for (let i = 0; i < 12; i++) {
      const factor = 1 - i * .061;
      vignette.ellipse(99, 144, 81 * factor, 109 * factor)
        .fill({ color: 0xb9ae91, alpha: .012 });
    }
    vignette.ellipse(100, 240, 40, 4).fill({ color: 0x080a0c, alpha: .13 });
    vignette.ellipse(100, 240, 33, 3.2).fill({ color: 0x080a0c, alpha: .16 });
    vignette.ellipse(100, 240, 25, 2.4).fill({ color: 0x080a0c, alpha: .13 });
    this.node.addChild(vignette);

    const trim = new Graphics();
    trim.roundRect(2.5, 2.5, width - 5, height - 5, 7)
      .stroke({ color: ORIGINALS_BRASS, width: 1 });
    trim.roundRect(5.5, 5.5, width - 11, height - 11, 6)
      .stroke({ color: 0x514537, width: 1 });
    drawOriginalsPlaque(trim, name);
    for (const x of [8.5, width - 8.5]) {
      for (const y of [8.5, height - 8.5]) {
        trim.circle(x, y + .5, 1.8).fill(0x131515);
        trim.circle(x, y, 1.2).fill(0xa58a65);
      }
    }
    this.node.addChild(trim);

    const generation = this.captureAsyncGeneration();
    const mountTexture = async (file, { x, y, w, h }, alpha) => {
      try {
        const texture = await Assets.load(file);
        if (!this.asyncGenerationValid(generation)) return;
        const surface = new Sprite(texture);
        surface.position.set(x + 1, y + 1);
        surface.width = w - 2;
        surface.height = h - 2;
        surface.alpha = alpha;
        const mask = new Graphics().roundRect(x + 1, y + 1, w - 2, h - 2, 4).fill(0xffffff);
        this.node.addChildAt(mask, 1);
        this.node.addChildAt(surface, 2);
        surface.mask = mask;
      } catch {
        if (file === GALLERY_TEXTURE && this.asyncGenerationValid(generation)) {
          await mountTexture(ARMORY_TEXTURE, portrait, .56);
        }
      }
    };
    void mountTexture(GALLERY_TEXTURE, portrait, .92);
  }

  _mountEquipmentFrame({ width: w, height: h, portrait, originals }) {
    const base = new Graphics();
    base.roundRect(.5, .5, w - 1, h - 1, 12).fill(0x080f12).stroke({ width: 1, color: 0x020708 });
    const [ink, , , panel] = themeFor(profile.get('ui.theme'));
    base.roundRect(5, 5, w - 10, h - 10, 8).fill(ink);
    base.roundRect(8, 8, w - 16, 40, 6).fill(panel);
    this.node.addChild(base);
    const trim = new Graphics();
    trim.roundRect(2.5, 2.5, w - 5, h - 5, 10).stroke({ width: 1, color: 0xad8954 });
    trim.roundRect(5.5, 5.5, w - 11, h - 11, 8).stroke({ width: 1, color: 0x514634 });
    for (const x of [11, w - 11]) for (const y of [11, h - 11]) {
      const dx = x > 100 ? -1 : 1, dy = y > 100 ? -1 : 1;
      trim.moveTo(x + dx * 23, y - dy * 5).lineTo(x + dx * 8, y - dy * 5).lineTo(x - dx * 5, y + dy * 8)
        .lineTo(x - dx * 5, y + dy * 22).stroke({ width: 1, color: 0xb1915c });
      gem(trim, x, y, 3.2);
    }
    for (const y of [47.5, 355.5, 396.5]) {
      trim.moveTo(16, y).lineTo(w - 16, y).stroke({ width: 1, color: y < 50 ? 0x886b42 : 0x514636 });
    }
    const { x, y, w: pw, h: ph } = portrait;
    trim.roundRect(x - 2, y - 2, pw + 4, ph + 4, 6).stroke({ width: 1, color: 0x655338 });
    trim.roundRect(x, y, pw, ph, 5).stroke({ width: 1, color: 0xc49b63 });
    for (const side of [-1, 1]) {
      const cx = w / 2;
      trim.moveTo(cx + side * 72, y - 5).lineTo(cx + side * 18, y - 5)
        .lineTo(cx + side * 6, y + 4).lineTo(cx, y + 8)
        .stroke({ width: 1, color: 0xcea368 });
      trim.moveTo(cx + side * 12, y - 6).lineTo(cx, y + 5).lineTo(cx, y - 6).fill(0x101b20);
      const edge = side === 1 ? x + pw : x;
      trim.moveTo(edge, y + ph - 18).lineTo(edge - side * 18, y + ph)
        .stroke({ width: 1.5, color: 0xb89868 });
    }
    gem(trim, w / 2, y - 4, 6.5);
    this.node.addChild(trim);
    const gallery = drawPortraitAlcove(pw, ph);
    gallery.position.set(x, y);
    this.node.addChildAt(gallery, 1);
    const generation = this.captureAsyncGeneration();
    const texture = async (file, x, y, width, height, alpha) => {
      try {
        const art = await Assets.load(file);
        if (!this.asyncGenerationValid(generation)) return;
        const surface = new Sprite(art);
        surface.position.set(x, y);
        surface.width = width;
        surface.height = height;
        surface.alpha = alpha;
        if (file === GALLERY_TEXTURE) {
          const shade = new Graphics().rect(x, y, width, height).fill(portraitShade());
          gallery.visible = false;
          this.node.addChildAt(surface, this.node.getChildIndex(trim));
          this.node.addChildAt(shade, this.node.getChildIndex(trim));
          this.galleryReady = true;
        } else this.node.addChildAt(surface, 1);
      } catch { /* The vector frame is complete if an illustration fails to load. */ }
    };
    if (originals) void texture(GALLERY_TEXTURE, x, y, pw, ph, 1);
    void texture(ARMORY_TEXTURE, 7, 7, w - 14, h - 14, .22);
  }
}

function gem(g, x, y, r) {
  g.poly([x, y - r, x + r, y, x, y + r, x - r, y]).fill(0x102e30)
    .stroke({ width: 1, color: 0xc7a569 });
  g.poly([x, y - r + 1, x + r - 1, y, x, y + 1, x - r + 1, y]).fill(0x65c5ae);
}

// The art in the optional gallery is brighter than the native equipment
// layers. Keep the lanterns and the brass floor lit, shading just the alcove.
// Pixi generates the small gradient texture once for all subsequent opens.
let galleryShade;
function portraitShade() {
  return galleryShade ??= new FillGradient({
    type: 'radial', center: { x: .5, y: .51 }, outerRadius: .49, textureSize: 192,
    colorStops: [
      { offset: 0, color: '#000103e8' }, { offset: .48, color: '#000103c9' },
      { offset: .74, color: '#00010378' }, { offset: 1, color: '#00010300' },
    ],
  });
}

// Native UO gumps have opaque black pixels along their silhouettes. A dark
// recess keeps those pixels unobtrusive without editing the body, equipment
// or their hit masks. Confine bright details to the sides and below the feet.
function drawPortraitAlcove(w, h) {
  const g = new Graphics().rect(0, 0, w, h).fill(0x020304);
  const cx = w / 2;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? 0 : w;
    const at = distance => edge - side * distance;
    // A recessed, pointed arch and very faint blue-black side light.
    for (let i = 0; i < 10; i++) {
      const d = 48 - i * 4;
      g.moveTo(edge, 0).lineTo(cx, 0).quadraticCurveTo(at(d), 20, at(d), 64)
        .lineTo(at(d), 196).lineTo(edge, 211).closePath().fill({ color: 0x1e3339, alpha: .055 });
    }
    for (const d of [5, 9]) {
      g.moveTo(at(d), 198).lineTo(at(d), 64).quadraticCurveTo(at(d), 24, cx, d)
        .stroke({ color: d === 5 ? 0x514532 : 0x81663f, width: 1 });
    }
    for (const y of [59, 64, 190, 195]) {
      g.rect(Math.min(edge, at(13)), y, 13, 3).fill(0x322c23)
        .rect(Math.min(edge, at(13)), y, 13, 1).fill(0x88683d);
    }
    const x = at(21);
    g.moveTo(x, 35).lineTo(x, 65).stroke({ width: 1, color: 0x70502e });
    for (let i = 0; i < 12; i++) {
      g.ellipse(x, 73, 20 - 1.4 * i, 28 - 1.8 * i).fill({ color: 0xf99830, alpha: .012 + .005 * i });
    }
    g.poly([x, 62, x + 5, 68, x + 3, 78, x, 82, x - 3, 78, x - 5, 68]).fill(0x392215)
      .stroke({ width: 1, color: 0xbf8c49 });
    g.rect(x - 2, 68, 4, 9).fill(0xffac43).rect(x - 1, 69, 2, 6).fill(0xfff1b3);
    g.circle(x, 85, 1).fill(0xba8649);
  }
  g.ellipse(cx, 226, 73, 19).fill(0x191714).stroke({ color: 0x59462c, width: 1 });
  g.ellipse(cx, 222, 73, 18).fill(0x0d1113).stroke({ color: 0xa57c45, width: 1 });
  g.ellipse(cx, 222, 68, 16).stroke({ color: 0x473b29, width: 1 });
  g.ellipse(cx, 222, 57, 11).fill(0x030405);
  gem(g, cx, 242, 3);
  return g;
}
