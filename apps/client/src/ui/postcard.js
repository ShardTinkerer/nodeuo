// Private, local image export. The source is captured once, so choosing
// a border and editing the inscription never touches the world renderer.
export const finishes = Object.freeze({
  'Gold leaf': ['#101f20','#b99754','#f7e1ae','#6eceb4'],
  'Moonstone': ['#121e33','#92aec9','#deeefa','#83e7f2'],
  'Rosewood': ['#311720','#b98565','#fae0bd','#f2a28f'],
});

function lozenge(ctx,x,y,r,color) {
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.moveTo(x-r,y);
  ctx.lineTo(x,y-r*1.35);
  ctx.lineTo(x+r,y);
  ctx.lineTo(x,y+r*1.35);
  ctx.closePath();
  ctx.fill();
}

function seal(ctx,x,y,metal,glint) {
  ctx.save();
  ctx.translate(x,y);
  ctx.strokeStyle=metal;
  for (const r of [21,24]) {
    ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.stroke();
  }
  for (let i=0; i<8; i++) {
    ctx.rotate(Math.PI/4);
    lozenge(ctx,0,-13,i%2 ? 3.2 : 1.8,i%2 ? glint : metal);
  }
  lozenge(ctx,0,0,5,glint);
  ctx.restore();
}

export function paintPostcard(canvas,image,title,finish) {
  const [ink,metal,letter,glint] = Object.hasOwn(finishes,finish) ? finishes[finish] : finishes['Gold leaf'];
  const scale = Math.min(1,1920/image.width,1440/image.height);
  const w = Math.max(1,Math.round(image.width*scale));
  const h = Math.max(1,Math.round(image.height*scale));
  const W = Math.max(400,w+64), H = h+132;
  const x = Math.floor((W-w)/2), y = 32;
  canvas.width=W;
  canvas.height=H;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=ink;
  ctx.fillRect(0,0,W,H);
  ctx.drawImage(image,x,y,w,h);
  const rim=ctx.createLinearGradient(0,0,W,H);
  for (const [stop,color] of [[0,letter],[.28,metal],[.53,letter],[.84,metal],[1,letter]]) rim.addColorStop(stop,color);
  ctx.strokeStyle=rim;
  ctx.lineWidth=2;
  ctx.strokeRect(9,9,W-18,H-18);
  ctx.strokeRect(x-3,y-3,w+6,h+6);
  ctx.lineWidth=1;
  ctx.strokeRect(14.5,14.5,W-29,H-29);
  ctx.strokeRect(x-7.5,y-7.5,w+15,h+15);
  for (const x of [15,W-15]) for (const y of [15,H-15]) {
    lozenge(ctx,x,y,7,metal);
    lozenge(ctx,x,y,3,glint);
  }
  seal(ctx,58,H-55,metal,glint);
  ctx.font='bold 12px Georgia, serif';
  ctx.fillStyle=glint;
  ctx.fillText('T R A V E L E R ’ S    F O L I O',101,H-65,W-130);
  ctx.font='italic 25px Georgia, serif';
  ctx.fillStyle=letter;
  ctx.fillText(title.trim().slice(0,70) || 'A moment in Britannia',100,H-36,W-135);
  return canvas;
}
