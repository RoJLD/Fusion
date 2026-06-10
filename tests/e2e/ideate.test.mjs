import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSource, runIdeate } from '../../bin/fuse.mjs';

const dirs = [];
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs.length = 0; });
function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-ideate-')); dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, content);
  }
  return dir;
}

describe('runIdeate', () => {
  it('produit un dossier citant parents, stacks et recouvrements', () => {
    const a = makeRepo({ 'package.json': '{"scripts":{"test":"vitest"}}', 'README.md': '# A\n\nOutil node.', 'shared.md': 'x' });
    const b = makeRepo({ 'bootstrap.ps1': 'param()', 'README.md': '# B\n\nOutil PowerShell.', 'shared.md': 'y' });
    const { scans, pairs, markdown } = runIdeate([readSource('A', a), readSource('B', b)]);
    expect(scans.find((s) => s.name === 'A').stacks).toContain('node');
    expect(scans.find((s) => s.name === 'B').stacks).toContain('powershell');
    expect(pairs[0].overlap).toEqual(expect.arrayContaining(['README.md', 'shared.md']));
    expect(markdown).toContain('Outil node.');
    expect(markdown).toContain('Prompt agent');
  });

  it('génère n*(n-1)/2 paires en ordre canonique pour 3 parents', () => {
    const a = makeRepo({ 'a.txt': 'A' });
    const b = makeRepo({ 'b.txt': 'B' });
    const c = makeRepo({ 'c.txt': 'C' });
    const { pairs } = runIdeate([readSource('A', a), readSource('B', b), readSource('C', c)]);
    expect(pairs.length).toBe(3);
    expect(pairs.map((p) => `${p.a}${p.b}`)).toEqual(['AB', 'AC', 'BC']);
  });
});
