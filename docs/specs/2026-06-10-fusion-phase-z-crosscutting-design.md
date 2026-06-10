# Spec — Fusion Phase Z : transverse (CI, conteneurisation, dogfood)

**Date** : 2026-06-10 · **Auteur** : Robin Denis
**Statut** : DESIGN — autorisé (« Phase Z complète »), après A+B+C+D (SHIPPED)
**Référence** : `docs/specs/2026-06-09-repo-fusion-design.md` §7 (phase Z)

> Phase transverse : ne livre pas de nouvelle capacité produit, mais l'outillage
> autour (CI, déploiement planifié) + une **preuve end-to-end** sur de vrais repos.

---

## 1. Objectif & cadrage honnête

Trois volets :

- **Z.1 CI** — GitHub Actions (matrice Node, `npm ci`, `npm test`) sur push/PR `main`.
- **Z.2 Conteneurisation** — `Dockerfile` + recettes `deploy/` (k8s CronJob, docker-compose,
  cron/systemd) pour exécuter **`fuse watch --due --child <enfant>`** planifié, réutilisées
  et adaptées de `fork-cohabitation`.
- **Z.3 Dogfood (exemple)** — un script + doc qui exécute le pipeline **`ideate → merge
  (dry-run) → watch`** sur le couple canonique `repo-template` + `fork-cohabitation`,
  prouvant que Fusion tourne sur de vrais repos.

**Mise au point (anti-surpromesse)** : le dogfood **ne régénère PAS Fusion**. L'enfant de
repo-template + fork-cohabitation ne serait pas Fusion (le code de Fusion est neuf, pas un
merge des deux parents). Le dogfood est une **démonstration du pipeline**, pas un oracle de
reconstructibilité littérale. La reconstructibilité est déjà prouvée par l'invariant testé
en A+B (provenance + `fusion.json`), pas par Z.

## 2. Décisions (ADRs)

### ADR-Z1 — `fuse watch --due` planifié opère sur un enfant monté
Contrairement à `cohabit` (registre `repos.json` + `bootstrap` clonant les repos suivis),
`fuse watch --due --child <dir>` lit le `fusion.json` de l'**enfant** ; les parents sont
clonés à la demande par `parent-ref` (durci). Le conteneur **n'a pas de `bootstrap`** :
l'enfant vit sur un volume (`/work/child`), monté ou cloné hors-scope. Entrypoint = exec direct.

### ADR-Z2 — Réutiliser les recettes de fork-cohabitation, adaptées
On copie la structure `deploy/` (k8s/docker-compose/cron) et le `Dockerfile` de
fork-cohabitation, en remplaçant `cohabit watch --due` (+ `COHABIT_REGISTRY`) par
`fuse watch --due --child /work/child`. Pas de réinvention.

### ADR-Z3 — Le dogfood est un exemple exécutable + doc, pas un test CI
Le script `examples/dogfood.mjs` dépend de `../repo-template` et `../fork-cohabitation`
présents localement — non garantis en CI. Donc : (a) un cœur `runDogfood(specs)` **testé sur
fixtures** (preuve que le pipeline compose), (b) un script CLI qui, par défaut, vise les deux
parents canoniques pour un run manuel, (c) `examples/README.md` documentant le run + le cadrage honnête.

## 3. Fichiers

```
.github/workflows/ci.yml         # Z.1 : matrice Node 20/22, npm ci, npm test
Dockerfile                       # Z.2 : node:22-slim + git, copie bin/src, entrypoint
.dockerignore
deploy/
├── entrypoint.sh                # exec node bin/fuse.mjs "$@" (pas de bootstrap)
├── README.md                    # guide de déploiement
├── docker-compose/docker-compose.yml
├── kubernetes/{cronjob.yaml,pvc.yaml}
└── crontab/{fuse-watch.sh,fuse-watch.service,fuse-watch.timer,crontab.example}
examples/
├── dogfood.mjs                  # Z.3 : runDogfood(specs) exporté + CLI (défaut: les 2 parents)
└── README.md                    # walkthrough + cadrage honnête
tests/e2e/dogfood.test.mjs       # runDogfood sur fixtures
tests/unit/infra.test.mjs        # CI/Docker/deploy : fichiers présents + contenu clé
```

## 4. Contrats

```
runDogfood(specs) → { dossier, merge:{ clean:number, conflicts:string[] } }
// specs : [{ name, path }] ; lit via readSource, ideate (markdown), merge dry-run (clean/conflits).
```

## 5. Tests minimum

- **infra** (`tests/unit/infra.test.mjs`) : `ci.yml` contient la matrice + `npm test` ;
  `Dockerfile` copie bin/src + ENTRYPOINT ; `deploy/kubernetes/cronjob.yaml` et le compose
  référencent `fuse` + `watch`/`--due` ; `entrypoint.sh` exec `bin/fuse.mjs`.
- **dogfood** (`tests/e2e/dogfood.test.mjs`) : `runDogfood` sur 2 fixtures (un node, un
  powershell, avec un fichier partagé) → `dossier` non vide citant les stacks + `merge.clean`
  > 0 et `merge.conflicts` contient le fichier partagé (collision en `manual`).

## 6. Definition of « done »

- [ ] `.github/workflows/ci.yml` (Node 20/22, npm ci, npm test).
- [ ] `Dockerfile` + `.dockerignore` + `deploy/entrypoint.sh` (exec fuse, pas de bootstrap).
- [ ] `deploy/` : compose + k8s (cronjob+pvc) + crontab/systemd, tous sur `fuse watch --due --child`.
- [ ] `deploy/README.md` guide de déploiement.
- [ ] `examples/dogfood.mjs` (`runDogfood` exporté + CLI défaut sur les 2 parents) + `examples/README.md` (cadrage honnête).
- [ ] Tests infra + dogfood au vert ; CHANGELOG ; roadmap Z = SHIPPED ; AGENTS.md (deploy + examples).

## 7. Hors-scope

| Item | Pourquoi pas | Reconsidérer si |
|---|---|---|
| Régénérer Fusion depuis ses parents | Le code de Fusion est neuf, pas un merge | — (faux objectif) |
| `fuse bootstrap` (clone d'enfant) | L'enfant est monté ; clonage hors conteneur | Besoin cluster réel |
| Publication d'image (ghcr push) | Build local suffit ; pas de release pipeline ici | Release publique demandée |
| Dogfood en CI | Dépend de repos locaux absents en CI | Fixtures publiées |
