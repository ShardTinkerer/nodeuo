// Build the editor reference without starting the shard or importing any
// server / content modules. Regenerate with node tools/audit/scripting-reference.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = 'apps/server/src/';
const scripts = 'apps/scripts/src/';
const output = path.join(root, server, 'scripting-reference.json');
const { parse } = createRequire(path.join(root, 'apps/server/package.json'))('acorn');
const callable = (node) => /^(?:ArrowFunctionExpression|FunctionDeclaration|FunctionExpression)$/.test(node.type);
const key = (node) => node?.name ?? node?.value;
const nameOf = (node) => node?.type === 'MemberExpression'
  ? nameOf(node.object) + '.' + key(node.property) : key(node);
const ref = (scope, node, origin = node) => ({ scope, node, origin });
function parameter(scope, node) {
  // Keep destructured names and safe defaults, discard inline implementation
  // comments and environment-dependent fallback expressions.
  let value = scope.source.slice(node.start, node.end);
  if (value.includes('process.env')) {
    const keys = node.left?.properties?.map((p) => key(p.key)).filter(Boolean);
    return keys?.length ? '{ ' + keys.join(', ') + ' } = {}' : (node.left?.name ?? 'options');
  }
  for (const comment of scope.comments.filter((c) => c.start > node.start && c.end < node.end).reverse()) {
    value = value.slice(0, comment.start - node.start) + value.slice(comment.end - node.start);
  }
  return value.replace(/\s+/g, ' ').trim();
}

function modulePath(scope, specifier) {
  if (specifier === '@uo/protocol') return 'packages/protocol/src/index.js';
  if (specifier === '@uo/nodeuo-protocol') return 'packages/nodeuo-protocol/src/index.js';
  if (!specifier.startsWith('.')) return null;
  const file = path.posix.join(path.posix.dirname(scope.file), specifier);
  return file.endsWith('.js') ? file : null;
}

function bindDeclarations(scope, statements) {
  for (const statement of statements) {
    const node = statement.declaration ?? statement;
    const exported = statement.type === 'ExportNamedDeclaration';
    const bind = (name, value) => {
      if (!name || !value) return;
      const item = ref(scope, value, statement);
      scope.bindings.set(name, item);
      if (exported) scope.exports.set(name, item);
    };
    if (node.type === 'VariableDeclaration') {
      for (const decl of node.declarations) {
        bind(decl.id.name, decl.init);
        if (decl.id.type === 'ObjectPattern') {
          for (const prop of decl.id.properties) {
            // A factory may keep its event handlers private and spread only
            // the remaining methods into the Script Studio namespace.
            if (prop.type === 'RestElement' && decl.init && !decl.id.properties.some(p => p.computed)) {
              bind(prop.argument.name, {
                type: 'ObjectRest', object: decl.init,
                exclude: decl.id.properties.filter(p => p !== prop).map(p => key(p.key)),
              });
            }
            if (prop.value?.name) bind(prop.value.name, {
              type: 'MemberExpression', object: decl.init, property: prop.key,
            });
          }
        }
      }
    } else if (node.type === 'ClassDeclaration' || node.type === 'FunctionDeclaration') {
      bind(node.id?.name, node);
    }
    if (statement.type === 'ImportDeclaration' || (exported && statement.specifiers)) {
      for (const spec of statement.specifiers) {
        const name = key(spec.local);
        const item = statement.source ? ref(scope, {
          type: 'Imported', file: modulePath(scope, statement.source.value),
          name: spec.type === 'ImportNamespaceSpecifier' ? '*' : key(spec.imported) ?? (exported ? name : 'default'),
        }, statement) : ref(scope, spec.local, statement);
        if (exported) scope.exports.set(key(spec.exported), item);
        else scope.bindings.set(name, item);
      }
    }
    if (statement.type === 'ExportDefaultDeclaration') scope.exports.set('default', ref(scope, node, statement));
    if (statement.type === 'ExpressionStatement' && statement.expression.type === 'AssignmentExpression') {
      const { left, right } = statement.expression;
      if (left.type === 'Identifier' && !scope.bindings.has(left.name)) bind(left.name, right);
      if (left.type === 'MemberExpression' && left.object.type === 'Identifier') {
        const assignments = scope.assignments.get(left.object.name) ?? new Map();
        assignments.set(key(left.property), ref(scope, right, statement));
        scope.assignments.set(left.object.name, assignments);
      }
    }
  }
  return scope;
}

function localScope(item, args = []) {
  const { scope, node } = item;
  const inner = { ...scope, bindings: new Map(scope.bindings), assignments: new Map() };
  for (const [i, param] of node.params.entries()) {
    const name = param.name ?? param.left?.name;
    if (name && args[i]) inner.bindings.set(name, args[i]);
  }
  return bindDeclarations(inner, node.body.type === 'BlockStatement' ? node.body.body : []);
}

// Resolve only public, statically described structures. Native packages,
// runtime config, arrays, maps and world records remain opaque data.
function reader() {
  const modules = new Map();
  function read(file) {
    if (modules.has(file)) return modules.get(file);
    const source = readFileSync(path.join(root, file), 'utf8');
    const comments = [];
    const ast = parse(source, {
      ecmaVersion: 'latest', sourceType: 'module', locations: true, onComment: comments,
    });
    const scope = {
      file, source, ast, comments, bindings: new Map(), exports: new Map(), assignments: new Map(),
    };
    modules.set(file, scope);
    bindDeclarations(scope, ast.body);
    for (const node of ast.body) {
      if (node.type !== 'ExportAllDeclaration') continue;
      const dependency = modulePath(scope, node.source.value);
      if (!dependency) continue;
      for (const [name, value] of read(dependency).exports) {
        if (name !== 'default' && !scope.exports.has(name)) scope.exports.set(name, value);
      }
    }
    return scope;
  }

  function resultOf(item, args) {
    const inner = localScope(item, args);
    const body = item.node.body;
    const result = body.type === 'BlockStatement'
      ? body.body.findLast((s) => s.type === 'ReturnStatement')?.argument : body;
    return result && ref(inner, result, item.origin);
  }

  function resolve(item, depth = 0) {
    if (!item || depth > 16) return item;
    const { scope, node } = item;
    const next = (other) => resolve(other, depth + 1);
    let value;
    switch (node.type) {
      case 'Imported':
        if (node.file && node.name !== '*') value = read(node.file).exports.get(node.name);
        break;
      case 'Identifier':
        value = scope.bindings.get(node.name);
        if (value) {
          const resolved = next(value);
          const additions = scope.assignments.get(node.name);
          return additions ? { ...resolved, additions } : resolved;
        }
        break;
      case 'MemberExpression':
        value = members(next(ref(scope, node.object)), depth + 1).get(key(node.property));
        break;
      case 'AwaitExpression':
        value = ref(scope, node.argument, item.origin);
        break;
      case 'LogicalExpression':
      case 'ConditionalExpression':
        value = ref(scope, node.left ?? node.consequent, item.origin);
        break;
      case 'CallExpression': {
        const name = nameOf(node.callee);
        if (name === 'Object.freeze' || name === 'Object.seal') value = ref(scope, node.arguments[0], item.origin);
        else if (/(?:^|\.)(?:create|build|start|wrap|installVerificationSuite|loadScripts)/.test(name ?? '')) {
          const factory = next(ref(scope, node.callee));
          if (factory && callable(factory.node)) {
            value = resultOf(factory, node.arguments.map((n) => ref(scope, n)));
          }
        }
        break;
      }
      case 'NewExpression': {
        const ctor = next(ref(scope, node.callee));
        if (ctor?.node.type === 'ClassDeclaration') return { ...ctor, instance: true };
        break;
      }
    }
    return value ? next(value) : item;
  }

  function members(item, depth = 0) {
    const out = new Map();
    if (!item || depth > 16) return out;
    const { scope, node } = item;
    const merge = (rows) => { for (const [k, v] of rows) out.set(k, v); };
    const extend = (expr) => merge(members(resolve(ref(scope, expr), depth + 1), depth + 1));
    if (node.type === 'Imported' && node.file && node.name === '*') merge(read(node.file).exports);
    if (node.type === 'ObjectRest') {
      extend(node.object);
      for (const field of node.exclude) out.delete(field);
    }
    if (node.type === 'ObjectExpression') {
      for (const prop of node.properties) {
        if (prop.type === 'SpreadElement') extend(prop.argument);
        else if (!prop.computed) out.set(key(prop.key), ref(scope, prop.value, prop));
      }
    }
    if (node.type === 'ClassDeclaration') {
      if (node.superClass) extend(node.superClass);
      for (const method of node.body.body) {
        if (method.kind === 'constructor') {
          for (const stmt of method.value.body.body) {
            const expr = stmt.expression;
            if (expr?.type !== 'AssignmentExpression' || expr.left.object?.type !== 'ThisExpression') continue;
            out.set(key(expr.left.property), ref(scope, expr.right, stmt));
          }
        } else if (method.value && !method.computed && !method.static && method.key.type !== 'PrivateIdentifier') {
          out.set(key(method.key), ref(scope, method.value, method));
        }
      }
    }
    if (item.additions) merge(item.additions);
    return out;
  }

  return { read, resolve, members, resultOf };
}

function publicComment({ scope, origin }) {
  // Adjacent JSDoc only. Avoid copying code samples, commented-out source or
  // implementation notes into a completion tooltip.
  const comment = scope.comments.findLast((c) => c.end <= origin.start);
  if (comment?.type !== 'Block' || !comment.value.startsWith('*')
      || scope.source.slice(comment.end, origin.start).trim()) return '';
  const description = comment.value.replace(/^\s*\*+\s?/gm, '').split(/(?:^|\s)@(?:param|return|type|example|throws)/)[0]
    .replace(/\s+/g, ' ').trim().replace(/^BUGFIX #\d+\s*—\s*/, '').split(/(?<=\.)\s/)[0];
  return description.length >= 12 && description.length <= 260 && !description.includes('=>')
    && !description.startsWith('@') ? description : '';
}

function words(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
}

function describe(full, item, kind) {
  const name = full.split('.').at(-1);
  const domain = full.split('.').slice(1, -1).map(words).join(' / ') || 'script API';
  const fallback = kind === 'namespace' ? 'Public members of ' + words(name) + '.'
    : kind === 'class' ? 'Instance methods and properties of ' + name + '.'
      : kind === 'iterator' ? 'Iterate over ' + words(name) + ' (' + domain + ').'
        : kind === 'function' ? words(name).replace(/^./, (c) => c.toUpperCase()) + ' (' + domain + ').'
          : 'Read ' + words(name) + ' (' + domain + ').';
  return docs[full]?.[0] || (/^api\.(?:game|query)\./.test(full) && gameDocs[name])
    || publicComment(item) || fallback;
}

function example(full, item, kind) {
  if (docs[full]?.[1]) return docs[full][1];
  if (full.startsWith('api.ctx.') || full.startsWith('api.scriptAudit.')) return '';
  if (!['function', 'iterator', 'class'].includes(kind)) return '';
  const args = item.node.params?.filter((p) => p.type !== 'AssignmentPattern')
    .map((p) => p.name ?? (p.type === 'RestElement' ? '...' + p.argument.name : 'options')) ?? [];
  const call = full.replace('api.game.refs.ItemRef.', 'api.game.itemRef(item)?.')
    .replace('api.game.refs.MobileRef.', 'api.game.mobileRef(mobile)?.')
    .replace('api.game.refs.EntityRef.', 'api.game.ref(entity)?.');
  if (kind === 'class') return '';
  const invocation = call + '(' + args.join(', ') + ')';
  return kind === 'iterator' ? 'for (const row of ' + invocation + ') { api.log(row.serial ?? row); }'
    : (item.node.async ? 'await ' : '') + invocation + ';';
}

function entry(full, item, kind, aliasOf) {
  const { scope, node, origin } = item;
  const segments = full.split('.');
  const group = segments[1] === 'systems' && segments.length >= 4 ? segments.slice(0, 3).join('.')
    : segments.length > 2 ? segments.slice(0, 2).join('.') : 'api';
  const fn = kind === 'class' ? node.body.body.find((m) => m.kind === 'constructor')?.value : node;
  const params = ['class', 'function', 'iterator'].includes(kind)
    ? '(' + (fn?.params ?? []).map((p) => parameter(scope, p)).join(', ') + ')' : '';
  return {
    path: full, signature: full + params,
    description: aliasOf ? 'Alias of ' + aliasOf + '. See its public members there.' : describe(full, item, kind),
    example: example(full, item, kind),
    group, source: scope.file, line: origin.loc.start.line, kind,
    ...(aliasOf ? { aliasOf } : {}),
  };
}

// Capabilities provided during script activation rather than in main.js.
// Restrict scanning to shipped sources. Never inspect a user's scripts.
const providers = [
  'gumps/server-gumps.js', 'data.js', 'systems/servuo-p2-admin-parity.js',
  'systems/servuo-p1-services.js', 'systems/servuo-p1-multis.js',
  'spells/servuo-p1-spell-parity.js', 'commands/housing/placemulti.js', 'quests/chain-loader.js',
  'npcs/ai/aggressive.js', 'npcs/vendors/banker.js', 'npcs/vendors/vendor.js',
  'skills/wpn.js', 'quests/_quest-content.js', 'spawns/regional-npcs.js',
];

function visitAssignments(scope, node, emit) {
  if (!node?.type || node.type === 'ReturnStatement' || node.type === 'CallExpression') return;
  if (node.type === 'AssignmentExpression' && node.operator === '=') {
    const name = nameOf(node.left);
    if (/^api\.[a-zA-Z]\w*(?:\.[a-zA-Z]\w*){0,2}$/.test(name)
        && !['LogicalExpression', 'Literal'].includes(node.right.type)) {
      emit(name, ref(scope, node.right, node));
    }
    return;
  }
  if (node.type === 'BlockStatement') {
    scope = bindDeclarations({ ...scope, bindings: new Map(scope.bindings), assignments: new Map() }, node.body);
  }
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const element of child) visitAssignments(scope, element, emit);
    } else if (child?.type) visitAssignments(scope, child, emit);
  }
}

export function buildScriptingReference() {
  const { read, resolve, members, resultOf } = reader();
  const main = read(server + 'main.js');
  const runtime = read(server + 'scripts.js');
  const site = main.bindings.get('scriptRuntime').node.argument;
  if (site.callee.name !== 'loadScripts') throw new Error('Review the ScriptAPI binding in main.js');
  const api = members(ref(main, site.arguments[1]));
  const entries = new Map();
  const canonical = new Map();
  function add(full, ref, trail = new Set()) {
    const item = resolve(ref);
    const { node, origin } = item;
    if (trail.has(node)) return;
    if (full.startsWith('api.ctx.') && canonical.has(node)) {
      entries.set(full, entry(full, item, 'alias', canonical.get(node)));
      return;
    }
    const children = members(item);
    const kind = origin.kind === 'get' || origin.kind === 'set' ? 'property'
      : callable(node) ? (node.generator ? 'iterator' : 'function')
        : node.type === 'ClassDeclaration' && !item.instance ? 'class'
          : children.size || node.type === 'ObjectExpression' ? 'namespace' : 'property';
    entries.set(full, entry(full, item, kind));
    if (kind === 'namespace' && !canonical.has(node) && !full.startsWith('api.ctx.')) canonical.set(node, full);
    const nested = new Set(trail).add(node);
    for (const [name, child] of children) {
      if (!name || !/^[a-zA-Z$][\w$]*$/.test(name) || name === 'default') continue;
      add(full + '.' + name, child, nested);
    }
  }

  for (const [name, item] of api) if (name !== 'ctx') add('api.' + name, item);
  add('api.ctx', api.get('ctx'));
  const scopedLog = localScope(runtime.bindings.get('createScopedScriptApi')).bindings.get('scopedLog');
  add('api.log', scopedLog);
  const provider = main.ast.body.find((s) => nameOf(s.expression?.callee) === 'properties.setProvider');
  if (provider) add('api.ctx.propertyProvider', ref(main, provider.expression.arguments[1]));
  for (const [name, factory] of [['lifecycle', 'createScriptLifecycle'], ['scriptAudit', 'createScriptAudit']]) {
    add('api.' + name, resultOf(runtime.bindings.get(factory)));
  }
  const targeting = read(server + 'world/targeting.js').bindings.get('extendTargeting');
  for (const [name, value] of localScope(targeting).assignments.get('targeting')) add('api.targeting.' + name, value);
  for (const filename of providers) {
    const scope = read(scripts + filename);
    visitAssignments(scope, scope.ast, add);
  }
  const rows = [...entries.values()].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const counts = new Map();
  for (const row of rows) {
    counts.set(row.group, (counts.get(row.group) ?? 0) + 1);
    const owner = row.path.slice(0, row.path.lastIndexOf('.'));
    if (entries.get(owner)?.kind === 'class' && row.example.includes(owner + '.')) {
      const variable = owner.split('.').at(-1).replace(/^./, c => c.toLowerCase());
      row.example = row.example.replace(owner + '.', variable + '.');
    }
  }
  const groups = [...counts].map(([name, count]) => ({ name, count }));
  return { version: 1, groups, entries: rows };
}

// Explanations for conventions which cannot be inferred from a parameter
// list alone. All signatures and line numbers still come from the AST.
const docs = {
  'api.protocol.mobileStatus': [
    'Build the classic 0x11 packet. Supply serial, name, hp and hpMax. Use version 0 for other players. The default version 5 is for the owner and adds sex, str, dex, int, stam, stamMax, mana, manaMax, gold, ar, weight, weightMax, race, statCap, followers, followersMax, fireResist, coldResist, poisonResist, energyResist, luck, dmgMin, dmgMax and tithingPoints. Only set canRename when permitted.',
    'api.protocol.mobileStatus({ serial: mobile.serial, name: mobile.name, hp: mobile.hp, hpMax: mobile.hpMax, version: 0 });',
  ],
  'api.log': ['Write a script log entry. Additional arguments are converted to strings.', "api.log('Players online', api.game.onlineCount());"],
  'api.lifecycle': ['Each script has its own lifecycle. Resources registered here are released on reload and shutdown.'],
  'api.lifecycle.onDispose': ['Register a cleanup callback. Call the returned function to release it early. Cleanup runs once in reverse registration order.', 'api.lifecycle.onDispose(() => cache.clear());'],
  'api.lifecycle.command': ['Register a guarded command owned by this script. A rejected registration returns null.', "api.lifecycle.command({ name: 'online', run: () => api.log(api.game.onlineCount()) });"],
  'api.lifecycle.commands': ['Register several commands and return the accepted specifications.'],
  'api.lifecycle.event': ['Listen to a world event or provide an explicit bus as the first argument. Returns an unsubscribe function.', "const off = api.lifecycle.event('scripts:reloaded', () => api.log('Ready'));"],
  'api.lifecycle.guard': ['Wrap callbacks with lifecycle limits, error accounting and the pause gate.', "const guarded = api.lifecycle.guard('quest-turn-in', onTurnIn);"],
  'api.lifecycle.setTimeout': ['Run once after a delay in milliseconds. Returns a timer handle.', "const timer = api.lifecycle.setTimeout(() => api.log('Ready'), 1000);"],
  'api.lifecycle.setInterval': ['Run repeatedly at an interval in milliseconds until cancelled or unloaded.', 'const timer = api.lifecycle.setInterval(() => api.log(api.game.onlineCount()), 60000);'],
  'api.lifecycle.setImmediate': ['Schedule a single callback for the next turn of the scheduler.', 'api.lifecycle.setImmediate(() => api.log(api.game.onlineCount()));'],
  'api.lifecycle.cancelTimer': ['Cancel a timeout, interval or immediate owned by this script. Returns false if it has expired or belongs to another script.', 'api.lifecycle.cancelTimer(timer);'],
  'api.lifecycle.pause': ['Suspend guarded callbacks for a duration in milliseconds, or until resumed if no duration is supplied.'],
  'api.lifecycle.resume': ['Resume guarded callbacks and reset open circuit breakers.'],
  'api.lifecycle.resetStats': ['Clear callback statistics and reset the per-second execution window.'],
  'api.lifecycle.stats': ['Inspect live resource counts, callback timing, errors, pause state and limits.', 'api.log(api.lifecycle.stats().total);'],
  'api.lifecycle.dispose': ['Release all resources owned by this script. Normally called automatically by the runtime.'],
  'api.events.on': ['Subscribe directly to the shared world event bus. Prefer api.lifecycle.event for automatic cleanup.'],
  'api.events.off': ['Remove a listener by event name and the exact callback reference used for registration.'],
  'api.events.emit': ['Dispatch a payload to listeners on the shared world event bus.', "api.events.emit('quest:ready', { serial: mobile.serial });"],
  'api.commands.register': ['Register a command in the current script scope. The runtime removes accepted registrations on unload.'],
  'api.catalog.items.registerItem': ['Register an item definition for the lifetime of this script.'],
  'api.game': ['Access indexed world queries, live entity references, inventory and movement without passing a World instance.'],
  'api.game.clientsNear': ['Iterate over connected mobiles on the same map. Options accept range and self, the mobile to exclude.', 'for (const other of api.game.clientsNear(mobile, { range: 8, self: mobile })) { api.log(other.name); }'],
  'api.game.mobilesNear': ['Iterate over players and NPCs within a tile range on the same map.', 'const nearby = [...api.game.mobilesNear(mobile, { range: 4, self: mobile })];'],
  'api.game.itemsNear': ['Iterate over ground items in range, excluding items inside containers.', 'const ground = [...api.game.itemsNear(mobile, { range: 2 })];'],
  'api.game.itemRef': ['Resolve a live item by object or serial. Returns null when missing.', 'const bag = api.game.itemRef(item);'],
  'api.game.mobileRef': ['Resolve a live player or NPC by object or serial. Returns null when missing.', "api.game.mobileRef(mobile)?.sendSystemMessage('Welcome!');"],
  'api.game.ref': ['Return the appropriate live reference for an item or mobile serial, or null.'],
  'api.game.item.create': ['Create an item in the world. The parent may be a serial, an item or a live reference.', 'const coins = api.game.item.create({ itemId: 0x0EED, amount: 10, parent: pack });'],
  'api.game.item.move': ['Move an item and update its sector and parent indexes. A parent of null places it on the ground.', 'api.game.item.move(item, { parent: pack, x: 60, y: 60 });'],
  'api.game.item.destroy': ['Remove an existing item by object or serial. Returns false if already absent.'],
  'api.game.mobile.create': ['Create a mobile through the world factory.', "const npc = api.game.mobile.create({ name: 'Archivist', body: 0x190, x: 1495, y: 1629, z: 10, map: 1 });"],
  'api.game.mobile.move': ['Move a mobile, updating the sector index. For a visible relocation use teleport.'],
  'api.game.mobile.destroy': ['Remove an existing mobile by object or serial. Returns false if already absent.'],
  'api.game.inventory.findInPack': ['Return the first matching item in a backpack or any nested container.', 'const coins = api.game.inventory.findInPack(mobile, item => item.itemId === 0x0EED);'],
  'api.game.inventory.findBackpack': ['Find the item on the backpack equipment layer, or null.', 'const pack = api.game.inventory.findBackpack(mobile);'],
  'api.items.invalidateProps': ['Refresh the cached property list for current observers and return the number notified.'],
  'api.quests.register': ['Register a quest definition. Alias of api.quests.registerQuest.'],
  'api.quests.has': ['Check whether a quest id exists in the registry.'],
  'api.systems.spells.getSpell': ['Look up a registered spell definition by numeric id.', 'const spell = api.systems.spells.getSpell(1);'],
  'api.systems.astralArchive.view': ['Get the visible rooms, choices and current revision for a chapter or draft.', "const { run } = api.systems.astralArchive.view(actor, 'delve');"],
  'api.systems.astralArchive.change': ['Apply a server-validated action. Pass the viewed run or draft to detect an outdated response.', "api.systems.astralArchive.change(actor, 'delve', 'move', run.choices[0], run);"],
  'api.systems.livingWorld.forecast': ['Preview a merchant schedule for a stock level and hour without changing the shard.', 'const shift = api.systems.livingWorld.forecast(npc.serial, 20, 12);'],
  'api.systems.livingWorld.inspect': ['Read the active shift, next activity and current supply of a simulated merchant.', 'const shift = api.systems.livingWorld.inspect(npc.serial);'],
  'api.systems.livingWorld.overview': ['Read local stocks, news and pending shipments.', 'const { markets } = api.systems.livingWorld.overview();'],
  'api.systems.spells.castSpell': ['Run a cast through the standard spell checks and return the outcome. On rejection inspect result.reason.', 'const result = api.systems.spells.castSpell({ ...ctx, spellId, caster, target });'],
  'api.systems.spells.unregisterSpell': ['Remove a spell. Supply the original definition to preserve any newer replacement.'],
  'api.gumps.send': ['Send a gump and register its reply callback for this connection.', 'api.gumps.send(state, gump, reply => api.log(reply.buttonId));'],
  'api.targeting.request': ['Request a client target selection and deliver the reply to a callback.', 'api.targeting.request(state, picked => api.log(picked.serial));'],
  'api.nodeUO': ['Helpers for negotiated NodeUO features and message channels.'],
  'api.ctx': ['Server context shared with the engine. Prefer the narrower gameplay and lifecycle facades for content scripts.'],
};
for (const [short, long] of [['interval', 'setInterval'], ['timeout', 'setTimeout'], ['immediate', 'setImmediate']]) {
  const [description, snippet] = docs['api.lifecycle.' + long];
  docs['api.lifecycle.' + short] = [description, snippet.replace(long, short)];
}

const gameDocs = {
  clientsNear: 'Iterate over connected mobiles in range on the same map.',
  mobilesNear: 'Iterate over players and NPCs in range on the same map.',
  itemsNear: 'Iterate over ground items in range on the same map.',
  mobilesAt: 'Iterate over players and NPCs on the specified map tile.',
  itemsAt: 'Iterate over ground items on the specified map tile.',
  allItems: 'Iterate over all world items, optionally filtering with a predicate.',
  allMobiles: 'Iterate over all players and NPCs, optionally filtering with a predicate.',
  onlineMobiles: 'Iterate over mobiles with an attached client.',
  onlineCount: 'Count currently connected mobiles.',
  findOnline: 'Return the first connected mobile matching the predicate, or null.',
  findOnlineByName: 'Look up a connected mobile by name.',
  findMobile: 'Return the first matching player or NPC, or null.',
  findItem: 'Return the first matching item, or null.',
  findMobileNear: 'Return the first matching player or NPC within range, or null.',
  findClientNear: 'Return the first connected mobile matching the predicate within range, or null.',
  findItemNear: 'Return the first matching ground item within range, or null.',
  mobileBySerial: 'Resolve a player or NPC from the world index, or null.',
  itemBySerial: 'Resolve an item from the world index, or null.',
  entityBySerial: 'Resolve an item or mobile from the world indexes, or null.',
  sendToClientsNear: 'Send a packet to nearby clients and return the number of successful sends.',
  sendToOnline: 'Send a packet to connected mobiles passing an optional predicate and return the number of successful sends.',
  resolveStandingZ: 'Resolve a walkable elevation, falling back to the requested elevation.',
  findStandingZ: 'Return a walkable elevation or null if no surface is available.',
  childrenOf: 'Iterate over direct children of an item or mobile.',
  descendantsOf: 'Iterate over nested contents once each, including items in subcontainers.',
  isContainedBy: 'Check the parent chain up to options.maxDepth, defaulting to 64 levels.',
  isInPack: 'Check whether an item is anywhere inside the mobile’s backpack.',
  findChild: 'Find the first direct child matching the predicate.',
  findDescendant: 'Find the first matching item at any depth inside a container.',
  findEquipped: 'Find equipment by layer number or predicate.',
  equipped: 'Enumerate items directly attached to a mobile.',
  packItems: 'Enumerate backpack contents, including nested containers.',
  setParent: 'Change a container or equipment owner. Passing null detaches the item. Circular containment is rejected.',
  teleport: 'Move a mobile and notify the old observers, new observers and the player. Set refresh to update surroundings.',
  giveItem: 'Create an item in a backpack and notify its owner. Returns null if the required backpack is missing.',
  position: 'Read the live coordinates and map, or null if the entity has disappeared.',
  distanceTo: 'Compute tile distance. Missing entities and different maps return Infinity.',
  inRange: 'Check tile distance on the same map.',
  exists: 'Check whether the serial still resolves to a live entity.',
  entity: 'Look up the current world object, or null if it no longer exists.',
  nearbyItems: 'Collect nearby ground items relative to this live reference.',
  nearbyMobiles: 'Collect nearby players and NPCs relative to this live reference.',
  nearbyClients: 'Collect nearby connected mobiles relative to this live reference.',
  broadcast: 'Send a packet to nearby clients and return the number reached.',
  contains: 'Check whether an item belongs to this container at any depth within the configured limit.',
  backpack: 'Return a live reference to the equipped backpack, or null.',
  send: 'Send a packet to the current client and return whether the send was accepted.',
  sendSystemMessage: 'Send text to the current client with an optional hue.',
  children: 'Return direct children as an array, optionally filtered by predicate.',
  descendants: 'Return nested contents as an array, optionally filtered by predicate.',
};

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const reference = buildScriptingReference();
  const { entries, ...metadata } = reference;
  // One line per entry keeps reviews useful and avoids megabyte diffs.
  const json = JSON.stringify(metadata).slice(0, -1) + ',"entries":[\n'
    + entries.map((item) => JSON.stringify(item)).join(',\n') + '\n]}\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8').replace(/\r\n/g, '\n') !== json) {
      throw new Error('Stale reference. Run node tools/audit/scripting-reference.mjs');
    }
  } else writeFileSync(output, json);
  console.log(entries.length + ' ScriptAPI entries, ' + reference.groups.length + ' groups.');
}
