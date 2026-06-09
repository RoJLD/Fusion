# Spec — Fusion Phase C : cohabitation multi-upstream

**Date** : 2026-06-09 (création, immuable)
**Auteur** : Robin Denis
**Statut** : DESIGN — en attente de validation avant plan/implémentation
**Supersedes** : — · **Référence** : `docs/specs/2026-06-09-repo-fusion-design.md` §6C

> Sous-projet de l'architecture validée. NON un plan. C'est la conception de la
> Phase C + ses décisions (ADRs). Implémentée après A+B (SHIPPED).

---

## 1. Contexte

Phase A+B a livré : un enfant **reconstructible** (`enfant = ⊕(parents) + couche-de-fusion`)
avec un manifeste `fusion.json` (provenance par fichier) et `fuse merge [--dry-run]`.
Phase C réalise la moitié manquante de la promesse « **tout en intégrant la cohabitation** » :
garder l'enfant **synchronisé** avec chacun de ses N parents, traités comme upstreams.

C'est la généralisation **mono→multi-upstream** de `fork-cohabitation` : là où un fork
suit 1 upstream via 2 diffs, l'enfant suit N parents via sa **provenance**.

## 2. Objectif

Trois commandes par-parent, calquées sur le contrat conservateur de `cohabit` :

- `fuse watch <parent>|--all|--due` — une release stable plus récente que le pin existe-t-elle ?
- `fuse drift [<parent>]` — les fichiers de l'enfant issus d'un parent correspondent-ils encore
  au parent à son pin ? (dérive locale)
- `fuse bump <parent> <tag>` — dry-run go/no-go : re-fusionner le parent à `tag`, rapport
  par fichier `clean`/`conflict`/`fail`.

Plus la **fermeture du round-trip** `fusion.json` (suivi #1 de la revue A+B) : capturer des
`upstreamUrl`/`pin` valides au `merge`, sinon drift/bump n'ont aucune référence.

## 3. Décisions d'architecture (ADRs)

### ADR-C1 — Pin & upstream capturés au `merge` (ferme le round-trip)
À `fuse merge`, pour chaque parent on **dérive** depuis son dépôt local :
- `upstreamUrl` ← `git -C <parent> remote get-url origin` (sinon `''` + avertissement)
- `pin` ← `git -C <parent> describe --tags --abbrev=0` (sinon le SHA court de HEAD)

Surcharges CLI : `--url <name>=<url>` et `--pin <name>=<ref>`. Conséquence : le `fusion.json`
produit est **re-chargeable** par `loadManifest` (plus d'`upstreamUrl` vide).
**Revisit if** : un parent sans remote ni tag devient courant → autoriser un pin de type SHA validé par le schéma.

### ADR-C2 — Référence parent = clone upstream@pin en cache jetable
drift/bump obtiennent le contenu « parent à son pin » via un **clone** de `upstreamUrl` au
ref voulu dans un répertoire temporaire (comme `cloneDir` de fork-cohabitation). Pas de
dépendance au working-copy local du parent (qui peut avoir bougé). `bump` clone à `tag`.
**Revisit if** : le coût réseau devient gênant → cache persistant indexé par (url, ref).

### ADR-C3 — `drift` est une comparaison de contenu *consciente de la provenance*
Pas de fichiers `.diff` (modèle fork-cohabitation abandonné ici). Pour un parent P, pour
chaque fichier de l'enfant dont la provenance inclut P (`from:P` ou `merged:[…P…]`) :
comparer le contenu de l'enfant au contenu de P@pin.
- `from:P` divergent → **dérive** (l'enfant a édité localement un fichier censé venir de P).
- fichier `from:P` absent du parent@pin → **dérive** (le parent a supprimé/déplacé).
- `merged:` : signalé comme `info` (divergence attendue — fichier combiné), pas une dérive bloquante.
Sortie : `{ drifted, reports:[{file, parent, kind:'changed'|'missing'|'merged-info'}] }`. Exit 0 propre / 1 dérive.

### ADR-C4 — `bump` ré-utilise `resolveMerge`, pas `git apply`
Pour P@tag : on recompose les fichiers impliquant P en rejouant **le moteur de fusion de
Fusion** (`resolveMerge`) avec le contenu de P@tag + le contenu des autres parents à leur pin.
Rapport par fichier :
- `clean` — le re-merge donne un résultat sans conflit ;
- `conflict` — collision non résolue par la politique (défaut `manual`) ;
- `fail` — fichier introuvable dans P@tag (supprimé en amont) ou erreur d'accès.
Dry-run **uniquement** (jamais d'écriture) — porte go/no-go, contrat conservateur hérité.
Format de rapport réutilisé de `formatBumpReport`.
**Revisit if** : 0 conflit sur 5 bumps consécutifs d'un parent → envisager un mode apply réel (hors-scope actuel).

### ADR-C5 — Le « registre » multi-parent EST `fusion.json`
Pas de `repos.json` séparé. `watch --all` itère `fusion.json.parents` ; `watch --due` filtre
par `cadence` (par-parent, défaut `weekly`) + un horodatage `lastWatch` écrit dans `fusion.json`.
On réutilise la logique de cadence/échéance de `fork-cohabitation/src/registry.mjs`.

## 4. Réutilisation explicite de fork-cohabitation

| Source | Réutilisation |
|---|---|
| `release-watch.mjs` : `parseStableTags`, `cmpSemver`, `compareToLatest` | **vendorisées quasi verbatim** dans `src/cohabit/release-watch.mjs` (pin lu depuis fusion.json, pas un pinFile) |
| `bump.mjs` : `formatBumpReport` | **réutilisé** (format `{file, layer/parent, status}`) |
| `registry.mjs` : `cadenceDays`, `isDue`, `dueRepos` | **adaptés** à `fusion.json.parents` |
| `drift.mjs`, `bump.mjs` (mécanisme git-apply) | **NON réutilisés** — remplacés par provenance + resolveMerge |

Zéro dépendance runtime préservé.

## 5. Modules (structure cible)

```
src/cohabit/
├── release-watch.mjs   # pur : parseStableTags / cmpSemver / compareToLatest (vendorisé)
├── cadence.mjs         # pur : cadenceDays / isDue / dueParents (adapté de registry.mjs)
├── parent-ref.mjs      # I/O : clone upstream@ref en tmp ; lecture du contenu d'un parent@pin
├── drift.mjs           # drift conscient de la provenance (pur core + thin git via parent-ref)
└── bump.mjs            # re-merge dry-run via resolveMerge + formatBumpReport
bin/fuse.mjs            # + sous-commandes watch / drift / bump ; merge gagne --url/--pin + capture ADR-C1
```

Séparation pur/I/O maintenue : la logique décidable (comparaison, semver, cadence, re-merge)
est pure et testée ; les appels `git`/réseau sont isolés dans `parent-ref.mjs` et les drivers.

## 6. Tests minimum

- **Unit purs** : `release-watch` (déjà couvert côté oracle — re-tester `compareToLatest` multi-parent),
  `cadence` (échéance par cadence), le **core de drift** (comparaison de maps de contenu →
  changed/missing/merged-info), le **core de bump** (re-merge → clean/conflict/fail à partir de
  contenus injectés, sans git).
- **Intégration git** : un helper de fixture crée des dépôts git locaux temporaires avec tags
  (`git init`/commit/tag), pour exercer `parent-ref` (clone@ref) et le bout-en-bout `watch`/`drift`/`bump`.
- **Round-trip** : `fuse merge` (ADR-C1) → `fusion.json` re-chargé par `loadManifest` sans erreur
  (upstreamUrl/pin non vides), puis `fuse drift` propre immédiatement après un merge (aucune dérive).

## 7. Definition of « done »

- [ ] `fuse merge` capture upstreamUrl/pin par parent (auto + surcharges `--url`/`--pin`) ; `fusion.json` re-chargeable.
- [ ] `src/cohabit/release-watch.mjs` vendorisé + `fuse watch <parent>|--all|--due` (exit 0/10/2 comme cohabit).
- [ ] `src/cohabit/cadence.mjs` + `lastWatch` par parent dans `fusion.json` (watch --due).
- [ ] `src/cohabit/parent-ref.mjs` clone upstream@ref en tmp et lit le contenu.
- [ ] `src/cohabit/drift.mjs` + `fuse drift [<parent>]` (exit 0 propre / 1 dérive).
- [ ] `src/cohabit/bump.mjs` + `fuse bump <parent> <tag>` (dry-run, rapport clean/conflict/fail, n'écrit rien).
- [ ] Tests unit purs + intégration git + round-trip au vert.
- [ ] CHANGELOG `[Unreleased]` ; roadmap C = SHIPPED.

## 8. Hors-scope (appendice anti-dérive)

| Item | Pourquoi pas | Reconsidérer si |
|---|---|---|
| `bump` apply réel (écriture) | Trop risqué ; l'humain tranche sur le rapport | 0 conflit sur 5 dry-runs d'un parent |
| Politique `merge3` | Nécessite un ancêtre commun ; non requis par bump (resolveMerge suffit) | Demande concrète |
| Fichiers binaires | Lecture UTF-8 (suivi A+B, orthogonal) | Parent à assets binaires onboardé |
| Cache de clones persistant | tmp jetable suffit à l'échelle actuelle | Coût réseau mesurable |
| `> 2` parents | A+B validé à N=2 ; C garde N générique mais testé à N=2 | Besoin réel d'un 3e parent |
