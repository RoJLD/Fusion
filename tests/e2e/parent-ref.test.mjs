import { describe, it, expect, afterEach } from 'vitest';
import { makeGitRepo, commitMore, cleanupRepo } from '../helpers/git-fixture.mjs';
import { readParentAtRef, remoteTags, assertSafeRef, assertSafeUrl } from '../../src/cohabit/parent-ref.mjs';

const repos = [];
afterEach(() => { repos.forEach(cleanupRepo); repos.length = 0; });

describe('parent-ref', () => {
  it('readParentAtRef lit l’arbre d’un tag donné', () => {
    const up = makeGitRepo({ 'a.txt': 'v1', 'sub/b.txt': 'B' }, { tag: 'v1.0.0' });
    commitMore(up, { 'a.txt': 'v2' }, { tag: 'v2.0.0' });
    repos.push(up);
    const treeV1 = readParentAtRef(up, 'v1.0.0');
    expect(treeV1['a.txt']).toBe('v1');
    expect(treeV1['sub/b.txt']).toBe('B');
    expect(treeV1['.git/HEAD']).toBeUndefined();
    const treeV2 = readParentAtRef(up, 'v2.0.0');
    expect(treeV2['a.txt']).toBe('v2');
  });

  it('remoteTags liste les tags du dépôt', () => {
    const up = makeGitRepo({ 'a.txt': 'x' }, { tag: 'v1.0.0' });
    commitMore(up, { 'a.txt': 'y' }, { tag: 'v1.1.0' });
    repos.push(up);
    const tags = remoteTags(up);
    expect(tags).toContain('v1.0.0');
    expect(tags).toContain('v1.1.0');
  });
  it('remoteTags : tags sans prefixe v', () => {
    const up = makeGitRepo({ 'a.txt': 'x' }, { tag: '1.0.0' });
    commitMore(up, { 'a.txt': 'y' }, { tag: '1.1.0' });
    repos.push(up);
    const tags = remoteTags(up);
    expect(tags).toContain('1.0.0');
    expect(tags).toContain('1.1.0');
  });
});

describe('validation de sécurité (anti-injection git)', () => {
  it('rejette une ref commençant par "-" (injection d’option)', () => {
    expect(() => assertSafeRef('--upload-pack=evil')).toThrow(/non sûre/);
    expect(() => readParentAtRef('https://x/y.git', '--exec=evil')).toThrow(/non sûre/);
  });
  it('rejette un transport git « helper:: » (ext::)', () => {
    expect(() => assertSafeUrl('ext::sh -c whoami')).toThrow(/non autorisé/);
    expect(() => remoteTags('ext::sh -c whoami')).toThrow(/non autorisé/);
  });
  it('rejette une url commençant par "-"', () => {
    expect(() => assertSafeUrl('--upload-pack=evil')).toThrow(/option/);
  });
  it('accepte les refs/urls légitimes', () => {
    expect(assertSafeRef('v1.2.3')).toBe('v1.2.3');
    expect(assertSafeRef('main')).toBe('main');
    expect(assertSafeUrl('https://github.com/x/y.git')).toBe('https://github.com/x/y.git');
    expect(assertSafeUrl('file:///tmp/repo')).toBe('file:///tmp/repo');
  });
});
