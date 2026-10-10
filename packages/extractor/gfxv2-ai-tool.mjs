import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

if (process.platform !== 'win32') throw new Error('This installer is for Windows. Get the matching official ncnn Vulkan release for your platform.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../tools/.cache/realesrgan');
const archive = resolve(root, 'realesrgan-ncnn-vulkan-20220424-windows.zip');
const url = 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip';
const expected = 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d';
await mkdir(root, { recursive: true });
let bytes;
try { bytes = await readFile(archive); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!bytes) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Official tool download: ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
}
const sha256 = createHash('sha256').update(bytes).digest('hex');
if (sha256 !== expected) throw new Error('Official tool checksum mismatch; nothing was extracted');
await writeFile(archive, bytes);
let installed = false;
try {
  await Promise.all(['realesrgan-ncnn-vulkan.exe', 'models/realesrgan-x4plus.bin', 'models/realesrgan-x4plus.param']
    .map((file) => access(resolve(root, file)))); installed = true;
} catch { /* First install or incomplete extraction. */ }
if (!installed) {
  const quote = (value) => `'${value.replaceAll("'", "''")}'`;
  await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(root)} -Force`], { windowsHide: true });
}
await writeFile(resolve(root, 'release.json'), JSON.stringify({ engine: 'ncnn-vulkan-20220424', url, sha256 }, null, 2));
console.log(`Real-ESRGAN ready at ${root}; official ZIP SHA-256 verified`);
