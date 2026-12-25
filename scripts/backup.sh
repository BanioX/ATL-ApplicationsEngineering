#!/bin/sh
# Sichert die Datenbank beim Start und danach alle 24 Stunden nach ./backups.
set -eu

KEEP_DAYS=14
INTERVAL_SECONDS=86400

PGPASSWORD="$(cat /run/mainstay/db_passwort)"
export PGPASSWORD

while true; do
  file="/backups/mainstay-$(date -u +%Y%m%d-%H%M%S).dump"
  if pg_dump --format=custom --file="$file.teil"; then
    mv "$file.teil" "$file"
    echo "Backup geschrieben: $file ($(wc -c < "$file") Bytes)"
    find /backups -name 'mainstay-*.dump' -mtime "+$KEEP_DAYS" -delete
  else
    rm -f "$file.teil"
    echo "Backup fehlgeschlagen" >&2
  fi
  sleep "$INTERVAL_SECONDS" &
  wait $!
done
