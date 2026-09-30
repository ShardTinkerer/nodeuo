import { describe, expect, it } from 'vitest';
import { analyzeQuestChains, analyzeQuestDialog, simulateQuestDialog } from '../src/admin/quest-debugger.js';

describe('read-only quest dialogue debugger', () => {
  const quest = { id: 'rescue', objectives: [{ kind: 'visit', target: 'cave', count: 1 }],
    dialog: {
      intro: { text: 'Help?', options: [{ reply: 'Yes', accept: true, goto: 'accepted' }, { reply: 'No', exit: true }] },
      accepted: { text: 'Go to the cave.', options: [{ reply: 'More', goto: 'intro' }] },
      unused: { text: 'Unused' },
    } };

  it('finds unreachable nodes and preserves the input while simulating choices', () => {
    const before = JSON.stringify(quest);
    const analysis = analyzeQuestDialog(quest);
    expect(analysis.unreachable).toEqual(['unused']);
    expect(analysis.missing).toEqual([]);
    const simulation = simulateQuestDialog(quest, [0, 0, 1]);
    expect(simulation).toMatchObject({ ok: true, status: 'exit' });
    expect(simulation.transcript.map((row) => row.id)).toEqual(['intro', 'accepted', 'intro']);
    expect(JSON.stringify(quest)).toBe(before);
  });

  it('reports broken links and invalid choice sequences', () => {
    const broken = { dialog: { intro: { options: [{ goto: 'missing' }] } } };
    expect(analyzeQuestDialog(broken).missing).toMatchObject([{ from: 'intro', to: 'missing' }]);
    expect(simulateQuestDialog(broken, [0])).toMatchObject({ ok: false, error: 'missing node missing' });
    expect(simulateQuestDialog(quest, [-1]).ok).toBe(false);
  });

  it('reports chain stages whose objective type has no automatic hook', () => {
    const report = analyzeQuestChains({ c: { title: 'Chain', stages: [
      { id: 1, objectives: [{ kind: 'slay', target: 'orc' }, { kind: 'collect', resource: 'gem' }, { kind: 'use', target: 'lever' }] },
      { id: 2, objectives: [{ kind: 'tithe', amount: 100 }] },
    ] } });
    expect(report.chains[0].stages[0].next).toBe(2);
    expect(report.unsupported).toMatchObject([{ chain: 'c', stage: 1, kind: 'use', target: 'lever' }]);
  });
});
