import { describe, it, expect } from 'vitest';
import { parseArgs } from '../../bin/fuse.mjs';

describe('parseArgs', () => {
  it('parse les paires + options', () => {
    expect(parseArgs(['--dry-run', '--out', 'x', '--policy', 'append', 'A=../a', 'B=../b']))
      .toEqual({ dryRun: true, out: 'x', policy: 'append', pairs: ['A=../a', 'B=../b'], urls: {}, pins: {} });
  });
  it('défauts sans options', () => {
    expect(parseArgs(['A=../a', 'B=../b']))
      .toEqual({ dryRun: false, out: 'child', policy: 'manual', pairs: ['A=../a', 'B=../b'], urls: {}, pins: {} });
  });
  it('parse --url et --pin par parent', () => {
    const opts = parseArgs(['A=../a', 'B=../b', '--url', 'A=https://x/a.git', '--pin', 'B=v3.0.0']);
    expect(opts.urls).toEqual({ A: 'https://x/a.git' });
    expect(opts.pins).toEqual({ B: 'v3.0.0' });
  });
  it('throw si --url sans argument name=value', () => {
    expect(() => parseArgs(['--url'])).toThrow(/--url attend/);
    expect(() => parseArgs(['--url', 'noequal'])).toThrow(/name=value/);
  });
  it('throw si --out sans argument', () => {
    expect(() => parseArgs(['A=../a', '--out'])).toThrow(/--out attend/);
  });
  it('throw si --policy sans argument', () => {
    expect(() => parseArgs(['--policy'])).toThrow(/--policy attend/);
  });
});
