// The standard, roster, mission board and store share one refreshed
// window. No operation changes the balance until the shard confirms it.
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button } from '../controls/button.js';

class BattlePage extends WindowGump {
  constructor(net, title, height = 318) {
    super({ title, width: 424, height, x: 200, y: 130 });
    this.addSpiritInset();
    this._net = net;
    this.button('Close', 317, height - 38, null);
  }

  line(text, x, y, hue = 0xebe4d5) {
    this.addContent(new Label(String(text), { fontSize: 12, hue }), x, y);
  }

  button(label, x, y, action, enabled = true, width = 90) {
    const b = new Button({ width, height: 23, label });
    b.enabled = enabled;
    b.onClick = () => {
      if (!b.enabled) return;
      if (!action) return this.close();
      if (this._net?.sendCommand('vvv ' + action) !== false) b.enabled = false;
    };
    this.addContent(b, x, y);
  }
}

export class VvVMemberListGump extends BattlePage {
  constructor({ net, side, members = [], page = 1, pages = 1 } = {}) {
    super(net, 'VvV — ' + (side ?? 'unassigned') + ' members', 392);
    this.line('Members  ·  ' + page + ' / ' + pages, 18, 38, 0xffe0a0);
    this.line('Kills', 203, 38);
    this.line('Deaths', 267, 38);
    this.line('Points', 343, 38);
    let y = 62;
    for (const m of members.slice(0, 14)) {
      this.line(m.name, 18, y);
      this.line(m.kills, 203, y, 0x90d6bb);
      this.line(m.deaths, 267, y, 0xffa0a0);
      this.line(m.points, 343, y, 0xffdf8d);
      y += 20;
    }
    if (page > 1) this.button('Previous', 118, 354, 'members ' + (page - 1));
    if (page < pages) this.button('Next', 217, 354, 'members ' + (page + 1));
    this.button('Battle', 18, 354, 'battle');
  }
  get type() { return 'vvv-members'; }
}

export class VvVStatisticsGump extends BattlePage {
  constructor({ net, stats = {} } = {}) {
    super(net, 'VvV — Field record', 260);
    this.button('Battle', 18, 222, 'battle');
    let y = 38;
    for (const [label, value] of [
      ['Battles joined', stats.battles], ['Standards captured', stats.wins],
      ['Scored kills', stats.kills], ['Scored deaths', stats.deaths],
      ['Successful holds', (stats.captureSeconds ?? 0) + ' s'],
      ['Battle points', stats.points], ['Lifetime rank', stats.rank ?? 'Initiate'],
    ]) {
      this.line(label, 18, y);
      this.line(value ?? 0, 220, y, 0xffe0a0);
      y += 24;
    }
  }
  get type() { return 'vvv-stats'; }
}

// Four-field legacy payloads contain the balance only.
const REWARD_CATALOG = [
  { tag: 'vvv-crimson-cincture',  name: 'Crimson Cincture',          cost: 800 },
  { tag: 'vvv-banner-virtue',     name: 'Virtue Banner',              cost: 300 },
  { tag: 'vvv-banner-vice',       name: 'Vice Banner',                cost: 300 },
  { tag: 'vvv-trap-kit',          name: 'Trap Kit',                   cost: 500 },
  { tag: 'vvv-vendor-search-deed',name: 'Vendor Search Deed',         cost: 400 },
  { tag: 'vvv-battle-standard',   name: 'Battle Standard',            cost: 1200 },
  { tag: 'vvv-brazier',           name: 'Eternal Flame Brazier',      cost: 600 },
  { tag: 'vvv-silver-net',        name: 'Silver Net',                 cost: 250 },
  { tag: 'vvv-throne-of-victory', name: 'Throne of Victory',          cost: 1500 },
  { tag: 'vvv-war-horse-token',   name: 'War Horse Token',            cost: 700 },
];

export class VvVRewardStoreGump extends BattlePage {
  constructor({ net, points = 0, rewards = REWARD_CATALOG, side } = {}) {
    super(net, 'VvV — Reward store', 414);
    this.line(`Battle points    ${points}`, 18, 35, 0xffe0a0);
    let y = 66;
    for (const r of rewards.slice(0, 10)) {
      const affordable = side !== 'none' && points >= r.cost && /^vvv-[a-z-]+$/.test(r.tag);
      this.line(r.name, 18, y + 4);
      this.line(r.cost + ' pts', 236, y + 4, affordable ? 0x90d6bb : 0xe9a9a0);
      this.button(affordable ? 'Buy' : 'Locked', 317, y, 'buy ' + r.tag, affordable);
      y += 30;
    }
    this.button('Battle', 18, 376, 'battle');
  }
  get type() { return 'vvv-store'; }
}

export class VvVMissionBoardGump extends BattlePage {
  constructor({ net, missions = [] } = {}) {
    super(net, 'VvV — Mission board');
    this.button('Battle', 18, 280, 'battle');
    this.line(missions.length ? 'Choose one mission per siege.' : 'No active siege.', 18, 37, 0xffe0a0);
    let y = 67;
    for (const m of missions.slice(0, 3)) {
      this.line(m.title, 18, y, 0x90d6bb);
      this.line(m.goal, 18, y + 18);
      this.line(m.reward, 18, y + 36, 0xffdf8d);
      if (m.active && /^[a-z0-9-]+$/.test(m.id)) this.button('Accept', 317, y + 14, 'mission accept ' + m.id);
      if (m.progress) this.line(m.progress, 340, y + 18, 0xffe0a0);
      y += 68;
    }
  }
  get type() { return 'vvv-missions'; }
}

export class VvVBattleStandardGump extends BattlePage {
  constructor({ net, sigil: s = {}, side } = {}) {
    super(net, 'VvV — Battle standard', 232);
    this.button('Battle', 18, 194, 'battle');
    if (!s.city) {
      this.line('No active siege.', 18, 38);
      return;
    }
    this.line(`Felucca   /   ${s.city}   (${s.x}, ${s.y})`, 18, 38, 0xffe0a0);
    this.line('Owner   ' + (s.owner ?? 'Unclaimed'), 18, 62);
    this.line(`Capture   ${s.captureProgress}%     ${s.contestedBy ?? 'Idle'}`, 18, 86, 0x90d6bb);
    this.line('Remain visible within five tiles for five minutes.', 18, 116);
    this.button('Begin capture', 18, 148, 'capture', !s.contestedBy && side !== 'none', 180);
    this.button('Contest', 222, 148, 'contest', !!s.contestedBy && side !== s.contestedBy && side !== 'none', 184);
    this.button('Refresh', 161, 194, 'standard');
  }
  get type() { return 'vvv-standard'; }
}
