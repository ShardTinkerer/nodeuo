import { describe, expect, it, vi } from 'vitest';
import { dictionaryFrom, layoutSnapshot, lighthouseScene, localPage, markOf, newPin, PackIndex, restoreLayout, themeFor, THEMES } from '../src/ui/voyage.js';
import { gameHour, readClock, sunProjection, weatherFromTimeline } from '../src/world/sky.js';
import { planIssues } from '../src/ui/ward-plan.js';
import { ReplayBuffer, webm } from '../src/ui/voyage-replay.js';
import { Camera } from '../src/renderer/camera.js';

describe('Travel folio', () => {
  it('pans briefly without moving the player and yields to manual panning',()=>{
    const now=vi.spyOn(performance,'now').mockReturnValue(0);
    try {
      const camera=new Camera();
      const container={scale:{set(){}},position:{set(){}}};
      camera.apply(container);
      const origin=camera.cx;
      camera.storyPan(2);
      now.mockReturnValue(1800);
      camera.apply(container);
      expect(camera.cx).toBeGreaterThan(origin);
      expect(camera.cx-origin).toBeLessThanOrEqual(88);
      expect(camera.worldX).toBe(0);
      now.mockReturnValue(3600);
      camera.apply(container);
      expect(camera.cx).toBe(origin);
      camera.storyPan(6);
      camera.panBy(15,0);
      now.mockReturnValue(4200);
      camera.apply(container);
      expect(camera.cx).toBe(origin-15);
      expect(camera._storyPan).toBeNull();
    } finally { now.mockRestore(); }
  });
  it('drops whole VP8 groups at both replay limits',()=>{
    const b = new ReplayBuffer();
    const bytes=new Uint8Array(8);
    for (let ms=0;ms<=30000;ms+=50) b.push({key:ms%1000===0,ms,bytes});
    expect(b.frames[0].ms).toBe(1000);
    expect(b.frames[0].key).toBe(true);
    expect(webm(b.frames,320,180).type).toBe('video/webm');
    b.push({key:true,ms:31000,bytes:new Uint8Array(16*1024*1024)});
    expect(b.frames).toHaveLength(1);
    b.push({key:false,ms:31050,bytes});
    expect(b.frames).toHaveLength(0);
    expect(webm(b.frames,320,180)).toBeNull();
  });
  it('only links available decorations to earlier active trials', () => {
    const trial = {enabled:true,effect:'awaken',trial:{voices:1},targets:[77]};
    const reward = {enabled:true,effect:'change',after:1,targets:[78]};
    const props = [{serial:77},{serial:78}];
    expect(planIssues([trial,reward],props)).toEqual(['','']);
    expect(planIssues([reward,trial],props)[0]).toMatch(/earlier/);
    expect(planIssues([{...trial,enabled:false},reward],props)[1]).toMatch(/paused/);
    expect(planIssues([trial,reward],props.slice(0,1))[1]).toMatch(/decoration/);
  });
  it('accepts only known local artwork and phase pairs', () => {
    const gump = {gumpSerial:0x56455350,textLines:['The Last Lighthouse of Vesper','Dark waters']};
    expect(lighthouseScene(gump)).toBe('vesper-night');
    expect(lighthouseScene({...gump,gumpSerial:212})).toBeNull();
    gump.textLines[1] = 'Light restored';
    expect(lighthouseScene(gump)).toBe('vesper-dawn');
    gump.textLines[1] = '../../';
    expect(lighthouseScene(gump)).toBeNull();
    expect(themeFor('constructor')).toBe(THEMES.Classic);
  });
  it('keeps source and translations separate and validates a dictionary', () => {
    const source = ['<b>Vesper</b>','Hello<br>World','constructor'];
    const dictionary = dictionaryFrom({Vesper:'Port'});
    expect(localPage(source,dictionary)).toEqual([
      {source:'Vesper',gloss:'Port'}, {source:'Hello\nWorld',gloss:''},{source:'constructor',gloss:''}]);
    expect(source[0]).toBe('<b>Vesper</b>');
    expect(()=>dictionaryFrom({foo:{bar:true}})).toThrow();
    expect(()=>dictionaryFrom(Array(4))).toThrow();
  });
  it('keeps coordinates bounded and refuses URLs and dangerous data in pictures', () => {
    const p = {x: 400,y:600,map:1};
    expect(newPin(p,'  Dock   ','',0)).toEqual({...p,note:'Dock',picture:'',now:0});
    expect(newPin({...p,x:-1},'note')).toBeNull();
    expect(newPin(p,'','https://invalid')).toBeNull();
    expect(newPin(p,'','data:image/svg+xml;base64,aa')).toBeNull();
    expect(newPin(p,'','data:image/webp;base64,AAAA')).toBeTruthy();
    expect(newPin(p,'a'.repeat(800)).note).toHaveLength(360);
  });
  it('indexes nested bags and lets current items override last sightings', () => {
    const index = new PackIndex();
    const item = { serial:29, name:'Compass', itemId:1, hue:12 };
    const name = i => i.name;
    index.update(5,[{serial:8,name:'Velvet pouch'}],name);
    index.update(8,[item],name);
    const marks = {[markOf(item)]:{favorite:true,note:'keepsake'}};
    expect(index.list(new Set(),marks,'keepsake')[0]).toMatchObject({path:'#5 › Velvet pouch', favorite:true,live:false});
    index.update(9,[item],name);
    expect(index.list(new Set([9]),marks,'compass')).toHaveLength(1);
    expect(index.list(new Set([9]),marks)[0]).toMatchObject({path:'#9', live:true});
    index.update(9,[{...item,hue:13}],name);
    expect(index.list(new Set([9]),marks,'compass')[0].favorite).toBe(false);
  });
  it('breaks container cycles and caps retained inventory data', () => {
    const index = new PackIndex();
    index.update(5,[{serial:5}],()=> 'bag');
    expect(index.list(new Set(),{})[0].path).toBe('bag');
    for(let i=0;i<60;i++) index.update(i,[{serial:i+1}],()=> 'bag');
    expect(index.bags.size).toBe(32);
  });
  it('recalls local gumps at equivalent anchors without moving server layouts', () => {
    const local = {canMove:true,type:'skills',positionKey:'skills',gumpSerial:320,width:200,height:100,x:400,y:300,setPosition:vi.fn()};
    const shard = {...local,isServerLayout:true,setPosition:vi.fn()};
    const states = layoutSnapshot([local,shard],1000,700,1);
    expect(states).toEqual([{id:'skills',x:.5,y:.5}]);
    expect(restoreLayout(states,[local,shard],1600,1200,2)).toBe(1);
    expect(local.setPosition).toHaveBeenCalledWith(300,250);
    expect(shard.setPosition).not.toHaveBeenCalled();
    expect(restoreLayout([{id:'skills',x:-1,y:3}],[local],1600,1200,1)).toBe(0);
  });
});

describe('Shard sky', () => {
  it('advances only a known clock and wraps at midnight', () => {
    const morning = readClock(7,undefined,0);
    expect(gameHour(morning,60000)).toBe(7);
    expect(gameHour(readClock(23,24000,0),2000)).toBe(1);
    expect(readClock(24,24000)).toBeNull();
    expect(sunProjection(null,0).skew).toBe(.5);
    expect(sunProjection(7,0).skew).toBeGreaterThan(0);
    expect(sunProjection(19,0).skew).toBeLessThan(0);
    expect(sunProjection(14,0).opacity).toBeGreaterThan(sunProjection(0,12).opacity);
  });
  it('retains particles on a light-only delta and respects explicit zero', () => {
    const rain = weatherFromTimeline({weather:0,intensity:30,temperature:-4});
    expect(rain).toEqual({kind:0,particles:30,temperature:-4});
    expect(weatherFromTimeline({weather:0},rain)).toEqual(rain);
    expect(weatherFromTimeline({weather:0,intensity:0},rain).particles).toBe(0);
    expect(weatherFromTimeline({weather:254,intensity:70},rain).particles).toBe(0);
    expect(weatherFromTimeline({weather:2,intensity:100000},rain).particles).toBe(70);
    expect(weatherFromTimeline({lightLevel:5},rain)).toBeNull();
  });
});
