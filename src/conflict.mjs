export function classifyCollisions(sources) {
  const writers = {};
  for (const s of sources) {
    for (const [path, file] of Object.entries(s.files)) {
      if (file.append) continue; // les .append s'accumulent, ne collisionnent pas
      (writers[path] ||= []).push(s.name);
    }
  }
  const collisions = {};
  for (const [path, names] of Object.entries(writers)) {
    if (names.length > 1) collisions[path] = names;
  }
  return collisions;
}

export function resolvePolicy(path, providers, policy) {
  const rule = (policy.perPath && policy.perPath[path]) || policy.default || 'manual';
  if (rule === 'manual') return { action: 'manual', winner: null };
  if (rule === 'append') return { action: 'append', winner: null };
  if (rule.startsWith('prefer:')) {
    const winner = rule.slice('prefer:'.length);
    if (!providers.includes(winner)) {
      throw new Error(`politique prefer:${winner} mais ${winner} ne fournit pas ${path}`);
    }
    return { action: 'write', winner };
  }
  throw new Error(`politique inconnue pour ${path} : ${rule}`);
}
