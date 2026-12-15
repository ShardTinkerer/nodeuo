import { buildGameWindowSize } from './outgoing.js';

// The ordinary 0xC8 range still governs mobiles and interaction. Only a
// negotiated NodeUO session uses the zoom-adjusted window to stream scenery.
export class ViewportReport {
  constructor(net) {
    this.net = net;
    this.reset();
  }

  reset() {
    this.sent = 0;
    this.pending = 0;
    this.due = 0;
  }

  update(camera, now) {
    const net = this.net;
    if (!net.nodeUONegotiated || !net.isOpen) return;
    const { viewW, viewH, zoom } = camera;
    if (!(viewW > 0 && viewH > 0 && zoom > 0)) return;
    const width = Math.min(0xffff, Math.ceil(viewW / zoom));
    const height = Math.min(0xffff, Math.ceil(viewH / zoom));
    const key = width * 0x10000 + height;
    if (key === this.sent) {
      this.pending = 0;
      return;
    }
    // Send the initial window immediately. Coalesce wheel and resize bursts
    // on the game clock so nothing fires after the socket or scene closes.
    if (this.pending !== key) {
      this.pending = key;
      this.due = this.sent ? now + 120 : now;
    }
    if (now < this.due) return;
    if (net.send(buildGameWindowSize(width, height))) {
      this.sent = key;
      this.pending = 0;
    } else this.due = now + 500;
  }
}
