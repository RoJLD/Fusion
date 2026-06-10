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
