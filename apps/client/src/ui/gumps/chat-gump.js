// ChatGump — port of ClassicUO `Game/UI/Gumps/ChatGump.cs`. Lists
// joined channels with join / leave + history view. The actual input
// stays in the game-scene SystemChatControl bar — this gump is the
// channel manager.

import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';
import { TextInput } from '../controls/text-input.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { chatManager } from '../../managers/chat-manager.js';
import { bus } from '../../core/event-bus.js';

const STANDARD = ['general', 'trade', 'help', 'roleplay', 'off-topic'];

export class ChatGump extends WindowGump {
  constructor() {
    super({ title: 'Chat Channels', width: 356, height: 368, x: 160, y: 160 });
    this._scroll = new ScrollArea({ width: 332, height: 196 });
    this.addContent(this._scroll, 12, 30);
    this._rows = [];
    this._channelsScratch = [];

    const field = { width: 235, height: 24, placeholderHue: 0xbfb597 };
    this._input = new TextInput({ ...field, maxLength: 32, placeholder: 'Channel name' });
    this._password = new TextInput({ ...field, password: true, maxLength: 64, placeholder: 'Room password (optional)' });
    this.addContent(this._input, 12, 238);
    this.addContent(this._password, 12, 270);

    this._submit = new Button({
      normalGumpId: 0x0FA8, pressedGumpId: 0x0FAA,
      buttonId: 0, action: ButtonAction.Activate,
      width: 84, height: 24, label: 'Join',
    });
    this.addContent(this._submit, 258, 238);
    this._hint = new Label('', { fontSize: 12, hue: 0xffe19a });
    this.addContent(this._hint, 12, 303);
    this.addContent(new Label('Type /c followed by your message.', { fontSize: 12, hue: 0xfff0c0 }), 12, 328);
    this._input.onChange = () => {
      this._password.setValue('');
      this._updateForm();
    };
    this._input.onSubmit = this._password.onSubmit = this._submit.onClick = () => this._submitForm();
    this._unsubs = [
      bus.on('chat:channels-changed', () => this._render()),
      bus.on('chat:joined-conf', ({ conf }) => {
        if (this._pending !== conf.toLowerCase()) return;
        const unprotected = this._requestedPrivate && !chatManager.conferences.get(this._pending)?.protected;
        this._pending = null;
        this._input.setValue('');
        if (unprotected) this._hint.setText('Server did not confirm a private room.');
      }),
    ];
    this._render();
    chatManager.open();
  }
  get type() { return 'chat'; }
  dispose() {
    for (const u of this._unsubs ?? []) u?.();
    this._password.setValue('');
    super.dispose?.();
  }

  _updateForm() {
    const name = this._input.value.trim().toLowerCase();
    const room = chatManager.conferences.get(name);
    const create = chatManager.native && name && !room;
    this._submit.setLabel(create ? 'Create' : 'Join');
    this._hint.setText(room?.protected ? 'Enter the room password and press Join.'
      : create ? 'Leave the password empty for a public room.' : 'Select a channel or enter its name.');
  }

  _submitForm() {
    const name = this._input.value.trim();
    const key = name.toLowerCase();
    const room = chatManager.conferences.get(key);
    const password = this._password.value;
    if (!room && !/^[\p{L}\p{N} _.-]{1,32}$/u.test(name)) return this._hint.setText('Enter a valid channel name.');
    if (chatManager.joined.has(key)) return this._hint.setText('You already joined this channel.');
    if (room?.protected && !password) return this._hint.setText('This channel requires a password.');
    if (password && !chatManager.native) return this._hint.setText('Waiting for server chat support.');
    if (password && room && !room.protected) return this._hint.setText('Clear the password for this public room.');
    if (/[{}\u0000]/.test(password) || password !== password.trim()) {
      return this._hint.setText('Avoid braces and outer spaces in passwords.');
    }
    this._pending = key;
    this._requestedPrivate = !!password;
    this._password.setValue('');
    chatManager.join(name, password);
    if (!chatManager.native) this._input.setValue('');
  }

  _render() {
    const channels = this._channelsScratch;
    channels.length = 0;
    for (const c of chatManager.native ? chatManager.conferences.keys() : STANDARD) channels.push(c);
    for (const c of chatManager.joined) {
      if (!channels.includes(c)) channels.push(c);
    }
    channels.sort();
    let y = 0;
    let used = 0;
    for (const c of channels) {
      const row = this._acquireRow(used++);
      const isJoined = chatManager.joined.has(c);
      const room = chatManager.conferences.get(c);
      const name = room?.name ?? c;
      row.channel = c;
      row.label.setText(`#${name.length > 23 ? name.slice(0, 22) + '…' : name}`);
      row.label.setHue(isJoined ? 0xFFE060 : 0xd8d4c6);
      row.label.setPosition(8, y + 4);
      row.button.setLabel(isJoined ? 'Leave' : room?.protected ? 'Unlock' : 'Join');
      row.button.setPosition(239, y + 1);
      row.button.onClick = () => {
        this._password.setValue('');
        if (isJoined) return chatManager.leave(c);
        this._input.setValue(name);
        if (!room?.protected) this._submitForm();
      };
      row.label.node.visible = true;
      row.button.node.visible = true;
      y += 24;
    }
    for (let i = used; i < this._rows.length; i++) {
      this._rows[i].label.node.visible = false;
      this._rows[i].button.node.visible = false;
    }
    this._scroll.setContentHeight?.(y);
    if (!chatManager.native) this._password.setValue('');
    this._updateForm();
  }

  _acquireRow(index) {
    let row = this._rows[index];
    if (!row) {
      const label = new Label('', { fontSize: 12, hue: 0x808080 });
      label.acceptMouseInput = false;
      const button = new Button({
        normalGumpId: 0x0FA8, pressedGumpId: 0x0FAA,
        buttonId: 0, action: ButtonAction.Activate,
        width: 70, height: 21, label: '',
      });
      row = { label, button };
      this._rows[index] = row;
      this._scroll.add(label);
      this._scroll.add(button);
    }
    return row;
  }
}
