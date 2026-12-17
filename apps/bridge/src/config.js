import { isIP } from 'node:net';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const list = (value) => (value ?? '').split(',').map(s => s.trim()).filter(Boolean);

function bounded(value, name, fallback, min, max) {
  if (value == null) return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`${name} must be an integer in ${min}..${max}`);
  }
  return n;
}

// Use the very same endpoint for policy, TCP and diagnostics. Do not copy
// rejected URLs (which may contain credentials or a relay key) into logs.
export function bridgeTarget(raw) {
  const match = /^(?:tcp:\/\/)?(\[[\da-f:.]+\]|[\p{L}\p{N}_.-]{1,253}):(\d{1,5})$/iu.exec(raw);
  if (!match) return null;
  const port = Number(match[2]);
  if (!port || port > 65535) return null;
  const authority = match[1].toLowerCase();
  const host = authority.startsWith('[') ? authority.slice(1, -1) : authority;
  if (authority !== host && isIP(host) !== 6) return null;
  return { host, port, endpoint: `${authority}:${port}` };
}

function browserOrigin(raw) {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
        || url.pathname !== '/' || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

// Validate in the supervisor before forking. A configuration error should
// stop startup once, instead of restarting every worker indefinitely.
export function readBridgeConfig(env = process.env, argv = process.argv.slice(2)) {
  const host = (env.UO_BRIDGE_HOST ?? '127.0.0.1').trim().toLowerCase();
  if (!host) throw new Error('UO_BRIDGE_HOST cannot be empty');
  const path = env.UO_BRIDGE_PATH ?? '/bridge';
  if (!/^\/(?!\/)[^?#\s]*$/.test(path)) throw new Error('UO_BRIDGE_PATH must be an absolute path');
  const publicBind = !LOOPBACK.has(host);
  const production = env.NODE_ENV === 'production';
  const allow = new Set(list(env.UO_BRIDGE_ALLOW).map(value => {
    const target = bridgeTarget(value);
    if (!target) throw new Error('UO_BRIDGE_ALLOW requires explicit host:port entries');
    return target.endpoint;
  }));
  if ((publicBind || production) && !allow.size) {
    throw new Error(`${publicBind ? 'Public bridge bind' : 'Production bridge'} requires UO_BRIDGE_ALLOW with explicit target host:port entries.`);
  }
  const fallback = env.UO_BRIDGE_DEFAULT?.trim();
  const defaultTarget = fallback ? bridgeTarget(fallback) : null;
  if (fallback && (!defaultTarget || (allow.size && !allow.has(defaultTarget.endpoint)))) {
    throw new Error('UO_BRIDGE_DEFAULT must be a permitted host:port endpoint');
  }
  const origins = new Set(list(env.UO_BRIDGE_ORIGINS).map(value => {
    const parsed = browserOrigin(value);
    if (!parsed) throw new Error('UO_BRIDGE_ORIGINS requires HTTP or HTTPS origins');
    return parsed.origin;
  }));
  function allowedOrigin(value) {
    if (value == null) return true; // Native clients omit Origin. Target policy still applies.
    const parsed = browserOrigin(value);
    return !!parsed && (origins.size ? origins.has(parsed.origin) : LOOPBACK.has(parsed.hostname));
  }

  const setting = (key, fallback, min, max) => bounded(env[key], key, fallback, min, max);
  const soft = setting('UO_BRIDGE_WS_SOFT_BYTES', 512 * 1024, 65536, 64 * 1024 * 1024);
  const debugBytes = argv.find(s => s.startsWith('--debug-bytes='))?.slice('--debug-bytes='.length);
  return {
    host: host === '[::1]' ? '::1' : host,
    port: setting('UO_BRIDGE_PORT', 2595, 1, 65535),
    path, allow, allowedOrigin, defaultTarget,
    workers: setting('UO_BRIDGE_WORKERS', 1, 1, 32),
    debug: !publicBind && !production && (argv.includes('--debug') || env.UO_BRIDGE_DEBUG === '1'),
    debugBytes: bounded(debugBytes ?? env.UO_BRIDGE_DEBUG_BYTES, 'UO_BRIDGE_DEBUG_BYTES', 64, 0, 4096),
    maxPayload: setting('UO_BRIDGE_MAX_PAYLOAD', 256 * 1024, 65536, 16 * 1024 * 1024),
    preconnectBytes: setting('UO_BRIDGE_PRECONNECT_BYTES', 512 * 1024, 65536, 64 * 1024 * 1024),
    softBytes: soft,
    hardBytes: setting('UO_BRIDGE_WS_HARD_BYTES', Math.max(soft, 2 * 1024 * 1024), soft, 64 * 1024 * 1024),
    connectTimeout: setting('UO_BRIDGE_CONNECT_TIMEOUT_MS', 10000, 1000, 60000),
    firstPacketTimeout: setting('UO_BRIDGE_FIRST_PACKET_TIMEOUT_MS', 30000, 1000, 300000),
    maxConnections: setting('UO_BRIDGE_MAX_CONNECTIONS', 1024, 1, 65535),
  };
}
