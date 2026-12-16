import { streamSample } from '../renderer/stream-health.js';
import { bus } from '../core/event-bus.js';
import { assets } from '../assets/asset-manager.js';

let dispose;
export function frameReport(samples) {
  const values = samples.map((s) => s.ms).sort((a, b) => a - b);
  const p95 = values[Math.max(0, Math.ceil(values.length * 0.95) - 1)] ?? 0;
  let stalls = 0,
    waiting = 0;
  for (const sample of samples)
    if (sample.ms >= 50) {
      stalls++;
      if (sample.waiting > 0 || sample.misses > 0) waiting++;
    }
  return { stalls, waiting, p95 };
}

// Opt in. The window counts simultaneous waits, not a claim about their cause.
export function toggleFrames(scene) {
  if (dispose) return dispose();
  const panel = document.createElement('section');
  panel.className = 'uo-stream-watch';
  panel.setAttribute('aria-label', 'Frame timings');
  panel.style.cssText =
    'position:fixed;z-index:7000;top:76px;right:18px;width:min(315px,88vw);box-sizing:border-box;background:#081619ed;color:#f8eaca;border:1px solid #977749;border-radius:6px;box-shadow:0 10px 24px #0008;font:13px/1.6 system-ui;padding:12px 15px;pointer-events:auto';
  panel.innerHTML =
    '<button style="float:right;background:none;color:#f3d9a8;border:1px solid #887455" aria-label="Close frame timings">✕</button><b style="color:#e4b770">Frame timings · 240 frames</b><canvas height="58" width="282" style="width:100%;margin:8px 0;display:block"></canvas><output style="white-space:pre-line;font-variant-numeric:tabular-nums"></output>';
  document.body.append(panel);
  const canvas = panel.querySelector('canvas'),
    paint = canvas.getContext('2d'),
    samples = [];
  let last = 0,
    next = 0,
    misses = assets.mobileFrameStats?.pageMisses ?? 0;
  const off = bus.on('frame:tick', (now) => {
    if (!scene._tiles || scene.gc.scene !== scene || !panel.isConnected) return dispose?.();
    const ms = last ? now - last : 0;
    last = now;
    if (document.hidden || ms <= 0 || ms > 2000) return;
    const s = streamSample(scene._tiles, now);
    const total = assets.mobileFrameStats?.pageMisses ?? 0;
    samples.push({ ms, waiting: s.waiting, misses: Math.max(0, total - misses) });
    misses = total;
    if (samples.length > 240) samples.shift();
    if (now < next) return;
    next = now + 200;
    paint.clearRect(0, 0, 282, 58);
    samples.forEach(({ ms, waiting }, i) => {
      const h = Math.min(58, ms * 0.69);
      paint.fillStyle = ms >= 50 ? '#f68d67' : waiting ? '#d8ae67' : '#5ebfb1';
      paint.fillRect((i * 282) / 240, 58 - h, 1.1, h);
    });
    const report = frameReport(samples);
    panel.querySelector('output').textContent = [
      'Frame p95   ' + report.p95.toFixed(1) + ' ms    ·    ' + s.frame + ' ms avg.',
      'Over 50 ms    ' + report.stalls + '    ·    during loads    ' + report.waiting,
      'Visible chunks waiting    ' + s.waiting + '    ·    ' + s.oldest + ' ms',
      'Queued    ' + s.pending + '    ·    building    ' + s.active,
    ].join('\n');
  });
  const clean = () => {
    off();
    panel.remove();
    dispose = null;
  };
  dispose = clean;
  panel.querySelector('button').onclick = clean;
  panel.onmousedown = (e) => e.stopPropagation();
}
