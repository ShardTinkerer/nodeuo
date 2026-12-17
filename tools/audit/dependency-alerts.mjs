// Compare exported GitHub alerts with exact locked versions and direct ranges.
// Never dismiss alerts or infer that a different branch has been deployed.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { relative } from 'node:path';
import { intersects, satisfies, valid, validRange } from 'semver';

const lockPath = 'pnpm-lock.yaml';
// Only the root and the two workspace globs in pnpm-workspace.yaml are supported.
const manifestPath = /^(?:(?:apps|packages)\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)?package\.json$/;
const sections = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

function readLocal(path) {
  // Do not follow a workspace symlink or junction to a different file.
  if (path !== 0 && relative(path, realpathSync(path))) throw new Error('Unexpected dependency file path');
  return readFileSync(path, 'utf8');
}

function lockedVersions(lock) {
  const block = /^packages:\n([\s\S]*?)^snapshots:/m.exec(lock.replaceAll('\r', ''))?.[1];
  if (!block) throw new Error('Unsupported pnpm lockfile');
  const versions = new Map();
  for (const line of block.split('\n')) {
    if (!/^ {2}\S/.test(line) || line.startsWith('  #')) continue;
    const match = /^ {2}('?)([^\s']+)@([0-9][\w.+-]*)\1:$/.exec(line);
    if (!match || !valid(match[3])) throw new Error('Unsupported pnpm package entry');
    const [, , name, version] = match;
    if (!versions.has(name)) versions.set(name, new Set());
    versions.get(name).add(version);
  }
  return versions;
}

function semverRange(value) {
  if (typeof value !== 'string' || value.split('||').some(part => !part.trim())) return null;
  return validRange(value);
}

function directRanges(manifest, name) {
  if (!manifest || typeof manifest !== 'object') return null;
  const ranges = [];
  for (const section of sections) {
    const deps = manifest[section];
    if (deps === undefined) continue;
    if (!deps || typeof deps !== 'object' || Array.isArray(deps)) return null;
    if (!Object.hasOwn(deps, name)) continue;
    const range = deps[name];
    if (!semverRange(range)) return null;
    ranges.push(range);
  }
  return ranges.length ? ranges : null;
}

export function audit(args, { exec = execFileSync, read = readLocal, report = console } = {}) {
  const opts = { encoding: 'utf8', maxBuffer: 16000000 };
  const github = args.includes('--github');
  const input = JSON.parse(github
    ? exec('gh', ['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100'], opts)
    : read(0));
  if (!Array.isArray(input) || (github && !input.every(Array.isArray))) throw new Error('Expected an array of alerts');
  const alerts = github ? input.flat() : input;
  const source = args.includes('--main')
    ? path => exec('git', ['show', 'origin/main:' + path], opts)
    : read;
  const versions = lockedVersions(source(lockPath));
  const manifests = new Map();
  function declarations(path, name) {
    if (path === lockPath) return [];
    if (typeof path !== 'string' || !manifestPath.test(path)) return null;
    if (!manifests.has(path)) {
      try {
        manifests.set(path, JSON.parse(source(path)));
      } catch {
        manifests.set(path, null);
      }
    }
    return directRanges(manifests.get(path), name);
  }

  let active = 0, unknown = 0;

  for (const alert of alerts) {
    const pkg = alert?.dependency?.package;
    const path = alert?.dependency?.manifest_path;
    const range = alert?.security_vulnerability?.vulnerable_version_range;
    const advisory = typeof range === 'string' && range.split(',').every(part => part.trim())
      && semverRange(range.replaceAll(',', ' '));
    const locked = versions.get(pkg?.name);
    const declared = pkg?.ecosystem === 'npm' && locked && advisory && declarations(path, pkg.name);
    if (!declared || !Number.isSafeInteger(alert?.number) || alert.number < 1) {
      report.error('Unmatched', pkg?.name ?? '(unknown)');
      unknown++;
      continue;
    }
    const match = [...locked].find(v => satisfies(v, advisory))
      ?? declared.find(spec => intersects(spec, advisory));
    if (match) {
      report.log('#' + alert.number, pkg.name, match, range);
      active++;
    }
  }
  const summary = { checked: alerts.length, active, unknown };
  report.log(summary);
  return summary;
}

if (import.meta.main) {
  const { active, unknown } = audit(process.argv.slice(2));
  if (active || unknown) process.exitCode = 1;
}
