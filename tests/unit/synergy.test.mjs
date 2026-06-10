import { describe, it, expect } from 'vitest';
import { complementarity, overlap, synergyDossier } from '../../src/ideate/synergy.mjs';

describe('complementarity', () => {
  it('onlyA / onlyB / shared', () => {
    const a = { stacks: ['node'], features: ['ci', 'tests'] };
    const b = { stacks: ['powershell'], features: ['ci', 'docs'] };
    expect(complementarity(a, b)).toEqual({ onlyA: ['node', 'tests'], onlyB: ['docs', 'powershell'], shared: ['ci'] });
  });
});

describe('overlap', () => {
  it('chemins partagés triés', () => {
    expect(overlap({ 'a.txt': 1, 'b.txt': 1 }, { 'b.txt': 1, 'c.txt': 1 })).toEqual(['b.txt']);
  });
});

describe('synergyDossier', () => {
  it('contient parents, complémentarité, recouvrement, prompt', () => {
    const scans = [
      { name: 'A', fileCount: 3, stacks: ['node'], features: ['tests'], commands: ['npm run test'], purpose: 'Outil A.' },
      { name: 'B', fileCount: 2, stacks: ['powershell'], features: ['docs'], commands: [], purpose: 'Outil B.' },
    ];
    const pairs = [{ a: 'A', b: 'B', complementarity: complementarity(scans[0], scans[1]), overlap: ['README.md'] }];
    const md = synergyDossier(scans, pairs);
    expect(md).toContain('# Dossier de synergie');
    expect(md).toContain('### A');
    expect(md).toContain('Outil A.');
    expect(md).toContain('A ⊕ B');
    expect(md).toContain('README.md');
    expect(md).toContain('Prompt agent');
  });
});
