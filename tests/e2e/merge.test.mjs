import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSource, readSourcePaths, readSourceMeta, runMerge } from '../../bin/fuse.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'fusion-e2e-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

function makeRepo(name, files) {
  const dir = join(root, name);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

describe('readSource', () => {
  it('lit l\'arbre en sautant .git et détecte les .append', () => {
    const dir = makeRepo('A', { 'src/x.txt': 'x', 'NOTES.md.append': 'note', '.git/HEAD': 'ref' });
    const src = readSource('A', dir);
    expect(src.files['src/x.txt']).toEqual({ content: 'x', append: false });
    expect(src.files['NOTES.md']).toEqual({ content: 'note', append: true });
    expect(src.files['.git/HEAD']).toBeUndefined();
  });

  it('saute les artefacts de build/deps (node_modules, .venv, __pycache__, target)', () => {
    const dir = makeRepo('A', {
      'src/keep.txt': 'k',
      'node_modules/dep/index.js': 'junk',
      '.venv/lib/x.py': 'junk',
      '__pycache__/m.pyc': 'junk',
      'target/debug/bin': 'junk',
    });
    const src = readSource('A', dir);
    expect(src.files['src/keep.txt']).toEqual({ content: 'k', append: false });
    expect(Object.keys(src.files)).toEqual(['src/keep.txt']);
  });

  it('readSourcePaths : chemins seuls, sans contenu, saute les artefacts', () => {
    const dir = makeRepo('A', { 'src/x.txt': 'x', 'node_modules/d/i.js': 'j', 'NOTES.md.append': 'n' });
    const s = readSourcePaths('A', dir);
    expect(s.files['src/x.txt']).toEqual({ append: false });
    expect(s.files['NOTES.md']).toEqual({ append: true });
    expect(s.files['node_modules/d/i.js']).toBeUndefined();
    expect('content' in s.files['src/x.txt']).toBe(false);
  });

  it('readSourceMeta : contenu des fichiers meta seulement', () => {
    const dir = makeRepo('A', { 'package.json': '{"scripts":{"test":"vitest"}}', 'README.md': '# T\n\nLe but.', 'src/x.txt': 'xxx' });
    const s = readSourceMeta('A', dir);
    expect(s.files['package.json'].content).toContain('vitest');
    expect(s.files['README.md'].content).toContain('Le but.');
    expect(s.files['src/x.txt']).toEqual({ content: '', append: false });
  });
});

describe('runMerge', () => {
  it('dry-run : retourne le rapport sans rien écrire', () => {
    const a = makeRepo('A', { 'a.txt': 'a', 'README.md': 'a' });
    const b = makeRepo('B', { 'b.txt': 'b', 'README.md': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: true,
    });
    expect(res.conflicts.map((c) => c.path)).toEqual(['README.md']);
    expect(res.written).toBe(0);
    expect(existsSync(out)).toBe(false);
  });

  it('écrit l\'enfant + fusion.json quand aucun conflit', () => {
    const a = makeRepo('A', { 'a.txt': 'a' });
    const b = makeRepo('B', { 'b.txt': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: { A: { upstreamUrl: 'urlA', pin: 'v1.0.0' }, B: { upstreamUrl: 'urlB', pin: 'v2.0.0' } },
    });
    expect(res.conflicts).toEqual([]);
    expect(res.written).toBe(2);
    expect(readFileSync(join(out, 'a.txt'), 'utf8')).toBe('a');
    const manifest = JSON.parse(readFileSync(join(out, 'fusion.json'), 'utf8'));
    expect(manifest.schema_version).toBe(1);
    expect(manifest.parents).toEqual([
      { name: 'A', upstreamUrl: 'urlA', pin: 'v1.0.0', cadence: 'weekly' },
      { name: 'B', upstreamUrl: 'urlB', pin: 'v2.0.0', cadence: 'weekly' },
    ]);
    expect(manifest.provenance).toEqual({ 'a.txt': 'from:A', 'b.txt': 'from:B' });
  });

  it('refuse d\'écrire si conflit en mode non-dry-run', () => {
    const a = makeRepo('A', { 'README.md': 'a' });
    const b = makeRepo('B', { 'README.md': 'b' });
    const out = join(root, 'child');
    expect(() => runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
    })).toThrow(/conflit/i);
    expect(existsSync(out)).toBe(false);
  });

  it('écrit un fichier issu d\'un .append concaténé sur disque', () => {
    const a = makeRepo('A', { 'AGENTS.md': 'base-A' });
    const b = makeRepo('B', { 'AGENTS.md.append': 'extra-B' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: { A: { upstreamUrl: 'urlA', pin: 'v1' }, B: { upstreamUrl: 'urlB', pin: 'v2' } },
    });
    expect(res.conflicts).toEqual([]);
    expect(readFileSync(join(out, 'AGENTS.md'), 'utf8')).toBe('base-A\nextra-B');
    const manifest = JSON.parse(readFileSync(join(out, 'fusion.json'), 'utf8'));
    expect(manifest.provenance['AGENTS.md']).toBe('merged:[A,B]');
  });

  it('politique par-chemin resout un conflit cible', () => {
    const a = makeRepo('A', { 'x.txt': 'a' });
    const b = makeRepo('B', { 'x.txt': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: { 'x.txt': 'prefer:B' } },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: 'u', pin: 'v1' }, B: { upstreamUrl: 'u', pin: 'v1' } },
    });
    expect(res.conflicts).toEqual([]);
    expect(readFileSync(join(out, 'x.txt'), 'utf8')).toBe('b');
  });

  it('prefer global gracieux : resout ce qu il peut, laisse le reste en conflit sans planter', () => {
    const a = makeRepo('A', { 'x.txt': 'a', 'y.txt': 'a' });
    const b = makeRepo('B', { 'x.txt': 'b' });
    const c = makeRepo('C', { 'y.txt': 'c' });
    const { files, conflicts } = runMerge({
      sources: [readSource('A', a), readSource('B', b), readSource('C', c)],
      policy: { default: 'prefer:B', perPath: {} },
      dest: join(root, 'k'), dryRun: true,
    });
    expect(conflicts.map((c) => c.path)).toEqual(['y.txt']);
    expect(files['x.txt'].content).toBe('b');
  });
});
