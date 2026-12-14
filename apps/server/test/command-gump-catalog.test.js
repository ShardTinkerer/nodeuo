import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gumps } from '../src/net/handlers.js';
import { createServerGumpRegistry } from '../../scripts/src/gumps/definition-runtime.js';
import { openStandardList } from '../../scripts/src/commands/_standard-list-gump.js';
import { maze } from '../../scripts/src/items/scripts/world/_encounter.js';
import { openGuildRoster } from '../../scripts/src/commands/guild/_roster.js';
import registerLfg from '../../scripts/src/commands/lfg.js';
import registerMail from '../../scripts/src/commands/mail.js';
import registerActivities from '../../scripts/src/commands/system/activities.js';
import registerCalendar from '../../scripts/src/commands/system/calendar.js';

const definitions = ['gumps', 'server-gump-catalog'].flatMap(file =>
  JSON.parse(readFileSync(new URL(`../../scripts/src/data/config/${file}.json`, import.meta.url), 'utf8')));

// Exercise actual command sends, including the subviews sharing one UO ID.
function commandGumps() {
  const commands = new Map();
  const state = { mobile: { serial: 1 }, accountName: 'player' };
  const message = { id: 'abcdef00', from: 'sender', sentAt: 1, body: 'Hello' };
  const event = { id: 'event', title: 'Market', status: 'active' };
  const system = { id: 'activity', name: 'Hunt', summary: 'Test', stages: [] };
  const sends = [];
  const api = {
    commands: { register: command => commands.set(command.name, command) },
    gumps: { send: (_state, spec, callback) => sends.push({ spec, callback }) },
    ctx: {
      partyFinder: { list: () => [] },
      playerMail: { list: () => [message], read: () => ({ ok: true, message }), unreadCount: () => 1 },
      platformOperations: { listLiveEvents: () => ({ events: [event] }) },
    },
    systems: { gameSystems: {
      catalogSnapshot: () => ({ systems: [system] }), definition: () => system, leaderboard: () => [],
      instanceForPlayer: () => null, joinableForSystem: () => null, activeForSystem: () => null,
    } },
  };
  for (const register of [registerLfg, registerMail, registerActivities, registerCalendar]) register(api);
  const run = name => commands.get(name).run({ state }, []);
  const click = buttonId => sends.at(-1).callback({ buttonId });
  const capture = (name, open) => {
    const before = sends.length;
    open();
    if (sends.length !== before + 1) throw new Error(`Expected one send from ${name}`);
    return { definitionId: `server:commands-${name}`, spec: sends.at(-1).spec };
  };
  maze(api, {}, { client:state }, 'West maze', () => true, () => {}, () => {});
  const puzzle = sends.pop().spec;
  return [
    {definitionId:'server:xml-encounters:maze',spec:puzzle},
    capture('standard-list-gump:open-standard-list', () => openStandardList(api, state, { title: 'List', rows: [], gumpId: 123 })),
    capture('guild-roster:open-guild-roster', () => openGuildRoster(api, state, { name: 'Guild' })),
    capture('lfg:show', () => run('lfg')),
    capture('mail:open-inbox-2', () => run('mail')),
    capture('mail:open-message-1', () => click(100)),
    capture('system-activities:open-list-1', () => run('activities')),
    capture('system-activities:open-detail-3', () => click(100)),
    capture('system-activities:open-leaderboard-2', () => click(4)),
    capture('system-calendar:show-2', () => run('calendar')),
    capture('system-calendar:detail-1', () => click(100)),
  ];
}

function encode(spec, resolveServerGumpOverride) {
  let packet;
  const state = { mobile: { serial: 1 }, ctx: { systems: { resolveServerGumpOverride } },
    send: bytes => { packet = Buffer.from(bytes); } };
  gumps.send(state, spec);
  return packet;
}

describe('classic command gump catalogue', () => {
  it.each(commandGumps())('selects and restores only $definitionId without changing the protocol ID', ({ definitionId, spec }) => {
    const changes = { x: 62, controls: [{ type: 'label', text: 'Edited {{texts.0}}' }] };
    const override = { enabled: true, changes };
    const { resolve } = createServerGumpRegistry(definitions.map(row =>
      row.definitionId === definitionId ? { ...row, enabled: false, override } : row));
    const baseline = encode({ gumpId: spec.gumpId, layout: spec.layout, texts: spec.texts });
    const edited = encode(spec, resolve);
    expect(edited[0]).toBe(0xb0);
    expect(edited.readUInt32BE(7)).toBe(spec.gumpId);
    expect(edited.readUInt32BE(11)).toBe(62);
    expect(edited.includes(Buffer.from(`Edited ${spec.texts[0]}`, 'utf16le').swap16())).toBe(true);
    override.enabled = false;
    expect(resolve(spec)).toBe(spec);
    expect(encode(spec, resolve)).toEqual(baseline);
  });
});
