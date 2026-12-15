import { landEntry, staticEntry } from '../shared/tiledata.js';

// Ordinary emulators need not identify their inns, halls or towns. Sample
// only cached art within earshot and keep no list of nearby game objects.
export function surveyPlace(player,assets,tiles,indoors,region) {
  if (region==='underwater') return region;
  let crypt=0, trees=0, pillars=0, ale=0, seats=0, urban=0, altar=0, guild=0, books=0, vaults=0;
  let budget=1800;
  const inspect=(id,x,y,z)=>{
    if(Math.max(Math.abs(x-player.x),Math.abs(y-player.y))>6 || Math.abs(z-player.z)>13) return;
    const name=staticEntry(assets?.tiledata,id)?.name;
    if (!name) return;
    if (/dungeon (wall|arch)/i.test(name)) vaults++;
    if (/\b(?:crypt|sarcophagus|coffin|tomb|tombstone|grave|gravestone)\b/i.test(name)) crypt++;
    if (/\b(?:tree|leaves|cedar|oak|willow|cypress)\b/i.test(name)) trees++;
    if (/\b(?:column|pillar|archway|pew|throne)\b/i.test(name)) pillars++;
    if (/\b(?:ale|wine|liquor|mug|goblet|tavern|tankard|beer|taproom)\b/i.test(name)) ale++;
    if (/\b(?:chair|stool|table|bench|barstool)\b/i.test(name)) seats++;
    if (/\b(?:lamp post|lantern post|shop sign|cobblestone|flagstones|town crier|forge|anvil|street lamp|bank)\b/i.test(name)) urban++;
    if (/\b(?:shrine|altar|ankh)\b/i.test(name)) altar++;
    if (/\bguild(?:stone| hall)\b/i.test(name)) guild++;
    if (/\b(?:bookcase|bookshelf|bookshelves)\b/i.test(name)) books++;
  };
  const x0=player.x-6, y0=player.y-6, x1=player.x+6, y1=player.y+6;
  for(let cx=x0>>3;cx<=x1>>3;cx++) for(let cy=y0>>3;cy<=y1>>3;cy++){
    const block=assets?.staticsAt?.(cx,cy);
    if(!block?.length) continue;
    for(const s of block){
      if(--budget<0) break;
      inspect(s.id,cx*8+s.x,cy*8+s.y,s.z);
    }
  }
  for(const s of tiles?._dynamicTallsInBox?.(x0,y0,x1,y1)??[]) {
    if(--budget<0) break;
    inspect(s.id,s.x,s.y,s.z);
  }
  if(crypt && (indoors||crypt>1||region==='dungeon')) return 'crypt';
  if(region) return region;
  const ground=assets?.landAt?.(player.x,player.y,player.map);
  if(vaults>=3 || (ground && /^cave$/i.test(landEntry(assets?.tiledata,ground.id)?.name))) return 'dungeon';
  if(guild) return 'guild';
  if(altar) return 'shrine';
  if(indoors && ale && (seats>=2 || ale>=3)) return 'tavern';
  if(indoors && books>=3) return 'library';
  if(indoors && (pillars>=2 || seats>=10)) return 'hall';
  if(trees>=4 && urban<2 && !indoors) return 'forest';
  if(urban>=2) return 'town';
  return null;
}

export function accentForPlace(place,night,turn=0){
  const pair=(a,b)=>turn%2?b:a;
  switch(place) {
    case 'cave': case 'dungeon': case 'crypt': return pair(34,35);
    case 'forest': return night?pair(8,9):pair(0,1);
    case 'town': return night?pair(10,11):pair(42,1644);
    case 'tavern': return night?pair(801,48):pair(49,1073);
    case 'hall': case 'guild': case 'library': return 1644;
    case 'shrine': case 'cathedral': return 1646;
    case 'marsh': return night?pair(14,15):pair(6,7);
    default: return null;
  }
}

export function instrumentNote(id) {
  return id===76 || id===82 || (id>=746 && id<=749) || (id>=970 && id<=994) ||
    (id>=1021 && id<=1048) || (id>=1175 && id<=1199);
}

export function gearMaterial(mob,data) {
  let soft=false;
  for(const layer of [13,6,19,24,7,2,1]) {
    const item=mob.equipment?.get?.(layer);
    if(!item) continue;
    const name=staticEntry(data?.tiledata,item.itemId)?.name ?? '';
    if (/plate|chain|ringmail|helm|shield|iron|metal|steel|bronze|sword|blade|axe|mace|halberd|dagger/i.test(name)) return 'metal';
    if (/leather|studded|hide|quiver/i.test(name)) soft=true;
  }
  return soft?'leather':null;
}

export function isBossTarget(target) {
  return !!target && (target.hpMax>=1000 || !!target.isBoss ||
    /\b(?:dread horn|dark father|harrower|lord oaks|ancient wyrm|champion|paragon)\b/i.test(target.name??''));
}
