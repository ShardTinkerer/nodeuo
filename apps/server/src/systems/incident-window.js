// One second per column. A late client sample updates its original
// window, never the second in which the packet happened to arrive.
export class IncidentWindow {
  constructor() {
    this.rows = Array.from({ length: 120 }, () => ({ at: -1 }));
    this.hot = new Map();
    this.clips = [];
    this.lastClip = -Infinity;
  }
  interval(ms) {
    const at = Math.max(0, Math.floor(ms / 1000));
    const row = this.rows[at % this.rows.length];
    if (row.at !== at)
      Object.assign(row, {
        at,
        tick: 0,
        lag: 0,
        gc: 0,
        frame: 0,
        draw: 0,
        update: 0,
        backlog: 0,
        rtt: 0,
        changes: 0,
        region: null,
        busiest: 0,
        costs: null,
        system: '',
        view: '',
      });
    return row;
  }
  observe(key, value, now = Date.now(), label = '') {
    if (!(value > 0) || !Number.isFinite(value)) return;
    const r = this.interval(now);
    if (value > r[key]) {
      r[key] = Math.round(value * 100) / 100;
      if (key === 'tick') r.system = label;
      if (key === 'frame') r.view = label;
    }
  }
  touch(change, now) {
    const p = change?.location;
    if (!p) return;
    const x = p.x >> 5,
      y = p.y >> 5,
      map = p.map | 0;
    const id = map * 4194304 + x * 2048 + y;
    let slot = this.hot.get(id);
    if (!slot) {
      if (this.hot.size >= 2048) this.hot.delete(this.hot.keys().next().value);
      this.hot.set(
        id,
        (slot = {
          map,
          x: x * 32,
          y: y * 32,
          last: now,
          value: 0,
          region: { map, x: x * 32, y: y * 32 },
          seconds: new Uint32Array(60),
          counts: new Uint32Array(60),
        }),
      );
    }
    const dt = now - slot.last;
    if (dt > 1000) {
      slot.value *= Math.exp(-dt / 15000);
      slot.last = now;
    }
    slot.value++;
    // At most 2,048 cells. Store only aggregate changes, no entity history.
    const r = this.interval(now),
      i = r.at % 60;
    if (slot.seconds[i] !== r.at) {
      slot.seconds[i] = r.at;
      slot.counts[i] = 0;
    }
    r.changes++;
    const changes = ++slot.counts[i];
    if (changes > r.busiest) {
      r.busiest = changes;
      r.region = slot.region;
    }
  }
  frame(samples, view, now = Date.now()) {
    for (const s of samples) {
      if (!Number.isFinite(s.at) || s.at < now - 90000 || s.at > now + 1000) continue;
      this.observe('frame', s.frameMs, s.at, view);
      this.observe('draw', s.drawMs, s.at);
      this.observe('update', s.updateMs, s.at);
    }
  }
  read(at, n) {
    return Array.from({ length: n }, (_, i) => {
      const sec = at - n + 1 + i,
        row = this.rows[sec % 120];
      return row?.at === sec ? { ...row } : { at: sec };
    });
  }
  sample(connections = [], now = Date.now()) {
    let backlog = 0,
      rtt = 0;
    for (const s of connections) {
      if (s._closed) continue;
      backlog = Math.max(backlog, Number(s.ws?.bufferedAmount) || 0);
      rtt = Math.max(rtt, Number(s.roundTripMs) || 0);
    }
    this.observe('backlog', backlog, now);
    this.observe('rtt', rtt, now);
    const at = Math.floor(now / 1000);
    // Inspect completed seconds only. Allow delayed, consented reports.
    for (let i = 1; i <= 16; i++) {
      const row = this.rows[(at - i) % 120];
      if (!row || row.at !== at - i || row.at - this.lastClip < 12) continue;
      const cause =
        row.tick >= 50
          ? 'simulation'
          : row.gc >= 50
            ? 'GC'
            : row.lag >= 75
              ? 'event loop'
              : row.frame >= 100
                ? 'client'
                : row.costs?.failed
                  ? 'save failed'
                  : row.costs?.longest?.ms >= 50
                    ? 'script'
                    : row.backlog >= 524288
                      ? 'network'
                      : null;
      if (!cause) continue;
      this.clips.unshift({ at: row.at, cause, rows: this.read(row.at, 10) });
      this.clips.length = Math.min(8, this.clips.length);
      this.lastClip = row.at;
      break;
    }
    for (const clip of this.clips)
      if (at <= clip.at + 25)
        clip.rows = this.read(Math.min(at, clip.at + 4), 10 + Math.min(at - clip.at, 4));
  }
  snapshot(now = Date.now()) {
    const hot = [];
    for (const [id, p] of this.hot) {
      const value = p.value * Math.exp(-(now - p.last) / 15000);
      if (value < 0.1) {
        this.hot.delete(id);
        continue;
      }
      hot.push({ map: p.map, x: p.x, y: p.y, value: Math.ceil(value) });
    }
    const rows = this.read(Math.floor(now / 1000), 60);
    const areas = hot.sort((a, b) => b.value - a.value).slice(0, 48);
    const regions = areas.slice(0, 8).map(({ map, x, y }) => {
      const slot = this.hot.get(map * 4194304 + (x >> 5) * 2048 + (y >> 5));
      return {
        map,
        x,
        y,
        counts: rows.map(({ at }) => {
          const i = at % 60;
          return slot.seconds[i] === at ? slot.counts[i] : 0;
        }),
      };
    });
    return {
      rows,
      regions,
      hot: areas,
      clips: this.clips,
    };
  }
}
export const incidents = new IncidentWindow();
