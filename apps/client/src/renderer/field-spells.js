// Local casts supply a school. Only a matching decoded effect supplies a
// release. The feedback never changes a cursor, packet or hit calculation.
import { Graphics } from 'pixi.js';
import { NodeUOCooldownMessage } from '@uo/nodeuo-protocol';
import { targetManager } from '../managers/target-manager.js';
import { spellTraceColor } from './arcane-traces.js';
import { depthKey, LAYER_EFFECT, worldToScreenX, worldToScreenY } from './iso.js';
import { flashAllowed } from './atmosphere-settings.js';
import { clientPerformanceGovernor } from '../shared/runtime-governor.js';

const tau = Math.PI * 2;
const inks = {
  Magery: [0x69c8ff, 0xd7faff, 5],
  Necromancy: [0x68e389, 0xc0fc7c, 3],
  Chivalry: [0xffba39, 0xffedb5, 8],
  Bushido: [0xff6861, 0xffe6c6, 4],
  Ninjitsu: [0xbd8af5, 0xf5b4eb, 4],
  Spellweaving: [0x4fe8cf, 0xff79be, 6],
  Mysticism: [0x998fff, 0xc5eaff, 7],
  Gargoyle: [0xf17657, 0xffd69f, 6],
  Mastery: [0xc7e3ff, 0xd398ff, 8],
  Bard: [0x81d0ed, 0xffdd94, 5],
};

// Use wire IDs, including spells not represented in the abbreviated books.
// The NodeUO Mysticism registry starts at 677, classic clients use 678.
export function spellSchool(id) {
  if (!Number.isInteger(id)) return;
  if (id >= 1 && id <= 64) return 'Magery';
  if (id >= 101 && id <= 117) return 'Necromancy';
  if (id >= 201 && id <= 210) return 'Chivalry';
  if (id >= 401 && id <= 406) return 'Bushido';
  if (id >= 501 && id <= 508) return 'Ninjitsu';
  if (id >= 601 && id <= 616) return 'Spellweaving';
  if (id >= 677 && id <= 693) return 'Mysticism';
  if (id === 700) return 'Gargoyle';
  if (id >= 701 && id <= 710) return 'Mastery';
  if (id >= 720 && id <= 726) return 'Bard';
  // NodeUO-only invocations never occupy slots in the standard books.
  if (id === 9001) return 'Mysticism';
  if (id === 9002 || id === 9003) return 'Spellweaving';
}

export function matchesRelease(e, caster, cast, now) {
  if (!cast || now > cast.until || cast.cursor || !caster || !e || e.sceneCue || e.stage) return false;
  if (e.type < 0 || e.type > 3 || !Number.isInteger(e.type)) return false;
  if (e.spellId != null && e.spellId !== cast.id) return false;
  if (!e.spellId && e.type !== 1 && !spellTraceColor(e.graphic, e.hue)) return false;
  const pick = cast.pick;
  // A different caster can shoot the same target during the local reply.
  if (e.type === 0)
    return (
      e.sourceSerial === caster && (!pick?.serial || !e.targetSerial || e.targetSerial === pick.serial)
    );
  if (pick) {
    if (pick.serial) return (e.targetSerial || e.sourceSerial) === pick.serial;
    return e.sx === pick.x && e.sy === pick.y && Math.abs(e.sz - pick.z) < 8;
  }
  return e.sourceSerial === caster || (!e.sourceSerial && e.targetSerial === caster);
}

function diamond(g, x, y, w, h, ink, alpha) {
  g.moveTo(x, y - h)
    .lineTo(x + w, y)
    .lineTo(x, y + h)
    .lineTo(x - w, y)
    .lineTo(x, y - h)
    .stroke({ color: ink, width: 1.28, alpha });
}

function seal(g, school, r, turn, split = 0) {
  const [ink, pearl, n] = inks[school];
  const color = split ? 0xff7853 : ink;
  g.ellipse(0, 0, r, r * 0.49).stroke({ color, width: 3, alpha: 0.33 });
  g.ellipse(0, 0, r, r * 0.49).stroke({ color: pearl, width: 0.85, alpha: 0.95 });
  for (let i = 0; i < n; i++) {
    const a = turn + (tau * i) / n;
    const c = Math.cos(a),
      s = Math.sin(a);
    const x = (r + split) * c,
      y = (r + split) * s * 0.49;
    const b = a + (tau * (n >= 5 ? 2 : 1)) / n;
    if (!split)
      g.moveTo(x, y)
        .lineTo(Math.cos(b) * r, Math.sin(b) * r * 0.49)
        .stroke({ color, width: 1.15, alpha: 0.77 });
    const u = x + c * 4,
      v = y + s * 2;
    if (school === 'Mysticism' || school === 'Magery') diamond(g, u, v, 2, 3.8, pearl, 0.96);
    else if (school === 'Necromancy' || school === 'Ninjitsu') {
      g.moveTo(u - 4, v - 1)
        .lineTo(u + 3, v + 1)
        .lineTo(u + 1, v - 5)
        .stroke({ color: pearl, width: 1.7 });
    } else if (school === 'Bard')
      g.ellipse(u, v, 2, 1.35)
        .fill(pearl)
        .moveTo(u + 2, v)
        .lineTo(u + 2, v - 5)
        .stroke({ color: ink, width: 1.3 });
    else if (school === 'Spellweaving')
      g.ellipse(u, v, 3, 2).stroke({ color: i % 2 ? ink : pearl, width: 2 });
    else
      g.moveTo(u - 3, v)
        .lineTo(u + 3, v)
        .moveTo(u, v - 4)
        .lineTo(u, v + 4)
        .stroke({ color: pearl, width: 1.45 });
    g.circle(x, y, 1.3).fill({ color: 0xffffff, alpha: 0.94 });
  }
}

// Reuse EffectRenderer's trace graphics, lifetime and projected projectile
// position. A late texture or dropped effect cannot leave a second trail.
export function schoolTrace(g, school, t, rich, dx, dy) {
  const [ink, pearl] = inks[school];
  const len = Math.hypot(dx, dy);
  g.clear();
  g.alpha = Math.min(1, t * 10, (1 - t) * 5);
  if (len < 0.1) {
    seal(g, school, 17 + 12 * Math.sin(t * Math.PI), t * 0.85);
    for (let i = 0; i < (rich ? 11 : 5); i++) {
      const u = (i * 0.397 + t) % 1;
      const a = i * 3.1 + u * 2.7;
      g.circle(Math.cos(a) * 21, Math.sin(a) * 10 - u * 51, 1.1 + 1.6 * (1 - u)).fill({
        color: i % 2 ? ink : pearl,
        alpha: 1 - u,
      });
    }
    return;
  }
  const u = dx / len,
    v = dy / len,
    n = rich ? 12 : 7;
  const long = school === 'Bushido' || school === 'Chivalry';
  const span = Math.min(len, long ? 86 : 66);
  const twist = school === 'Spellweaving' ? 3 : 2;
  for (let j = 0; j < twist; j++) {
    const color = j % 2 ? pearl : ink;
    let x = 0,
      y = 0;
    for (let i = 1; i <= n; i++) {
      const q = i / n,
        angle = q * 10 - t * 19 + (j * tau) / twist;
      const bulge = Math.sin(q * Math.PI) * (long ? 3 : 6);
      const side = bulge * (long ? (j ? -1 : 1) : Math.sin(angle));
      const nx = -span * q * u - v * side;
      const ny = -span * q * v + u * side - (school === 'Necromancy' ? q * q * 17 : 0);
      if (school === 'Ninjitsu' || school === 'Mysticism')
        diamond(g, nx, ny, 2.4 * (1 - q), 3 * (1 - q), color, 1 - q);
      else
        g.moveTo(x, y)
          .lineTo(nx, ny)
          .stroke({ width: 1 + 3.1 * (1 - q), color, alpha: 1 - q });
      x = nx;
      y = ny;
    }
  }
  g.circle(0, 0, 9).fill({ color: ink, alpha: 0.27 });
  g.circle(0, 0, 3.3).fill({ color: pearl, alpha: 0.82 });
}

export class FieldSpells {
  constructor(field, world) {
    this.field = field;
    this.world = world;
    this.release = new WeakMap();
    this.pool = [];
    const scene = field.scene;
    scene._effects.fieldSpells = this;
    const prepare = (id) => {
      const school = spellSchool(id);
      if (!this.enabled || !school || targetManager.active || world.player?.isDead) return this.clear();
      const now = performance.now();
      this.cast = { id, school, start: now, until: now + 4200 };
    };
    scene._sub('diorama:spell', ({ id }) => prepare(id));
    // A spell started in the shard's Magic gump has no local hotkey intent.
    // Only the negotiated, individual start event can identify its school.
    // A cooldown list on reconnect never represents a new cast.
    scene._sub('nodeuo:cooldown', ({ kind, payload } = {}) => {
      if (kind !== NodeUOCooldownMessage.Start || payload?.category !== 'spell') return;
      const id = /^spell:(\d{1,4})$/.exec(payload.id);
      if (id && this.cast?.id !== Number(id[1])) prepare(Number(id[1]));
    });
    scene._sub('target:active', ({ cursorType, cursorId }) => {
      const now = performance.now();
      if (!this.cast || this.cast.phase || this.cast.pick || this.cast.until < now || cursorType === 2)
        return this.clear();
      this.cast.cursor = true;
      this.cast.cursorId = cursorId;
      this.cast.until = now + 15000;
    });
    scene._sub('target:cleared', (pick) => {
      if (!this.cast?.cursor) return;
      if (!pick) return this.end('cancel');
      Object.assign(this.cast, { cursor: false, pick, until: performance.now() + 720 });
    });
    scene._sub('fx:graphic', (info) => this.effect(info, performance.now()));
    scene._sub('message:journal', (e) => {
      if (e?.serial !== 0xffffffff || e.type !== 1) return;
      if (
        /^(Your spell was disrupted|The spell fizzles|The spell fizzled|Cast failed: [a-z-]+|You must wait a moment before casting again)[.!]?$/i.test(
          e.text,
        )
      )
        this.end('break');
    });
    for (const name of ['player:map', 'player:teleported', 'player:ghost', 'net:close'])
      scene._sub(name, () => this.clear());
  }
  get enabled() {
    const f = this.field;
    return f.enhanced && f.magicMode !== 'classic' && !f.suspended && !f.photo;
  }
  end(phase) {
    if (!this.cast || this.cast.phase) return;
    const now = performance.now();
    if (now > this.cast.until) return this.clear();
    Object.assign(this.cast, { phase, cursor: false, start: now, until: now + 390 });
  }
  effect(e, now) {
    if (!this.enabled || !e || e.stage || e.sceneCue || e.type > 3) return;
    const me = this.world.player?.serial;
    if (e.graphic === 0x3735 && (e.sourceSerial === me || e.targetSerial === me)) return this.end('break');
    const known = spellSchool(e.spellId);
    if (!this.cast?.phase && matchesRelease(e, me, this.cast, now)) {
      this.release.set(e, this.cast.school);
      this.end('release');
    } else if (known) this.release.set(e, known);
  }
  trace(info) {
    if (!this.enabled || this.field.magicMode !== 'full' || !flashAllowed()) return;
    if (info.type === 0 && [0xf3f, 0x1bfb, 0x1bfe].includes(info.graphic)) return;
    for (const serial of [info.sourceSerial, info.targetSerial]) {
      if (serial !== this.world.player?.serial && this.world.mobiles.get(serial)?.hidden) return;
    }
    return this.release.get(info);
  }
  place(i, t, actor) {
    const node = this.pool[i] ?? (this.pool[i] = this.field.scene._worldLayer.addChild(new Graphics()));
    node.eventMode = 'none';
    node.visible = true;
    node.alpha = 1;
    node.zIndex = depthKey(t.x, t.y, t.z, LAYER_EFFECT);
    node.position.set(actor?.x ?? worldToScreenX(t.x, t.y), actor?.y ?? worldToScreenY(t.x, t.y, t.z));
    node.blendMode = 'add';
    return node.clear();
  }
  aim(ink, turn) {
    const { scene, targets } = this.field;
    if (!scene._mouseInside || !targetManager.active || targetManager.cursorId !== this.cast.cursorId)
      return;
    const ui = scene._ui;
    const sx = ui.lastMouseX * ui.scale,
      sy = ui.lastMouseY * ui.scale;
    if (ui.pickAtScreen(sx, sy) || !scene._isInsideGameViewport(sx, sy)) return;
    const pick = targets.at(sx, sy, true);
    const mob = pick?.kind === 'mobile' ? this.world.mobiles.get(pick.key) : null;
    if (mob?.hidden && mob !== this.world.player) return;
    const target = mob || pick?.target || scene._pickWorldTile(sx, sy);
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return;
    const actor = mob && scene._mobiles.sprites.get(mob.serial)?.container;
    const g = this.place(1, target, actor);
    const color = targetManager.flag === 1 ? 0xff7151 : targetManager.flag === 2 ? 0x73ff9e : ink;
    const r = 22 + Math.sin(turn * 4);
    g.blendMode = 'normal';
    g.ellipse(0, 0, r, r * 0.5).stroke({ color: 0x11151c, width: 3.2, alpha: 0.83 });
    g.ellipse(0, 0, r, r * 0.5).stroke({ color, width: 1.5, alpha: 0.96 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + turn * 0.42;
      diamond(g, (r + 3) * Math.cos(a), (r + 3) * Math.sin(a) * 0.5, 2.3, 3.4, ink, 1);
    }
    return pick?.key ?? 'land';
  }
  update(now) {
    const cast = this.cast;
    const p = this.world.player;
    if (!cast) return;
    if (!this.enabled || !p || p.isDead || now > cast.until) return this.clear();
    if (this.last === cast && this.phase === cast.phase && this.cursor === cast.cursor && now < this.next)
      return;
    this.last = cast;
    this.phase = cast.phase;
    this.cursor = cast.cursor;
    this.next = now + 38;
    this.hide();
    const [ink, pearl] = inks[cast.school];
    const full =
      this.field.magicMode === 'full' && flashAllowed() && clientPerformanceGovernor.level !== 'critical';
    const elapsed = now - cast.start;
    const turn = full ? elapsed * 0.00145 : 0;
    if (cast.cursor) this.aimed = this.aim(ink, turn);
    if (!full) return;
    const actor = this.field.scene._mobiles.sprites.get(p.serial)?.container;
    if (!actor?.visible) return;
    const t = cast.phase ? Math.min(1, elapsed / 390) : Math.min(1, elapsed / 340);
    const g = this.place(0, p, actor);
    const fail = cast.phase === 'break';
    g.alpha = cast.phase ? 1 - t : 0.4 + 0.6 * t;
    const size =
      cast.phase === 'cancel' ? 28 * (1 - t) : cast.phase === 'release' ? 27 + t * 19 : 21 + 6 * t;
    seal(g, cast.school, size, turn, fail ? 1 + t * 23 : 0);
    if (fail || cast.phase === 'release') {
      const color = fail ? 0xff6945 : pearl;
      for (let i = 0; i < 10; i++) {
        const a = (tau * i) / 10;
        const x = (16 + t * 18) * Math.cos(a);
        const y = 12 * Math.sin(a) - (fail ? (1 - t) * 33 : t * 52);
        g.moveTo(x, y)
          .lineTo(x + 3 * Math.sin(a), y - 6)
          .stroke({ color, width: 1.8 });
      }
    } else if (!cast.phase) {
      for (const sign of [-1, 1]) {
        const x = sign * (17 + 3 * Math.cos(turn * 2));
        const y = (p.isMounted ? -43 : -29) - 6 * Math.sin(turn * 3);
        g.circle(x, y, 6).fill({ color: ink, alpha: 0.26 });
        g.circle(x, y, 2).fill({ color: pearl, alpha: 0.93 });
      }
    }
  }
  hide() {
    this.aimed = null;
    for (const g of this.pool) if (g) g.visible = false;
  }
  clear() {
    this.cast = null;
    this.hide();
  }
  destroy() {
    this.clear();
    this.field.scene._effects.fieldSpells = null;
    for (const g of this.pool) g?.destroy();
    this.pool.length = 0;
  }
}
