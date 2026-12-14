import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Bundle the fixed UI entry once, on first use. Never resolve a user path
// or a shard script here. The editor works offline with no CDN or install step.
let pending;
async function build() {
  const { rolldown } = await import('rolldown');
  const input=fileURLToPath(new URL('./workspace.js',import.meta.url));
  const bundle=await rolldown({input,platform:'browser',onLog(level,log,handler){
    if (log.code==='UNRESOLVED_IMPORT') throw Error(log.message);
    handler(level,log);
  }});
  try {
    const {output}=await bundle.generate({format:'es',minify:true});
    if (output.length!==1 || !output[0].code) throw Error('Expected one Script Studio bundle.');
    const code=Buffer.from(output[0].code);
    return {code,etag:'"'+createHash('sha256').update(code).digest('hex')+'"'};
  } finally { await bundle.close(); }
}

export function studioBundle() {
  return pending ??= build().catch(error=>{pending=null;throw error;});
}
