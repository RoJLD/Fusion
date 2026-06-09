# AI agent context for Fusion

`Fusion` est un CLI Node ESM zéro-dépendance (`fuse`) qui fusionne 2+ repos parents
en un produit enfant reconstructible, et (Phase C) le garde synchronisé avec chaque
parent comme upstream. 3e sommet de l'écosystème de Robin (repo-template / fork-cohabitation / Fusion).

## File layout
- `bin/fuse.mjs` — CLI (merge [--dry-run])
- `src/manifest.mjs` — contrat `fusion.json`
- `src/provenance.mjs` — vocabulaire d'origine (`from:` / `merged:` / `fusion`)
- `src/conflict.mjs` — décision de collision inter-parents
- `src/compose.mjs` — merge pur N-sources
- `tests/` — unit + parity (golden) + e2e

## Common commands
- `npm test` — Vitest
- `node bin/fuse.mjs merge --dry-run <name=path>...` — rapport par fichier

## Conventions
- Commit : Conventional Commits (`feat(scope): …`)
- Spec avant plan (voir `docs/specs/`), ADRs numérotés avec `## Revisit if`
- `notes/` gitignored ; logique pure séparée de l'I/O (testabilité)

## Don'ts
- Ne pas fusionner silencieusement un conflit (défaut = `manual` + rapport)
- Ne pas ajouter de dépendance runtime sans ADR
