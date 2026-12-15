import { fork } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { LabSupervisor } from '../src/lab/supervisor.js';

vi.mock('node:child_process', () => ({ fork: vi.fn() }));
const roots = [];
afterEach(async () => {
  vi.clearAllMocks();
  for (const root of roots.splice(0)) await fs.rm(root, { recursive: true, force: true });
});
const atlas = 'commands/system/frontier/atlas.js';
const stage = 'commands/housing/arcane-stage.js';
async function snapshot() {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'uo-frontier-scripts-'));
  roots.push(root);
  const source = path.join(root, 'scripts', 'src');
  await fs.mkdir(source, { recursive: true });
  const supervisor = new LabSupervisor({ scriptsDir: source, saveDir: path.join(root, 'primary') });
  const resume = async () => {
    const child = Object.assign(new EventEmitter(), { stdout: { resume() {} }, stderr: new EventEmitter() });
    vi.mocked(fork).mockImplementation(() => {
      queueMicrotask(() => child.emit('message', { ready: true }));
      return child;
    });
    try {
      await supervisor.transition('start', {});
    } finally {
      child.emit('close', 0);
    }
  };
  await resume();
  const target = path.join(supervisor.root, supervisor.index.scripts, 'src');
  for (const rel of [atlas, stage, 'commands/other.js']) {
    await fs.mkdir(path.dirname(path.join(source, rel)), { recursive: true });
    await fs.writeFile(path.join(source, rel), '// upstream ' + rel);
  }
  return { source, target, root, resume };
}
it('adds only missing server-backed commands on restart and keeps the private versions', async () => {
  const { target, resume } = await snapshot();
  await resume();
  for (const rel of [atlas, stage])
    expect(await fs.readFile(path.join(target, rel), 'utf8')).toBe('// upstream ' + rel);
  await expect(fs.stat(path.join(target, 'commands/other.js'))).rejects.toMatchObject({ code: 'ENOENT' });
  await fs.writeFile(path.join(target, atlas), '// private quest');
  await resume();
  expect(await fs.readFile(path.join(target, atlas), 'utf8')).toBe('// private quest');
});
it('refuses to follow a directory junction inside a previously saved script tree', async () => {
  const { target, root, resume } = await snapshot();
  const other = path.join(root, 'private');
  await fs.mkdir(other);
  await fs.symlink(other, path.join(target, 'commands'), process.platform === 'win32' ? 'junction' : 'dir');
  await expect(resume()).rejects.toThrow('Unsafe or linked');
  expect(await fs.readdir(other)).toEqual([]);
  expect(fork).toHaveBeenCalledTimes(1);
});
it('rejects hard-linked entry points without modifying the original', async () => {
  const { source, target, resume } = await snapshot();
  const entry = path.join(target, stage);
  await fs.mkdir(path.dirname(entry), { recursive: true });
  await fs.link(path.join(source, stage), entry);
  await expect(resume()).rejects.toThrow('Unsafe or linked');
  expect(await fs.readFile(entry, 'utf8')).toBe('// upstream ' + stage);
});
