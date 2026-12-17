# Production security and upgrade checks

This guide covers the NodeUO shard, the optional WebSocket-to-TCP bridge and
the browser admin panel. Use a dedicated OS account, a restricted save
directory outside the web root and a separate, unprivileged build environment.
Keep credentials, save files, local art and packet captures out of Git and
the public asset directory. Use a supported, patched Node.js release and the
workspace package manager specified in `package.json`.

## Verify the candidate

Run from the repository root with the local game data installed.

```sh
pnpm install --frozen-lockfile
pnpm audit:security
pnpm release:check --github
pnpm audit:performance
```

The security check audits production and full workspace dependencies against
the registry, then tests the alert matcher offline. The release check includes
that check, regression tests and the [recovery drill](field-release.md).
The optional `--github` flag requires an authenticated GitHub CLI with read
access to Dependabot alerts. Without it, registry auditing still runs.

For a separate review, run `pnpm audit:security:github` on the candidate and
`git fetch origin main` followed by `node tools/audit/dependency-alerts.mjs --github --main`
on the fetched release. The matcher reads all open alert pages and compares
the npm advisory ranges against exact locked versions and any affected direct
manifest declarations. Active and unclassified alerts fail the check. A zero
match count can coexist with an outdated GitHub dependency graph. Verify the
default branch, lockfile, manifests and dependency graph after pushing. Never
dismiss an alert solely to pass a release check. These checks cover known
advisories and selected regressions. They cannot certify the deployment.

## Shard settings

The example uses a TLS reverse proxy and a browser client served from
`https://play.example.org`. Replace the origin and save path. Set secrets in
the service manager. Leave unused settings unset, including passwords.

```sh
export NODE_ENV=production
export UO_DEV_AUTO_ACCEPT=0
export UO_HOST=127.0.0.1
export UO_PORT=2593
export UO_GAME_ORIGINS=https://play.example.org
export UO_SAVE_DIR=/srv/nodeuo/saves
pnpm server
```

- Serve the built client over HTTPS. Forward WebSocket upgrades for `/game`
  to the shard, preserve the original host and origin and keep
  `/internal/shutdown` private. Restrict health endpoints to monitoring.
  Apply connection and request limits at the edge.
- Set `UO_GAME_ORIGINS` to a comma-separated list of exact HTTP(S) origins,
  including any non-default ports. It replaces the default same-host and
  port policy. Local development on loopback also accepts loopback browser
  origins on other ports. Non-browser clients without Origin remain supported.
  Origin filtering is a browser safeguard. Require normal account authentication.
- For classic desktop clients, optionally set `UO_TCP_HOST` and `UO_TCP_PORT`
  (typically 2594). Restrict the port to intended networks. WSS on the game
  proxy does not encrypt this separate classic TCP connection.
- Production disables automatic account creation. For a fresh shard, supply
  `UO_BOOTSTRAP_ADMIN_PASSWORD` once to create the first game administrator.
  Choose the name with `UO_ADMIN_USER`. Verify access and remove the bootstrap
  secret. Existing game passwords are preserved.
- Leave `UO_ADMIN_PORT` and `UO_ADMIN_PASS` unset to disable the web panel.
  Prefer a private loopback panel with `UO_ADMIN_PORT=2596` and authorized game
  accounts. An optional panel password must be distinct from the bootstrap
  password. Use at least 12 characters for each in production. A public admin
  bind also requires a configured password and `UO_ADMIN_HTTPS_TERMINATED=1`.
  Only set this flag behind real TLS termination. Block direct access to
  the backend and restrict admin access to trusted staff.
- If enabling local control, inject a random `UO_CONTROL_TOKEN` of at least
  32 characters. The desktop launcher creates its own per-process token.
  Leave diagnostic packet logging off. Restrict access to old debug logs and
  rotate credentials if previous packet dumps captured live logins.

## Optional bridge

Run as a separate service only for clients connecting to a raw TCP shard.
Use a trusted login destination and configure the browser origin explicitly.

```sh
export NODE_ENV=production
export UO_BRIDGE_HOST=127.0.0.1
export UO_BRIDGE_ALLOW=shard.example.org:2593
export UO_BRIDGE_DEFAULT=shard.example.org:2593
export UO_BRIDGE_ORIGINS=https://play.example.org
pnpm --filter @uo/bridge start
```

Production and public binds require an explicit list of allowed targets.
The optional default must be on the list. An approved login server can
redirect a classic client to a game server through a short-lived, single-use
relay grant. Restrict network egress to trusted login and game servers.
Forward only `/bridge` through the TLS proxy. Defaults are 1,024 concurrent
connections per worker and a 30-second first packet deadline. Tune
`UO_BRIDGE_MAX_CONNECTIONS`, `UO_BRIDGE_WORKERS` and
`UO_BRIDGE_FIRST_PACKET_TIMEOUT_MS` after measuring real connection load.

## Rollout and rollback

1. Stop writes, request a graceful shutdown and preserve the previous build,
   configuration and a consistent backup of the entire save directory.
2. Rehearse on an isolated copy. Confirm `/health/ready`, script counts,
   existing account login, movement, save, clean shutdown and reconnect with
   the required TCP and browser clients. An account restore error now aborts
   startup. Investigate the original data before restarting.
3. Switch traffic only after readiness passes. Monitor rejected upgrades,
   pending writes, frame delays, event-loop lag and save times.
4. If checks fail, stop the candidate, preserve its data for diagnosis and
   restore the previous build and matching backup together. Recheck readiness
   and account ownership before opening the shard again.
