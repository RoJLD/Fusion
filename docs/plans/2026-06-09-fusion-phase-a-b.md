# Fusion — Phase A + B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construire le socle du repo `Fusion` + le moteur de fusion N-sources, jusqu'à `fuse merge --dry-run repoA repoB` (rapport par fichier) et `fuse merge` (enfant + `fusion.json` valides).

**Architecture:** Outil Node ESM zéro-dépendance, bootstrappé manuellement en tier-2-node (en miroir de `fork-cohabitation`). Logique de merge **pure** (`src/compose.mjs` + `src/conflict.mjs`, sans I/O) séparée de l'orchestration disque (`bin/fuse.mjs`). Manifeste `fusion.json` (`src/manifest.mjs`) + carte de provenance (`src/provenance.mjs`).

**Tech Stack:** Node ≥ 20 (ESM, `.mjs`), Vitest pour les tests, git. Aucune dépendance runtime.

**Cadrage (reporté à la Phase C, hors de ce plan) :** génération des diffs `additive`/`inplace` (nécessite le clone upstream), vendoring de `drift`/`bump`/`release-watch` de fork-cohabitation, politique de conflit `merge3` (nécessite un ancêtre commun). En A+B, `fuse merge` enregistre provenance + pins dans `fusion.json` ; les diffs et la cohabitation viennent ensuite.

**Référence de réutilisation :** le moteur PowerShell à porter est `../repo-template/bootstrap.ps1` fonction `Copy-AddonTree` (sémantique `*.append` + overwrite). Le squelette tier-2-node de référence est `../fork-cohabitation/` (package.json, vitest.config.mjs, AGENTS.md, etc.).

---

## File structure (A + B)

```
Fusion/
├── package.json                       # type=module, bin=fuse, script test=vitest
├── vitest.config.mjs
├── .gitignore
├── README.md
├── CHANGELOG.md
├── .repo-template-answers.json        # tier 2, node (auto-description)
├── AGENTS.md / CLAUDE.md / GEMINI.md / CODEX.md
├── docs/roadmap.md
├── bin/fuse.mjs                        # CLI: merge [--dry-run] [--out] [--policy] ; exporte runMerge/readSource
├── src/
│   ├── manifest.mjs                    # fusion.json : validate / normalize / load / write
│   ├── provenance.mjs                  # tags from:/merged:/fusion + requêtes
│   ├── conflict.mjs                    # classifyCollisions + resolvePolicy
│   └── compose.mjs                     # resolveMerge (pur, N sources)
└── tests/
    ├── unit/manifest.test.mjs
    ├── unit/provenance.test.mjs
    ├── unit/conflict.test.mjs
    ├── unit/compose.test.mjs
    ├── parity/compose-golden.test.mjs  # parité comportementale vs Copy-AddonTree (golden file)
    └── e2e/merge.test.mjs              # runMerge bout-en-bout sur fixtures temporaires
```

Responsabilité par fichier : `manifest` = contrat du manifeste ; `provenance` = vocabulaire d'origine ; `conflict` = décision de collision ; `compose` = merge pur ; `bin/fuse` = I/O + CLI. Chaque module est tenu en contexte d'un seul coup.

---

## Task 1: Squelette tier-2-node

**Files:**
- Create: `package.json`, `vitest.config.mjs`, `.gitignore`, `README.md`, `CHANGELOG.md`, `.repo-template-answers.json`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CODEX.md`, `docs/roadmap.md`
- Test: `tests/unit/smoke.test.mjs` (temporaire, supprimé en Task 2)

- [ ] **Step 1: Write the failing smoke test**

`tests/unit/smoke.test.mjs` :
```js
import { describe, it, expect } from 'vitest';

describe('smoke', () => {
  it('vitest tourne', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 2: Run it to verify it fails (pas encore de package.json/vitest)**

Run: `npm test`
Expected: FAIL — `npm` ne trouve pas le script `test` (aucun `package.json`).

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "fusion",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "bin": { "fuse": "bin/fuse.mjs" },
  "scripts": {
    "test": "vitest run"
  },
  "devDependencies": {
    "vitest": "^2.1.9"
  }
}
```

- [ ] **Step 4: Create `vitest.config.mjs`**

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/**/*.test.mjs'] },
});
```

- [ ] **Step 5: Create `.gitignore`**

```gitignore
node_modules/
notes/
*.log
.DS_Store
/tmp/
```

- [ ] **Step 6: Create `.repo-template-answers.json`**

```json
{
  "tier": 2,
  "addons": [],
  "language": "node",
  "notes": "Bootstrappé en miroir de fork-cohabitation (tier-2-node). Enfant à venir de repo-template + fork-cohabitation (dogfood Phase Z)."
}
```

- [ ] **Step 7: Create `README.md`**

```markdown
# Fusion

Outil de **fusion de repos** vers un produit enfant : à partir de 2+ parents,
fusionne les arbres source en une base buildable, garde l'enfant auto-descriptif
(`fusion.json`) et reconstructible, et (Phase C) le synchronise avec chaque parent
traité comme upstream (cohabitation multi-upstream).

3e sommet du système : `repo-template` (naître) · `fork-cohabitation` (suivre) ·
`Fusion` (fusionner).

Design : [docs/specs/2026-06-09-repo-fusion-design.md](docs/specs/2026-06-09-repo-fusion-design.md).

## Usage (Phase A+B)

```bash
npm ci
npm test
node bin/fuse.mjs merge --dry-run repoA=../repoA repoB=../repoB
node bin/fuse.mjs merge --out ../child repoA=../repoA repoB=../repoB
```
```

- [ ] **Step 8: Create `CHANGELOG.md`**

```markdown
# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/). Versions : [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Squelette tier-2-node + configuration Vitest.
```

- [ ] **Step 9: Create `AGENTS.md`**

```markdown
# AI agent context for Fusion

`Fusion` est un CLI Node ESM zéro-dépendance (`fuse`) qui fusionne 2+ repos parents
en un produit enfant reconstructible, et (Phase C) le garde synchronisé avec chaque
parent comme upstream. 3e sommet de l'écosystème de Robin (repo-template / fork-cohabitation / Fusion).

## File layout
- `bin/fuse.mjs` — CLI (merge [--dry-run])
- `src/manifest.mjs` — contrat `fusion.json`
- `src/provenance.mjs` — vocabulaire d'origine (`from:` / `merged:` / `fusion`)
- `src/conflict.mjs` — décision de collision inter-parents
- `src/compose.mjs` — merge pur N-sources
- `tests/` — unit + parity (golden) + e2e

## Common commands
- `npm test` — Vitest
- `node bin/fuse.mjs merge --dry-run <name=path>...` — rapport par fichier

## Conventions
- Commit : Conventional Commits (`feat(scope): …`)
- Spec avant plan (voir `docs/specs/`), ADRs numérotés avec `## Revisit if`
- `notes/` gitignored ; logique pure séparée de l'I/O (testabilité)

## Don'ts
- Ne pas fusionner silencieusement un conflit (défaut = `manual` + rapport)
- Ne pas ajouter de dépendance runtime sans ADR
```

- [ ] **Step 10: Create `CLAUDE.md`, `GEMINI.md`, `CODEX.md` (stubs)**

`CLAUDE.md` :
```markdown
# Claude context

Voir [AGENTS.md](AGENTS.md) — contexte projet canonique.
```

`GEMINI.md` :
```markdown
# Gemini context

Voir [AGENTS.md](AGENTS.md) — contexte projet canonique.
```

`CODEX.md` :
```markdown
# Codex context

Voir [AGENTS.md](AGENTS.md) — contexte projet canonique.
```

- [ ] **Step 11: Create `docs/roadmap.md`**

```markdown
# Fusion — Roadmap

**Date** : 2026-06-09 · **Auteur** : Robin Denis

> Document stratégique vivant. Design : `docs/specs/2026-06-09-repo-fusion-design.md`.

## Overview

```
Phase  Description                          Status     Depends on  Effort
─────────────────────────────────────────────────────────────────────────
  A    Socle + manifeste                    PLANNED    —           ~1j
  B    Moteur de fusion (compose+conflict)  PLANNED    A           ~2-3j
  C    Cohabitation multi-upstream          PLANNED    A,B         ~2j
  D    Idéation (fuse ideate)               PLANNED    A,B         ~1-2j
  Z    Cross-cutting + dogfood              PLANNED    A-D         ~1j
```

## Out-of-scope (voir spec §11)
- Auto-merge des conflits · génération d'idées autonome · port Python/Ruby · GUI · > 2 parents en v1
```

- [ ] **Step 12: Install + run smoke test to verify it passes**

Run: `npm install && npm test`
Expected: PASS — 1 test (`smoke`) au vert.

- [ ] **Step 13: Commit**

```bash
git add -A
git commit -m "chore: bootstrap Fusion skeleton (tier-2-node)"
```

---

## Task 2: `src/manifest.mjs` — contrat `fusion.json`

**Files:**
- Create: `src/manifest.mjs`
- Test: `tests/unit/manifest.test.mjs`
- Delete: `tests/unit/smoke.test.mjs` (remplacé par de vrais tests)

- [ ] **Step 1: Write the failing test**

`tests/unit/manifest.test.mjs` :
```js
import { describe, it, expect } from 'vitest';
import { validateManifest, normalizeManifest, SCHEMA_VERSION } from '../../src/manifest.mjs';

describe('validateManifest', () => {
  it('accepte un manifeste minimal valide', () => {
    const m = { schema_version: 1, parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1.0.0' }] };
    expect(validateManifest(m)).toEqual([]);
  });

  it('rejette une version de schéma incorrecte', () => {
    const m = { schema_version: 99, parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1' }] };
    expect(validateManifest(m)).toContain(`schema_version doit être ${SCHEMA_VERSION}`);
  });

  it('rejette un tableau de parents vide', () => {
    expect(validateManifest({ schema_version: 1, parents: [] }))
      .toContain('parents doit être un tableau non vide');
  });

  it('rejette un champ de parent manquant', () => {
    const m = { schema_version: 1, parents: [{ name: 'a', upstreamUrl: 'u' }] };
    expect(validateManifest(m)).toContain('parents[0].pin requis');
  });
});

describe('normalizeManifest', () => {
  it('remplit les défauts (cadence weekly, provenance {}, fusionLayer [])', () => {
    const m = normalizeManifest({ parents: [{ name: 'a', upstreamUrl: 'u', pin: 'v1' }] });
    expect(m.schema_version).toBe(1);
    expect(m.idea).toBe('');
    expect(m.parents[0].cadence).toBe('weekly');
    expect(m.provenance).toEqual({});
    expect(m.fusionLayer).toEqual([]);
  });
});
```

- [ ] **Step 2: Delete the smoke test**

```bash
git rm tests/unit/smoke.test.mjs
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/unit/manifest.test.mjs`
Expected: FAIL — `Cannot find module '../../src/manifest.mjs'`.

- [ ] **Step 4: Write `src/manifest.mjs`**

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const SCHEMA_VERSION = 1;
const REQUIRED_PARENT = ['name', 'upstreamUrl', 'pin'];

export function validateManifest(obj) {
  const errors = [];
  if (obj.schema_version !== SCHEMA_VERSION) errors.push(`schema_version doit être ${SCHEMA_VERSION}`);
  if (!Array.isArray(obj.parents) || obj.parents.length === 0) {
    errors.push('parents doit être un tableau non vide');
  } else {
    obj.parents.forEach((p, i) => {
      for (const k of REQUIRED_PARENT) {
        if (typeof p[k] !== 'string' || p[k].length === 0) errors.push(`parents[${i}].${k} requis`);
      }
    });
  }
  if (obj.provenance !== undefined && (typeof obj.provenance !== 'object' || obj.provenance === null)) {
    errors.push('provenance doit être un objet');
  }
  return errors;
}

export function normalizeManifest(obj) {
  return {
    schema_version: SCHEMA_VERSION,
    idea: obj.idea ?? '',
    parents: (obj.parents ?? []).map((p) => ({ cadence: 'weekly', ...p })),
    provenance: obj.provenance ?? {},
    fusionLayer: obj.fusionLayer ?? [],
  };
}

export function loadManifest(repoPath) {
  const p = resolve(repoPath, 'fusion.json');
  const raw = JSON.parse(readFileSync(p, 'utf8'));
  const errors = validateManifest(raw);
  if (errors.length) throw new Error(`fusion.json invalide (${p}) :\n  ${errors.join('\n  ')}`);
  return normalizeManifest(raw);
}

export function writeManifest(repoPath, manifest) {
  const p = resolve(repoPath, 'fusion.json');
  writeFileSync(p, JSON.stringify(normalizeManifest(manifest), null, 2) + '\n');
  return p;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/manifest.test.mjs`
Expected: PASS — 6 tests au vert.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: fusion.json manifest contract (validate/normalize/load/write)"
```

---

## Task 3: `src/provenance.mjs` — vocabulaire d'origine

**Files:**
- Create: `src/provenance.mjs`
- Test: `tests/unit/provenance.test.mjs`

- [ ] **Step 1: Write the failing test**

`tests/unit/provenance.test.mjs` :
```js
import { describe, it, expect } from 'vitest';
import { tagFrom, tagMerged, FUSION, parseTag, filesTouchingParent } from '../../src/provenance.mjs';

describe('tags', () => {
  it('tagFrom', () => expect(tagFrom('repoA')).toBe('from:repoA'));
  it('tagMerged trie les noms', () => expect(tagMerged(['repoB', 'repoA'])).toBe('merged:[repoA,repoB]'));
  it('FUSION', () => expect(FUSION).toBe('fusion'));
});

describe('parseTag', () => {
  it('parse from:', () => expect(parseTag('from:repoA')).toEqual({ kind: 'from', parents: ['repoA'] }));
  it('parse merged:', () => expect(parseTag('merged:[repoA,repoB]')).toEqual({ kind: 'merged', parents: ['repoA', 'repoB'] }));
  it('parse fusion', () => expect(parseTag('fusion')).toEqual({ kind: 'fusion', parents: [] }));
  it('rejette un tag invalide', () => expect(() => parseTag('bogus')).toThrow(/invalide/));
});

describe('filesTouchingParent', () => {
  it('liste triée des fichiers impliquant un parent', () => {
    const prov = {
      'src/y.mjs': 'merged:[repoA,repoB]',
      'src/x.mjs': 'from:repoA',
      'src/z.mjs': 'from:repoB',
      'src/new.mjs': 'fusion',
    };
    expect(filesTouchingParent(prov, 'repoA')).toEqual(['src/x.mjs', 'src/y.mjs']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/provenance.test.mjs`
Expected: FAIL — `Cannot find module '../../src/provenance.mjs'`.

- [ ] **Step 3: Write `src/provenance.mjs`**

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/provenance.test.mjs`
Expected: PASS — tous au vert.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: provenance vocabulary (from/merged/fusion tags + queries)"
```

---

## Task 4: `src/conflict.mjs` — décision de collision

**Files:**
- Create: `src/conflict.mjs`
- Test: `tests/unit/conflict.test.mjs`

Modèle de données partagé (utilisé aussi par Task 5 et 7) — une **source** :
```js
// { name: string, files: { [relpath]: { content: string, append: boolean } } }
```
Une **politique** :
```js
// { default: 'manual'|'append'|`prefer:<name>`, perPath: { [relpath]: même valeurs } }
```

- [ ] **Step 1: Write the failing test**

`tests/unit/conflict.test.mjs` :
```js
import { describe, it, expect } from 'vitest';
import { classifyCollisions, resolvePolicy } from '../../src/conflict.mjs';

const sources = [
  { name: 'A', files: { 'README.md': { content: 'a', append: false }, 'a.txt': { content: 'a', append: false } } },
  { name: 'B', files: { 'README.md': { content: 'b', append: false }, 'b.txt': { content: 'b', append: false } } },
];

describe('classifyCollisions', () => {
  it('détecte les chemins fournis en write par >1 source', () => {
    expect(classifyCollisions(sources)).toEqual({ 'README.md': ['A', 'B'] });
  });
  it('ignore les fichiers .append (ils s’accumulent, pas de collision)', () => {
    const s = [
      { name: 'A', files: { 'NOTES.md': { content: 'a', append: true } } },
      { name: 'B', files: { 'NOTES.md': { content: 'b', append: true } } },
    ];
    expect(classifyCollisions(s)).toEqual({});
  });
});

describe('resolvePolicy', () => {
  it('défaut manual', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: {} }))
      .toEqual({ action: 'manual', winner: null });
  });
  it('append', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'append', perPath: {} }))
      .toEqual({ action: 'append', winner: null });
  });
  it('prefer:<name> → write avec gagnant', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: { 'README.md': 'prefer:B' } }))
      .toEqual({ action: 'write', winner: 'B' });
  });
  it('prefer:<name> absent des fournisseurs → throw', () => {
    expect(() => resolvePolicy('README.md', ['A', 'B'], { default: 'prefer:C', perPath: {} }))
      .toThrow(/ne fournit pas/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/conflict.test.mjs`
Expected: FAIL — `Cannot find module '../../src/conflict.mjs'`.

- [ ] **Step 3: Write `src/conflict.mjs`**

```js
export function classifyCollisions(sources) {
  const writers = {};
  for (const s of sources) {
    for (const [path, file] of Object.entries(s.files)) {
      if (file.append) continue; // les .append s’accumulent, ne collisionnent pas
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/conflict.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: inter-parent conflict classification + policy resolution"
```

---

## Task 5: `src/compose.mjs` — merge pur N-sources

**Files:**
- Create: `src/compose.mjs`
- Test: `tests/unit/compose.test.mjs`

`resolveMerge(sources, policy)` retourne `{ files, conflicts }` où
`files = { [relpath]: { content, provenance } }` et `conflicts = [{ path, providers }]`.

- [ ] **Step 1: Write the failing test**

`tests/unit/compose.test.mjs` :
```js
import { describe, it, expect } from 'vitest';
import { resolveMerge } from '../../src/compose.mjs';

const f = (content, append = false) => ({ content, append });

describe('resolveMerge', () => {
  it('fusion disjointe : chaque fichier tagué from:<source>', () => {
    const sources = [
      { name: 'A', files: { 'a.txt': f('a') } },
      { name: 'B', files: { 'b.txt': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(conflicts).toEqual([]);
    expect(files['a.txt']).toEqual({ content: 'a', provenance: 'from:A' });
    expect(files['b.txt']).toEqual({ content: 'b', provenance: 'from:B' });
  });

  it('collision en défaut manual : signalée, fichier non écrit', () => {
    const sources = [
      { name: 'A', files: { 'README.md': f('a') } },
      { name: 'B', files: { 'README.md': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(files['README.md']).toBeUndefined();
    expect(conflicts).toEqual([{ path: 'README.md', providers: ['A', 'B'] }]);
  });

  it('collision en prefer:B : B gagne, tag from:B', () => {
    const sources = [
      { name: 'A', files: { 'README.md': f('a') } },
      { name: 'B', files: { 'README.md': f('b') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: { 'README.md': 'prefer:B' } });
    expect(conflicts).toEqual([]);
    expect(files['README.md']).toEqual({ content: 'b', provenance: 'from:B' });
  });

  it('fichiers .append : accumulés et tagués merged:', () => {
    const sources = [
      { name: 'A', files: { 'AGENTS.md': f('aaa') } },
      { name: 'B', files: { 'AGENTS.md': f('bbb', true) } },
    ];
    const { files } = resolveMerge(sources, { default: 'manual', perPath: {} });
    expect(files['AGENTS.md']).toEqual({ content: 'aaa\nbbb', provenance: 'merged:[A,B]' });
  });

  it('politique append sur collision : concatène + tag merged:', () => {
    const sources = [
      { name: 'A', files: { '.gitignore': f('node_modules/') } },
      { name: 'B', files: { '.gitignore': f('dist/') } },
    ];
    const { files, conflicts } = resolveMerge(sources, { default: 'manual', perPath: { '.gitignore': 'append' } });
    expect(conflicts).toEqual([]);
    expect(files['.gitignore']).toEqual({ content: 'node_modules/\ndist/', provenance: 'merged:[A,B]' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/compose.test.mjs`
Expected: FAIL — `Cannot find module '../../src/compose.mjs'`.

- [ ] **Step 3: Write `src/compose.mjs`**

```js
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
      // 0 ou 1 writer : base writer(s) puis appends accumulés
      const parts = [...writers, ...appends];
      if (parts.length) files[path] = accumulate(parts);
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/compose.test.mjs`
Expected: PASS — 5 tests au vert.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: pure N-source merge engine (resolveMerge)"
```

---

## Task 6: parité comportementale vs `Copy-AddonTree` (golden)

**Files:**
- Test: `tests/parity/compose-golden.test.mjs`

Objectif : prouver que `resolveMerge` reproduit la **sémantique** du merge de repo-template (`Copy-AddonTree` dans `../repo-template/bootstrap.ps1`) : un overlay overwrite + des `*.append` accumulés sur la base. Test golden cross-platform (pas d'appel PowerShell, conforme à la décision D1 « cross-platform »). Le golden encode le comportement attendu validé une fois à la main contre la sémantique de `Copy-AddonTree`.

- [ ] **Step 1: Write the parity test (doit échouer si la sémantique régresse)**

`tests/parity/compose-golden.test.mjs` :
```js
import { describe, it, expect } from 'vitest';
import { resolveMerge } from '../../src/compose.mjs';

const f = (content, append = false) => ({ content, append });

// Reproduit le scénario canonique de repo-template : une base + un addon.
// - addon overwrite un fichier existant (foo.txt)
// - addon.bar.txt.append s'ajoute à la base bar.txt
// - addon apporte un fichier neuf (extra.txt)
describe('parité Copy-AddonTree (golden)', () => {
  it('overlay overwrite + append + fichier neuf', () => {
    const sources = [
      { name: 'base', files: {
        'foo.txt': f('base-foo'),
        'bar.txt': f('base-bar'),
      } },
      { name: 'addon', files: {
        'foo.txt': f('addon-foo'),        // overwrite (addon gagne, ordre = priorité)
        'bar.txt': f('addon-bar', true),  // *.append → accumulé
        'extra.txt': f('addon-extra'),    // neuf
      } },
    ];
    // Sémantique repo-template : l'addon, layeré APRÈS la base, gagne sur overwrite.
    const { files, conflicts } = resolveMerge(sources, { default: 'prefer:addon', perPath: {} });
    expect(conflicts).toEqual([]);
    expect(files['foo.txt'].content).toBe('addon-foo');             // addon overwrite la base
    expect(files['bar.txt'].content).toBe('base-bar\naddon-bar');   // append accumulé
    expect(files['bar.txt'].provenance).toBe('merged:[addon,base]');
    expect(files['extra.txt'].content).toBe('addon-extra');         // fichier neuf de l'addon
  });
});
```

- [ ] **Step 2: Run the parity test**

Run: `npx vitest run tests/parity/compose-golden.test.mjs`
Expected: PASS (avec `src/compose.mjs` de Task 5). Si FAIL, c'est une régression de sémantique à corriger dans `compose.mjs`, pas dans le test.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "test: golden parity for Copy-AddonTree merge semantics"
```

---

## Task 7: `bin/fuse.mjs` — commande `merge` (I/O + CLI)

**Files:**
- Create: `bin/fuse.mjs`
- Test: `tests/e2e/merge.test.mjs`

`bin/fuse.mjs` **exporte** `readSource` et `runMerge` (testables), et lance le CLI quand exécuté directement — en miroir de `../fork-cohabitation/bin/cohabit.mjs`.

- [ ] **Step 1: Write the failing e2e test**

`tests/e2e/merge.test.mjs` :
```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSource, runMerge } from '../../bin/fuse.mjs';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'fusion-e2e-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

function makeRepo(name, files) {
  const dir = join(root, name);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
}

describe('readSource', () => {
  it('lit l’arbre en sautant .git et détecte les .append', () => {
    const dir = makeRepo('A', { 'src/x.txt': 'x', 'NOTES.md.append': 'note', '.git/HEAD': 'ref' });
    const src = readSource('A', dir);
    expect(src.files['src/x.txt']).toEqual({ content: 'x', append: false });
    expect(src.files['NOTES.md']).toEqual({ content: 'note', append: true });
    expect(src.files['.git/HEAD']).toBeUndefined();
  });
});

describe('runMerge', () => {
  it('dry-run : retourne le rapport sans rien écrire', () => {
    const a = makeRepo('A', { 'a.txt': 'a', 'README.md': 'a' });
    const b = makeRepo('B', { 'b.txt': 'b', 'README.md': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: true,
    });
    expect(res.conflicts.map((c) => c.path)).toEqual(['README.md']);
    expect(res.written).toBe(0);
    expect(existsSync(out)).toBe(false);
  });

  it('écrit l’enfant + fusion.json quand aucun conflit', () => {
    const a = makeRepo('A', { 'a.txt': 'a' });
    const b = makeRepo('B', { 'b.txt': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
      parentsMeta: { A: { upstreamUrl: 'urlA', pin: 'v1.0.0' }, B: { upstreamUrl: 'urlB', pin: 'v2.0.0' } },
    });
    expect(res.conflicts).toEqual([]);
    expect(res.written).toBe(2);
    expect(readFileSync(join(out, 'a.txt'), 'utf8')).toBe('a');
    const manifest = JSON.parse(readFileSync(join(out, 'fusion.json'), 'utf8'));
    expect(manifest.schema_version).toBe(1);
    expect(manifest.parents).toEqual([
      { name: 'A', upstreamUrl: 'urlA', pin: 'v1.0.0', cadence: 'weekly' },
      { name: 'B', upstreamUrl: 'urlB', pin: 'v2.0.0', cadence: 'weekly' },
    ]);
    expect(manifest.provenance).toEqual({ 'a.txt': 'from:A', 'b.txt': 'from:B' });
  });

  it('refuse d’écrire si conflit en mode non-dry-run', () => {
    const a = makeRepo('A', { 'README.md': 'a' });
    const b = makeRepo('B', { 'README.md': 'b' });
    const out = join(root, 'child');
    expect(() => runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: {} },
      dest: out,
      dryRun: false,
    })).toThrow(/conflit/i);
    expect(existsSync(out)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/e2e/merge.test.mjs`
Expected: FAIL — `Cannot find module '../../bin/fuse.mjs'`.

- [ ] **Step 3: Write `bin/fuse.mjs`**

```js
#!/usr/bin/env node
import { readdirSync, statSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname, sep, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveMerge } from '../src/compose.mjs';
import { writeManifest } from '../src/manifest.mjs';

// Liste récursive des chemins relatifs (POSIX), en sautant .git.
export function walk(root, dir = root, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(root, full, acc);
    else acc.push(relative(root, full).split(sep).join('/'));
  }
  return acc;
}

// Lit un répertoire en une "source" { name, files }. `x.append` → cible `x`, append=true.
export function readSource(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    files[target] = { content: readFileSync(join(dir, rel), 'utf8'), append };
  }
  return { name, files };
}

// Orchestration testable : merge pur + I/O disque optionnelle.
export function runMerge({ sources, policy, dest, dryRun, idea = '', parentsMeta = {} }) {
  const { files, conflicts } = resolveMerge(sources, policy);

  if (dryRun) {
    return { files, conflicts, written: 0 };
  }
  if (conflicts.length) {
    const list = conflicts.map((c) => `  ${c.path} (${c.providers.join(', ')})`).join('\n');
    throw new Error(`conflit(s) non résolu(s) — abandon :\n${list}`);
  }

  let written = 0;
  for (const [rel, { content }] of Object.entries(files)) {
    const full = join(dest, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    written++;
  }
  const provenance = Object.fromEntries(Object.entries(files).map(([rel, v]) => [rel, v.provenance]));
  writeManifest(dest, {
    schema_version: 1,
    idea,
    parents: sources.map((s) => ({
      name: s.name,
      upstreamUrl: (parentsMeta[s.name] && parentsMeta[s.name].upstreamUrl) || '',
      pin: (parentsMeta[s.name] && parentsMeta[s.name].pin) || 'HEAD',
    })),
    provenance,
    fusionLayer: [],
  });
  return { files, conflicts, written };
}

// --- CLI ------------------------------------------------------------------
// Parse "name=path" ou "path" (name = basename). Options : --dry-run, --out <dir>, --policy <rule>.
export function parseArgs(argv) {
  const opts = { dryRun: false, out: 'child', policy: 'manual', pairs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--policy') opts.policy = argv[++i];
    else opts.pairs.push(a);
  }
  return opts;
}

function cmdMerge(argv) {
  const opts = parseArgs(argv);
  if (opts.pairs.length < 2) {
    console.error('usage: fuse merge [--dry-run] [--out <dir>] [--policy <rule>] <name=path> <name=path> [...]');
    process.exit(2);
  }
  const sources = opts.pairs.map((arg) => {
    const [name, p] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [basename(arg), arg];
    return readSource(name, resolve(p));
  });
  const policy = { default: opts.policy, perPath: {} };

  if (opts.dryRun) {
    const { files, conflicts } = runMerge({ sources, policy, dest: opts.out, dryRun: true });
    for (const path of Object.keys(files).sort()) console.log(`clean    ${path}`);
    for (const c of conflicts) console.log(`conflict ${c.path} (${c.providers.join(', ')})`);
    console.log(`\n${Object.keys(files).length} clean, ${conflicts.length} conflict.`);
    process.exit(conflicts.length ? 1 : 0);
  }

  try {
    const { written } = runMerge({ sources, policy, dest: resolve(opts.out), dryRun: false });
    console.log(`Fusion écrite dans ${resolve(opts.out)} (${written} fichiers + fusion.json).`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'merge') return cmdMerge(rest);
  console.error('usage: fuse merge [--dry-run] [--out <dir>] [--policy <rule>] <name=path>...');
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/e2e/merge.test.mjs`
Expected: PASS — `readSource` + 3 cas `runMerge` au vert.

- [ ] **Step 5: Run the full suite**

Run: `npm test`
Expected: PASS — manifest + provenance + conflict + compose + parity + e2e, tous au vert.

- [ ] **Step 6: Manual smoke (dogfood)**

Run :
```bash
node bin/fuse.mjs merge --dry-run repo-template=../repo-template fork-cohabitation=../fork-cohabitation
```
Expected: une liste `clean …` + des lignes `conflict …` pour les chemins partagés (ex. `README.md`, `LICENSE`, `.gitignore`, `AGENTS.md`, `Makefile`), puis exit 1. C'est le comportement conservateur attendu (D3).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: fuse merge command (dry-run report + child + fusion.json)"
```

---

## Task 8: docs + clôture Phase A+B

**Files:**
- Modify: `CHANGELOG.md`, `docs/roadmap.md`

- [ ] **Step 1: Update `CHANGELOG.md` under `[Unreleased]`**

Remplacer la section `[Unreleased]` par :
```markdown
## [Unreleased]

### Added
- Squelette tier-2-node + configuration Vitest.
- `fusion.json` : contrat de manifeste (validate / normalize / load / write).
- Vocabulaire de provenance (`from:` / `merged:` / `fusion`) + requêtes.
- Détection de collision inter-parents + politiques (`manual` / `append` / `prefer:<name>`).
- Moteur de merge pur N-sources (`resolveMerge`).
- Commande `fuse merge [--dry-run]` : rapport par fichier + écriture de l'enfant + `fusion.json`.
```

- [ ] **Step 2: Update `docs/roadmap.md` overview**

Passer les phases A et B à `SHIPPED` dans le tableau Overview :
```
  A    Socle + manifeste                    SHIPPED    —           ~1j
  B    Moteur de fusion (compose+conflict)  SHIPPED    A           ~2-3j
```

- [ ] **Step 3: Run the full suite one final time**

Run: `npm test`
Expected: PASS — toute la suite verte.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "docs: mark Phase A+B shipped (changelog + roadmap)"
```

---

## Self-review (rempli pendant la rédaction)

**1. Couverture du spec (A+B) :**
- Repo bootstrappé tier-2-node + `.repo-template-answers.json` → Task 1 ✓
- Schéma `fusion.json` + `manifest.mjs` → Task 2 ✓
- `provenance.mjs` (from/merged/fusion) → Task 3 ✓
- `compose.mjs` (merge N-sources, `*.append`, placeholders) → Task 5 ✓ — *Note : le remplacement de placeholders `{{…}}` n'est PAS porté en A+B (spécifique à repo-template ; non requis pour fusionner des parents arbitraires). À réintroduire en Phase D/Z si un parent est un template à instancier. Déviation assumée vs spec §6B.*
- `conflict.mjs` (4 politiques) → Task 4 ✓ — *Note : `merge3` reporté en Phase C (besoin d'un ancêtre commun fourni par la couche cohabitation). 3 politiques livrées : `manual`/`append`/`prefer`. Déviation assumée vs spec §3 D3.*
- `fuse merge --dry-run` rapport `clean/conflict/fail` → Task 7 ✓ — *Note : pas d'état `fail` distinct en A+B (pas d'application de patch sur upstream ; ça arrive au bump en Phase C). Deux états : `clean`/`conflict`.*
- `fuse merge` écrit enfant + `fusion.json` + diffs par-parent → Task 7 ✓ pour enfant + `fusion.json` ; **diffs par-parent reportés en Phase C** (besoin du clone upstream), cf. cadrage en tête.
- Tests unit + parité + e2e → Tasks 2-7 ✓

**2. Scan placeholders :** aucun TBD/TODO ; chaque step de code montre le code complet.

**3. Cohérence des types :** `source = {name, files:{[rel]:{content,append}}}`, `policy = {default, perPath}`, `resolveMerge → {files:{[rel]:{content,provenance}}, conflicts:[{path,providers}]}`, `runMerge → {files,conflicts,written}` — noms identiques de Task 4 à Task 7. `provenance` tags identiques entre `provenance.mjs` (Task 3) et `compose.mjs` (Task 5). ✓
