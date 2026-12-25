#!/bin/sh
# Spielt eine Sicherung zurück. Der heutige Inhalt der Datenbank wird dabei ersetzt.
# Aufruf: docker compose exec backup sh /scripts/restore.sh <datei>
set -eu

file="/backups/$(basename "${1:?Dateiname der Sicherung fehlt}")"
if [ ! -f "$file" ]; then
  echo "Sicherung nicht gefunden: $file" >&2
  exit 1
fi

PGPASSWORD="$(cat /run/mainstay/db_passwort)"
export PGPASSWORD

# Ganz oder gar nicht: Bei einem Fehler bleibt der heutige Stand erhalten.
pg_restore --clean --if-exists --no-owner --single-transaction --exit-on-error --dbname="$PGDATABASE" "$file"
echo "Zurückgespielt: $file"
