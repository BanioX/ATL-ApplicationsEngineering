# Betrieb auf dem Laptop

## Einrichten

1. `.env.example` nach `.env` kopieren. Darin stehen keine Passwörter, nur Profil, Version und Port.
2. `docker compose up -d` startet zusätzlich `tunnel`, `updater` und `backup`.
3. Öffentliche Adresse anzeigen:

   ```powershell
   docker compose logs tunnel | Select-String trycloudflare.com
   ```

Die Adresse gehört zu einem Quick Tunnel. Sie bleibt gleich, solange der Container `tunnel` läuft, und ändert sich nach jedem Neustart dieses Containers oder des Laptops.

Im Standby ist die App offline. Für eine Vorführung den Laptop ans Netzteil hängen und den Standby in den Energieoptionen ausschalten.

## Automatische Auslieferung

Ein Push auf `main` startet GitHub Actions. Sind alle Prüfungen grün, liegt das neue Image als `latest` auf ghcr.io. Der Dienst `updater` fragt jede Minute nach und startet nur die App neu. Datenbank und Tunnel laufen weiter.

Welche Version läuft, zeigen die Fusszeile der App, die Startseite unter «Ausgelieferte Versionen» und `/health`.

Der `updater` tauscht nur das Image der App. Änderungen an `compose.yaml` oder an den Skripten brauchen `git pull` und `docker compose up -d` von Hand.

## Zurück auf eine frühere Version

In `.env` eine feste Version eintragen, zum Beispiel `MAINSTAY_TAG=1.0.0` oder `MAINSTAY_TAG=sha-1a2b3c4` (die ersten sieben Zeichen des Commits), und `docker compose up -d` ausführen. Zu einem festen Tag erscheint kein neues Image, darum bleibt die App auf diesem Stand. Mit `latest` folgt sie wieder `main`.

## Sicherung zurückspielen

Sicherungen liegen in `backups/`: eine beim Start, danach alle 24 Stunden. Nach 14 Tagen werden sie gelöscht.

```bash
docker compose stop app
docker compose exec backup sh /scripts/restore.sh mainstay-<zeitpunkt>.dump
docker compose start app
```

Das ersetzt den heutigen Inhalt der Datenbank. Schlägt das Zurückspielen fehl, bleibt der heutige Stand erhalten.

## Wenn etwas nicht läuft

| Beobachtung | Bedeutung und nächster Schritt |
| :--- | :--- |
| `docker compose ps` zeigt `app` als `unhealthy` | Die Datenbank antwortet nicht. `docker compose logs db` ansehen |
| `/health` antwortet mit 503 | gleiche Ursache; die App erholt sich selbst, sobald die Datenbank wieder da ist |
| Neue Version kommt nicht an | GitHub Actions prüfen, danach `docker compose logs updater` |
| Schreibcode ist bekannt geworden | `docker compose run --rm --entrypoint rm secrets /run/mainstay/schreibcode`, dann `docker compose up -d --force-recreate secrets app` erzeugt einen neuen |

`docker compose down` behält alle Daten. `docker compose down --volumes` löscht Datenbank, Passwort und Schreibcode endgültig.
