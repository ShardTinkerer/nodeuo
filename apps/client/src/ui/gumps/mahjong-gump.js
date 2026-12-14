// Compact view of the standard 0xDA table. The server owns every tile.
import { mahjongHandAt, mahjongPacket, moveMahjongTile } from '@uo/protocol';
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';
import { net } from '../../net/net-client.js';
import { world } from '../../world/world.js';

function face(value) {
  if (!value) return '?';
  if (value <= 27) return ['B', 'C', 'N'][Math.floor((value - 1) / 9)] + ((value - 1) % 9 + 1);
  return ['N', 'E', 'S', 'W', 'Gr', 'Rd', 'Wh'][value - 28] ?? '?';
}

export class MahjongGump extends WindowGump {
  constructor(gameSerial) {
    super({ title: 'Mahjong', width: 510, height: 390, x: 200, y: 100, originalsChrome: true });
    this.gameSerial = gameSerial >>> 0;
    this._skipCloseHistory = true;
    this.players = [];
    this.tiles = [];
    this.dice = [];
    const label = (text, y, hue = 0xffebbd) => this.addContent(new Label(text, {
      fontSize: 13, hue, serverText: true,
    }), 16, y);
    this._stats = label('', 34);
    this._roster = Array.from({ length: 4 }, (_, i) => label('', 62 + i * 22));
    label('Discards by seat', 158, 0xefd389);
    this._discards = label('', 182);
    label('Your hand   ·   Click a tile to discard it', 215, 0xefd389);
    this._hand = [];
    label('B   Bamboo       C   Circles       N + number   Characters', 293);
    label('N E S W   Winds       Gr Rd Wh   Dragons', 313);
    this._draw = this._button('Draw', 16, () => {
      const tile = this.tiles.filter(t => !t.flipped).at(-1);
      if (!tile || !this.self) return;
      const seat = this.self.seat;
      const along = 165 + this._hand.length * 20;
      const edge = seat === 0 || seat === 3 ? 5 : 635;
      net.send(moveMahjongTile(this.gameSerial, tile, seat % 2 ? edge : along, seat % 2 ? along : edge, seat));
    });
    this._roll = this._button('Roll dice', 117, () => net.send(mahjongPacket(this.gameSerial, 0x0B)));
    this._reveal = this._button('Show hand', 219, () => {
      if (this.self) net.send(mahjongPacket(this.gameSerial, 0x16, w => w.writeU32(this.self.publicHand ? 0 : 1)));
    });
    this._button('Leave', 395, () => this.close());
    this._refresh();
  }

  get type() { return `mahjong:${this.gameSerial}`; }
  get positionKey() { return 'mahjong'; }

  _button(label, x, action) {
    const button = new Button({ width: 94, height: 26, label, action: ButtonAction.Activate });
    button.onClick = action;
    return this.addContent(button, x, 339);
  }

  close() {
    if (this._leaving) return;
    this._leaving = true;
    super.close();
    net.send(mahjongPacket(this.gameSerial, 6));
  }

  updateTable(info) {
    if (info.players) this.players = info.players;
    if (info.dice) this.dice = info.dice;
    if (info.sub === 4) this.tiles = info.tiles;
    if (info.sub === 3) {
      const tile = info.tiles[0];
      const i = this.tiles.findIndex(t => t.number === tile.number);
      if (i >= 0) this.tiles[i] = tile;
    }
    this._refresh();
  }

  _refresh() {
    this.self = this.players.find(p => p.serial && p.serial === world.player?.serial && !p.absent);
    const wall = this.tiles.filter(t => !t.flipped).length;
    const visible = this.tiles.filter(t => t.flipped);
    this._stats.setText('Wall   ' + wall + '          Dice   ' + this.dice.join('   +   '));
    for (let i = 0; i < 4; i++) {
      const p = this.players.find(player => player.seat === i);
      const shown = p?.publicHand
        ? visible.filter(t => mahjongHandAt(t.x, t.y) === i).map(t => face(t.value)).join(' ') : '';
      this._roster[i].setText((i + 1) + '    ' + (p?.serial
        ? p.name.slice(0, shown ? 8 : 20) + (p.dealer ? '   Dealer' : '') + '     ' + p.score
          + (p.absent ? '    Away' : '') + (shown ? '    ' + shown : '') : 'Open'));
      if (this._roster[i].width > 476) this._roster[i].node.scale.set(476 / this._roster[i].width);
      else this._roster[i].node.scale.set(1);
    }
    const pile = visible.filter(t => mahjongHandAt(t.x, t.y) < 0);
    this._discards.setText(pile.slice(-12).map(t => face(t.value)).join('    ') || '—');
    const hand = visible.filter(t => mahjongHandAt(t.x, t.y) === this.self?.seat).slice(0, 17);
    this._draw.enabled = !!this.self && !!wall && hand.length < 17;
    this._roll.enabled = this._reveal.enabled = !!this.self;
    this._reveal.setLabel(this.self?.publicHand ? 'Hide hand' : 'Show hand');
    while (this._hand.length > hand.length) this._hand.pop().dispose();
    hand.forEach((tile, i) => {
      let button = this._hand[i];
      if (!button) {
        button = new Button({ width: 26, height: 36, action: ButtonAction.Activate, label: face(tile.value) });
        this._hand.push(this.addContent(button, 16 + i * 28, 244));
      }
      button.setLabel(face(tile.value));
      button.onClick = () => net.send(moveMahjongTile(this.gameSerial, tile, 260, 260, this.self.seat));
    });
  }
}
