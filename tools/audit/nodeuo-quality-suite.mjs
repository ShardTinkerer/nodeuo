import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { pnpmProcess } from './subprocess.mjs';

const full = process.argv.includes('--full');
const selectedArg = process.argv.find((arg) => arg.startsWith('--category='));
const selected = selectedArg ? new Set(selectedArg.slice('--category='.length).split(',').filter(Boolean)) : null;
const cmd = (label, args, options = {}) => ({ label, ...pnpmProcess(args), ...options });
const node = (label, script, args = []) => ({ label, bin: process.execPath, args: [script, ...args] });
const serverTests = (label, files) => cmd(label, ['--filter', '@uo/server', 'test', '--', ...files]);

// Test the full packages in sequence. Running the network-heavy suites at
// the same time as browser builds makes loopback timeouts hard to interpret.
const packageTests = (name, workers) => cmd(name, [
  '--filter', '@uo/' + name,
  ...(workers ? ['exec', 'vitest', 'run', '--maxWorkers=' + workers, '--testTimeout=25000', '--hookTimeout=25000'] : ['test']),
]);

const categories = [
  ...(selected?.has('systems') ? [{
    id: 'systems', title: 'Workspace suites, script wiring and gameplay lifecycles',
    continueOnFailure: true,
    commands: [
      packageTests('server', 3),
      packageTests('client', 3),
      packageTests('control-panel'),
      packageTests('bridge', 1),
      packageTests('protocol', 2),
      packageTests('nodeuo-protocol', 2),
      packageTests('extractor'),
      node('strict registration and save on shutdown', 'tools/audit/server-startup-smoke.mjs'),
      node('script catalogue', 'tools/audit/script-studio-catalog.mjs'),
      node('script reference', 'tools/audit/scripting-reference.mjs', ['--check']),
      node('quest prerequisites', 'tools/audit/quest-chain-integrity.mjs'),
      ...(full ? [
        node('XML factories', 'tools/audit/xml-live-catalog.mjs', ['--require-full', '--probe-kinds']),
        node('content and spawners', 'tools/audit/createworld-integrity.mjs'),
        node('map and statics', 'tools/audit/map-facet-integrity.mjs'),
        node('art and animation references', 'tools/audit/asset-integrity.mjs'),
        cmd('client production build', ['--filter', '@uo/client', 'build']),
        node('real client movement and travel', 'tools/audit/client-server-browser-e2e.mjs', ['--travel']),
        node('character restart', 'tools/audit/characters-restart-e2e.mjs'),
        node('house and boat restart', 'tools/audit/multis-restart-e2e.mjs'),
        node('admin panel', 'tools/audit/admin-browser-e2e.mjs'),
        node('script editor', 'tools/audit/script-studio-browser.mjs'),
        node('director', 'tools/audit/admin-director-browser.mjs'),
        node('performance lab', 'tools/audit/performance-lab-browser.mjs'),
        node('isolated gameplay and recovery', 'tools/audit/gm-land.mjs', ['--hunt', '--watch', '--aurora']),
      ] : []),
    ],
  }] : []),
  // Explicit category to avoid starting extra Chromium sessions in existing
  // audit jobs. --full adds the two temporary-shard connection modes.
  ...(selected?.has('voyage') ? [{
    id: 'voyage', title: 'Seven Ports, Arcane Codex and Director',
    commands: [
      node('quest prerequisites', 'tools/audit/quest-chain-integrity.mjs'),
      node('scripting reference', 'tools/audit/scripting-reference.mjs', ['--check']),
      cmd('client logic', ['--filter','@uo/client','exec','vitest','run','voyage.test.js']),
      node('character profile migration', 'apps/client/scripts/smoke-profile-options.mjs'),
      cmd('server gameplay and persistence', ['--filter','@uo/server','exec','vitest','run','--maxWorkers=3',
        'civic-council.test.js','coastal-legacy.test.js','commission-board.test.js','port-news.test.js',
        'city-loyalty.test.js','harbour-families.test.js','vesper-watch.test.js','director.test.js',
        'arcane-schema-codex.test.js','house-ward-visibility.test.js','letters-and-plans.test.js',
        'spell-composer.test.js','spellcraft-knowledge.test.js','schema-scroll-market.test.js',
        'house-customization.test.js','house-customization-wire.test.js','quest-debugger.test.js',
        'script-studio.test.js','spell-schema-pedestal.test.js']),
      node('Folio, cinematic, compressed gump and replay', 'apps/client/scripts/smoke-voyage.mjs'),
      node('Arcane Codex and house plans', 'apps/client/scripts/smoke-arcane-book.mjs'),
      node('Director and landscape tools', 'tools/audit/admin-director-browser.mjs'),
      ...(full ? [
        node('XML spawns and object factories','tools/audit/xml-live-catalog.mjs',['--require-full','--probe-kinds']),
        node('world data integrity','tools/audit/createworld-integrity.mjs'),
        node('roster and delayed entry', 'apps/client/scripts/smoke-character-roster.mjs'),
        node('HUD margins and interaction', 'apps/client/scripts/smoke-hud.mjs'),
        cmd('client production build', ['--filter','@uo/client','run','build']),
        node('production assets', 'apps/client/scripts/smoke-dist.mjs'),
        node('standard sessions', 'tools/audit/client-server-browser-e2e.mjs', ['--travel']),
        node('negotiated sessions', 'tools/audit/client-server-browser-e2e.mjs', ['--wards','--travel']),
      ] : []),
    ],
  }] : []),
  {
    id: 'visual', title: 'Playwright visual regression',
    commands: [
      cmd('client production build', ['--filter', '@uo/client', 'build']),
      cmd('10 screenshot scenarios', ['--filter', '@uo/client', 'run', 'smoke:screenshot-parity']),
      node('browser login/runtime audit', 'apps/client/scripts/audit-browser-runtime.mjs', full ? ['--full'] : []),
    ],
  },
  {
    id: 'movement', title: 'Movement and resynchronization soak',
    commands: [
      node('client prediction soak', 'apps/client/scripts/audit-movement-soak.mjs', full ? ['--full'] : []),
      serverTests('server movement/collision/resync', [
        'movement-resolve.test.js', 'resync.test.js', 'speech-movement-regressions.test.js', 'walk-events.test.js',
      ]),
      cmd('client pathfinder/camera checks', ['--filter', '@uo/client', 'run', 'smoke:pathfinder']),
    ],
  },
  {
    id: 'protocol', title: 'NodeUO / ServUO protocol differential',
    commands: [
      node('ServUO registration differential', 'tools/audit/protocol-differential.mjs'),
      cmd('protocol packet corpus', ['--filter', '@uo/protocol', 'test']),
      cmd('client outgoing packets', ['--filter', '@uo/client', 'run', 'smoke:outgoing']),
      cmd('client ServUO samples', ['--filter', '@uo/client', 'run', 'smoke:servuo-samples']),
      serverTests('extension compatibility boundary', ['nodeuo-compatibility.test.js', 'client-version.test.js', 'login-flow.test.js']),
    ],
  },
  {
    id: 'assets', title: 'Body, corpse, item and gump asset integrity',
    commands: [
      node('cross-catalog asset integrity', 'tools/audit/asset-integrity.mjs'),
      cmd('body coverage', ['--filter', '@uo/client', 'run', 'smoke:body-coverage']),
      cmd('mobile animation matrix', ['--filter', '@uo/client', 'run', 'smoke:anim']),
      cmd('static animation matrix', ['--filter', '@uo/client', 'run', 'smoke:static-anim']),
      serverTests('monster registry and animation catalog', ['monster-registry-normalization.test.js', 'animation-catalog.test.js']),
    ],
  },
  {
    id: 'combat', title: 'Combat, death, corpse and resurrection lifecycle',
    commands: [
      serverTests('combat/death lifecycle', [
        'combat-formulas.test.js', 'combat-formulas-debuffs.test.js', 'combat-health-broadcast.test.js',
        'attack-limiter.test.js', 'aggression.test.js', 'corpse-ghost.test.js', 'corpse-onunequip.test.js',
        'corpse-decay-broadcast.test.js', 'paragon-loot.test.js', 'resurrect-broadcast.test.js',
      ]),
      cmd('client damage/effect timing', ['--filter', '@uo/client', 'run', 'smoke:world-text-damage']),
    ],
  },
  {
    id: 'inventory', title: 'Inventory and drag/drop transactions',
    commands: [
      serverTests('inventory/container/trade lifecycle', [
        'containers.test.js', 'pickup.test.js', 'auto-stack.test.js', 'worn-backpack-drop.test.js',
        'trade-acl.test.js', 'trade-display.test.js', 'trade-drop.test.js', 'weight.test.js',
      ]),
      cmd('client UI drag/drop', ['--filter', '@uo/client', 'run', 'smoke:ui-drag-drop']),
      cmd('paperdoll interaction', ['--filter', '@uo/client', 'run', 'smoke:paperdoll']),
    ],
  },
  {
    id: 'gumps', title: 'Gump catalogue layout and interaction',
    commands: [
      cmd('startup UI imports', ['--filter', '@uo/client', 'run', 'smoke:startup-ui']),
      cmd('server gump parser/layout', ['--filter', '@uo/client', 'run', 'smoke:gump-layout']),
      cmd('gump protocol smoke', ['--filter', '@uo/client', 'run', 'smoke:gump']),
      cmd('UI parity', ['--filter', '@uo/client', 'run', 'smoke:ui-parity']),
      serverTests('packed and scripted gumps', ['gump-packed.test.js', 'paperdoll-body.test.js']),
    ],
  },
  {
    id: 'ai', title: 'AI, pathing and spawner behavior',
    commands: [
      serverTests('AI and spawner matrix', [
        'ai-step.test.js', 'ai-graphs.test.js', 'mage-ai.test.js', 'healer-ai.test.js',
        'vendor-ai.test.js', 'templates-ai.test.js', 'spawner.test.js', 'xml-spawner.test.js',
        'random-encounters.test.js', 'pathfind.test.js', 'path-follower.test.js',
      ]),
    ],
  },
  {
    id: 'createworld', title: 'CreateWorld content integrity',
    commands: [
      node('CreateWorld catalogue audit', 'tools/audit/createworld-integrity.mjs'),
      serverTests('CreateWorld runtime stages', ['createworld-spawners.test.js', 'world-authoring.test.js', 'telgen-visibility.test.js']),
    ],
  },
  {
    id: 'performance', title: 'Renderer, memory and cache budgets',
    commands: [
      cmd('client performance budgets', ['--filter', '@uo/client', 'run', 'smoke:perf-budgets']),
      cmd('client runtime performance', ['--filter', '@uo/client', 'run', 'smoke:client-perf']),
      cmd('asset cache lifecycle', ['--filter', '@uo/client', 'run', 'smoke:asset-cache']),
      cmd('sprite pool lifecycle', ['--filter', '@uo/client', 'run', 'smoke:sprite-pool']),
      serverTests('server operational budgets', ['operational-diagnostics.test.js']),
    ],
  },
  {
    id: 'maps', title: 'Six-facet map, statics and radar integrity',
    commands: [
      node('map/static binary audit', 'tools/audit/map-facet-integrity.mjs'),
      cmd('map coordinate/static sample', ['--filter', '@uo/client', 'run', 'smoke:map-coordinate']),
      cmd('live map texture invalidation', ['--filter', '@uo/client', 'run', 'smoke:map-texture-dirty']),
      cmd('camera pan invariants', ['--filter', '@uo/client', 'run', 'smoke:camera-pan']),
    ],
  },
  {
    id: 'persistence', title: 'Save/restart durable-state roundtrip',
    commands: [
      serverTests('persistence/restart matrix', [
        'persistence.test.js', 'save-dir.test.js', 'stable-expiration.test.js',
        'boats.test.js', 'house-customization.test.js', 'house-transfer.test.js', 'house-tools.test.js',
      ]),
    ],
  },
];

function run(command) {
  return new Promise((resolveRun) => {
    const startedAt = Date.now();
    const child = spawn(command.bin, command.args, {
      cwd: resolve('.'),
      stdio: 'inherit',
      env: { ...process.env, NODEUO_AUDIT_FULL: full ? '1' : '0' },
    });
    child.once('error', (error) => resolveRun({ ok: false, error: String(error), ms: Date.now() - startedAt }));
    child.once('exit', (code, signal) => resolveRun({
      ok: code === 0, code, signal, ms: Date.now() - startedAt,
    }));
  });
}

const report = { version: 1, mode: full ? 'full' : 'quick', startedAt: new Date().toISOString(), categories: [] };
let failed = false;
for (const category of categories) {
  if (selected && !selected.has(category.id)) continue;
  console.log(`\n=== [${category.id}] ${category.title} ===`);
  const categoryResult = { id: category.id, title: category.title, commands: [], ok: true };
  for (const command of category.commands) {
    console.log(`\n--- ${command.label} ---`);
    const result = await run(command);
    categoryResult.commands.push({ label: command.label, ...result });
    if (!result.ok) {
      categoryResult.ok = false;
      failed = true;
      if (!category.continueOnFailure) break;
    }
  }
  report.categories.push(categoryResult);
}
report.finishedAt = new Date().toISOString();
report.ok = !failed;
mkdirSync(resolve('artifacts'), { recursive: true });
const reportPath = selected?.size === 1 && selected.has('systems')
  ? 'artifacts/nodeuo-systems-audit.json' : 'artifacts/nodeuo-quality-audit.json';
writeFileSync(resolve(reportPath), JSON.stringify(report, null, 2));
console.log(`\n[audit:quality] ${report.ok ? 'OK' : 'FAILED'} categories=${report.categories.length} report=${reportPath}`);
process.exitCode = report.ok ? 0 : 1;
