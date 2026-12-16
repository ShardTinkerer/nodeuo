// Seamless material sheets. R = albedo, G = relief, BA = colour bias.
// Ten reusable fallback tiles fit in 3.4 MB including mip levels.
// The same seed gives stable grain across map updates.
import { localArtSheets } from './diorama-local-art.js';
import { surfaceSheet } from './diorama-surface.js';
const N = 256;
let sheets;
export function bindMaterials(gl) {
  sheets ??= Array.from({ length: 10 }, (_, i) => surfaceSheet(i));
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
