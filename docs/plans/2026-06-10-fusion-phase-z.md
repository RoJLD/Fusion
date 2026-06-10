# Fusion — Phase Z Implementation Plan (CI, conteneurisation, dogfood)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`).

**Goal:** Outillage transverse — CI GitHub Actions, conteneurisation pour `fuse watch --due` planifié (réutilisée de fork-cohabitation), et un exemple dogfood exécutable prouvant le pipeline sur de vrais repos.

**Architecture:** Fichiers déclaratifs (CI/Docker/deploy) + un module `examples/dogfood.mjs` (cœur `runDogfood` testable). Réf : `docs/specs/2026-06-10-fusion-phase-z-crosscutting-design.md` (ADR-Z1..Z3). `.gitattributes` impose LF. ASCII quotes comme délimiteurs.

**Dépend de :** A+B+C+D (SHIPPED). `bin/fuse.mjs` exporte `readSource`, `runIdeate`, `runMerge`.

**Cadrage honnête :** le dogfood **ne régénère pas Fusion** — c'est une démonstration du pipeline `ideate→merge dry-run`, pas un oracle de reconstructibilité.

---

## Task Z1: CI GitHub Actions

**Files:** Create `.github/workflows/ci.yml`, `tests/unit/infra.test.mjs`

- [ ] **Step 1: Create `.github/workflows/ci.yml`** (repris de fork-cohabitation)
```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    name: Test (Node ${{ matrix.node-version }})
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node-version: ["20.x", "22.x"]
    steps:
      - uses: actions/checkout@v4
      - name: Set up Node ${{ matrix.node-version }}
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node-version }}
          cache: npm
      - name: Install dependencies
        run: npm ci
      - name: Run tests
        run: npm test
```

- [ ] **Step 2: Write `tests/unit/infra.test.mjs`** (CI assertions ; les blocs Docker/deploy sont ajoutés en Z2)
```js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

describe('CI', () => {
  it('ci.yml : matrice Node 20/22 + npm ci + npm test', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('npm ci');
    expect(ci).toContain('npm test');
    expect(ci).toContain('20.x');
    expect(ci).toContain('22.x');
  });
});
```

- [ ] **Step 3: Run** `npx vitest run tests/unit/infra.test.mjs` → PASS. Then `npm test` → all green.
- [ ] **Step 4: Commit** `ci: GitHub Actions Node matrix (npm ci + npm test)`

---

## Task Z2: conteneurisation + recettes deploy

**Files:** Create `Dockerfile`, `.dockerignore`, `deploy/entrypoint.sh`, `deploy/README.md`, `deploy/docker-compose/docker-compose.yml`, `deploy/kubernetes/cronjob.yaml`, `deploy/kubernetes/pvc.yaml`, `deploy/crontab/{fuse-watch.sh,crontab.example,fuse-watch.service,fuse-watch.timer}`. Modify `tests/unit/infra.test.mjs`.

- [ ] **Step 1: `Dockerfile`**
```dockerfile
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY bin/ ./bin/
COPY src/ ./src/
COPY deploy/entrypoint.sh ./deploy/entrypoint.sh
RUN chmod +x ./deploy/entrypoint.sh
# L'enfant fusionné (avec son fusion.json) vit sur un volume inscriptible monté en /work/child.
# Les parents upstream sont clonés à la demande par fuse (parent-ref).
ENTRYPOINT ["/app/deploy/entrypoint.sh"]
CMD ["watch", "--due", "--child", "/work/child"]
```

- [ ] **Step 2: `.dockerignore`**
```
node_modules
tests
docs
examples
.git
.github
*.log
```

- [ ] **Step 3: `deploy/entrypoint.sh`**
```sh
#!/bin/sh
# Lance le CLI fuse. Pas de bootstrap : l'enfant (avec fusion.json) est monté en /work/child ;
# les parents upstream sont clonés à la demande par fuse (parent-ref, durci).
set -e
exec node /app/bin/fuse.mjs "$@"
```

- [ ] **Step 4: `deploy/docker-compose/docker-compose.yml`**
```yaml
# Lance `fuse watch --due` sur l'enfant monté, a la demande ou via cron hote :
#   docker compose -f deploy/docker-compose/docker-compose.yml run --rm fuse
# Le volume `work` doit contenir l'enfant fusionne (avec fusion.json) sous child/.
services:
  fuse:
    build:
      context: ../..
      dockerfile: Dockerfile
    image: fusion:dev
    volumes:
      - work:/work
    # commande par defaut = ["watch","--due","--child","/work/child"] (CMD de l'image)
volumes:
  work:
```

- [ ] **Step 5: `deploy/kubernetes/cronjob.yaml`**
```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: fuse-watch
spec:
  schedule: "0 6 * * *"          # quotidien 06:00 ; le gating fin par parent est fait par --due
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 0
      template:
        spec:
          restartPolicy: Never
          containers:
            - name: fuse
              image: ghcr.io/rojld/fusion:latest
              args: ["watch", "--due", "--child", "/work/child"]   # exit 10 = release plus recente
              volumeMounts:
                - name: work
                  mountPath: /work
          volumes:
            - name: work
              persistentVolumeClaim:
                claimName: fuse-work
```

- [ ] **Step 6: `deploy/kubernetes/pvc.yaml`**
```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: fuse-work
spec:
  accessModes: ["ReadWriteOnce"]
  resources:
    requests:
      storage: 1Gi
```

- [ ] **Step 7: `deploy/crontab/fuse-watch.sh`**
```sh
#!/bin/sh
# Veille planifiee des parents d'un enfant fusionne. A appeler par cron/systemd.
# Usage : FUSION_CHILD=/srv/child fuse-watch.sh
set -e
CHILD="${FUSION_CHILD:-/work/child}"
exec node "$(dirname "$0")/../../bin/fuse.mjs" watch --due --child "$CHILD"
```

- [ ] **Step 8: `deploy/crontab/crontab.example`**
```
# Veille quotidienne 06:00 des parents de l'enfant fusionne ; exit 10 = alerte.
0 6 * * *  FUSION_CHILD=/srv/child /opt/fusion/deploy/crontab/fuse-watch.sh >> /var/log/fuse-watch.log 2>&1
```

- [ ] **Step 9: `deploy/crontab/fuse-watch.service`**
```ini
[Unit]
Description=Fusion — veille des releases upstream des parents (fuse watch --due)
After=network-online.target

[Service]
Type=oneshot
Environment=FUSION_CHILD=/srv/child
ExecStart=/opt/fusion/deploy/crontab/fuse-watch.sh
```

- [ ] **Step 10: `deploy/crontab/fuse-watch.timer`**
```ini
[Unit]
Description=Planifie la veille Fusion quotidienne

[Timer]
OnCalendar=*-*-* 06:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

- [ ] **Step 11: `deploy/README.md`**
```markdown
# Déploiement — `fuse watch --due` planifié

Surveille les releases upstream des parents d'un **enfant fusionné** (lit son
`fusion.json`). Trois recettes ; toutes lancent `fuse watch --due --child <dir>`.
L'enfant (avec `fusion.json`) doit être présent sur le volume monté ; les parents
upstream sont clonés à la demande par `fuse` (aucun `bootstrap` requis).

Codes de sortie : `0` à jour · `10` une release stable plus récente existe (alerte) · `2` erreur.

## Kubernetes (CronJob)
```bash
kubectl apply -f deploy/kubernetes/pvc.yaml
kubectl apply -f deploy/kubernetes/cronjob.yaml
```

## Docker Compose + cron hôte
```bash
docker compose -f deploy/docker-compose/docker-compose.yml run --rm fuse
```

## crontab / systemd
Voir `deploy/crontab/` : `fuse-watch.sh` (+ `crontab.example`, ou `fuse-watch.service`/`.timer`).
```

- [ ] **Step 12: Extend `tests/unit/infra.test.mjs`** — append:
```js
describe('conteneurisation + deploy', () => {
  it('Dockerfile copie bin/src + entrypoint', () => {
    const d = read('Dockerfile');
    expect(d).toContain('COPY bin/');
    expect(d).toContain('COPY src/');
    expect(d).toContain('entrypoint.sh');
  });
  it('entrypoint exec fuse, sans bootstrap', () => {
    const e = read('deploy/entrypoint.sh');
    expect(e).toContain('bin/fuse.mjs');
    expect(e).not.toContain('bootstrap');
  });
  it('les recettes deploy ciblent fuse watch --due --child', () => {
    const k8s = read('deploy/kubernetes/cronjob.yaml');
    expect(k8s).toContain('--due');
    expect(k8s).toContain('--child');
    expect(read('deploy/docker-compose/docker-compose.yml')).toContain('fusion');
    expect(read('deploy/crontab/fuse-watch.sh')).toContain('watch --due');
  });
});
```

- [ ] **Step 13: Run** `npm test` → all green. **Commit** `feat(deploy): containerization + scheduled watch recipes (adapted from fork-cohabitation)`

---

## Task Z3: dogfood example

**Files:** Create `examples/dogfood.mjs`, `examples/README.md`, `tests/e2e/dogfood.test.mjs`

- [ ] **Step 1: Failing test** `tests/e2e/dogfood.test.mjs`
```js
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runDogfood } from '../../examples/dogfood.mjs';

const dirs = [];
afterEach(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); dirs.length = 0; });
function makeRepo(files) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-dogfood-')); dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, content);
  }
  return dir;
}

describe('runDogfood', () => {
  it('produit un dossier + un merge dry-run signalant le conflit du fichier partagé', () => {
    const a = makeRepo({ 'package.json': '{"scripts":{"test":"vitest"}}', 'a.txt': 'A', 'README.md': '# A\n\nNode.' });
    const b = makeRepo({ 'bootstrap.ps1': 'param()', 'b.txt': 'B', 'README.md': '# B\n\nPS.' });
    const { dossier, merge } = runDogfood([{ name: 'A', path: a }, { name: 'B', path: b }]);
    expect(dossier).toContain('Dossier de synergie');
    expect(merge.clean).toBeGreaterThan(0);
    expect(merge.conflicts).toContain('README.md');
  });
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement** `examples/dogfood.mjs` (PAS de shebang ; importé par le test)
```js
// Dogfood : exécute le pipeline ideate -> merge (dry-run) sur un couple de parents.
// NB : ne régénère PAS Fusion (le code de Fusion est neuf, pas un merge). C'est une
// démonstration du pipeline sur de vrais repos, pas un oracle de reconstructibilité.
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSource, runIdeate, runMerge } from '../bin/fuse.mjs';

// specs : [{ name, path }] → { dossier, merge:{ clean, conflicts } }
export function runDogfood(specs) {
  const sources = specs.map((s) => readSource(s.name, s.path));
  const { markdown } = runIdeate(sources);
  const { files, conflicts } = runMerge({ sources, policy: { default: 'manual', perPath: {} }, dest: null, dryRun: true });
  return { dossier: markdown, merge: { clean: Object.keys(files).length, conflicts: conflicts.map((c) => c.path) } };
}

function parseSpec(arg) {
  const eq = arg.indexOf('=');
  return eq >= 0 ? { name: arg.slice(0, eq), path: resolve(arg.slice(eq + 1)) } : { name: basename(arg), path: resolve(arg) };
}

function main(argv) {
  const specs = (argv.length ? argv : ['repo-template=../repo-template', 'fork-cohabitation=../fork-cohabitation']).map(parseSpec);
  const { dossier, merge } = runDogfood(specs);
  console.log(dossier);
  console.log(`\n--- merge dry-run : ${merge.clean} clean, ${merge.conflicts.length} conflit(s) ---`);
  for (const c of merge.conflicts) console.log(`conflict ${c}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
```

- [ ] **Step 4: Run, expect PASS** `npx vitest run tests/e2e/dogfood.test.mjs`
- [ ] **Step 5: `examples/README.md`**
```markdown
# Dogfood — le pipeline Fusion sur ses propres parents

Démonstration end-to-end de `ideate -> merge (dry-run)` sur le couple canonique
`repo-template` + `fork-cohabitation` (les deux parents dont Fusion s'inspire).

```bash
node examples/dogfood.mjs
# ou un autre couple :
node examples/dogfood.mjs A=../repoA B=../repoB
```

Affiche le **dossier de synergie** (capacités, complémentarité, recouvrements, prompt agent)
puis un **rapport de merge dry-run** (fichiers clean / conflits).

**Cadrage honnête** : ceci **ne régénère pas Fusion**. L'enfant de ces deux parents ne serait
pas Fusion — le code de Fusion est neuf, pas un merge des deux. Le dogfood prouve que le
**pipeline** tourne sur de vrais repos ; la reconstructibilité, elle, est garantie par
l'invariant provenance + `fusion.json` (testé en Phase A+B).
```

- [ ] **Step 6: Run** `npm test` → all green. Manual smoke: `node examples/dogfood.mjs` (depuis la racine) affiche dossier + rapport.
- [ ] **Step 7: Commit** `feat(examples): dogfood pipeline demo (ideate + merge dry-run) on canonical parents`

---

## Task Z4: docs + clôture

**Files:** Modify `CHANGELOG.md`, `docs/roadmap.md`, `AGENTS.md`

- [ ] **Step 1:** `CHANGELOG.md` `[Unreleased] > Added` append:
```markdown
- CI GitHub Actions (matrice Node 20/22, `npm ci` + `npm test`).
- Conteneurisation (`Dockerfile` + `deploy/` : k8s CronJob, docker-compose, cron/systemd) pour `fuse watch --due --child` planifié.
- Exemple dogfood (`examples/dogfood.mjs`) : pipeline `ideate → merge dry-run` sur les parents canoniques.
```
- [ ] **Step 2:** `docs/roadmap.md` — `Z` → `SHIPPED` :
```
  Z    Cross-cutting + dogfood              SHIPPED    A-D         ~1j
```
- [ ] **Step 3:** `AGENTS.md` — sous File layout ajouter `- `deploy/` — conteneurisation + recettes watch planifié` et `- `examples/` — dogfood (pipeline sur de vrais repos)`. Sous Common commands ajouter `- `node examples/dogfood.mjs [A=path B=path]` — démo pipeline ideate→merge`.
- [ ] **Step 4:** `npm test` → green. **Commit** `docs: mark Phase Z shipped (CI + containerization + dogfood)`

---

## Self-review
**Couverture spec :** ADR-Z1 (watch --due --child, pas de bootstrap) → entrypoint + recettes ✓ · ADR-Z2 (réutilisation fork-cohabitation) → Dockerfile/deploy adaptés ✓ · ADR-Z3 (dogfood = exemple testé sur fixtures, pas CI, cadrage honnête) → runDogfood + dogfood.test + README honnête ✓. DoD : CI/Docker/deploy/examples/tests/docs tous mappés.
**Placeholders :** aucun. **Encodage :** commentaires accentués dans contenu de chaîne (OK UTF-8) ; `examples/dogfood.mjs` SANS shebang (importé par test) ; pas de quote typographique en délimiteur.
**Cohérence des types :** `runDogfood(specs:[{name,path}]) → {dossier, merge:{clean, conflicts:[]}}` ; réutilise `readSource`/`runIdeate`/`runMerge` (dryRun) inchangés. Le test infra lit les fichiers via chemin relatif à la racine du repo (fileURLToPath).
