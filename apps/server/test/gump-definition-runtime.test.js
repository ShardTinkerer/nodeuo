import { describe, expect, it } from 'vitest';
import {
  compileGumpDefinition, configuredGump, createServerGumpRegistry,
  effectiveGumpDefinition, interpolateGumpText,
} from '../../scripts/src/gumps/definition-runtime.js';
import { openConfiguredGump } from '../../scripts/src/gumps/server-gumps.js';
import { mergeServerGumpCatalog } from '../../../tools/audit/server-gump-catalog.mjs';

describe('data-driven gump definitions', () => {
  it('interpolates values and compiles visual controls to unchanged UO layout syntax', () => {
    const definition = {
      definitionId: 'test', x: 40, y: 50, width: 240, height: 160, noResize: true, noDispose: true,
      controls: [
        { type: 'panel', x: 0, y: 0, width: 240, height: 160, artId: 5054 },
        { type: 'label', x: 20, y: 20, hue: 1153, text: 'Hello {{player.name}}' },
        { type: 'textentry', x: 20, y: 50, width: 160, height: 20, entryId: 7, text: '{{initial}}' },
        { type: 'button', x: 20, y: 100, normalId: 4005, pressedId: 4007, buttonId: 9 },
      ],
    };
    const result = compileGumpDefinition(definition, { player: { name: 'Britannian' }, initial: 'ready' });

    expect(result).toMatchObject({ x: 40, y: 50, texts: ['Hello Britannian', 'ready'] });
    expect(result.layout).toContain('{ resizepic 0 0 5054 240 160 }');
    expect(result.layout).toContain('{ nodispose }');
    expect(result.layout).toContain('{ noresize }');
    expect(result.layout).toContain('{ text 20 20 1153 0 }');
    expect(result.layout).toContain('{ textentry 20 50 160 20 1152 7 1 }');
    expect(result.layout).toContain('{ button 20 100 4005 4007 1 0 9 }');
  });

  it('uses a configured record when present and keeps a fallback for compatibility', () => {
    const definitions = new Map([['hello', { controls: [{ type: 'label', x: 1, y: 2, text: '{{text}}' }] }]]);
    expect(configuredGump(definitions, 'hello', { text: 'Hi' }, { layout: 'fallback' }).texts).toEqual(['Hi']);
    expect(configuredGump(definitions, 'missing', {}, { layout: 'fallback' })).toEqual({ layout: 'fallback' });
    expect(interpolateGumpText('{{missing}}!', {})).toBe('!');
  });

  it('opens any authored definition through the generic standard-gump bridge', () => {
    const definitions = new Map([['welcome', {
      definitionId: 'welcome', x: 40, y: 50, width: 200, height: 100,
      controls: [{ type: 'label', x: 10, y: 12, text: 'Welcome {{player.name}}' }],
    }]]);
    const sent = [];
    const gumps = { send: (...args) => sent.push(args) };
    const state = { mobile: { name: 'Admin' } };
    const callback = () => {};

    expect(openConfiguredGump(gumps, state, definitions, 'welcome', { player: state.mobile }, callback)).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0][0]).toBe(state);
    expect(sent[0][1]).toMatchObject({ x: 40, y: 50, texts: ['Welcome Admin'] });
    expect(sent[0][2]).toBe(callback);
    expect(openConfiguredGump(gumps, state, definitions, 'missing')).toBe(false);
  });
});

describe('reversible server gump layouts', () => {
  const controls = [{ type: 'label', text: 'Base' }, { type: 'button', buttonId: 99 }];
  const original = { definitionId: 'welcome', gumpId: 52, x: 8, y: 9, noMove: true, controls };
  const linked = { ...original, mode: 'source-linked', enabled: false };
  const source = { gumpId: 52, layout: 'JS', texts: ['hello'], serial: 12, values: { name: 'GM' } };
  const edits = [{ type: 'label', text: '{{texts.0}} {{name}} ({{original.serial}})' }];

  it('replaces controls as one array and only changes layout fields on configured gumps', () => {
    const changes = {
      x: 0, width: 400, height: 200, noMove: false, noClose: true, noResize: true, noDispose: true,
      controls: [{ type: 'label', text: 'Welcome {{name}}' }],
      definitionId: 'other', gumpId: 100, enabled: true, mode: 'source-linked', scope: 'client',
    };
    const entry = { ...original, override: { enabled: true, changes } };
    const saved = structuredClone(entry);
    const active = effectiveGumpDefinition(entry);
    expect(active).toMatchObject({ definitionId: 'welcome', gumpId: 52, width: 400, height: 200 });
    expect(active).not.toHaveProperty('mode');
    expect(active).not.toHaveProperty('enabled');
    expect(active).not.toHaveProperty('scope');
    for (const definitions of [[entry], new Map([['welcome', entry]])]) {
      expect(configuredGump(definitions, 'welcome', { name: 'GM' })).toEqual({
        x: 0, y: 9, gumpId: 52, texts: ['Welcome GM'],
        layout: '{ noclose } { nodispose } { noresize } { text 0 0 1149 0 }',
      });
    }
    expect(entry).toEqual(saved);
    entry.override.enabled = false;
    expect(effectiveGumpDefinition(entry)).toBe(entry);
    expect(compileGumpDefinition(entry)).toEqual(compileGumpDefinition(original));
  });

  it('selects by numeric ID, keeps source metadata and returns to JS or an enabled legacy layout', () => {
    const entry = { ...linked, override: { enabled: true, changes: { controls: edits } } };
    const { registry, resolve } = createServerGumpRegistry([entry]);
    expect(registry.get('welcome')).toBe(entry);
    expect(resolve(source)).toMatchObject({ gumpId: 52, texts: ['hello GM (12)'], serial: 12, values: source.values });
    expect(resolve({ ...source, definitionId: 'welcome', gumpId: 82 })).toMatchObject({ gumpId: 82, texts: ['hello GM (12)'] });
    entry.override.enabled = false;
    expect(resolve(source)).toBe(source);
    entry.enabled = true;
    expect(resolve(source).texts).toEqual(['Base']);
    entry.override.enabled = true;
    expect(resolve(source).texts).toEqual(['hello GM (12)']);
    entry.override.changes.controls = [];
    expect(resolve(source).texts).toEqual(['Base']);
  });

  it('does not capture ambiguous gump IDs or enable malformed drafts', () => {
    const active = { ...linked, override: { enabled: true, changes: { controls: edits } } };
    const { resolve } = createServerGumpRegistry(['one', 'two', 'three'].map(definitionId => ({ ...active, definitionId })));
    expect(resolve(source)).toBe(source);
    expect(resolve({ ...source, definitionId: 'two' }).texts).toEqual(['hello GM (12)']);
    for (const changes of [
      null, [], {}, { enabled: true, definitionId: 'other' }, { x: 42, noClose: 1 }, { y: Infinity },
      { width: -8 }, { controls: null }, { controls: [] }, { controls: [null] },
      { controls: [{ type: 'button' }] }, { controls: [{ type: 'label', hidden: true }] },
      { controls: [{ type: 'button', buttonId: null }] }, { controls: [{ type: 'textentry', entryId: 65536 }] },
      { controls: [{ type: 'textentry', entryId: 5 }, { type: 'textentry', entryId: 5 }] },
      { controls: [{ type: 'page' }] }, { controls: [...edits, { type: 'unknown' }] },
    ]) {
      const bad = { ...linked, override: { enabled: true, changes } };
      expect(createServerGumpRegistry([bad]).resolve(source)).toBe(source);
    }
    const empty = { ...linked, controls: [], override: { enabled: true, changes: { x: 45 } } };
    expect(createServerGumpRegistry([empty]).resolve(source)).toBe(source);
    const invalid = { ...linked, override: { enabled: 'true', changes: { controls: edits } } };
    expect(createServerGumpRegistry([invalid]).resolve(source)).toBe(source);
  });

  it('retains user edits and explicit false flags when refreshing the source catalogue', () => {
    const generated = { ...linked, sourceLine: 20, controls: [] };
    const authored = {
      ...linked, sourceLine: 13, enabled: true, noMove: false, noClose: true, noResize: false, noDispose: true,
      override: { enabled: false, changes: { controls: edits, x: 88 } },
    };
    const [merged] = mergeServerGumpCatalog([generated], [authored]);
    expect(merged).toMatchObject({ ...authored, sourceLine: 20 });
    expect(mergeServerGumpCatalog([generated], [])).toEqual([generated]);
    expect(() => mergeServerGumpCatalog([], [authored])).toThrow(/discard/);
    expect(() => mergeServerGumpCatalog([generated], [authored, authored])).toThrow(/duplicate/);
    expect(() => mergeServerGumpCatalog([generated], {})).toThrow(/array/);
  });
});
