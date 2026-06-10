import { describe, it, expect } from 'vitest';
import { scanTree } from '../../src/ideate/scan.mjs';

describe('scanTree', () => {
  it('detecte node + scripts + tests + ci + purpose', () => {
    const tree = {
      'package.json': '{"scripts":{"test":"vitest","build":"x"}}',
      'src/x.mjs': 'export const a = 1;',
      'tests/x.test.mjs': 'test',
      '.github/workflows/ci.yml': 'on: push',
      'README.md': '# Title\n\nA tool that does X.\n',
    };
    const s = scanTree('A', tree);
    expect(s.stacks).toContain('node');
    expect(s.features).toEqual(expect.arrayContaining(['ci', 'tests']));
    expect(s.commands).toEqual(['npm run test', 'npm run build']);
    expect(s.purpose).toBe('A tool that does X.');
    expect(s.fileCount).toBe(5);
  });
  it('detecte powershell + docs + agents-md', () => {
    const tree = { 'bootstrap.ps1': 'param()', 'docs/x.md': 'd', 'AGENTS.md': '# A\n\nCanonical.' };
    const s = scanTree('B', tree);
    expect(s.stacks).toContain('powershell');
    expect(s.features).toEqual(expect.arrayContaining(['docs', 'agents-md']));
  });
  it('package.json illisible => pas de crash, commands vide', () => {
    const s = scanTree('C', { 'package.json': 'not json' });
    expect(s.stacks).toContain('node');
    expect(s.commands).toEqual([]);
  });
  it("histogramme d'extensions + repertoires de tete", () => {
    const s = scanTree('D', { 'a.txt': '1', 'b.txt': '2', 'sub/c.md': '3', 'root': 'x' });
    expect(s.ext['.txt']).toBe(2);
    expect(s.ext['.md']).toBe(1);
    expect(s.ext['(none)']).toBe(1);
    expect(s.topDirs).toEqual(['(root)', 'sub']);
  });
  it('purpose : saute HTML/badges, prend la premiere prose', () => {
    const tree = { 'README.md': '<div align="center">\n\n![badge](x.png)\n\n# Titre\n\nLe vrai but ici.\n' };
    expect(scanTree('A', tree).purpose).toBe('Le vrai but ici.');
  });
  it('purpose : saute ASCII-art et separateurs (< 2 mots), prend la prose', () => {
    const tree = { 'README.md': '██╗ ██\n\n·\n\nUn outil qui fait X.\n' };
    expect(scanTree('A', tree).purpose).toBe('Un outil qui fait X.');
  });
});
