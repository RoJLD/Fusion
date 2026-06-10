import { describe, it, expect } from 'vitest';
import { parseStableTags, cmpSemver, isSemver, compareToLatest } from '../../src/cohabit/release-watch.mjs';

describe('parseStableTags', () => {
  it('extrait les tags vX.Y.Z', () => {
    const out = 'abc\trefs/tags/v1.0.0\ndef\trefs/tags/v1.2.0\nghi\trefs/tags/v1.2.0^{}\n';
    expect(parseStableTags(out)).toEqual(['v1.0.0', 'v1.2.0']);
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
});
