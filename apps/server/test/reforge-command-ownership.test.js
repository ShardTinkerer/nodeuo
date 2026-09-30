import { describe, expect, it, vi } from 'vitest';
import registerReforge from '../../scripts/src/commands/crafting/reforge.js';

describe('player reforge ownership', () => {
  it('previews without mutation and rejects a forged serial outside the backpack', () => {
    const player = { serial: 1 };
    const pack = { serial: 10, itemId: 0x0E75, parent: 1, layer: 21 };
    const tool = { serial: 11, parent: 10, _runicTool: 'verite', _uses: 5 };
    const owned = { serial: 12, parent: 10, name: 'Sword', crafterSerial: 1 };
    const remote = { serial: 13, parent: 99, name: 'Remote sword' };
    const world = { items: new Map([pack, tool, owned, remote].map((item) => [item.serial, item])) };
    const commands = new Map();
    const lines = [];
    const reforge = vi.fn();
    const api = { world,
      systems: { runicReforging: {
        listOptions: () => ['powerful'],
        listTools: () => [{ key: 'verite', tier: 7, charges: 30 }],
        previewReforge: () => ({ ok: true, propertyCount: [4, 5], budget: 0.85, focus: 'damage' }),
        reforge,
      } },
      commands: { register: (command) => commands.set(command.name, command), unregister: vi.fn() },
    };
    registerReforge(api);
    const ctx = { sender: player, state: { sendSystemMessage: (line) => lines.push(line) } };
    commands.get('reforge').run({ ...ctx, args: ['preview', 'powerful', '12'] });
    expect(lines.at(-1)).toMatch(/no charge spent/);
    expect(tool._uses).toBe(5);
    commands.get('reforge').run({ ...ctx, args: ['powerful', '13'] });
    expect(lines.at(-1)).toMatch(/must be in your backpack/);
    expect(reforge).not.toHaveBeenCalled();
  });
});
