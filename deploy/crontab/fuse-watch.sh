#!/bin/sh
# Veille planifiee des parents d'un enfant fusionne. A appeler par cron/systemd.
# Usage : FUSION_CHILD=/srv/child fuse-watch.sh
set -e
CHILD="${FUSION_CHILD:-/work/child}"
exec node "$(dirname "$0")/../../bin/fuse.mjs" watch --due --child "$CHILD"
