# Spec — Fusion Phase F : perf (lectures sélectives)

**Date** : 2026-06-10 · **Auteur** : Robin Denis
**Statut** : DESIGN — autorisé (« attaque la perf »), après A→Z+E (SHIPPED)
**Référence** : follow-up #5 du dogfood

> Phase de performance. Ne change aucun comportement observable ; supprime des
> lectures de fichiers inutiles sur `ideate` et `merge --dry-run`.

---

## 1. Contexte (mesuré)

Sur les 3 repos du dogfood (~5100 fichiers) :
- `walk` (chemins seuls) : **303 ms**
- `readSource` (lit tout le contenu) : **4535 ms** (~15× ; bien pire à froid — le run initial à 34 s était cache disque froid).

Or :
- `ideate` n'utilise le **contenu** que de ~3 fichiers (`package.json` pour les commandes,
  `README.md`/`AGENTS.md` pour le « But ») ; tout le reste de l'analyse (stacks, features,
  ext, topDirs, recouvrement) est **basé sur les chemins**.
- `merge --dry-run` (le rapport) n'a besoin **que des chemins** : conflits = collisions de
  chemins + politique ; le contenu n'est requis que pour **écrire** l'enfant (merge réel).

`readSource` (lecture intégrale) reste justifié pour le **merge réel** (il faut écrire les fichiers)
et pour `runDogfood` (exemple). On l'optimise là où le contenu est inutile.

## 2. Décisions (ADRs)

### ADR-F1 — `merge --dry-run` : planification par chemins seuls
Nouvelle fonction **pure** `planMerge(sources, policy)` → `{ clean: string[], conflicts: [{path, providers}] }`
qui calcule les mêmes décisions que `resolveMerge` (collisions + politique) **sans toucher au
contenu**. Le CLI dry-run lit des sources **chemins-seuls** (`readSourcePaths`) et appelle
`planMerge`. Le merge réel garde `resolveMerge` (contenu). Test de **parité** : sur des sources
identiques, l'ensemble `planMerge.clean` == `Object.keys(resolveMerge.files)` et les `conflicts` coïncident.

### ADR-F2 — `ideate` : lecture sélective des fichiers « meta »
Nouvelle fonction `readSourceMeta(name, dir)` : tous les **chemins** (avec le flag `append`) mais le
**contenu uniquement** pour `package.json` / `README.md` / `AGENTS.md` (racine). Les autres ont
`content: ''`. `scanTree` et `overlap` fonctionnent inchangés (clés présentes pour les chemins,
contenu présent pour les meta). `cmdIdeate` utilise `readSourceMeta` au lieu de `readSource`.

### ADR-F3 — Robustesse : garde du `main`-guard
`if (import.meta.url === pathToFileURL(process.argv[1]).href)` plante si `process.argv[1]` est
indéfini (import en contexte `-e`). On garde : `if (process.argv[1] && …)`.

## 3. Fichiers touchés

```
src/compose.mjs   # + planMerge (pur, chemins seuls)
bin/fuse.mjs      # + readSourcePaths, readSourceMeta ; cmdMerge dry-run -> planMerge ; cmdIdeate -> readSourceMeta ; garde argv[1]
tests/...         # parité planMerge/resolveMerge ; readSourcePaths/readSourceMeta ; (ideate/dry-run inchangés fonctionnellement)
```

`readSource` (lecture intégrale) **inchangé** — toujours utilisé par le merge réel et `runDogfood`.

## 4. Tests minimum

- **planMerge (parité)** : pour des sources avec contenu, `resolveMerge` → `files`/`conflicts` ;
  en retirant le contenu (chemins+append), `planMerge` → `clean`/`conflicts` ; vérifier
  `clean.sort()` == `Object.keys(files).sort()` et mêmes conflits (chemins+providers). Couvrir
  no-collision, collision manual (conflit), collision résolue (clean), `.append` (clean).
- **readSourcePaths** : renvoie les chemins (+ `.append` détecté), sans `content`, en sautant les artefacts (WALK_IGNORE).
- **readSourceMeta** : contenu présent pour `package.json`/`README.md`/`AGENTS.md`, vide ('') pour les autres ; chemins tous présents ; `scanTree` via `sourceToTree` donne les mêmes stacks/features qu'avec un read complet.
- **garde argv[1]** : import du module ne plante pas (déjà exercé indirectement par tous les tests qui importent bin/fuse.mjs sous vitest — process.argv[1] = vitest).

## 5. Definition of « done »

- [ ] `planMerge` pur + test de parité avec `resolveMerge`.
- [ ] `readSourcePaths` (chemins seuls) + `merge --dry-run` l'utilise → aucune lecture de contenu.
- [ ] `readSourceMeta` (meta-only) + `cmdIdeate` l'utilise.
- [ ] `main`-guard protégé contre `process.argv[1]` indéfini.
- [ ] Tests verts ; sortie de `merge --dry-run` et `ideate` **identique** à avant (mêmes lignes).
- [ ] CHANGELOG ; roadmap F = SHIPPED ; AGENTS.md (note perf si utile).
- [ ] Re-dogfood : mesurer `ideate` et `merge --dry-run` (attendu : de ~secondes/contenu à ~chemins-seuls).

## 6. Hors-scope

| Item | Pourquoi | Reconsidérer si |
|---|---|---|
| Lecture paresseuse pour le merge **réel** | Il faut le contenu pour écrire | Streaming si fichiers énormes |
| Optimiser `runDogfood` | Exemple ; garde le pipeline complet honnête | — |
| Cache disque / parallélisation des lectures | `walk` 303 ms suffit ; gains marginaux | Repos > 50k fichiers |
| Changer la forme `{content, append}` (getters paresseux) | Trop invasif vs séparer chemins/contenu | — |
