import { describe, it, expect } from 'vitest';
import { tagFrom, tagMerged, FUSION, parseTag, filesTouchingParent } from '../../src/provenance.mjs';

describe('tags', () => {
  it('tagFrom', () => expect(tagFrom('repoA')).toBe('from:repoA'));
  it('tagMerged trie les noms', () => expect(tagMerged(['repoB', 'repoA'])).toBe('merged:[repoA,repoB]'));
  it('FUSION', () => expect(FUSION).toBe('fusion'));
});

describe('parseTag', () => {
  it('parse from:', () => expect(parseTag('from:repoA')).toEqual({ kind: 'from', parents: ['repoA'] }));
  it('parse merged:', () => expect(parseTag('merged:[repoA,repoB]')).toEqual({ kind: 'merged', parents: ['repoA', 'repoB'] }));
  it('parse fusion', () => expect(parseTag('fusion')).toEqual({ kind: 'fusion', parents: [] }));
  it('rejette un tag invalide', () => expect(() => parseTag('bogus')).toThrow(/invalide/));
});

describe('filesTouchingParent', () => {
  it('liste triée des fichiers impliquant un parent', () => {
    const prov = {
      'src/y.mjs': 'merged:[repoA,repoB]',
      'src/x.mjs': 'from:repoA',
      'src/z.mjs': 'from:repoB',
      'src/new.mjs': 'fusion',
    };
    expect(filesTouchingParent(prov, 'repoA')).toEqual(['src/x.mjs', 'src/y.mjs']);
  });
});
