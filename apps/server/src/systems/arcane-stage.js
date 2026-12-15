import { ready, tone } from './arcane-stage-light.js';
import { createProjects } from './arcane-stage-projects.js';
import { createCompany } from './arcane-stage-company.js';
import { createStageWindows } from './arcane-stage-pages.js';

// All animations run on the shard clock. There are no per-player timers,
// and the next note cannot follow a character across a reconnect.
export function createArcaneStage(ctx) {
  const music = new Map();
  function melody(m, song, now = Date.now()) {
    music.delete(m);
    if (song === 3 || music.size >= 256) return;
    tone(m, song, 0);
    music.set(m, { client: m.client, song, next: now + 850, beat: 1 });
  }
  const projects = createProjects(ctx, melody);
  const company = createCompany(ctx, melody);
  const windows = createStageWindows({ ...ctx, projects, company, melody });
  function tick(now = Date.now()) {
    for (const [m, track] of music) {
      if (track.client !== m.client || !ready(ctx.world, m) || now > track.next + 3000) music.delete(m);
      else if (now >= track.next) {
        tone(m, track.song, track.beat++);
        if (track.beat === 3) music.delete(m);
        track.next = now + 850;
      }
    }
    projects.tick(now);
    company.tick(now);
    windows.tick(now);
  }
  return { open: windows.open, tick, projects, company };
}
