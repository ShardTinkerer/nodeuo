/** Build the second bridge connection from a standard 0x8C relay packet. */
export function buildBridgeRelayUrl(bridgeUrl, relay, originalHost) {
  const advertised = String(relay?.ip ?? '');
  const host = advertised === '0.0.0.0' ? String(originalHost ?? '') : advertised;
  const port = Number(relay?.port);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('invalid game-server relay endpoint');
  }
  const url = new URL(bridgeUrl);
  url.searchParams.set('target', `${host}:${port}`);
  url.searchParams.set('relayKey', String(relay.authKey >>> 0));
  return url.toString();
}
