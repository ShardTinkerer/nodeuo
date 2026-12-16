import { audio } from '../managers/audio-manager.js';
import { CUTOFF_HZ } from '../managers/world-acoustics.js';
import { profile } from '../managers/profile-manager.js';
import { createSoundscape } from './diorama-soundscape.js';

// UO X points east and Y points south. Project each source onto the
// horizontal right vector of the view. Near sounds stay close to centre.
export function bearingMix(dx, dy, yaw) {
  const scale = 1 / Math.hypot(dx, dy, 1.65);
  const x = Math.cos(yaw),
    y = Math.sin(yaw);
  const side = (dx * x + dy * y) * scale;
  const rear = Math.max(0, (dy * x - dx * y) * scale);
  return { pan: side * 0.94, gain: 1 - 0.16 * rear * rear };
}

// Camera orientation only affects the manager's positional SFX path.
// Preserve shard audibility, wall filters, footsteps, music and user gains.
// Reuse each voice's own panner so a sustained note follows a camera turn.
export function createDioramaAudio(manager = audio, settings = profile) {
  const voices = new Set();
  const soundscape = createSoundscape(manager, settings);
  let yaw = -Math.PI / 4,
    probeDue = 0,
    closed = false;
  function apply(voice, instant, restoring = false, refresh = false) {
    const { listener, source, pan, gain, volume } = voice;
    const dx = source.x - listener.x,
      dy = source.y - listener.y;
    const moved = voice.dx !== dx || voice.dy !== dy || voice.z !== listener.z;
    if (!instant && !restoring && !refresh && !moved && voice.yaw === yaw) return;
    if (!instant && (refresh || moved)) voice.mix = manager.spatialMix(source);
    voice.dx = dx;
    voice.dy = dy;
    voice.z = listener.z;
    voice.yaw = yaw;
    const directional = !restoring && settings.get('audio.enableSfx3d') !== false;
    const direction = directional ? bearingMix(dx, dy, yaw) : { pan: voice.mix.pan, gain: 1 };
    const level = voice.mix.gain * volume * direction.gain;
    if (instant) {
      pan.value = direction.pan;
      gain.value = level;
    } else {
      const now = manager.ctx.currentTime;
      if (voice.cutoff && (refresh || moved))
        voice.cutoff.setTargetAtTime(CUTOFF_HZ[voice.mix.barrier] || 19000, now, 0.045);
      pan.setTargetAtTime(direction.pan, now, 0.022);
      gain.setTargetAtTime(level, now, 0.032);
    }
  }
  const controller = {
    track(voice) {
      if (closed) return;
      apply(voice, true);
      voices.add(voice);
      voice.node.addEventListener('ended', () => voices.delete(voice), { once: true });
    },
    update(heading, world, model, travellers, climate, now, playerFigure) {
      if (closed || !Number.isFinite(heading)) return;
      yaw = heading;
      // Stationary listeners can still hear a door open midway through
      // a sustained sound. Limit the extra terrain probes to four per second.
      const refresh = now >= probeDue;
      if (refresh) probeDue = now + 250;
      if (manager.ctx?.state === 'running') for (const voice of voices) apply(voice, false, false, refresh);
      soundscape.update(world, model, travellers, climate, now, playerFigure);
    },
    dispose() {
      if (closed) return;
      closed = true;
      soundscape.dispose();
      if (manager.cameraListener === controller) manager.cameraListener = null;
      if (manager.ctx?.state === 'running') {
        for (const voice of voices) apply(voice, false, true);
      }
      voices.clear();
    },
  };
  manager.cameraListener?.dispose();
  manager.cameraListener = controller;
  return controller;
}
