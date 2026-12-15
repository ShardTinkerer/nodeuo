// Compact schematic of the server's own draft. Coordinates are relative
// to the north-west foundation tile. No external images or assets required.
const colours={floor:'#647d81',wall:'#dfcca3',door:'#e38e54',stair:'#a1d1b3',roof:'#508f98',
  teleport:'#be9ce8',misc:'#c99860',item:'#acc6bc'};
const band=row=>Math.floor((row[2]+3)/20);

export function drawArchitect(canvas,plan,{view,floor,rect,hour,marker}) {
  const c=canvas.getContext('2d'), W=720,H=498,iso=view!=='plan',all=view==='section';
  const n=plan.width,m=plan.height;
  const s=iso?Math.min((W-60)/(n+m),(H-96)/(0.52*(n+m)+(all?plan.maxFloors:1)*1.3)):Math.min((W-64)/n,(H-55)/m);
  const lift=iso?s*1.35:0;
  const originX=iso?W/2-(n-m)*s/2:W/2-n*s/2;
  const originY=iso?H/2-(n+m)*s*.26+(all?plan.maxFloors:1)*lift*.47:H/2-m*s/2;
  const project=(x,y,z=0)=>[originX+(iso?x-y:x)*s,originY+(iso?(x+y)*s*.52:y*s)-z*lift];
  const moon=hour<6||hour>=18;
  const p=(coords,fill,stroke,width=1)=>{
    c.beginPath();for (const [x,y] of coords)c.lineTo(x,y);c.closePath();
    if (fill) {c.fillStyle=fill;c.fill();}
    if (stroke) {c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  };
  const tile=(x,y,z,w=1,h=1)=>[project(x,y,z),project(x+w,y,z),project(x+w,y+h,z),project(x,y+h,z)];
  c.setTransform(2,0,0,2,0,0);
  const bg=c.createRadialGradient(W/2,H/2,1,W/2,H/2,490);
  bg.addColorStop(0,moon?'#213c53':'#294852');bg.addColorStop(1,moon?'#060f1b':'#0b1720');
  c.fillStyle=bg;c.fillRect(0,0,W,H);
  for (let x=10;x<W;x+=16) for (let y=10;y<H;y+=16) {
    c.fillStyle='#93c4d01f';c.fillRect(x,y,1.3,1.3);
  }
  if (iso) {
    const cap=tile(0,0,0,n,m), foot=tile(0,0,-.3,n,m);
    p([cap[1],cap[2],cap[3],foot[3],foot[2],foot[1]],'#081117','#b2a57a77');
  }
  for(let y=0;y<m;y++) for(let x=0;x<n;x++){
    p(tile(x,y,0),(x+y)%2?'#203944':'#1c323b','#54787877',.75);
  }
  const rows=plan.rows.filter(t=>all||band(t)===floor-1);
  const rank={floor:0,teleport:1,misc:2,stair:3,wall:4,door:5,roof:6};
  rows.sort((a,b)=>a[2]-b[2]||(a[0]+a[1])-(b[0]+b[1])||(rank[a[4]]??1)-(rank[b[4]]??1));
  const lights=[];
  for (const [x,y,z,,k] of rows) {
    const base=all?z/20:(z-(floor-1)*20)/20;
    const high=base+({wall:.88,door:.75,stair:.21,roof:.12,floor:.03}[k]??.36);
    const a=tile(x,y,base), b=tile(x,y,high);
    if (iso) {
      p([a[1],a[2],b[2],b[1]],k==='door'?'#9c552d':k==='wall'?'#8a8069':'#2e5054','#142c32');
      p([a[3],a[2],b[2],b[3]],k==='door'?'#bd763e':k==='wall'?'#ac9b79':'#386165','#142c32');
    }
    p(b,colours[k]??colours.item,'#122530',.9);
    if (k==='roof') p([b[0],b[2],b[3]],'#cbd4c229');
    // Structural pieces do not emit light. Only locked lamps and ward
    // projections active in the selected hour light the model.
  }
  const shade=new Set(rows.filter(r=>r[4]==='wall'||r[4]==='door').map(([x,y,z])=>x+y*128+band([x,y,z])*16384));
  for (const row of plan.furnishings??[]) {
    const [x,y,,mask]=row, storey=band(row);
    if ((!all && storey!==floor-1) || storey<0 || storey>=plan.maxFloors) continue;
    const base=all?storey:0, lit=mask&(1<<hour);
    const [cx,cy]=project(x+.5,y+.5,base+.25);
    const size=Math.max(2,s*.18);
    c.fillStyle=lit?'#ffde8a':'#d99e75';
    c.beginPath();c.arc(cx,cy,size,0,Math.PI*2);c.fill();
    if (moon && lit) lights.push({x,y,base,storey});
  }
  if (moon) {
    c.fillStyle='#0413314f';c.fillRect(0,0,W,H);
    const glow=new Map();
    for (const {x,y,base,storey} of lights) {
      const offset=storey*16384;
      const queue=[[x,y,0]],seen=new Set([x+y*128]);
      for (let k=0;k<queue.length;k++) {
        const [u,v,d]=queue[k], key=u+v*128+offset;
        if (!glow.has(key)||glow.get(key).d>d) glow.set(key,{u,v,d,base});
        if (d>=3 || shade.has(key)) continue;
        for (const [i,j] of [[u-1,v],[u+1,v],[u,v-1],[u,v+1]]) {
          if (i<0||j<0||i>=n||j>=m||seen.has(i+j*128)) continue;
          seen.add(i+j*128);queue.push([i,j,d+1]);
        }
      }
    }
    for (const {u,v,d,base} of glow.values()) {
      p(tile(u,v,base+.05),['#ffde8aa6','#ffcc736a','#ffbe6640','#ffb04e1b'][d]);
    }
  }
  if(!all) for(const [x,y] of plan.isolated[floor-1]??[])p(tile(x,y,.06),'#a8383780','#ff9988',1.5);
  if (!all&&rect) {
    const [x,y,a,b]=rect;
    p(tile(Math.min(x,a),Math.min(y,b),.08,1+Math.abs(a-x),1+Math.abs(b-y)),'#70e1c926','#a6ffdd',2.4);
    if (marker) p(tile(...marker,.1),'#fce5a94d','#ffe9b2',2);
  }
  c.fillStyle='#e3d3ab';c.font='15px Georgia';c.fillText('N',16,23);
  p([[21,33],[14,50],[21,47],[28,50]],'#e3d3ab');
  return (clientX,clientY)=>{
    const r=canvas.getBoundingClientRect();
    const dx=((clientX-r.left)*W/r.width-originX)/s,dy=((clientY-r.top)*H/r.height-originY)/s;
    const x=Math.floor(iso?(dx+dy/.52)/2:dx), y=Math.floor(iso?(dy/.52-dx)/2:dy);
    return x>=0&&y>=0&&x<n&&y<m?[x,y]:null;
  };
}
