import { describe, it, expect } from 'vitest';
import { classifyCollisions, resolvePolicy } from '../../src/conflict.mjs';

const sources = [
  { name: 'A', files: { 'README.md': { content: 'a', append: false }, 'a.txt': { content: 'a', append: false } } },
  { name: 'B', files: { 'README.md': { content: 'b', append: false }, 'b.txt': { content: 'b', append: false } } },
];

describe('classifyCollisions', () => {
  it('détecte les chemins fournis en write par >1 source', () => {
    expect(classifyCollisions(sources)).toEqual({ 'README.md': ['A', 'B'] });
  });
  it("ignore les fichiers .append (ils s'accumulent, pas de collision)", () => {
    const s = [
      { name: 'A', files: { 'NOTES.md': { content: 'a', append: true } } },
      { name: 'B', files: { 'NOTES.md': { content: 'b', append: true } } },
    ];
    expect(classifyCollisions(s)).toEqual({});
  });
});

describe('resolvePolicy', () => {
  it('défaut manual', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: {} }))
      .toEqual({ action: 'manual', winner: null });
  });
  it('append', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'append', perPath: {} }))
      .toEqual({ action: 'append', winner: null });
  });
  it('prefer:<name> → write avec gagnant', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: { 'README.md': 'prefer:B' } }))
      .toEqual({ action: 'write', winner: 'B' });
  });
  it('defaut prefer non-fournisseur -> manual (gracieux, pas de throw)', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'prefer:C', perPath: {} }))
      .toEqual({ action: 'manual', winner: null });
  });
  it('perPath prefer non-fournisseur -> throw (erreur de config)', () => {
    expect(() => resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: { 'README.md': 'prefer:C' } }))
      .toThrow(/ne fournit pas/);
  });
});
