// Helper for the optional KTX2/Basis toolchain.
//
// `ktx2.js` needs the Khronos `toktx` encoder. This file centralises:
//   - locating `toktx` in PATH, Settings, Program Files, or repo-local tools/
//   - a Windows installer path used by the Control Panel "Install KTX2 Tool"

import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '..', '..');
const LOCAL_TOOL_ROOT = join(REPO_ROOT, 'tools', 'ktx-software');
const CACHE_ROOT = join(REPO_ROOT, 'tools', '.cache', 'ktx-software');
// Pin the release that ships toktx. Update both hashes from the official
// KhronosGroup/KTX-Software release assets when upgrading the encoder.
const RELEASE_ROOT = 'https://github.com/KhronosGroup/KTX-Software/releases';
const RELEASE_PAGE = `${RELEASE_ROOT}/tag/v4.4.2`;
const X64 = { name: 'KTX-Software-4.4.2-Windows-x64.exe', size: 6417024,
  sha256: '1f323b0fec19794f5e6c0425a61d4b1da396872a10be862d105f4f4b2d2957fe' };
const ARM64 = { name: 'KTX-Software-4.4.2-Windows-arm64.exe', size: 6176384,
  sha256: '86d6edba47f3df597f3b9bceda6e4da8b4205b43c8386519e1c0d2ce804c4284' };

export function windowsInstaller(arch) {
  if (arch === 'x64') return X64;
  if (arch === 'arm64') return ARM64;
  throw new Error('Automatic KTX installation requires Windows x64 or arm64.');
}

export function verifyInstaller(asset, bytes) {
  if (bytes.length !== asset.size || createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
    throw new Error(`Invalid KTX installer. Remove the cached ${asset.name} and retry.`);
  }
}

export function findToktx(preferred = '') {
  const raw = String(preferred || process.env.KTX2_TOKTX || '').trim();
  const checked = [];

  const tryFile = (p) => {
    if (!p) return null;
    checked.push(p);
    if (existsSync(p)) return p;
    return null;
  };

  if (raw) {
    if (/[\\/]/.test(raw) || /\.exe$/i.test(raw)) {
      const direct = tryFile(resolve(raw));
      if (direct) return { command: direct, source: 'configured path', checked };
    } else if (canRun(raw)) {
      return { command: raw, source: 'configured command', checked };
    }
  }

  if (canRun('toktx')) return { command: 'toktx', source: 'PATH', checked };

  for (const dir of candidateRoots()) {
    const found = findFileDeep(dir, 'toktx.exe', 5, checked);
    if (found) return { command: found, source: dir, checked };
  }

  return { command: null, source: null, checked };
}

export function ktx2InstallHint() {
  return [
    '[ktx2] toktx is not available.',
    '[ktx2] In Control Panel use TOOLS -> Install KTX2 Tool, or set Settings -> KTX2 toktx.',
    `[ktx2] Manual download: ${RELEASE_PAGE}`,
  ].join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.check) {
    const found = findToktx(args.toktx);
    if (!found.command) {
      console.error(ktx2InstallHint());
      process.exit(2);
    }
    printVersion(found.command, found.source);
    return;
  }
  if (args.install) {
    await installToktx();
    return;
  }
  console.log('usage: node packages/extractor/ktx2-tool.js --check | --install');
}

async function installToktx() {
  const existing = findToktx();
  if (existing.command) {
    printVersion(existing.command, existing.source);
    console.log('[ktx2-tool] already installed');
    return;
  }

  if (process.platform !== 'win32') {
    console.error('[ktx2-tool] automatic install is Windows-only for now.');
    console.error(`[ktx2-tool] Download KTX-Software from ${RELEASE_PAGE}`);
    process.exit(2);
  }

  mkdirSync(CACHE_ROOT, { recursive: true });
  mkdirSync(LOCAL_TOOL_ROOT, { recursive: true });

  const asset = windowsInstaller(process.arch);
  const installerPath = join(CACHE_ROOT, asset.name);
  if (!existsSync(installerPath)) {
    console.log(`[ktx2-tool] downloading ${asset.name}...`);
    await downloadInstaller(asset, installerPath);
  } else {
    console.log(`[ktx2-tool] using cached installer: ${installerPath}`);
  }
  const file = lstatSync(installerPath);
  if (!file.isFile() || file.size !== asset.size) throw new Error('Unexpected KTX installer cache entry.');
  verifyInstaller(asset, readFileSync(installerPath));

  console.log(`[ktx2-tool] running installer into ${LOCAL_TOOL_ROOT}`);
  console.log('[ktx2-tool] Windows may ask for confirmation/elevation.');
  const install = spawnSync(installerPath, ['/S', `/D=${LOCAL_TOOL_ROOT}`], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    windowsHide: false,
  });
  if (install.error || install.status !== 0) {
    console.error(`[ktx2-tool] installer failed (exit ${install.status ?? install.signal ?? '?'})`);
    console.error(`[ktx2-tool] You can run manually: "${installerPath}"`);
    process.exit(install.status || 1);
  }

  const found = findToktx();
  if (!found.command) {
    console.error('[ktx2-tool] installer finished, but toktx.exe was not found.');
    console.error(`[ktx2-tool] If it installed elsewhere, set Settings -> KTX2 toktx to the toktx.exe path.`);
    process.exit(2);
  }

  printVersion(found.command, found.source);
  console.log('[ktx2-tool] ready');
}

function printVersion(command, source) {
  const r = spawnSync(command, ['--version'], { encoding: 'utf8' });
  const version = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/)[0] || 'version unavailable';
  console.log(`[ktx2-tool] toktx: ${command}`);
  console.log(`[ktx2-tool] source: ${source}`);
  console.log(`[ktx2-tool] ${version}`);
}

function canRun(command) {
  const r = spawnSync(command, ['--version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
}

function candidateRoots() {
  const roots = [
    LOCAL_TOOL_ROOT,
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'KTX-Software'),
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Khronos Group', 'KTX-Software'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'KTX-Software'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'KTX-Software'),
  ].filter(Boolean);
  return [...new Set(roots)];
}

function findFileDeep(root, fileName, depth, checked) {
  if (!root || depth < 0 || !existsSync(root)) return null;
  checked?.push(root);
  let entries = [];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const full = join(root, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === fileName.toLowerCase()) return full;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === '.' || entry.name === '..') continue;
    const found = findFileDeep(join(root, entry.name), fileName, depth - 1, checked);
    if (found) return found;
  }
  return null;
}

async function downloadInstaller(asset, path) {
  const url = `${RELEASE_ROOT}/download/v4.4.2/${asset.name}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'uo-node-control-panel' }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  const bytes = Buffer.alloc(asset.size);
  let written = 0;
  for await (const chunk of res.body) {
    if (chunk.length > bytes.length - written) throw new Error('Oversized KTX installer download.');
    bytes.set(chunk, written);
    written += chunk.length;
  }
  verifyInstaller(asset, bytes.subarray(0, written));
  writeFileSync(path, bytes, { flag: 'wx' });
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    out[k] = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error('[ktx2-tool] failed');
    console.error(error?.stack || error?.message || error);
    process.exit(1);
  });
}
