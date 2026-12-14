import {$,esc,dialog,toast} from './elements.js';

export function referenceView({insert,hasFile}) {
  let records=[], selected='', query='', category='', visible=32;
  const card=(row,compact)=>`
    <div class="detail">
      <small>${esc(row.group)} · ${esc(row.kind)}</small>
      <h3>${esc(row.signature||row.path)}</h3>
      <p>${esc(row.description)}</p>
      ${row.example?`<pre>${esc(row.example)}</pre>`:''}
      <div class="ref-tools">
        <button data-copy="${esc(row.path)}">Copy</button>
        ${hasFile()?`<button data-insert="${esc(row.path)}">${compact?'Insert':'Insert in source'}</button>`:''}
      </div>
      <p class="location">${esc(row.source)} · L${row.line}</p>
    </div>`;
  function groups() {
    const map=new Map();
    for(const entry of records) map.set(entry.group,(map.get(entry.group)??0)+1);
    return '<option value="">All categories</option>'+[...map.entries()].sort(([a],[b])=>a.localeCompare(b))
      .map(([name,n])=>`<option value="${esc(name)}">${esc(name)} (${n})</option>`).join('');
  }
  function render(full=false) {
    const list=$(full?'symbols':'api-results');
    if(!list) return;
    const q=query.toLowerCase(), words=q.trim().split(/\s+/);
    const matches=records.filter(row=>(!category||row.group===category)&&words.every(part=>row.search.includes(part)));
    if(q) matches.sort((a,b)=>Number(b.path.toLowerCase().startsWith(q))-Number(a.path.toLowerCase().startsWith(q)));
    if(!matches.some(row=>row.path===selected)) selected=matches[0]?.path;
    const active=matches.find(row=>row.path===selected);
    const top=list.scrollTop;
    list.innerHTML=`<div class="matches">${matches.length.toLocaleString()} symbols</div>`+matches.slice(0,visible).map(row=>
      `<button class="symbol ${selected===row.path?'active':''}" data-symbol="${esc(row.path)}"><span>${esc(row.path)}</span><small>${esc(row.kind)}</small></button>
      ${!full&&selected===row.path?card(row,true):''}`).join('')+(matches.length>visible?'<button data-more>Show more</button>':'');
    list.scrollTop=top;
    if(full) $('ref-card').innerHTML=active?card(active,false):'<p>No matching symbols.</p>';
  }
  function bind(full) {
    const input=$(full?'reference-query':'api-query'),filter=$(full?'reference-group':'api-group');
    filter.innerHTML=groups();
    filter.value=category;input.value=query;
    input.oninput=filter.onchange=()=>{
      query=input.value;category=filter.value;visible=32;
      $(full?'symbols':'api-results').scrollTop=0; render(full);
    };
    render(full);
  }
  document.addEventListener('click',async event=>{
    const target=event.target.closest('button');
    if (!target) return;
    const {copy,insert:paste,symbol,more}=target.dataset;
    const full=!!target.closest('#modal');
    if(symbol) {selected=symbol; render(full); return;}
    if(more!==undefined) {visible+=64;render(full);return;}
    if(!copy&&!paste) return;
    const row=records.find(entry=>entry.path===(copy||paste));
    if(!row)return;
    const text=row.example||row.path;
    if(copy) {
      try { await globalThis.navigator.clipboard.writeText(text); target.textContent='Copied'; }
      catch {target.textContent='Select the example to copy';}
    } else {
      if(!hasFile()) return toast('Open a script first.');
      if(full) $('modal').close();
      insert(text);
    }
  });
  return {
    entries:()=>records,
    set(rows) {
      records=rows.map(row=>({...row,search:[row.path,row.signature,row.description,row.group].join(' ').toLowerCase()}));
      bind(false);
      if ($('modal').open&&$('symbols')) bind(true);
    },
    side(symbol='') {
      if(symbol){query=selected=symbol;category='';visible=32;}
      bind(false);
      if(symbol) $('api-results').scrollTop=0;
    },
    open() {
      dialog('Scripting API',`<div class="ref-search">
        <input id="reference-query" type="search" aria-label="Search reference" placeholder="Find a function, property or argument…">
        <select id="reference-group" aria-label="Category"></select></div>
        <div class="ref-layout"><div class="scroll" id="symbols"></div><div class="scroll" id="ref-card"></div></div>
        <p class="help">Ctrl+Space completes API paths in source. F1 opens a symbol. <a href="/docs" target="_blank" rel="noopener">Read the Scriptbook ↗</a></p>`,true);
      bind(true);$('reference-query').focus();
    },
  };
}
