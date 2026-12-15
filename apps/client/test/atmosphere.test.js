// @vitest-environment happy-dom
import {describe,expect,it} from 'vitest';
import {atmosphereTier,shadowVector} from '../src/renderer/atmosphere-settings.js';
import {RoofTransitions} from '../src/renderer/roof-transitions.js';
import {mirrorStrip,SLICES,weatherCover} from '../src/renderer/surface-projection.js';
import {spellTraceColor} from '../src/renderer/arcane-traces.js';
import {sceneMotif} from '../src/managers/environment-score.js';
import {acousticBarrier,acousticMix,groundMaterial,shelterExposure,stepSound,terrainUnder} from '../src/managers/world-acoustics.js';

describe('adaptive rendering',()=>{
  it('respects manual profiles, pressure and reduced motion',()=>{
    expect(atmosphereTier('classic','high','nominal').mirrors).toBe(0);
    expect(atmosphereTier('auto','balanced','nominal').id).toBe('enhanced');
    expect(atmosphereTier('auto','high','nominal').id).toBe('cinematic');
    expect(atmosphereTier('cinematic','low','nominal').id).toBe('cinematic');
    expect(atmosphereTier('cinematic','high','degraded').id).toBe('enhanced');
    expect(atmosphereTier('auto','low','nominal').id).toBe('classic');
    expect(atmosphereTier('cinematic','high','critical').mirrors).toBe(0);
    expect(atmosphereTier('cinematic','high','nominal',true).wind).toBe(0);
  });

  it('projects shadows away from visible lamps, but never self or upstairs',()=>{
    const sun={skew:.2,height:.3};
    const lamp={tileX:4,tileY:5,tileZ:0,strength:.8,attachedSerial:1};
    expect(shadowVector(sun,6,5,0,1,[lamp])).toBe(sun);
    expect(shadowVector(sun,6,5,20,2,[lamp])).toBe(sun);
    expect(shadowVector(sun,6,5,0,2,[lamp]).skew).toBeGreaterThan(0);
    expect(shadowVector(sun,2,5,0,2,[lamp]).skew).toBeLessThan(0);
  });

  it('reverses a roof fade in place and releases pooled sprites',()=>{
    const gate=new RoofTransitions();
    const sprite={visible:true,alpha:1,_uoPoolGeneration:4};
    const roof={sprite,isRoof:true};
    gate.set(roof,true,1,100,200);
    gate.tick(200);
    expect(sprite.alpha).toBeCloseTo(.5);
    gate.set(roof,false,1,200,200);
    gate.tick(300);
    expect(sprite.alpha).toBeCloseTo(.75);
    gate.tick(400);
    expect(sprite.visible).toBe(true);
    gate.set(roof,true,1,410,200);
    gate.tick(500,false);
    expect(sprite.visible).toBe(false);
    gate.set(roof,false,1,510,200);
    sprite._uoPoolGeneration++;
    sprite.visible=true;
    sprite.alpha=.83;
    gate.tick(710);
    expect(gate.pending.size).toBe(0);
    expect(sprite.alpha).toBe(.83);
  });

  it.each([false,true])('clips every reflected vertex and UV to the receiver, puddle=%s',puddle=>{
    const v=new Float32Array(4*(SLICES+1)),uv=new Float32Array(v.length);
    const tile={cx:100,cy:100,rx:22,ry:12,puddle};
    const source={left:85,top:79,width:43,height:55,mirror:true};
    expect(mirrorStrip(v,uv,tile,source,3.8)).toBe(true);
    for(let i=0;i<v.length;i+=2){
      const x=Math.abs(v[i]-100)/22,y=Math.abs(v[i+1]-100)/12;
      expect(puddle ? x*x+y*y : x+y).toBeLessThanOrEqual(1.00001);
      expect(uv[i]).toBeGreaterThanOrEqual(0);
      expect(uv[i]).toBeLessThanOrEqual(1);
      expect(uv[i+1]).toBeGreaterThanOrEqual(0);
      expect(uv[i+1]).toBeLessThanOrEqual(1);
    }
    expect(uv[1]).toBeGreaterThan(uv[uv.length-1]);
    expect(mirrorStrip(v,uv,tile,{...source,left:800},2)).toBe(false);
  });

  it('limits snowfall after a long pause, melts and leaves unrelated art unchanged',()=>{
    expect(weatherCover(0,600000,true,true)).toBeCloseTo(2/30);
    expect(weatherCover(.99,1000,true,true)).toBe(1);
    expect(weatherCover(.01,1000,false,true)).toBe(0);
    expect(spellTraceColor(0x376a)).toBeTruthy();
    expect(spellTraceColor(0x0f3f)).toBeUndefined();
  });
});

describe('spatial sound',()=>{
  const data={doorPiece:id=>id===100 ? {} : null};
  const me={x:1,y:2,z:0},source={x:5,y:2,z:0};
  const wall={x:3,y:2,z:0,height:20,isWall:true,id:99};
  const room=(...entries)=>({
    dynamicTallsAt:(x,y)=>entries.filter(t=>t.x===x && t.y===y),
    _dynamicTallsInBox:()=>entries,
  });

  it('distinguishes occluded speech from open doors, other floors and transparent windows',()=>{
    const open=room({...wall,id:101}), shut=room({...wall,id:100});
    expect(acousticBarrier(me,source,open,data)).toBe(0);
    expect(acousticBarrier(me,source,shut,data)).toBe(1);
    expect(acousticBarrier(me,source,room(wall),data)).toBe(2);
    expect(acousticBarrier(me,source,room({...wall,z:20}),data)).toBe(0);
    expect(acousticBarrier(me,source,room({...wall,isTransparent:true}),data)).toBe(0);
    expect(acousticMix(me,source,shut,data).gain).toBeLessThan(acousticMix(me,source,open,data).gain);
    expect(shelterExposure(me,shut,data,true)).toBeLessThan(shelterExposure(me,open,data,true));
    expect(shelterExposure(me,open,data,true,'cave')).toBe(0);
  });

  it('pans according to the isometric axes and respects the audio range',()=>{
    expect(acousticMix(me,source).pan).toBe(.5);
    expect(acousticMix(me,{x:1,y:6}).pan).toBe(-.5);
    expect(acousticMix(me,{x:1,y:25}).gain).toBe(0);
  });

  it('selects the floor above water and honours material and leg',()=>{
    const assets={tiledata:{statics:{9:{name:'wooden plank'}}},landAt:()=>({id:0xab,z:-5})};
    const tiles={visuals:new Map([[0,{floorTiles:new Map([[17,[{id:9,z:0,height:0}]]])}]])};
    expect(terrainUnder(me,assets,tiles)).toBe('wood');
    expect(terrainUnder(me,assets)).toBe('wet');
    expect(groundMaterial({name:'marble road'})).toBe('stone');
    expect(stepSound('wood',0)).not.toBe(stepSound('wood',1));
    expect(stepSound('silent',0)).toBeNull();
    expect(stepSound('wet',0)).toBe(0x25);
  });

  it('selects context motifs without server extensions',()=>{
    expect(sceneMotif({combat:true,target:{hpMax:2400}})).toBe('titan');
    expect(sceneMotif({night:true})).toBe('dusk');
    expect(sceneMotif({coastal:true})).toBe('coast');
    expect(sceneMotif({guild:true})).toBe('guild');
    expect(sceneMotif({region:'dungeon'})).toBe('stone');
  });
});
