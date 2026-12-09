#!/usr/bin/env bash
# Wdrożenie na serwerze — uruchamiane przez workflow CD (GitHub Actions) po SSH, można też ręcznie:
#   bash ~/echomesh/deploy.sh <tag>        wdraża obrazy o danym tagu (skrót hasha commita, np. 1a2b3c4)
#   bash ~/echomesh/deploy.sh --rollback   wraca do poprzedniej działającej wersji (bez pobierania obrazów)
# Po uruchomieniu czeka, aż backend będzie zdrowy (healthcheck). Jeśli nie wstanie — sam przywraca poprzednią wersję.
set -euo pipefail
cd "$(dirname "$0")"

COMPOSE="docker compose -f docker-compose.prod.yml"
CURRENT=$(cat .current-tag 2>/dev/null || true)
PREVIOUS=$(cat .previous-tag 2>/dev/null || true)

if [ "${1:-}" = "--rollback" ]; then
  MODE=rollback
  TAG="$PREVIOUS"
  [ -n "$TAG" ] || { echo "Brak poprzedniej wersji do przywrócenia."; exit 1; }
else
  MODE=deploy
  TAG="${1:?Podaj tag obrazów, np. deploy.sh 1a2b3c4}"
fi

# czeka maks. ok. 3 min na status "healthy" backendu
wait_healthy() {
  local status=starting
  for _ in $(seq 1 60); do
    status=$(docker inspect -f '{{.State.Health.Status}}' "$($COMPOSE ps -q backend)" 2>/dev/null || echo starting)
    [ "$status" = healthy ] && return 0
    sleep 3
  done
  echo "Backend nie jest zdrowy (status: $status). Ostatnie logi:"
  $COMPOSE logs --tail 40 backend || true
  return 1
}

echo "== $MODE: wersja $TAG (było: ${CURRENT:-brak})"
export IMAGE_TAG="$TAG"
[ "$MODE" = deploy ] && $COMPOSE pull --quiet backend web
$COMPOSE up -d --remove-orphans

if ! wait_healthy; then
  if [ "$MODE" = deploy ] && [ -n "$CURRENT" ]; then
    echo "== Nowa wersja nie działa — przywracam $CURRENT"
    IMAGE_TAG="$CURRENT" $COMPOSE up -d --remove-orphans
    IMAGE_TAG="$CURRENT" wait_healthy || true
  fi
  exit 1
fi

# zapamiętujemy wersje: bieżącą i poprzednią (do ewentualnego --rollback)
if [ "$MODE" = deploy ] && [ -n "$CURRENT" ] && [ "$CURRENT" != "$TAG" ]; then
  echo "$CURRENT" > .previous-tag
fi
echo "$TAG" > .current-tag

# sprzątanie: zostawiamy obrazy bieżącej i poprzedniej wersji, starsze usuwamy (mały dysk)
KEEP=$(cat .previous-tag 2>/dev/null || true)
docker images --format '{{.Repository}}:{{.Tag}}' \
  | grep -E '/echomesh/(backend|web):' \
  | grep -v -E ":(${TAG}|${KEEP:-none}|latest)$" \
  | xargs -r docker rmi >/dev/null 2>&1 || true
docker image prune -f >/dev/null

echo "== Działa wersja $TAG"
$COMPOSE ps
