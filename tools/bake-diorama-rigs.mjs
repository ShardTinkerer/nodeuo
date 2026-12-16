// Offline conversion. Runtime clients never contact third-party asset hosts.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { importRigGlb } from '../apps/server/src/admin/model-rig-glb.js';

const root =
  'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/15b62b9bad122f72926c10fb14d622c73819fa54/addons/kaykit_character_pack_skeletons/';
const destination = fileURLToPath(new URL('../apps/client/public/client-rigs/', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sources = [
  {
    name: 'Skeleton_Minion.glb',
    url: root + 'Characters/gltf/Skeleton_Minion.glb',
    upstream: '6ffc003f895bed0b074791e0e490846210a2e2f8fc7da300aba53cc185f95968',
    id: 50,
    match: 'skeleton',
    scale: 1.75,
    credit: 'Kay Lousberg · KayKit Skeletons 1.0',
  },
  {
    name: 'Fox.glb',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/4995a638c96dbc94376d3d6164e70fee3ac7f7a2/Models/Fox/glTF-Binary/Fox.glb',
    upstream: 'd97044e701822bac5a62696459b27d7b375aada5de8574ed4362edbba94771f7',
    id: 1423,
    match: 'wolf',
    scale: 1.35,
    credit: 'Fox · PixelMannen, tomkranis, AsoboStudio & scurest · CC BY 4.0 · retinted / resampled',
    license: 'CC-BY-4.0',
    motion: { idle: 2, walk: 0, run: 1 },
    color: '#fe9982',
    material: 'fur',
  },
  {
    name: 'T-Rex.glb',
    url: 'https://static.poly.pizza/34eed102-48f0-43dd-bc6f-ef7a6dfddfbb.glb',
    upstream: 'e1c9862deef89f096c7d85dacf62aa9ce48089e5867d2bf632ed1e1733013349',
    id: 1400,
    match: 'dinosaur',
    scale: 5.7,
    credit: 'Quaternius · Animated Dinosaurs · T-Rex',
    material: 'scales',
    motion: { idle: 1, walk: 5, run: 4, attack: 0, death: 2 },
  },
];
await mkdir(destination, { recursive: true });
const entries = [];
for (const { name, url, upstream, ...settings } of sources) {
  const input = process.argv[2] ? await readFile(join(process.argv[2], name)) : await download(url);
  if (sha(input) !== upstream) throw new Error('Unexpected upstream content');
  const mesh = await importRigGlb(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength), {
    async decodeImage(bytes) {
      const { info, data } = await sharp(bytes)
        .resize(256, 256, { fit: 'inside' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, rgba: data.toString('base64') };
    },
  });
  const body = JSON.stringify(mesh),
    asset = sha(body);
  const entry = {
    kind: 'body',
    variant: 'species',
    shape: 'glb',
    material: 'plain',
    yaw: 0,
    lift: 0,
    color: '#ffffff',
    license: 'CC0-1.0',
    pack: 'starter',
    asset,
    faceCount: mesh.faces.length / 4,
    ...settings,
  };
  await writeFile(join(destination, asset + '.json'), body);
  entries.push(entry);
  console.log(
    name,
    asset,
    mesh.rig.bones.length,
    mesh.rig.clips.map((c) => c.name),
    body.length,
  );
}
await writeFile(join(destination, 'stock.json'), JSON.stringify({ schema: 3, entries }, null, 2) + '\n');
async function download(url) {
  const result = await fetch(url);
  if (!result.ok) throw new Error('Download failed: ' + result.status);
  return Buffer.from(await result.arrayBuffer());
}
