import { mobileBySerial } from '../../_entities.js';

const marks = { floor:'.', wall:'#', stair:'S', door:'D', roof:'R', teleport:'T', misc:'+', item:'+' };
const allowed = (api, house, player) => !!player?.client && !player.client._closed
  && api.houses.houseAt(player.x,player.y,player.map)===house
  && ['owner','coowner'].includes(api.houses.roleOf(house,player.serial));

// Co-owners can propose a copy of an existing component. They never get
// the commit controls, editor identity or an unrestricted graphics field.
export function reviewDesign(api, state, house, floor = 1, pick = 0) {
  const mob=state.mobile;
  const draft=house?.editing;
  const say=message=>state.sendSystemMessage(message);
  if (!draft||!allowed(api,house,mob)||draft.editorSerial!==house.ownerSerial) {
    say('The owner must be designing this house. Stand inside as owner or co-owner.');
    return;
  }
  const owner=house.ownerSerial===mob.serial;
  const revision=draft.revision;
  const base=(house.z|0)+7+(floor-1)*20;
  const tiles=draft.tiles.filter(t=>t.z>=base-3&&t.z<base+17);
  const top=new Map();
  for (const tile of tiles) {
    const key=`${tile.x},${tile.y}`;
    if (tile.kind!=='floor'||!top.has(key)) top.set(key,tile);
  }
  const pieces=[...new Map(tiles.filter(t=>['floor','wall','misc','item'].includes(t.kind))
    .map(t=>[t.g,t])).values()];
  pick=Math.max(0,Math.min(pick,pieces.length-1));
  const piece=pieces[pick];
  const notes=(draft.review??[]).filter(n=>n.revision===revision&&n.floor===floor);
  const layout=['{ resizepic 0 0 2620 569 462 }'], texts=[];
  const text=(x,y,label,hue=1153,width=520)=>{
    layout.push(`{ croppedtext ${x} ${y} ${width} 22 ${hue} ${texts.length} }`);
    texts.push(String(label));
  };
  const button=(x,y,id,title)=>{
    layout.push(`{ button ${x} ${y} 4005 4006 1 0 ${id} }`);
    if (title) text(x+33,y,title,2313,170);
  };
  text(24,16,`Design review   /   revision ${revision}   /   floor ${floor}   /   ${tiles.length} pieces`,2313);
  button(25,49,1,'Refresh');
  if (floor>1) button(153,49,2,'Down');
  if (floor<api.houses.maxCustomFloors(house)) button(257,49,3,'Up');
  text(342,49,owner?'Architect':'Co-owner',2419,195);
  // One fixed-size glyph per cell. Do not rely on fonts being monospaced.
  const step=Math.max(1,Math.min(17,Math.floor(285/Math.max(house.x2-house.x1+1,house.y2-house.y1+1))));
  for (const tile of top.values()) {
    const x=tile.x-house.x1,y=tile.y-house.y1;
    if (x<0||y<0||x>=20||y>=20) continue;
    text(24+step*x,87+step*y,marks[tile.kind]??'+',tile.kind==='floor'?2419:2313,16);
  }
  const px=mob.x-house.x1,py=mob.y-house.y1;
  if (px<20&&py<20) text(24+step*px,87+step*py,'X',68,16);
  text(332,86,`You · X (${px}, ${py})`,68,210);
  text(332,112,'# Wall    D Door    R Roof',1153,214);
  text(332,135,'. Floor   S Stairs   T Portal',1153,214);
  text(332,166,owner?'Accept a suggestion':'Suggest at your feet',2313,214);
  if (!owner && piece) {
    text(332,198,`${piece.kind} · #${piece.g} · ${pick+1}/${pieces.length}`,1153,214);
    if (pick>0) button(332,229,4,'Prev');
    if (pick+1<pieces.length) button(435,229,5,'Next');
    button(332,264,6,'Suggest copy');
  } else if (!owner) text(332,200,'No pieces to copy.',1153,210);
  if (owner && !notes.length) text(332,203,'No suggestions yet.',1153,210);
  if (owner) notes.forEach((note,i)=>{
    const y=197+i*55;
    text(332,y,note.name,1153,211);
    button(332,y+23,10+i,`#${note.g} at ${note.x-house.x1},${note.y-house.y1}`);
  });
  text(23,389,'To trade a design use [letter plan <template> with a blank scroll.',2419);
  text(23,413,'Use [letter study <new name> in your own house to import it.',2419);
  api.gumps.send(state,{
    definitionId:'server:commands-housing:design-review',x:32,y:34,
    layout:layout.join(' '),texts,lifetimeMs:90_000,
  },reply=>{
    const id=reply?.buttonId;
    if (!id||state.mobile!==mob||mob.client!==state||!allowed(api,house,mob)) return;
    if (house.editing!==draft||house.ownerSerial!==draft.editorSerial) return say('The workshop session ended.');
    if (draft.revision!==revision && id!==1) return say('Design changed. Open [house review again.');
    const again=(f=floor,p=pick)=>reviewDesign(api,state,house,f,p);
    if (id===1) return again();
    if (id===2&&floor>1) return again(floor-1,0);
    if (id===3&&floor<api.houses.maxCustomFloors(house)) return again(floor+1,0);
    if (!owner&&id===4) return again(floor,pick-1);
    if (!owner&&id===5) return again(floor,pick+1);
    if (!owner&&id===6&&piece) {
      if (mob.x!==house.x1+px||mob.y!==house.y1+py) return say('Refresh after moving to choose a new position.');
      const current=(draft.review??[]).filter(n=>n.revision===revision&&n.player!==mob.serial);
      if (current.filter(n=>n.floor===floor).length>=3) return say('Three proposals await review on this floor.');
      if (draft.review?.some(n=>n.player===mob.serial&&n.at>Date.now()-3000)) return say('Wait before changing a proposal.');
      current.push({name:mob.name,player:mob.serial,revision,floor,x:mob.x,y:mob.y,z:piece.z,
        g:piece.g,kind:piece.kind,at:Date.now()});
      draft.review=current;
      mobileBySerial(api,house.ownerSerial)?.client?.sendSystemMessage?.(`${mob.name} suggests a change on floor ${floor}. Open [house review.`);
      say('Suggestion sent to the architect.');
      return;
    }
    const note=notes[id-10];
    if (!owner||!note||!draft.review?.includes(note)||!allowed(api,house,mobileBySerial(api,note.player))) return;
    if (tiles.some(t=>t.x===note.x&&t.y===note.y&&t.z===note.z&&t.g===note.g)) return say('That piece is already there.');
    if (!api.houses.addCustomItem(house,note.kind,note.g,note.x,note.y,note.z)) return say('That piece is not legal here.');
    // The usual undo stack, commit validation and 0xD8 are shared with
    // the workshop. An accepted suggestion never edits the live house.
    const serial=house.multiSerial??house.id;
    state.send(api.protocol.extHouseRevision({serial,revision:draft.revision}));
    say('Accepted in draft. Check design before committing.');
    return again();
  });
}
