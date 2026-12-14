import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {attachDialogOverrides,refreshDialog,questDefinitions} from './dialog-registry.js';

const historyLimit=8;
const maxBytes=128*1024;
const filename=id=>createHash('sha256').update(id).digest('hex')+'.json';

export function validateDialogue(tree) {
  if (!tree || Array.isArray(tree) || typeof tree !== 'object' || !tree.intro ||
      Object.keys(tree).length > 128) return {error:'Use 1–128 nodes including intro.'};
  for (const [id,node] of Object.entries(tree)) {
    if (id==='stages') continue;
    if (typeof node?.text!=='string' || !node.text.trim() || node.text.length>2048 ||
        !Array.isArray(node.options??[]) || (node.options?.length??0)>32) return {error:'Invalid dialogue node '+id};
    for (const option of node.options??[]) {
      if (typeof option?.reply!=='string' || !option.reply.trim() || option.reply.length>512) {
        return {error:'Write a reply for every choice in '+id};
      }
      const actions=[option.exit,option.accept,option.complete].filter(v=>v!=null);
      if(actions.some(v=>typeof v!=='boolean') || actions.filter(Boolean).length>1 || option.exit && option.goto!=null)
        return {error:'Choose a single dialogue action in '+id};
      const target = option.goto ?? (option.accept?'accepted':option.complete?'done':null);
      if (target!=null && (typeof target!=='string' || !Object.hasOwn(tree,target) || target==='stages')) {
        return {error:'Missing dialogue destination in '+id};
      }
    }
  }
  return null;
}

// One bounded file per quest. No file I/O on registration, conversations or
// script reloads. A failed write leaves the active registry and history intact.
export function createDialogStore(saveDir) {
  const dir=path.join(saveDir,'director-dialogs');
  const records=new Map(),disabled=new Set();
  let unreadable=false;
  const latest=id=>records.get(id)?.[0];
  const status=id=>{
    const current=latest(id);
    return {revision:current?.revision??0,active:!!current?.dialog,
      disabled:unreadable || disabled.has(filename(id)),
      history:(records.get(id)??[]).slice(1).filter(row=>row.dialog)
        .map(({revision,at})=>({revision,at}))};
  };
  try {
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      if(!/^[a-f0-9]{64}\.json$/.test(entry.name))continue;
      try {
        const file=path.join(dir,entry.name);
        if(!entry.isFile() || fs.statSync(file).size>(maxBytes+1024)*historyLimit)throw Error('Invalid size or file type');
        const {schema,id,history}=JSON.parse(fs.readFileSync(file,'utf8'));
        if(schema!==1 || typeof id!=='string' || filename(id)!==entry.name ||
           !Array.isArray(history) || !history.length || history.length>historyLimit ||
           history.some((row,i)=>!Number.isSafeInteger(row.revision) || row.revision<1 ||
             row.revision!==history[0].revision-i || !Number.isSafeInteger(row.at) ||
             row.dialog!==null && (validateDialogue(row.dialog) || Object.hasOwn(row.dialog,'stages') ||
               Buffer.byteLength(JSON.stringify(row.dialog))>maxBytes)))throw Error('Invalid history');
        records.set(id,history);
      } catch(error) {
        disabled.add(entry.name);
        console.warn('[Director] Preserving unreadable dialogue file',entry.name,error.message);
      }
    }
  } catch(error) {
    if(error.code!=='ENOENT'){
      unreadable=true;
      console.warn('[Director] Cannot read overrides',error.message);
    }
  }
  attachDialogOverrides(id=>latest(id)?.dialog);
  function update(body) {
    const {id,action,expectedRevision,expectedDialog,fromRevision}=body??{};
    const source=questDefinitions.get(id);
    if(typeof id!=='string' || !source?.dialog?.intro)return {error:'Quest conversation unavailable.'};
    const current=status(id);
    if(current.disabled)return {error:'Cannot read the existing override. Check the shard log before publishing.'};
    if(current.revision!==expectedRevision || JSON.stringify(source.dialog)!==JSON.stringify(expectedDialog))
      return {error:'Dialogue changed. Export the draft and reload to merge.',conflict:true};
    let dialog=null;
    if(action==='publish') {
      if(JSON.stringify(body.dialog?.stages)!==JSON.stringify(source.dialog.stages))
        return {error:'Use the source editor for stage metadata.'};
      const invalid=validateDialogue(body.dialog);
      if(invalid)return invalid;
      dialog=structuredClone(body.dialog);
      delete dialog.stages;
      if(Buffer.byteLength(JSON.stringify(dialog))>maxBytes)return {error:'Dialogue exceeds 128 KiB.'};
    } else if(action==='restore') {
      dialog=records.get(id)?.slice(1).find(r=>r.revision===fromRevision)?.dialog;
      if(!dialog)return {error:'Selected revision unavailable.'};
    } else if(action!=='reset' || !current.active) return {error:'Choose an active override.'};
    const history=[{revision:current.revision+1,at:Date.now(),dialog},...(records.get(id)??[])].slice(0,historyLimit);
    const file=path.join(dir,filename(id));
    const temp=file+'.'+randomUUID()+'.tmp';
    try {
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(temp,JSON.stringify({schema:1,id,history}),{flag:'wx',flush:true,mode:0o600});
      fs.renameSync(temp,file);
    } catch {
      try {fs.unlinkSync(temp);}catch{/* Temporary file was never created. */}
      return {error:'Cannot save dialogue. Check space and permissions under director-dialogs.'};
    }
    records.set(id,history);
    refreshDialog(id);
    return {ok:true,registered:true,status:status(id),dialog:questDefinitions.get(id).dialog};
  }
  return {status,update};
}
