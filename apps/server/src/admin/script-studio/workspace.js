import {$,esc,icon,decorate,basename,dialog,toast} from './elements.js';
import {sourceEditor} from './source-editor.js';
import {referenceView} from './reference.js';
import {firstFlow,paintFlow,paintTest,simulation,visualFields} from './visual.js';
import {explorer,templates} from './explorer.js';
import {inspect} from './inspector.js';

const {beginView,requestBroker}=globalThis.AdminCore;
const params=new URLSearchParams(location.search);
const encode=encodeURIComponent;
const lf=text=>text.replace(/\r\n?/g,'\n');
const small=()=>globalThis.innerWidth<900;
const tabs=new Map();
let user,active,files=new Map(),modeToken=0,opening=0,delay,checkingAuth;
beginView();
decorate();

function reauthenticate() {
  if(checkingAuth)return checkingAuth;
  checkingAuth=new Promise((resolve,reject)=>{
    dialog('Confirm administrator access',`<form id="reauth"><label>Current password
      <input type="password" id="password" autocomplete="current-password" required></label>
      <p class="error" id="auth-error"></p><button class="gold">Continue</button></form>`);
    $('modal').addEventListener('close',()=>reject(Error('Confirmation cancelled.')),{once:true});
    $('password').focus();
    $('reauth').onsubmit=async e=>{
      e.preventDefault();
      try {
        const response=await fetch('/api/auth/reauth',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({password:$('password').value})});
        if(!response.ok)throw Error('Authentication failed.');
        resolve();$('modal').close();
      }catch(error){if($('auth-error'))$('auth-error').textContent=error.message;}
    };
  }).finally(()=>{checkingAuth=null;});
  return checkingAuth;
}
const base='/api/script-studio/';
async function request(path,method='GET',body=null,retry=true) {
  try {
    const data=await requestBroker.request(method,base+path,body,{dedupe:method==='GET',cacheTtlMs:-1,
      invalidate:method==='GET'?null:base,timeoutMs:60000});
    if(data.error||data.errors?.length) throw Object.assign(Error(data.errors?.join(' ')||data.error),{payload:data});
    return data;
  }catch(error) {
    if(error.status===428&&retry) {await reauthenticate();return request(path,method,body,false);}
    if(error.payload?.errors?.length) error.message=error.payload.errors.join(' ');
    throw error;
  }
}
function warn(error){toast(error.message,'error');}
const task=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(warn);
const reference=referenceView({insert:task(async text=>{if(await switchMode('source'))editor.insert(text);}),hasFile:()=>!!active});
const tree=explorer({request,open:task(openFile),current:()=>active?.path});
const fillTemplates=templates(create);
const editor=sourceEditor({changed:sourceChanged,reference:reference.entries,explain});
function side(name) {
  if(!active)return;
  active.side=name;
  for(const button of $('side-tabs').children){
    const show=button.dataset.side===name;
    button.ariaPressed=String(show);$(button.dataset.side).hidden=!show;
  }
  if(name==='test'&&active.flow)paintTest(active.flow);
  if(name==='api')reference.side();
}
function explain(path){
  document.body.classList.remove('no-info');
  document.body.classList.add('show-info');
  side('api');reference.side(path);
}
function inspector(){
  if(!active)return;
  inspect(active,files.get(active.path));
  document.querySelector('[data-side="test"]').disabled=!active.flow;
  if(!active.flow&&active.side==='test')side('outline');
}
async function refresh(force=false){
  const catalog=await request('catalog'+(force?'?refresh=1':''));
  files=new Map(catalog.scripts.map(row=>[row.path,row]));
  tree.set(catalog);fillTemplates(catalog);inspector();
  const running=catalog.scripts.filter(r=>r.loaded).length;
  $('counts').textContent=files.size+' scripts · '+running+' live';
  if(catalog.failures.length)warn(Error('Skipped '+catalog.failures.length+' unreadable files: '+catalog.failures.slice(0,3).join(', ')));
}

function draftKey(file){return 'nodeuo.studio.v2:'+user+':'+file.path;}
function store(file){
  file.dirty=!file.hash||file.pending||file.source!==file.base;
  try {
    if(!file.dirty)localStorage.removeItem(draftKey(file));
    else localStorage.setItem(draftKey(file),JSON.stringify({hash:file.hash,source:file.source,flow:file.flow,pending:file.pending}));
    file.local=true;
  }catch{file.local=false;}
}
function recover(file){
  let draft;
  try {draft=JSON.parse(localStorage.getItem(draftKey(file)));}catch{return;}
  if(!draft || (!draft.pending&&draft.source===file.source))return;
  const note=draft.hash===file.hash?'':'The disk version has changed. Check Changes before publishing. ';
  if(!globalThis.confirm(note+'Restore your local draft for '+file.path+'?'))return;
  Object.assign(file,{source:lf(draft.source),pending:!!draft.pending,flow:draft.flow,
    mode:draft.pending?'visual':'source',inspection:null});
}
function drafts(){
  const prefix=draftKey({path:''});
  const paths=Object.keys(localStorage).filter(key=>key.startsWith(prefix)).map(key=>key.slice(prefix.length)).sort();
  dialog('Local drafts',`<p>Changes stored in this browser for ${esc(user)}. Open a file to compare it with the current version on disk.</p>`+
    (paths.map((path,i)=>`<button class="row" data-draft="${i}">${icon('code')}<span>${esc(path)}</span>
      <small>${tabs.has(path)?'Open':files.has(path)?'Edited':'New'}</small></button>`).join('')||'<p>No drafts saved here.</p>'));
  for(const button of $('body').querySelectorAll('[data-draft]'))button.onclick=task(async()=>{
    const path=paths[button.dataset.draft];
    $('modal').close();
    if(tabs.has(path)||files.has(path))return openFile(path);
    const draft=JSON.parse(localStorage.getItem(prefix+path));
    if(!draft||typeof draft.source!=='string')throw Error('Missing local draft.');
    if(draft.hash&&!globalThis.confirm('This file is missing on disk. Recreate it as a new draft?'))return;
    tab({path,source:draft.source,pending:!!draft.pending,flow:draft.flow},true,true);
  });
}
function paintTabs(){
  $('tabs').innerHTML='<button data-home aria-label="New script" class="'+(!active?'active':'')+'">'+icon('plus')+' New</button>'+
    [...tabs.values()].map(f=>`<div class="tab ${active===f?'active':''}"><button data-tab="${esc(f.path)}" title="${esc(f.path)}">
      ${f.dirty?'<i></i>':icon('code')}${esc(basename(f.path))}</button>
      <button data-close="${esc(f.path)}" aria-label="Close ${esc(f.path)}">${icon('close')}</button></div>`).join('');
}
function status(){
  const f=active;
  $('save-state').textContent=!f?'Workspace ready':f.busy?'Publishing…':f.dirty?(f.local?'Draft saved on this device':'Unsaved · local storage unavailable'):'Saved on disk';
  $('archive').disabled=!f?.hash||f.dirty||!!f.busy;
  $('history').disabled=!f?.hash||!!f.busy;
  $('publish').disabled=!f?.dirty||!!f.busy;
  $('confirm-publish').disabled=!!f?.busy;
  $('source').value=f?.source??'';
}
function dirty(file){
  const previous=file.dirty;
  file.rev++;store(file);
  if(file!==active)return;
  if(previous!==file.dirty)paintTabs();
  status();$('validation').textContent=file.pending?'Blocks edited':'Edited';
  $('confirm-bar').hidden=true;
  clearTimeout(delay);
  if(!file.pending)delay=setTimeout(task(()=>check(file)),800);
}
function sourceChanged(text){
  if(!active)return;
  active.source=text;
  if(active.flow) {
    active.flow=null;inspector();
    $('validation').textContent='Source edited';
  }
  dirty(active);
}
function diagnostics(file,rows){
  if(file!==active)return;
  editor.diagnostics(rows);
  $('diagnostics').hidden=rows.length===0;
  $('diagnostics').innerHTML=rows.map(d=>`<button data-jump="${d.line??1}" class="${d.severity==='error'?'error':''}">
    L${d.line??1} · ${esc(d.message)}</button>`).join('');
  $('validation').textContent=rows.length?rows.length+' diagnostics':'Checks passed';
}
async function compile(file){
  if(!file.pending)return true;
  const version=file.rev;
  const generated=await request('preview','POST',{type:'flow',flow:structuredClone(file.flow)});
  if(version!==file.rev||file!==active)return false;
  file.pending=false;file.source=generated.source;file.flow=generated.flow;
  editor.load(file.source);store(file);status();paintTabs();
  if(file.mode==='visual')paintFlowFor(file);
  return true;
}
async function check(file){
  clearTimeout(delay);
  if(!file||file!==active||!await compile(file))return false;
  const version=file.rev;
  $('validation').textContent='Checking…';
  let data;
  try {data=await request('validate','POST',{path:file.path,source:file.source});}
  catch(error){
    if(file!==active||version!==file.rev)return false;
    if(!error.payload?.diagnostics){$('validation').textContent=error.message;throw error;}
    data=error.payload;
  }
  if(file!==active||version!==file.rev)return false;
  file.inspection=data.inspection;
  if(!file.flow)file.flow=data.flow;
  inspector();diagnostics(file,data.diagnostics??[]);
  return data.ok;
}
function paintFlowFor(file){
  paintFlow(file.flow,()=>{
    file.pending=true;
    dirty(file);
    if(file.side==='test')simulation(file.flow);
  });
  if(file.side==='test')paintTest(file.flow);
}
function draw(mode){
  const file=active;
  file.mode=mode;
  $('confirm-bar').hidden=true;
  editor.clearDiff();
  for(const button of $('modes').children){
    const name=button.dataset.mode;
    $(name==='source'?'code':name).hidden=name!==mode;
    button.ariaPressed=String(name===mode);
  }
  $('format').disabled=mode!=='source';
  if(mode==='source') editor.measure();
  if(mode==='diff') editor.diff(file.conflict?.source??file.base,file.source);
  if(mode==='graph')inspector();
  if(mode==='visual'){
    if(file.flow) {
      paintFlowFor(file);
      if(file.side!=='test')side('test');
    } else visualFields(file.inspection,(start,end,str)=>{
      const next=file.source.slice(0,start)+str+file.source.slice(end);
      editor.load(next);sourceChanged(next);
    },task(jump));
  }
}
async function switchMode(mode){
  const file=active,token=++modeToken;
  if(!file)return false;
  if(file.mode===mode&&mode!=='diff')return true;
  if(file.pending&&!await compile(file))return false;
  if(mode==='visual'||mode==='graph')await check(file);
  if(file!==active||token!==modeToken)return false;
  draw(mode);return true;
}
async function jump(line){
  if(await switchMode('source')){
    if(globalThis.innerWidth<1100)document.body.classList.remove('show-info');
    editor.jump(line);
  }
}
function activate(file){
  opening++;modeToken++;clearTimeout(delay);
  if(active)active.state=editor.current();
  active=file;
  $('work').hidden=!file;$('home').hidden=!!file;
  $('diagnostics').hidden=true;$('validation').textContent='';
  $('cursor').textContent='';$('path').textContent=file?.path??'';
  if(small())document.body.classList.remove('show-files','show-info');
  editor.clearDiff();tree.mark();paintTabs();status();
  $('tabs').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  if(!file)return;
  editor.load(file.source,file.state);
  inspector();side(file.side??'outline');draw(file.mode);
  if(file.inspection&&!file.dirty)diagnostics(file,file.inspection.diagnostics??[]);
  if(!file.pending&&(file.dirty||!file.inspection))delay=setTimeout(task(()=>check(file)),400);
}
function closeTab(path,force=false){
  const file=tabs.get(path);
  if(!file||file.busy)return;
  if(!force&&file.dirty&&!globalThis.confirm('Discard the draft of '+path+'?'))return;
  try{localStorage.removeItem(draftKey(file));}catch{ /* storage disabled */ }
  tabs.delete(path);
  if(active===file)activate([...tabs.values()].at(-1));else paintTabs();
}
function tab(data,fresh=false,fromDraft=false){
  const file={...data,source:lf(data.source),base:fresh?'':lf(data.source),crlf:data.source.includes('\r\n'),
    hash:fresh?null:data.hash,rev:0,mode:fresh&&data.flow?'visual':'source'};
  if(file.crlf)file.inspection=null;
  if(!fromDraft)recover(file);
  store(file);tabs.set(file.path,file);activate(file);
  return file;
}
async function openFile(path,line){
  if(tabs.has(path))activate(tabs.get(path));
  else {
    const ticket=++opening;
    const data=await request('file?path='+encode(path));
    if(ticket!==opening)return;
    tab(data);
  }
  if(line)await jump(line);
}
async function create(body){
  const data=await request('preview','POST',body);
  if(files.has(data.path)||tabs.has(data.path))throw Error('Already exists. Open '+data.path+' in the explorer.');
  $('modal').close();
  tab(data,true);
}

async function review(){
  const file=active;
  if(!file?.dirty || file.busy || !await check(file))return;
  draw('diff');
  const message=$('confirm-bar').querySelector('span');
  message.textContent=file.conflict?'Disk changed · compare latest (left) with your draft (right).':
    file.hash?'Disk on the left · draft on the right. Publish and reload?':'New file · publish and activate this script?';
  $('confirm-publish').textContent=file.conflict?'Use latest as base':'Confirm publish';
  $('confirm-bar').hidden=false;
  file.reviewed=file.rev;
}
async function publish(){
  const file=active;
  if(!file||file.busy||file.reviewed!==file.rev||$('confirm-bar').hidden)return;
  if(file.conflict){
    const disk=file.conflict;
    Object.assign(file,{base:lf(disk.source),hash:disk.hash,mtime:disk.mtime,crlf:disk.source.includes('\r\n'),conflict:null});
    dirty(file);paintTabs();draw('diff');
    toast('Base updated. Review the draft again to publish.');return;
  }
  file.busy=true;status();
  const version=file.rev;
  const path=file.path;
  const source=file.source;
  try {
    const saved=await request('file','PUT',{path,source:file.crlf?source.replaceAll('\n','\r\n'):source,
      expectedHash:file.hash,expectedMtime:file.mtime,createOnly:!file.hash,activate:true});
    file.base=source;file.hash=saved.hash;file.mtime=saved.mtime;
    if(file.rev===version)file.flow=saved.flow;
    store(file);paintTabs();
    if(active===file){
      $('confirm-bar').hidden=true;
      if(file.rev===version)draw(file.flow?'visual':'source');
    }
    toast(saved.activation?.skipped||!saved.activation?'Saved on disk. '+(saved.activation?.reason??''):'Published '+basename(file.path),'success');
    await refresh(true);
  }catch(error){
    if(error.payload?.conflict||error.conflict||error.payload?.rolledBack){
      const disk=await request('file?path='+encode(file.path)).catch(()=>null);
      if(disk?.hash===file.hash)file.mtime=disk.mtime;
      else if(disk){
        file.conflict=disk;
        file.busy=false;
        if(file===active)await review();
      }
    }
    throw error;
  }finally{file.busy=false;status();}
}
async function history(){
  const file=active;
  const url='history?path='+encode(file.path);
  const {versions}=await request(url);
  if(file!==active)return;
  dialog('Saved versions',`<p>${esc(file.path)}</p><p>Load a previous version as a draft. Review it before publishing.</p>
    ${versions.map((v,i)=>`<button class="row" data-version="${i}">${icon('history')}${esc(v.split('.bak.').at(-1))}</button>`).join('')||'<p>No previous versions.</p>'}`);
  for(const button of $('body').querySelectorAll('[data-version]'))button.onclick=task(async()=>{
    if(file.dirty&&!globalThis.confirm('Replace this local draft?'))return;
    const data=await request(url+'&version='+encode(versions[button.dataset.version]));
    if(file!==active)return;
    $('modal').close();
    file.pending=false;
    editor.load(lf(data.source));sourceChanged(lf(data.source));draw('diff');await check(file);
  });
}
async function archive(){
  const file=active;
  if(file.dirty||file.busy||!globalThis.confirm('Unload and archive '+file.path+'?'))return;
  await request('file?path='+encode(file.path)+'&hash='+encode(file.hash),'DELETE');
  closeTab(file.path,true);await refresh(true);
  toast('Archived. Use Archives to restore it.');
}
async function archives(){
  const {archives}=await request('archives');
  dialog('Script archives',archives.map((row,i)=>`<button class="row" data-restore="${i}">
    ${icon('history')}<span>${esc(row.originalPath)}<small>${esc(new Date(row.archivedAt).toLocaleString())}</small></span>Restore</button>`).join('')||'<p>There are no archived scripts.</p>');
  for(const button of $('body').querySelectorAll('[data-restore]'))button.onclick=task(async()=>{
    const row=archives[button.dataset.restore];
    if(!globalThis.confirm('Restore and activate '+row.originalPath+'?'))return;
    $('modal').close();
    await request('restore','POST',{archive:row.name,path:row.originalPath});
    await refresh(true);await openFile(row.originalPath);
    toast('Restored '+row.originalPath);
  });
}
function newFlow(){
  dialog('New visual script',`<form id="flow-form"><p>Start with a greeting that changes with the shard hour. Change its trigger, conditions and actions in the builder.</p>
    <label>Identifier<input id="flow-id" required placeholder="dusk-greeting" maxlength="96"></label>
    <p class="error" id="flow-error"></p><button class="gold">Create draft ${icon('arrow')}</button></form>`);
  $('flow-id').value=$('id').value||'dusk-greeting';
  $('flow-id').select();
  $('flow-form').onsubmit=async e=>{
    e.preventDefault();
    try {await create({type:'flow',flow:firstFlow($('flow-id').value)});}
    catch(error){$('flow-error').textContent=error.message;}
  };
}
$('dismiss').onclick=()=>$('modal').close();
$('new').onclick=()=>activate(null);
$('flow-new').onclick=newFlow;
$('refresh').onclick=task(()=>refresh(true));
$('archive').onclick=task(archive);
$('drafts').onclick=task(drafts);
$('restore').onclick=task(archives);
$('history').onclick=task(history);
$('reference').onclick=reference.open;
$('format').onclick=editor.format;
$('validate').onclick=task(()=>check(active));
$('publish').onclick=task(review);
$('confirm-publish').onclick=task(publish);
$('toggle-files').onclick=()=>{document.body.classList.toggle(small()?'show-files':'no-files');editor.measure();};
$('toggle-info').onclick=()=>{document.body.classList.toggle(globalThis.innerWidth<1100?'show-info':'no-info');editor.measure();};
$('tabs').onclick=e=>{
  const button=e.target.closest('button');
  if(!button)return;
  if(button.dataset.close) closeTab(button.dataset.close);
  else activate(tabs.get(button.dataset.tab));
};
$('modes').onclick=task(async e=>{
  const mode=e.target.closest('button')?.dataset.mode;
  if(mode)await switchMode(mode);
});
$('side-tabs').onclick=e=>{if(e.target.dataset.side)side(e.target.dataset.side);};
$('work').addEventListener('click',task(async e=>{
  const data=e.target.closest('button')?.dataset;
  if(data?.jump)await jump(+data.jump);
  else if(data?.explain)explain(data.explain);
  else if(data?.open){await openFile(data.open);tree.focus();}
}));
globalThis.addEventListener('keydown',e=>{
  if($('modal').open)return;
  if(e.key==='Escape')document.body.classList.remove('show-info','show-files');
  if(!e.ctrlKey&&!e.metaKey)return;
  const key=e.key.toLowerCase();
  if(key==='s'&&active){e.preventDefault();task(review)();}
  if(key==='b'){e.preventDefault();$('toggle-files').click();}
  if(key==='p'){
    e.preventDefault();document.body.classList.remove('no-files');document.body.classList.add('show-files');
    $('search').select();
  }
  if(key==='enter'&&e.shiftKey&&active){e.preventDefault();$('validate').click();}
});
globalThis.addEventListener('beforeunload',event=>{
  if([...tabs.values()].some(file=>file.dirty)){event.preventDefault();event.returnValue=true;}
});
async function start(){
  const self=await requestBroker.request('GET','/api/auth/me');
  user=self.account;
  activate(null);
  const docs=request('reference').then(data=>reference.set(data.entries)).catch(warn);
  await refresh();
  if(params.get('path')&&files.has(params.get('path')))await openFile(params.get('path'),Number(params.get('line')));
  await docs;
  if(params.get('view')==='api')reference.open();
}
start().catch(warn);
