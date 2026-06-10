import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runDogfood } from '../../examples/dogfood.mjs';

const dirs = [];
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs.length = 0; });
function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-dogfood-')); dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, content);
  }
  return dir;
}

describe('runDogfood', () => {
  it('produit un dossier + un merge dry-run signalant le conflit du fichier partagé', () => {
    const a = makeRepo({ 'package.json': '{"scripts":{"test":"vitest"}}', 'a.txt': 'A', 'README.md': '# A\n\nNode.' });
    const b = makeRepo({ 'bootstrap.ps1': 'param()', 'b.txt': 'B', 'README.md': '# B\n\nPS.' });
    const { dossier, merge } = runDogfood([{ name: 'A', path: a }, { name: 'B', path: b }]);
    expect(dossier).toContain('Dossier de synergie');
    expect(merge.clean).toBeGreaterThan(0);
    expect(merge.conflicts).toContain('README.md');
  });
});
