// Short one-shots, generated once per type on first use. These are sound
// effects only. The existing regional score owns rhythm and melody.
const lowBand = new Set(['boards', 'parlour', 'eaves', 'roar', 'owl', 'pulse', 'breath', 'rigging']);
const tau = Math.PI * 2;
const clips = {
  rigging: [
    0.711,
    (tone, noise) => {
      // Short stick-slip friction along a tightening line, followed
      // by the quieter knock of its wooden block.
      noise(0.032, 0.492, 0.112, 0.166, 0.095);
      for (let j = 0; j < 7; j++) {
        const from = 193 + 24 * j - 2.6 * j * j;
        const at = 0.031 + 0.052 * j;
        tone(at, 0.106, from, from * 0.81, 0.095, 0.013);
        tone(at, 0.084, from * 2.013, from * 1.65, 0.041, 0.018);
        noise(at, 0.047, 0.067, 0.273, 0.007);
      }
      tone(0.397, 0.281, 144, 72, 0.19, 0.018);
      noise(0.416, 0.064, 0.136, 0.34);
    },
  ],
  boards: [
    0.52,
    (tone, noise) => {
      for (let i = 0; i < 5; i++) {
        const start = 0.034 + i * 0.049;
        tone(start, 0.143, 262 + i * 13, 251 + i * 18, 0.111, 0.022);
        tone(start, 0.128, 545 + i * 22, 532 + i * 19, 0.047, 0.021);
        noise(start, 0.082, 0.107, 0.38, 0.012);
      }
      tone(0, 0.35, 96, 59, 0.235, 0.019);
    },
  ],
  parlour: [
    0.93,
    (tone, noise) => {
      // Distant overlapping formants. No chat, samples or intelligible words.
      for (const [at, f0] of [
        [0, 127],
        [0.17, 191],
        [0.39, 138],
        [0.64, 178],
      ]) {
        for (let h = 1; h <= 8; h++)
          tone(at, 0.28, h * f0, h * f0 * 0.913, 0.127 / (1 + Math.abs(h - 3)), 0.068);
        noise(at, 0.26, 0.18, 0.15, 0.043);
      }
    },
  ],
  eaves: [
    0.74,
    (tone, noise) => {
      noise(0, 0.72, 0.24, 0.13, 0.14);
      for (const [i, hz] of [2.4, 1.3, 1.8, 2.1, 1.7].entries()) {
        noise(0.115 * i, 0.052, 0.164, 0.55);
        tone(0.115 * i, 0.076, 760 * hz, 533 * hz, 0.091);
      }
    },
  ],
  links: [
    0.205,
    (tone, noise) => {
      for (let i = 0; i < 4; i++) {
        const t = i * 0.029;
        tone(t, 0.083, 1019 + i * 317, 883 + i * 322, 0.129);
        noise(t, 0.064, 0.148, 0.49);
      }
    },
  ],
  hide: [
    0.215,
    (tone, noise) => {
      noise(0, 0.202, 0.42, 0.092, 0.032);
      tone(0.022, 0.14, 353, 182, 0.085, 0.023);
    },
  ],
  scuff: [
    0.186,
    (tone, noise) => {
      noise(0, 0.115, 0.48, 0.31);
      tone(0.01, 0.136, 144, 61, 0.19);
    },
  ],
  pulse: [
    0.55,
    (tone, noise) => {
      tone(0, 0.37, 117, 54, 0.4, 0.008);
      noise(0, 0.073, 0.22, 0.21);
      tone(0.264, 0.246, 106, 65, 0.27, 0.005);
      tone(0.27, 0.21, 198, 177, 0.13);
    },
  ],
  bell: [
    1.71,
    (tone) => {
      // A bronze bell has inharmonic partials and a slow beat between
      // nearly paired modes. Leave its decay short enough to follow a turn.
      for (const [hz, gain, duration] of [
        [189, 0.249, 1.66],
        [379, 0.164, 1.38],
        [381, 0.107, 1.44],
        [456, 0.093, 0.82],
        [765, 0.085, 0.73],
        [1034, 0.058, 0.259],
      ])
        tone(0, duration, hz, hz, gain, 0.008);
    },
  ],
  tink: [
    0.673,
    (tone, noise) => {
      for (const at of [0, 0.231]) {
        noise(at, 0.077, 0.44, 0.67);
        tone(at, 0.422, 729, 718, 0.224);
        tone(at, 0.36, 1651, 1648, 0.107);
        tone(at, 0.23, 2269, 2255, 0.089);
      }
    },
  ],
  bird: [
    0.712,
    (tone) => {
      tone(0.0, 0.163, 1510, 2180, 0.283, 0.046);
      tone(0.051, 0.116, 3271, 3928, 0.043, 0.027);
      tone(0.219, 0.135, 1902, 1731, 0.209, 0.029);
      tone(0.317, 0.248, 1722, 2480, 0.228, 0.057);
      tone(0.49, 0.217, 2198, 1827, 0.227, 0.049);
    },
  ],
  owl: [
    1.51,
    (tone, noise) => {
      for (const [at, len, hz] of [
        [0.0, 0.528, 425],
        [0.674, 0.194, 464],
        [0.916, 0.568, 439],
      ]) {
        tone(at, len, hz, hz * 0.806, 0.287, 0.127);
        tone(at, len, hz * 2.03, hz * 1.72, 0.064, 0.121);
        noise(at, len, 0.092, 0.127, 0.068);
      }
    },
  ],
  bough: [
    1.789,
    (_, noise) => {
      noise(0, 1.72, 0.418, 0.144, 0.51);
      noise(0.294, 1.46, 0.291, 0.063, 0.331);
      for (let i = 0; i < 9; i++) noise(0.16 + i * 0.166, 0.213, 0.048, 0.581, 0.094);
    },
  ],
  brook: [
    1.502,
    (tone, noise) => {
      noise(0, 1.49, 0.491, 0.261, 0.47);
      for (let i = 0; i < 12; i++) {
        const hz = 477 + 356 * Math.cos(i * 1.672);
        tone(0.126 + 0.102 * i, 0.071, hz, hz * 1.751, 0.048, 0.013);
      }
    },
  ],
  drip: [
    0.761,
    (tone, noise) => {
      noise(0, 0.084, 0.104, 0.451);
      tone(0, 0.169, 854, 1567, 0.271);
      tone(0.017, 0.132, 1669, 2977, 0.061);
      tone(0.181, 0.209, 1377, 1818, 0.091);
      tone(0.436, 0.321, 877, 1462, 0.042);
    },
  ],
  flutter: [
    0.833,
    (_, noise) => {
      for (let i = 0; i < 5; i++) noise(0.142 * i, 0.16, 0.472, 0.205, 0.046);
    },
  ],
  tack: [
    0.364,
    (tone, noise) => {
      noise(0, 0.139, 0.42, 0.225);
      for (const at of [0, 0.097]) {
        tone(at, 0.144, 1648, 1691, 0.131);
        tone(at, 0.225, 2133, 2094, 0.067);
        tone(at, 0.159, 742, 513, 0.105);
      }
    },
  ],
  breath: [
    0.811,
    (tone, noise) => {
      noise(0.023, 0.757, 0.713, 0.079, 0.13);
      for (let i = 0; i < 8; i++) {
        const t = 0.066 * i;
        noise(t, 0.093, 0.433, 0.16, 0.022);
        tone(t, 0.101, 146 - i * 8, 95 - i * 4, 0.179, 0.023);
      }
    },
  ],
  roar: [
    1.498,
    (tone, noise) => {
      noise(0, 1.495, 0.844, 0.053, 0.202);
      for (const hz of [63, 71, 109, 143, 153, 214]) tone(0.048, 1.392, hz, hz * 0.49, 0.117, 0.274);
      noise(0.166, 0.74, 0.424, 0.19, 0.162);
    },
  ],
  resonance: [
    0.956,
    (tone, noise) => {
      noise(0.024, 0.831, 0.226, 0.237, 0.28);
      tone(0, 0.83, 222, 442, 0.189, 0.224);
      tone(0.124, 0.815, 659, 670, 0.13, 0.078);
      tone(0.108, 0.842, 884, 880, 0.084, 0.115);
      tone(0.218, 0.417, 1327, 1357, 0.078, 0.109);
    },
  ],
  embers: [
    0.934,
    (tone, noise) => {
      noise(0, 0.912, 0.543, 0.124, 0.282);
      for (let i = 0; i < 6; i++) noise(0.034 + Math.abs(Math.sin(i * 3.79)) * 0.73, 0.064, 0.318, 0.57);
      tone(0.144, 0.173, 124, 69, 0.19);
    },
  ],
};

export const accents = Object.keys(clips);

export function buildAccent(ctx, name) {
  const [seconds, compose] = clips[name];
  // The quiet room, bass and animal layers have no high partials.
  const rate = lowBand.has(name) ? 15000 : 22050;
  const clip = ctx.createBuffer(1, Math.ceil(rate * seconds), rate);
  const samples = clip.getChannelData(0);
  let seed = 976413;
  // A short attack and a squared release avoid discontinuities at both
  // ends. The grain generator is deterministic and needs no audio worker.
  function layer(start, span, level, attack, sound) {
    const from = Math.round(start * rate);
    const count = Math.min(samples.length - from, Math.ceil(rate * span));
    const ramp = Math.max(2, Math.min(count * 0.73, attack * rate));
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const envelope = Math.min(1, i / ramp) * (1 - t) * (1 - t);
      samples[from + i] += sound(t) * level * envelope;
    }
  }
  function tone(start, span, from, to, level, attack = 0.005) {
    let phase = 0;
    layer(start, span, level, attack, (t) => {
      phase += (tau / rate) * (from + t * (to - from));
      return Math.sin(phase);
    });
  }
  function noise(start, span, level, colour, attack = 0.004) {
    let low = 0;
    layer(start, span, level, attack, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      low += colour * (seed / 2147483648 - 1 - low);
      return low;
    });
  }
  compose(tone, noise);
  return clip;
}
