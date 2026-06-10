import { describe, it, expect } from 'vitest';
import { driftReport } from '../../src/cohabit/drift.mjs';

// childFiles : { [path]: { content, provenance } } ; parentTree : { [path]: content }
describe('driftReport', () => {
  it('aucune dérive si from:P correspond à P@pin', () => {
    const child = { 'a.txt': { content: 'A', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A' });
    expect(r.drifted).toBe(false);
    expect(r.reports).toEqual([]);
  });
  it('dérive "changed" si le contenu enfant diffère de P@pin', () => {
    const child = { 'a.txt': { content: 'A-édité', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A' });
    expect(r.drifted).toBe(true);
    expect(r.reports).toEqual([{ file: 'a.txt', parent: 'P', kind: 'changed' }]);
  });
  it('dérive "missing" si le fichier from:P a disparu de P@pin', () => {
    const child = { 'a.txt': { content: 'A', provenance: 'from:P' } };
    const r = driftReport(child, 'P', {});
    expect(r.reports).toEqual([{ file: 'a.txt', parent: 'P', kind: 'missing' }]);
    expect(r.drifted).toBe(true);
  });
  it('merged: → info, non bloquant', () => {
    const child = { 'm.txt': { content: 'A\nB', provenance: 'merged:[P,Q]' } };
    const r = driftReport(child, 'P', { 'm.txt': 'A' });
    expect(r.reports).toEqual([{ file: 'm.txt', parent: 'P', kind: 'merged-info' }]);
    expect(r.drifted).toBe(false);
  });
  it('ignore les fichiers ne concernant pas P', () => {
    const child = { 'x.txt': { content: 'X', provenance: 'from:Q' }, 'n.txt': { content: 'N', provenance: 'fusion' } };
    expect(driftReport(child, 'P', {}).reports).toEqual([]);
  });
  it('normalise les fins de ligne (CRLF vs LF) — pas de fausse dérive', () => {
    const child = { 'a.txt': { content: 'A\nB', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A\r\nB' });
    expect(r.drifted).toBe(false);
  });
});
