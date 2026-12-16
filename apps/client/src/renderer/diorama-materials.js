// Seamless material sheets. R = albedo, G = relief, BA = colour bias.
// Ten reusable fallback tiles fit in 3.4 MB including mip levels.
// The same seed gives stable grain across map updates.
import { localArtSheets } from './diorama-local-art.js';
import { surfaceSheet } from './diorama-surface.js';
const N = 256;
let sheets, compactSheets;
// Downsample all channels together. Alpha carries colour bias here,
// so premultiplying or dropping alpha would alter dyed timber and stone.
export function halfSheet(source, side = N) {
  const stride = side * 4;
  const dest = new Uint8Array(side * side);
  let k = 0;
  for (let y = 0; y < side; y += 2)
    for (let x = 0; x < stride; x += 8) {
      const p = y * stride + x;
      for (let i = p; i < p + 4; i++)
        dest[k++] = (source[i] + source[i + 4] + source[i + stride] + source[i + stride + 4] + 2) >> 2;
    }
  return dest;
}
// Set once per quality change. The probes must stay off the frame path.
export function materialFiltering(gl, tex) {
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!ext) return () => 1;
  const max = Math.min(4, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
  let current = 1;
  return (quality, limited) => {
    const target =
      limited || quality === 'low' ? 1 : quality === 'auto' || quality === 'medium' ? Math.min(max, 2) : max;
    if (target !== current) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, ext.TEXTURE_MAX_ANISOTROPY_EXT, target);
      current = target;
    }
    return current;
  };
}

export function bindMaterials(gl, side = N) {
  sheets ??= Array.from({ length: 10 }, (_, i) => surfaceSheet(i));
  const textures = side === N ? sheets : (compactSheets ??= sheets.map((src) => halfSheet(src)));
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1 + Math.log2(side), gl.RGBA8, side, side, textures.length);
  for (let i = 0; i < textures.length; i++)
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, textures[i]);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  return tex;
}

export async function upgradeMaterials(gl, tex, signal, atlas, pack, side = N) {
  const layers = await localArtSheets(sheets, N, signal, atlas, pack);
  if (!layers.length || signal?.aborted || gl.isContextLost() || !gl.isTexture(tex)) return 0;
  const previous = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  try {
    for (const { layer, data } of layers)
      gl.texSubImage3D(
        gl.TEXTURE_2D_ARRAY,
        0,
        0,
        0,
        layer,
        side,
        side,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        side === N ? data : halfSheet(data),
      );
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  } finally {
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, previous);
  }
  pack?.used?.(layers.filter((s) => s.original).length);
  return layers.length;
}
