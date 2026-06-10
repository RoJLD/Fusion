# Spec — Fusion Phase E : durcissement d'usabilité (follow-ups de dogfooding)

**Date** : 2026-06-10 · **Auteur** : Robin Denis
**Statut** : DESIGN — autorisé (« Phase E »), après A→Z (SHIPPED)
**Référence** : findings du dogfood sur `free-claude-code` + `headroom` + `crewAI`

> Phase corrective issue d'un usage réel. Ne change pas l'architecture ; rend la
> fusion multi-parents réellement utilisable et la veille robuste aux schémas de tag réels.

---

## 1. Contexte (ce que le dogfood a montré)

Le pipeline `ideate → merge → watch` a tourné sur 3 vrais repos (5078 fichiers), mais :
1. `--policy prefer:<parent>` **global plante** si un conflit n'implique pas ce parent (vu :
   `.python-version` (fcc,crew) n'est pas fourni par `hr`). → fusion multi-parents inutilisable
   sans politiques par-chemin.
2. La **veille par tag est figée** sur `v\d+\.\d+\.\d+` : crewAI tague sans `v` (`1.14.7`) → inerte.
3. Le **« But »** capté est la 1ère ligne non-titre = HTML `<div align="center">` des READMEs.

(Le finding #1 « walk ingère les artefacts » a déjà été corrigé en amont — `WALK_IGNORE`.)

## 2. Décisions (ADRs)

### ADR-E1 — `prefer:` global gracieux + politiques par-chemin sur le CLI
- L'engine (`conflict.resolvePolicy`) supporte déjà `policy.perPath`. On l'expose au CLI via
  **`--policy-path <relpath>=<rule>`** (répétable). `policy = { default: --policy, perPath: {…} }`.
- **Sémantique révisée** : un `prefer:X` venant du **défaut global** et non applicable à un chemin
  (X n'est pas fournisseur) **laisse le chemin en conflit** (manuel) au lieu de lever. Un `prefer:X`
  **explicite par-chemin** non applicable **lève** (erreur de config assumée). Ainsi
  `--policy prefer:hr` résout tous les conflits impliquant hr et signale les autres, sans planter.
**Revisit if** : besoin d'un `--policy-file <json>` pour de gros mappings.

### ADR-E2 — Veille robuste : tags sans `v` + `tagPattern` par parent
- Par défaut, le matching accepte un **`v` optionnel** (`v?\d+\.\d+\.\d+`) → couvre crewAI (`1.14.7`).
- `compareToLatest` filtre les tags via `isSemver` (déjà `v?`-aware) et ne force plus le préfixe `v`.
- Un parent de `fusion.json` peut porter un **`tagPattern`** optionnel (regex, groupe 1 = version)
  pour les schémas exotiques. Défaut : `v?\d+\.\d+\.\d+`.
- **Hors-scope** : comparer un **pin de pré-release** (ex. `1.14.7a3`) reste non-comparable
  (`comparable:false`) — on ne suit pas depuis une alpha. C'est correct.
**Revisit if** : demande de suivi de pré-releases.

### ADR-E3 — « But » = première ligne de prose
`firstParagraph` saute : titres (`#`), HTML (`<…`), badges/images (`![`, `[![`), lignes-lien seules.
Retourne la première ligne de prose réelle.

## 3. Fichiers touchés

```
src/conflict.mjs        # resolvePolicy : défaut prefer non-applicable → manual ; perPath explicite → throw
src/cohabit/release-watch.mjs  # parseStableTags(out, tagPattern?) ; compareToLatest filtre via isSemver, sans forcer v
src/cohabit/parent-ref.mjs     # remoteTags(url, tagPattern?)
src/ideate/scan.mjs     # firstParagraph : skip heading/HTML/badge/lien
bin/fuse.mjs            # parseArgs : --policy-path répétable ; cmdMerge : policy.perPath ; runWatch : passe p.tagPattern
tests/...               # maj + nouveaux cas
```

`fusion.json` : le champ optionnel `tagPattern` par parent passe déjà par `normalizeManifest`
(spread `...p`) — aucune migration de schéma requise ; documenté seulement.

## 4. Tests minimum

- **conflict** : défaut `prefer:C` non-fournisseur → `manual` (CHANGÉ) ; perPath `prefer:C` non-fournisseur → throw ; perPath `prefer:B` fournisseur → write B.
- **release-watch** : tags sans `v` (`1.14.7`) parsés + comparés ; `tagPattern` custom ; pin pré-release → comparable false.
- **scan** : README débutant par `<div align="center">` puis prose → `purpose` = la prose.
- **e2e merge** : `--policy-path` résout un chemin précis ; `--policy prefer:X` global laisse les conflits hors-X sans planter (pas d'exception).
- **parseArgs** : `--policy-path a=prefer:x` peuplé ; valeur manquante → throw.

## 5. Definition of « done »

- [ ] `resolvePolicy` : sémantique défaut-gracieux / perPath-strict + tests.
- [ ] CLI `--policy-path` répétable, alimente `policy.perPath` (merge dry-run + réel).
- [ ] `parseStableTags(out, tagPattern?)` + `compareToLatest` via `isSemver` (tags sans `v`).
- [ ] `remoteTags(url, tagPattern?)` + `runWatch` passe `p.tagPattern`.
- [ ] `scan.firstParagraph` saute HTML/badges/liens.
- [ ] Tests unit + e2e au vert ; CHANGELOG ; roadmap E = SHIPPED ; AGENTS.md (--policy-path, tagPattern).
- [ ] Re-dogfood de validation : `ideate` (But propre), `merge` résoluble via `--policy`/`--policy-path`, `watch` (tags crewAI parsés).

## 6. Hors-scope

| Item | Pourquoi pas | Reconsidérer si |
|---|---|---|
| Perf : lecture paresseuse / scan path-only (#5) | Refactor plus lourd de `readSource` ; séparé | ideate/merge trop lents sur très gros repos |
| Suivi de pré-releases (pin alpha) | On ne cohabite pas depuis une alpha | Demande explicite |
| Parsing complet de `.gitignore` | `WALK_IGNORE` couvre les cas courants | Repo avec ignore exotique |
| `--policy-file <json>` | `--policy-path` répétable suffit pour quelques chemins | Gros mappings récurrents |
