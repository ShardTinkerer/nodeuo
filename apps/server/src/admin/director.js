import {calendarEditor} from './director-calendar.js';
import {eventEditor} from './director-events.js';
import {sceneEditor} from './director-scenes.js';
import {castEditor} from './director-cast.js';
import {worldChecks} from './director-checks.js';
import {playerInspector} from './director-player.js';
import * as engine from './quest-playthrough.js';

export function download(name,data,type='application/json') {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([type==='application/json'?JSON.stringify(data,null,2):data],{type}));
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function mountDirector({root,signal,api,esc,activate}) {
  root.innerHTML=`<div class="director">
    <div class="dir-head"><div><div class="dir-label">NodeUO / World design</div>
      <h1>Director</h1></div>
      <div class="dir-row" role="group" aria-label="Director tools">
        <button data-tool="scene">Cinematics</button>
        <button data-tool="events">World events</button>
        <button data-tool="calendar">Seasons & wildlife</button>
        <button data-tool="cast">Cast & dialogue</button>
        <button data-tool="checks">World checks</button>
        <button data-tool="player">Player trace</button>
        <button data-tool="iso">Open map ↗</button>
      </div>
    </div><div class="dir-work"></div></div>`;
  const container=root.querySelector('.dir-work');
  let active, lifetime, dirty=false;
  signal.addEventListener('abort',()=>lifetime?.abort(),{once:true});
  window.addEventListener('beforeunload',event=>{
    if (dirty) {event.preventDefault();event.returnValue=true;}
  },{signal});
  async function show(name) {
    if(name==='iso') {activate('isoeditor');return;}
    if(name===active || dirty && !window.confirm('Discard this draft and switch tools?')) return;
    dirty=false;
    active=name;
    lifetime?.abort();
    lifetime=new AbortController();
    const local=lifetime.signal;
    const host=document.createElement('div');
    host.innerHTML='<div class="dir-box">Reading shard data…</div>';
    container.replaceChildren(host);
    root.querySelectorAll('[data-tool]').forEach(button=>button.setAttribute('aria-pressed',String(name===button.dataset.tool)));
    const notify=(message,error=false)=>{
      let el=host.querySelector('[data-status]');
      if(!el){el=document.createElement('p');el.setAttribute('role','status');host.prepend(el);}
      el.textContent=message;
      el.className=error?'dir-warning':'dir-ok';
    };
    const call=async(method,url,body)=>{
      local.throwIfAborted();
      const response=await api(method,url,body,false,local);
      local.throwIfAborted();
      if(response.error) throw Error(response.error);
      return response;
    };
    const handle=fn=>async event=>{
      try { await fn(event); }
      catch(error){ if(!local.aborted) notify(error.message,true); }
    };
    try {
      await ({scene:sceneEditor,events:eventEditor,calendar:calendarEditor,cast:castEditor,checks:worldChecks,player:playerInspector})[name]({
        host,esc,call,download,handle,notify,engine,signal:local,
        endWatch:serial=>api('POST','/api/quests/player/'+encodeURIComponent(serial),{watch:false},true,null).catch(()=>{}),
        setDirty:value=>{ if(!local.aborted) dirty=value; },
      });
    } catch (error) {
      if(local.aborted) return;
      host.innerHTML='<div class="dir-box"><p data-status role="status"></p><button>Try again</button></div>';
      notify(error.message,true);
      host.querySelector('button').onclick=()=>{active=null;show(name);};
    }
  }
  for(const button of root.querySelectorAll('[data-tool]')) button.onclick=()=>show(button.dataset.tool);
  show('scene');
  return ()=>dirty;
}
