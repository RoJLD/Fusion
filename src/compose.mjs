import { classifyCollisions, resolvePolicy } from './conflict.mjs';
import { tagFrom, tagMerged } from './provenance.mjs';

// Assemble un fichier final à partir d'une liste ordonnée de fragments {name, content}.
// 1 fragment → from:<name> ; >1 → merged:[noms triés], contenus joints par '\n'.
function accumulate(parts) {
  const content = parts.map((p) => p.content).join('\n');
  const names = parts.map((p) => p.name);
  return { content, provenance: names.length > 1 ? tagMerged(names) : tagFrom(names[0]) };
}

export function resolveMerge(sources, policy = { default: 'manual', perPath: {} }) {
  // Regrouper les fragments par chemin, dans l'ordre des sources.
  const byPath = {};
  for (const s of sources) {
    for (const [path, file] of Object.entries(s.files)) {
      (byPath[path] ||= []).push({ name: s.name, content: file.content, append: file.append });
    }
  }
  const collisions = classifyCollisions(sources);

  const files = {};
  const conflicts = [];
  for (const [path, frags] of Object.entries(byPath)) {
    const writers = frags.filter((p) => !p.append);
    const appends = frags.filter((p) => p.append);

    if (!collisions[path]) {
      // Pas de collision (0 ou 1 writer) : le writer éventuel + les appends accumulés.
      // Invariant : byPath[path] contient toujours ≥ 1 fragment, donc parts aussi.
      files[path] = accumulate([...writers, ...appends]);
      continue;
    }

    // Collision : >1 writer pour ce chemin
    const decision = resolvePolicy(path, collisions[path], policy);
    if (decision.action === 'manual') {
      conflicts.push({ path, providers: collisions[path] });
      continue; // non résolu : pas écrit
    }
    if (decision.action === 'append') {
      files[path] = accumulate([...writers, ...appends]);
      continue;
    }
    if (decision.action === 'write') {
      const win = writers.find((w) => w.name === decision.winner);
      files[path] = accumulate([win, ...appends]);
    }
  }
  return { files, conflicts };
}

// Variante chemins-seuls de resolveMerge : memes decisions, sans toucher au contenu.
// Pour le rapport `merge --dry-run`. sources : [{ name, files: { [path]: { append } } }].
export function planMerge(sources, policy = { default: 'manual', perPath: {} }) {
  const byPath = {};
  for (const s of sources) {
    for (const [path, file] of Object.entries(s.files)) {
      (byPath[path] ||= []).push({ name: s.name, append: file.append });
    }
  }
  const collisions = classifyCollisions(sources);
  const clean = [];
  const conflicts = [];
  for (const [path] of Object.entries(byPath)) {
    if (!collisions[path]) { clean.push(path); continue; }
    const decision = resolvePolicy(path, collisions[path], policy);
    if (decision.action === 'manual') conflicts.push({ path, providers: collisions[path] });
    else clean.push(path);
  }
  return { clean: clean.sort(), conflicts };
}
