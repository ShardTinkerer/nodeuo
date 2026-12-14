import { itemBySerial } from '../../../_entities.js';
import { destroyItemBySerial } from '../../../_items.js';
import { inRange, nearbyClients, nearbyMobiles } from '../../../_spatial.js';
import { teleportMobile } from '../../../_movement.js';
import { openStandardList } from '../../../commands/_standard-list-gump.js';

export function available(api, item, user, range = 2) {
  return !!user?.client && user.client.mobile === user && !user.ghost && user.hp > 0
    && !item?.parent && itemBySerial(api, item?.serial) === item
    && inRange(user, item, range) && Math.abs(user.z - item.z) <= 16
    && (item.nodeUOWorldLayer || 'base') === (user.nodeUOWorldLayer || 'base');
}

export function forgetItem(api, item, owner) {
  if (!item || itemBySerial(api, item.serial) !== item || !destroyItemBySerial(api, item.serial)) return;
  if (!api.protocol?.removeEntity) return;
  const packet = api.protocol.removeEntity(item.serial);
  for (const mob of owner ? [owner] : nearbyClients(api, item)) {
    try { mob.client?.send?.(packet); } catch { /* resync when reconnecting */ }
  }
}

export function travel(api, user, dest) {
  const followers = [...nearbyMobiles(api,user,user,3)].filter(m => m.controlMaster === user.serial &&
    !m.ghost && m.hp > 0 && !m.stabled && !m.client && !m.isPlayer &&
    (m.nodeUOWorldLayer || 'base') === (user.nodeUOWorldLayer || 'base'));
  if (!teleportMobile(api,user,dest,{state:user.client,refresh:true})) return false;
  for (const pet of followers) teleportMobile(api,pet,dest);
  return true;
}

// The anchor, character and connection are bound to each individual reply.
// This also protects delayed replies after a wipe or a dungeon timeout.
export function choose(api, item, user, title, rows, action, range = 2) {
  const state = user.client;
  let handled = false;
  openStandardList(api,state,{
    title, gumpId:0x584d4c51, rows,
    onSelect(row) {
      if (handled || user.client !== state || !available(api,item,user,range)) return;
      handled = true;
      action(row);
    },
  });
}

// Walk through a randomized 4 x 4 maze. Every road in the maze is
// bidirectional. The server alone decides whether the next cell is open.
export function maze(api, item, user, title, active, success, failure, range = 2) {
  const edges = Array.from({length:16}, () => new Set());
  const marks = new Set();
  const neighbors = i => [[-4,'North'],[1,'East'],[4,'South'],[-1,'West']]
    .map(([step,label])=>({cell:i+step,label})).filter(({cell}) =>
      cell >= 0 && cell < 16 && Math.abs(i%4-cell%4)<=1);
  function visit(i) {
    marks.add(i);
    const candidates = neighbors(i);
    while (candidates.length) {
      const [{cell}] = candidates.splice(Math.floor(Math.random()*candidates.length),1);
      if (marks.has(cell)) continue;
      edges[i].add(cell);
      edges[cell].add(i);
      visit(cell);
    }
  }
  visit(0);
  const position = i => 'ABCD'[i % 4] + (1 + Math.floor(i/4));
  const visited = new Set();
  const state = user.client;
  function step(i) {
    if (!active()) return;
    if (i === 15) return success();
    const rows = neighbors(i).map(({cell,label}) => ({
      cell, label:label + ' to ' + position(cell) + (edges[i].has(cell) ? '   [open]' : '   [trap]'),
    }));
    visited.add(i);
    const texts = [title, 'Find a route to D4', ...rows.map(row=>row.label)];
    const layout = ['{ page 0 }','{ resizepic 0 0 5054 510 304 }','{ checkertrans 12 12 486 280 }',
      '{ text 26 18 1153 0 }','{ text 256 18 53 1 }'];
    const label = (x,y,hue,text) => {
      const index = texts.push(text)-1;
      layout.push('{ text '+x+' '+y+' '+hue+' '+index+' }');
    };
    for (let j=0;j<16;j++) {
      const x=24+(j%4)*54, y=54+Math.floor(j/4)*51;
      const here = i===j;
      layout.push('{ resizepic '+x+' '+y+' '+(here?3000:2620)+' 50 47 }');
      label(x+14,y+11,here?53:j===15?68:visited.has(j)?99:1153,position(j));
    }
    label(26,264,53,'Here: ' + position(i));
    label(127,264,99,'Visited: '+visited.size);
    label(256,54,1153,'Choose a passage');
    rows.forEach((row,n)=>{
      const y=87+37*n;
      layout.push('{ button 256 '+y+' 4005 4007 1 0 '+(100+n)+' }',
        '{ text 290 '+y+' '+(edges[i].has(row.cell)?68:33)+' '+(n+2)+' }');
    });
    label(256,242,1153,'Backtracking is safe.');
    label(256,264,68,'The green tile is the exit.');
    let handled=false;
    api.gumps.send(state,{
      definitionId:'server:xml-encounters:maze',gumpId:0x584d4c4d,
      layout:layout.join(' '),texts,
    },response=>{
      if (handled || user.client!==state || !available(api,item,user,range) || !active()) return;
      handled=true;
      const row=rows[(response?.buttonId|0)-100];
      if (!row) return;
      if (!edges[i].has(row.cell)) return failure();
      step(row.cell);
    });
  }
  step(0);
}
