// BookGump — modern 2-page parchment book reader/editor. Mirrors
// CUO `Game/UI/Gumps/ModernBookGump.cs`. Two facing pages render side
// by side with page-corner navigation; in editable books the page text
// is editable in-place (multi-line `<textarea>` overlays mounted on the
// Pixi canvas via `gc.domMount`).
//
// Server hooks:
//   - 0xD4 OpenBookNew opens the book (handled in net handlers).
//   - 0x66 BookPageData replies with up-to-N pages of text.
//   - We post edits back via `buildBookPage` per page.

import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';
import { Control } from '../control.js';
import { Graphics } from 'pixi.js';
import { GumpPic } from '../controls/gump-pic.js';
import { assets } from '../../assets/asset-manager.js';
import { ORIGINALS_FILE } from '../../assets/original-art-index.js';
import { net } from '../../net/net-client.js';
import { buildBookPage, buildBookHeader, buildBookHeaderOld, buildBookPageDataRequest } from '../../net/outgoing.js';
import { world } from '../../world/world.js';
import { BookReader } from '../book-reader.js';
import { bus } from '../../core/event-bus.js';
import { mergeBookPages } from './book-page-data.js';
import { ORIGINAL_BOOK_SLICES } from './originals-book-slices.js';

const PAGE_W   = 220;
const PAGE_H   = 280;
const GAP      = 16;
const LINES_PER_PAGE = 14;

class PageCorner extends Control {
  constructor(label, side, onClick) {
    super();
    this.width = 24;
    this.height = 24;
    this.acceptMouseInput = true;
    this._g = new Graphics();
    this._g.poly(side === 'left'
      ? [0, 0, 24, 12, 0, 24]
      : [24, 0, 0, 12, 24, 24])
      .fill({ color: 0x6a4a18, alpha: 0.85 })
      .stroke({ width: 1, color: 0xfff0c0 });
    this.node.addChild(this._g);
    this._lbl = new Label(label, { fontSize: 14, hue: 0xfff0c0 });
    this._lbl.setPosition(side === 'left' ? 4 : 8, 4);
    this._lbl.acceptMouseInput = false;
    this.add(this._lbl);
    this._onClick = onClick;
  }
  onClick() { this._onClick?.(); }
}

export class BookGump extends WindowGump {
  /** @param {{serial:number, writable:boolean, pageCount:number,
   *           title:string, author:string, pages?:Array<string[]>}} info */
  constructor(info) {
    const originals = assets.graphicsVersion === 'originals';
    super({
      title: info.title || 'Book',
      width: PAGE_W * 2 + GAP * 2 + 16,
      height: PAGE_H + 80,
      x: 220, y: 140,
      backgroundId: originals ? 0x0A28 : 0x1F40,
    });
    this.info = info;
    this.info.pages ??= [];
    this.pageIndex = 0;        // index of the LEFT page (right = +1)
    this._labelsLeft   = [];
    this._labelsRight  = [];
    this._domEditors   = [];
    this._editedPages  = new Set();

    // Author / title strip.
    this._titleLbl = new Label(info.title || '(untitled)', { fontSize: 13, hue: 0xfff0c0, maxWidth:440 });
    this.addContent(this._titleLbl, 12, 28);
    this._authorLbl = new Label(`by ${info.author || 'unknown'}`, { fontSize: 12, hue: 0xd6b178 });
    this.addContent(this._authorLbl, 12, 44);

    // Page corners.
    const prev = new PageCorner('◀', 'left', () => this._turnPage(-2));
    prev.setPosition(8, PAGE_H + 50);
    this.add(prev);
    const next = new PageCorner('▶', 'right', () => this._turnPage(+2));
    next.setPosition(this._w - 32, PAGE_H + 50);
    this.add(next);

    // Page indicator.
    this._pageIndicator = new Label('', { fontSize: 12, hue: 0xf3dfa3 });
    this.addContent(this._pageIndicator, 46, PAGE_H + 55);
    const reader = new Button({width:118,height:24,flat:true,label:'Reader & notes'});
    reader.setPosition(this._w-166,PAGE_H+49);
    reader.onClick=()=>this._openReader();
    this.add(reader);

    // Save (editable books).
    if (info.writable) {
      const save = new Button({
        normalGumpId: 0x0481, pressedGumpId: 0x0482,
        width: 60, height: 22,
        label: 'Save', action: ButtonAction.Activate,
      });
      save.setPosition(this._w / 2 - 30, PAGE_H + 50);
      save.onClick = () => this._saveAll();
      this.add(save);
    }

    this._renderPair();
    if (originals) void this._mountOriginalBook();
  }

  async _mountOriginalBook() {
    const generation = this.captureAsyncGeneration();
    const textures = await Promise.all(ORIGINAL_BOOK_SLICES.map(({ id }) => assets.gumpTexture(id))).catch(() => []);
    if (!this.asyncGenerationValid(generation) || textures.length !== ORIGINAL_BOOK_SLICES.length
      || textures.some(texture => !ORIGINALS_FILE.test(texture?._uoGfxV2File ?? ''))) return;

    this._bg.node.sortableChildren = true;
    for (const [i, { id, rect: [x, y, w, h] }] of ORIGINAL_BOOK_SLICES.entries()) {
      const left = Math.round(x * this._w), top = Math.round(y * this._h);
      const picture = new GumpPic(id, {
        width: Math.round((x + w) * this._w) - left,
        height: Math.round((y + h) * this._h) - top,
        textureOverride: textures[i], showShimmer: false, showFallback: false,
      });
      picture.acceptMouseInput = false;
      picture.setPosition(left, top);
      picture.node.zIndex = 1;
      this._bg.add(picture);
    }
    this._authorLbl.setHue(0xd6b178);
    this._pageIndicator.setHue(0xc4a477);
  }

  get type() { return `book:${this.info.serial}`; }
  get positionKey() { return 'book'; }

  dispose() {
    this._reader?.dispose();
    for (const ed of this._domEditors) ed.remove();
    this._domEditors.length = 0;
    super.dispose();
  }

  applyPages(pages) {
    if (this.info.writable&&!this._reader) this._captureEditors();
    const changed = mergeBookPages(this.info, pages, this._editedPages);
    if (this._reader) { this._reader.refresh(changed);return; }
    if (this.info.writable) {
      for (const editor of this._domEditors) {
        const index = Number(editor.dataset.bookPage);
        if (changed.has(index)) editor.value = this.info.pages[index].join('\n');
      }
    } else if (changed.has(this.pageIndex) || changed.has(this.pageIndex + 1)) {
      this._renderPair();
    }
  }

  _turnPage(delta) {
    const newIdx = Math.max(0, Math.min(((this.info.pageCount | 0) - 1)&~1,
                                       this.pageIndex + delta));
    if (newIdx === this.pageIndex) return;
    if (this.info.writable) this._captureEditors();   // persist edits before flip
    this.pageIndex = newIdx;
    this._requestMissing(newIdx);
    this._requestMissing(newIdx+1);
    this._renderPair();
  }

  _requestMissing(index) {
    if (index<0 || index>=this.info.pageCount || this.info.pages[index]!=null) return;
    net.send(buildBookPageDataRequest(this.info.serial,index+1));
  }

  _openReader() {
    if (this._reader) return;
    this._captureEditors();
    for (const ed of this._domEditors) ed.remove();
    this._domEditors.length=0;
    const connection=String(net.ws?.url??'local').split(/[?#]/)[0];
    const key=`uo.book.${connection}.${world.player?.serial??0}.${this.info.serial}`;
    this._reader=new BookReader(this.info,this.pageIndex,key,{
      capture:(index,value)=>{
        this.info.pages[index]=value.split('\n');
        this._editedPages.add(index);
      },
      request:index=>this._requestMissing(index),
      save:(title,author)=>this._saveAll(title,author),
      exit:index=>{
        this._reader.dispose();this._reader=null;
        this.pageIndex=index&~1;
        this._renderPair();
      },
    });
  }

  _renderPair() {
    // Drop old labels.
    for (const lbl of [...this._labelsLeft, ...this._labelsRight]) lbl.dispose?.();
    this._labelsLeft.length = 0;
    this._labelsRight.length = 0;
    for (const ed of this._domEditors) ed.remove();
    this._domEditors.length = 0;

    const left  = this.info.pages?.[this.pageIndex]     ?? [];
    const right = this.info.pages?.[this.pageIndex + 1] ?? [];
    this._renderPage(left,  PAGE_W + GAP - PAGE_W, 60, this._labelsLeft,  this.pageIndex);
    this._renderPage(right, PAGE_W + GAP * 2,       60, this._labelsRight, this.pageIndex + 1);

    const total = this.info.pageCount | 0;
    this._pageIndicator.setText(
      `Page ${this.pageIndex + 1}-${Math.min(total, this.pageIndex + 2)} / ${total}`
    );
  }

  _renderPage(lines, x, y, into, idx) {
    if (idx>=this.info.pageCount) return;
    if (this.info.writable) {
      // Multi-line textarea overlay. We position it relative to the
      // gump container's screen-space — the gump owner (UIManager)
      // exposes node.getGlobalPosition() during draw which is what we
      // use for the host coords. As a simpler alternative we overlay
      // the textarea at fixed gump-local coords mounted into the parent
      // DOM so the editor visually sits over the parchment.
      const ta = document.createElement('textarea');
      ta.className = 'uo-panel';
      ta.dataset.bookPage = String(idx);
      ta.style.cssText = `
        position:absolute; box-sizing:border-box;
        font:15px/1.4 Georgia, serif; color:#3c2010;
        background:rgba(248, 230, 195, 0.9); padding:6px;
        border:1px solid #6a4a18; resize:none;
      `;
      ta.style.width  = `${PAGE_W - 8}px`;
      ta.style.height = `${PAGE_H - 16}px`;
      ta.value = lines.join('\n');
      ta.onkeydown=ta.onkeyup=e=>e.stopPropagation();
      // Attach to body — the gump itself doesn't host DOM. The editor
      // needs a manual reposition each frame because Pixi gump can be
      // dragged. We piggyback on requestAnimationFrame.
      document.body.appendChild(ta);
      this._domEditors.push(ta);
      const pos = () => {
        const rect = this._getScreenRect();
        if (!rect) { ta.style.display = 'none'; return; }
        ta.style.display = 'block';
        ta.style.transformOrigin='top left';
        ta.style.transform=`scale(${rect.scale})`;
        ta.style.left = `${rect.x + x*rect.scale}px`;
        ta.style.top  = `${rect.y + y*rect.scale}px`;
      };
      pos();
      ta._reposition = pos;
      return;
    }
    let yy = y;
    for (const line of lines.slice(0, LINES_PER_PAGE)) {
      const lbl = new Label(line, { fontSize: 13, hue: 0xfff0c0, maxWidth:PAGE_W-10 });
      this.addContent(lbl, x, yy);
      into.push(lbl);
      yy += 18;
    }
  }

  _getScreenRect() {
    // Walk the Pixi container parent chain to find absolute screen coords.
    if (!this.node) return null;
    const wp = this.node.getGlobalPosition?.();
    if (!wp) return null;
    return { x: wp.x, y: wp.y, scale:this.node.worldTransform?.a||1 };
  }

  _captureEditors() {
    for (const ta of this._domEditors) {
      const index = Number(ta.dataset.bookPage);
      if (ta.value !== (this.info.pages[index] ?? []).join('\n')) {
        this.info.pages[index] = ta.value.split('\n');
        this._editedPages.add(index);
      }
    }
  }

  _saveAll(title=this.info.title,author=this.info.author) {
    if (!this.info.writable) return;
    this._captureEditors();
    // ServUO validates each page separately. Report an oversized page
    // before submitting any changes, and never overwrite unloaded pages.
    for (const index of this._editedPages) {
      const lines = this.info.pages[index];
      if (lines.length > 8 || lines.some(line => line.length >= 80)) {
        bus.emit('chat:system', { text: `Page ${index + 1} exceeds 8 lines or 79 characters per line.` });
        return;
      }
    }
    if (title!==this.info.title || author!==this.info.author) {
      try {
        const header=this.info.legacy?buildBookHeaderOld:buildBookHeader;
        if (net.send(header(this.info.serial,title,author,this.info.pageCount))===false) return false;
      } catch {return false;}
      this.info.title=title;this.info.author=author;
      this._titleLbl.setText(title);this._authorLbl.setText('by '+author);
    }
    for (const index of this._editedPages) {
      try { if (net.send(buildBookPage(this.info.serial, index + 1, this.info.pages[index]))===false) return false; }
      catch { return false; }
      this._editedPages.delete(index);
    }
    return true;
  }

  // Reposition the textarea(s) every Pixi tick so they ride along with a
  // dragged book gump. UIManager exposes a per-tick hook via the gump's
  // own `tick()` callback.
  tick() {
    for (const ta of this._domEditors) ta._reposition?.();
  }
}
