import { afterEach, describe, it, expect, vi } from 'vitest';
import { checkLink, preparePrograms } from '../src/renderer/diorama-programs.js';

const pairs = [
  ['terrain vertex', 'terrain fragment'],
  ['skin vertex', 'skin fragment'],
];
function device() {
  let index = 0;
  return {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    LINK_STATUS: 3,
    getExtension: () => ({ COMPLETION_STATUS_KHR: 4 }),
    isContextLost: () => false,
    createProgram: () => ({ id: ++index }),
    createShader: () => ({}),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    attachShader: vi.fn(),
    deleteShader: vi.fn(),
    deleteProgram: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => false),
    getAttachedShaders: () => [{}],
    getShaderInfoLog: () => 'bad vertex',
    getProgramInfoLog: () => 'failed to link',
  };
}
afterEach(() => vi.useRealTimers());
describe('interactive 3D program loading', () => {
  it('submits both variants before polling and yields between readiness checks', async () => {
    vi.useFakeTimers();
    const gl = device();
    const ready = preparePrograms(gl, pairs, new AbortController().signal);
    expect(gl.linkProgram).toHaveBeenCalledTimes(2);
    expect(gl.deleteShader).toHaveBeenCalledTimes(4);
    expect(gl.getProgramParameter).toHaveBeenCalledExactlyOnceWith({ id: 1 }, 4);
    expect(gl.linkProgram.mock.invocationCallOrder[1]).toBeLessThan(
      gl.getProgramParameter.mock.invocationCallOrder[0],
    );
    gl.getProgramParameter.mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(35);
    const jobs = await ready;
    expect(jobs.map((j) => j.handle.id)).toEqual([1, 2]);
    for (const job of jobs) checkLink(gl, job.handle);
    expect(gl.deleteProgram).not.toHaveBeenCalled();
  });
  it('releases pending shaders when the player returns to 2D during loading', async () => {
    vi.useFakeTimers();
    const gl = device(),
      ui = new AbortController();
    const ready = preparePrograms(gl, pairs, ui.signal);
    ui.abort();
    await vi.advanceTimersByTimeAsync(35);
    expect(await ready).toBeNull();
    expect(gl.deleteProgram.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }]]);
    expect(await preparePrograms(gl, pairs, ui.signal)).toBeNull();
    expect(gl.linkProgram).toHaveBeenCalledTimes(2);
  });
  it('fails cleanly on context loss and handles drivers without parallel compilation', async () => {
    const gl = device();
    gl.isContextLost = () => true;
    await expect(preparePrograms(gl, pairs, new AbortController().signal)).rejects.toThrow(/context lost/);
    expect(gl.deleteProgram).toHaveBeenCalledTimes(2);
    const legacy = device();
    legacy.getExtension = () => null;
    const jobs = await preparePrograms(legacy, pairs, new AbortController().signal);
    expect(legacy.getProgramParameter).toHaveBeenCalledTimes(2);
    expect(() => checkLink(legacy, jobs[0].handle)).toThrow(/bad vertex/);
  });
});
