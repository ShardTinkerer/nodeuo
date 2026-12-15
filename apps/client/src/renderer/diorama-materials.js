// Seamless material sheets. R = albedo, G = relief, BA = colour bias.
// Ten reusable fallback tiles fit in 3.4 MB including mip levels.
// The same seed gives stable grain across map updates.
import { localArtSheets } from './diorama-local-art.js';
const N = 256;
function randomSource(seed) {
  let n = seed;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
function generate(index) {
  const random = randomSource(index * 1299709 + 431);
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const rgb = (r, g) => 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',0)';
  function tile(x, y, w, h, r, tint, layer) {
    ctx.fillStyle = rgb(tint - 40, 90);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.fillStyle = rgb(tint + 16, 175);
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, h - 3, r * 0.75);
    ctx.fill();
    ctx.fillStyle = rgb(tint, 205);
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 2, w - 3, h - 4, r * 0.65);
    ctx.fill();
    if (layer === 1) {
      for (let j = 0; j < 20; j++) {
        const u = x + random() * w,
          v = y + 2 + random() * (h - 5);
        ctx.strokeStyle = rgb(tint - 32 * random(), 185);
        ctx.beginPath();
        ctx.moveTo(u, v);
        ctx.quadraticCurveTo(u + w * 0.11, v + random() * 4 - 2, Math.min(x + w - 1, u + w * 0.26), v);
        ctx.stroke();
      }
      for (const u of [x + 5, x + w - 5]) {
        ctx.fillStyle = rgb(90, 86);
        ctx.fillRect(u, y + 4, 2, 2);
        ctx.fillRect(u, y + h - 6, 2, 2);
      }
    }
  }
  ctx.fillStyle = rgb(91, 48);
  ctx.fillRect(0, 0, N, N);
  if (index >= 1 && index <= 5) {
    const [cols, rows, rad] = [[0], [2, 8, 2], [4, 6, 5], [8, 12, 2], [6, 9, 3], [6, 8, 7]][index];
    const w = N / cols,
      h = N / rows;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = (i - (j % 2) * 0.5) * w,
          y = j * h;
        const tint = 164 + random() * 45;
        const r = rad * (0.7 + random() * 0.5);
        tile(x + 0.5, y + 0.5, w - 1, h - 1, r, tint, index);
        if (x < 0) tile(x + 0.5 + N, y + 0.5, w - 1, h - 1, r, tint, index);
      }
  } else if (index >= 6) {
    ctx.fillStyle = rgb(182, 140);
    ctx.fillRect(0, 0, N, N);
    for (let i = 0; i < 7300; i++) {
      const x = random() * N,
        y = random() * N;
      ctx.fillStyle = rgb(119 + random() * 125, 80 + random() * 125);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 2, y);
      ctx.lineTo(x + random() * 8 - 4, y - 2 - random() * 7);
      ctx.fill();
    }
  }
  const bytes = ctx.getImageData(0, 0, N, N).data;
  for (let i = 0; i < bytes.length; i += 4) {
    const n = random() - 0.5;
    bytes[i] = index === 0 ? random() * 255 : bytes[i] + n * 23;
    bytes[i + 1] = index === 0 ? random() * 255 : bytes[i + 1] + n * 12;
    bytes[i + 2] = 128;
  }
  return new Uint8Array(bytes.buffer);
}
let sheets;
export function bindMaterials(gl) {
  sheets ??= Array.from({ length: 10 }, (_, i) => generate(i));
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, N, N, sheets.length);
  for (let i = 0; i < sheets.length; i++)
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, N, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheets[i]);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  return tex;
}

export async function upgradeMaterials(gl, tex, signal, atlas, pack) {
  const layers = await localArtSheets(sheets, N, signal, atlas, pack);
  if (!layers.length || signal?.aborted || gl.isContextLost() || !gl.isTexture(tex)) return 0;
  const previous = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  try {
    for (const { layer, data } of layers)
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, N, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  } finally {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, previous);
  }
  pack?.used?.(layers.filter((s) => s.original).length);
  return layers.length;
}
