# Fusion — Phase D Implementation Plan (`fuse ideate`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`).

**Goal:** `fuse ideate <name=path>…` produit un dossier de synergie déterministe (capacités par parent, complémentarité, recouvrements, prompt agent) pour amorcer l'idée du produit enfant.

**Architecture:** Pur (`src/ideate/scan.mjs`, `src/ideate/synergy.mjs`) + thin I/O (`bin/fuse.mjs` sous-commande `ideate`). Zéro-dep, lecture seule des parents. Réf : `docs/specs/2026-06-10-fusion-phase-d-ideation-design.md` (ADR-D1..D4).

**Tech Stack:** Node ESM `.mjs`, Vitest, git. `.gitattributes` impose LF.

**Dépend de :** A+B+C (SHIPPED). Réutilise `readSource` de `bin/fuse.mjs`.

**RÈGLE D'ENCODAGE :** quotes ASCII droites uniquement comme délimiteurs JS. Pour une ligne contenant une apostrophe française (`l'un`), utiliser des **doubles quotes** `"..."`. Les caractères accentués/unicode dans le CONTENU des chaînes sont OK (fichier UTF-8).

---

## File structure (Phase D)
```
src/ideate/scan.mjs       # PUR : scanTree(name, tree) → descripteur
src/ideate/synergy.mjs    # PUR : complementarity / overlap / synergyDossier
bin/fuse.mjs              # + runIdeate (exporté) + cmdIdeate + dispatch main
tests/unit/scan.test.mjs
tests/unit/synergy.test.mjs
tests/e2e/ideate.test.mjs
```

---

## Task D1: `src/ideate/scan.mjs` (scan déterministe, pur)

**Files:** Create `src/ideate/scan.mjs`, Test `tests/unit/scan.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/scan.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { scanTree } from '../../src/ideate/scan.mjs';

describe('scanTree', () => {
  it('détecte node + scripts + tests + ci + purpose', () => {
    const tree = {
      'package.json': '{"scripts":{"test":"vitest","build":"x"}}',
      'src/x.mjs': 'export const a = 1;',
      'tests/x.test.mjs': 'test',
      '.github/workflows/ci.yml': 'on: push',
      'README.md': '# Title\n\nA tool that does X.\n',
    };
    const s = scanTree('A', tree);
    expect(s.stacks).toContain('node');
    expect(s.features).toEqual(expect.arrayContaining(['ci', 'tests']));
    expect(s.commands).toEqual(['npm run test', 'npm run build']);
    expect(s.purpose).toBe('A tool that does X.');
    expect(s.fileCount).toBe(5);
  });
  it('détecte powershell + docs + agents-md', () => {
    const tree = { 'bootstrap.ps1': 'param()', 'docs/x.md': 'd', 'AGENTS.md': '# A\n\nCanonical.' };
    const s = scanTree('B', tree);
    expect(s.stacks).toContain('powershell');
    expect(s.features).toEqual(expect.arrayContaining(['docs', 'agents-md']));
  });
  it('package.json illisible → pas de crash, commands vide', () => {
    const s = scanTree('C', { 'package.json': 'not json' });
    expect(s.stacks).toContain('node');
    expect(s.commands).toEqual([]);
  });
  it('histogramme d’extensions + répertoires de tête', () => {
    const s = scanTree('D', { 'a.txt': '1', 'b.txt': '2', 'sub/c.md': '3', 'root': 'x' });
    expect(s.ext['.txt']).toBe(2);
    expect(s.ext['.md']).toBe(1);
    expect(s.ext['(none)']).toBe(1);
    expect(s.topDirs).toEqual(['(root)', 'sub']);
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `src/ideate/scan.mjs`
```js
// Scan déterministe d'un arbre { [path]: content } → descripteur de capacités.
function firstParagraph(md) {
  for (const line of md.split('\n')) {
    const t = line.trim();
    if (t && !t.startsWith('#')) return t;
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
      commands.push(...Object.keys(scripts).map((k) => `npm run ${k}`));
    } catch { /* package.json illisible : on ignore */ }
  }

  const purpose = firstParagraph(tree['README.md'] || tree['AGENTS.md'] || '');

  return { name, fileCount: paths.length, ext, topDirs, stacks, features, commands, purpose };
}
```

- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(ideate): deterministic capability scan`

---

## Task D2: `src/ideate/synergy.mjs` (complémentarité / overlap / dossier, pur)

**Files:** Create `src/ideate/synergy.mjs`, Test `tests/unit/synergy.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/synergy.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { complementarity, overlap, synergyDossier } from '../../src/ideate/synergy.mjs';

describe('complementarity', () => {
  it('onlyA / onlyB / shared', () => {
    const a = { stacks: ['node'], features: ['ci', 'tests'] };
    const b = { stacks: ['powershell'], features: ['ci', 'docs'] };
    expect(complementarity(a, b)).toEqual({ onlyA: ['node', 'tests'], onlyB: ['docs', 'powershell'], shared: ['ci'] });
  });
});

describe('overlap', () => {
  it('chemins partagés triés', () => {
    expect(overlap({ 'a.txt': 1, 'b.txt': 1 }, { 'b.txt': 1, 'c.txt': 1 })).toEqual(['b.txt']);
  });
});

describe('synergyDossier', () => {
  it('contient parents, complémentarité, recouvrement, prompt', () => {
    const scans = [
      { name: 'A', fileCount: 3, stacks: ['node'], features: ['tests'], commands: ['npm run test'], purpose: 'Outil A.' },
      { name: 'B', fileCount: 2, stacks: ['powershell'], features: ['docs'], commands: [], purpose: 'Outil B.' },
    ];
    const pairs = [{ a: 'A', b: 'B', complementarity: complementarity(scans[0], scans[1]), overlap: ['README.md'] }];
    const md = synergyDossier(scans, pairs);
    expect(md).toContain('# Dossier de synergie');
    expect(md).toContain('### A');
    expect(md).toContain('Outil A.');
    expect(md).toContain('A ⊕ B');
    expect(md).toContain('README.md');
    expect(md).toContain('Prompt agent');
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `src/ideate/synergy.mjs` (NB : lignes du prompt en DOUBLES quotes car apostrophes)
```js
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
```

- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(ideate): synergy (complementarity, overlap, dossier)`

---

## Task D3: commande `fuse ideate` — `bin/fuse.mjs`

**Files:** Modify `bin/fuse.mjs`, Test `tests/e2e/ideate.test.mjs`

- [ ] **Step 1: Failing e2e test** `tests/e2e/ideate.test.mjs`
```js
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSource, runIdeate } from '../../bin/fuse.mjs';

const dirs = [];
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs.length = 0; });
function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-ideate-')); dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, content);
  }
  return dir;
}

describe('runIdeate', () => {
  it('produit un dossier citant parents, stacks et recouvrements', () => {
    const a = makeRepo({ 'package.json': '{"scripts":{"test":"vitest"}}', 'README.md': '# A\n\nOutil node.', 'shared.md': 'x' });
    const b = makeRepo({ 'bootstrap.ps1': 'param()', 'README.md': '# B\n\nOutil PowerShell.', 'shared.md': 'y' });
    const { scans, pairs, markdown } = runIdeate([readSource('A', a), readSource('B', b)]);
    expect(scans.find((s) => s.name === 'A').stacks).toContain('node');
    expect(scans.find((s) => s.name === 'B').stacks).toContain('powershell');
    expect(pairs[0].overlap).toEqual(expect.arrayContaining(['README.md', 'shared.md']));
    expect(markdown).toContain('Outil node.');
    expect(markdown).toContain('Prompt agent');
  });
});
```

- [ ] **Step 2: Run, expect FAIL** (`runIdeate` not exported)
- [ ] **Step 3: Implement** in `bin/fuse.mjs`. Add imports near the others:
```js
import { scanTree } from '../src/ideate/scan.mjs';
import { complementarity, overlap, synergyDossier } from '../src/ideate/synergy.mjs';
```
Add exported runner + helper:
```js
// Convertit une source readSource en arbre { path: content } (ignore le flag append).
function sourceToTree(src) {
  return Object.fromEntries(Object.entries(src.files).map(([p, f]) => [p, f.content]));
}

// Idéation : scanne chaque parent, calcule la synergie par paire, renvoie le dossier markdown.
export function runIdeate(sources) {
  const trees = sources.map((s) => ({ name: s.name, tree: sourceToTree(s) }));
  const scans = trees.map((t) => scanTree(t.name, t.tree));
  const pairs = [];
  for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
      pairs.push({
        a: trees[i].name, b: trees[j].name,
        complementarity: complementarity(scans[i], scans[j]),
        overlap: overlap(trees[i].tree, trees[j].tree),
      });
    }
  }
  return { scans, pairs, markdown: synergyDossier(scans, pairs) };
}
```
Add CLI handler (uses `resolve`, `basename`, `writeFileSync`, `readSource` already in scope):
```js
function cmdIdeate(argv) {
  try {
    const opts = { out: null, pairs: [] };
    for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--out') opts.out = argv[++i]; else opts.pairs.push(a); }
    if (opts.pairs.length < 2) { console.error('usage: fuse ideate <name=path> <name=path> [...] [--out <fichier.md>]'); process.exit(2); }
    const sources = opts.pairs.map((arg) => {
      const eq = arg.indexOf('=');
      const [name, p] = eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [basename(arg), arg];
      return readSource(name, resolve(p));
    });
    const { markdown } = runIdeate(sources);
    if (opts.out) { writeFileSync(resolve(opts.out), markdown + '\n'); console.log(`Dossier de synergie écrit : ${resolve(opts.out)}`); }
    else console.log(markdown);
    process.exit(0);
  } catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
}
```
Extend `main` to dispatch `ideate` and update the usage line:
```js
  if (cmd === 'ideate') return cmdIdeate(rest);
```
and the final usage string becomes: `usage: fuse <ideate|merge|watch|drift|bump> ...`

- [ ] **Step 4: Run, expect PASS** `npx vitest run tests/e2e/ideate.test.mjs`
- [ ] **Step 5: Full suite** `npm test` (all green)
- [ ] **Step 6: Manual smoke** `node bin/fuse.mjs ideate rt=../repo-template fc=../fork-cohabitation` — confirm a dossier prints citing both parents' stacks (powershell vs node) + overlaps (README.md, LICENSE, AGENTS.md…). Read-only; writes nothing.
- [ ] **Step 7: Commit** `feat(fuse): ideate command (deterministic synergy dossier)`

---

## Task D4: docs + clôture

**Files:** Modify `CHANGELOG.md`, `docs/roadmap.md`, `AGENTS.md`

- [ ] **Step 1:** `CHANGELOG.md` `[Unreleased] > Added` append:
```markdown
- Idéation : `fuse ideate <name=path>… [--out <f>]` — dossier de synergie déterministe (capacités par parent, complémentarité, recouvrements, prompt agent). Lecture seule.
```
- [ ] **Step 2:** `docs/roadmap.md` — `D` → `SHIPPED` :
```
  D    Idéation (fuse ideate)               SHIPPED    A,B         ~1-2j
```
- [ ] **Step 3:** `AGENTS.md` — sous File layout ajouter `- `src/ideate/` — idéation : scan déterministe + synergie (complémentarité/recouvrement)`; sous Common commands ajouter `- `node bin/fuse.mjs ideate <name=path>… [--out <f>]` — dossier de synergie`.
- [ ] **Step 4:** `npm test` (green)
- [ ] **Step 5: Commit** `docs: mark Phase D shipped (fuse ideate)`

---

## Self-review (rempli pendant la rédaction)
**Couverture spec :** ADR-D1 (déterministe + prompt, pas de LLM) → synergyDossier prompt section ✓ · ADR-D2 (scan pur sur arbre) → D1 ✓ · ADR-D3 (complémentarité+overlap par paire) → D2 + runIdeate pairs ✓ · ADR-D4 (lecture seule, markdown) → cmdIdeate (writeFile sur --out uniquement, ne touche pas les parents) ✓. DoD : scan/synergy/ideate/dossier/tests/docs tous mappés.
**Placeholders :** aucun. **Encodage :** lignes à apostrophe en doubles quotes (évite le bug de delimiter).
**Cohérence des types :** `scan = {name,fileCount,ext,topDirs,stacks,features,commands,purpose}` ; `complementarity → {onlyA,onlyB,shared}` ; `pairs=[{a,b,complementarity,overlap}]` ; `runIdeate → {scans,pairs,markdown}`. `sourceToTree` adapte readSource (`{files:{p:{content,append}}}`) → `{p:content}` attendu par scan/overlap.
