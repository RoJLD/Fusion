import { describe, it, expect } from 'vitest';
import { parseStableTags, cmpSemver, isSemver, compareToLatest } from '../../src/cohabit/release-watch.mjs';

describe('parseStableTags', () => {
  it('extrait les tags vX.Y.Z', () => {
    const out = 'abc\trefs/tags/v1.0.0\ndef\trefs/tags/v1.2.0\nghi\trefs/tags/v1.2.0^{}\n';
    expect(parseStableTags(out)).toEqual(['v1.0.0', 'v1.2.0']);
  });
  it('parseStableTags : tags sans prefixe v', () => {
    const out = 'a\trefs/tags/1.14.7\nb\trefs/tags/1.15.0\nc\trefs/tags/1.15.0^{}\n';
    expect(parseStableTags(out)).toEqual(['1.14.7', '1.15.0']);
  });
  it('parseStableTags : tagPattern custom', () => {
    const out = 'a\trefs/tags/rel-2.0.1\n';
    expect(parseStableTags(out, 'rel-(?:\\d+\\.\\d+\\.\\d+)')).toEqual(['rel-2.0.1']);
  });
  it('parseStableTags : tagPattern regex malformee -> erreur claire', () => {
    expect(() => parseStableTags('a\trefs/tags/v1.0.0\n', '(')).toThrow(/regex valide/);
  });
  it('parseStableTags : tagPattern non-string -> erreur', () => {
    expect(() => parseStableTags('x', 123)).toThrow(/invalide/);
  });
});

describe('cmpSemver', () => {
  it('ordonne', () => {
    expect(cmpSemver('v1.0.0', 'v1.2.0')).toBeLessThan(0);
    expect(cmpSemver('v2.0.0', 'v1.9.9')).toBeGreaterThan(0);
    expect(cmpSemver('v1.0.0', 'v1.0.0')).toBe(0);
  });
});

describe('isSemver', () => {
  it('vrai pour vX.Y.Z et X.Y.Z, faux pour un SHA', () => {
    expect(isSemver('v1.2.3')).toBe(true);
    expect(isSemver('1.2.3')).toBe(true);
    expect(isSemver('a1b2c3d')).toBe(false);
  });
});

describe('compareToLatest', () => {
  it('détecte une release plus récente', () => {
    const r = compareToLatest('v1.0.0', ['v1.0.0', 'v1.1.0', 'v1.2.0']);
    expect(r.latest).toBe('v1.2.0');
    expect(r.newer).toEqual(['v1.1.0', 'v1.2.0']);
    expect(r.upToDate).toBe(false);
    expect(r.comparable).toBe(true);
  });
  it('à jour si rien de plus récent', () => {
    expect(compareToLatest('v1.2.0', ['v1.0.0', 'v1.2.0']).upToDate).toBe(true);
  });
  it('pin non-semver (SHA) → comparable false', () => {
    const r = compareToLatest('a1b2c3d', ['v1.0.0']);
    expect(r.comparable).toBe(false);
    expect(r.upToDate).toBe(null);
  });
  it('compareToLatest : tags sans v comparables', () => {
    const r = compareToLatest('1.14.7', ['1.14.7', '1.15.0']);
    expect(r.comparable).toBe(true);
    expect(r.latest).toBe('1.15.0');
    expect(r.newer).toEqual(['1.15.0']);
  });
  it('compareToLatest : pin pre-release reste non comparable', () => {
    expect(compareToLatest('1.14.7a3', ['1.14.7', '1.15.0']).comparable).toBe(false);
  });
});
