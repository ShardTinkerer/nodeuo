// Offline conversion. Runtime clients never contact third-party asset hosts.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { importRigGlb } from '../apps/server/src/admin/model-rig-glb.js';
import { additionalSources } from './bake-diorama-stock.mjs';
import { adaptSource, finishMotion } from './bake-diorama-motion.mjs';

const root =
  'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/15b62b9bad122f72926c10fb14d622c73819fa54/addons/kaykit_character_pack_skeletons/';
const destination = fileURLToPath(new URL('../apps/client/public/client-rigs/', import.meta.url));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
// Keep clip order explicit. Changes in Studio's matching heuristics must not
// change the starter pack's stored animation indices or its content digests.
const animalClips = [12, 9, 4, 0, 1, 6, 7, 2, 3, 10, 11];
const animalMotion = {
  material: 'fur',
  clipIndices: animalClips,
  motion: { idle: 0, walk: 1, run: 2, attack: 3, hit: 5, death: 7 },
  choreography: { hit: { clips: [5, 6], contact: 0.4, blend: 0.08 } },
};
const dinosaurMotion = {
  material: 'scales',
  clipIndices: [0, 2, 1, 3, 4, 5],
  motion: { idle: 1, walk: 5, run: 4, attack: 0, death: 2 },
};
const sources = [
  {
    name: 'Skeleton_Minion.glb',
    legacyDigest: '9427032caaf06bd159f233e187e66d698602743e0a35454ad34dbafb2e9b4202',
    clipIndices: [40, 90, 54, 0, 7, 75, 38, 24, 1, 2, 3, 4],
    url: root + 'Characters/gltf/Skeleton_Minion.glb',
    upstream: '6ffc003f895bed0b074791e0e490846210a2e2f8fc7da300aba53cc185f95968',
    id: 50,
    match: 'skeleton',
    scale: 1.75,
    credit: 'Kay Lousberg · KayKit Skeletons 1.0',
  },
  {
    name: 'Fox.glb',
    legacyDigest: 'b72be5d743bc77cc76ded252198d45f3f2b2b15f32966aae9bceb4e31beba9a3',
    clipIndices: [1, 2, 0],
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
    legacyDigest: '089d535c394e563b114bb5f72b69cbd49641ce2737d6097d53b5bd6b5fb9a8ae',
    url: 'https://static.poly.pizza/34eed102-48f0-43dd-bc6f-ef7a6dfddfbb.glb',
    upstream: 'e1c9862deef89f096c7d85dacf62aa9ce48089e5867d2bf632ed1e1733013349',
    id: 1400,
    match: 'dinosaur',
    scale: 5.7,
    credit: 'Quaternius · Animated Dinosaurs · T-Rex',
    ...dinosaurMotion,
  },
  {
    name: 'Triceratops.glb',
    url: 'https://static.poly.pizza/6aa1f3ff-b9b3-4bb5-9d85-b2ffa514f0cc.glb',
    upstream: '79ade346de5e778a58ce8c253c7e6dbd505499176a616583d1a29fa4624f498c',
    id: 1415,
    match: 'dinosaur',
    scale: 4.8,
    credit: 'Quaternius · Animated Dinosaurs · Triceratops',
    ...dinosaurMotion,
  },
  {
    name: 'Velociraptor.glb',
    url: 'https://static.poly.pizza/c1f0c4cb-c84f-415c-8323-d8cb871a2126.glb',
    upstream: '1d9ecad0a65c0c858a216ff25f224d02b18ce86fa0ed4df8f9ecece43f3a745c',
    id: 730,
    match: 'reptile',
    scale: 3.2,
    credit: 'Quaternius · Animated Dinosaurs · Velociraptor',
    ...dinosaurMotion,
  },
  {
    name: 'Cow.glb',
    url: 'https://static.poly.pizza/382b3d4a-a7c9-4c03-9858-3df630d90047.glb',
    upstream: 'aa0dfbd619bc14838b48f6db02a56c2ee96f055930d957fcc5ef63af567b21ce',
    id: 216,
    match: 'bull',
    scale: 2.45,
    credit: 'Quaternius · Animated Animal Pack · Cow',
    ...animalMotion,
  },
  {
    name: 'Bull.glb',
    url: 'https://static.poly.pizza/5704ef69-2c27-4de8-a942-70a29458af21.glb',
    upstream: '545642d15d4d062efb45915ac6e776c2b5921ff89de3544f65e450bbfd16ce16',
    id: 232,
    match: 'bull',
    scale: 2.65,
    credit: 'Quaternius · Animated Animal Pack · Bull',
    ...animalMotion,
  },
  {
    name: 'Deer.glb',
    url: 'https://static.poly.pizza/4b6c2a41-43c7-404c-ae37-e8c4645ff93b.glb',
    upstream: 'fabf360b22eaccccd056ee99d698a9562d15aa245821f96e4fbad6db3751604e',
    id: 237,
    match: 'deer',
    scale: 1.95,
    credit: 'Quaternius · Animated Animal Pack · Deer',
    ...animalMotion,
  },
  {
    name: 'Horse.glb',
    url: 'https://static.poly.pizza/d37dbc87-ca61-4b2c-a2da-d2f0c4240bef.glb',
    upstream: 'fae7a7ec91e0d6a33554efb896fac9c4e8c632644183bcb8cc962f673d3ce609',
    id: 200,
    match: 'horse',
    scale: 2.75,
    credit: 'Quaternius · Animated Animal Pack · Horse',
    ...animalMotion,
    clipIndices: [12, 9, 5, 0, 1, 6, 7, 2, 3, 10, 11],
    pruneTargets: true,
  },
  {
    name: 'Wolf.glb',
    url: 'https://static.poly.pizza/f1d12388-e39b-4157-b32a-646a1d089fc4.glb',
    upstream: '16ac96339d06f7def9af20d5d9b27622d61e53580dab43970c9edb1bffbe8f84',
    id: 25,
    match: 'wolf',
    scale: 1.85,
    credit: 'Quaternius · Animated Animal Pack · Wolf',
    ...animalMotion,
    clipIndices: [11, 8, 3, 0, 2, 5, 6, 1, 9, 10],
    pruneTargets: true,
  },
  ...additionalSources(root),
];
await mkdir(destination, { recursive: true });
const entries = [];
for (const {
  name,
  url,
  upstream,
  clipIndices,
  pruneTargets,
  legacyDigest,
  profile,
  ...settings
} of sources) {
  let input = process.argv[2] ? await readFile(join(process.argv[2], name)) : await download(url);
  if (sha(input) !== upstream) throw new Error('Unexpected upstream content for ' + name);
  if (pruneTargets) prunePoleTargets(input);
  if (profile) input = adaptSource(input, profile);
  let mesh = await importRigGlb(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength), {
    clipIndices,
    async decodeImage(bytes) {
      const size = ['beetle', 'insect', 'scorpion'].includes(profile) ? 96 : 256;
      const { info, data } = await sharp(bytes)
        .resize(size, size, { fit: 'inside', withoutEnlargement: !!profile })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return { width: info.width, height: info.height, rgba: data.toString('base64') };
    },
  });
  if (profile) mesh = finishMotion(mesh, profile);
  // These three published assets predate embedded joint parents. Preserve
  // their immutable URLs and fail loudly if a converter change alters them.
  if (legacyDigest) delete mesh.rig.parents;
  const body = JSON.stringify(mesh),
    asset = sha(body);
  if (legacyDigest && asset !== legacyDigest) throw Error('Legacy digest changed for ' + name);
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
  const file = join(destination, asset + '.json');
  const existing = await readFile(file).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!existing || sha(existing) !== asset) await writeFile(file, body);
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

// Several pinned animal exports include four unweighted IK pole targets in
// their palettes. Remove only those palette slots. Leave the node hierarchy
// and animation channels intact, including every chain that moves a hoof.
function prunePoleTargets(input) {
  const size = input.readUInt32LE(12);
  const doc = JSON.parse(input.subarray(20, 20 + size));
  const bin = input.subarray(28 + size);
  const skin = doc.skins[0];
  const indices = [];
  let next = 0;
  skin.joints = skin.joints.filter((j) => {
    const keep = !doc.nodes[j].name.startsWith('PoleTarget');
    indices.push(keep ? next++ : -1);
    return keep;
  });
  if (indices.length - skin.joints.length !== 4) throw Error('Unexpected pole target count');
  const offset = (a) => {
    const view = doc.bufferViews[a.bufferView];
    if (view.byteStride || a.sparse) throw Error('Expected contiguous data');
    return (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  };
  const inv = doc.accessors[skin.inverseBindMatrices];
  const start = offset(inv);
  inv.count = skin.joints.length;
  indices.forEach((newIndex, i) => {
    if (newIndex >= 0) bin.copy(bin, start + newIndex * 64, start + i * 64, start + (i + 1) * 64);
  });
  for (const primitive of doc.meshes[0].primitives) {
    const a = doc.accessors[primitive.attributes.JOINTS_0];
    if (a.componentType !== 5123 || a.type !== 'VEC4') throw Error('Unexpected joint stream');
    const pos = offset(a);
    for (let i = pos; i < pos + a.count * 8; i += 2) {
      const joint = indices[bin.readUInt16LE(i)];
      if (!(joint >= 0)) throw Error('Cannot remove a referenced joint');
      bin.writeUInt16LE(joint, i);
    }
  }
  const json = Buffer.from(JSON.stringify(doc));
  if (json.length > size) throw Error('GLB header overflow');
  input.fill(32, 20, 20 + size);
  json.copy(input, 20);
}
async function download(url) {
  const result = await fetch(url);
  if (!result.ok) throw new Error('Download failed: ' + result.status);
  return Buffer.from(await result.arrayBuffer());
}
