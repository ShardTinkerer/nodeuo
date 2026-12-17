export function isLoopback(host) {
  return ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(String(host).toLowerCase());
}

// Accept host[:port] only. In particular a Host header is not a URL, a
// credential pair, or an arbitrary fragment of a Content-Security-Policy.
export function httpAuthority(host, secure) {
  if (typeof host !== 'string' || !/^(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d{1,5})?$/i.test(host)) return null;
  try { return new URL((secure ? 'https://' : 'http://') + host); }
  catch { return null; }
}

function parseOrigin(value) {
  const match = /^(https?):\/\/([^/]+)\/?$/i.exec(value);
  return match && httpAuthority(match[2], match[1].toLowerCase() === 'https');
}

// Compile once at startup. Browser origin checks apply only at upgrade time,
// never to game packets, the raw TCP listener or native clients without Origin.
export function gameOriginPolicy({ host, gameOrigins = '' } = {}) {
  const allowed = new Set();
  if (gameOrigins !== '') {
    for (const entry of gameOrigins.split(',')) {
      const url = parseOrigin(entry.trim());
      if (!url) throw new Error('UO_GAME_ORIGINS requires comma-separated http(s) origins without paths or wildcards');
      allowed.add(url.origin);
    }
  }
  const localDev = isLoopback(host) && process.env.NODE_ENV !== 'production';
  return (origin, authority) => {
    if (origin === undefined) return true;
    const url = parseOrigin(origin);
    if (!url) return false;
    if (allowed.size) return allowed.has(url.origin);
    if (localDev && isLoopback(url.hostname)) return true;
    return url.origin === httpAuthority(authority, url.protocol === 'https:')?.origin;
  };
}
