// Vice vs Virtue. Enlistment is explicit for each character.
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button } from '../controls/button.js';

export class VvVBattleGump extends WindowGump {
  constructor({ net, status = {}, side = 'none', points = 0 } = {}) {
    super({ title: 'Vice vs Virtue', width: 424, height: 306, x: 200, y: 130 });
    this.addSpiritInset();
    const enrolled = side === 'virtue' || side === 'vice';
    const line = (text, y, hue = 0xebe4d5, size = 12) =>
      this.addContent(new Label(text, { fontSize: size, hue }), 18, y);
    const btn = (label, x, y, action) => {
      const b = new Button({ width: 188, height: 24, label });
      b.onClick = () => net?.sendCommand('vvv ' + action);
      this.addContent(b, x, y);
    };
    const s = status;
    line(s.city ? `Felucca  /  ${s.city}  ·  ${s.x}, ${s.y}` : 'No active siege', 35, 0xffdfa1, 15);
    line(s.city ? `Held by ${s.owner ?? 'neither side'}   ·   ${s.contestedBy ?? 'Idle'}   ${s.captureProgress ?? 0}%`
      : s.nextAt ? 'Next siege  ' + new Date(s.nextAt).toLocaleString() : 'Awaiting the next battle', 61);
    line(`Virtue   ${s.virtueCount ?? 0}          Vice   ${s.viceCount ?? 0}`, 84, 0x95d3cf);
    line(enrolled ? `Fighting for ${side}   ·   ${points} battle points` : 'Join to fight within 30 tiles of the standard.', 112, 0xffdfa1);
    line(enrolled ? 'One mission per siege. Hold the standard for five minutes.' :
      'Young protection pauses against opposing recruits there.', 130);
    if (!enrolled) {
      btn('Join Virtue', 18, 159, 'join virtue');
      btn('Join Vice', 218, 159, 'join vice');
    } else {
      btn('Standard', 18, 159, 'standard');
      btn('Missions', 218, 159, 'missions');
      btn('Members', 18, 193, 'members');
      btn('Statistics', 218, 193, 'stats');
      if (s.rewardAvailable) btn(`Claim ${s.pending} points`, 18, 227, 'claim');
    }
    btn('Rewards', 218, 227, 'rewards');
    btn('Refresh', 218, 261, 'battle');
  }

  get type() { return 'vvv-battle'; }
}
