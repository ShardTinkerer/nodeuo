import { readFileSync } from 'node:fs';

let reference;

/** Generated from source with tools/audit/scripting-reference.mjs.
 * Reading the index never imports game code or runs a script. */
export function scriptingReference() {
  reference ??= JSON.parse(readFileSync(new URL('../scripting-reference.json', import.meta.url), 'utf8'));
  return reference;
}
