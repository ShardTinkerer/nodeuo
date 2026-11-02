// Classic UO wire-format gates shared by login seed, relay and 0xBD.
import { PacketReader } from '@uo/protocol';
import { Stage } from './net-state.js';

export function handleLoginSeed(state, pkt) {
  if (state.stage !== Stage.LoginSeed) return;
  const r = new PacketReader(pkt);
  r.readU8(); // opcode
  state.seed = r.readU32();
  // Modern clients announce the wire version here, before 0xBD is sent.
  // In particular, 6.0.x still needs the old character-list city layout.
  const version = { major: r.readU32(), minor: r.readU32(), revision: r.readU32(), patch: r.readU32() };
  applyClientVersion(state, version, Object.values(version).join('.'));
  state.stage = Stage.AccountLogin;
}

export function handleClientVersion(state, pkt) {
  const r = new PacketReader(pkt);
  r.readU8();
  const len = r.readU16();
  const versionString = r.readAsciiNull(Math.max(0, len - 3)).trim();
  if (!versionString) return;

  const version = parseClientVersion(versionString);
  if (version) applyClientVersion(state, version, versionString);
}

export function applyClientVersion(state, version, versionString) {
  state.clientVersionString = versionString;
  state.clientVersion = version;
  state.dropReqSize = clientVersionAtLeast(version, 6, 0, 1, 7) ? 15 : 14;
}

function parseClientVersion(versionString) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:\.(\d+)|([a-z]))?(?:\s.*)?$/i.exec(String(versionString));
  if (!match) return null;
  const parts = match.slice(1, 5).map((part) => Number(part ?? 0));
  if (match[5]) parts[3] = match[5].toLowerCase().charCodeAt(0) - 96;
  if (parts.some((part) => !Number.isSafeInteger(part) || part < 0 || part > 0xffffffff)) return null;
  return {
    major: parts[0], minor: parts[1], revision: parts[2], patch: parts[3],
  };
}

export function clientVersionAtLeast(version, major, minor, revision, patch) {
  const got = [version.major, version.minor, version.revision, version.patch];
  const want = [major, minor, revision, patch];
  for (let i = 0; i < want.length; i++) {
    if (got[i] > want[i]) return true;
    if (got[i] < want[i]) return false;
  }
  return true;
}
