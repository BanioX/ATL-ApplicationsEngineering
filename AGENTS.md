# Regeln für KI-Assistenten

Mainstay ist eine kleine App für den Support: bekannte Störungen, Anleitungen und Rückmeldungen. Zweck, Start und Aufbau stehen in [README.md](README.md), der Betrieb in [docs/betrieb.md](docs/betrieb.md).

## Arbeiten

- Nie direkt auf `main`. Ein Push auf `main` geht ohne weiteren Schritt live. Darum: Branch, Pull Request, grüne Prüfungen, zusammenführen.
- Vor jedem Commit `npm run check`. Bei Änderungen an API oder Datenbank auch `npm run test:alle`.
- Commits auf Deutsch (Schweiz, kein ß) im Stil `feat: …`, `fix: …`, `docs: …`.
- Kein Force-Push, keine Datenbank-Volumes löschen, ohne dass ein Mensch zugestimmt hat.

## Sicherheit

- Passwörter und Codes erzeugt der Dienst `secrets`. Sie stehen nie im Repo, in `.env`, in Logs oder im Image.
- Keine Personendaten in Code, Beispielen und Tests. Beispiele sind erfunden.
- Eingaben prüft das Schema in `src/schemas.js`. SQL nur mit Parametern. Die Oberfläche setzt Text nie als HTML ein (`public/js/dom.js`).

## Code

- Node.js 24, ES-Module, Fastify. Die Oberfläche kommt ohne Build-Schritt und ohne Framework aus.
- Oberfläche, Meldungen und Kommentare auf Deutsch, Bezeichner auf Englisch.
- `src/process.js` enthält den Prozess und die Regel für Rückmeldungen. Beides ist ohne Datenbank testbar und soll es bleiben.
- Schemaänderungen in `src/db.js` müssen auf bestehenden Daten laufen und dürfen nichts löschen.
