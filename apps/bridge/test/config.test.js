import { describe, expect, it } from 'vitest';
import { bridgeTarget, readBridgeConfig } from '../src/config.js';

describe('bridge configuration', () => {
  it('keeps loopback development usable while requiring destinations behind a production proxy', () => {
    const local = readBridgeConfig({}, ['--debug']);
    expect(local).toMatchObject({ host: '127.0.0.1', port: 2595, debug: true });
    expect(local.allowedOrigin('http://localhost:5173')).toBe(true);
    expect(local.allowedOrigin('https://client.example')).toBe(false);
    expect(() => readBridgeConfig({ NODE_ENV: 'production' })).toThrow('UO_BRIDGE_ALLOW');
    expect(() => readBridgeConfig({ UO_BRIDGE_HOST: '0.0.0.0', UO_BRIDGE_ALLOW: '*' })).toThrow('UO_BRIDGE_ALLOW');
  });

  it('normalizes trusted origins and endpoints and keeps production logs free of packet contents', () => {
    const env = {
      NODE_ENV: 'production', UO_BRIDGE_DEBUG: '1',
      UO_BRIDGE_DEFAULT: 'tcp://Realm.example:2593',
      UO_BRIDGE_ALLOW: 'realm.example:2593, [::1]:2594',
      UO_BRIDGE_ORIGINS: 'https://Client.example:443/',
    };
    const config = readBridgeConfig(env, ['--debug']);
    expect(config.allowedOrigin('https://client.example')).toBe(true);
    expect(config.allowedOrigin('https://client.example:8443')).toBe(false);
    expect(config.allowedOrigin('http://localhost:5173')).toBe(false);
    expect(config.allowedOrigin(undefined)).toBe(true);
    expect(config.allow.has(config.defaultTarget.endpoint)).toBe(true);
    expect(config.allow.has(bridgeTarget('[::1]:2594').endpoint)).toBe(true);
    expect(config.debug).toBe(false);
    expect(readBridgeConfig({ ...env, NODE_ENV: 'development', UO_BRIDGE_HOST: '0.0.0.0' }).debug).toBe(false);
  });

  it.each([
    ['UO_BRIDGE_PORT', '0'], ['UO_BRIDGE_MAX_PAYLOAD', 'bad'],
    ['UO_BRIDGE_PRECONNECT_BYTES', 'Infinity'], ['UO_BRIDGE_WORKERS', '2.5'],
    ['UO_BRIDGE_WS_SOFT_BYTES', '0'], ['UO_BRIDGE_WS_HARD_BYTES', '65536'],
    ['UO_BRIDGE_MAX_CONNECTIONS', '-1'], ['UO_BRIDGE_FIRST_PACKET_TIMEOUT_MS', ''],
    ['UO_BRIDGE_CONNECT_TIMEOUT_MS', 'NaN'], ['UO_BRIDGE_ORIGINS', 'https://client.example/home'],
    ['UO_BRIDGE_ALLOW', 'shard.example:0'], ['UO_BRIDGE_DEFAULT', 'other.example:2594'],
  ])('rejects invalid %s before starting the supervisor', (name, value) => {
    expect(() => readBridgeConfig({ UO_BRIDGE_ALLOW: 'shard.example:2593', [name]: value })).toThrow(name);
  });
});
