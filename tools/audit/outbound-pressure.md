# Outbound delivery under load

Run from the root of the workspace.

```sh
node tools/audit/outbound-pressure.mjs
pnpm --dir apps/server exec vitest run outbound-queues netstate-close nodeuo-replication position-backlog performance-lab
node tools/audit/mixed-shard.mjs --slow --groups 2 --rounds 2 --label delivery-a
node tools/audit/performance-lab-browser.mjs
```

The first command runs the server's real packet and queue code against a controlled socket and scheduler. No game assets or player data are required. The third command launches two fresh processes in sequence using a disposable world on loopback. Use a new label for each run. Its report is written under `artifacts/audit/mixed-runs/`. The browser check launches its own temporary admin server.

## What to inspect

Open **Performance lab → Live shard → Outbound queues**. The first count includes connections above the transport soft limit or with messages waiting in the listed application queues. The socket counter covers bytes already handed to the transport. The oldest wait measures the age of a pending application message and excludes socket dwell time. A nonzero socket count can therefore coexist with zero oldest wait.

- Watch the age over successive samples. A queue that repeatedly returns to zero has caught up. A steadily increasing wait together with high socket buffers suggests a slow receiver. A reliable backlog with a low socket buffer can also reflect an intentional rate limit.
- **Delivery totals** covers sessions currently connected. Removing actors, accepting a newer state and expiring stale cosmetic packets can all reduce pending work. Replaceable evictions indicate that unique keys or serialized bytes exceeded the bounded queue. Yielding allows another turn to run before a single receiver monopolizes the server. It does not discard reliable messages.
- **Position recovery** covers the separate enhanced position backlog, with its own visibility checks and repair counters. Use both panels before drawing conclusions about missing updates.

## Delivery rules

Classic TCP and WebSocket framing is unchanged. For a deferred mobile movement (`0x77`), a newer movement or incoming snapshot supersedes the older packet. A removal (`0x1D`) invalidates all pending field masks for the actor. A final visibility check excludes mobiles no longer visible to that viewer. Dropping, expiring or evicting an unsent update clears the cached signature so an identical later state can still be sent.

Negotiated NodeUO traffic keeps reliable FIFO ordering. A drain examines at most 128 entries or approximately 512 KiB of serialized payloads. An individual validated frame can go first even if it is larger. The existing timer runs another turn when needed. The transport soft limit is checked again during reliable delivery. The replaceable queue retains at most 512 keys within the connection's hard byte limit. A newer single message or batch invalidates older deferred replacements. Retry age is preserved. These limits apply to deferred work and do not change the protocol or negotiated feature set.

## Local observations

Five controlled trials cache 4,096 movement signatures, defer 512 movements and remove those same actors before lifting the socket pressure. Before the fix each trial wrote four batches of stale movements after removal. After the fix all five wrote zero. One local run measured median removal time of 13.00 ms before and 2.55 ms after. Only the ordering and per-turn limits are assertions. Timings depend on the machine.

A second controlled case checks all 2,048 reliable envelopes in order. The old drain wrote all 2,048 in one callback. The bounded drain wrote 128 per callback across 16 callbacks. The controlled scheduler does not measure real network latency. To collect observations on an earlier implementation with the same probe, pass `--measure-only`.

A separate six-player loopback run limited one enhanced connection to 64 KiB/s. It repaired 352 displaced positions and converged on all 4,479 surviving items in 1.31 seconds after restoring the bandwidth budget. The healthy peer saw no position evictions. This is a per-connection bandwidth test, with no simulation of packet loss or browser render cost.
