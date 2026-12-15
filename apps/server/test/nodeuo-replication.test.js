import { describe, expect, it } from 'vitest';
import { NodeUOFeature } from '@uo/nodeuo-protocol';
import { installNodeUOReplication } from '../src/systems/nodeuo-replication.js';
import { EntityDirty, InterestManager } from '../src/world/interest-management.js';

describe('NodeUO interest replication', () => {
  it.each(['mobile', 'item'])('keeps new %s data and revisions until an actual deletion', async (kind) => {
    const serial = kind === 'item' ? 0x40000002 : 2;
    const interest = new InterestManager();
    const world = { interest, mobiles: new Map(), items: new Map() };
    const collection = kind === 'item' ? world.items : world.mobiles;
    const entity = { serial, x: 9, y: 17, z: 0, map: 1,
      ...(kind === 'item' ? { itemId: 0xb20 } : { body: 17, hp: 100 }) };
    interest.bindLocationResolver(() => collection.has(serial) ? { ...entity, sectorKey: 123 } : null);
    const sent = [];
    const state = {
      ctx: { world }, mobile: { serial: 1 }, _visibleMobiles: new Set([serial]), _visibleItems: new Set([serial]),
      _nodeUOWorld: { ready: true, baseline: 1, sequence: 1, sent: 0 },
      nodeUOJsonTransport: true, nodeUOFeatures: new Map([['world.components', 1], [NodeUOFeature.WorldDelta, 1]]),
      supportsNodeUO: (feature) => state.nodeUOFeatures.has(feature),
      sendNodeUOMessage: (msg) => { sent.push(...msg.payload.entities); return true; },
    };
    const replication = installNodeUOReplication({ world, connections: new Set([state]) });
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    collection.set(serial, entity);
    interest.mark(serial, EntityDirty.All | EntityDirty.Created, kind);
    interest.mark(serial, EntityDirty.Position, kind);
    await flush();
    expect(sent).toMatchObject([{ serial, type: kind, components: { position: { x: 9 } } }]);
    expect(sent[0].removed).toBeUndefined();
    interest.consume();
    expect(interest.revision(serial)).toBe(2);
    collection.delete(serial);
    interest.mark(serial, EntityDirty.Removed, kind);
    collection.set(serial, { ...entity, x: 12 });
    interest.mark(serial, EntityDirty.All, kind);
    await flush();
    expect(sent[1]).toMatchObject({ serial, type: kind, components: { position: { x: 12 } } });
    interest.consume();
    expect(interest.revision(serial)).toBe(4);
    const cursor = interest.changeLog.sequence;
    collection.delete(serial);
    interest.mark(serial, EntityDirty.Removed, kind);
    await flush();
    expect(sent).toHaveLength(3);
    expect(sent[2]).toMatchObject({ serial, removed: true });
    expect(interest.changesSince(cursor, { sectorKeys: [123] }).changes).toHaveLength(1);
    interest.consume();
    expect(interest.revision(serial)).toBe(0);
    replication.close();
  });

  it('coalesces scripted position changes into visible negotiated deltas only', async () => {
    const entity = { serial: 2, body: 17, x: 14, y: 20, z: 1, map: 1, direction: 3 };
    const interest = new InterestManager();
    const world = { interest, mobiles: new Map([[entity.serial, entity]]), items: new Map() };
    const sent = [];
    const enhanced = {
      mobile: { serial: 1 }, ctx: { world }, _visibleMobiles: new Set([entity.serial]),
      _nodeUOWorld: { ready: true, baseline: 7, sequence: 4, acknowledged: 3, sent: 0 },
      nodeUOJsonTransport: true, nodeUOFeatures: new Map([[NodeUOFeature.WorldDelta, 1]]),
      supportsNodeUO: (capability) => capability === NodeUOFeature.WorldDelta,
      sendNodeUOMessage: (message) => { sent.push(message); return true; },
    };
    const classic = { mobile: { serial: 3 }, _visibleMobiles: new Set([entity.serial]),
      supportsNodeUO: () => false, send: () => { throw new Error('private delta reached classic client'); } };
    const replication = installNodeUOReplication({ world, connections: new Set([enhanced, classic]) });

    interest.mark(entity.serial, EntityDirty.Position, 'mobile');
    entity.x = 15;
    interest.mark(entity.serial, EntityDirty.Position, 'mobile');
    await new Promise((resolve) => setImmediate(resolve));

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      feature: NodeUOFeature.WorldDelta,
      payload: { baseline: 7, entities: [{ serial: 2,
        components: { position: { x: 15, y: 20 } } }] },
    });
    expect(replication.diagnostics()).toMatchObject({
      pending: 0, scheduled: false, drains: 1, dirtyRows: 1,
      viewerRows: 2, classicSkipped: 1, jsonBatches: 1,
    });
    replication.close();
  });
});
