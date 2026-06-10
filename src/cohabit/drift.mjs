import { parseTag } from '../provenance.mjs';

const norm = (s) => s.replace(/\r\n/g, '\n');

// childFiles : { [path]: { content, provenance } } ; parentTree : { [path]: content }
// Renvoie { drifted, reports:[{file, parent, kind:'changed'|'missing'|'merged-info'}] }.
export function driftReport(childFiles, parentName, parentTree) {
  const reports = [];
  for (const [path, { content, provenance }] of Object.entries(childFiles)) {
    const { kind, parents } = parseTag(provenance);
    if (!parents.includes(parentName)) continue;
    if (kind === 'merged') { reports.push({ file: path, parent: parentName, kind: 'merged-info' }); continue; }
    // kind === 'from'
    if (!(path in parentTree)) { reports.push({ file: path, parent: parentName, kind: 'missing' }); continue; }
    if (norm(parentTree[path]) !== norm(content)) reports.push({ file: path, parent: parentName, kind: 'changed' });
  }
  const drifted = reports.some((r) => r.kind === 'changed' || r.kind === 'missing');
  return { drifted, reports };
}
