import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { audit } from './dependency-alerts.mjs';

const lock = [
  'packages:',
  '  happy-dom@21.0.4:',
  "  '@scope/pkg@1.2.3':",
  "  '@scope/pkg@2.1.0':",
  'snapshots:',
  '  happy-dom@20.0.0:',
].join('\r\n');
const manifest = { devDependencies: { 'happy-dom': '^21.0.4' } };
const report = { log() {}, error() {} };
function alert(path = 'pnpm-lock.yaml', range = '<= 21.0.3', name = 'happy-dom') {
  return {
    number: 42,
    dependency: { package: { name, ecosystem: 'npm' }, manifest_path: path },
    security_vulnerability: { vulnerable_version_range: range },
  };
}

function check(alerts, files = { 'package.json': manifest }) {
  const reads = [];
  const summary = audit([], {
    report,
    read(path) {
      reads.push(path);
      if (path === 0) return JSON.stringify(alerts);
      if (path === 'pnpm-lock.yaml') return lock;
      return JSON.stringify(files[path]);
    },
  });
  return { reads, summary };
}

test('lock alerts check all exact versions and count one hit per alert', () => {
  const { summary, reads } = check([
    alert(),
    alert('pnpm-lock.yaml', '>= 2, < 2.2.0', '@scope/pkg'),
    alert('pnpm-lock.yaml', '>= 1.0.0', '@scope/pkg'),
  ]);
  assert.deepEqual(summary, { checked: 3, active: 2, unknown: 0 });
  assert.deepEqual(reads, [0, 'pnpm-lock.yaml']);
});

test('direct ranges can overlap an advisory even when the pinned version is safe', () => {
  const { summary, reads } = check([
    alert('package.json'),
    alert('package.json', '>= 21.0.5, <= 21.0.6'),
    alert('pnpm-lock.yaml', '>= 21.0.5, <= 21.0.6'),
  ]);
  assert.deepEqual(summary, { checked: 3, active: 1, unknown: 0 });
  assert.deepEqual(reads, [0, 'pnpm-lock.yaml', 'package.json']);
});

test('workspace manifests check direct dependencies and still catch a vulnerable lock', () => {
  const { summary } = check([
    alert('apps/server/package.json', '< 1.3.0', '@scope/pkg'),
    alert('packages/tools/package.json', '>= 20, < 21'),
    alert('apps/server/package.json'),
  ], {
    'apps/server/package.json': { dependencies: { '@scope/pkg': '^2.0.0' } },
    'packages/tools/package.json': {
      peerDependencies: { 'happy-dom': '^21.0.4' },
      optionalDependencies: { 'happy-dom': '^20 || ^21' },
    },
  });
  assert.deepEqual(summary, { checked: 3, active: 2, unknown: 1 });
});

test('missing files, unsupported ranges, malformed rows and unmatched packages stay unknown', () => {
  const unsupported = alert();
  unsupported.dependency.package.ecosystem = 'pip';
  const alerts = [
    null, {}, { ...alert(), number: null }, unsupported, alert('package.json'), alert('apps/missing/package.json'),
    alert('pnpm-lock.yaml', 'broken'), alert('pnpm-lock.yaml', ' '), alert('pnpm-lock.yaml', 123),
    alert('pnpm-lock.yaml', '< 1 || '), alert('pnpm-lock.yaml', '< 1,'),
    alert('pnpm-lock.yaml', '< 1', 'missing'),
  ];
  const { summary } = check(alerts, { 'package.json': { dependencies: { 'happy-dom': 'workspace:*' } } });
  assert.deepEqual(summary, { checked: alerts.length, active: 0, unknown: alerts.length });
});

test('untrusted paths cannot select arbitrary files or Git revisions', () => {
  const alerts = [
    '../package.json', 'apps/../package.json', 'apps/..\\outside/package.json', '/package.json',
    'C:/package.json', 'apps/a/../../package.json', 'HEAD:package.json', 'package-lock.json',
    'node_modules/example/package.json', null,
  ].map(path => alert(path));
  const { summary, reads } = check(alerts);
  assert.deepEqual(summary, { checked: alerts.length, active: 0, unknown: alerts.length });
  assert.deepEqual(reads, [0, 'pnpm-lock.yaml']);
});

test('paginated GitHub mode reads both files from origin/main without using the working tree', () => {
  const calls = [];
  const summary = audit(['--github', '--main'], {
    report,
    read: () => assert.fail('Unexpected local read'),
    exec(command, args) {
      calls.push([command, ...args]);
      if (command === 'gh') return JSON.stringify([[alert()], [alert('package.json')]]);
      if (args[1] === 'origin/main:pnpm-lock.yaml') return lock;
      return JSON.stringify({ devDependencies: { 'happy-dom': '^21.0.0' } });
    },
  });
  assert.deepEqual(summary, { checked: 2, active: 1, unknown: 0 });
  assert.deepEqual(calls, [
    ['gh', 'api', '--paginate', '--slurp', 'repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100'],
    ['git', 'show', 'origin/main:pnpm-lock.yaml'],
    ['git', 'show', 'origin/main:package.json'],
  ]);
});

test('broken lock and unsupported input cannot pass as a clean audit', () => {
  assert.throws(() => check({}), /array of alerts/);
  assert.throws(() => audit([], { read: path => path === 0 ? '[]' : 'unsupported' }), /lockfile/);
  assert.throws(() => audit(['--github'], { exec: () => '[{}]' }), /array of alerts/);
});

test('stdin CLI returns zero for a clean input and one for active or unclassified alerts', () => {
  for (const [input, status] of [[[], 0], [[alert('pnpm-lock.yaml', '*')], 1], [[null], 1]]) {
    const run = spawnSync(process.execPath, ['tools/audit/dependency-alerts.mjs'], {
      cwd: new URL('../../', import.meta.url), input: JSON.stringify(input), encoding: 'utf8',
    });
    assert.equal(run.status, status, run.stderr);
    assert.match(run.stdout, /checked:/);
  }
});
