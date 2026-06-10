import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeGitRepo, cleanupRepo } from '../helpers/git-fixture.mjs';
import { deriveParentMeta, runMerge, readSource } from '../../bin/fuse.mjs';
import { loadManifest } from '../../src/manifest.mjs';

const tmps = [];
afterEach(() => { tmps.forEach((d) => rmSync(d, { recursive: true, force: true })); tmps.length = 0; });

describe('deriveParentMeta', () => {
  it('dérive le pin (tag) depuis le dépôt local du parent', () => {
    const repo = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(repo);
    const meta = deriveParentMeta(repo, {});
    expect(meta.pin).toBe('v1.0.0');
    expect(typeof meta.upstreamUrl).toBe('string');
  });
  it('surcharge --url/--pin prioritaire', () => {
    const repo = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(repo);
    const meta = deriveParentMeta(repo, { upstreamUrl: 'https://x/y.git', pin: 'v9.9.9' });
    expect(meta).toEqual({ upstreamUrl: 'https://x/y.git', pin: 'v9.9.9' });
  });
  it('fallback : pin = SHA court quand aucun tag', () => {
    const repo = makeGitRepo({ 'a.txt': 'A' }); // pas de tag
    tmps.push(repo);
    const meta = deriveParentMeta(repo, {});
    expect(meta.pin).toMatch(/^[0-9a-f]{7,40}$/);
  });
});

describe('round-trip merge → loadManifest', () => {
  it('fusion.json produit est re-chargeable (pins non vides)', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v2.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: {
        A: deriveParentMeta(a, { upstreamUrl: `file://${a}` }),
        B: deriveParentMeta(b, { upstreamUrl: `file://${b}` }),
      },
    });
    const m = loadManifest(out); // ne doit PAS lever
    expect(m.parents.find((p) => p.name === 'A').pin).toBe('v1.0.0');
    expect(m.parents.find((p) => p.name === 'A').upstreamUrl).toBe(`file://${a}`);
  });

  it('surcharge de pin propagée jusqu’à fusion.json', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(a);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({
      sources: [readSource('A', a)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: { A: deriveParentMeta(a, { upstreamUrl: `file://${a}`, pin: 'v9.9.9' }) },
    });
    expect(loadManifest(out).parents.find((p) => p.name === 'A').pin).toBe('v9.9.9');
  });
});
