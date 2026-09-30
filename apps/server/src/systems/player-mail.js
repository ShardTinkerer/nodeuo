import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_MAIL_PER_ACCOUNT = 100;
const MAX_MAIL_TOTAL = 20_000;
const SEND_COOLDOWN_MS = 10_000;

function accountKey(value) {
  return String(value ?? '').trim().toLowerCase();
}

function cleanBody(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim();
}

/** Account addressed, durable player messages. All access is scoped to the
 * authenticated account; the wire UI uses ordinary UO speech and gumps. */
export class PlayerMail {
  constructor(saveDir, accounts, { now = Date.now } = {}) {
    this.file = path.join(path.resolve(saveDir), 'player-mail.json');
    this.accounts = accounts;
    this.now = now;
    this.messages = [];
    try {
      const stored = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (stored.schema !== 1 || !Array.isArray(stored.messages)) throw new Error('unsupported mail schema');
      this.messages = stored.messages.filter((row) => row && typeof row.id === 'string'
        && typeof row.to === 'string' && typeof row.from === 'string'
        && typeof row.body === 'string' && Number.isFinite(row.sentAt))
        .slice(-MAX_MAIL_TOTAL);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  _save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.tmp-${process.pid}-${crypto.randomUUID()}`;
    try {
      const descriptor = fs.openSync(temporary, 'wx', 0o600);
      try {
        fs.writeFileSync(descriptor, `${JSON.stringify({ schema: 1, messages: this.messages })}\n`, 'utf8');
        fs.fsyncSync(descriptor);
      } finally {
        fs.closeSync(descriptor);
      }
      fs.renameSync(temporary, this.file);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch { /* temporary file may not exist */ }
      throw error;
    }
  }

  list(account) {
    const key = accountKey(account);
    return this.messages.filter((row) => row.to === key)
      .sort((a, b) => b.sentAt - a.sentAt)
      .map((row) => ({ ...row }));
  }

  unreadCount(account) {
    const key = accountKey(account);
    return this.messages.reduce((count, row) => count + (row.to === key && !row.readAt ? 1 : 0), 0);
  }

  send({ from, to, body }) {
    const sender = accountKey(from);
    const recipient = accountKey(to);
    const message = cleanBody(body);
    if (!this.accounts?.accounts?.has(sender)) return { ok: false, error: 'sender account not found' };
    if (!this.accounts.accounts.has(recipient)) return { ok: false, error: 'recipient account not found' };
    if (message.length < 2 || message.length > 500) return { ok: false, error: 'message must contain 2–500 characters' };
    if (this.messages.length >= MAX_MAIL_TOTAL) return { ok: false, error: 'shard mail storage is full' };
    if (this.messages.filter((row) => row.to === recipient).length >= MAX_MAIL_PER_ACCOUNT) {
      return { ok: false, error: 'recipient inbox is full' };
    }
    const now = this.now();
    if (this.messages.some((row) => row.from === sender && now - row.sentAt < SEND_COOLDOWN_MS)) {
      return { ok: false, error: 'please wait 10 seconds before sending another message' };
    }
    const row = { id: crypto.randomUUID(), from: sender, to: recipient,
      body: message, sentAt: now, readAt: null };
    this.messages.push(row);
    try { this._save(); }
    catch { this.messages.pop(); return { ok: false, error: 'mail storage is unavailable' }; }
    return { ok: true, message: { ...row } };
  }

  read(account, id) {
    const row = this.messages.find((message) => message.to === accountKey(account)
      && message.id === String(id));
    if (!row) return { ok: false, error: 'message not found' };
    if (!row.readAt) {
      row.readAt = this.now();
      try { this._save(); }
      catch { row.readAt = null; return { ok: false, error: 'mail storage is unavailable' }; }
    }
    return { ok: true, message: { ...row } };
  }

  remove(account, id) {
    const index = this.messages.findIndex((row) => row.to === accountKey(account)
      && row.id === String(id));
    if (index < 0) return { ok: false, error: 'message not found' };
    const [row] = this.messages.splice(index, 1);
    try { this._save(); }
    catch { this.messages.splice(index, 0, row); return { ok: false, error: 'mail storage is unavailable' }; }
    return { ok: true };
  }
}
