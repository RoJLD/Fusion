# Spec — Fusion : template de fusion de repos vers un produit enfant

**Date** : 2026-06-09 (date de création, immuable)
**Auteur** : Robin Denis
**Statut** : DESIGN VALIDÉ (brainstorming) — prêt pour `writing-plans` sur Phase A + B
**Supersedes** : —

> Document de design issu du brainstorming. NON un plan d'implémentation
> (celui-ci suivra par phase). NON un changelog. C'est la conception
> d'ensemble + le périmètre de la première tranche livrable.

---

## 1. Contexte et motivation

Robin maintient deux outils complémentaires, déjà liés par une lignée :

- **`repo-template`** — scaffolder PowerShell. Modèle `enfant = tier(1|2|3) + addons[*]`,
  recipes pré-cuites. Moteur de merge non-destructif (overlay tier-3, addons,
  convention `*.append`, placeholders `{{…}}`). Auto-description via
  `.repo-template-answers.json`. Forte intégration agents IA (AGENTS.md canonique).
- **`fork-cohabitation`** — CLI Node ESM zéro-dépendance (`cohabit`). Modèle de
  cohabitation `fork = upstream@pin + additiveDiff + inplaceDiff`. Commandes
  `drift` / `bump` (dry-run go/no-go) / `watch` (release plus récente) + `bootstrap`.
  Config par-repo + registre central `repos.json`. Déploiement cluster (k8s/cron).

**Insight de lignée** : `fork-cohabitation` possède un `.repo-template-answers.json`
(tier 2, node) — c'est **déjà un enfant de `repo-template`**. Les deux repos sont
donc deux sommets d'un même système :

```
repo-template      = NAISSANCE        (1 → 1 nouveau repo)
fork-cohabitation  = SYNCHRONISATION  (1 fork ← 1 upstream)
Fusion (ce projet) = FUSION           (N parents → 1 enfant, puis enfant ← N upstreams)
```

**Besoin** : un outil qui, à partir de 2+ repos, fait émerger un **produit enfant**
nouveau (synergie / idée neuve), le construit par fusion réelle des arbres source,
et garde l'enfant **synchronisé** avec chaque parent traité comme upstream
(cohabitation multi-upstream). Trois étapes, dans l'ordre d'usage :

```
0. IDÉATION    → analyser les N parents, faire émerger l'idée d'enfant
1. FUSION CODE → fusionner réellement les arbres source en une base buildable
2. COHABITATION→ garder l'enfant synchronisé avec chaque parent (multi-upstream, patch-sur-pin)
```

---

## 2. État de l'art / positionnement

Le compositeur (cookiecutter / copier / cookie-composer / Nx generators) sait
**naître** un repo depuis un template. Les outils de fork (git subtree/submodule,
`copier update`, Renovate/Dependabot) savent **suivre un upstream**. Aucun outil
courant ne traite le cas **N parents → 1 enfant reconstructible + suivi
multi-upstream**. Fusion occupe ce créneau en **synthétisant les deux moteurs que
Robin possède déjà**, plutôt qu'en réinventant.

### Le wedge

Outil Node ESM zéro-dépendance, cross-platform, dry-run-first. Pas de service, pas
de lock-in. L'enfant reste auto-descriptif (`fusion.json`) et reconstructible.

### Ce que Fusion n'est PAS

- Pas un résolveur de conflits magique (on détecte, on rapporte, l'humain tranche —
  héritage du go/no-go de `cohabit bump`).
- Pas un gestionnaire de monorepo.
- Pas un générateur d'idées autonome : l'idéation outille le **scan déterministe** ;
  la synthèse créative reste IA-assistée / humaine.

---

## 3. Décisions d'architecture

### D1 — Fondation : Node ESM (étendre `cohabit`, porter le merge)

La cohabitation multi-upstream est le morceau le plus neuf/difficile ; `fork-cohabitation`
l'a déjà en Node pur testé, et le multi-upstream est une extension naturelle de son
registre. Le moteur de merge de `repo-template` est simple à porter en Node. Une seule
stack, cross-platform (PowerShell serait Windows-only — rédhibitoire pour un outil
CI/conteneur). **Revisit if** : un consommateur Python-only l'exige.

### D2 — Approche : outil `fuse` autonome (« 3e frère »)

Nouveau repo `Fusion`, **bootstrappé depuis `repo-template`** (tier 2, node) — il
dogfoode la lignée. CLI `fuse` calquant la forme de `cohabit`. Réutilise les fonctions
pures de `fork-cohabitation` (vendorisées + généralisées). Alternatives rejetées :
absorber la fusion dans l'existant (la fusion deviendrait une feature éparpillée, pas
un produit) ; méta-orchestrateur polyglotte (fragilité shell-out + re-Windows-only).
**Revisit if** : la duplication vendorisée devient coûteuse à maintenir → dépendance directe.

### D3 — Conflits inter-parents : conservateur par défaut

Quand deux parents fournissent le même chemin : politique `prefer:<parent>` / `append` /
`merge3` (si ancêtre commun) / `manual`. **Défaut = `manual` + rapport**, calqué sur le
go/no-go de `cohabit bump`. On ne fusionne jamais silencieusement un conflit.

---

## 4. Modèle conceptuel

### L'équation de fusion

```
enfant = ⊕(parentᵢ @ pinᵢ)  +  couche-de-fusion
```

- `parentᵢ @ pinᵢ` — chaque parent épinglé à une version stable, suivi comme upstream.
- `⊕` — opérateur de composition : merge non-destructif de repo-template généralisé à
  N sources + politique de conflit (D3).
- `couche-de-fusion` — code/idée neuf, propre à l'enfant (la synergie).

### L'invariant de reconstructibilité

```
enfant  ≡  replay(parents @ pins)  ⊕  couche-de-fusion
```

L'enfant est **reconstructible** depuis ses parents épinglés + sa couche neuve. C'est
la généralisation de la discipline de cohabitation : auditabilité, re-synchronisation,
bump par-parent en découlent.

### Provenance + manifeste `fusion.json`

Chaque fichier de l'enfant porte une origine :

| Provenance | Sens | Au bump d'un parent |
|---|---|---|
| `from:parentA` | repris tel quel de A | suit dérive/bump de A |
| `merged:[A,B]` | combiné de plusieurs parents | **re-merge** + re-vérif conflit |
| `fusion` | neuf, propre à l'enfant | jamais synchronisé d'un parent |

Le manifeste `fusion.json` unifie `.repo-template-answers.json` (qu'a-t-on composé) +
`repos.json` (quels upstreams suivre) :

```json
{
  "schema_version": 1,
  "idea": "thèse produit en une ligne, issue de l'idéation",
  "parents": [
    { "name": "repoA", "upstreamUrl": "...", "pin": "v1.2.0", "cadence": "weekly",
      "additiveDiff": "patches/repoA-additive.diff", "inplaceDiff": "patches/repoA-inplace.diff" },
    { "name": "repoB", "upstreamUrl": "...", "pin": "v3.0.1", "cadence": "monthly" }
  ],
  "provenance": { "src/x.mjs": "from:repoA", "src/y.mjs": "merged:[repoA,repoB]" },
  "fusionLayer": ["src/synergy/**"]
}
```

---

## 5. Structure du repo `Fusion`

Bootstrappé depuis repo-template (tier 2, node) :

```
Fusion/
├── bin/fuse.mjs              # CLI : ideate | merge | drift | bump | watch
├── src/
│   ├── ideate.mjs            # analyse de synergie (scan déterministe + hook IA)
│   ├── compose.mjs           # merge N-sources non-destructif (port repo-template)
│   ├── conflict.mjs          # détection + politique de conflit inter-parents
│   ├── manifest.mjs          # lecture/écriture/validation de fusion.json
│   ├── provenance.mjs        # helpers carte de provenance
│   └── cohabit/              # cohabitation multi-upstream
│       ├── registry.mjs      #   registre étendu : N parents par enfant
│       ├── drift.mjs         #   (fonctions pures réutilisées de fork-cohabitation)
│       ├── bump.mjs          #   + re-merge des fichiers `merged:` au bump
│       └── release-watch.mjs
├── templates/child/          # scaffold injecté dans chaque enfant (fusion.json stub, bloc AGENTS.md, cibles Makefile)
├── tests/{unit,parity}/      # oracle de parité hérité de fork-cohabitation
├── deploy/                   # conteneurisation réutilisée de fork-cohabitation (k8s/cron)
├── docs/{roadmap,decisions,specs}/
└── AGENTS.md / CLAUDE.md / GEMINI.md / CODEX.md
```

**Réutilisation de fork-cohabitation** : vendoriser ses fonctions pures
(`drift`/`bump`/`release-watch`/`config`/`registry`) dans `src/cohabit/`, puis
généraliser mono→multi-upstream. Zéro-dépendance préservé.

---

## 6. Sous-systèmes

### A — Idéation (`fuse ideate <repoA> <repoB> …`)

Sépare le **déterministe** (testable) du **créatif** (IA/humain) :

- **Scan déterministe** → inventaire de capacités par parent (depuis AGENTS.md / README /
  layout), matrice de complémentarité (où A comble B), recouvrements (où A et B dupliquent
  = candidats fusion + risques conflit).
- **Couche créative** → émet `docs/specs/…-synergie.md` + un prompt structuré pour Claude →
  2-3 thèses de produit enfant classées. La thèse retenue alimente `fusion.json.idea` et la
  roadmap de l'enfant.

### B — Moteur de fusion (`fuse merge`) — cœur « fusion de code source »

- `compose.mjs` : port Node du merge de repo-template, généralisé à N sources dans un ordre
  déclaré ; sémantique `*.append` + placeholders préservés.
- `conflict.mjs` : politique D3 (`prefer` / `append` / `merge3` / `manual`).
- **`fuse merge --dry-run`** d'abord → rapport par fichier `clean` / `conflict` / `fail`
  (philosophie dry-run de cohabit). Puis écrit `fusion.json` + les diffs par-parent
  (additive + inplace) pour permettre le replay.

### C — Cohabitation multi-upstream

Généralise fork-cohabitation : `cohabitation.config.json`→1 upstream devient
`fusion.json`→N parents.

- `fuse drift` = drift par parent · `fuse watch --all/--due` = veille par parent
  (cadence/registre réutilisés) · `fuse bump <parent> <tag>` = dry-run d'un parent +
  **re-merge** des fichiers `merged:` impliquant ce parent (la nouveauté).
- Le `deploy/` de fork-cohabitation (k8s CronJob / cron / systemd) porte tel quel.

---

## 7. Découpage en phases

**Tension d'ordre** : « idéation d'abord » vaut pour l'**ordre produit**
(ideate→merge→cohabit) ; pour **construire l'outil**, l'idéation dépend des primitives de
scan/provenance, donc l'ordre de build inverse les deux premières étapes.

```
Ordre PRODUIT (usage)  :  ideate → merge → cohabit
Ordre BUILD (chantier) :  socle+moteur → cohabit → ideate
```

| Phase | Contenu | Dépend de | Effort |
|---|---|---|---|
| **A — Socle + manifeste** | Repo bootstrappé (tier 2, node), schéma `fusion.json`, `manifest.mjs`, `provenance.mjs`, vendorisation des fonctions pures de fork-cohabitation | — | ~1j |
| **B — Moteur de fusion** | `compose.mjs` (merge N-sources) + `conflict.mjs` + `fuse merge --dry-run` + rapport | A | ~2-3j |
| **C — Cohabitation multi-upstream** | `drift`/`bump`/`watch` par-parent + re-merge des `merged:` au bump | A, B | ~2j |
| **D — Idéation** | `fuse ideate` : scan déterministe + dossier de synergie + hook IA | A, B | ~1-2j |
| **Z — Cross-cutting** | CI réutilisé, conteneurisation réutilisée, **dogfood** : re-fusionner repo-template + fork-cohabitation → reproduire Fusion (oracle de reconstructibilité) | A–D | ~1j |

Le **dogfood (Z)** est l'oracle ultime : si Fusion se re-génère depuis ses deux propres
parents, l'invariant de reconstructibilité est prouvé en vrai.

---

## 8. Périmètre du premier spec/plan : Phase A + B

- **Noyau irréductible** : « fusionner réellement les arbres source » + manifeste
  auto-descriptif.
- **Dé-risque tôt** la partie neuve (merge N-sources + conflits inter-parents + provenance) ;
  tout le reste s'y branche.
- **Livrable testable** : `fuse merge --dry-run repoA repoB` → rapport par fichier ;
  `fuse merge repoA repoB` → enfant avec `fusion.json` valide + diffs par-parent.

Phases C et D : chacune dans son propre cycle spec→plan→implémentation.

---

## 9. Tests minimum (Phase A + B)

- **Unit** : `manifest.mjs` (round-trip + validation schéma), `provenance.mjs` (tag par
  origine), `compose.mjs` (merge 2 sources sans conflit, `*.append`, placeholders),
  `conflict.mjs` (détection même-chemin, chaque politique).
- **Parité** : `compose.mjs` reproduit le comportement de `Copy-AddonTree` de repo-template
  sur un cas fixture (oracle de parité, comme fork-cohabitation vs gitnexus).
- **Bout-en-bout** : `fuse merge --dry-run` sur deux fixtures → rapport attendu ;
  `fuse merge` → arborescence enfant + `fusion.json` conformes.

---

## 10. Définition de « done » (Phase A + B)

- [ ] Repo `Fusion` bootstrappé depuis repo-template (tier 2, node), `.repo-template-answers.json` présent.
- [ ] Schéma `fusion.json` documenté + `manifest.mjs` valide/écrit/relit.
- [ ] `provenance.mjs` tague chaque fichier (`from:` / `merged:` / `fusion`).
- [ ] `compose.mjs` fusionne N sources (≥2) avec `*.append` + placeholders.
- [ ] `conflict.mjs` détecte les collisions + applique les 4 politiques.
- [ ] `fuse merge --dry-run` produit un rapport par fichier `clean/conflict/fail`.
- [ ] `fuse merge` écrit l'enfant + `fusion.json` + diffs par-parent.
- [ ] Tests unit + parité + bout-en-bout au vert.
- [ ] CHANGELOG `[Unreleased]` à jour ; roadmap reflète A=SHIPPED.

---

## 11. Hors-scope (appendice anti-dérive)

| Item | Pourquoi pas | Reconsidérer si |
|---|---|---|
| Auto-merge des conflits | Trop risqué ; l'humain tranche (héritage cohabit) | 0 conflit sur 5 dry-runs consécutifs pour un couple de parents |
| Génération d'idées autonome | L'idéation outille le scan ; la synthèse reste IA/humaine | — |
| Port Python/Ruby | Node ESM est la cible | Demande d'un consommateur Python-only |
| GUI / dashboard web | CLI suffit | Plusieurs utilisateurs non-CLI |
| > 2 parents en première version | A+B se valide d'abord à N=2 | Phase C stable à N=2 |
