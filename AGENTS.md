# AI agent context for Fusion

`Fusion` est un CLI Node ESM zéro-dépendance (`fuse`) qui fusionne 2+ repos parents
en un produit enfant reconstructible, et le garde synchronisé avec chaque parent
comme upstream (cohabitation multi-upstream). 3e sommet de l'écosystème de Robin
(repo-template / fork-cohabitation / Fusion).

## File layout
- `bin/fuse.mjs` — CLI (ideate / merge / watch / drift / bump) + I/O disque
- `src/manifest.mjs` — contrat `fusion.json`
- `src/provenance.mjs` — vocabulaire d'origine (`from:` / `merged:` / `fusion`)
- `src/conflict.mjs` — décision de collision inter-parents
- `src/compose.mjs` — merge pur N-sources
- `src/ideate/` — idéation : `scan` (capacités déterministes) + `synergy` (complémentarité/recouvrement/dossier)
- `src/cohabit/` — cohabitation multi-upstream : `release-watch` (semver), `cadence`, `parent-ref` (git I/O), `drift`, `bump`
- `deploy/` — conteneurisation + recettes `fuse watch --due` planifié (k8s/compose/cron)
- `examples/` — dogfood : pipeline sur de vrais repos (`dogfood.mjs`)
- `tests/` — unit + parity (golden) + e2e (intégration git via fixtures)

## Common commands
- `npm test` — Vitest
- `node bin/fuse.mjs ideate <name=path>... [--out <f>]` — dossier de synergie (idéation)
- `node bin/fuse.mjs merge [--dry-run] [--policy <rule>] [--policy-path <relpath>=<rule>]... <name=path>...` — fusion + rapport (politiques par-chemin ; `prefer:<parent>` global gracieux)
- `node bin/fuse.mjs watch <parent>|--all|--due --child <enfant>` — veille de releases par parent
- `node bin/fuse.mjs drift [<parent>] --child <enfant>` — dérive vs parent@pin
- `node bin/fuse.mjs bump <parent> <tag> --child <enfant>` — dry-run go/no-go (re-merge)
- `node examples/dogfood.mjs [A=path B=path]` — démo pipeline ideate→merge sur de vrais repos

## Conventions
- Commit : Conventional Commits (`feat(scope): …`)
- Spec avant plan (voir `docs/specs/`), ADRs numérotés avec `## Revisit if`
- `notes/` gitignored ; logique pure séparée de l'I/O (testabilité)
- `fusion.json` : un parent accepte un `tagPattern` optionnel (regex, défaut `v?\d+\.\d+\.\d+`) pour la veille
- Perf : `ideate` lit les fichiers meta (`readSourceMeta`), `merge --dry-run` les chemins seuls (`readSourcePaths`/`planMerge`) ; seul le merge réel lit tout (`readSource`)

## Don'ts
- Ne pas fusionner silencieusement un conflit (défaut = `manual` + rapport)
- Ne pas ajouter de dépendance runtime sans ADR
