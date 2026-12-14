import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { CroppedText } from '../controls/cropped-text.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { BRASS, GOLD, IVORY, JADE, MUTED, SERIF, caption, diamond, drawFolio,
  folio, FolioButton, rule } from './folio-controls.js';
import { bus } from '../../core/event-bus.js';
import { net } from '../../net/net-client.js';
import { NodeUOJsonKind, NodeUOSpecializationMessage } from '@uo/nodeuo-protocol';

const COLUMN = 180;
const GAP = 8;
const HINT = 'Reach 70, 90 or 110 in a skill to earn a permanent point.';

// Each path retains its own silhouette even without the server's colour.
function crest(g, id, color) {
  g.circle(25, 27, 21).fill(0x0b161b).stroke({ color: BRASS, width: 1 });
  g.circle(25, 27, 18).fill({ color, alpha: .2 }).stroke({ color, width: 1 });
  if (id === 'vanguard') {
    g.poly([14, 19, 25, 15, 36, 19, 34, 32, 25, 40, 16, 32])
      .fill(color).stroke({ color: IVORY, width: 1 });
    g.poly([25, 17, 34, 20, 32, 31, 25, 37]).fill({ color: 0x101419, alpha: .5 });
    g.moveTo(20, 24).lineTo(30, 24).moveTo(25, 20).lineTo(25, 32).stroke({ color: IVORY, width: 2 });
  } else if (id === 'ranger') {
    g.moveTo(14, 36).quadraticCurveTo(13, 19, 36, 16).quadraticCurveTo(33, 38, 14, 36)
      .fill(color).stroke({ color: IVORY, width: 1 });
    g.moveTo(12, 39).lineTo(31, 21).moveTo(21, 31).lineTo(21, 24)
      .moveTo(25, 27).lineTo(31, 27).stroke({ color: 0x15312a, width: 1.5 });
  } else if (id === 'artisan') {
    g.poly([11, 24, 17, 18, 33, 18, 39, 24, 25, 39]).fill(color).stroke({ color: IVORY, width: 1 });
    g.moveTo(11, 24).lineTo(39, 24).moveTo(25, 18).lineTo(19, 24).lineTo(25, 39)
      .lineTo(31, 24).lineTo(25, 18).stroke({ color: IVORY, width: 1 });
  } else {
    g.circle(25, 27, 10).stroke({ color, width: 2 });
    g.poly([25, 12, 28, 24, 39, 27, 28, 30, 25, 42, 22, 30, 11, 27, 22, 24]).fill(IVORY);
    diamond(g, 25, 27, 4, color);
  }
}

export class SpecializationGump extends WindowGump {
  constructor({ requestId = 0, payload = {} } = {}) {
    super({ title: 'Specializations', width: 790, height: 536, x: 52, y: 48 });
    this._toggleKey = 'specializations';
    this.requestId = requestId >>> 0;
    this.payload = payload;
    this._rows = [];
    this._confirmReset = false;
    const frame = folio(this, 'Specializations');
    drawFolio(frame, this.width, this.height, 51, 52);
    for (const [x, y] of [[30, 23], [23, 31], [37, 31], [30, 39]]) diamond(frame, x, y, 5, GOLD);
    diamond(frame, 30, 31, 3, JADE);
    this._header = this.addContent(caption('', 15, JADE, { fontWeight: 600 }), 282, 20);
    this._points = new Graphics();
    this.node.addChild(this._points);
    this._board = this.addContent(new ScrollArea({
      width: 4 * (COLUMN + GAP) - GAP + 14, height: 416, autoHideScrollbar: true,
    }).setLayoutId('paths'), 23, 60);
    this._buildPaths(Array.isArray(payload.trees) ? payload.trees.slice(0, 4) : []);

    this._message = this.addContent(new CroppedText(HINT, {
      width: 494, height: 26, fontSize: 13, hue: MUTED,
    }).setLayoutId('feedback'), 22, 497);
    this._reset = this.addContent(new FolioButton('Reset allocation', 138, () => {
      if (!this._reset.enabled) return;
      if (this._confirmReset) this._send(NodeUOSpecializationMessage.Reset, {});
      else {
        this._confirmReset = true;
        this._message.setText('Refund all spent points and clear every path?');
        this._refresh();
      }
    }).setLayoutId('reset'), 526, 493);
    this._close = this.addContent(new FolioButton('Close', 92, () => {
      if (!this._confirmReset) return this.close();
      this._confirmReset = false;
      this._message.setText(HINT);
      this._refresh();
    }).setLayoutId('close'), 674, 493);

    this._unsub = bus.on('nodeuo:specializations', (message) => {
      if (message?.kind !== NodeUOSpecializationMessage.Result) return;
      if ((message.requestId >>> 0) !== this.requestId) return;
      clearTimeout(this._pending);
      this._pending = null;
      this.payload = { ...this.payload, ...message.payload };
      this._message.setText(message.payload?.error || message.payload?.message || 'Specializations updated.');
      this._refresh();
    });
    this._refresh();
  }

  _buildPaths(trees) {
    const area = this._board;
    if (!trees.length) {
      this.addContent(caption('No specializations available.', 16, MUTED), 282, 244);
      return;
    }
    const names = new Map();
    const heights = [119, 119, 119];
    area.beginBulkUpdate();
    for (const [column, tree] of trees.entries()) {
      const x = column * (COLUMN + GAP);
      const color = tree.color ?? BRASS;
      const panel = new Graphics();
      panel.position.set(x, 0);
      panel.roundRect(.5, .5, COLUMN - 1, 53, 5).fill({ color, alpha: .12 })
        .stroke({ color, width: 1, alpha: .65 });
      crest(panel, tree.id, color);
      area.content.addChild(panel);
      const title = area.add(caption(tree.label ?? tree.id, 17, IVORY, { font: SERIF, fontWeight: 600 }));
      title.setPosition(x + 54, 7);
      const nodes = Array.isArray(tree.nodes) ? tree.nodes.slice(0, 3) : [];
      nodes.forEach((entry, rank) => {
        names.set(entry.id, entry.label);
        const card = new Graphics();
        const markers = new Graphics();
        area.content.addChild(card, markers);
        const name = area.add(caption(entry.label, 14, IVORY, { fontWeight: 600, maxWidth: COLUMN - 24 }));
        const description = area.add(caption(entry.description, 13, MUTED, { maxWidth: COLUMN - 24 }));
        const action = area.add(new FolioButton('Learn', COLUMN - 24, () => {
          if (action.enabled) this._send(NodeUOSpecializationMessage.Allocate, { nodeId: entry.id });
        }).setLayoutId('learn-' + entry.id));
        heights[rank] = Math.max(heights[rank], 60 + name.height + description.height);
        this._rows.push({ x, rank, color, entry, name, description, card, action, markers });
      });
    }
    // Align all four paths by rank. Large profile fonts expand the scroll
    // extent instead of colliding with the next row or the footer.
    let bottom = 54;
    for (const row of this._rows) {
      const { x, rank, entry, name, action, description, card, markers } = row;
      const y = 60 + heights.slice(0, rank).reduce((a, b) => a + b, 0);
      row.height = heights[rank] - 6;
      bottom = Math.max(bottom, y + row.height);
      row.prerequisite = names.get(entry.requires?.[0]);
      markers.position.set(x + 61 + rank * 22, 38);
      card.position.set(x, y);
      name.setPosition(x + 12, y + 8);
      description.setPosition(x + 12, y + 11 + name.height);
      action.setPosition(x + 12, y + row.height - 34);
    }
    area.endBulkUpdate();
    // The card background extends below its button and is painted later.
    area.setContentHeight(bottom);
  }

  _refresh() {
    const { allocations = {}, spent = 0, earned = 0, available = 0 } = this.payload?.state ?? {};
    this._header.setText(`${available} available     ·     ${spent} of ${earned} spent`);
    const points = this._points.clear();
    for (let i = 0; i < 12; i++) {
      const x = 586 + i * 15;
      diamond(points, x, 30, 6, i < earned ? BRASS : 0x506062);
      diamond(points, x, 30, 4, i < spent ? GOLD : i < earned ? JADE : 0x112023);
    }
    this._reset.enabled = spent > 0 && !this._pending;
    this._reset.node.alpha = this._reset.enabled ? 1 : .55;
    this._reset.setLabel(this._confirmReset ? 'Confirm reset' : 'Reset allocation');
    this._reset.setActive(this._confirmReset);
    this._close.setLabel(this._confirmReset ? 'Cancel' : 'Close');
    for (const row of this._rows) {
      const { entry, action, card, markers, color, height } = row;
      const learned = !!allocations[entry.id];
      const locked = (entry.requires ?? []).some((id) => !allocations[id]);
      const cost = Math.max(1, entry.cost | 0);
      const ready = !learned && !locked && available >= cost;
      card.clear().roundRect(.5, .5, COLUMN - 1, height - 1, 4)
        .fill(learned ? 0x142e2f : ready ? 0x1d2c2e : 0x0d181d)
        .stroke({ color: learned ? JADE : ready ? BRASS : 0x334547, width: 1, alpha: .7 });
      rule(card, 9, 2, COLUMN - 9, learned ? JADE : color, .25);
      markers.clear();
      diamond(markers, 0, 0, 5, learned ? IVORY : color);
      diamond(markers, 0, 0, 3.5, learned ? color : 0x10191c);
      action.enabled = action.acceptMouseInput = ready && !this._confirmReset && !this._pending;
      action.node.alpha = learned || action.enabled ? 1 : .74;
      action.setLabel(learned ? 'Learned' : locked ? (row.prerequisite ? 'Needs ' + row.prerequisite : 'Locked')
        : !ready ? 'No points available' : `Learn  ·  ${cost} point${cost === 1 ? '' : 's'}`);
      action.setActive(ready && action.enabled);
      if (learned) action._lbl.setHue(JADE);
    }
  }

  _send(kind, payload) {
    if (this._pending) return;
    this._confirmReset = false;
    this._message.setText('Waiting for the server…');
    this._pending = setTimeout(() => {
      this._pending = null;
      this._message.setText('No response yet. Reopen specializations to check your points.');
      this._refresh();
    }, 10000);
    this._refresh();
    try {
      if (net.sendNodeUOMessage({
        kind: NodeUOJsonKind.Event, feature: 'character.specializations',
        payload: { operation: kind === NodeUOSpecializationMessage.Reset ? 'reset' : 'allocate',
          eventKind: kind, requestId: this.requestId, data: payload },
        idempotencyKey: `specialization:${this.requestId}:${kind}:${payload?.nodeId ?? ''}`,
      })) return;
    } catch { /* Same feedback as a refused send. */ }
    clearTimeout(this._pending);
    this._pending = null;
    this._message.setText('Connection closed before the request was sent.');
    this._refresh();
  }

  dispose() {
    clearTimeout(this._pending);
    this._unsub?.();
    super.dispose();
  }
}
