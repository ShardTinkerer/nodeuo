import {$,esc,icon,basename} from './elements.js';

const chips=items=>items?.map(value=>`<code>${esc(value)}</code>`).join('')||'';
const jump=row=>`<button data-jump="${row.line}"><small>${row.line}</small><span>${esc(row.name)}</span></button>`;
const link=path=>`<button data-open="${esc(path)}" title="${esc(path)}">${icon('code')}<span>${esc(path)}</span></button>`;
const ref=path=>`<button data-explain="${esc(path)}">${icon('api')}<span>${esc(path)}</span></button>`;

export function inspect(file,live) {
  const info=file.inspection??{}, row=live??info;
  const registrations=file.flow?[file.flow.trigger, file.flow.region??file.flow.id]:
    [...info.commands??[],...info.itemScripts??[],...info.ai??[],...(info.regions??[]).map(r=>r.hook+' · '+r.region),...info.events??[],...info.hooks??[]];
  const section=(name,body)=>body?'<h3>'+name+'</h3>'+body:'';
  const dependencies=new Set(info.imports?.map(edge=>edge.target).filter(path=>path&&!path.startsWith('../')));
  const external=(info.imports??[]).filter(edge=>!edge.target||edge.target.startsWith('../')).map(edge=>edge.specifier);
  if(!file.dirty) for(const path of row.dependencies??[])dependencies.add(path);
  const links=[...dependencies].map(link).join('');
  const dependents=row.dependents?.map(link).join('');
  $('outline').innerHTML=`<div class="summary"><small>${esc(info.type??'JavaScript')} · ${esc(info.role??'draft')}</small>
    <h3>${esc(basename(file.path))}</h3>
    <span class="${row.loaded?'pass':''}">${row.loaded?'Loaded on shard':file.hash?'On disk':'New draft'}</span></div>
    ${section('Bindings',chips(registrations))}
    ${section('Outline',info.outline?.map(jump).join(''))}
    ${section('Imports',links)}
    ${section('External imports',chips(external))}
    ${section('Used by',dependents)}
    ${section('Scripting API',info.api?.map(ref).join(''))}`;
  if(file.mode!=='graph')return;
  $('graph').innerHTML=`<div class="diagram">
    <div class="eyebrow">Module graph</div><h2>${esc(basename(file.path))}</h2>
    <p>Direct dependencies and callers in the script catalogue. The right column follows the files saved on disk.</p>
    <div class="network">
      <section><h3>Imports · ${dependencies.size}</h3>${links||'<p>No local imports</p>'}</section>
      <section class="subject">${icon('layers')}<h3>${esc(file.path)}</h3>
        ${chips(registrations)}<button data-jump="1">View source ${icon('arrow')}</button></section>
      <section><h3>Used by · ${row.dependents?.length??0}</h3>${dependents||'<p>No known callers</p>'}</section>
    </div>
    ${section('API calls',info.api?.map(ref).join(''))}
    </div>`;
}
