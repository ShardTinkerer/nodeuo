import { describe, expect, it, vi } from 'vitest';
import { NodeUOJsonKind, serializeNodeUOMessage } from '@uo/nodeuo-protocol';
import { handleNodeUOText } from '../src/net/handlers.js';
import { offerNodeUOSession } from '../src/net/handlers/nodeuo-session.js';
import { Stage } from '../src/net/net-state.js';

function fixture(json = true) {
  const sent = [];
  return { id: 1, stage: Stage.CharList, nodeUOJsonTransport: json, nodeUOProtocol: null,
    nodeUOFeatures: new Map(), nodeUOJsonStats: {}, sent,
    sendNodeUOMessage: vi.fn((message) => { sent.push(message); return true; }),
    supportsNodeUO(feature) { return !!this.nodeUOProtocol && this.nodeUOFeatures.has(feature); },
    ctx: { config: { characterSlots: 3 }, commands: { commands: new Map() } } };
}

function accept(hello, changes = {}) {
  return serializeNodeUOMessage({ kind: NodeUOJsonKind.Accept, feature: 'protocol.session',
    payload: { protocol: 2, phase: hello.payload.phase, offerId: hello.payload.offerId,
      features: [], ...changes } });
}

describe('private character-selection metadata negotiation', () => {
  it('never adds private messages to a classic connection', () => {
    const state = fixture(false);
    expect(offerNodeUOSession(state, Date.now(), { phase: 'character-selection' })).toBe(false);
    expect(state.sendNodeUOMessage).not.toHaveBeenCalled();
  });

  it('advertises the exact creation limit without activating world features', () => {
    const state = fixture();
    offerNodeUOSession(state, Date.now(), { phase: 'character-selection' });
    const hello = state.sent[0];
    expect(hello.payload).toMatchObject({ phase: 'character-selection', features: [],
      limits: { characterSlots: 3 } });
    expect(handleNodeUOText(state, accept(hello))).toBe(true);
    expect(state.nodeUOCharacterSelectionNegotiated).toBe(true);
    expect(state.nodeUOProtocol).toBeNull();
    expect(state.nodeUOFeatures.size).toBe(0);
    expect(state.sent).toHaveLength(1);
  });

  it('does not let a delayed character-selection acceptance overwrite an in-world offer', () => {
    const state = fixture();
    offerNodeUOSession(state, Date.now(), { phase: 'character-selection' });
    const selectionHello = state.sent[0];
    state.stage = Stage.InWorld;
    offerNodeUOSession(state);
    const worldHello = state.sent[1];
    expect(worldHello.payload.offerId).not.toBe(selectionHello.payload.offerId);
    expect(handleNodeUOText(state, accept(selectionHello))).toBe(false);
    expect(state.nodeUOProtocol).toBeNull();
    expect(state._nodeUOSessionOffer.acceptedAt).toBeNull();
    expect(handleNodeUOText(state, accept(worldHello, { features: [{ id: 'social.state', version: 1 }] }))).toBe(true);
    expect(state.nodeUOProtocol).toMatchObject({ major: 2, json: true });
    expect(state.nodeUOFeatures.get('social.state')).toBe(1);
  });

  it('rejects a missing/stale offer id even when the acceptance claims the world phase', () => {
    const state = fixture();
    offerNodeUOSession(state, Date.now(), { phase: 'character-selection' });
    state.stage = Stage.InWorld;
    offerNodeUOSession(state);
    const hello = state.sent[1];
    expect(handleNodeUOText(state, accept(hello, { offerId: undefined }))).toBe(false);
    expect(handleNodeUOText(state, accept(hello, { offerId: 'obsolete-offer' }))).toBe(false);
    expect(state.nodeUOProtocol).toBeNull();
    expect(handleNodeUOText(state, accept(hello))).toBe(true);
  });
});
