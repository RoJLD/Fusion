// Dogfood : exécute le pipeline ideate -> merge (dry-run) sur un couple de parents.
// NB : ne régénère PAS Fusion (le code de Fusion est neuf, pas un merge). C'est une
// démonstration du pipeline sur de vrais repos, pas un oracle de reconstructibilité.
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSource, runIdeate, runMerge } from '../bin/fuse.mjs';

// specs : [{ name, path }] → { dossier, merge:{ clean, conflicts } }
export function runDogfood(specs) {
  const sources = specs.map((s) => readSource(s.name, s.path));
  const { markdown } = runIdeate(sources);
  const { files, conflicts } = runMerge({ sources, policy: { default: 'manual', perPath: {} }, dest: null, dryRun: true });
  return { dossier: markdown, merge: { clean: Object.keys(files).length, conflicts: conflicts.map((c) => c.path) } };
}

function parseSpec(arg) {
  const eq = arg.indexOf('=');
  return eq >= 0 ? { name: arg.slice(0, eq), path: resolve(arg.slice(eq + 1)) } : { name: basename(arg), path: resolve(arg) };
}

function main(argv) {
  const specs = (argv.length ? argv : ['repo-template=../repo-template', 'fork-cohabitation=../fork-cohabitation']).map(parseSpec);
  const { dossier, merge } = runDogfood(specs);
  console.log(dossier);
  console.log(`\n--- merge dry-run : ${merge.clean} clean, ${merge.conflicts.length} conflit(s) ---`);
  for (const c of merge.conflicts) console.log(`conflict ${c}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
