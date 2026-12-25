# Mainstay

Mainstay sagt dem Support bei jeder bekannten Störung, was zu tun ist: welchen Satz die Person am Telefon hören soll, welche Anleitung hilft und was als Nächstes ansteht. Ein Mainstay ist das Seil, das den Mast eines Schiffs hält, und im übertragenen Sinn die wichtigste Stütze.

- **Suchen statt nachfragen:** Eine Meldung eintippen und sofort sehen, ob die Störung bekannt ist.
- **Geführter Prozess:** Gemeldet, in Abklärung, Workaround, gelöst. Zu jedem Schritt stehen die nächsten Aufgaben.
- **Rückmeldungen verbessern Anleitungen:** Hilft eine Anleitung bei mindestens drei Rückmeldungen höchstens in der Hälfte der Fälle, wird sie zur Überarbeitung markiert. Nach der Überarbeitung beginnt die Zählung neu.

## Starten

Es braucht nur Docker mit Compose ab Version 2.24. Die Datei [compose.yaml](compose.yaml) holt das fertige Image `ghcr.io/baniox/mainstay` in einer festen Version.

```bash
git clone https://github.com/BanioX/ATL-ApplicationsEngineering.git
cd ATL-ApplicationsEngineering
docker compose up -d
```

Danach läuft die App auf <http://localhost:8042>. Lesen geht ohne Anmeldung. Zum Schreiben braucht es den Schreibcode, den der erste Start zufällig erzeugt:

```bash
docker compose exec app cat /run/mainstay/schreibcode
```

Fünf erfundene Beispiele zum Ausprobieren (nur in eine leere Datenbank):

```bash
docker compose exec app node src/beispiele.js
```

Ist Port 8042 besetzt, startet `MAINSTAY_PORT=9000 docker compose up -d` auf einem anderen Port. In PowerShell zuerst `$env:MAINSTAY_PORT = 9000` setzen.

## Aufbau

```mermaid
flowchart LR
  person([Person im Internet]) -->|HTTPS| cf[Cloudflare]
  subgraph laptop[Laptop mit Docker]
    tunnel[tunnel] --> app[app]
    app --> db[(db)]
    db --- daten[/Volume daten/]
    backup[backup] --> db
    updater[updater] -.startet neu.-> app
  end
  tunnel ===|ausgehende Verbindung| cf
  dev([Push auf main]) --> gh[GitHub]
  gh --> ci[GitHub Actions]
  ci -->|Image| reg[ghcr.io]
  updater -->|fragt jede Minute| reg
```

| Dienst | Aufgabe |
| :--- | :--- |
| `secrets` | erzeugt beim ersten Start Datenbankpasswort und Schreibcode in ein Volume und beendet sich |
| `app` | Node.js mit Fastify, liefert Oberfläche und API |
| `db` | PostgreSQL, Daten im Volume `daten`, vom Internet getrennt |
| `tunnel` | Cloudflare Quick Tunnel, macht die App ohne offenen Port öffentlich |
| `updater` | Watchtower, holt neue Images von `main` |
| `backup` | sichert die Datenbank täglich nach `backups/` |

Die letzten drei laufen nur mit dem Profil `betrieb`. Wie der Betrieb auf dem Laptop funktioniert, steht in [docs/betrieb.md](docs/betrieb.md).

## Entwickeln

```bash
npm ci
npm run check                                                            # Lint und Unit-Tests
docker compose -f compose.yaml -f compose.build.yaml up -d --build       # App aus dem lokalen Code
```

Die Integrationstests brauchen eine PostgreSQL-Datenbank (Befehle für Bash):

```bash
docker run -d --rm --name mainstay-test -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:55432:5432 postgres:18.7-alpine
TEST_DB_HOST=127.0.0.1 TEST_DB_PORT=55432 npm run test:alle
docker stop mainstay-test
```

Jeder Pull Request durchläuft vier Prüfungen: Lint und Tests, Suche nach Geheimnissen in der ganzen Git-Historie, Schwachstellen in den Paketen und ein Probestart des Images mit leerer Datenbank. Erst ein Push auf `main` veröffentlicht ein neues Image.

Der Workflow «Drittstart» startet die abgegebene Version auf einem leeren Rechner von GitHub, genau nach der Anleitung oben. Er wird unter Actions von Hand ausgelöst.

## Herkunft

Das Projekt entstand als Anwendungs-Transferleistung im Modul Applications Engineering an der HFWI. Code und Texte wurden mit Claude Code (Anthropic) erstellt. Die Schrift [Archivo](public/fonts/OFL.txt) steht unter der SIL Open Font License.
