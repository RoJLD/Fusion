# Fusion

Outil de **fusion de repos** vers un produit enfant : à partir de 2+ parents,
fusionne les arbres source en une base buildable, garde l'enfant auto-descriptif
(`fusion.json`) et reconstructible, et (Phase C) le synchronise avec chaque parent
traité comme upstream (cohabitation multi-upstream).

3e sommet du système : `repo-template` (naître) · `fork-cohabitation` (suivre) ·
`Fusion` (fusionner).

Design : [docs/specs/2026-06-09-repo-fusion-design.md](docs/specs/2026-06-09-repo-fusion-design.md).

## Usage (Phase A+B)

```bash
npm ci
npm test
node bin/fuse.mjs merge --dry-run repoA=../repoA repoB=../repoB
node bin/fuse.mjs merge --out ../child repoA=../repoA repoB=../repoB
```

## Licence

[MIT](LICENSE).
