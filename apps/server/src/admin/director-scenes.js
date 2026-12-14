const art=['vesper-night','vesper-dawn','seven-ports','mentor','noticeboard','drawing-room'];
const scores=['vesper-nocturne','vesper-daybreak'];
const kinds=['artwork','caption','music','camera-pan','camera-shake','fade'];
const directions=['Up','Up right','Right','Down right','Down','Down left','Left','Up left'];
const allowedId=/^[a-z0-9][a-z0-9._-]{0,63}$/i;

export function timeline(id,rows) {
  if(!allowedId.test(id)) throw Error('Use 1–64 letters, digits, dots, underscores or dashes. Begin with a letter or digit.');
  if(!Array.isArray(rows) || !rows.length || rows.length>256) throw Error('Use between 1 and 256 cues.');
  return rows.map(({atMs,type,text,asset,value},i)=>{
    const cue={atMs,type};
    const invalid=message=>{throw Error(`Cue ${i+1} · ${message}`);};
    if(!Number.isInteger(atMs) || atMs<0 || atMs>600000) invalid('Choose a time within ten minutes.');
    if(!kinds.includes(type)) invalid('Unknown cue type. Use Advanced settings for custom cues.');
    if(type==='caption') {
      if(typeof text!=='string' || !text.trim() || text.length>240) invalid('Write a caption up to 240 characters.');
      cue.text=text;
    } else if(type==='music' || type==='artwork') {
      if(!(type==='music'?scores:art).includes(asset)) invalid('Choose a bundled asset.');
      cue.asset=asset;
    } else if(type==='camera-pan'){
      if(!Number.isInteger(value)||value<0||value>7) invalid('Choose a camera direction.');
      cue.value=value;
    } else if(type==='camera-shake'){
      if(!Number.isFinite(value)||value<1||value>10) invalid('Use a magnitude from 1 to 10.');
      cue.value=value;
    }
    return cue;
  }).sort((a,b)=>a.atMs-b.atMs);
}

function sample(dawn) {
  return [
    {atMs:0,type:'artwork',asset:art[+dawn]},
    {atMs:0,type:'music',asset:scores[+dawn]},
    {atMs:500,type:'caption',text:dawn?'The lamp is burning.':'The last lantern has gone dark.'},
    {atMs:3100,type:'caption',text:dawn?'From beyond the breakwater, an answering light.':'A bell rings out across the harbour.'},
    {atMs:6100,type:'fade'},
  ];
}

const stamp=t=>`${Math.floor(t/60000)}:${(t/1000%60).toFixed(2).padStart(5,'0')}`;
const media=id=>'/admin-assets/'+id+(art.includes(id)?'.webp':'.mp3');

export async function sceneEditor({host,esc,call,signal,setDirty,handle,notify,download}) {
  const settings=await call('GET','/api/nodeuo/settings');
  const scenes=settings.cinematics ?? {};
  const initial=Object.keys(scenes)[0] ?? 'vesper-night';
  host.innerHTML=`<div class="dir-row dir-action">
      <select aria-label="Load scene" data-pick></select><button data-new>New scene</button>
      <button data-export>Export JSON</button>
      <span class="dir-spacer"></span><button data-reset>Reset draft</button>
      <button data-publish class="primary">Publish timeline</button></div>
    <p data-status role="status"></p>
    <div class="dir-columns">
      <div>
        <div class="dir-screen">
          <div class="dir-image"></div><div class="dir-shade"></div>
          <span class="dir-label">Preview · <span data-score>Silent</span></span>
          <p data-caption></p>
        </div>
        <div class="dir-box dir-control">
          <div class="dir-row">
            <button data-play>▶ Play</button><button data-stop>Reset</button>
            <label><input type="checkbox" data-sound> Sound</label>
            <span class="dir-spacer"></span><output></output>
          </div>
          <div class="dir-track"><div data-marks></div>
            <input data-seek type="range" min="0" step="10" value="0" aria-label="Preview time">
          </div>
          <div class="dir-row"><label>Scene ID<input data-id maxlength="64" spellcheck="false"></label>
          <span class="dir-spacer"></span><button data-add>＋ Add cue at playhead</button></div>
          <p>Preview stays in this browser. Vesper uses vesper-night and vesper-dawn. The first visit to a council, a mentor or the commission board can play seven-ports, mentor or noticeboard respectively.</p>
        </div>
      </div>
      <div class="dir-box">
        <div class="dir-row"><div class="dir-label">Cue sheet</div><span class="dir-spacer"></span><button data-sort>Sort by time</button></div>
        <div data-rows></div><div data-edit></div>
      </div>
    </div>`;
  const $=sel=>host.querySelector(sel);
  const options=(list,current)=>list.map(v=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(v)}</option>`).join('');
  let id,selected,rows,baseline,dirty=false,playing=false,elapsed=0,raf=0,start=0;
  let activeImage='',music='',lastShake,ordered=[];
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const sound=new Audio();
  const seek=$('[data-seek]');
  function pause(){
    cancelAnimationFrame(raf);
    playing=false;
    sound.pause();
    $('[data-play]').textContent='▶ Play';
  }
  signal.addEventListener('abort',()=>{pause();sound.removeAttribute('src');},{once:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},{signal});
  function frame() {
    // All values are pure functions of time so dragging the playhead is reversible.
    const last=type=>ordered.findLast(c=>c.atMs<=elapsed && c.type===type);
    const image=last('artwork')?.asset;
    if(activeImage!==image) {
      activeImage=image;
      $('.dir-image').style.backgroundImage=art.includes(image)?`url("${media(image)}")`:'none';
    }
    const audio=last('music');
    const score=audio?.asset;
    const scoreLabel=scores.includes(score)?score:'Silent';
    if($('[data-score]').textContent!==scoreLabel)$('[data-score]').textContent=scoreLabel;
    const offset=(elapsed-(audio?.atMs??0))/1000;
    if (!scores.includes(score) || !$('[data-sound]').checked) {
      if(!sound.paused)sound.pause();
      music='';
    } else if (playing && audio!==music) {
      music=audio;
      sound.src=media(score);sound.currentTime=offset;
      sound.play().catch(error=>{if(!signal.aborted && error.name!=='AbortError')notify('Audio unavailable. Check the browser playback setting.',true);});
    }
    const fade=last('fade');
    const shade=fade && elapsed-fade.atMs<700 && !reduced.matches ? .36 : 0;
    $('.dir-shade').style.opacity=String(shade);
    const caption=last('caption');
    const message=caption && elapsed-caption.atMs<6200 && (!fade || caption.atMs>fade.atMs) ? caption.text : '';
    if($('[data-caption]').textContent!==message)$('[data-caption]').textContent=message;
    $('[data-caption]').style.opacity=String(1-shade);
    const pan=last('camera-pan');
    const phase=pan ? (elapsed-pan.atMs)/3600 : -1;
    const angle=(pan?.value||0)*Math.PI/4;
    const drift=phase>=0 && phase<1 && !reduced.matches?Math.sin(phase*Math.PI)**2:0;
    $('.dir-image').style.translate=drift?`${-Math.sin(angle)*9*drift}px ${Math.cos(angle)*9*drift}px`:'none';
    const shake=last('camera-shake');
    if(playing && shake && shake!==lastShake && elapsed-shake.atMs<160 && !reduced.matches) {
      const px=Math.min(10,Math.max(0,shake.value|0));
      $('.dir-image').animate([{transform:`translateX(-${px}px)`},{transform:`translateX(${px}px)`}],{duration:75,iterations:4,direction:'alternate'});
    }
    lastShake=playing?shake:null;
    seek.value=String(elapsed);
    $('output').textContent=stamp(elapsed)+' / '+stamp(+seek.max);
  }
  function tick(time){
    elapsed=Math.max(0,Math.min(+seek.max,time-start));
    frame();
    if(elapsed>=+seek.max)pause();
    else raf=requestAnimationFrame(tick);
  }
  function jump(at) {pause(); elapsed=Math.min(+seek.max,Math.max(0,Number(at)||0)); music='';frame();}
  $('[data-play]').onclick=()=>{
    if(playing){pause();return;}
    if(elapsed>=+seek.max)elapsed=0;
    music='';playing=true;start=performance.now()-elapsed;
    $('[data-play]').textContent='Ⅱ Pause';
    frame();raf=requestAnimationFrame(tick);
  };
  $('[data-stop]').onclick=()=>jump(0);
  seek.oninput=()=>jump(+seek.value);
  $('[data-sound]').onchange=frame;
  const summary=cue=>cue.type==='caption'?cue.text:cue.type==='fade'?'700 ms':['artwork','music'].includes(cue.type)?cue.asset:cue.value;
  function paintList(){
    ordered=rows.filter(r=>Number.isFinite(r.atMs)).sort((a,b)=>a.atMs-b.atMs);
    const total=Math.max(1000,Math.min(600000,ordered.at(-1)?.atMs??0))+2500;
    seek.max=String(total);
    $('[data-rows]').innerHTML=rows.map((r,i)=>`<button class="dir-cue" data-index="${i}" aria-pressed="${selected===i}">
      <time>${Number.isFinite(r.atMs)?stamp(r.atMs):'—'}</time><strong>${esc(r.type)}</strong>
      <span>${esc(String(summary(r)??'').slice(0,72))}</span></button>`).join('');
    $('[data-marks]').innerHTML=rows.filter(r=>Number.isFinite(r.atMs)).map(r=>`<i style="left:${Math.min(100,Math.max(0,r.atMs/total*100))}%"></i>`).join('');
  }
  function changed(){
    pause();
    dirty=JSON.stringify([id,rows])!==baseline;
    setDirty(dirty);
    paintList();
    frame();
    notify(dirty?'Unsaved scene · preview only':'Draft reset.');
  }
  function paintCue() {
    paintList();
    const row=rows[selected];
    const root=$('[data-edit]');
    if(!row){root.replaceChildren();return;}
    const field=row.type==='caption'
      ?`<label>Caption<textarea rows="3" maxlength="240" data-field="text">${esc(row.text)}</textarea></label>`
      :['artwork','music'].includes(row.type)
        ?`<label>Bundled file<select data-field="asset">${options(row.type==='music'?scores:art,row.asset)}</select></label>`
        :row.type==='camera-pan'?`<label>Look towards · 3.6 s round trip<select data-field="value">${directions.map((d,i)=>`<option value="${i}" ${i===row.value?'selected':''}>${d}</option>`).join('')}</select></label>`
        :row.type==='fade'?'<p>Darken the frame for 700 ms. Clients with reduced motion skip this cue.</p>':
        `<label>Magnitude (1–10)<input data-field="value" type="number" step="0.1" value="${esc(row.value)}"></label>`;
    root.innerHTML=`<div class="dir-row"><label>Time in ms<input type="number" min="0" max="600000" data-field="atMs" value="${esc(row.atMs)}"></label>
      <label>Cue<select data-field="type">${options(kinds,row.type)}</select></label></div>${field}
      <div class="dir-row"><button data-copy>Duplicate</button><button data-delete>Remove</button></div>`;
    root.oninput=e=>{
      const key=e.target.dataset.field;
      if(!key)return;
      if(key==='type'){
        const type=e.target.value;
        rows[selected]={atMs:row.atMs,type,...({artwork:{asset:art[0]},music:{asset:scores[0]},caption:{text:''},fade:{value:1},'camera-shake':{value:4},'camera-pan':{value:2}})[type]};
        paintCue();
      } else row[key]=e.target.type==='number'?e.target.valueAsNumber:key==='value'?Number(e.target.value):e.target.value;
      changed();
      if(key==='atMs')jump(row.atMs);
    };
    $('[data-copy]').onclick=()=>insert({...row,atMs:Math.min(600000,row.atMs+1000)});
    $('[data-delete]').onclick=()=>{
      rows.splice(selected,1);selected=Math.max(0,selected-1);
      changed();paintCue();
    };
  }
  function insert(row){
    if(rows.length>=256){notify('Limit reached · 256 cues.',true);return;}
    selected=rows.push(row)-1;
    changed();paintCue();jump(row.atMs);
    $('[data-rows]').lastElementChild?.scrollIntoView({block:'nearest'});
  }
  function load(key) {
    id=key;
    selected=0;
    const bundled=['vesper-night','vesper-dawn','seven-ports','mentor','noticeboard'];
    const intro={'seven-ports':'A bell calls the council to order.',mentor:'Every maker leaves a mark.',
      noticeboard:'The edge of the paper bears a guild seal.'};
    rows=Object.hasOwn(scenes,id)?structuredClone(scenes[id]):Object.hasOwn(intro,id)?[
      {atMs:0,type:'artwork',asset:id},{atMs:500,type:'caption',text:intro[id]},
      {atMs:900,type:'camera-pan',value:1},{atMs:5500,type:'fade'},
    ]:sample(id==='vesper-dawn');
    baseline=JSON.stringify([id,rows]);
    dirty=false;setDirty(false);
    $('[data-pick]').innerHTML=options([...new Set([...Object.keys(scenes),...bundled,id])],id);
    $('[data-id]').value=id;
    paintCue();jump(0);
    notify(Object.hasOwn(scenes,key)?`Published · revision ${settings.revision}`:'Starter scene · private preview');
  }
  $('[data-id]').oninput=e=>{id=e.target.value;changed();};
  $('[data-rows]').onclick=e=>{
    const button=e.target.closest('[data-index]');
    if(!button)return;
    selected=+button.dataset.index;paintCue();jump(rows[selected].atMs);
  };
  $('[data-sort]').onclick=()=>{
    const row=rows[selected];
    rows.sort((a,b)=>a.atMs-b.atMs);selected=Math.max(0,rows.indexOf(row));changed();paintCue();
  };
  $('[data-add]').onclick=()=>insert({type:'caption',text:'',atMs:Math.min(600000,Math.round(elapsed))});
  const canLeave=()=>!dirty || window.confirm('Discard changes to this scene?');
  $('[data-pick]').onchange=e=>{
    if(!canLeave()){e.target.value=JSON.parse(baseline)[0];return;}
    load(e.target.value);
  };
  $('[data-new]').onclick=()=>{
    if(!canLeave())return;
    let i=1;while(Object.hasOwn(scenes,'scene-'+i))i++;
    load('scene-'+i);rows=[];insert({atMs:0,type:'caption',text:''});
  };
  $('[data-reset]').onclick=()=>{
    if(!canLeave())return;
    const original=JSON.parse(baseline)[0];
    load(original);
  };
  $('[data-export]').onclick=handle(()=>download(id+'.json',{[id]:timeline(id,rows)}));
  $('[data-publish]').onclick=handle(async()=>{
    pause();
    if(!Number.isInteger(settings.revision))throw Error('Settings provider unavailable.');
    const cues=timeline(id,rows);
    if(!Object.hasOwn(scenes,id) && Object.keys(scenes).length>=128)throw Error('Limit reached · 128 scenes.');
    if(!window.confirm(`${Object.hasOwn(scenes,id)?'Replace':'Publish'} scene “${id}” with ${cues.length} cues on the live shard?`))return;
    host.inert=true;
    try {
      const result=await call('PUT','/api/nodeuo/settings',{expectedRevision:settings.revision,cinematics:{...scenes,[id]:cues}});
      if(!result.ok || !Object.hasOwn(result.cinematics??{},id))throw Error(result.message || 'Publication was not approved.');
      settings.revision=result.revision;
      scenes[id]=result.cinematics[id];
      load(id);
    } finally {host.inert=false;}
  });
  load(initial);
}
