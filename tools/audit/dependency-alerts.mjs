// Compare exported GitHub alerts with exact installed versions. Never dismiss
// alerts or infer that a different branch has been deployed.
import { readFileSync } from 'node:fs';
import { satisfies, validRange } from 'semver';
import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2);
const alerts = args.includes('--github')
  ? JSON.parse(
      execFileSync(
        'gh',
        ['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100'],
        { encoding: 'utf8', maxBuffer: 16000000 },
      ),
    ).flat()
  : JSON.parse(readFileSync(0, 'utf8'));
const lock = args.includes('--main')
  ? execFileSync('git', ['show', 'origin/main:pnpm-lock.yaml'], { encoding: 'utf8' })
  : readFileSync('pnpm-lock.yaml', 'utf8');
const versions = new Map();
for (const [, name, version] of lock
  .replaceAll('\r', '')
  .split('\npackages:\n')[1]
  .split('\nsnapshots:')[0]
  .matchAll(/^ {2}'?([^\s']+)@([0-9][\w.+-]*)'?:$/gm)) {
  if (!versions.has(name)) versions.set(name, new Set());
  versions.get(name).add(version);
}
let active = 0,
  unknown = 0;
for (const a of alerts) {
  const dep = a.dependency.package.name,
    range = a.security_vulnerability.vulnerable_version_range;
  if (
    !versions.has(dep) ||
    !range ||
    !validRange(range.replaceAll(',', ' ')) ||
    a.dependency.package.ecosystem !== 'npm'
  ) {
    console.error('Unmatched', dep);
    unknown++;
    continue;
  }
  for (const v of versions.get(dep))
    if (satisfies(v, range.replaceAll(',', ' '))) {
      console.log('#' + a.number, dep, v, range);
      active++;
      break;
    }
}
console.log({ checked: alerts.length, active, unknown });
if (active || unknown) process.exitCode = 1;
