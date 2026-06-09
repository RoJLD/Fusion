import { describe, it, expect } from 'vitest';
import { validateManifest, normalizeManifest, SCHEMA_VERSION } from '../../src/manifest.mjs';

describe('validateManifest', () => {
  it('accepte un manifeste minimal valide', () => {
    const m = { schema_version: 1, parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1.0.0' }] };
    expect(validateManifest(m)).toEqual([]);
  });

  it('rejette une version de schéma incorrecte', () => {
    const m = { schema_version: 99, parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1' }] };
    expect(validateManifest(m)).toContain(`schema_version doit être ${SCHEMA_VERSION}`);
  });

  it('rejette un tableau de parents vide', () => {
    expect(validateManifest({ schema_version: 1, parents: [] }))
      .toContain('parents doit être un tableau non vide');
  });

  it('rejette un champ de parent manquant', () => {
    const m = { schema_version: 1, parents: [{ name: 'a', upstreamUrl: 'u' }] };
    expect(validateManifest(m)).toContain('parents[0].pin requis');
  });
});

describe('normalizeManifest', () => {
  it('remplit les défauts (cadence weekly, provenance {}, fusionLayer [])', () => {
    const m = normalizeManifest({ parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1' }] });
    expect(m.schema_version).toBe(1);
    expect(m.idea).toBe('');
    expect(m.parents[0].cadence).toBe('weekly');
    expect(m.provenance).toEqual({});
    expect(m.fusionLayer).toEqual([]);
  });
});
