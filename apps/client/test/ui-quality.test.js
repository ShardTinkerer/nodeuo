import { describe, expect, it } from 'vitest';
import { auditGumpQuality } from '../src/ui/ui-quality.js';

describe('gump quality diagnostics', () => {
  it('checks child bounds relative to the window rather than screen position', () => {
    const child = { x: 10, y: 20, width: 100, height: 30 };
    const gump = { x: 800, y: 500, width: 160, height: 80, children: [child] };
    expect(auditGumpQuality(gump).issues).toEqual([]);
    child.x = 100;
    expect(auditGumpQuality(gump).issues[0]).toMatchObject({ type: 'overflow', x: 100 });
  });
  it('does not report invisible pages as visible overflow', () => {
    const gump = { width: 160, height: 80, children: [
      { x: 999, width: 200, node: { visible: false } },
    ] };
    expect(auditGumpQuality(gump).ok).toBe(true);
  });
});
