// The panel launches the local client with a short-lived UO account login.
// Remove the fragment before startup awaits assets or mounts the login UI.
const JOIN_TTL_MS = 90_000;

function localPort(params, key) {
  const values = params.getAll(key);
  if (values.length !== 1 || !/^[1-9]\d{3,4}$/.test(values[0])) return null;
  const port = Number(values[0]);
  return port >= 1024 && port <= 65535 ? port : null;
}

export function captureLabJoin(location, history) {
  if (!location?.hash?.startsWith('#gmJoin=')) return null;
  let code = /^#gmJoin=(staff_[a-f0-9]{20})\.([A-Za-z0-9_-]{24})$/.exec(location.hash);
  const page = location.href.split('#', 1)[0];
  try { history.replaceState(history.state, '', page); }
  catch { return null; }
  const { origin, username, password, searchParams: params } = new URL(page);
  if (!code || location.href !== page || username || password ||
      !['http://localhost:5173', 'http://127.0.0.1:5173'].includes(origin)) return null;
  const port = localPort(params, 'gmLand');
  const adminPort = localPort(params, 'gmAdmin');
  if (!port || !adminPort || port === adminPort) return null;

  const url = `ws://127.0.0.1:${port}/game`;
  const expires = Date.now() + JOIN_TTL_MS;
  const timer = setTimeout(discard, JOIN_TTL_MS);
  const active = () => !!code && location.href === page && Date.now() < expires;
  function discard() {
    code = null;
    clearTimeout(timer);
  }
  return {
    port, url, active, discard,
    consume(socketUrl) {
      const current = active() && socketUrl === url ? code : null;
      discard();
      return current ? { account: current[1], password: current[2] } : null;
    },
  };
}

let pending = captureLabJoin(globalThis.location, globalThis.history);

export function takeLabJoin(port) {
  const join = pending;
  pending = null;
  if (join && join.port === port) return join;
  join?.discard();
  return null;
}
