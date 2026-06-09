import { describe, it, expect } from 'vitest';
import { parseArgs } from '../../bin/fuse.mjs';

describe('parseArgs', () => {
  it('parse les paires + options', () => {
    expect(parseArgs(['--dry-run', '--out', 'x', '--policy', 'append', 'A=../a', 'B=../b']))
      .toEqual({ dryRun: true, out: 'x', policy: 'append', pairs: ['A=../a', 'B=../b'] });
  });
  it('défauts sans options', () => {
    expect(parseArgs(['A=../a', 'B=../b']))
      .toEqual({ dryRun: false, out: 'child', policy: 'manual', pairs: ['A=../a', 'B=../b'] });
  });
  it('throw si --out sans argument', () => {
    expect(() => parseArgs(['A=../a', '--out'])).toThrow(/--out attend/);
  });
  it('throw si --policy sans argument', () => {
    expect(() => parseArgs(['--policy'])).toThrow(/--policy attend/);
  });
});
