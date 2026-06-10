# Fusion — Phase F Implementation Plan (perf : lectures sélectives)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** `ideate` et `merge --dry-run` ne lisent plus tout le contenu (303 ms de `walk` au lieu de 4.5 s+ de lecture). Sortie identique. `readSource` complet reste pour le merge réel.

**Tech:** Node ESM `.mjs`, Vitest. `.gitattributes` LF ; quotes ASCII. Réf : `docs/specs/2026-06-10-fusion-phase-f-perf-design.md` (ADR-F1..F3).

**Dépend de :** A→Z+E (SHIPPED). Réutilise `walk`, `resolveMerge`, `classifyCollisions`, `resolvePolicy`, `scanTree`.

---

## Task F1: dry-run par chemins seuls (`planMerge` + `readSourcePaths`) + garde argv

**Files:** Modify `src/compose.mjs`, `tests/unit/compose.test.mjs`, `bin/fuse.mjs`, `tests/e2e/merge.test.mjs`

- [ ] **Step 1 (compose):** In `src/compose.mjs`, add (alongside `resolveMerge`, reusing the same imports `classifyCollisions`/`resolvePolicy`):
```js
// Variante chemins-seuls de resolveMerge : memes decisions, sans toucher au contenu.
// Pour le rapport `merge --dry-run`. sources : [{ name, files: { [path]: { append } } }].
export function planMerge(sources, policy = { default: 'manual', perPath: {} }) {
  const byPath = {};
  for (const s of sources) {
    for (const [path, file] of Object.entries(s.files)) {
      (byPath[path] ||= []).push({ name: s.name, append: file.append });
    }
  }
  const collisions = classifyCollisions(sources);
  const clean = [];
  const conflicts = [];
  for (const [path] of Object.entries(byPath)) {
    if (!collisions[path]) { clean.push(path); continue; }
    const decision = resolvePolicy(path, collisions[path], policy);
    if (decision.action === 'manual') conflicts.push({ path, providers: collisions[path] });
    else clean.push(path);
  }
  return { clean: clean.sort(), conflicts };
}
```

- [ ] **Step 2 (parity test):** In `tests/unit/compose.test.mjs`, add (ensure `planMerge` is imported):
```js
describe('planMerge (parite chemins-seuls avec resolveMerge)', () => {
  const ff = (content, append = false) => ({ content, append });
  const strip = (sources) => sources.map((s) => ({
    name: s.name,
    files: Object.fromEntries(Object.entries(s.files).map(([p, fl]) => [p, { append: fl.append }])),
  }));
  it('memes clean/conflits (no-collision, manual, resolu, append)', () => {
    const sources = [
      { name: 'A', files: { 'a.txt': ff('a'), 'r.txt': ff('a'), 'g.txt': ff('a'), 'n.md': ff('x') } },
      { name: 'B', files: { 'b.txt': ff('b'), 'r.txt': ff('b'), 'g.txt': ff('b'), 'n.md': ff('y', true) } },
    ];
    const policy = { default: 'manual', perPath: { 'g.txt': 'prefer:B' } };
    const full = resolveMerge(sources, policy);
    const plan = planMerge(strip(sources), policy);
    expect(plan.clean).toEqual(Object.keys(full.files).sort());
    expect(plan.conflicts).toEqual(full.conflicts);
  });
});
```
Run `npx vitest run tests/unit/compose.test.mjs` → PASS.

- [ ] **Step 3 (bin readSourcePaths):** In `bin/fuse.mjs`, add after `readSource`:
```js
// Variante chemins-seuls (pour merge --dry-run) : pas de lecture de contenu.
export function readSourcePaths(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    files[target] = { append };
  }
  return { name, files };
}
```
And import `planMerge`: change the compose import to `import { resolveMerge, planMerge } from '../src/compose.mjs';`.

- [ ] **Step 4 (cmdMerge dry-run):** In `bin/fuse.mjs` `cmdMerge`, RESTRUCTURE so the full `readSource` happens only in the non-dry-run branch, and the dry-run uses `readSourcePaths` + `planMerge`. Replace the body after the `opts.pairs.length < 2` guard with:
```js
  const parsed = opts.pairs.map((arg) => {
    const eq = arg.indexOf('=');
    return eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [basename(arg), arg];
  });
  const policy = { default: opts.policy, perPath: opts.policyPaths };

  if (opts.dryRun) {
    const sources = parsed.map(([name, p]) => readSourcePaths(name, resolve(p)));
    const { clean, conflicts } = planMerge(sources, policy);
    for (const path of clean) console.log(`clean    ${path}`);
    for (const c of conflicts) console.log(`conflict ${c.path} (${c.providers.join(', ')})`);
    console.log(`\n${clean.length} clean, ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}.`);
    process.exit(conflicts.length ? 1 : 0);
  }

  try {
    const sources = parsed.map(([name, p]) => readSource(name, resolve(p)));
    const parentsMeta = Object.fromEntries(parsed.map(([name, p]) =>
      [name, deriveParentMeta(resolve(p), { upstreamUrl: opts.urls[name], pin: opts.pins[name] })]));
    const { written } = runMerge({ sources, policy, dest: resolve(opts.out), dryRun: false, parentsMeta });
    console.log(`Fusion ecrite dans ${resolve(opts.out)} (${written} fichiers + fusion.json).`);
  } catch (e) { console.error(e.message); process.exit(1); }
```
(Keep the exact French strings already in the file — match the existing `Fusion écrite` accent. Only the read strategy changes.)

- [ ] **Step 5 (main-guard):** In `bin/fuse.mjs`, change the last line to guard against undefined argv[1]:
```js
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
```

- [ ] **Step 6 (readSourcePaths test):** In `tests/e2e/merge.test.mjs`, import `readSourcePaths` and add to the `readSource` describe:
```js
  it('readSourcePaths : chemins seuls, sans contenu, saute les artefacts', () => {
    const dir = makeRepo('A', { 'src/x.txt': 'x', 'node_modules/d/i.js': 'j', 'NOTES.md.append': 'n' });
    const s = readSourcePaths('A', dir);
    expect(s.files['src/x.txt']).toEqual({ append: false });
    expect(s.files['NOTES.md']).toEqual({ append: true });
    expect(s.files['node_modules/d/i.js']).toBeUndefined();
    expect('content' in s.files['src/x.txt']).toBe(false);
  });
```

- [ ] **Step 7:** `node --check bin/fuse.mjs` ; `npm test` → all green (~107). Also verify the dry-run output is unchanged via a manual check on small fixtures if convenient. **Commit** `perf(fuse): paths-only dry-run (planMerge + readSourcePaths); guard main argv`

---

## Task F2: ideate — lecture sélective des fichiers meta

**Files:** Modify `bin/fuse.mjs`, `tests/e2e/merge.test.mjs` (or `tests/e2e/ideate.test.mjs`)

- [ ] **Step 1 (bin readSourceMeta):** In `bin/fuse.mjs`, add after `readSourcePaths`:
```js
// Variante "meta" (pour ideate) : tous les chemins, mais contenu uniquement des fichiers
// que le scan exploite (package.json -> commandes ; README/AGENTS -> But). Les autres : ''.
const IDEATE_META = new Set(['package.json', 'README.md', 'AGENTS.md']);
export function readSourceMeta(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    files[target] = { content: IDEATE_META.has(target) ? readFileSync(join(dir, rel), 'utf8') : '', append };
  }
  return { name, files };
}
```

- [ ] **Step 2 (cmdIdeate):** In `bin/fuse.mjs` `cmdIdeate`, change the source read from `readSource(name, resolve(p))` to `readSourceMeta(name, resolve(p))`. (Nothing else changes — `runIdeate`/`scanTree`/`overlap` work on the meta sources: all paths present as keys, content present for meta files.)

- [ ] **Step 3 (test):** In `tests/e2e/merge.test.mjs` (import `readSourceMeta`) or `ideate.test.mjs`, add:
```js
  it('readSourceMeta : contenu des fichiers meta seulement', () => {
    const dir = makeRepo('A', { 'package.json': '{"scripts":{"test":"vitest"}}', 'README.md': '# T\n\nLe but.', 'src/x.txt': 'xxx' });
    const s = readSourceMeta('A', dir);
    expect(s.files['package.json'].content).toContain('vitest');
    expect(s.files['README.md'].content).toContain('Le but.');
    expect(s.files['src/x.txt']).toEqual({ content: '', append: false }); // contenu non lu
  });
```
(If added to `ideate.test.mjs`, define a local `makeRepo` like the one there or import from a shared helper; simplest is to add it in `merge.test.mjs` which already has `makeRepo`.)

- [ ] **Step 4 (validation ideate inchangé):** Confirm `scanTree` via meta-sources gives the same stacks/features/purpose as a full read. Add to `tests/unit/scan.test.mjs` is NOT needed (scan already tested); instead rely on the existing ideate e2e + the manual re-dogfood in F3.

- [ ] **Step 5:** `node --check bin/fuse.mjs` ; `npm test` → green (~108). **Commit** `perf(fuse): ideate reads only meta files (package.json/README/AGENTS), paths otherwise`

---

## Task F3: docs + re-dogfood (mesure)

**Files:** Modify `CHANGELOG.md`, `docs/roadmap.md`, `AGENTS.md`

- [ ] **Step 1:** `CHANGELOG.md` `[Unreleased] > Added` append:
```markdown
- Perf : `merge --dry-run` ne lit que les chemins (`planMerge`/`readSourcePaths`) ; `fuse ideate` ne lit que les fichiers meta (`package.json`/`README`/`AGENTS`). Sortie inchangée.
```
- [ ] **Step 2:** `docs/roadmap.md` — ajouter après `E` :
```
  F    Perf (lectures selectives)           SHIPPED    A-E         ~0.5j
```
- [ ] **Step 3:** `AGENTS.md` — sous Conventions, ajouter : `- Perf : ideate/merge --dry-run lisent les chemins (et les fichiers meta pour ideate), pas tout le contenu ; le merge reel lit tout (readSource).`
- [ ] **Step 4 (re-dogfood, manuel, ne pas committer la sortie) :**
```bash
time node bin/fuse.mjs merge --dry-run fcc=../free-claude-code hr=../headroom crew=../crewAI > /dev/null
time node bin/fuse.mjs ideate fcc=../free-claude-code hr=../headroom crew=../crewAI --out tmp/dogfood-f.md
# Comparer aux ~secondes d'avant ; verifier la sortie identique (5062 clean, 16 conflits ; memes "But")
```
Reporter les temps avant/après. `tmp/` gitignoré.
- [ ] **Step 5:** `npm test` → green. **Commit** `docs: mark Phase F shipped (selective-read perf)`

---

## Self-review
**Couverture spec :** ADR-F1 → planMerge + readSourcePaths + dry-run rewire + parité ✓ · ADR-F2 → readSourceMeta + cmdIdeate ✓ · ADR-F3 → garde argv[1] ✓. DoD : tous items + re-dogfood mesure.
**Invariant clé :** sortie de `merge --dry-run` et `ideate` STRICTEMENT identique (planMerge.clean trié == Object.keys(resolveMerge.files) trié ; meta-read donne les mêmes scans). Parité testée.
**Cohérence des types :** `readSourcePaths → {name, files:{[p]:{append}}}` (sans content) ; `planMerge(sources, policy) → {clean:[], conflicts:[{path,providers}]}` ; `readSourceMeta → {name, files:{[p]:{content,append}}}` (content '' hors meta). `readSource` (complet) inchangé. classifyCollisions/resolvePolicy consomment `.append`/providers (pas de content) → compatibles chemins-seuls.
