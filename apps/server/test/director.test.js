import {describe,expect,it} from 'vitest';
import {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {timeline} from '../src/admin/director-scenes.js';
import {previewSession} from '../src/admin/director-cast.js';
import {probeQuest,ledgerSummary,exerciseChain} from '../src/admin/director-checks.js';
import assert from 'node:assert/strict';
import {makeWalkPreview,scanPaths} from '../src/admin/walk-preview.js';
import {scatter} from '../src/admin/landscape-brush.js';
import {rehearse,regressionModule} from '../src/admin/script-studio/rehearsal.js';
import {createMovement} from '../src/world/movement-core.js';
import * as engine from '../src/systems/quests/quests.js';
import {createDialogStore} from '../src/systems/quests/dialog-store.js';
import {attachDialogOverrides} from '../src/systems/quests/dialog-registry.js';
import {analyzeQuestChains} from '../src/admin/quest-debugger.js';
import {unavailableObjectives} from '../../scripts/src/quests/chain-loader.js';
import {playerQuestTrace,registerPlayerTrace} from '../src/admin/player-quest-trace.js';
import {questTest} from '../src/admin/director-player.js';
import {World} from '../src/world/world.js';
import {fileURLToPath} from 'node:url';
import * as chains from '../../scripts/src/quests/chain-loader.js';

const quest={id:'mine',name:'The chamber',reward:{gold:17},objectives:[{kind:'visit',target:'mine',count:1}],
  dialog:{intro:{text:'A favour?',options:[{reply:'Yes',accept:true}]},
    accepted:{text:'Go.',options:[]},completed:{text:'Found it!',options:[{reply:'Thanks',complete:true}]},
    done:{text:'Farewell'}}};
const snapshot=()=>({facet:1,x:10,y:15,w:5,h:5,tiles:Array.from({length:25},()=>[1,0]),cells:{},walk:{}});
const tiledata={land:[null,{flags:0},{flags:0x80}],statics:[null,{flags:64,height:12}]};
const patch=()=>({land:[],removes:[],adds:[]});
const start={x:11,y:16,z:0};

describe('walk test',()=>{
  it('scatters repeatable paired trees on free tiles with spacing and operation limits',()=>{
    const config={bounds:{x0:10,y0:20,x1:25,y1:30},seed:2,density:100,spacing:3,
      mix:[[30,31]],canPlace:(x,y)=>x>10 && y>20};
    const first=scatter(config);
    expect(first.length).toBeGreaterThan(0);
    expect(scatter(config)).toEqual(first);
    expect(scatter({...config,seed:3})).not.toEqual(first);
    expect(()=>scatter({...config,bounds:{...config.bounds,x1:500}})).toThrow();
    for(let i=0;i<first.length;i+=2){
      expect(first[i].x).toBeGreaterThan(10);
      expect(first[i].y).toBeGreaterThan(20);
      expect(first[i+1]).toEqual({...first[i],itemId:31});
      for (let j=i+2;j<first.length;j+=2){
        expect(Math.hypot(first[i].x-first[j].x,first[i].y-first[j].y)).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('resolves routes through the shared engine, rejects diagonal cutting and bounds untrusted moves',()=>{
    const map=snapshot();
    map.cells['2|1']=[{source:'static',tileId:1,z:0}];
    const p=makeWalkPreview(createMovement,map,tiledata,patch(),'published');
    expect(p.step(start,1,1)).toBeNull();
    expect(p.step(start,1,0)).toBeNull();
    expect(p.step(start,3,0)).toBeNull();
    expect(p.step({x:10,y:15,z:0},-1,0)).toBeNull();
    const scan=scanPaths(p,start);
    expect(scan.points.size).toBe(24);
    expect(scan.route({x:12,y:17,z:0})).toHaveLength(3);
    expect(scanPaths(p,start,2).truncated).toBe(true);
  });

  it('keeps unsaved water and static edits out of published snapshots',()=>{
    const data=snapshot(), draft=patch();
    draft.land.push({x:11,y:16,z:0,tileId:2});
    draft.adds.push({x:12,y:16,z:0,itemId:1});
    const live=makeWalkPreview(createMovement,data,tiledata,draft,'published');
    const proposed=makeWalkPreview(createMovement,data,tiledata,draft,'draft');
    const art=makeWalkPreview(createMovement,data,tiledata,draft,'art');
    expect(proposed.spawn(start)).toBeNull();
    expect(live.spawn(start)).toEqual(start);
    expect(proposed.spawn({x:12,y:16,z:0})).toBeTruthy();
    expect(art.spawn({x:12,y:16,z:0})).toBeNull();
    expect(data).toEqual(snapshot());
  });

  it('handles multi floors, closed doors, distinct heights and preview-only removals',()=>{
    const data=snapshot(), draft=patch();
    data.walk['1|1']=[{surface:true,z:20,height:1}];
    data.walk['2|1']=[{serial:'0x10',door:{isOpen:false},height:20,z:0},{surface:true,z:20,height:1}];
    draft.removes=['0x10'];
    const live=makeWalkPreview(createMovement,data,tiledata,draft,'published');
    const changed=makeWalkPreview(createMovement,data,tiledata,draft,'draft');
    expect(live.step(start,1,0)).toBeNull();
    expect(live.step({...start,z:21},1,0)?.z).toBe(21);
    expect(changed.step(start,1,0)?.z).toBe(0);
  });
});

describe('Director',()=>{
  it('keeps dialogue overrides through restarts and reloads, restores current defaults and rejects stale revisions',()=>{
    const root=mkdtempSync(join(tmpdir(),'nodeuo-dialog-'));
    const id='director-persistence';
    const dialog=text=>({intro:{text}});
    try {
      let store=createDialogStore(root);
      engine.registerQuest({...quest,id,dialog:dialog('Original')});
      const publish={id,action:'publish',expectedRevision:0,expectedDialog:dialog('Original'),dialog:dialog('Override')};
      expect(store.update(publish).status).toMatchObject({revision:1,active:true});
      const callback=()=>true;
      engine.registerQuest({...quest,id,dialog:dialog('Reloaded'),callback,reward:{gold:8}});
      expect(engine.getQuest(id)).toMatchObject({dialog:dialog('Override'),callback,reward:{gold:8}});
      expect(engine.getDialogNode({},id).text).toBe('Override');
      attachDialogOverrides(()=>null);
      expect(engine.getDialogNode({},id).text).toBe('Reloaded');
      store=createDialogStore(root);
      expect(engine.getDialogNode({},id).text).toBe('Override');
      expect(store.update({...publish,expectedDialog:dialog('Override')}).conflict).toBe(true);
      const reset=store.update({id,action:'reset',expectedRevision:1,expectedDialog:dialog('Override')});
      expect(reset.dialog.intro.text).toBe('Reloaded');
      expect(createDialogStore(root).status(id)).toMatchObject({revision:2,active:false});
      store=createDialogStore(root);
      expect(store.update({id,action:'restore',expectedRevision:2,expectedDialog:dialog('Reloaded'),fromRevision:1})
        .status).toMatchObject({revision:3,active:true});
      expect(engine.getDialogNode({},id).text).toBe('Override');
    } finally {attachDialogOverrides(()=>null);rmSync(root,{recursive:true,force:true});}
  });
  it('can advance every stage in the shipped chain catalogue with synthetic counters and one successful payout',()=>{
    chains.loadChains();
    const definitions=Object.fromEntries(chains.listChains().map(d=>[d.id,d]));
    const report=analyzeQuestChains(definitions,chains.unavailableObjectives);
    expect(report.unsupported).toEqual([]);
    expect(report.chainCount).toBeGreaterThan(0);
    for(const row of report.chains) {
      const stages=row.stages.map(s=>s.id);
      expect(exerciseChain(assert,chains,{id:row.id,stages})).toBe(stages.length);
    }
  });
  it('projects missing payout prerequisites without changing progress or exposing inventory',()=>{
    const mob={serial:1,name:'Private name',isPlayer:true,activeQuests:[{id:'mine',progress:{0:1}}]};
    const before=structuredClone(mob);
    const data=playerQuestTrace({quests:{getQuest:()=>quest},game:{inventory:{findBackpack:()=>null}}},mob);
    expect(data.quests[0]).toMatchObject({ready:true,reason:'Reward delivery requires a backpack'});
    expect(mob).toEqual(before);
    expect(JSON.stringify(data)).not.toContain('Private name');
  });
  it('records only the selected actor and closes bounded watchers',()=>{
    const world=new World();
    const ctx={world};
    const mob={serial:12,isPlayer:true};
    world.mobiles.set(12,mob);
    const routes=[];
    const close=registerPlayerTrace(routes,ctx);
    const [get,post]=routes;
    const input={params:{serial:'0xc'},session:{account:'admin'}};
    try {
      expect(post.run({...input,body:{watch:true}}).ok).toBe(true);
      world.events.emit('mobile:killed',{killer:{serial:13},victim:{kind:'yak'}});
      expect(get.run(input).events).toEqual([]);
      for(let i=0;i<130;i++)world.events.emit('mobile:killed',{killer:mob,victim:{kind:'orc',summoned:true}});
      const log=get.run(input).events;
      expect(log).toHaveLength(128);
      expect(log[0]).toMatchObject({target:'orc',excluded:'Summoned creature'});
      expect(get.run({...input,session:{account:'second'}}).events).toBeUndefined();
    } finally { close(); }
    expect(world.events.emit('mobile:killed',{killer:mob,victim:{kind:'rat'}})).toBe(0);
  });
  it('replays a captured registry and chain completion gate in native Node',()=>{
    chains.loadChains();
    const mob={serial:33,isPlayer:true,activeQuests:[{id:'mine',progress:{0:1}}],_chainQuests:{
      'uzeraan-turmoil':{stage:0,counters:{'slay:skeleton':7}},
    }};
    const data=playerQuestTrace({quests:{getQuest:()=>quest},systems:{questChains:{
      get:chains.getChain,objectiveProgress:chains.objectiveProgress,unavailableObjectives,
    }}},mob);
    expect(data.quests[1].ready).toBe(false);
    for (const q of data.quests) {
      const result=spawnSync(process.execPath,['--input-type=module'],{
        cwd:fileURLToPath(new URL('../../../',import.meta.url)),input:questTest(q),encoding:'utf8',timeout:8000,windowsHide:true,
      });
      expect(result.status,result.stdout+result.stderr).toBe(0);
    }
  },20000);
  it('normalizes timeline order and discards fields that do not belong to a cue',()=>{
    const captions=[{atMs:21,type:'caption',text:'Goodbye',asset:'unused'},{atMs:0,type:'music',asset:'vesper-daybreak'}];
    expect(timeline('scene-1',captions)).toEqual([captions[1],{atMs:21,type:'caption',text:'Goodbye'}]);
    expect(captions[0].atMs).toBe(21);
    const view=[{atMs:0,type:'artwork',asset:'mentor'},{atMs:900,type:'camera-pan',value:1}];
    expect(timeline('mentor',view)).toEqual(view);
    expect(()=>timeline('mentor',[{...view[1],value:9}])).toThrow();
  });
  it('requires bundled media and enforces the negotiated player limits',()=>{
    for(const cue of [
      {type:'music',asset:'//untrusted.example/theme.mp3'},{type:'artwork',asset:'../dawn.webp'},
      {type:'camera-shake',value:22},{type:'caption',text:'a'.repeat(241)},{type:'fade',atMs:600001},
    ]) expect(()=>timeline('dawn',[{atMs:0,...cue}])).toThrow();
    expect(()=>timeline('bad id',[{atMs:0,type:'fade'}])).toThrow();
  });
  it('rehearses conversations with retryable delivery failures, clean state and no reward mutation',()=>{
    const copy=structuredClone(quest);
    const test=previewSession(engine,quest);
    expect(test.choose(0).stage).toBe('accepted');
    expect(test.visit().stage).toBe('in_progress');
    expect(test.finish().stage).toBe('completed');
    expect(test.choose(0,false)).toMatchObject({stage:'completed',active:true});
    expect(test.choose(0,true)).toMatchObject({stage:'done',active:false});
    expect(quest).toEqual(copy);
    expect(previewSession(engine,quest).describe().stage).toBe('intro');
  });
  it('uses the real chain producer registry for special objectives',()=>{
    const report=analyzeQuestChains({c:{stages:[{objectives:[
      {kind:'special',target:'meditate-2h'},{kind:'special',target:'unknown'},
    ]}]}},unavailableObjectives);
    expect(report.unsupported.map(o=>o.target)).toEqual(['unknown']);
  });
  it('reports an invalid objective independently from the healthy playthrough',()=>{
    expect(probeQuest(engine,quest).issues).toEqual([]);
    const broken={...quest,objectives:[{kind:'visit',count:1}]};
    expect(probeQuest(engine,broken).issues).toContain('Invalid objective 1');
    expect(probeQuest(engine,{id:'empty',objectives:[]} ).issues).toContain('Has objectives');
  });
  it('counts transfer volume once without carrying account identifiers into exports',()=>{
    const row={kind:'trade',postings:[{account:'owner',delta:-12},{delta:9},{delta:3}]};
    expect(ledgerSummary([row,row])).toEqual([{kind:'trade',count:2,volume:24}]);
  });
});

describe('visual flow regression tests',()=>{
  const flow={id:'harbour',trigger:'login',mode:'any',
    checks:[{kind:'hour',value:18,end:6},{kind:'alive'}],
    yes:[{kind:'message',value:'Hello {name}.'}],no:[{kind:'log',value:'Empty'}]};
  const sample={actor:{hp:10,hpMax:20,name:'Visitor'},hour:19,inventory:[]};
  it('steps only through evaluated checks before the selected branch',()=>{
    const trace=rehearse(flow,sample);
    expect(trace.frames.map(f=>f.group)).toEqual(['checks','yes']);
    expect(trace.frames[1].value).toBe('Hello Visitor.');
    expect(rehearse(flow,{...sample,hour:12}).frames).toHaveLength(3);
  });
  it('exports a runnable portable test which catches a subsequent published change',()=>{
    const root=mkdtempSync(join(tmpdir(),'nodeuo-flow-fixture-'));
    const target=join(root,'apps/scripts/src/authored/flows'), lib=join(root,'apps/server/src/admin/script-studio');
    try{
      mkdirSync(target,{recursive:true});mkdirSync(lib,{recursive:true});
      writeFileSync(join(root,'package.json'),'{"type":"module"}');
      copyFileSync(new URL('../src/admin/script-studio/flow.js',import.meta.url),join(lib,'flow.js'));
      writeFileSync(join(root,'case.mjs'),regressionModule(flow,sample));
      // Generation embeds Function#toString. Use native Node for both ends so
      // Vitest's code transforms cannot turn a matching file into a manual edit.
      const publish=rule=>{
        const node=spawnSync(process.execPath,['--input-type=module','-e',
          "import {generateFlow} from './apps/server/src/admin/script-studio/flow.js'; process.stdout.write(generateFlow(JSON.parse(process.argv[1])).source);",
          JSON.stringify(rule)],{cwd:root,windowsHide:true,timeout:7500,encoding:'utf8'});
        expect(node.status,node.stderr).toBe(0);
        writeFileSync(join(target,'harbour.js'),node.stdout);
      };
      const run=()=>spawnSync(process.execPath,['case.mjs'],{cwd:root,windowsHide:true,timeout:7500,encoding:'utf8'});
      publish(flow);const initial=run();
      expect(initial.status,initial.stdout+initial.stderr).toBe(0);
      publish({...flow,yes:[{kind:'message',value:'Changed'}]});
      expect(run().status).toBe(1);
    }finally{rmSync(root,{recursive:true,force:true});}
  },20000);
});
