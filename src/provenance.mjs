export const FUSION = 'fusion';

export function tagFrom(name) {
  return `from:${name}`;
}

export function tagMerged(names) {
  return `merged:[${[...names].sort().join(',')}]`;
}

export function parseTag(tag) {
  if (tag === FUSION) return { kind: 'fusion', parents: [] };
  if (tag.startsWith('from:')) return { kind: 'from', parents: [tag.slice('from:'.length)] };
  const m = /^merged:\[(.*)\]$/.exec(tag);
  if (m) return { kind: 'merged', parents: m[1] ? m[1].split(',') : [] };
  throw new Error(`tag de provenance invalide : ${tag}`);
}

export function filesTouchingParent(provenance, parentName) {
  return Object.entries(provenance)
    .filter(([, tag]) => parseTag(tag).parents.includes(parentName))
    .map(([path]) => path)
    .sort();
}
