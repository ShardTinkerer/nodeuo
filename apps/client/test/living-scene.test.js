import { describe, it, expect } from 'vitest';
import { acceptLivingScene, livingScene } from '../src/world/living-scene.js';

const world = () => ({ mapId: 1, player: { serial: 27 } });
function payload() {
  const p = { x: 5832, y: 1112, map: 1, z: 0 };
  return {
    viewer: 27,
    map: 1,
    sites: [
      {
        ...p,
        id: 'moonwell',
        name: 'Ember Yard',
        phase: 'burning',
        health: 65,
        radius: 5,
        spell: '',
        parts: [{ ...p, kind: 'forge', serial: 0x40000000, phase: 'burning' }],
        history: [{ at: 7, text: 'Smoke rises.' }],
      },
    ],
    residents: [
      {
        serial: 35,
        name: 'Ivo',
        activity: 'Taking shelter',
        mode: 'shelter',
        destination: p,
        next: '12:00 Resting',
      },
    ],
  };
}
describe('negotiated living scenes', () => {
  it('only exposes a recent snapshot on the same connection character and facet', () => {
    const w = world();
    expect(livingScene(w).sites).toHaveLength(0);
    expect(acceptLivingScene(w, payload(), 1000)).toBe(true);
    const s = livingScene(w, 6000);
    expect(s.sites[0].parts[0].phase).toBe('burning');
    expect(s.residents[0].mode).toBe('shelter');
    expect(livingScene(w, 6001)).toBe(s);
    w.mapId = 0;
    expect(livingScene(w, 6001).sites).toHaveLength(0);
    w.mapId = 1;
    w.player.serial = 30;
    expect(livingScene(w, 6001).residents).toHaveLength(0);
    w.player.serial = 27;
    expect(livingScene(w, 21000).sites).toHaveLength(0);
  });
  it('bounds drawing work and rejects invalid coordinates and unknown motifs', () => {
    const w = world(),
      snap = payload();
    const [s] = snap.sites,
      [r] = snap.residents;
    snap.sites.push({ ...s, spell: 'other' }, { ...s, x: Infinity }, { ...s, radius: 900 });
    s.parts.push({ ...s.parts[0], x: 0 }, { ...s.parts[0], serial: 42 }, { ...s.parts[0], phase: 'unknown' });
    snap.residents.push({ ...r, mode: 'teleport' }, { ...r, destination: { ...r.destination, map: 0 } });
    acceptLivingScene(w, snap);
    expect(livingScene(w).sites).toHaveLength(1);
    expect(livingScene(w).residents).toHaveLength(1);
    expect(livingScene(w).sites[0].parts).toHaveLength(1);
    acceptLivingScene(w, { ...snap, sites: Array(79).fill(s), residents: Array(50).fill(r) });
    expect(livingScene(w).sites).toHaveLength(8);
    expect(livingScene(w).residents).toHaveLength(24);
    expect(acceptLivingScene(w, { ...snap, sites: 'bad' })).toBe(false);
  });
  it('replaces rather than merges scenes and never injects gameplay entities', () => {
    const w = world();
    acceptLivingScene(w, payload());
    acceptLivingScene(w, { ...payload(), sites: [], residents: [] });
    expect(livingScene(w)).toMatchObject({ sites: [], residents: [] });
    expect(w.items).toBeUndefined();
    expect(w.mobiles).toBeUndefined();
  });
});
