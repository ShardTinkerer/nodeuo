// Shard mail uses account names, standard UO speech, and standard 0xB0 gumps.
// Delivery is durable even if the recipient has never used the NodeUO client.

const PAGE_SIZE = 8;
const GUMP_ID = 0x4D41494C;

function accountOf(state) {
  return String(state?.accountName ?? state?.account?.username ?? '').toLowerCase();
}

function text(layout, texts, x, y, value, hue = 1152) {
  texts.push(String(value ?? ''));
  layout.push(`{ text ${x} ${y} ${hue} ${texts.length - 1} }`);
}

function resolveId(mail, account, prefix) {
  if (!/^[0-9a-f]{8,36}$/iu.test(String(prefix ?? ''))) return null;
  const matches = mail.list(account).filter((row) => row.id.startsWith(String(prefix ?? '').toLowerCase()));
  return matches.length === 1 ? matches[0].id : null;
}

function openMessage(api, state, row, page) {
  const account = accountOf(state);
  const result = api.ctx.playerMail.read(account, row.id);
  if (!result.ok) return state.sendSystemMessage(`Mail: ${result.error}.`);
  const message = result.message;
  if (!api.gumps?.send) {
    state.sendSystemMessage(`Mail ${message.id.slice(0, 8)} from ${message.from}: ${message.body}`);
    return;
  }
  const texts = [];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 530 330 }'];
  text(layout, texts, 20, 15, `Mail from ${message.from}`, 1153);
  text(layout, texts, 20, 38, new Date(message.sentAt).toLocaleString('en-GB'));
  const lines = message.body.match(/.{1,68}(?:\s|$)|.{1,68}/gu) ?? [message.body];
  lines.slice(0, 12).forEach((line, index) => text(layout, texts, 22, 70 + index * 18, line.trim()));
  layout.push('{ button 22 294 4014 4016 1 0 1 }');
  text(layout, texts, 55, 296, 'Inbox');
  layout.push('{ button 380 294 4017 4019 1 0 2 }');
  text(layout, texts, 413, 296, 'Delete');
  api.gumps.send(state, {
    definitionId: 'server:commands-mail:open-message-1',
    gumpId: GUMP_ID, layout: layout.join(' '), texts,
  }, (response) => {
    if (response?.buttonId === 2) {
      const removed = api.ctx.playerMail.remove(account, message.id);
      state.sendSystemMessage(removed.ok ? 'Mail deleted.' : `Mail: ${removed.error}.`);
    }
    if (response?.buttonId === 1 || response?.buttonId === 2) openInbox(api, state, page);
  });
}

function openInbox(api, state, page = 0) {
  const account = accountOf(state);
  const rows = api.ctx.playerMail.list(account);
  const maxPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const selected = Math.max(0, Math.min(maxPage, page));
  const visible = rows.slice(selected * PAGE_SIZE, (selected + 1) * PAGE_SIZE);
  if (!api.gumps?.send) {
    state.sendSystemMessage(`Mail (${rows.length}, ${api.ctx.playerMail.unreadCount(account)} unread):`);
    visible.forEach((row) => state.sendSystemMessage(
      `${row.readAt ? ' ' : '*'} ${row.id.slice(0, 8)} from ${row.from}: ${row.body.slice(0, 50)} — [mail read ${row.id.slice(0, 8)}`));
    return;
  }
  const texts = [];
  const layout = ['{ page 0 }', '{ resizepic 0 0 5054 570 390 }'];
  text(layout, texts, 22, 16, `Mail — ${rows.length} messages, ${api.ctx.playerMail.unreadCount(account)} unread`, 1153);
  text(layout, texts, 22, 39, `Page ${selected + 1}/${maxPage + 1} · [mail send <account> <message>`);
  if (!visible.length) text(layout, texts, 22, 75, 'Your inbox is empty.');
  visible.forEach((row, index) => {
    const y = 70 + index * 34;
    layout.push(`{ button 22 ${y} 4005 4007 1 0 ${100 + index} }`);
    text(layout, texts, 55, y, `${row.readAt ? ' ' : '*'} ${row.from} · ${row.body.slice(0, 60)}`);
  });
  if (selected > 0) {
    layout.push('{ button 22 350 4014 4016 1 0 10 }');
    text(layout, texts, 55, 352, 'Previous');
  }
  if (selected < maxPage) {
    layout.push('{ button 435 350 4005 4007 1 0 11 }');
    text(layout, texts, 468, 352, 'Next');
  }
  api.gumps.send(state, {
    definitionId: 'server:commands-mail:open-inbox-2',
    gumpId: GUMP_ID, layout: layout.join(' '), texts,
  }, (response) => {
    if (response?.buttonId === 10) return openInbox(api, state, selected - 1);
    if (response?.buttonId === 11) return openInbox(api, state, selected + 1);
    const row = visible[(response?.buttonId | 0) - 100];
    if (row) openMessage(api, state, row, selected);
  });
}

export default function register(api) {
  const mail = api.ctx?.playerMail;
  if (!mail) return () => {};
  api.commands.register({
    name: 'mail', access: 'Player',
    help: '[mail [list|send <account> <message>|read <id>|delete <id>] — shard mail.',
    run(ctx, args = []) {
      const state = ctx.state;
      const account = accountOf(state);
      if (!account) return state?.sendSystemMessage?.('Log in to use shard mail.');
      const action = String(args[0] ?? 'list').toLowerCase();
      if (action === 'list' || action === 'inbox') return openInbox(api, state);
      if (action === 'send') {
        const recipient = String(args[1] ?? '');
        const body = args.slice(2).join(' ');
        if (!recipient || !body) return state.sendSystemMessage('Usage: [mail send <account> <message>');
        const sent = mail.send({ from: account, to: recipient, body });
        if (!sent.ok) return state.sendSystemMessage(`Mail: ${sent.error}.`);
        state.sendSystemMessage(`Mail sent to ${recipient}.`);
        for (const connection of api.ctx.connections ?? []) {
          if (connection !== state && accountOf(connection) === recipient.toLowerCase()) {
            connection.sendSystemMessage?.(`New mail from ${account}. Type [mail to read it.`);
          }
        }
        return;
      }
      if (action === 'read' || action === 'delete') {
        const id = resolveId(mail, account, args[1]);
        if (!id) return state.sendSystemMessage('Mail ID not found. Use [mail list.');
        if (action === 'delete') {
          const removed = mail.remove(account, id);
          return state.sendSystemMessage(removed.ok ? 'Mail deleted.' : `Mail: ${removed.error}.`);
        }
        return openMessage(api, state, { id }, 0);
      }
      state.sendSystemMessage('Usage: [mail [list|send <account> <message>|read <id>|delete <id>]');
    },
  });
  return () => api.commands.unregister('mail');
}
