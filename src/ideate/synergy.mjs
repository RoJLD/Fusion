export function complementarity(scanA, scanB) {
  const setA = new Set([...scanA.stacks, ...scanA.features]);
  const setB = new Set([...scanB.stacks, ...scanB.features]);
  return {
    onlyA: [...setA].filter((x) => !setB.has(x)).sort(),
    onlyB: [...setB].filter((x) => !setA.has(x)).sort(),
    shared: [...setA].filter((x) => setB.has(x)).sort(),
  };
}

export function overlap(treeA, treeB) {
  const a = new Set(Object.keys(treeA));
  return Object.keys(treeB).filter((p) => a.has(p)).sort();
}

// pairs : [{ a, b, complementarity, overlap }]
export function synergyDossier(scans, pairs) {
  const L = [];
  L.push('# Dossier de synergie');
  L.push('');
  L.push('## Parents');
  for (const s of scans) {
    L.push(`### ${s.name}`);
    L.push(`- Fichiers : ${s.fileCount}`);
    L.push(`- Stacks : ${s.stacks.join(', ') || '(aucune détectée)'}`);
    L.push(`- Features : ${s.features.join(', ') || '(aucune)'}`);
    if (s.commands.length) L.push(`- Commandes : ${s.commands.join(', ')}`);
    if (s.purpose) L.push(`- But : ${s.purpose}`);
    L.push('');
  }
  L.push('## Complémentarité (par paire)');
  for (const p of pairs) {
    L.push(`### ${p.a} ⊕ ${p.b}`);
    L.push(`- Seulement ${p.a} : ${p.complementarity.onlyA.join(', ') || '—'}`);
    L.push(`- Seulement ${p.b} : ${p.complementarity.onlyB.join(', ') || '—'}`);
    L.push(`- Commun : ${p.complementarity.shared.join(', ') || '—'}`);
    L.push(`- Recouvrement (${p.overlap.length} chemins partagés = candidats fusion / risques conflit) : ${p.overlap.slice(0, 20).join(', ') || '—'}`);
    L.push('');
  }
  L.push('## Prompt agent (à coller pour générer 2-3 thèses de produit enfant)');
  L.push('');
  L.push("> À partir du dossier ci-dessus, propose 2-3 idées de produit enfant qui");
  L.push("> exploitent la complémentarité des parents (ce que l'un apporte et pas l'autre)");
  L.push("> tout en gérant les recouvrements. Pour chaque idée : une thèse en une ligne,");
  L.push("> la valeur ajoutée vs la simple somme, et le risque principal. Classe-les.");
  return L.join('\n');
}
