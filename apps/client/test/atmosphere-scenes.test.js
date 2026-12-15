// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MusicTransition } from '../src/managers/music-transition.js';
import { accentForPlace, gearMaterial, instrumentNote, surveyPlace } from '../src/managers/acoustic-places.js';
import { sceneMotif } from '../src/managers/environment-score.js';
import { openThreshold, throughLight } from '../src/renderer/fixtures.js';
import { blizzardStrength, stormStrike } from '../src/renderer/weather.js';
import { sampleEcho, validEcho } from '../src/renderer/echo-replay.js';

afterEach(()=>vi.unstubAllGlobals());
describe('acoustic scene detection and music',()=>{
  const player={x:22,y:22,z:0};
  function locate(names,indoors=true,region) {
    const statics=names.map(name=>({name}));
    const assets={tiledata:{statics},staticsAt:(cx,cy)=>cx===2 && cy===2 ?
      names.map((_,id)=>({id,x:3,y:6,z:0})) : null};
    return surveyPlace(player,assets,null,indoors,region);
  }
  it('distinguishes rooms, outdoor forests and shrines using resident tiles',()=>{
    expect(locate(['ceramic mug','table','bench'])).toBe('tavern');
    expect(locate(['stone column','pew'])).toBe('hall');
    expect(locate(['coffin'],true,'dungeon')).toBe('crypt');
    expect(locate(['maple tree','tree','leaves','cypress tree'],false)).toBe('forest');
    expect(locate(['lamp post','flagstones'],false)).toBe('town');
    expect(locate(['altar'])).toBe('shrine');
    expect(locate(['mug','chair','chair'],true,'underwater')).toBe('underwater');
  });
  it('changes the town by night, distinguishes bosses, gear and actual bard samples',()=>{
    expect(sceneMotif({region:'town'})).toBe('market');
    expect(sceneMotif({region:'town',night:true})).toBe('watch');
    expect(accentForPlace('town',false)).not.toBe(accentForPlace('town',true));
    expect(sceneMotif({region:'tavern'})).toBe('tavern');
    expect(sceneMotif({region:'shrine'})).toBe('chapel');
    expect(sceneMotif({combat:true,target:{name:'The Harrower',hpMax:100}})).toBe('titan');
    expect(instrumentNote(1028)).toBe(true);
    expect(instrumentNote(995)).toBe(false);
    const mob={equipment:new Map([[13,{itemId:1}]])};
    const data={tiledata:{statics:[{}, {name:'leather tunic'}]}};
    expect(gearMaterial(mob,data)).toBe('leather');
    data.tiledata.statics[1].name='chainmail tunic';
    expect(gearMaterial(mob,data)).toBe('metal');
  });
  it('preserves the audible track during buffering and equal-power crossfades only after playing',()=>{
    let next;
    vi.stubGlobal('requestAnimationFrame',fn=>(next=fn,1));
    vi.stubGlobal('cancelAnimationFrame',()=>{next=null;});
    const mixer=new MusicTransition(()=>.8);
    const song=()=>Object.assign(new globalThis.EventTarget(),{volume:0,paused:false,pause:vi.fn()});
    const a=song(), b=song();
    mixer.begin(a);
    a.dispatchEvent(new Event('playing'));
    next(mixer.start+1000);
    expect(a.volume).toBeCloseTo(.8);
    mixer.begin(b);
    next(performance.now()+5000);
    expect(a.pause).not.toHaveBeenCalled();
    expect(b.volume).toBe(0);
    b.dispatchEvent(new Event('playing'));
    next(mixer.start+475);
    expect(a.volume**2+b.volume**2).toBeCloseTo(.64);
    next(mixer.start+1000);
    expect(a.pause).toHaveBeenCalledOnce();
    mixer.duck(true);
    for(let i=0;i<32;i++) next(mixer.start+1030+i*16);
    expect(b.volume).toBeCloseTo(.8*.38);
    mixer.stop(true);
    expect(b.pause).toHaveBeenCalledOnce();
  });
});

describe('weather, openings and spectral playback',()=>{
  it('only blows snow sideways in an enhanced blizzard and delays distant thunder',()=>{
    expect(blizzardStrength(2,57,1200,1)).toBeGreaterThan(.45);
    expect(blizzardStrength(2,30,1200,1)).toBe(0);
    expect(blizzardStrength(3,70,1200,1)).toBe(0);
    expect(blizzardStrength(2,70,1200,0)).toBe(0);
    expect(stormStrike(686).delay).toBe(2000);
    expect(stormStrike(686).volume).toBeLessThan(stormStrike(100).volume);
  });
  it('uses the closed hinge coordinates and rejects blocked and upstairs lamps',()=>{
    const data={doorPiece:id=>id===0x675?{pieceIdx:2}:null};
    const door=openThreshold({id:0x676,x:11,y:14,z:3},data);
    expect(door).toEqual({x:12,y:13,z:3,alongX:false});
    expect(openThreshold({id:0x675,x:12,y:13,z:3},data)).toBeNull();
    const p={x:12,y:15,z:3}, lamp={tileX:12,tileY:10,tileZ:3,strength:1,color:0xffae75};
    expect(throughLight(door,p,[lamp],false,false,null,data).sign).toBe(1);
    expect(throughLight(door,p,[{...lamp,tileZ:22}],false,false,null,data)).toBeNull();
    const wall={dynamicTallsAt:()=>[{z:0,isWall:true,id:0x82,height:20}]};
    expect(throughLight(door,p,[lamp],false,false,wall,data)).toBeNull();
    expect(throughLight(door,p,[],true,true,null,data).sign).toBe(1);
  });
  it('interpolates recorded movement, elevation and gesture, and rejects malformed replays',()=>{
    const clip={origin:[0,59,80,2],steps:Array.from({length:25},(_,i)=>[Math.min(i,4),-1]),
      poses:Array.from({length:25},(_,i)=>[Math.min(i,6),4]),events:[[2,'spell']],body:400,hue:0,outfit:[]};
    expect(validEcho(clip)).toBe(true);
    expect(sampleEcho(clip,125)).toMatchObject({x:59.5,y:79,z:2.5,action:'walk'});
    expect(sampleEcho(clip,600)).toMatchObject({mark:'spell',action:'cast'});
    expect(sampleEcho(clip,1100)).toMatchObject({action:'idle'});
    expect(validEcho({...clip,events:[[2,'unregistered']]})).toBe(false);
    expect(validEcho({...clip,steps:Array(26).fill([0,0])})).toBe(false);
    expect(validEcho({...clip,outfit:[[21,0x0e75,0]]})).toBe(false);
    expect(validEcho({...clip,poses:[[999,4]]})).toBe(false);
  });
});
