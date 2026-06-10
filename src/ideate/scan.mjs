// Scan deterministe d'un arbre { [path]: content } => descripteur de capacites.
function firstParagraph(md) {
  for (const line of md.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('#')) continue;                  // titre
    if (t.startsWith('<')) continue;                  // HTML (ex. <div align="center">)
    if (t.startsWith('![') || t.startsWith('[![')) continue; // badge / image
    if (/^\[[^\]]*\]\([^)]*\)$/.test(t)) continue;    // ligne-lien seule
    // Doit ressembler à de la prose : >= 2 mots alphabétiques (saute ASCII-art, séparateurs).
    if ((t.match(/[A-Za-zÀ-ÿ]{2,}/g) || []).length < 2) continue;
    return t;
  }
  return '';
}

export function scanTree(name, tree) {
  const paths = Object.keys(tree);
  const has = (p) => Object.prototype.hasOwnProperty.call(tree, p);

  const ext = {};
  for (const p of paths) {
    const base = p.slice(p.lastIndexOf('/') + 1);
    const e = base.includes('.') ? base.slice(base.lastIndexOf('.')) : '(none)';
    ext[e] = (ext[e] || 0) + 1;
  }
  const topDirs = [...new Set(paths.map((p) => (p.includes('/') ? p.slice(0, p.indexOf('/')) : '(root)')))].sort();

  const stacks = [];
  if (has('package.json')) stacks.push('node');
  if (has('pyproject.toml') || has('setup.py')) stacks.push('python');
  if (has('Cargo.toml')) stacks.push('rust');
  if (has('go.mod')) stacks.push('go');
  if (paths.some((p) => p.endsWith('.ps1'))) stacks.push('powershell');

  const features = [];
  if (has('Dockerfile') || paths.some((p) => p.endsWith('docker-compose.yml'))) features.push('containerized');
  if (paths.some((p) => p.startsWith('.github/workflows/'))) features.push('ci');
  if (paths.some((p) => p.startsWith('tests/') || p.startsWith('test/') || p.includes('.test.'))) features.push('tests');
  if (paths.some((p) => p.startsWith('docs/'))) features.push('docs');
  if (has('AGENTS.md')) features.push('agents-md');

  const commands = [];
  if (has('package.json')) {
    try {
      const scripts = JSON.parse(tree['package.json']).scripts || {};
      commands.push(...Object.keys(scripts).map((k) => 'npm run ' + k));
    } catch { /* package.json illisible : on ignore */ }
  }

  const purpose = firstParagraph(tree['README.md'] || tree['AGENTS.md'] || '');

  return { name, fileCount: paths.length, ext, topDirs, stacks, features, commands, purpose };
}
