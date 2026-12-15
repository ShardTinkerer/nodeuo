// Restrict the embellishment to known spell graphics. Arrows, emotes,
// custom shard art, thrown items and unknown effect packets remain untouched.
const PALETTE = new Map([
  [0x36bd,0xff9454],[0x36cb,0x88cdff],[0x36d4,0x9bd968],[0x36e4,0xffbc75],
  [0x36f4,0x93d8ff],[0x3709,0xff9365],[0x3728,0x79ffea],[0x373a,0xffdb94],
  [0x374a,0xc389ff],[0x375a,0x96edff],[0x376a,0xffdf98],[0x3779,0x74ffe5],
  [0x379f,0xcdabff],[0x37c4,0xff9f61],[0x37cc,0x8ab4ff],
]);
export function spellTraceColor(id, hue = 0) {
  if (id === 0x36d4 && !hue) return 0xff9749;
  if (id === 0x36d4 && (hue & 0xffff) === 0x80) return 0x94def9;
  return PALETTE.get(id);
}

export function spellTrace(g, color, time, cinematic, dx, dy) {
  g.clear();
  const t = Math.max(0, Math.min(1,time));
  g.alpha = Math.min(1,t*9,(1-t)*5);
  const d = Math.hypot(dx,dy);
  if (d>0) {
    // Layering fragments of decreasing brightness produces a tapered tail
    // without recapturing a texture or targeting the screen as a whole.
    const n = cinematic ? 12 : 6;
    const distance = Math.min(47,d);
    for(let i=0;i<n;i++) {
      const w = i/n;
      const x = -dx/d * w * distance, y = -dy/d * w * distance;
      const bend = Math.sin(t*13+i*1.17)*3*w;
      g.circle(x + bend,y - bend,(1-w)*3+.6).fill({color,alpha:.82*(1-w)});
    }
    return;
  }
  // An oblique seal with seven marks. Derive angles from normalized spell
  // time so a delayed frame never leaves particles hanging in the scene.
  const r = 16 + Math.sin(t*Math.PI)*9;
  g.ellipse(0,0,r,r*.49).stroke({color,width:1.2,alpha:.84});
  if (cinematic) g.ellipse(0,0,r-4,(r-4)*.49).stroke({color,width:.8,alpha:.68});
  const n = cinematic ? 7 : 4;
  for(let i=0;i<n;i++) {
    const a=2*Math.PI*i/n+t*1.5;
    const x=Math.cos(a)*r,y=Math.sin(a)*r*.49;
    const w=2.1,h=2.7;
    g.moveTo(x-w,y).lineTo(x,y-h).lineTo(x+w,y).lineTo(x,y+h).lineTo(x-w,y)
      .stroke({color,width:1,alpha:.9});
    const life=(t + i*.59)%1;
    g.circle(x*.74,y*.74-life*41,1.65-life).fill({color,alpha:1-life});
  }
}
