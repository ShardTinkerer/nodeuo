// HelpGump — in-game help menu (ServUO `Gumps/HelpGump.cs`).
// Phase G #4.
//
// The optional visual form sends [report using standard UO UnicodeSpeech.
// Every other client can type the same command; NodeUO's server stores both
// routes in one durable moderation case inbox.

import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';
import { TextInput } from '../controls/text-input.js';

const TOPICS = [
  { id: 'stuck',          label: 'I am stuck and cannot move',      cmd: 'stuck' },
  { id: 'harassment',     label: 'Report a harassing player' },
  { id: 'bug',            label: 'Report a bug' },
  { id: 'question',       label: 'Question for a Game Master' },
  { id: 'item',           label: 'Lost item / dupe report' },
  { id: 'account',        label: 'Account / login problems' },
  { id: 'crash',          label: 'Server problems / crash report' },
];

export class HelpGump extends WindowGump {
  /** @param {{ net?: any }} opts */
  constructor(opts = {}) {
    super({ title: 'Help Menu', width: 390, height: 390, x: 220, y: 100 });
    this._net = opts.net;
    this._selected = 'bug';

    this.addContent(new Label(
      'Choose the topic that best describes your problem.',
      { fontSize: 11, hue: 0xffe0a0 },
    ), 12, 30);
    this.addContent(new Label(
      'Describe the problem. Staff will review the saved report.',
      { fontSize: 10, hue: 0xc0c0c0 },
    ), 12, 48);

    let y = 78;
    for (const t of TOPICS) {
      const b = new Button({
        normalGumpId: 0x0481, pressedGumpId: 0x0482,
        width: 340, height: 22,
        label: t.label, action: ButtonAction.Activate,
      });
      b.setPosition(20, y);
      b.onClick = () => {
        if (t.cmd) { this._submit(t.cmd); this.close(); return; }
        this._selected = t.id;
        this._selection.setText(`Selected: ${t.label}`);
      };
      this.add(b);
      y += 26;
    }

    this._selection = this.addContent(new Label('Selected: Report a bug', {
      fontSize: 10, hue: 0xffe0a0,
    }), 18, 262);
    this._details = this.addContent(new TextInput({
      width: 350, height: 62, multiLine: true, maxLength: 200,
      placeholder: 'What happened? Where? What were you doing?',
    }), 18, 281);

    const send = new Button({
      normalGumpId: 0x0481, pressedGumpId: 0x0482,
      width: 100, height: 22,
      label: 'Send report', action: ButtonAction.Activate,
    });
    send.setPosition(175, 354);
    send.onClick = () => {
      const details = this._details.value.replace(/\s+/g, ' ').trim();
      if (details.length < 8) {
        this._selection.setText('Please add at least 8 characters of detail.');
        return;
      }
      this._submit(`report ${this._selected} ${details}`);
      this.close();
    };
    this.add(send);

    const close = new Button({
      normalGumpId: 0x0481, pressedGumpId: 0x0482,
      width: 80, height: 20,
      label: 'Close', action: ButtonAction.Cancel,
    });
    close.setPosition(288, 354);
    close.onClick = () => this.close();
    this.add(close);
  }

  _submit(cmd) {
    if (this._net?.sendCommand) {
      try { this._net.sendCommand(cmd); } catch { /* */ }
    }
  }

  get type() { return 'help'; }
}
