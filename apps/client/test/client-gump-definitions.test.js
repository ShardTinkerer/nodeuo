import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyControlOverride, clientGumpDefinitions, controlAtPath,
  normalizeDefinition } from '../src/managers/client-gump-definitions.js';
import { composeRuntimeCatalog } from '../scripts/gump-catalog.mjs';

function localWindow() {
  const title = {
    x: 1, y: 7, layoutId: 'window-title', visible: true, node: { alpha: 1 },
    setPosition(x, y) { this.x = x; this.y = y; },
    setText(value) { this._cachedText = value; }, _cachedText: 'Private title',
  };
  return {
    type: 'sample', x: 8, y: 17, width: 130, height: 49, canMove: true,
    node: { alpha: 1 }, children: [title], serverSerial: 0,
    setPosition(x, y) { this.x = x; this.y = y; },
  };
}

const definition = {
  definitionId: 'client:sample', scope: 'client', type: 'sample',
  behavior: { enabled: true, canMove: false }, frame: { enabled: true, x: 24, y: null },
  controlOverrides: [{ controlId:'window-title', text:'Updated title', y:4, opacity:.5 }],
};
function fetchCatalog(payload) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok:true, json:async () => payload })));
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('client gump editing', () => {
  it('treats omitted values as unchanged and accepts intentional zeroes', () => {
    const g = localWindow();
    expect(applyControlOverride(g, { path:'0', x:0, y:null, width:'', opacity:0 })).toBe(true);
    expect(g.children[0]).toMatchObject({ x:0, y:7, node:{alpha:0} });
    expect(controlAtPath(g, '/')).toBeNull();
    expect(controlAtPath(g, [null])).toBeNull();
    expect(applyControlOverride(g, {path:'0', controlId:'absent', x:5})).toBe(false);
  });

  it('rejects shard windows and non-client records, even with no owner serial', async () => {
    expect(normalizeDefinition({ ...definition, scope:'server' })).toBeNull();
    fetchCatalog([definition]);
    await clientGumpDefinitions.load();
    for (const mark of [{isServerLayout:true},{serverSerial:42}]) {
      const g = { ...localWindow(), ...mark };
      expect(clientGumpDefinitions.apply(g)).toBeNull();
      expect(clientGumpDefinitions.applyControls(g,definition)).toBe(0);
      expect(clientGumpDefinitions.snapshot(g)).toBeNull();
      expect(g.children[0].y).toBe(7);
    }
  });

  it('exports paths without text or form contents and restores removed overrides in place', async () => {
    const g = localWindow();
    const child = g.children[0];
    child.children = [{ value:'Private input', onClick:vi.fn() }];
    fetchCatalog([definition]);
    await clientGumpDefinitions.reload([g]);
    expect(g).toMatchObject({ x:24, y:17, canMove:false });
    expect(child._cachedText).toBe('Updated title');
    const snapshot = clientGumpDefinitions.snapshot(g);
    expect(snapshot.controls.map(c => c.path)).toEqual(['0','0.0']);
    expect(JSON.stringify(snapshot)).not.toMatch(/Private|Updated|onClick/);
    fetchCatalog([]);
    await clientGumpDefinitions.reload([g]);
    expect(g).toMatchObject({ x:8, y:17, canMove:true });
    expect(g.children[0]).toBe(child);
    expect(child).toMatchObject({ y:7, node:{alpha:1}, _cachedText:'Private title' });
  });

  it('retains the previous catalogue if loading malformed data fails', async () => {
    const g = localWindow();
    fetchCatalog([definition]);
    await clientGumpDefinitions.reload([g]);
    vi.spyOn(console,'warn').mockImplementation(() => {});
    fetchCatalog({ records:[] });
    expect((await clientGumpDefinitions.reload([g])).ok).toBe(false);
    expect(clientGumpDefinitions.find(g)?.definitionId).toBe(definition.definitionId);
    expect(g.x).toBe(24);
  });
});

describe('optional client override layer', () => {
  const changes = {
    frame: { enabled:true, opacity:.3 },
    behavior: { enabled:true, canClose:false },
    controlOverrides: [{controlId:'window-title', x:40}],
  };
  const layered = (enabled, patch = changes) => ({...definition, override:{enabled,changes:patch}});

  it('regenerates metadata without flattening active layers or dropping disabled and orphaned drafts', () => {
    const generated = [{...definition,source:'new.js'}, {...definition,definitionId:'client:inactive'}];
    const previous = [layered(true), {...layered(false),definitionId:'client:inactive'},
      {...layered(false),definitionId:'client:orphan'}];
    const original = structuredClone(previous);
    const once = composeRuntimeCatalog(generated,previous);
    expect(composeRuntimeCatalog(generated,once)).toEqual(once);
    expect(previous).toEqual(original);
    expect(once[0]).toMatchObject({source:'new.js',frame:definition.frame,controlOverrides:definition.controlOverrides});
    expect(once[2].orphaned).toBe(true);
    expect(once.map(entry => entry.override)).toEqual(original.map(entry => entry.override));
    expect(() => composeRuntimeCatalog(generated,[definition,definition])).toThrow(/duplicate/);
    expect(() => composeRuntimeCatalog(generated,{invalid:true})).toThrow(/array/);
  });

  it('uses whole sections, leaves the input intact and never replaces class or scope', () => {
    const raw = layered(true, {
      ...changes, definitionId:'client:other', type:'other', className:'Gump',
      scope:'server', abstract:true, injection:'ignored',
    });
    const before = structuredClone(raw);
    const resolved = normalizeDefinition(raw);
    expect(raw).toEqual(before);
    expect(resolved).toMatchObject({definitionId:definition.definitionId,type:'sample',className:'',scope:'client'});
    expect(resolved.abstract).toBeUndefined();
    expect(resolved.injection).toBeUndefined();
    expect(resolved.frame).toEqual(changes.frame);
    expect(resolved.behavior).toEqual(changes.behavior);
    expect(resolved.controlOverrides).toEqual(changes.controlOverrides);
    expect(normalizeDefinition({...raw,scope:'server'})).toBeNull();
  });

  it('accepts [] as a deliberate replacement and retains unlisted bundled sections', () => {
    const effective = normalizeDefinition(layered(true,{controlOverrides:[]}));
    expect(effective.controlOverrides).toEqual([]);
    expect(effective.frame).toEqual(definition.frame);
    expect(effective.behavior).toEqual(definition.behavior);
  });

  it('ignores malformed and disabled layers without losing pre-existing edits', () => {
    for (const override of [undefined, null, [], {}, {enabled:'true',changes},
      {enabled:false,changes}, {enabled:true,changes:[]},
      {enabled:true,changes:{frame:null,behavior:[],controlOverrides:42}},
      {enabled:true,changes:{frame:{enabled:'yes'},behavior:0,controlOverrides:[null]}}]) {
      const effective = normalizeDefinition({...definition,override});
      expect(effective.frame).toEqual(definition.frame);
      expect(effective.behavior).toEqual(definition.behavior);
      expect(effective.controlOverrides).toEqual(definition.controlOverrides);
    }
  });

  it('alternates bundled and custom settings on live controls without cumulative mutations', async () => {
    const g = localWindow();
    const shard = {...localWindow(),isServerLayout:true};
    g.canClose = true;
    const title = g.children[0];
    for (const enabled of [false,true,false,true,false]) {
      fetchCatalog([layered(enabled)]);
      await clientGumpDefinitions.reload([g,shard]);
      expect(g.children[0]).toBe(title);
      expect(g).toMatchObject(enabled
        ? {x:8,y:17,canClose:false,canMove:true,node:{alpha:.3}}
        : {x:24,y:17,canClose:true,canMove:false,node:{alpha:1}});
      expect(title).toMatchObject(enabled
        ? {x:40,y:7,_cachedText:'Private title',node:{alpha:1}}
        : {x:1,y:4,_cachedText:'Updated title',node:{alpha:.5}});
      expect(shard).toMatchObject({x:8,canMove:true,children:[{x:1,y:7,_cachedText:'Private title'}]});
      expect(shard._clientGumpDefinition).toBeUndefined();
    }
  });

  it('undoes automatic frame growth, nested background edits and text measurement', async () => {
    const g = localWindow();
    const title = g.children[0];
    const setSize = function(width,height) { this.width = width; this.height = height; };
    const bg = g._bg = {layoutId:'background',width:130,height:49,setSize};
    g.children.push(bg);
    Object.assign(title,{width:45,height:10,setSize,setText(text){ this._cachedText = text; this.width = text.length; }});
    Object.assign(g,{_w:130,_h:49,setSize,fitContentBounds() {
      if (title.x + title.width > this._w) {
        this._w = this.width = title.x + title.width;
        this._bg.setSize(this._w, this._h);
      }
    }});
    const base = {type:'sample',definitionId:'client:sample'};
    for (const frame of [{enabled:false},{enabled:true,width:240}]) {
      fetchCatalog([{...base,override:{enabled:true,changes:{ frame, controlOverrides:[
        {controlId:'window-title',x:360,width:80,text:'Expanded'},
        {controlId:'background', width:175},
      ]}}}]);
      await clientGumpDefinitions.reload([g]);
      expect(g.width).toBe(440);
      fetchCatalog([base]);
      await clientGumpDefinitions.reload([g]);
      expect(g.width).toBe(130);
      expect(bg.width).toBe(130);
      expect(title).toMatchObject({x:1,width:45,_cachedText:'Private title'});
    }
  });
});
