# Fusion — Phase E Implementation Plan (usability hardening)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Rendre la fusion multi-parents utilisable (politiques par-chemin + `prefer` global gracieux), la veille robuste aux tags sans `v` / `tagPattern` custom, et la détection du « But » correcte. Issus du dogfood.

**Tech:** Node ESM `.mjs`, Vitest, git. `.gitattributes` impose LF ; quotes ASCII en délimiteurs (doubles quotes pour apostrophes). Réf : `docs/specs/2026-06-10-fusion-phase-e-usability-design.md` (ADR-E1..E3).

**Dépend de :** A→Z (SHIPPED).

---

## Task E1: politiques par-chemin + `prefer` global gracieux

**Files:** Modify `src/conflict.mjs`, `tests/unit/conflict.test.mjs`, `bin/fuse.mjs`, `tests/unit/parseargs.test.mjs`, `tests/e2e/merge.test.mjs`

- [ ] **Step 1 (conflict core):** Replace `resolvePolicy` in `src/conflict.mjs` with:
```js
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
```
(`classifyCollisions` unchanged.)

- [ ] **Step 2 (conflict tests):** In `tests/unit/conflict.test.mjs`, REPLACE the test `'prefer:<name> absent des fournisseurs → throw'` with these two:
```js
  it('defaut prefer non-fournisseur -> manual (gracieux, pas de throw)', () => {
    expect(resolvePolicy('README.md', ['A', 'B'], { default: 'prefer:C', perPath: {} }))
      .toEqual({ action: 'manual', winner: null });
  });
  it('perPath prefer non-fournisseur -> throw (erreur de config)', () => {
    expect(() => resolvePolicy('README.md', ['A', 'B'], { default: 'manual', perPath: { 'README.md': 'prefer:C' } }))
      .toThrow(/ne fournit pas/);
  });
```
Run `npx vitest run tests/unit/conflict.test.mjs` → PASS.

- [ ] **Step 3 (CLI parseArgs):** In `bin/fuse.mjs` `parseArgs`, add `policyPaths: {}` to the initial `opts`, and add a branch (alongside `--url`/`--pin`):
```js
    else if (a === '--policy-path') {
      const val = argv[++i];
      if (val === undefined) throw new Error('--policy-path attend un argument relpath=rule');
      const eq = val.indexOf('=');
      if (eq <= 0 || eq === val.length - 1) throw new Error('--policy-path attend relpath=rule');
      opts.policyPaths[val.slice(0, eq)] = val.slice(eq + 1);
    }
```

- [ ] **Step 4 (CLI cmdMerge):** In `cmdMerge`, change the policy construction from `perPath: {}` to `perPath: opts.policyPaths`:
```js
  const policy = { default: opts.policy, perPath: opts.policyPaths };
```

- [ ] **Step 5 (parseArgs tests):** In `tests/unit/parseargs.test.mjs`, update the two existing `toEqual` assertions to include `policyPaths: {}` (the new field). Add:
```js
  it('parse --policy-path en perPath', () => {
    expect(parseArgs(['--policy-path', 'pyproject.toml=prefer:crew', 'A=../a', 'B=../b']).policyPaths)
      .toEqual({ 'pyproject.toml': 'prefer:crew' });
  });
  it('throw si --policy-path sans =', () => {
    expect(() => parseArgs(['--policy-path', 'bogus'])).toThrow(/relpath=rule/);
  });
```

- [ ] **Step 6 (merge e2e):** In `tests/e2e/merge.test.mjs`, append to the `runMerge` describe:
```js
  it('politique par-chemin resout un conflit cible', () => {
    const a = makeRepo('A', { 'x.txt': 'a' });
    const b = makeRepo('B', { 'x.txt': 'b' });
    const out = join(root, 'child');
    const res = runMerge({
      sources: [readSource('A', a), readSource('B', b)],
      policy: { default: 'manual', perPath: { 'x.txt': 'prefer:B' } },
      dest: out, dryRun: false,
      parentsMeta: { A: { upstreamUrl: 'u', pin: 'v1' }, B: { upstreamUrl: 'u', pin: 'v1' } },
    });
    expect(res.conflicts).toEqual([]);
    expect(readFileSync(join(out, 'x.txt'), 'utf8')).toBe('b');
  });

  it('prefer global gracieux : resout ce qu il peut, laisse le reste en conflit sans planter', () => {
    const a = makeRepo('A', { 'x.txt': 'a', 'y.txt': 'a' });
    const b = makeRepo('B', { 'x.txt': 'b' });
    const c = makeRepo('C', { 'y.txt': 'c' });
    const { files, conflicts } = runMerge({
      sources: [readSource('A', a), readSource('B', b), readSource('C', c)],
      policy: { default: 'prefer:B', perPath: {} },
      dest: join(root, 'k'), dryRun: true,
    });
    expect(conflicts.map((c) => c.path)).toEqual(['y.txt']); // x -> B ; y (A,C) hors-B -> reste conflit
    expect(files['x.txt'].content).toBe('b');
  });
```

- [ ] **Step 7:** `npm test` → all green (~96). `node --check bin/fuse.mjs`. **Commit** `feat(fuse): per-path conflict policy (--policy-path) + graceful global prefer`

---

## Task E2: veille robuste — tags sans `v` + `tagPattern` configurable

**Files:** Modify `src/cohabit/release-watch.mjs`, `tests/unit/release-watch.test.mjs`, `src/cohabit/parent-ref.mjs`, `bin/fuse.mjs`

- [ ] **Step 1 (release-watch):** In `src/cohabit/release-watch.mjs`, replace `parseStableTags` and `compareToLatest`:
```js
const DEFAULT_TAG = 'v?\\d+\\.\\d+\\.\\d+';

export function parseStableTags(lsRemoteOutput, tagPattern = DEFAULT_TAG) {
  const re = new RegExp(`refs/tags/(${tagPattern})$`, 'gm');
  return [...lsRemoteOutput.matchAll(re)].map((m) => m[1]);
}
```
(keep `cmpSemver`, `isSemver` as-is) and:
```js
// Renvoie { pinned, latest, newer, upToDate, comparable }. Pin non-semver -> comparable:false.
export function compareToLatest(pinned, tags) {
  if (!isSemver(pinned)) {
    return { pinned, latest: null, newer: [], upToDate: null, comparable: false };
  }
  const stable = tags.filter(isSemver).slice().sort(cmpSemver);
  const latest = stable.length ? stable[stable.length - 1] : null;
  const newer = stable.filter((t) => cmpSemver(t, pinned) > 0);
  return { pinned, latest, newer, upToDate: latest !== null && newer.length === 0, comparable: true };
}
```

- [ ] **Step 2 (release-watch tests):** In `tests/unit/release-watch.test.mjs`, add:
```js
  it('parseStableTags : tags sans prefixe v', () => {
    const out = 'a\trefs/tags/1.14.7\nb\trefs/tags/1.15.0\nc\trefs/tags/1.15.0^{}\n';
    expect(parseStableTags(out)).toEqual(['1.14.7', '1.15.0']);
  });
  it('parseStableTags : tagPattern custom', () => {
    const out = 'a\trefs/tags/rel-2.0.1\n';
    expect(parseStableTags(out, 'rel-(?:\\d+\\.\\d+\\.\\d+)')).toEqual(['rel-2.0.1']);
  });
  it('compareToLatest : tags sans v comparables', () => {
    const r = compareToLatest('1.14.7', ['1.14.7', '1.15.0']);
    expect(r.comparable).toBe(true);
    expect(r.latest).toBe('1.15.0');
    expect(r.newer).toEqual(['1.15.0']);
  });
  it('compareToLatest : pin pre-release reste non comparable', () => {
    expect(compareToLatest('1.14.7a3', ['1.14.7', '1.15.0']).comparable).toBe(false);
  });
```
Run `npx vitest run tests/unit/release-watch.test.mjs` → PASS (anciens + nouveaux).

- [ ] **Step 3 (parent-ref):** In `src/cohabit/parent-ref.mjs`, change `remoteTags` to accept + forward a pattern:
```js
export function remoteTags(upstreamUrl, tagPattern) {
  assertSafeUrl(upstreamUrl);
  const out = execFileSync('git', [...GIT_HARDEN, 'ls-remote', '--tags', '--', upstreamUrl], { encoding: 'utf8' });
  return parseStableTags(out, tagPattern);
}
```
(`parseStableTags` is already imported from `./release-watch.mjs`.)

- [ ] **Step 4 (parent-ref test):** In `tests/e2e/parent-ref.test.mjs`, add inside the `parent-ref` describe:
```js
  it('remoteTags : tags sans prefixe v', () => {
    const up = makeGitRepo({ 'a.txt': 'x' }, { tag: '1.0.0' });
    commitMore(up, { 'a.txt': 'y' }, { tag: '1.1.0' });
    repos.push(up);
    const tags = remoteTags(up);
    expect(tags).toContain('1.0.0');
    expect(tags).toContain('1.1.0');
  });
```

- [ ] **Step 5 (runWatch):** In `bin/fuse.mjs` `runWatch`, pass the per-parent pattern:
```js
    const cmp = compareToLatest(p.pin, remoteTags(p.upstreamUrl, p.tagPattern));
```

- [ ] **Step 6:** `npm test` → all green. `node --check bin/fuse.mjs src/cohabit/release-watch.mjs`. **Commit** `feat(cohabit): tags without v-prefix + per-parent tagPattern; isSemver-based compare`

---

## Task E3: détection du « But » (skip HTML/badges/liens)

**Files:** Modify `src/ideate/scan.mjs`, `tests/unit/scan.test.mjs`

- [ ] **Step 1 (scan):** In `src/ideate/scan.mjs`, replace `firstParagraph`:
```js
function firstParagraph(md) {
  for (const line of md.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('#')) continue;                 // titre
    if (t.startsWith('<')) continue;                 // HTML (ex. <div align="center">)
    if (t.startsWith('![') || t.startsWith('[![')) continue; // badge / image
    if (/^\[[^\]]*\]\([^)]*\)$/.test(t)) continue;   // ligne-lien seule
    return t;
  }
  return '';
}
```

- [ ] **Step 2 (scan test):** In `tests/unit/scan.test.mjs`, add:
```js
  it('purpose : saute HTML/badges, prend la premiere prose', () => {
    const tree = {
      'README.md': '<div align="center">\n\n![badge](x.png)\n\n# Titre\n\nLe vrai but ici.\n',
    };
    expect(scanTree('A', tree).purpose).toBe('Le vrai but ici.');
  });
```
Run `npx vitest run tests/unit/scan.test.mjs` → PASS.

- [ ] **Step 3:** `npm test` → all green. **Commit** `feat(ideate): purpose detection skips HTML/badges/link-only lines`

---

## Task E4: docs + re-dogfood de validation

**Files:** Modify `CHANGELOG.md`, `docs/roadmap.md`, `AGENTS.md`

- [ ] **Step 1:** `CHANGELOG.md` `[Unreleased] > Added` append:
```markdown
- Politiques de conflit par-chemin (`--policy-path <relpath>=<rule>`) + `prefer:<parent>` global gracieux (laisse les conflits hors-parent au lieu de planter).
- Veille : tags sans préfixe `v` (ex. `1.14.7`) + `tagPattern` optionnel par parent dans `fusion.json`.
- `fuse ideate` : détection du « But » ignore HTML/badges/liens (1re ligne de prose).
```
- [ ] **Step 2:** `docs/roadmap.md` — ajouter une ligne après `Z` :
```
  E    Durcissement usabilite (dogfood)     SHIPPED    A-Z         ~1j
```
- [ ] **Step 3:** `AGENTS.md` — sous Common commands, à la ligne `merge`, documenter `--policy-path` ; ajouter une note dans File layout que `fusion.json` parent accepte un `tagPattern` optionnel. Concrètement, remplacer la ligne merge par :
```markdown
- `node bin/fuse.mjs merge [--dry-run] [--policy <rule>] [--policy-path <relpath>=<rule>]... <name=path>...` — fusion + rapport
```
- [ ] **Step 4 (re-dogfood de validation, manuel — ne pas committer la sortie) :**
```bash
node bin/fuse.mjs ideate fcc=../free-claude-code hr=../headroom crew=../crewAI --out tmp/dogfood-e.md
# Vérifier : "But" = prose (pas <div align=center>)
node bin/fuse.mjs watch crew=../crewAI --child tmp/child 2>/dev/null || true
# (si crewAI a un pin stable : tags 1.x désormais parsés ; sinon pin alpha -> non comparable, attendu)
```
Reporter ce qui change (But propre ; tags crewAI parsés). `tmp/` est gitignoré.
- [ ] **Step 5:** `npm test` → green. **Commit** `docs: mark Phase E shipped (usability hardening from dogfooding)`

---

## Self-review
**Couverture spec :** ADR-E1 → conflict.resolvePolicy (défaut gracieux / perPath strict) + `--policy-path` CLI ✓ · ADR-E2 → parseStableTags(pattern)+compareToLatest(isSemver)+remoteTags(pattern)+runWatch ✓ · ADR-E3 → firstParagraph ✓. DoD : tous items mappés + re-dogfood.
**Sémantique changée (assumée) :** un `prefer` DÉFAUT non-applicable ne lève plus (retourne manual) ; le test correspondant est mis à jour, et un test perPath-strict ajouté. Documenté ADR-E1.
**Cohérence des types :** `policy = {default, perPath}` inchangé ; `parseArgs` gagne `policyPaths` (toEqual existants mis à jour) ; `compareToLatest` retourne le même shape + `comparable` ; `tagPattern` optionnel circule via `p.tagPattern` (déjà préservé par normalizeManifest). `parseStableTags(out, tagPattern?)` rétro-compatible (défaut).
