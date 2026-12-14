import {describe,it,expect,vi,afterEach} from 'vitest';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {World} from '../src/world/world.js';
import {createItem,destroyItem} from '../src/world/items.js';
import {saveWorldAsync} from '../src/world/persistence.js';
import {registerScriptStudioRoutes} from '../src/admin/script-studio-routes.js';
import {generateFlow,readFlow,simulateFlow} from '../src/admin/script-studio/flow.js';
import {analyzeScript,linkScripts} from '../src/admin/script-studio/analysis.js';
import {playSound,huedEffect,EffectKind} from '@uo/protocol';

const roots=[];
function workspace(runtime) {
  const root=fs.mkdtempSync(path.join(tmpdir(),'nodeuo-workshop-'));
  roots.push(root);
  const routes=[];
  registerScriptStudioRoutes(routes,{scriptsDir:root,scriptRuntime:runtime,sharedCtx:{}});
  function run(verb,key,params={},body={}) {
    const route=routes.find(row=>row.method===verb&&row.path==='/api/script-studio/'+key);
    return route.run({query:new URLSearchParams(params),body});
  }
  return {root,run};
}
afterEach(()=>{for(const root of roots.splice(0))fs.rmSync(root,{force:true,recursive:true});});

const rule={id:'greeting',trigger:'command',access:'GM',mode:'all',
  checks:[{kind:'hour',value:18,end:6},{kind:'health',value:50},{kind:'guild',invert:true},{kind:'carries',value:101}],
  yes:[{kind:'message',value:'Hello, {name}!'},{kind:'sound',value:519},{kind:'effect',value:14186}],
  no:[{kind:'log',value:'Not a match'}]};

describe('visual behaviour editor',()=>{
  it('round trips generated modules, ignores hand changes and handles midnight',()=>{
    const result=generateFlow(rule);
    expect(result.ok).toBe(true);
    expect(result.path).toBe('authored/flows/greeting.js');
    expect(readFlow(result.source.replaceAll('\n','\r\n'))).toEqual(result.flow);
    expect(readFlow(result.source+'// customized')).toBeNull();
    const test=hour=>simulateFlow(result.flow,{hp:10,hpMax:50},hour,[101]).passed;
    expect([17,18,23,0,5,6].map(test)).toEqual([false,true,true,true,true,false]);
    for(const override of [{id:'../file'},{trigger:'code'},{yes:[]},{access:'owner'},
      {checks:[{kind:'hour',value:0,end:0}]},{yes:[{kind:'sound',value:-1}]},{yes:[{kind:'eval',value:'x'}]}])
      expect(generateFlow({...rule,...override}).ok).toBe(false);
  });

  it.each(['command','item','login','enter','leave'])('executes both branches from %s with standard sound and effect packets',async trigger=>{
    const result=generateFlow({...rule,trigger,region:'Britain'});
    const module=await import('data:text/javascript;base64,'+Buffer.from(result.source).toString('base64'));
    const sendSystemMessage=vi.fn(),send=vi.fn(),log=vi.fn(),sendToClientsNear=vi.fn();
    const actor={serial:1,name:'Mira',hp:30,hpMax:100,x:50,y:42,z:0,map:0,client:{sendSystemMessage,send}};
    let execute;
    const bind=(_name,fn)=>{execute=()=>fn(actor);return ()=>{};};
    module.default({
      protocol:{playSound,huedEffect,EffectKind},game:{inventory:{findInPack:(_mobile,predicate)=>predicate({itemId:101})},sendToClientsNear},
      dayNight:{hourOfDay:()=>21},log,lifecycle:{guard:(_label,fn)=>fn,onDispose:()=>{},
        command:spec=>{execute=()=>spec.run({sender:actor});return spec;},
        event:(name,fn)=>{expect(name).toBe('player:login');execute=()=>fn({mobile:actor});}},
      itemScripts:{register:spec=>{execute=()=>spec.onUse(null,{},actor);}},
      systems:{regionOnEnter:{onEnterRegion:bind,onLeaveRegion:bind}},
    });
    execute();
    expect(sendSystemMessage).toHaveBeenCalledWith('Hello, Mira!');
    expect(send.mock.calls[0][0][0]).toBe(0x54);
    expect(sendToClientsNear.mock.calls[0][1][0]).toBe(0xc0);
    actor.hp=50;execute();
    expect(log).toHaveBeenCalledWith('Not a match');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('emits lifecycle events from actual world operations and reports only successful saves',async()=>{
    const world=new World();
    const events=[];
    for(const name of ['mobile:created','item:created','item:destroyed','world:saved'])
      world.events.on(name,body=>events.push([name,body]));
    const mobile=world.createMobile({name:'Tester',x:10,y:15,map:0});
    const item=createItem(world,{itemId:0xeed,x:10,y:15,z:0,map:0});
    destroyItem(world,item.serial);
    destroyItem(world,item.serial);
    world.mutationJournal={flushAllAsync:vi.fn().mockRejectedValueOnce(Error('write failed')).mockResolvedValueOnce({})};
    await expect(saveWorldAsync(world,'unused')).rejects.toThrow('write failed');
    expect(events.map(e=>e[0])).toEqual(['mobile:created','item:created','item:destroyed']);
    expect(events[0][1].mobile).toBe(mobile);
    expect(events[2][1].item).toBe(item);
    await saveWorldAsync(world,'unused');
    expect(events.at(-1)).toEqual(['world:saved',{format:'sqlite-wal',full:false}]);
  });
});

describe('script workspace',()=>{
  it('indexes direct imports and spell bindings and extracts only precise editable ranges',()=>{
    const source="export const title = 'Mira'; const config={repeat: 3,enabled:false,other: 3 + 2};";
    const helper=analyzeScript('lib.js',source);
    expect(helper.role).toBe('helper');
    expect(helper.fields.map(f=>source.slice(f.start,f.end))).toEqual(["'Mira'",'3','false']);
    const main=analyzeScript('spells/index.js',"import {title} from '../lib.js'; export default function register(){}");
    const spell=analyzeScript('spells/one/first.js','export default () => true');
    linkScripts([helper,main,spell],{first:{script:'one/first.js'}});
    expect(main.dependencies).toEqual(['lib.js','spells/one/first.js']);
    expect(spell.dependents).toEqual(['spells/index.js']);
    expect(spell.role).toBe('module');
  });
  it('preserves dependencies and rolls back a failed helper activation',async()=>{
    const reloadAffected=vi.fn().mockResolvedValue({ok:false,error:'invalid binding'});
    const {root,run}=workspace({reloadAffected});
    fs.writeFileSync(path.join(root,'entry.js'),"import {data} from './helper.js'; export default function register(){}");
    const file=path.join(root,'helper.js'), params={path:'helper.js'};
    const source='export const data = 7;';
    fs.writeFileSync(file,source);
    expect((await run('GET','search',{q:'data',filter:'@helper'})).results.map(r=>r.file)).toEqual(['helper.js']);
    expect((await run('DELETE','file',params)).dependents).toEqual(['entry.js']);
    const result=await run('PUT','file',{}, {...params,source:'export const data = 8;'});
    expect(result.rolledBack).toBe(true);
    expect(reloadAffected).toHaveBeenCalledWith('helper.js');
    expect(fs.readFileSync(file,'utf8')).toBe(source);
  });
  it('serializes competing writes and compares content even when timestamps match',async()=>{
    const {root,run}=workspace();
    const params={path:'hello.js'};
    const body={...params,source:'export default function welcome(){}'};
    const first=await run('PUT','file',{},body);
    const saves=await Promise.all([1,2].map(n=>run('PUT','file',{}, {...body,source:body.source+' // '+n,expectedHash:first.hash})));
    expect(saves.filter(r=>r.conflict)).toHaveLength(1);
    const version=(await run('GET','history',params)).versions[0];
    expect((await run('GET','history',{...params,version})).source).toBe(body.source);
    const disk=fs.readFileSync(path.join(root,params.path),'utf8');
    expect(disk).toBe(body.source+' // 1');
    const changed=await run('GET','file',params);
    const conflict=await run('PUT','file',{}, {...body,expectedMtime:changed.mtime,expectedHash:first.hash});
    expect(conflict.conflict).toBe(true);
  });
});
