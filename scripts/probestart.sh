#!/usr/bin/env bash
# Startet das Image mit leeren Volumes und prüft Healthcheck, Schreibschutz und Persistenz.
# Aufruf: MAINSTAY_TAG=<tag> scripts/probestart.sh
set -euo pipefail

export COMPOSE_PROJECT_NAME=mainstay-probe
export COMPOSE_PROFILES=
export MAINSTAY_PORT="${MAINSTAY_PORT:-8142}"
URL="http://127.0.0.1:$MAINSTAY_PORT"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then docker compose logs --no-color --tail 40 app db || true; fi
  docker compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

status_of() { curl -s -o /dev/null -w '%{http_code}' "$@" || true; }

expect() {
  if [ "$2" != "$3" ]; then
    echo "FEHLER  $1: erwartet $2, erhalten $3"
    exit 1
  fi
  echo "ok      $1: $3"
}

wait_for() {
  for _ in $(seq 1 60); do
    if [ "$(status_of "$URL/health")" = "$1" ]; then return; fi
    sleep 1
  done
  echo "FEHLER  /health wurde nicht $1"
  exit 1
}

docker compose up -d
wait_for 200
expect "Healthcheck im Normalbetrieb" 200 "$(status_of "$URL/health")"

entry='{"title":"Probestart","area":"Test","symptom":"Nur ein Test","answer":"Alles in Ordnung"}'
expect "Schreiben ohne Code" 401 \
  "$(status_of -X POST -H 'content-type: application/json' -d "$entry" "$URL/api/issues")"

code="$(docker compose exec -T app node -e "process.stdout.write(require('fs').readFileSync('/run/mainstay/schreibcode','utf8'))")"
expect "Schreiben mit Code" 201 \
  "$(status_of -X POST -H 'content-type: application/json' -H "x-write-code: $code" -d "$entry" "$URL/api/issues")"
before="$(curl -s "$URL/api/issues/1")"

docker compose down
docker compose up -d
wait_for 200
expect "Eintrag nach down und up unverändert" "$before" "$(curl -s "$URL/api/issues/1")"

docker compose stop db
wait_for 503
expect "Healthcheck ohne Datenbank" 503 "$(status_of "$URL/health")"
docker compose start db
wait_for 200
expect "Healthcheck nach Rückkehr der Datenbank" 200 "$(status_of "$URL/health")"
echo "Probestart bestanden"
