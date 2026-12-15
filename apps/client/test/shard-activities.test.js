import { describe, expect, it } from 'vitest';
import { activities, searchActivities, shardActivities } from '../src/ui/shard-activities.js';

describe('Folio activities',()=>{
  it('only offers known commands advertised by the current NodeUO connection',()=>{
    const catalogue={commands:[{name:'lab'},{name:'house'},{name:'lab'},{name:'house delete'},null,{name:'photo self'}]};
    expect(shardActivities(false,catalogue)).toEqual([]);
    expect(shardActivities(true,null)).toEqual([]);
    expect(shardActivities(true,catalogue).map(a=>a.line)).toEqual(['[lab','[house review']);
  });

  it('keeps the whole command list unique and every activity searchable by command',()=>{
    expect(new Set(activities.map(a=>a.command)).size).toBe(activities.length);
    const all=shardActivities(true,{commands:activities.map(a=>({name:a.command}))});
    expect(all.length).toBeGreaterThanOrEqual(24);
    for (const row of all) expect(searchActivities(all,row.line,row.group)).toContain(row);
    expect(searchActivities(all,' ECHOES   [Photo ')).toEqual([all.find(row=>row.command==='photo')]);
    expect(searchActivities(all,'[photo','Explore')).toEqual([]);
  });
});
