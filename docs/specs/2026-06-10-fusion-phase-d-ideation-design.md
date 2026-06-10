# Spec — Fusion Phase D : idéation / synergie (`fuse ideate`)

**Date** : 2026-06-10 (création, immuable)
**Auteur** : Robin Denis
**Statut** : DESIGN — autorisé (« allons y »), implémenté après A+B+C (SHIPPED)
**Référence** : `docs/specs/2026-06-09-repo-fusion-design.md` §6A

> Sous-projet de l'architecture validée. Place la **première** étape du workflow
> produit (idéation) — buildée après le moteur car elle dépend du scan/provenance.

---

## 1. Contexte & objectif

Le workflow produit est `ideate → merge → cohabit`. A+B (merge) et C (cohabit) sont
livrés. Phase D livre **`fuse ideate`** : analyser N parents pour faire émerger l'idée
de produit enfant, AVANT de fusionner.

`fuse ideate <name=path>… [--out <dossier.md>]` produit un **dossier de synergie**
déterministe : inventaire de capacités par parent, matrice de complémentarité (où A
comble B), recouvrements (chemins partagés = candidats fusion / risques conflit), et
une section **prompt prêt-à-coller** pour qu'un agent (Claude) en tire 2-3 thèses de
produit. La thèse retenue alimentera `fusion.json.idea` au `merge`.

## 2. Décisions (ADRs)

### ADR-D1 — Déterministe vs créatif : on n'outille que le déterministe
Le CLI reste zéro-dépendance, sans appel LLM. `fuse ideate` produit un **rapport
factuel** (signaux extraits des arbres) + un **prompt** structuré. La synthèse créative
(les thèses) reste à l'humain / à un agent qui lit le dossier. On ne simule pas
l'intelligence ; on prépare le terrain. **Revisit if** : intégration d'un provider LLM explicitement demandée.

### ADR-D2 — Scan purement déterministe sur l'arbre en mémoire
Le scan opère sur un `tree = { [path]: content }` (réutilise `readSource`/lecture
disque côté CLI). Signaux : stacks (node/python/rust/go/powershell), features
(ci, tests, docs, containerized, agents-md), commandes déclarées (scripts npm /
cibles Makefile), répertoires de tête, histogramme d'extensions, « purpose » (1er
paragraphe de README/AGENTS.md). Pur → testable sans I/O.

### ADR-D3 — Synergie = complémentarité + recouvrement, par paires
- **Complémentarité** : capacités présentes chez l'un et pas l'autre (`onlyA`/`onlyB`/`shared`).
- **Recouvrement** : chemins identiques entre deux arbres = candidats fusion ET risques
  de conflit (cohérent avec `classifyCollisions` du moteur). Calculé par paires.
Le dossier agrège per-parent + paires.

### ADR-D4 — Sortie = dossier markdown (pas d'effet de bord destructif)
`fuse ideate` écrit un markdown (`--out`, défaut : stdout). Il ne modifie aucun parent,
n'écrit pas de `fusion.json`. C'est une lecture seule des parents + un fichier de sortie.

## 3. Modules

```
src/ideate/
├── scan.mjs        # PUR : scanTree(name, tree) → descripteur de capacités
└── synergy.mjs     # PUR : complementarity / overlap / synergyDossier (markdown)
bin/fuse.mjs        # + sous-commande `ideate` (lecture parents → scan → synergy → dossier)
tests/
├── unit/scan.test.mjs
├── unit/synergy.test.mjs
└── e2e/ideate.test.mjs
```

Séparation pur/I-O maintenue : scan + synergy sont purs (testés sur arbres en mémoire) ;
la lecture disque + l'écriture du dossier vivent dans `bin/fuse.mjs`.

## 4. Contrats

```
scanTree(name, tree) → {
  name, fileCount, ext:{[ext]:n}, topDirs:[...], stacks:[...], features:[...],
  commands:[...], purpose:string
}
complementarity(scanA, scanB) → { onlyA:[...], onlyB:[...], shared:[...] }
overlap(treeA, treeB) → [paths partagés triés]
synergyDossier(scans, pairs) → markdown   // pairs:[{a,b,complementarity,overlap}]
```

## 5. Tests minimum

- **scan** : détection stacks (node via package.json, powershell via *.ps1…), features
  (ci/tests/docs/containerized/agents-md), extraction des scripts npm, purpose = 1er
  paragraphe non-titre.
- **synergy** : complementarity (onlyA/onlyB/shared), overlap (chemins partagés),
  dossier markdown contient les sections attendues + le prompt.
- **e2e** : `fuse ideate A=<repoA> B=<repoB> --out <f.md>` écrit un dossier non vide
  citant les deux parents, leurs stacks, et les recouvrements ; n'écrit rien d'autre.

## 6. Definition of « done »

- [ ] `src/ideate/scan.mjs` pur + testé.
- [ ] `src/ideate/synergy.mjs` pur (complementarity/overlap/synergyDossier) + testé.
- [ ] `fuse ideate <name=path>… [--out <f>]` lit les parents, écrit/affiche le dossier ; lecture seule.
- [ ] Le dossier contient : résumé par parent, complémentarité par paire, recouvrements, prompt agent.
- [ ] Tests unit + e2e au vert ; CHANGELOG `[Unreleased]` ; roadmap D = SHIPPED ; AGENTS.md mis à jour.

## 7. Hors-scope

| Item | Pourquoi pas | Reconsidérer si |
|---|---|---|
| Génération autonome des thèses (LLM) | Zéro-dep, pas d'appel modèle | Provider LLM demandé |
| Analyse sémantique du code (AST, graphe) | Le scan déterministe suffit à amorcer l'idéation | Besoin d'un graphe de symboles (cf. gitnexus) |
| Écriture de `fusion.json` par `ideate` | `ideate` est lecture seule ; `merge` écrit | — |
| > 2 parents | Paires testées à N=2 ; logique reste générique | Besoin réel d'un 3e parent |
