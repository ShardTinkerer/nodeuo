// Offline original stereo score. Node and ffmpeg are only needed to rebuild it.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../../apps/client/public/custom/music/', import.meta.url));
mkdirSync(out, { recursive: true });
const rate = 44100;
const tau = 2 * Math.PI;
const { sin, exp } = Math;
const pitch = n => 440 * 2 ** ((n - 69) / 12);

// 6/8. The lighthouse call A D E F is answered in major by the returning ships.
const harbor = [
  [38,45,53,60], [34,41,50,57], [41,48,53,57], [36,43,52,55],
  [38,45,50,53], [31,38,46,53], [34,41,50,53], [33,40,49,55],
];
const sunrise = [
  [38,45,54,57], [31,38,47,54], [35,42,50,57], [33,40,49,52],
  [31,38,47,50], [38,45,54,57], [33,40,50,52], [38,45,52,54],
];
const call = [
  [0,69,2], [2,74,1], [3,76,1], [4,77,4], [9,74,2],
  [12,72,3], [15,69,2], [18,67,4], [23,69,1],
  [24,65,3], [27,64,1], [28,62,4], [33,65,2],
  [36,69,3], [39,67,2], [42,64,3], [45,61,2],
];
const answer = [
  [0,69,1], [1,74,2], [3,76,1], [4,78,3], [7,79,2], [9,78,2],
  [12,74,3], [15,71,2], [18,69,2], [20,73,1], [21,76,2],
  [24,79,3], [27,78,2], [30,76,1], [31,74,3], [35,69,1],
  [36,71,3], [39,73,2], [42,74,5],
];
function render(name, light) {
  const pulse = light ? .36 : .445;
  const frames = Math.round(pulse * 144 * rate);
  const mix = new Float32Array(frames * 2);
  // All tails wrap around the phrase boundary. No random sources or external samples.
  function note(tick, key, beats, amp, pan, instrument) {
    const start = Math.round(tick * pulse * rate);
    const hold = pulse * beats;
    const omega = tau * pitch(key);
    const duration = hold + (instrument === 'bell' ? 4 : 1.4);
    const left = amp * Math.sqrt((1 - pan) / 2);
    const right = amp * Math.sqrt((1 + pan) / 2);
    for (let i = 0; i < duration * rate; i++) {
      const t = i / rate, w = omega * t;
      const tail = Math.max(0, t - hold);
      let v;
      switch (instrument) {
        case 'bow': {
          const phase = w + .047 * sin(31 * t) + .17 * sin(4 * t);
          v = (1 - exp(-t * 3)) * exp(-tail * 4) *
            (.57 * sin(phase) + .34 * sin(w * 1.0021) + .16 * sin(2 * phase) + .09 * sin(phase * 3));
          break;
        }
        case 'pipe': {
          const phase = w + .19 * sin(30 * t) * Math.min(1, t * 1.7) + .08 * sin(2 * w);
          v = (1 - exp(-t * 13)) * exp(-tail * 10) * (.86 + .07 * sin(29 * t)) *
            (sin(phase) + .13 * sin(phase * 2) + .05 * sin(phase * 3));
          break;
        }
        case 'bell':
          v = (1 - exp(-t * 65)) * exp(-t * 1.27) * (sin(w) + .44 * sin(w * 2.003)
            + exp(-t * 2.5) * (.28 * sin(w * 2.713) + .12 * sin(w * 5.401)));
          break;
        default:
          v = (1 - exp(-t * 180)) * exp(-t * 2.7) * (sin(w) + .35 * sin(w * 2.001)
            + exp(-t * 8) * (.2 * sin(w * 3.005) + .15 * sin(w * 4.01)));
      }
      const j = ((start + i) % frames) * 2;
      const envelope = Math.min(1, (duration - t) * 15);
      mix[j] += v * left * envelope;
      mix[j + 1] += v * right * envelope;
    }
  }
  for (let phrase = 0; phrase < 3; phrase++) {
    const base = phrase * 48;
    (light ? sunrise : harbor).forEach((chord, bar) => {
      const time = base + bar * 6;
      chord.forEach((key, i) => note(time + i * .06, key, 5.22, [.28,.14,.12,.08][i],
        [.02,-.48,.57,-.28][i], 'bow'));
      const picking = phrase === 1 ? [0,1,2,3,2,1] : [0,2,1,3,1,2];
      picking.forEach((v, i) => {
        if (phrase === 0 && i % 3 === 2) return;
        note(time + i + .018 * sin(time + i), chord[v] + 12, 1.8, i % 3 ? .125 : .22, i % 2 ? .35 : -.44, 'harp');
      });
      if (!(bar % 2)) note(time, chord[2] + 24, 2, .088, .55, 'bell');
      if (phrase === 2) note(time + 3, chord[2], 2.5, .15, -.5, 'pipe');
    });
    for (const [time, key, duration] of light ? answer : call) {
      if (phrase === 0 && time >= 12) continue;
      note(base + time, key, duration - .2, phrase ? .205 : .135, -.12, phrase ? 'pipe' : 'bell');
    }
  }
  // Diffuse, damped reflections, with the opposite wall returning in the other ear.
  const dry = mix.slice();
  for (const [ms, gain] of [[43,.12],[71,.11],[109,.095],[143,.09],[197,.08],[247,.07],[331,.06],[463,.04],[601,.035]]) {
    const d = Math.round(ms * rate / 1000) * 2;
    let a = 0, b = 0;
    for (let i = 0; i < mix.length; i += 2) {
      a += .31 * (dry[i] - a);
      b += .31 * (dry[i + 1] - b);
      const j = (i + d) % mix.length;
      mix[j] += gain * b;
      mix[j + 1] += gain * a;
    }
  }
  let peak = 0;
  for (const v of mix) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < mix.length; i++) mix[i] *= .83 / peak;
  const result = spawnSync('ffmpeg', ['-loglevel','error','-y','-f','f32le','-ar',String(rate),
    '-ac','2','-i','pipe:0','-c:a','libmp3lame','-b:a','160k','-metadata','artist=NodeUO',
    '-metadata','title=' + name, out + name + '.mp3'], { input: Buffer.from(mix.buffer) });
  if (result.status !== 0) throw result.error ?? new Error(String(result.stderr));
}
render('vesper-nocturne', false);
render('vesper-daybreak', true);
