# Fusion — Roadmap

**Date** : 2026-06-09 · **Auteur** : Robin Denis

> Document stratégique vivant. Design : `docs/specs/2026-06-09-repo-fusion-design.md`.

## Overview

```
Phase  Description                          Status     Depends on  Effort
─────────────────────────────────────────────────────────────────────────
  A    Socle + manifeste                    SHIPPED    —           ~1j
  B    Moteur de fusion (compose+conflict)  SHIPPED    A           ~2-3j
  C    Cohabitation multi-upstream          SHIPPED    A,B         ~2j
  D    Idéation (fuse ideate)               SHIPPED    A,B         ~1-2j
  Z    Cross-cutting + dogfood              SHIPPED    A-D         ~1j
  E    Durcissement usabilité (dogfood)     SHIPPED    A-Z         ~1j
  F    Perf (lectures sélectives)           SHIPPED    A-E         ~0.5j
```

## Out-of-scope (voir spec §11)
- Auto-merge des conflits · génération d'idées autonome · port Python/Ruby · GUI · > 2 parents en v1
