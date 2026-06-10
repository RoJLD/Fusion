import { describe, it, expect } from 'vitest';
import { bumpReport, formatBumpReport } from '../../src/cohabit/bump.mjs';

// mergeResult : { files:{[path]:{content,provenance}}, conflicts:[{path,providers}] }
describe('bumpReport', () => {
  it('clean : fichiers du nouveau merge impliquant P', () => {
    const prev = { 'a.txt': 'from:P' };
    const result = { files: { 'a.txt': { content: 'A2', provenance: 'from:P' } }, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'a.txt', parent: 'P', status: 'clean' }]);
  });
  it('conflict : collision impliquant P', () => {
    const prev = { 'r.txt': 'merged:[P,Q]' };
    const result = { files: {}, conflicts: [{ path: 'r.txt', providers: ['P', 'Q'] }] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'r.txt', parent: 'P', status: 'conflict' }]);
  });
  it('fail : fichier qui venait de P mais a disparu du nouveau merge', () => {
    const prev = { 'gone.txt': 'from:P' };
    const result = { files: {}, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'gone.txt', parent: 'P', status: 'fail' }]);
  });
  it('ignore ce qui ne concerne pas P', () => {
    const prev = { 'x.txt': 'from:Q' };
    const result = { files: { 'x.txt': { content: 'X', provenance: 'from:Q' } }, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([]);
  });
});

describe('formatBumpReport', () => {
  it('résume clean/conflict/fail', () => {
    const md = formatBumpReport('v2.0.0', [
      { file: 'a', parent: 'P', status: 'clean' },
      { file: 'b', parent: 'P', status: 'conflict' },
    ]);
    expect(md).toContain('v2.0.0');
    expect(md).toContain('clean: 1');
    expect(md).toContain('conflict: 1');
    expect(md).toContain('b');
  });
});
