// The preview holds a fixed slice. No game API, player serial or world-mutating
// function is available to its input handlers.
const directions = [[1,0],[0,1],[-1,0],[0,-1],[1,-1],[-1,1],[1,1],[-1,-1]];
const pointKey = ({x,y,z}) => `${x}/${y}/${z}`;
const coord = (x,y) => `${x}|${y}`;

export function makeWalkPreview(createMovement, snapshot, tiledata, patch, mode) {
  const {facet,x:x0,y:y0,w,h,tiles,cells,walk} = snapshot;
  if (!walk || !cells || !(tiles?.length === w*h) || w>64 || h>64 || !tiledata?.land?.length) {
    throw Error('Incomplete geometry. Reload this part of the map.');
  }
  const inBounds = (x,y) => x>=x0 && x<x0+w && y>=y0 && y<y0+h;
  const key = (x,y) => coord(x-x0,y-y0);
  const draft = mode!=='published';
  const removed = new Set(draft ? patch.removes : []);
  const terrain = tiles.map(([tileId,z]) => ({tileId,z}));
  if (draft) for (const {x,y,tileId,z} of patch.land) {
    if (inBounds(x,y)) terrain[(y-y0)*w+x-x0]={tileId,z};
  }
  const statics = new Map(), floors = new Map(), solids = new Map();
  for (const [k,rows] of Object.entries(cells)) {
    const fixed = rows.filter(r=>r.source==='static' || (mode==='art' && r.editable && !removed.has(r.serial)));
    if (fixed.length) statics.set(k,fixed);
  }
  // Decorations placed by the editor become runtime items. Their tile flags
  // can still block a client's own prediction, so show this as a separate lens.
  if (mode==='art') for (const {x,y,itemId,z} of patch.adds) {
    if (!inBounds(x,y)) continue;
    const k=key(x,y);
    if (!statics.has(k)) statics.set(k,[]);
    statics.get(k).push({tileId:itemId,z});
  }
  for (const [k,rows] of Object.entries(walk)) {
    const active = rows.filter(r=>!removed.has(r.serial));
    floors.set(k,active.filter(r=>r.surface));
    solids.set(k,active.filter(r=>r.solid || r.door));
  }
  const empty=[];
  const provider = {
    landAt: (_,x,y)=>inBounds(x,y) ? terrain[(y-y0)*w+x-x0] : null,
    staticsAt: (_,x,y)=>statics.get(key(x,y)) ?? empty,
  };
  const engine = createMovement(provider,()=>tiledata);
  engine.setRuntimeSolidAt((_,x,y)=>solids.get(key(x,y)) ?? empty);
  engine.setRuntimeSurfaceAt((_,x,y)=>floors.get(key(x,y)) ?? empty);
  function step(pos,dx,dy) {
    const x=pos.x+dx, y=pos.y+dy;
    if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.max(Math.abs(dx),Math.abs(dy))!==1 ||
        !inBounds(x,y) || !inBounds(pos.x,pos.y)) return null;
    const z=engine.resolveStep(facet,pos.x,pos.y,pos.z,x,y);
    return z==null ? null : {x,y,z};
  }
  function spawn({x,y,z}) {
    if (!inBounds(x,y)) return null;
    const standing=engine.findStandingZ(facet,x,y,z);
    if (standing==null) return null;
    // The login resolver deliberately accepts water when no candidates exist.
    // Probe the destination with the walk resolver before marking it accessible.
    const real=engine.resolveStep(facet,x,y,standing,x,y);
    return real==null ? null : {x,y,z:real};
  }
  return {spawn,step};
}

// Search by x/y/z, not just x/y. A bridge and the path beneath it can belong
// to different components. Order is stable so a route can be replayed.
export function scanPaths(preview, origin, limit=5000) {
  const start = preview.spawn(origin);
  const queue=start?[start]:[], parents=new Map(), points=new Map();
  if (start) points.set(pointKey(start),start);
  let truncated=false;
  search: for (let i=0;i<queue.length;i++) {
    for (const [dx,dy] of directions) {
      const next=preview.step(queue[i],dx,dy);
      if (!next || points.has(pointKey(next))) continue;
      if (points.size>=limit) {truncated=true;break search;}
      parents.set(pointKey(next),queue[i]);
      points.set(pointKey(next),next);
      queue.push(next);
    }
  }
  function route(target) {
    const result=[];
    for (let p = points.get(pointKey(target)); p; p=parents.get(pointKey(p))) result.push(p);
    return result.reverse();
  }
  return {points,route,truncated};
}

function saveReport(data) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download='nodeuo-walk-report.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export async function playFromHere({ed,origin,api,tiledata,project,createMovement,halfWidth}) {
  const source=document.getElementById('cv');
  const dialog=document.createElement('dialog');
  dialog.className='editor-modal walk-preview';
  dialog.setAttribute('aria-labelledby','walk-title');
  dialog.innerHTML=`<header><h2 id="walk-title">Play from here</h2>
    <small>Private walk test · local copy</small><button data-close>Exit ⎋</button></header>
    <div class="walk-stage"><canvas tabindex="0" aria-label="Click a tile to find a path"></canvas>
      <aside><div class="walk-label">Movement</div>
      <select aria-label="Geometry" data-mode>
        <option value="draft">Server + draft</option>
        <option value="published">Published server</option>
        <option value="art">Draft + decoration flags</option>
      </select>
      <p data-hint></p><button data-reset>Back to start</button>
      <label><input data-cover type="checkbox" checked> Reachable ground</label>
      <div class="walk-label">Atmosphere preview</div>
      <label>Local hour <output>14</output><input type="range" min="0" max="23" value="14"></label>
      <select aria-label="Weather" data-weather><option value="clear">Clear</option><option value="fog">Fog</option><option value="rain">Rain</option></select>
      <div class="walk-label">Route check</div>
      <p data-result role="status">Reading collision geometry…</p>
      <p data-stats></p><button data-save disabled>Export route report</button>
      <p>Click a tile to walk. Use arrows, WASD or Q, E, Z, C. The view and walk rules are frozen for this session.</p>
      </aside></div>`;
  const $=selector=>dialog.querySelector(selector);
  document.body.append(dialog);
  const controller=new AbortController();
  const canvas=$('canvas'), ctx=canvas.getContext('2d');
  const base=document.createElement('canvas');
  const overlay=document.createElement('canvas');
  overlay.width=base.width=canvas.width=source.width;
  overlay.height=base.height=canvas.height=source.height;
  canvas.style.setProperty('--walk-ratio',canvas.width/Math.max(1,canvas.height));
  base.getContext('2d').drawImage(source,0,0);
  const {facet,zoomLevel:scale,cx,cy,sliceX0:x,sliceY0:y,sliceW:w,sliceH:h}=ed;
  const patch=ed.pendingSnapshot(), tiles=ed.publishedTiles, cam=project(cx,cy,0);
  const scene={...ed,view:{...ed.view},opacity:{...ed.opacity,terrain:1},showItems:true,showMultis:true};
  const draftTiles=ed.tiles;
  const actors=ed.mobiles.filter(m=>m.map===facet && m.x>=x && m.y>=y && m.x<x+w && m.y<y+h);
  let preview, scan, player, path=[], timer=0, stats={};
  const status=$('[data-result]'), mode=$('[data-mode]');
  const stop=()=>{clearInterval(timer);timer=0;};
  dialog.onclose=()=>{controller.abort();stop();dialog.remove();};
  $('[data-close]').onclick=()=>dialog.close();
  dialog.showModal();
  canvas.focus();
  function screen(p) {
    const at=project(p.x,p.y,p.z);
    return {x:canvas.width/2+(at.x-cam.x)*scale,y:canvas.height/2+(at.y-cam.y)*scale};
  }
  const truncate=p=>[p.x,p.y,p.z].join(', ');
  const avatar=new Image();
  avatar.onload=()=>{if(!controller.signal.aborted)paint();};
  avatar.src='/api/studio/body-art/400';
  // The reachable positions remain stable for the lifetime of a geometry
  // snapshot. Rasterize them once, even during long click-to-walk routes.
  function drawCoverage(){
    const cover=overlay.getContext('2d');
    cover.clearRect(0,0,overlay.width,overlay.height);
    cover.fillStyle='#39d0b72c';cover.beginPath();
    const r=halfWidth*scale*.96;
    for (const p of scan.points.values()) {
      const a=screen(p);
      if(a.x < -r || a.y < -r || a.x > overlay.width+r || a.y > overlay.height+r)continue;
      cover.moveTo(a.x-r,a.y);cover.lineTo(a.x,a.y-r);cover.lineTo(a.x+r,a.y);
      cover.lineTo(a.x,a.y+r);cover.closePath();
    }
    cover.fill();
  }
  function paint() {
    ctx.drawImage(base,0,0);
    const hour=Number($('[type="range"]').value), weather=$('[data-weather]').value;
    $('output').textContent=String(hour).padStart(2,'0')+':00';
    const night=Math.max(0,Math.min(1,(Math.abs(hour-12)-4)/4));
    ctx.fillStyle=`rgba(5,12,40,${night*.65})`;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    if (weather==='fog') {
      const mist=ctx.createLinearGradient(0,0,0,canvas.height);
      mist.addColorStop(0,'#c7e4f455'); mist.addColorStop(1,'#c7e4f4aa');
      ctx.fillStyle=mist;ctx.fillRect(0,0,canvas.width,canvas.height);
    }
    if (weather==='rain') {
      ctx.strokeStyle='#c2d9ec88';ctx.lineWidth=1;ctx.beginPath();
      for (let i=1;i<canvas.width*canvas.height/1600;i++) {
        const ax=(i*5279)%canvas.width, ay=(i*2971)%canvas.height;
        ctx.moveTo(ax,ay);ctx.lineTo(ax-4,ay+10);
      }
      ctx.stroke();
    }
    if (!scan || !player) return;
    if ($('[data-cover]').checked) ctx.drawImage(overlay,0,0);
    ctx.lineWidth=3;ctx.strokeStyle='#ffda78';ctx.beginPath();
    for (const p of path) { const a=screen(p);ctx.lineTo(a.x,a.y); }
    ctx.stroke();
    const a=screen(player);
    const glow=ctx.createRadialGradient(a.x,a.y,1,a.x,a.y,Math.max(30,110*scale));
    glow.addColorStop(0,'#ffc36788');glow.addColorStop(1,'#ffc36700');
    ctx.fillStyle=glow;ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.beginPath();ctx.ellipse(a.x,a.y,14,7,0,0,Math.PI*2);ctx.strokeStyle='#e3ba65';ctx.stroke();
    ctx.fillStyle='#211c15b0';ctx.fill();
    const height=avatar.naturalHeight?Math.max(28,66*scale):0;
    if(height) {
      const width=height*avatar.naturalWidth/avatar.naturalHeight;
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(avatar,a.x-width/2,a.y-height,width,height);
    }
    ctx.fillStyle='#11191eed';ctx.fillRect(a.x-26,a.y-height-32,52,22);
    ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.fillStyle='#ffe0a2';ctx.fillText('YOU',a.x,a.y-height-17);
  }
  function showPosition() {
    status.textContent=`${truncate(player)} · ${path.length-1} ${path.length===2?'step':'steps'}`;
    paint();
  }
  function load(snapshot) {
    stop();
    preview=makeWalkPreview(createMovement,snapshot,tiledata,patch,mode.value);
    scene.tiles=mode.value==='published'?tiles:draftTiles;
    scene.cells=snapshot.cells;
    scene.pendingRemoves=new Set(mode.value==='published'?[]:patch.removes);
    scene.pendingAdds=mode.value==='published'?[]:patch.adds;
    scene.render(base,true);
    player=preview.spawn(origin);
    path=player?[player]:[];
    scan=scanPaths(preview,origin);
    drawCoverage();
    const reached=actors.filter(m=>scan.points.has(pointKey(m)));
    stats={positions:scan.points.size,capped:scan.truncated,sampledMobiles:actors.length,
      reachedAtExactZ:reached.length};
    $('[data-hint]').textContent=mode.value==='art'
      ?'Estimate with client tile flags for editor decorations.':'Server geometry. Newly placed decorations do not automatically become solid.';
    $('[data-stats]').textContent=`${scan.points.size}${scan.truncated?'+':''} positions · ${reached.length}/${actors.length} sampled mobiles at reachable XYZ within this slice.`;
    $('[data-save]').disabled=false;
    if (player) showPosition();
    else { status.textContent='Start is blocked. Try another tile or view.'; paint(); }
  }
  $('[data-save]').onclick=()=>saveReport({schema:1,facet,x,y,w,h,mode:mode.value,origin,stats,path});
  dialog.oninput=event=>{ if (event.target!==mode) paint(); };
  const steps={w:[-1,-1],a:[-1,1],s:[1,1],d:[1,-1],q:[-1,0],e:[0,-1],z:[0,1],c:[1,0]};
  dialog.onkeydown=event=>{
    event.stopPropagation();
    if (!player || event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input,select')) return;
    const dir=steps[({ArrowUp:'w',ArrowLeft:'a',ArrowDown:'s',ArrowRight:'d'})[event.key] ?? event.key.toLowerCase()];
    if (!dir) return;
    event.preventDefault();stop();
    const next=preview.step(player,...dir);
    if (!next) {status.textContent='Blocked or outside the loaded slice.';return;}
    if (path.length>=5000) {status.textContent='Route limit reached. Reset the position.';return;}
    player=next;path.push(player);showPosition();
  };
  canvas.onclick=event=>{
    if (!player) return;
    stop();
    const rect=canvas.getBoundingClientRect();
    const tx=(event.clientX-rect.left)*canvas.width/rect.width;
    const ty=(event.clientY-rect.top)*canvas.height/rect.height;
    const routes=scanPaths(preview,player);
    let closest, best=halfWidth*scale+1;
    for (const p of routes.points.values()) {
      const at=screen(p), dist=Math.abs(tx-at.x)+Math.abs(ty-at.y);
      if (dist<best) {closest=p;best=dist;}
    }
    if (!closest) {status.textContent='No route found to this tile in this slice.';return;}
    const route=routes.route(closest);
    if (route.length+path.length>5001) {status.textContent='Route limit reached. Reset the position.';return;}
    let i=1;
    timer=setInterval(()=>{
      if (i>=route.length) {stop();return;}
      player=route[i++];path.push(player);showPosition();
    },90);
  };
  try {
    const query=new URLSearchParams({facet,x,y,w,h,collision:1});
    const snapshot=await api('GET','/api/statics/slice?'+query,null,{signal:controller.signal,cacheTtlMs:0});
    if (controller.signal.aborted) return;
    if (snapshot.error || snapshot.facet!==facet || snapshot.x!==x || snapshot.y!==y) throw Error(snapshot.error || 'Map changed. Reopen walk test.');
    snapshot.tiles=tiles;
    mode.onchange=$('[data-reset]').onclick=()=>load(snapshot);
    load(snapshot);
  } catch (error) {
    if (!controller.signal.aborted) status.textContent=error.message;
  }
}
