// Run the same discovery and parsing as the admin editor, without importing
// shard content, initializing a game world, or opening a network listener.
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registerScriptStudioRoutes} from '../../apps/server/src/admin/script-studio-routes.js';

const scriptsDir=fileURLToPath(new URL('../../apps/scripts/src/',import.meta.url));
const routes=[];
registerScriptStudioRoutes(routes,{scriptsDir,sharedCtx:{}});
const get=(name,params={})=>routes.find(r=>r.path==='/api/script-studio/'+name&&r.method==='GET').run({query:new URLSearchParams(params)});
const result=await get('catalog');
const {scripts,failures}=result;
const expected=readdirSync(scriptsDir,{recursive:true,withFileTypes:true})
  .filter(e=>e.isFile()&&/\.(?:js|mjs)$/i.test(e.name))
  .map(e=>join(e.parentPath,e.name).slice(scriptsDir.length).replaceAll('\\','/'))
  .filter(p=>!p.includes('.nodeuo-hot-')&&!p.split('/').some(s=>s.startsWith('.')||s==='node_modules'));
assert.deepEqual(failures,[],'Unreadable or oversized scripts');
assert.deepEqual(scripts.map(s=>s.path).sort(),expected.sort(),'Missing scripts in the admin explorer');
const errors=[],missing=[];
let fields=0, edges=0;
for(const row of scripts){
  const detail=get('file',{path:row.path});
  assert.equal(detail.ok,true,row.path);
  fields+=detail.inspection.fields.length;
  edges+=row.dependencies.length;
  for(const d of detail.inspection.diagnostics)if(d.severity==='error')errors.push([row.path,d.line,d.message]);
  for(const edge of row.imports)if(edge.target&&!existsSync(resolve(scriptsDir,edge.target)))missing.push([row.path,edge.target]);
}
assert.deepEqual(errors,[],'Parsing or module diagnostics');
assert.deepEqual(missing,[],'Missing imports');
const spells=Object.values(JSON.parse(readFileSync(join(scriptsDir,'data/config/spells.json'),'utf8')));
const spellEntry=scripts.find(row=>row.path==='spells/index.js');
const effects=new Set(spells.filter(s=>s.script).map(s=>'spells/'+s.script.replace(/^\.\//,'')));
for(const effect of effects) assert.ok(spellEntry.dependencies.includes(effect),effect);
const {entries,groups}=get('reference');
const byRole=Object.fromEntries(Object.entries(Object.groupBy(scripts,row=>row.role)).map(([key,rows])=>[key,rows.length]));
console.log(JSON.stringify({files:expected.length,byRole,fields,edges,effects:effects.size,
  symbols:entries.length,groups:groups.length,examples:entries.filter(e=>e.example).length,
  noStaticCaller:scripts.filter(r=>r.role!=='entry'&&!r.dependents.length).map(r=>r.path)},null,2));
