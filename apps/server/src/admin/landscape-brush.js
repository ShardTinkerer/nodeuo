// Local static graphic IDs. Keep trunks paired with their matching foliage.
const palettes={
  woodland:[[0xccd,0xcce],[0xcd0,0xcd2],[0xcd3,0xcd4],[0xcd6,0xcd7],[0xcd8,0xcd9],
    [0xcda,0xcdb],[0xcdd,0xcde],[0xce0,0xce1],[0xce3,0xce5],[0xce6,0xce7]],
  meadow:[[0xc37],[0xc38],[0xc45],[0xc47],[0xc48],[0xc49],[0xc9f],[0xca2],[0xca4],[0xd16]],
  hillside:[[0x1363],[0x1365],[0x1366],[0x1368],[0x136b],[0x136c],[0xcc8],[0xce9],[0xcea]],
};
function noise(x,y,seed) {
  let bits=Math.imul(x,0x68e31da4)^Math.imul(y,0xb5297a4d)^Math.imul(seed,0x1b56c4e9);
  bits=Math.imul(bits^(bits>>>16),0x7feb352d);
  bits=Math.imul(bits^(bits>>>15),0x846ca68b);
  return ((bits^(bits>>>16))>>>0)/4294967296;
}

export function scatter({bounds,seed,density,spacing,mix,canPlace}) {
  const {x0,y0,x1,y1}=bounds;
  if(![x0,x1,y0,y1,seed,density,spacing].every(Number.isInteger) || x0>x1 || y0>y1 ||
      x0<0 || y0<0 || x1>65535 || y1>65535 || (x1-x0+1)*(y1-y0+1)>4096 ||
      density<1 || density>100 || spacing<1 || spacing>8 || !mix.length){
    throw Error('Pick a loaded selection up to 4,096 tiles and a valid brush mix.');
  }
  const candidates=[],used=new Set();
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const rank=noise(x,y,seed);
    if(rank>=density/100 || !canPlace(x,y))continue;
    const ids=mix[Math.floor(noise(x,y,seed+451)*mix.length)];
    candidates.push({x,y,rank,ids});
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  const rows=[];
  for(const {x,y,ids} of candidates){
    if(used.has(x*65536+y))continue;
    if(rows.length+ids.length>4096)throw Error('More than 4,096 objects. Reduce the density or selection.');
    for(const itemId of ids)rows.push({x,y,itemId});
    for(let i=1-spacing;i<spacing;i++)for(let j=1-spacing;j<spacing;j++){
      if(i*i+j*j<spacing*spacing && x+i>=0 && y+j>=0 && x+i<=65535 && y+j<=65535)
        used.add((x+i)*65536+y+j);
    }
  }
  return rows;
}

export function mountLandscape({ed,tile,allowed,notice,loadPage}) {
  const root=document.getElementById('landscape');
  const $=sel=>root.querySelector(sel);
  const layers=$('[data-layers]');
  $('[data-preset]').onchange=e=>{
    const wooded=e.target.value==='woodland';
    $('[data-space]').value=wooded?'3':'1';
    $('[data-cover]').value=wooded?'18':'24';
  };
  $('[data-pick]').onclick=()=>ed.setTool('select');
  $('[data-queue]').onclick=()=>{
    try {
      const bounds=ed.rectBounds();
      if(!bounds || ed.facet!==ed.sliceFacet ||
         !ed.tileAt(bounds.x0,bounds.y0) || !ed.tileAt(bounds.x1,bounds.y1)){
        throw Error('Select a rectangle inside the loaded area first.');
      }
      const preset=$('[data-preset]').value;
      const palette=preset==='favorites'?ed.paletteFavorites.filter(v=>v.kind==='static').map(v=>[v.id]):palettes[preset];
      const mix=palette.filter(group=>group.every(id=>Number.isInteger(id) && id>0 && id<0xc000 && tile(id)));
      if(!mix.length)throw Error('Choose a preset or add valid static favorites first.');
      const busy=new Set(ed.pendingAdds.map(r=>r.x*65536+r.y));
      const rows=scatter({
        bounds,mix,seed:Number($('[data-seed]').value),density:Number($('[data-cover]').value),
        spacing:Number($('[data-space]').value),
        canPlace:(x,y)=>{
          if(busy.has(x*65536+y) || !allowed(ed.tileAt(x,y)?.[0]))return false;
          const stack=ed.cells[`${x-ed.sliceX0}|${y-ed.sliceY0}`]??[];
          if(stack.some(r=>!r.serial || !ed.pendingRemoves.has(r.serial)))return false;
          const heights=ed.cornerZ(x,y);
          return Math.max(...heights)-Math.min(...heights)<=5;
        },
      });
      if(!rows.length)throw Error('No clear ground at this density. Adjust the selection or seed.');
      const pages=new Set(rows.map(r=>tile(r.itemId).page));
      const layer=`${preset} · ${ed.pendingAddSeq+1}`;
      ed.recordHistory();
      for(const row of rows){
        ed.pendingAdds.push({...row,_id:++ed.pendingAddSeq,_landscape:layer,
          hue:ed.brushHue,z:ed.placementZAtWorld(row.x,row.y)});
      }
      ed.updatePendingHud();ed.requestRender();
      for(const page of pages)loadPage(page).then(()=>ed.requestRender());
      notice(`${rows.length} draft objects. Use Undo or remove the layer to revert.`,'ok');
    }catch(error){notice(error.message,'error');}
  };
  let frame=0;
  function refresh(){
    frame=0;
    const groups=new Map();
    for(const row of ed.pendingAdds)if(typeof row._landscape==='string')groups.set(row._landscape,(groups.get(row._landscape)??0)+1);
    layers.replaceChildren();
    for(const [key,count] of groups) {
      const button=document.createElement('button');
      button.textContent=`Remove ${key} (${count} objects)`;
      button.onclick=()=>{
        ed.recordHistory();
        ed.pendingAdds=ed.pendingAdds.filter(row=>row._landscape!==key);
        ed.updatePendingHud();ed.requestRender();
      };
      layers.appendChild(button);
    }
  }
  // Dragging a brush may enqueue dozens of updates in one animation frame.
  const queue=()=>{if(root.open)frame ||= requestAnimationFrame(refresh);};
  root.ontoggle=queue;
  return queue;
}
