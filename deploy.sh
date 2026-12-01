#!/usr/bin/env bash
set -euo pipefail
cd /opt/handsoff
COMPOSE="docker compose -f docker-compose.prod.yml"

$COMPOSE pull api worker
$COMPOSE run --rm api npx prisma migrate deploy
$COMPOSE up -d
docker image prune -f
echo "Deployed ${IMAGE_TAG:-latest} at $(date)"
