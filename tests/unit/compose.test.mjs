import { describe, it, expect } from 'vitest';
import { resolveMerge, planMerge } from '../../src/compose.mjs';

const f = (content, append = false) => ({ content, append });

describe('resolveMerge', () => {
  it('fusion disjointe : chaque fichier tagué from:<source>', () => {
    const sources = [
      { name: 'A', files: { 'a.txt': f('a') } },
      { name: 'B', files: { 'b.txt': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(conflicts).toEqual([]);
    expect(files['a.txt']).toEqual({ content: 'a', provenance: 'from:A' });
    expect(files['b.txt']).toEqual({ content: 'b', provenance: 'from:B' });
  });

  it('collision en défaut manual : signalée, fichier non écrit', () => {
    const sources = [
      { name: 'A', files: { 'README.md': f('a') } },
      { name: 'B', files: { 'README.md': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(files['README.md']).toBeUndefined();
    expect(conflicts).toEqual([{ path: 'README.md', providers: ['A', 'B'] }]);
  });

  it('collision en prefer:B : B gagne, tag from:B', () => {
    const sources = [
      { name: 'A', files: { 'README.md': f('a') } },
      { name: 'B', files: { 'README.md': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: { 'README.md': 'prefer:B' } });
    expect(conflicts).toEqual([]);
    expect(files['README.md']).toEqual({ content: 'b', provenance: 'from:B' });
  });

  it('fichiers .append : accumulés et tagués merged:', () => {
    const sources = [
      { name: 'A', files: { 'AGENTS.md': f('aaa') } },
      { name: 'B', files: { 'AGENTS.md': f('bbb', true) } },
    ];
    const { files } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(files['AGENTS.md']).toEqual({ content: 'aaa\nbbb', provenance: 'merged:[A,B]' });
  });

  it('politique append sur collision : concatène + tag merged:', () => {
    const sources = [
      { name: 'A', files: { '.gitignore': f('node_modules/') } },
      { name: 'B', files: { '.gitignore': f('dist/') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: { '.gitignore': 'append' } });
    expect(conflicts).toEqual([]);
    expect(files['.gitignore']).toEqual({ content: 'node_modules/\ndist/', provenance: 'merged:[A,B]' });
  });

  it('prefer:B avec un append:C : B base + C annexé, tag merged:', () => {
    const sources = [
      { name: 'A', files: { 'x.txt': f('A') } },
      { name: 'B', files: { 'x.txt': f('B') } },
      { name: 'C', files: { 'x.txt': f('C-extra', true) } },
    ];
    const { files, conflicts } = resolveMerge(sources, {
      default: 'manual',
      perPath: { 'x.txt': 'prefer:B' },
    });
    expect(conflicts).toEqual([]);
    expect(files['x.txt']).toEqual({ content: 'B\nC-extra', provenance: 'merged:[B,C]' });
  });
});

describe('planMerge (parite chemins-seuls avec resolveMerge)', () => {
  const strip = (sources) => sources.map((s) => ({
    name: s.name,
    files: Object.fromEntries(Object.entries(s.files).map(([p, fl]) => [p, { append: fl.append }])),
  }));
  it('memes clean/conflits (no-collision, manual, resolu, append)', () => {
    const sources = [
      { name: 'A', files: { 'a.txt': f('a'), 'r.txt': f('a'), 'g.txt': f('a'), 'n.md': f('x') } },
      { name: 'B', files: { 'b.txt': f('b'), 'r.txt': f('b'), 'g.txt': f('b'), 'n.md': f('y', true) } },
    ];
    const policy = { default: 'manual', perPath: { 'g.txt': 'prefer:B' } };
    const full = resolveMerge(sources, policy);
    const plan = planMerge(strip(sources), policy);
    expect(plan.clean).toEqual(Object.keys(full.files).sort());
    expect(plan.conflicts).toEqual(full.conflicts);
  });
});
