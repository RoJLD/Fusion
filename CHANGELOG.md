# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/). Versions : [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Squelette tier-2-node + configuration Vitest.
- `fusion.json` : contrat de manifeste (validate / normalize / load / write).
- Vocabulaire de provenance (`from:` / `merged:` / `fusion`) + requêtes.
- Détection de collision inter-parents + politiques (`manual` / `append` / `prefer:<name>`).
- Moteur de merge pur N-sources (`resolveMerge`).
- Commande `fuse merge [--dry-run]` : rapport par fichier + écriture de l'enfant + `fusion.json`.
- Capture des `upstreamUrl`/`pin` par parent au `merge` (auto via git + surcharges `--url`/`--pin`) — `fusion.json` re-chargeable.
- Cohabitation multi-upstream : `fuse watch <parent>|--all|--due` (releases), `fuse drift [<parent>]` (dérive vs parent@pin), `fuse bump <parent> <tag>` (dry-run go/no-go par re-merge).
- Durcissement sécurité des appels git (validation ref/url anti-injection, `protocol.ext.allow=never`, pas de suivi de symlink).
- Idéation : `fuse ideate <name=path>… [--out <f>]` — dossier de synergie déterministe (capacités par parent, complémentarité, recouvrements, prompt agent). Lecture seule des parents.
- CI GitHub Actions (matrice Node 20/22, `npm ci` + `npm test`).
- Conteneurisation (`Dockerfile` + `deploy/` : k8s CronJob, docker-compose, cron/systemd) pour `fuse watch --due --child` planifié.
- Exemple dogfood (`examples/dogfood.mjs`) : pipeline `ideate → merge dry-run` sur les parents canoniques.
- Politiques de conflit par-chemin (`--policy-path <relpath>=<rule>`) + `prefer:<parent>` global gracieux (laisse les conflits hors-parent au lieu de planter).
- Veille : tags sans préfixe `v` (ex. `1.14.7`) + `tagPattern` optionnel par parent dans `fusion.json` (validé).
- `fuse ideate` : détection du « But » ignore HTML/badges/liens (1re ligne de prose).
- Sécurité : `walk` saute les artefacts de build (`node_modules`/`.venv`/`__pycache__`/`target`…) ; `tagPattern` garde-fou.
- Perf : `merge --dry-run` ne lit que les chemins (`planMerge`/`readSourcePaths`) et `fuse ideate` que les fichiers meta (`package.json`/`README`/`AGENTS`) — sur 3 repos (~5100 fichiers), ~4.5s→~0.5s et ~0.8s, sortie inchangée. Le merge réel lit tout (`readSource`).
