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
