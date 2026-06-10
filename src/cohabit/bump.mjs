import { parseTag } from '../provenance.mjs';

// prevProvenance : { [path]: tag } (de fusion.json avant bump)
// mergeResult : { files:{[path]:{content,provenance}}, conflicts:[{path,providers}] }
// Renvoie [{ file, parent, status:'clean'|'conflict'|'fail' }] pour les fichiers impliquant parentName.
export function bumpReport(prevProvenance, mergeResult, parentName) {
  const results = [];
  const seen = new Set();
  for (const c of mergeResult.conflicts) {
    if (c.providers.includes(parentName)) { results.push({ file: c.path, parent: parentName, status: 'conflict' }); seen.add(c.path); }
  }
  for (const [path, { provenance }] of Object.entries(mergeResult.files)) {
    if (seen.has(path)) continue;
    if (parseTag(provenance).parents.includes(parentName)) { results.push({ file: path, parent: parentName, status: 'clean' }); seen.add(path); }
  }
  for (const [path, tag] of Object.entries(prevProvenance)) {
    if (seen.has(path)) continue;
    if (!parseTag(tag).parents.includes(parentName)) continue;
    const present = (path in mergeResult.files) || mergeResult.conflicts.some((c) => c.path === path);
    if (!present) results.push({ file: path, parent: parentName, status: 'fail' });
  }
  return results;
}

// Adapté de fork-cohabitation/src/bump.mjs (champ `parent` au lieu de `layer`).
export function formatBumpReport(target, results) {
  const by = (s) => results.filter((r) => r.status === s);
  const clean = by('clean');
  const conflict = by('conflict');
  const fail = by('fail');
  const lines = [];
  lines.push(`# Bump dry-run report — cible \`${target}\``);
  lines.push('');
  lines.push(`- clean: ${clean.length}`);
  lines.push(`- conflict: ${conflict.length}`);
  lines.push(`- fail: ${fail.length}`);
  lines.push('');
  if (conflict.length === 0 && fail.length === 0) {
    lines.push('**Bump trivial — aucun conflit détecté.**');
  } else {
    lines.push('## Fichiers à reprendre à la main');
    for (const r of [...conflict, ...fail]) lines.push(`- [${r.status}] (${r.parent}) ${r.file}`);
  }
  lines.push('');
  lines.push('## Détail');
  for (const r of results) lines.push(`- [${r.status}] (${r.parent}) ${r.file}`);
  return lines.join('\n');
}
