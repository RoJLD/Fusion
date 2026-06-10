# Fusion — Phase C Implementation Plan (cohabitation multi-upstream)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Donner à l'enfant fusionné la cohabitation multi-upstream : `fuse watch/drift/bump` par-parent + capture fiable des pins au `merge`, en réutilisant `resolveMerge` et les fonctions pures de fork-cohabitation.

**Architecture:** Modules sous `src/cohabit/` séparant le pur (semver, cadence, drift-core, bump-core) de l'I/O git (`parent-ref.mjs`). Le « registre » des upstreams EST `fusion.json`. Réfs spec : `docs/specs/2026-06-09-fusion-phase-c-cohabitation-design.md` (ADR-C1..C5).

**Tech Stack:** Node ESM `.mjs`, Vitest, git. Zéro dépendance runtime. `.gitattributes` impose déjà LF (ne pas régresser).

**Dépend de :** Phase A+B (SHIPPED) — `src/compose.mjs` (`resolveMerge`), `src/manifest.mjs` (`loadManifest`/`writeManifest`), `src/provenance.mjs` (`parseTag`), `bin/fuse.mjs`.

**Réutilisation fork-cohabitation :** copier les fns pures de `../fork-cohabitation/src/release-watch.mjs` et la logique cadence de `../fork-cohabitation/src/registry.mjs` ; `formatBumpReport` adapté de `../fork-cohabitation/src/bump.mjs`. Le mécanisme git-apply n'est PAS repris.

---

## File structure (Phase C)

```
src/cohabit/
├── release-watch.mjs   # PUR : parseStableTags / cmpSemver / isSemver / compareToLatest
├── cadence.mjs         # PUR : cadenceDays / isDue / dueParents
├── parent-ref.mjs      # I/O git : cloneRef / cleanupRef / readTree / readParentAtRef / remoteTags
├── drift.mjs           # PUR core : driftReport(childFiles, parent, parentTree)
└── bump.mjs            # PUR core : bumpReport(...) + formatBumpReport(...)
bin/fuse.mjs            # + capture pins au merge (--url/--pin) + sous-commandes watch/drift/bump
tests/
├── helpers/git-fixture.mjs       # helper : crée des dépôts git locaux temporaires + tags
├── unit/release-watch.test.mjs
├── unit/cadence.test.mjs
├── unit/drift.test.mjs
├── unit/bump-cohabit.test.mjs
└── e2e/cohabit.test.mjs          # intégration git : merge→pins, watch, drift, bump, round-trip
```

---

## Task 1: `src/cohabit/release-watch.mjs` (vendorisé, pur)

**Files:** Create `src/cohabit/release-watch.mjs`, Test `tests/unit/release-watch.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/release-watch.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { parseStableTags, cmpSemver, isSemver, compareToLatest } from '../../src/cohabit/release-watch.mjs';

describe('parseStableTags', () => {
  it('extrait les tags vX.Y.Z', () => {
    const out = 'abc\trefs/tags/v1.0.0\ndef\trefs/tags/v1.2.0\nghi\trefs/tags/v1.2.0^{}\n';
    expect(parseStableTags(out)).toEqual(['v1.0.0', 'v1.2.0']);
  });
});

describe('cmpSemver', () => {
  it('ordonne', () => {
    expect(cmpSemver('v1.0.0', 'v1.2.0')).toBeLessThan(0);
    expect(cmpSemver('v2.0.0', 'v1.9.9')).toBeGreaterThan(0);
    expect(cmpSemver('v1.0.0', 'v1.0.0')).toBe(0);
  });
});

describe('isSemver', () => {
  it('vrai pour vX.Y.Z et X.Y.Z, faux pour un SHA', () => {
    expect(isSemver('v1.2.3')).toBe(true);
    expect(isSemver('1.2.3')).toBe(true);
    expect(isSemver('a1b2c3d')).toBe(false);
  });
});

describe('compareToLatest', () => {
  it('détecte une release plus récente', () => {
    const r = compareToLatest('v1.0.0', ['v1.0.0', 'v1.1.0', 'v1.2.0']);
    expect(r.latest).toBe('v1.2.0');
    expect(r.newer).toEqual(['v1.1.0', 'v1.2.0']);
    expect(r.upToDate).toBe(false);
    expect(r.comparable).toBe(true);
  });
  it('à jour si rien de plus récent', () => {
    expect(compareToLatest('v1.2.0', ['v1.0.0', 'v1.2.0']).upToDate).toBe(true);
  });
  it('pin non-semver (SHA) → comparable false', () => {
    const r = compareToLatest('a1b2c3d', ['v1.0.0']);
    expect(r.comparable).toBe(false);
    expect(r.upToDate).toBe(null);
  });
});
```

- [ ] **Step 2: Run, expect FAIL** `npx vitest run tests/unit/release-watch.test.mjs`

- [ ] **Step 3: Implement** `src/cohabit/release-watch.mjs`
```js
// Vendorisé de fork-cohabitation/src/release-watch.mjs (fns pures) + isSemver/comparable
// pour gérer les pins non-semver (SHA) capturés au merge.

export function parseStableTags(lsRemoteOutput) {
  return [...lsRemoteOutput.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
}

export function cmpSemver(a, b) {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function isSemver(s) {
  return /^v?\d+\.\d+\.\d+$/.test(s);
}

// Renvoie { pinned, latest, newer, upToDate, comparable }.
// Si le pin n'est pas un semver (ex. SHA), comparable=false et upToDate=null.
export function compareToLatest(pinned, tags) {
  if (!isSemver(pinned)) {
    return { pinned, latest: null, newer: [], upToDate: null, comparable: false };
  }
  const pin = pinned.startsWith('v') ? pinned : `v${pinned}`;
  const stable = tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).slice().sort(cmpSemver);
  const latest = stable.length ? stable[stable.length - 1] : null;
  const newer = stable.filter((t) => cmpSemver(t, pin) > 0);
  return { pinned: pin, latest, newer, upToDate: latest !== null && newer.length === 0, comparable: true };
}
```

- [ ] **Step 4: Run, expect PASS** `npx vitest run tests/unit/release-watch.test.mjs`
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat(cohabit): vendored semver/release-watch pure functions"` (+ Co-Authored-By trailer)

---

## Task 2: `src/cohabit/cadence.mjs` (pur, adapté de registry.mjs)

**Files:** Create `src/cohabit/cadence.mjs`, Test `tests/unit/cadence.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/cadence.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { cadenceDays, isDue, dueParents } from '../../src/cohabit/cadence.mjs';

const DAY = 86400000;

describe('cadenceDays', () => {
  it('mappe les cadences connues, null sinon', () => {
    expect(cadenceDays('daily')).toBe(1);
    expect(cadenceDays('weekly')).toBe(7);
    expect(cadenceDays('monthly')).toBe(30);
    expect(cadenceDays('bogus')).toBe(null);
  });
});

describe('isDue', () => {
  const now = 1_000_000_000_000;
  it('dû si jamais surveillé', () => {
    expect(isDue({ cadence: 'weekly' }, now)).toBe(true);
  });
  it('pas dû si surveillé récemment', () => {
    expect(isDue({ cadence: 'weekly', lastWatch: new Date(now - 2 * DAY).toISOString() }, now)).toBe(false);
  });
  it('dû si la cadence est dépassée', () => {
    expect(isDue({ cadence: 'weekly', lastWatch: new Date(now - 8 * DAY).toISOString() }, now)).toBe(true);
  });
  it('cadence inconnue → toujours dû (conservateur)', () => {
    expect(isDue({ cadence: 'bogus', lastWatch: new Date(now).toISOString() }, now)).toBe(true);
  });
});

describe('dueParents', () => {
  it('filtre les parents dûs', () => {
    const now = 1_000_000_000_000;
    const parents = [
      { name: 'A', cadence: 'weekly', lastWatch: new Date(now - 2 * DAY).toISOString() },
      { name: 'B', cadence: 'weekly' },
    ];
    expect(dueParents(parents, now).map((p) => p.name)).toEqual(['B']);
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `src/cohabit/cadence.mjs`
```js
// Adapté de fork-cohabitation/src/registry.mjs : la cadence/échéance s'applique
// aux parents de fusion.json (ADR-C5), pas à un repos.json séparé.

const CADENCE_DAYS = { daily: 1, weekly: 7, monthly: 30 };

export function cadenceDays(cadence) {
  return Object.prototype.hasOwnProperty.call(CADENCE_DAYS, cadence) ? CADENCE_DAYS[cadence] : null;
}

export function isDue(parent, nowMs) {
  if (!parent.lastWatch) return true;
  const days = cadenceDays(parent.cadence);
  if (days === null) return true; // cadence inconnue → toujours dû (conservateur)
  const last = Date.parse(parent.lastWatch);
  if (Number.isNaN(last)) return true;
  return nowMs - last >= days * 86400000;
}

export function dueParents(parents, nowMs) {
  return parents.filter((p) => isDue(p, nowMs));
}
```

- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(cohabit): per-parent cadence/due logic`

---

## Task 3: `src/cohabit/parent-ref.mjs` + git fixture helper (I/O)

**Files:** Create `src/cohabit/parent-ref.mjs`, `tests/helpers/git-fixture.mjs`, Test `tests/e2e/parent-ref.test.mjs`

- [ ] **Step 1: Create the fixture helper** `tests/helpers/git-fixture.mjs`
```js
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });

// Crée un dépôt git local avec un commit initial. files = { relpath: content }.
export function makeGitRepo(files, { tag } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-fix-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'fixture@example.com');
  git(dir, 'config', 'user.name', 'Fixture');
  writeTree(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  if (tag) git(dir, 'tag', tag);
  return dir;
}

// Ajoute un commit (modif/ajout de fichiers) + un tag optionnel. Renvoie le dir.
export function commitMore(dir, files, { tag } = {}) {
  writeTree(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'more');
  if (tag) git(dir, 'tag', tag);
  return dir;
}

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

export function cleanupRepo(dir) { rmSync(dir, { recursive: true, force: true }); }
```

- [ ] **Step 2: Failing test** `tests/e2e/parent-ref.test.mjs`
```js
import { describe, it, expect, afterEach } from 'vitest';
import { makeGitRepo, commitMore, cleanupRepo } from '../helpers/git-fixture.mjs';
import { readParentAtRef, remoteTags } from '../../src/cohabit/parent-ref.mjs';

const repos = [];
afterEach(() => { repos.forEach(cleanupRepo); repos.length = 0; });

describe('parent-ref', () => {
  it('readParentAtRef lit l’arbre d’un tag donné', () => {
    const up = makeGitRepo({ 'a.txt': 'v1', 'sub/b.txt': 'B' }, { tag: 'v1.0.0' });
    commitMore(up, { 'a.txt': 'v2' }, { tag: 'v2.0.0' });
    repos.push(up);
    const treeV1 = readParentAtRef(up, 'v1.0.0');
    expect(treeV1['a.txt']).toBe('v1');
    expect(treeV1['sub/b.txt']).toBe('B');
    expect(treeV1['.git/HEAD']).toBeUndefined();
    const treeV2 = readParentAtRef(up, 'v2.0.0');
    expect(treeV2['a.txt']).toBe('v2');
  });

  it('remoteTags liste les tags du dépôt', () => {
    const up = makeGitRepo({ 'a.txt': 'x' }, { tag: 'v1.0.0' });
    commitMore(up, { 'a.txt': 'y' }, { tag: 'v1.1.0' });
    repos.push(up);
    const tags = remoteTags(up);
    expect(tags).toContain('v1.0.0');
    expect(tags).toContain('v1.1.0');
  });
});
```

- [ ] **Step 3: Run, expect FAIL**
- [ ] **Step 4: Implement** `src/cohabit/parent-ref.mjs`
```js
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

// Clone upstreamUrl @ ref (tag/branche via --branch ; fallback SHA via clone+checkout) en tmp.
export function cloneRef(upstreamUrl, ref) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', '--branch', ref, upstreamUrl, dir], { stdio: 'pipe' });
  } catch {
    rmSync(dir, { recursive: true, force: true });
    const dir2 = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
    execFileSync('git', ['clone', upstreamUrl, dir2], { stdio: 'pipe' });
    execFileSync('git', ['-C', dir2, 'checkout', ref], { stdio: 'pipe' });
    return dir2;
  }
  return dir;
}

export function cleanupRef(dir) { rmSync(dir, { recursive: true, force: true }); }

// Lit l'arbre texte d'un répertoire en { [relpath POSIX]: content }, en sautant .git.
export function readTree(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      if (e === '.git') continue;
      const full = join(d, e);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(dir, full).split(sep).join('/')] = readFileSync(full, 'utf8');
    }
  };
  walk(dir);
  return out;
}

// Pratique : clone + lit + nettoie.
export function readParentAtRef(upstreamUrl, ref) {
  const dir = cloneRef(upstreamUrl, ref);
  try { return readTree(dir); } finally { cleanupRef(dir); }
}

// Liste les tags stables vX.Y.Z d'un dépôt distant (ou local).
export function remoteTags(upstreamUrl) {
  const out = execFileSync('git', ['ls-remote', '--tags', upstreamUrl], { encoding: 'utf8' });
  return [...out.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
}
```

- [ ] **Step 5: Run, expect PASS** `npx vitest run tests/e2e/parent-ref.test.mjs`
- [ ] **Step 6: Commit** `feat(cohabit): parent-ref (clone upstream@ref, read tree, remote tags) + git fixture helper`

---

## Task 4: `src/cohabit/drift.mjs` (pur core)

**Files:** Create `src/cohabit/drift.mjs`, Test `tests/unit/drift.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/drift.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { driftReport } from '../../src/cohabit/drift.mjs';

// childFiles : { [path]: { content, provenance } } ; parentTree : { [path]: content }
describe('driftReport', () => {
  it('aucune dérive si from:P correspond à P@pin', () => {
    const child = { 'a.txt': { content: 'A', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A' });
    expect(r.drifted).toBe(false);
    expect(r.reports).toEqual([]);
  });
  it('dérive "changed" si le contenu enfant diffère de P@pin', () => {
    const child = { 'a.txt': { content: 'A-édité', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A' });
    expect(r.drifted).toBe(true);
    expect(r.reports).toEqual([{ file: 'a.txt', parent: 'P', kind: 'changed' }]);
  });
  it('dérive "missing" si le fichier from:P a disparu de P@pin', () => {
    const child = { 'a.txt': { content: 'A', provenance: 'from:P' } };
    const r = driftReport(child, 'P', {});
    expect(r.reports).toEqual([{ file: 'a.txt', parent: 'P', kind: 'missing' }]);
    expect(r.drifted).toBe(true);
  });
  it('merged: → info, non bloquant', () => {
    const child = { 'm.txt': { content: 'A\nB', provenance: 'merged:[P,Q]' } };
    const r = driftReport(child, 'P', { 'm.txt': 'A' });
    expect(r.reports).toEqual([{ file: 'm.txt', parent: 'P', kind: 'merged-info' }]);
    expect(r.drifted).toBe(false);
  });
  it('ignore les fichiers ne concernant pas P', () => {
    const child = { 'x.txt': { content: 'X', provenance: 'from:Q' }, 'n.txt': { content: 'N', provenance: 'fusion' } };
    expect(driftReport(child, 'P', {}).reports).toEqual([]);
  });
  it('normalise les fins de ligne (CRLF vs LF) — pas de fausse dérive', () => {
    const child = { 'a.txt': { content: 'A\nB', provenance: 'from:P' } };
    const r = driftReport(child, 'P', { 'a.txt': 'A\r\nB' });
    expect(r.drifted).toBe(false);
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `src/cohabit/drift.mjs`
```js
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
```

- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(cohabit): provenance-aware drift core`

---

## Task 5: `src/cohabit/bump.mjs` (pur core + report)

**Files:** Create `src/cohabit/bump.mjs`, Test `tests/unit/bump-cohabit.test.mjs`

- [ ] **Step 1: Failing test** `tests/unit/bump-cohabit.test.mjs`
```js
import { describe, it, expect } from 'vitest';
import { bumpReport, formatBumpReport } from '../../src/cohabit/bump.mjs';

// mergeResult : { files:{[path]:{content,provenance}}, conflicts:[{path,providers}] }
describe('bumpReport', () => {
  it('clean : fichiers du nouveau merge impliquant P', () => {
    const prev = { 'a.txt': 'from:P' };
    const result = { files: { 'a.txt': { content: 'A2', provenance: 'from:P' } }, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'a.txt', parent: 'P', status: 'clean' }]);
  });
  it('conflict : collision impliquant P', () => {
    const prev = { 'r.txt': 'merged:[P,Q]' };
    const result = { files: {}, conflicts: [{ path: 'r.txt', providers: ['P', 'Q'] }] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'r.txt', parent: 'P', status: 'conflict' }]);
  });
  it('fail : fichier qui venait de P mais a disparu du nouveau merge', () => {
    const prev = { 'gone.txt': 'from:P' };
    const result = { files: {}, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([{ file: 'gone.txt', parent: 'P', status: 'fail' }]);
  });
  it('ignore ce qui ne concerne pas P', () => {
    const prev = { 'x.txt': 'from:Q' };
    const result = { files: { 'x.txt': { content: 'X', provenance: 'from:Q' } }, conflicts: [] };
    expect(bumpReport(prev, result, 'P')).toEqual([]);
  });
});

describe('formatBumpReport', () => {
  it('résume clean/conflict/fail', () => {
    const md = formatBumpReport('v2.0.0', [
      { file: 'a', parent: 'P', status: 'clean' },
      { file: 'b', parent: 'P', status: 'conflict' },
    ]);
    expect(md).toContain('v2.0.0');
    expect(md).toContain('clean: 1');
    expect(md).toContain('conflict: 1');
    expect(md).toContain('b');
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `src/cohabit/bump.mjs`
```js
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
```

- [ ] **Step 4: Run, expect PASS**
- [ ] **Step 5: Commit** `feat(cohabit): bump dry-run report core (re-merge based)`

---

## Task 6: capture des pins au `merge` (ADR-C1) — `bin/fuse.mjs`

**Files:** Modify `bin/fuse.mjs`, Test add to `tests/e2e/cohabit.test.mjs`

- [ ] **Step 1: Failing test** — create `tests/e2e/cohabit.test.mjs` with the round-trip case
```js
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeGitRepo, cleanupRepo } from '../helpers/git-fixture.mjs';
import { deriveParentMeta, runMerge, readSource } from '../../bin/fuse.mjs';
import { loadManifest } from '../../src/manifest.mjs';

const tmps = [];
afterEach(() => { tmps.forEach((d) => rmSync(d, { recursive: true, force: true })); tmps.length = 0; });

describe('deriveParentMeta', () => {
  it('dérive le pin (tag) depuis le dépôt local du parent', () => {
    const repo = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(repo);
    const meta = deriveParentMeta(repo, {});
    expect(meta.pin).toBe('v1.0.0');
    // upstreamUrl peut être '' si pas de remote origin — acceptable
    expect(typeof meta.upstreamUrl).toBe('string');
  });
  it('surcharge --url/--pin prioritaire', () => {
    const repo = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(repo);
    const meta = deriveParentMeta(repo, { upstreamUrl: 'https://x/y.git', pin: 'v9.9.9' });
    expect(meta).toEqual({ upstreamUrl: 'https://x/y.git', pin: 'v9.9.9' });
  });
});

describe('round-trip merge → loadManifest', () => {
  it('fusion.json produit est re-chargeable (pins non vides)', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v2.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: { A: deriveParentMeta(a, {}), B: deriveParentMeta(b, {}) },
    });
    const m = loadManifest(out); // ne doit PAS lever
    expect(m.parents.find((p) => p.name === 'A').pin).toBe('v1.0.0');
  });
});
```
Note: the merged child includes the parents' `.git`? No — `readSource` skips `.git`. But `makeGitRepo` repos contain `.git`; `readSource` walk skips `.git`. Good. However note `a.txt` from A and `b.txt` from B → no collision → loadManifest requires non-empty upstreamUrl. `deriveParentMeta` upstreamUrl may be '' (no origin on fixture). loadManifest would then REJECT empty upstreamUrl. To make round-trip pass, the fixture must have a remote OR we accept SHA/empty. **Adjust:** `makeGitRepo` should add a fake `origin` remote so upstreamUrl is non-empty. Add to the helper in Step 1 of Task 3? It's already created. Instead, in this test, pass explicit `--url` override via deriveParentMeta(a, { upstreamUrl: 'file://'+a }). Simplify the round-trip test to provide upstreamUrl overrides:
Replace the round-trip `parentsMeta` with:
```js
      parentsMeta: { A: deriveParentMeta(a, { upstreamUrl: `file://${a}` }), B: deriveParentMeta(b, { upstreamUrl: `file://${b}` }) },
```
(keep pin auto-derived). This guarantees non-empty upstreamUrl for loadManifest.

- [ ] **Step 2: Run, expect FAIL** (`deriveParentMeta` not exported yet)
- [ ] **Step 3: Implement** — add to `bin/fuse.mjs` (near the top imports add `execFileSync`):
```js
import { execFileSync } from 'node:child_process';
```
Add the exported function:
```js
// Dérive { upstreamUrl, pin } d'un parent depuis son dépôt git local (ADR-C1).
// Surcharges prioritaires via `overrides` (--url/--pin). pin = dernier tag, sinon SHA court.
export function deriveParentMeta(dir, overrides = {}) {
  const tryGit = (args, fallback = '') => {
    try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim(); }
    catch { return fallback; }
  };
  const upstreamUrl = overrides.upstreamUrl ?? tryGit(['remote', 'get-url', 'origin'], '');
  const pin = overrides.pin ?? (tryGit(['describe', '--tags', '--abbrev=0'], '') || tryGit(['rev-parse', '--short', 'HEAD'], 'HEAD'));
  return { upstreamUrl, pin };
}
```
Then wire CLI parsing: extend `parseArgs` to collect `--url name=value` and `--pin name=value` into `opts.urls` / `opts.pins` maps, and in `cmdMerge` build `parentsMeta` via `deriveParentMeta(resolve(path), { upstreamUrl: opts.urls[name], pin: opts.pins[name] })` for each source, then pass to `runMerge`. Exact edits:

In `parseArgs`, initialise `urls: {}, pins: {}` in `opts`, and add branches:
```js
    else if (a === '--url' || a === '--pin') {
      const val = argv[++i];
      if (val === undefined) throw new Error(`${a} attend un argument name=value`);
      const eq = val.indexOf('=');
      if (eq < 0) throw new Error(`${a} attend name=value`);
      (a === '--url' ? opts.urls : opts.pins)[val.slice(0, eq)] = val.slice(eq + 1);
    }
```
In `cmdMerge`, when building sources, also derive meta. Replace the `sources` map + policy block so that for non-dry-run it computes `parentsMeta`:
```js
  const parsed = opts.pairs.map((arg) => {
    const eq = arg.indexOf('=');
    return eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [basename(arg), arg];
  });
  const sources = parsed.map(([name, p]) => readSource(name, resolve(p)));
  const parentsMeta = Object.fromEntries(parsed.map(([name, p]) =>
    [name, deriveParentMeta(resolve(p), { upstreamUrl: opts.urls[name], pin: opts.pins[name] })]));
  const policy = { default: opts.policy, perPath: {} };
```
and pass `parentsMeta` into the non-dry-run `runMerge({ ..., parentsMeta })`. (`deriveParentMeta` returns `{upstreamUrl: undefined}` overridden only when present — note `overrides.upstreamUrl ?? ...` treats `undefined` as "derive". Good, since `opts.urls[name]` is `undefined` when not provided.)

- [ ] **Step 4: Run, expect PASS** `npx vitest run tests/e2e/cohabit.test.mjs`
- [ ] **Step 5: Run full suite** `npm test` (expect all prior + new green)
- [ ] **Step 6: Commit** `feat(fuse): capture per-parent upstreamUrl/pin at merge (closes fusion.json round-trip)`

---

## Task 7: sous-commandes `fuse watch` / `drift` / `bump` — `bin/fuse.mjs`

**Files:** Modify `bin/fuse.mjs`, Test add to `tests/e2e/cohabit.test.mjs`

Helper to build child file map from disk + manifest (add to `bin/fuse.mjs`, exported):
```js
import { loadManifest, writeManifest } from '../src/manifest.mjs';
import { resolveMerge } from '../src/compose.mjs';
import { compareToLatest } from '../src/cohabit/release-watch.mjs';
import { dueParents } from '../src/cohabit/cadence.mjs';
import { readParentAtRef, remoteTags } from '../src/cohabit/parent-ref.mjs';
import { driftReport } from '../src/cohabit/drift.mjs';
import { bumpReport, formatBumpReport } from '../src/cohabit/bump.mjs';

// Reconstruit { [path]: {content, provenance} } depuis le manifeste + le disque de l'enfant.
export function childFilesFromDisk(childPath, manifest) {
  const out = {};
  for (const [path, provenance] of Object.entries(manifest.provenance)) {
    out[path] = { content: readFileSync(join(childPath, path), 'utf8'), provenance };
  }
  return out;
}
```

- [ ] **Step 1: Failing tests** — append to `tests/e2e/cohabit.test.mjs`:
```js
import { runWatch, runDriftCmd, runBumpCmd } from '../../bin/fuse.mjs';
import { commitMore } from '../helpers/git-fixture.mjs';
import { writeFileSync } from 'node:fs';

describe('watch (intégration)', () => {
  it('signale une release plus récente', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    commitMore(a, { 'a.txt': 'A2' }, { tag: 'v1.1.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v1.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a), readSource('B', b)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' }, B: { upstreamUrl: `file://${b}`, pin: 'v1.0.0' } } });
    const res = runWatch(out, { all: true }, 1_000_000_000_000);
    const aRes = res.find((r) => r.name === 'A');
    expect(aRes.alert).toBe(true);
    expect(aRes.latest).toBe('v1.1.0');
  });
});

describe('drift (intégration)', () => {
  it('propre juste après merge, dérive après édition locale', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    tmps.push(a);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false, parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' } } });
    expect(runDriftCmd(out, 'A').drifted).toBe(false);
    writeFileSync(join(out, 'a.txt'), 'A-édité-localement');
    expect(runDriftCmd(out, 'A').drifted).toBe(true);
  });
});

describe('bump (intégration)', () => {
  it('clean si le parent évolue proprement', () => {
    const a = makeGitRepo({ 'a.txt': 'A' }, { tag: 'v1.0.0' });
    const b = makeGitRepo({ 'b.txt': 'B' }, { tag: 'v1.0.0' });
    tmps.push(a, b);
    const out = mkdtempSync(join(tmpdir(), 'fusion-child-')); tmps.push(out);
    runMerge({ sources: [readSource('A', a), readSource('B', b)], policy: { default: 'manual', perPath: {} },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: `file://${a}`, pin: 'v1.0.0' }, B: { upstreamUrl: `file://${b}`, pin: 'v1.0.0' } } });
    commitMore(a, { 'a.txt': 'A2' }, { tag: 'v1.1.0' });
    const { results } = runBumpCmd(out, 'A', 'v1.1.0');
    expect(results.find((r) => r.file === 'a.txt').status).toBe('clean');
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** the three runners + CLI dispatch in `bin/fuse.mjs`:
```js
// watch : pour chaque parent ciblé, compare le pin aux tags distants. Met à jour lastWatch.
// Renvoie [{ name, alert, latest, newer, comparable }]. Écrit le manifeste (lastWatch).
export function runWatch(childPath, opts, nowMs) {
  const manifest = loadManifest(childPath);
  let targets = manifest.parents;
  if (opts.due) targets = dueParents(manifest.parents, nowMs);
  else if (opts.name) targets = manifest.parents.filter((p) => p.name === opts.name);
  const out = [];
  for (const p of targets) {
    const cmp = compareToLatest(p.pin, remoteTags(p.upstreamUrl));
    out.push({ name: p.name, alert: cmp.comparable ? !cmp.upToDate : false, latest: cmp.latest, newer: cmp.newer, comparable: cmp.comparable });
    p.lastWatch = new Date(nowMs).toISOString();
  }
  writeManifest(childPath, manifest);
  return out;
}

// drift : compare les fichiers from:<parent> de l'enfant au parent@pin.
export function runDriftCmd(childPath, parentName) {
  const manifest = loadManifest(childPath);
  const parent = manifest.parents.find((p) => p.name === parentName);
  if (!parent) throw new Error(`parent « ${parentName} » absent de fusion.json`);
  const childFiles = childFilesFromDisk(childPath, manifest);
  const parentTree = readParentAtRef(parent.upstreamUrl, parent.pin);
  return driftReport(childFiles, parentName, parentTree);
}

// bump dry-run : re-merge le parent@tag avec les autres parents épinglés.
export function runBumpCmd(childPath, parentName, tag) {
  const manifest = loadManifest(childPath);
  const target = manifest.parents.find((p) => p.name === parentName);
  if (!target) throw new Error(`parent « ${parentName} » absent de fusion.json`);
  const sources = manifest.parents.map((p) => {
    const ref = p.name === parentName ? tag : p.pin;
    const tree = readParentAtRef(p.upstreamUrl, ref);
    const files = Object.fromEntries(Object.entries(tree).map(([k, v]) => [k, { content: v, append: false }]));
    return { name: p.name, files };
  });
  const result = resolveMerge(sources, { default: 'manual', perPath: {} });
  const results = bumpReport(manifest.provenance, result, parentName);
  return { target: tag, results, markdown: formatBumpReport(tag, results) };
}
```
Add CLI dispatch in `main`/new command fns (exit codes mirror cohabit):
```js
function cmdWatch(argv) {
  const opts = { all: false, due: false, name: null, child: '.' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--all') opts.all = true; else if (a === '--due') opts.due = true;
    else if (a === '--child') opts.child = argv[++i]; else opts.name = a;
  }
  if (!opts.all && !opts.due && !opts.name) { console.error('usage: fuse watch <parent>|--all|--due [--child <dir>]'); process.exit(2); }
  const res = runWatch(resolve(opts.child), opts, Date.now());
  let alert = false;
  for (const r of res) {
    if (!r.comparable) console.log(`${r.name} : pin non-semver — veille par tag impossible.`);
    else if (r.alert) { alert = true; console.log(`${r.name} : ALERTE — ${r.latest} disponible (nouveaux : ${r.newer.join(', ')}).`); }
    else console.log(`${r.name} : à jour (${r.latest ?? 'aucun tag'}).`);
  }
  process.exit(alert ? 10 : 0);
}

function cmdDrift(argv) {
  const opts = { child: '.', name: null };
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--child') opts.child = argv[++i]; else opts.name = a; }
  const manifest = loadManifest(resolve(opts.child));
  const names = opts.name ? [opts.name] : manifest.parents.map((p) => p.name);
  let drifted = false;
  for (const name of names) {
    const r = runDriftCmd(resolve(opts.child), name);
    if (r.drifted) drifted = true;
    for (const rep of r.reports) console.log(`${rep.kind.padEnd(12)} (${rep.parent}) ${rep.file}`);
    if (!r.reports.length) console.log(`${name} : aucune dérive.`);
  }
  process.exit(drifted ? 1 : 0);
}

function cmdBump(argv) {
  const opts = { child: '.', name: null, tag: null };
  const rest = [];
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--child') opts.child = argv[++i]; else rest.push(a); }
  [opts.name, opts.tag] = rest;
  if (!opts.name || !opts.tag) { console.error('usage: fuse bump <parent> <tag> [--child <dir>]'); process.exit(2); }
  const { results, markdown } = runBumpCmd(resolve(opts.child), opts.name, opts.tag);
  console.log(markdown);
  const bad = results.some((r) => r.status !== 'clean');
  process.exit(bad ? 10 : 0);
}
```
And extend `main`:
```js
function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'merge') return cmdMerge(rest);
  if (cmd === 'watch') return cmdWatch(rest);
  if (cmd === 'drift') return cmdDrift(rest);
  if (cmd === 'bump') return cmdBump(rest);
  console.error('usage: fuse <merge|watch|drift|bump> ...');
  process.exit(2);
}
```

- [ ] **Step 4: Run, expect PASS** `npx vitest run tests/e2e/cohabit.test.mjs`
- [ ] **Step 5: Full suite** `npm test` (all green)
- [ ] **Step 6: Commit** `feat(fuse): watch/drift/bump commands (multi-upstream cohabitation)`

---

## Task 8: docs + clôture Phase C

**Files:** Modify `CHANGELOG.md`, `docs/roadmap.md`, `AGENTS.md`

- [ ] **Step 1:** `CHANGELOG.md` `[Unreleased] > Added` — append:
```markdown
- Capture des `upstreamUrl`/`pin` par parent au `merge` (`--url`/`--pin`) — `fusion.json` re-chargeable.
- Cohabitation multi-upstream : `fuse watch <parent>|--all|--due`, `fuse drift [<parent>]`, `fuse bump <parent> <tag>` (dry-run).
```

- [ ] **Step 2:** `docs/roadmap.md` — passer la phase C à `SHIPPED` :
```
  C    Cohabitation multi-upstream          SHIPPED    A,B         ~2j
```

- [ ] **Step 3:** `AGENTS.md` — sous `## Common commands`, ajouter :
```markdown
- `node bin/fuse.mjs watch <parent>|--all|--due --child <enfant>` — veille de releases par parent
- `node bin/fuse.mjs drift [<parent>] --child <enfant>` — dérive vs parent@pin
- `node bin/fuse.mjs bump <parent> <tag> --child <enfant>` — dry-run go/no-go
```

- [ ] **Step 4:** `npm test` (full suite green)
- [ ] **Step 5: Commit** `docs: mark Phase C shipped (cohabitation multi-upstream)`

---

## Self-review (rempli pendant la rédaction)

**Couverture spec :** ADR-C1 → Task 6 ✓ · ADR-C2 (clone@ref) → Task 3 (`parent-ref`) ✓ · ADR-C3 (drift provenance) → Task 4 ✓ · ADR-C4 (bump via resolveMerge) → Task 5 + Task 7 (`runBumpCmd`) ✓ · ADR-C5 (registre=fusion.json) → Task 7 (`runWatch` itère parents, `lastWatch`) + Task 2 (cadence) ✓. DoD §7 : tous les items mappés (watch/drift/bump/round-trip/tests/docs).

**Placeholders :** aucun ; tout le code est fourni. Note : pins non-semver (SHA) gérés (watch `comparable:false`).

**Cohérence des types :** `parent = {name, upstreamUrl, pin, cadence, lastWatch?}` ; drift `{drifted, reports:[{file,parent,kind}]}` ; bump `[{file,parent,status}]` ; watch `[{name,alert,latest,newer,comparable}]`. `childFilesFromDisk → {[path]:{content,provenance}}` aligné avec `driftReport`. `resolveMerge` réutilisé tel quel (sources `{name,files:{path:{content,append}}}`). Exit codes : watch 0/10/2, drift 0/1, bump 0/10/2 — cohérents avec cohabit.

**Risque connu :** bump/drift/watch font de vrais clones git (réseau/FS) — isolés dans `parent-ref` et testés via fixtures locales (file://). `.gitattributes` LF déjà en place — les nouveaux `.mjs` doivent rester LF (pas de shebang dans `src/`, donc pas de risque vitest).
