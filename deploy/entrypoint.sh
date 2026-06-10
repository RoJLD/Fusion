#!/bin/sh
# Lance le CLI fuse. L'enfant (avec fusion.json) est monté en /work/child ;
# les parents upstream sont clonés à la demande par fuse (parent-ref, durci).
# Pas d'init préalable requis.
set -e
exec node /app/bin/fuse.mjs "$@"
