import { spawn } from 'node:child_process';

// Editors validate partially written, potentially effectful modules frequently.
// Syntax checking must never import them into the live shard or its ESM cache.
export function checkModuleSyntax(source) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--check', '--input-type=module'], {
      windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], timeout: 5_000,
    });
    let diagnostics = '';
    child.stderr.on('data', (chunk) => {
      if (diagnostics.length < 8192) diagnostics += chunk.toString().slice(0, 8192 - diagnostics.length);
    });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolve({ ok: true });
      else reject(new Error(diagnostics.trim() || `syntax check failed${signal ? ` (${signal})` : ''}`));
    });
    // A syntax failure can close stdin before a large draft finishes writing.
    child.stdin.on('error', (error) => { if (error.code !== 'EPIPE') reject(error); });
    child.stdin.end(source);
  });
}
