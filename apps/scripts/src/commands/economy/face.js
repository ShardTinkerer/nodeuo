// The standard UO gump edits the actual worn items. All action IDs map to
// server-owned styles and dyes, never to a client-supplied art ID or serial.
import { mobileBySerial } from '../../_entities.js';
import {
  canRestyle,
  clearStyle,
  groomingStyles,
  publishAppearance,
  styleItem,
  wearStyle,
} from '../../_grooming.js';

const SKIN_HUES = [1002, 1003, 1005, 1008, 1010, 1013, 1015, 1018, 1021, 1026, 1030, 1034, 1040, 1048];
const ELF_SKIN_HUES = [
  0x4de, 0x76c, 0x835, 0x430, 0x24d, 0x24e, 0x24f, 0xbf, 0x4a7, 0x361, 0x375, 0x367, 0x3e8, 0x3de,
];
const STONE_HUES = Array.from({ length: 14 }, (_, i) => 1755 + Math.round((i * 24) / 13));
const COLORS = [
  0,
  0x021,
  0x044,
  0x047e,
  0x058,
  0x489,
  0x500,
  0x07b,
  ...Array.from({ length: 48 }, (_, index) => 1102 + index),
];
const TONES = ['Accent', 'Slate', 'Brown', 'Blond', 'Gold', 'Copper', 'Chestnut'];
const staff = (state) => ['Admin', 'GM', 'GameMaster'].includes(state.account?.accessLevel);

function openFaceGump(api, ctx, target, layer = 11) {
  const { sender, state } = ctx;
  if (!api.gumps?.send) return state.sendSystemMessage('Gump system unavailable.');
  if (!target || target.dead || (target !== sender && (!staff(state) || target.client || target.isPlayer))) {
    return state.sendSystemMessage('Choose a living character you can style.');
  }
  const { body } = target;
  const piece = styleItem(api, target, layer);
  const styles = canRestyle(api, target, layer, piece) ? groomingStyles(body, layer) : [];
  const horns = body === 0x29a || body === 0x29b;
  const canBeard = groomingStyles(body, 16).length > 0;
  if (layer === 16 && !canBeard) return;
  const parts = ['{ page 0 }', '{ resizepic 0 0 5054 560 452 }', '{ checkertrans 12 12 536 428 }'];
  const texts = [];
  const actions = new Map();
  const text = (x, y, value, hue = 1153, width = 540 - x) => {
    parts.push(`{ croppedtext ${x} ${y} ${width} 22 ${hue} ${texts.length} }`);
    texts.push(value);
  };
  const button = (x, y, id, action, selected) => {
    parts.push(`{ button ${x} ${y} ${selected ? '4008 4010' : '4005 4007'} 1 0 ${id} }`);
    actions.set(id, action);
  };
  const chip = (x, y, hue) => parts.push(`{ gumppic ${x} ${y} 2227 hue=${hue & 0x3fff} }`);
  text(24, 19, 'Salon   /   ' + (target.name ?? 'Adventurer'), 53, 300);
  parts.push('{ button 506 18 4017 4019 1 0 0 }');
  text(23, 49, 'Skin');
  const skin = horns ? STONE_HUES : body === 0x25d || body === 0x25e ? ELF_SKIN_HUES : SKIN_HUES;
  skin.forEach((hue, i) => {
    const x = 89 + i * 32;
    chip(x + 5, 48, hue);
    button(
      x,
      70,
      100 + i,
      () => {
        target.hue = hue | 0x8000;
      },
      (target.hue & 0x3fff) === hue,
    );
  });
  const tab = (x, k, label) => {
    button(x, 105, k === 11 ? 500 : 501, () => openFaceGump(api, ctx, target, k), k === layer);
    text(x + 35, 105, label, k === layer ? 53 : 1153, 107);
  };
  tab(23, 11, horns ? 'Horns' : 'Hair');
  if (canBeard) tab(170, 16, horns ? 'Jaw horns' : 'Beard');
  text(320, 105, piece ? 'Current hue   ' + (piece.hue & 0x3fff) : 'Choose a style', 70, 175);
  if (piece) chip(509, 106, piece.hue);
  styles.forEach(([id, label], i) => {
    const x = 23 + (i % 5) * 104,
      y = 138 + Math.floor(i / 5) * 26;
    button(
      x,
      y,
      (layer === 11 ? 200 : 600) + i,
      () => (piece?.itemId === id ? piece : wearStyle(api, target, layer, id)),
      piece?.itemId === id,
    );
    text(x + 33, y, label, piece?.itemId === id ? 53 : 1153, 72);
  });
  if (piece && styles.length) {
    button(439, 164, 700, () => clearStyle(api, target, layer));
    text(472, 164, horns ? 'Remove' : layer === 11 ? 'Bald' : 'Shave', 1153, 69);
    for (let row = 0; row < TONES.length; row++) {
      const y = 197 + row * 27;
      text(23, y, TONES[row], 1153, 66);
      for (let col = 0; col < 8; col++) {
        const i = row * 8 + col;
        const x = 90 + col * 56;
        const dye = COLORS[i];
        button(
          x,
          y,
          (layer === 11 ? 300 : 400) + i,
          () => {
            piece.hue = (piece.hue & 0x8000) | dye;
          },
          (piece.hue & 0x3fff) === dye,
        );
        chip(x + 30, y + 1, dye);
      }
    }
  } else {
    text(
      23,
      219,
      styles.length ? 'Pick a style above before selecting a color.' : 'No styles available for this form.',
    );
  }
  if (styles.length) {
    const restyle = (i, hue) => {
      const item = wearStyle(api, target, layer, styles[i][0]);
      if (item) item.hue = hue;
    };
    button(23, 403, 9000, () =>
      restyle(Math.floor(Math.random() * styles.length), 1102 + Math.floor(Math.random() * 48)),
    );
    text(58, 403, 'Randomize');
    button(172, 403, 9001, () => restyle(0, 1117));
    text(207, 403, 'Reset');
    text(328, 403, 'Changes apply immediately.', 70);
  }

  let active = true;
  api.gumps.send(
    state,
    {
      definitionId: 'server:commands-economy-face:open-face-gump',
      gumpId: 0x48414952,
      x: 100,
      y: 80,
      layout: parts.join(' '),
      texts,
    },
    ({ buttonId }) => {
      if (!active || state._closed || state.mobile !== sender || sender.client !== state) return;
      active = false;
      const action = actions.get(buttonId);
      if (!action || target.dead || target.body !== body || mobileBySerial(api, target.serial) !== target)
        return;
      if (target !== sender && (!staff(state) || target.client || target.isPlayer)) return;
      if (
        styleItem(api, target, layer) !== piece ||
        (styles.length && !canRestyle(api, target, layer, piece))
      )
        return;
      action();
      if (buttonId === 500 || buttonId === 501) return;
      publishAppearance(api, target, piece);
      openFaceGump(api, ctx, target, layer);
    },
  );
}

export default function register(api) {
  if (!api.commands) return () => {};
  api.commands.register({
    name: 'face',
    help: '[face or [face beard — change style and color. [face npc is GM-only.',
    access: 'Player',
    run(ctx) {
      const sub = String(ctx.args?.[0] ?? '').toLowerCase();
      if (sub === 'npc') {
        if (!staff(ctx.state)) return ctx.state.sendSystemMessage('GM only.');
        ctx.state.sendSystemMessage('Target the NPC to customize.');
        api.targeting?.request?.(ctx.state, (picked) => {
          if (picked?.serial) openFaceGump(api, ctx, mobileBySerial(api, picked.serial));
        });
        return;
      }
      openFaceGump(
        api,
        ctx,
        ctx.sender,
        sub === 'beard' && groomingStyles(ctx.sender.body, 16).length ? 16 : 11,
      );
    },
  });
  return () => api.commands.unregister('face');
}
