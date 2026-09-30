// A support report over ordinary UO speech: [report <category> <details>.
// Works from ClassicUO and other clients, and writes to the same durable
// moderation inbox as the optional NodeUO support form.
const CATEGORIES = new Set(['bug', 'harassment', 'stuck', 'account', 'item', 'crash', 'question', 'suggestion', 'other']);
const COOLDOWN_MS = 30_000;

export default function register(api) {
  api.commands.register({
    name: 'report',
    help: '[report <bug|harassment|stuck|account|item|crash|question|suggestion|other> <details> — contact shard staff.',
    access: 'Player',
    run(ctx, args) {
      const state = ctx.state;
      const category = String(args?.[0] ?? '').toLowerCase();
      const details = String(args?.slice(1).join(' ') ?? '')
        .replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 500);
      if (!CATEGORIES.has(category) || details.length < 8) {
        state?.sendSystemMessage?.('Usage: [report <category> <at least 8 characters of detail>. Categories: bug, harassment, stuck, account, item, crash, question, suggestion, other.');
        return;
      }
      const now = Date.now();
      const lastAt = Number(state?._classicReportAt) || 0;
      if (now - lastAt < COOLDOWN_MS) {
        state?.sendSystemMessage?.(`Please wait ${Math.ceil((COOLDOWN_MS - (now - lastAt)) / 1000)}s before another report.`);
        return;
      }
      const ops = api.ctx?.platformOperations;
      if (!ops?.createModerationCase) {
        state?.sendSystemMessage?.('The support inbox is temporarily unavailable. Please try again later.');
        return;
      }
      const sender = ctx.sender ?? state?.mobile;
      const result = ops.createModerationCase({
        reporter: state?.accountName ?? sender?.name ?? 'unknown',
        mobileSerial: sender?.serial,
        category,
        summary: details,
      });
      if (!result?.ok) {
        state?.sendSystemMessage?.(`Report failed: ${result?.error ?? 'please try again later'}.`);
        return;
      }
      state._classicReportAt = now;
      state?.sendSystemMessage?.(`Report received (#${result.case.id.slice(0, 8)}). Staff can review it in the case inbox.`);
    },
  });
  return () => api.commands.unregister?.('report');
}
