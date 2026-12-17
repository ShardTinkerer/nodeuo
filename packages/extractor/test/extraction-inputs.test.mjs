import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { verifyInstaller, windowsInstaller } from '../ktx2-tool.js';
import { extractProfessions } from '../professions.js';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nodeuo-inputs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('Windows KTX installers are pinned by architecture and verified before use', () => {
  for (const arch of ['x64', 'arm64']) {
    const asset = windowsInstaller(arch);
    assert.equal(asset.name, 'KTX-Software-4.4.2-Windows-' + arch + '.exe');
    assert.match(asset.sha256, /^[0-9a-f]{64}$/);
    assert.throws(() => verifyInstaller(asset, Buffer.alloc(0)), /Invalid KTX/);
  }
  assert.throws(() => windowsInstaller('unknown'), /requires Windows/);
  const bytes = Buffer.from('mock installer');
  const spec = { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  assert.doesNotThrow(() => verifyInstaller(spec, bytes));
  bytes[0] = 0;
  assert.throws(() => verifyInstaller(spec, bytes), /Invalid KTX/);
});

test('profession blocks keep values on the closing line and stop at the first brace', t => {
  const dir = fixture(t);
  writeFileSync(join(dir, 'Prof.txt'), [
    'Begin', 'TrueName Paths', 'Children { Warrior,', 'Mage }} ignored', 'End',
    'Begin', 'TrueName Mage', 'Skill {', 'Magery 40 }', 'Stat { Intelligence 35 }', 'End',
  ].join('\n'));
  assert.equal(extractProfessions(dir, dir).count, 2);
  const { byId } = JSON.parse(readFileSync(join(dir, 'professions.json'), 'utf8'));
  assert.deepEqual(byId.Paths.children, ['Warrior', 'Mage']);
  assert.deepEqual(byId.Mage.skills, [[26, 40, 'Magery']]);
  assert.deepEqual(byId.Mage.stats, [[2, 35, 'Intelligence']]);
});

test('ServUO book extraction distinguishes actual escapes from literal backslashes', t => {
  const dir = fixture(t);
  const books = join(dir, 'templates/ServUO/Scripts/Items/Books');
  mkdirSync(books, { recursive: true });
  writeFileSync(join(books, 'Sample.cs'), [
    'public class Sample {',
    '  public BookContent Content = new BookContent("Title", "Author",',
    '    new BookPageInfo("first\\nsecond", "literal\\\\n", "tab\\t", "a\\"b"));',
    '}',
  ].join('\n'));
  const script = fileURLToPath(new URL('../../../tools/audit/servuo-book-extract.mjs', import.meta.url));
  execFileSync(process.execPath, [script], { cwd: dir });
  const output = join(dir, 'apps/scripts/src/data/world/books.servuo.generated.json');
  const [book] = JSON.parse(readFileSync(output, 'utf8'));
  assert.deepEqual(book.pages, [['first\nsecond', 'literal\\n', 'tab\t', 'a"b']]);
});
