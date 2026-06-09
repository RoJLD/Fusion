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
