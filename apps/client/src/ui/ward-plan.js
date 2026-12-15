import './styles/ward-plan.css';

export function destinations({decorations},rule) {
  const source=decorations.find(it=>it.serial===rule.targets[0]);
  if (!source || rule.targets.length!==1) return [];
  return decorations.filter(it=>{
    const length=Math.abs(it.x-source.x)+Math.abs(it.y-source.y);
    return it.z===source.z && (it.x===source.x||it.y===source.y) && length>=2 && length<=11;
  });
}

// Derive edges from the same one-based seal references stored by HouseWards.
// All changes live in a transaction-local copy until Apply, then the normal
// book validator and revision-checked Bind operation remain authoritative.
const isDoor=r=>r.form==='shelf'||r.form==='lock';
export function planIssues(rules, decorations) {
  const available = new Set(decorations.map(d=>d.serial));
  return rules.map((r,i)=>{
    const source = r.after ? rules[r.after-1] : null;
    if (r.after && (r.after>i || !source?.trial || r.effect==='veil')) return 'Needs an earlier trial';
    if (!r.enabled) return '';
    if (source && !source.enabled) return 'Source is paused';
    if (r.form==='moongate' && !r.passage) return 'Choose a destination';
    if (r.passage && ((r.form!=='moongate' && (!source || r.effect!=='awaken')) || r.trial ||
        !destinations({decorations:decorations.filter(d=>!d.door)},r).some(d=>d.serial===r.passage))) return 'Choose a valid passage';
    if (isDoor(r)&&r.targets.length!==1) return 'Choose one door';
    if (r.effect !== 'veil' &&  (!r.targets.length || r.targets.some(id=>!available.has(id)))) return 'Choose a decoration';
    return '';
  });
}

function node(parent,tag,text='',cls='') {
  const n=document.createElement(tag);
  n.textContent=text;
  if (cls) n.className=cls;
  parent.append(n);
  return n;
}
function action(parent,text,fn,selected) {
  const btn=node(parent,'button',text);
  btn.type='button';
  btn.onclick=fn;
  if (selected!=null) btn.setAttribute('aria-pressed',String(selected));
  return btn;
}
export function editWardPlan(editor) {
  const decorations=[...editor.book.decorations,...(editor.book.doors??[]).map(d=>({...d,door:true}))];
  const rules=structuredClone(editor.rules);
  let current=editor.index;
  let height=decorations.find(d=>rules[current]?.targets.includes(d.serial))?.z??decorations[0]?.z??0;
  let chosen=null;
  const root=node(document.body,'dialog','','ward-plan');
  root.setAttribute('aria-label','Enchantment plan');
  root.onkeydown=root.onkeyup=e=>e.stopPropagation();
  const close=()=>{ root.close();root.remove();editor.plan=null; };
  editor.plan={close};
  root.oncancel=e=>{e.preventDefault();close();};
  const header=node(root,'header');
  const title=node(header,'div');
  node(title,'small','ARCANE CODEX   /   HOUSE MAGIC');
  node(title,'h2',editor.book.houses.find(h=>h.id===editor.book.houseId)?.name||'Practice chamber');
  action(header,'Discard',close);
  const body=node(root,'div','','wp-body');
  const tree=node(body,'aside');
  const details=node(body,'section');
  const footer=node(root,'footer');
  const status=node(footer,'span');
  status.setAttribute('role','status');
  const apply=action(footer,'Apply to draft',()=>{
    if (planIssues(rules,decorations).some(Boolean)) return;
    close();
    editor.rules=rules;
    editor.index=current;
    editor.mark();
    editor.notice='Plan updated. Bind to house to publish your changes.';
    editor.render();
  });
  const zs=[...new Set(decorations.map(d=>d.z??0))].sort((a,b)=>a-b);

  function paint() {
    const rule=rules[current];
    const issues=planIssues(rules,decorations);
    apply.disabled=issues.some(Boolean);
    status.textContent=issues.find(Boolean)||'Your draft stays local until you bind it to the house.';
    tree.replaceChildren();
    node(tree,'small','TRIAL SEQUENCE');
    for (const [i,r] of rules.entries()) {
      if (r.after) node(tree,'div','↳   seal '+r.after,'wp-edge');
      const b=action(tree,'',()=>{current=i;chosen=null;draw();},i===current);
      node(b,'strong',String(i+1).padStart(2,'0')+'    '+r.name);
      node(b,'span',issues[i]||(!r.enabled?'Paused':(r.trial?'Trial · '+r.trial.voices+' voices':r.form)+'   /   '+r.when));
    }
    const toolbar=node(details,'header');
    node(toolbar,'h3',rule.name);
    action(toolbar,rule.enabled?'Active':'Paused',()=>{rule.enabled=!rule.enabled;draw();},rule.enabled);
    if (current && rule.effect!=='veil') {
      const strip=node(details,'div','','wp-links');
      node(strip,'span','Requires');
      action(strip,'No seal',()=>{delete rule.after;if (rule.form!=='moongate') delete rule.passage;draw();},!rule.after);
      rules.slice(0,current).forEach((prev,j)=>{
        if (!prev.trial) return;
        const b=action(strip,'Seal '+(j+1),()=>{rule.after=j+1;draw();},rule.after===j+1);
        b.title=prev.name;
      });
    }
    if (rule.passage) {
      const strip=node(details,'div','','wp-links');
      const marker=decorations.find(d=>d.serial===rule.passage);
      node(strip,'span','Arrival · '+(marker?.name||'Missing marker'));
      action(strip,'Clear passage',()=>{delete rule.passage;draw();});
    }
    if (rule.effect==='veil') {
      node(details,'p','This illusion covers the whole building for outsiders. It cannot require a trial or change access permissions.');
      return;
    }
    const levels=node(details,'div','','wp-links');
    node(levels,'span',rule.targets.length+' / 12 objects');
    for (const z of zs) action(levels,'Z '+z,()=>{height=z;chosen=null;draw();},height===z);
    const floor=decorations.filter(d=>(d.z??0)===height);
    if (!floor.length) {
      node(details,'p','Lock down decorations and reload the house to place them here.');
      return;
    }
    const plan=node(details,'div','','wp-map');
    const cells=new Map();
    for (const d of floor) {
      const key=d.x+','+d.y;
      if (!cells.has(key)) cells.set(key,{u:d.x-d.y,v:d.x+d.y,items:[]});
      cells.get(key).items.push(d);
    }
    const all=[...cells.values()];
    const us=all.map(c=>c.u), vs=all.map(c=>c.v);
    const minU=Math.min(...us), minV=Math.min(...vs);
    const size=Math.max(7,Math.max(...us)-minU,Math.max(...vs)-minV);
    // Avoid a giant layout from malformed coordinates. A house has a bounded footprint.
    if (size>80 || !Number.isFinite(size)) {
      plan.remove();node(details,'p','The house coordinates are invalid. Reload this property.');return;
    }
    const inner=node(plan,'div','','wp-floor');
    inner.style.width=Math.max(420,(size+2)*32)+'px';
    inner.style.height=Math.max(216,(size+2)*18)+'px';
    const cx=(Math.max(...us)+minU)/2,cy=(Math.max(...vs)+minV)/2;
    const points=all.map(cell=>({cell,x:parseInt(inner.style.width)/2+(cell.u-cx)*32,y:parseInt(inner.style.height)/2+(cell.v-cy)*18}));
    const contains=(cell,r)=>cell.items.some(d=>r.targets.includes(d.serial));
    const first=r=>points.find(p=>contains(p.cell,r));
    for (const r of rules) {
      if (!r.after || !rules[r.after-1]) continue;
      const start=first(rules[r.after-1]);
      if (!start) continue;
      for (const end of points) {
        if (start===end||!contains(end.cell,r)) continue;
        const line=node(inner,'i','','wp-thread');
        Object.assign(line.style,{left:start.x+'px',top:start.y+'px',width:Math.hypot(end.x-start.x,end.y-start.y)+'px',
          transform:'rotate('+Math.atan2(end.y-start.y,end.x-start.x)+'rad)'});
      }
    }
    const arrivals=points.find(p=>p.cell.items.some(d=>d.serial===rule.passage));
    const origin=first(rule);
    if (arrivals && origin) {
      const line=node(inner,'i','','wp-thread wp-passage');
      const dx=arrivals.x-origin.x,dy=arrivals.y-origin.y;
      Object.assign(line.style,{left:origin.x+'px',top:origin.y+'px',width:Math.hypot(dx,dy)+'px',
        transform:'rotate('+Math.atan2(dy,dx)+'rad)'});
    }
    for (const {cell,x,y} of points) {
      const linked=rules.flatMap((r,i)=>contains(cell,r)?[i+1]:[]);
      const b=action(inner,linked.length?linked.join('·'):'+',()=>{chosen=cell.items[0].serial;draw();},contains(cell,rule));
      if (cell.items.some(d=>d.serial===chosen)) b.setAttribute('aria-current','true');
      if (cell===arrivals?.cell) b.textContent='✦';
      b.title=cell.items.map(d=>d.name).join(' / ');
      b.setAttribute('aria-label','Inspect '+b.title+' at '+cell.items[0].x+', '+cell.items[0].y);
      Object.assign(b.style,{left:x+'px',top:y+'px'});
    }
    const active=all.find(c=>c.items.some(d=>d.serial===chosen))||first(rule)?.cell||all[0];
    const eligible=editor.book.passages && (rule.form==='moongate'||rule.effect==='awaken' && rule.after) && !rule.trial ?
      destinations(editor.book,rule) : [];
    for (const d of active.items) {
      const line=node(details,'div','','wp-links');
      node(line,'span',d.name+'   ·   '+d.x+', '+d.y);
      const has=rule.targets.includes(d.serial);
      if (eligible.includes(d)) action(line,'Set arrival',()=>{rule.passage=d.serial;draw();},rule.passage===d.serial);
      if (!d.door && rule.trigger) action(line,'Set sensor',()=>{rule.trigger.anchor=d.serial;draw();},rule.trigger.anchor===d.serial);
      if (!d.door && rule.exhibits && !has) {
        const linked=rule.exhibits.includes(d.serial);
        action(line,linked?'Remove exhibit':'Show in frame',()=>{
          if (linked) rule.exhibits=rule.exhibits.filter(id=>id!==d.serial);
          else rule.exhibits.push(d.serial);
          if (rule.radiusTiles&&!rule.exhibits.includes(rule.camera)) rule.camera=rule.exhibits[0];
          draw();
        },linked).disabled=!linked&&rule.exhibits.length>=12;
        if (linked&&rule.radiusTiles) action(line,'Centre here',()=>{rule.camera=d.serial;draw();},rule.camera===d.serial);
      }
      if (!!d.door!==isDoor(rule)) continue;
      action(line,has?'Unlink object':'Link object',()=>{
        chosen=d.serial;
        if (has) rule.targets=rule.targets.filter(id=>id!==d.serial);
        else if (isDoor(rule)) rule.targets=[d.serial];
        else if (rule.targets.length<12) rule.targets.push(d.serial);
        draw();
      },has).disabled=!!rule.passage || rule.exhibits?.includes(d.serial) || (!has&&rule.targets.length>=12);
    }
    node(details,'p',eligible.length
      ? 'Select an aligned marker 2–11 tiles away to set an arrival. The green line shows the intended passage. Keep the lane beside the markers clear.'
      : 'Select a point to inspect it. Numbers identify the rules bound to that object. Gold lines lead from a trial to its dependent objects on this floor.');
  }
  function draw() {
    const scroll=details.querySelector('.wp-map');
    const x=scroll?.scrollLeft,y=scroll?.scrollTop,treeY=tree.scrollTop;
    details.replaceChildren();
    paint();
    tree.scrollTop=treeY;
    const map=details.querySelector('.wp-map');
    if (map) {
      map.scrollLeft=x??(map.scrollWidth-map.clientWidth)/2;
      map.scrollTop=y??(map.scrollHeight-map.clientHeight)/2;
    }
  }
  root.showModal();
  draw();
}
