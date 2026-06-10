import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeGitRepo, commitMore, cleanupRepo } from '../helpers/git-fixture.mjs';
import { deriveParentMeta, runMerge, readSource, runWatch, runDriftCmd, runBumpCmd } from '../../bin/fuse.mjs';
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

describe('watch (integration)', () => {
  it('signale une release plus recente', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    commitMore(a, { 'a.txt': 'A2' }, { tag: 'v1.1.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v1.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a), readSource('B', b)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' }, B: { upstreamUrl: `file://${b}`, pin: 'v1.0.0' } } });
    const res = runWatch(out, { all: true }, 1_000_000_000_000);
    const aRes = res.find((r) => r.name === 'A');
    expect(aRes.alert).toBe(true);
    expect(aRes.latest).toBe('v1.1.0');
  });

  it('watch --due ne verifie que les parents echus puis ecrit lastWatch', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    commitMore(a, { 'a.txt': 'A2' }, { tag: 'v1.1.0' });
    tmps.push(a);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false, parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' } } });
    const now = 1_000_000_000_000;
    const res1 = runWatch(out, { due: true }, now); // jamais surveille -> du
    expect(res1.length).toBe(1);
    expect(res1[0].alert).toBe(true);
    const res2 = runWatch(out, { due: true }, now); // lastWatch = now -> plus du a la meme date
    expect(res2.length).toBe(0);
  });
});

describe('drift (integration)', () => {
  it('propre juste apres merge, derive apres edition locale', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(a);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false, parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' } } });
    expect(runDriftCmd(out, 'A').drifted).toBe(false);
    writeFileSync(join(out, 'a.txt'), 'A-edite-localement');
    expect(runDriftCmd(out, 'A').drifted).toBe(true);
  });
});

describe('bump (integration)', () => {
  it('clean si le parent evolue proprement', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v1.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a), readSource('B', b)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' }, B: { upstreamUrl: `file://${b}`, pin: 'v1.0.0' } } });
    commitMore(a, { 'a.txt': 'A2' }, { tag: 'v1.1.0' });
    const { results } = runBumpCmd(out, 'A', 'v1.1.0');
    expect(results.find((r) => r.file === 'a.txt').status).toBe('clean');
  });

  it('conflict si le bump reintroduit une collision', () => {
    const a = makeGitRepo({ 'shared.txt': 'A', 'a.txt': 'A' }, { tag: 'v1.0.0' });
    const b = makeGitRepo({ 'shared.txt': 'B' }, { tag: 'v1.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a), readSource('B', b)], policy: { default: 'prefer:A', perPath: {} },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' }, B: { upstreamUrl: `file://${b}`, pin: 'v1.0.0' } } });
    commitMore(a, { 'shared.txt': 'A2' }, { tag: 'v1.1.0' });
    const { results } = runBumpCmd(out, 'A', 'v1.1.0');
    expect(results.find((r) => r.file === 'shared.txt').status).toBe('conflict');
  });
});
