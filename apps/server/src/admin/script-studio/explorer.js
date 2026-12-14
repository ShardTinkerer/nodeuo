import {$,esc,icon,basename,toast} from './elements.js';

export function explorer({request,open,current}) {
  let index=[],searchTimer,requestId=0;
  let folders=new Set(['authored','commands']);
  const root=$('scripts');
  function mark() {
    for(const node of root.querySelectorAll('[data-file]')) node.classList.toggle('active',node.dataset.file===current());
  }
  function focus() {
    mark();
    const selected=root.querySelector('button.active');
    if(!selected)return;
    for(let folder=selected.closest('details');folder;folder=folder.parentElement.closest('details'))folder.open=true;
    selected.scrollIntoView({block:'nearest'});
  }
  function paint() {
    clearTimeout(searchTimer);
    const id=++requestId;
    const q=$('search').value.toLowerCase().trim(), filter=$('filter').value;
    const files=index.filter(r=>!filter|| (filter==='@live'?r.loaded:filter==='@helper'?r.role==='helper':r.type===filter));
    const count=(n,suffix=' scripts')=>{$('file-count').textContent=n+suffix;};
    if($('find-body').ariaPressed==='true') {
      root.innerHTML='<p class="muted">'+(q.length<2?'Type at least two characters.':'Searching files…')+'</p>';
      count(files.length);
      if(q.length<2)return;
      searchTimer=setTimeout(async()=>{
        try {
          const {results,truncated}=await request('search?q='+encodeURIComponent(q)+'&filter='+encodeURIComponent(filter));
          if(id!==requestId)return;
          root.innerHTML=results.map(r=>`<button class="hit" data-file="${esc(r.file)}" data-line="${r.line}">
            <b>${esc(r.file)} · ${r.line}</b><span>${esc(r.text)}</span></button>`).join('')||'<p class="muted">No matches.</p>';
          count(results.length,truncated?'+ matches':' matches');mark();
        }catch(error){if(id===requestId)toast(error.message,'error');}
      },260);
      return;
    }
    const tree=()=>({dirs:new Map(),rows:[],n:0});
    const top=tree();
    for(const row of files) {
      if(q&&![row.path,...row.events,...row.commands,...row.ai,...row.itemScripts].some(s=>s.toLowerCase().includes(q)))continue;
      let p=top;p.n++;
      for(const folder of row.path.split('/').slice(0,-1)){
        if(!p.dirs.has(folder))p.dirs.set(folder,tree());
        p=p.dirs.get(folder);p.n++;
      }
      p.rows.push(row);
    }
    function render(node,prefix='') {
      return [...node.dirs.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([dir,child])=>{
        const key=prefix+dir;
        return `<details data-folder="${esc(key)}" ${q||folders.has(key)?'open':''}>
          <summary>${icon('down')}${icon('folder')}<span>${esc(dir)}</span><small>${child.n}</small></summary>
          <div class="nest">${render(child,key+'/')}</div></details>`;
      }).join('')+node.rows.map(r=>`<button data-file="${esc(r.path)}" title="${esc(r.path)} · ${esc(r.role)}">
        ${icon(r.type)}<span>${esc(basename(r.path))}</span>${r.loaded?'<i title="Loaded"></i>':''}</button>`).join('');
    }
    root.innerHTML=render(top)||'<p class="muted">No matching scripts.</p>';count(top.n);mark();
  }
  root.addEventListener('toggle',event=>{
    if($('search').value.trim())return;
    const {folder}=event.target.dataset;
    if(folder)folders[event.target.open?'add':'delete'](folder);
  },true);
  root.onclick=event=>{
    const row=event.target.closest('button');
    if(row)open(row.dataset.file,Number(row.dataset.line));
  };
  $('collapse').onclick=()=>{folders=new Set();for(const el of root.querySelectorAll('details'))el.open=false;};
  $('find-body').onclick=()=>{
    $('find-body').ariaPressed=String($('find-body').ariaPressed!=='true');
    $('search').placeholder=$('find-body').ariaPressed==='true'?'Search source…':'Find a script…';
    $('search').focus();paint();
  };
  $('search').oninput=$('filter').onchange=paint;
  return {focus,mark,set(catalog) {
    index=catalog.scripts;
    const select=$('filter'),old=select.value;
    select.length=3;
    for(const type of [...new Set(index.map(r=>r.type))].sort()) select.add(new globalThis.Option(type,type));
    if([...select.options].some(o=>o.value===old))select.value=old;
    paint();
  }};
}

export function templates(create) {
  let selected,types;
  function choose(id) {
    const t=types.find(t=>t.id===id);
    selected=t.id;
    for(const el of $('types').children)el.ariaPressed=String(el.dataset.type===id);
    $('form-name').textContent=t.label;
    $('form-hint').textContent=t.description;
    $('access-field').hidden=$('aliases-field').hidden=id!=='command';
    $('mobile-field').hidden=id!=='mobile';
    $('region-field').hidden=id!=='region';
    $('interval-field').hidden=id!=='service';
    $('events-field').hidden=id!=='event';
    $('hooks').innerHTML=['ai','command','service'].includes(id)?'':'<h3>Hooks</h3>'+t.hooks.map((hook,i)=>
      `<label class="inline"><input type="checkbox" value="${esc(hook)}" ${i===0||id==='region'?'checked':''}>${esc(hook)}</label>`).join('');
    $('form-error').textContent='';
    if(globalThis.innerWidth<900)$('form').scrollIntoView({block:'start'});
  }
  $('types').onclick=e=>{const el=e.target.closest('button');if(el)choose(el.dataset.type);};
  $('generate').onclick=async()=>{
    const val=id=>$(id).value.trim(),list=id=>val(id).split(',').map(s=>s.trim()).filter(Boolean);
    const hooks=[...$('hooks').querySelectorAll('input:checked')].map(e=>e.value);
    $('form-error').textContent='';
    try {
      await create({type:selected,id:val('id'),label:val('label'),description:val('description'),message:val('message'),
        access:val('access'),mobileKind:val('mobile-kind'),region:val('region'),intervalMs:Number(val('interval')),
        hooks,eventNames:[...hooks,...list('events')],aliases:list('aliases')});
    } catch(error){$('form-error').textContent=error.message;}
  };
  return data=>{
    $('regions').innerHTML=data.live.regions.map(r=>`<option value="${esc(r)}"></option>`).join('');
    if(types)return;
    types=data.types;
    const hints={item:'Use & equipment',mobile:'Combat & lifecycle',ai:'NPC decisions',command:'Aliases & access',region:'Enter & leave',event:'Shard events',service:'Recurring tasks'};
    $('types').innerHTML=types.map(t=>`<button data-type="${t.id}">${icon(t.id)}<span>${esc(t.label)}<small>${hints[t.id]}</small></span></button>`).join('');
    choose('command');
    $('home').scrollTop=0;
  };
}
