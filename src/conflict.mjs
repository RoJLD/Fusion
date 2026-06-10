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
  const perPathRule = policy.perPath && policy.perPath[path];
  const rule = perPathRule || policy.default || 'manual';
  if (rule === 'manual') return { action: 'manual', winner: null };
  if (rule === 'append') return { action: 'append', winner: null };
  if (rule.startsWith('prefer:')) {
    const winner = rule.slice('prefer:'.length);
    if (!providers.includes(winner)) {
      // perPath explicite non applicable = erreur de config -> on leve.
      if (perPathRule) throw new Error(`politique prefer:${winner} mais ${winner} ne fournit pas ${path}`);
      // defaut global non applicable a ce chemin -> on laisse en conflit (manuel).
      return { action: 'manual', winner: null };
    }
    return { action: 'write', winner };
  }
  throw new Error(`politique inconnue pour ${path} : ${rule}`);
}
