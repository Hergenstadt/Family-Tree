<div align="center">

<img src="app/icon.svg" width="88" alt="">

# Stammbaum · Family Tree

**Dein Familienstammbaum auf deinem eigenen Server. Ohne Cloud, ohne Konto, ohne Tracker.**

[![Lizenz: PolyForm Noncommercial](https://img.shields.io/badge/Lizenz-PolyForm%20Noncommercial-2f6b5a)](LICENSE)
![Python](https://img.shields.io/badge/Python-nur%20Standardbibliothek-2f6b5a)
![Docker](https://img.shields.io/badge/Docker-Compose-2f6b5a)

*Self-hosted family tree web app. The user interface is German.*

![Gesamtansicht](docs/screenshot.png)

</div>

> Alle Personen in den Bildern sind erfunden.

## Ansichten

| Stammbaum einer Person | Ahnenfächer |
|---|---|
| ![Personenansicht](docs/person.png) | ![Fächeransicht](docs/faecher.png) |
| **Liste** | **Dunkles Design** |
| ![Liste](docs/liste.png) | ![Dunkel](docs/dunkel.png) |

## Funktionen

- **Sechs Ansichten:** Gesamt, Person, Vorfahren, Nachkommen, Fächer, Liste
- **Automatische Anordnung** und Vorschläge für fehlende Verbindungen
- **Verwandtschaft bestimmen** und Angaben auf Widersprüche prüfen
- **Drucken:** Familienbuch in A4, Grafik auf A4 oder A3
- **CSV** herunterladen und einlesen
- **Sicherungen:** jede Nacht, wahlweise zusätzlich auf ein NAS

## Installation

Du brauchst einen Rechner oder Server mit [Docker](https://docs.docker.com/get-docker/).

### Mit Docker Compose

```sh
git clone https://github.com/Hergenstadt/Family-Tree.git
cd Family-Tree
cp .env.example .env
```

Öffne `.env` und trage bei `STAMMBAUM_PASSWORT` ein eigenes Passwort ein. Dann:

```sh
docker compose up -d
```

Öffne `http://SERVER-IP:5200` im Browser und melde dich an. Mit „Beispiel ansehen“ kannst du alles ausprobieren.

### Mit Dockge

1. Den Projektordner in den Stacks-Ordner von Dockge kopieren, meist `/opt/stacks/`.
2. In Dockge oben rechts „Scan Stacks Folder“ wählen.
3. Den Stack öffnen, „Bearbeiten“, und im Feld `.env` den Inhalt von `.env.example` mit eigenem Passwort eintragen.
4. „Deploy“ klicken.

### Ohne Docker (zum Ausprobieren)

Mit Python 3 auf Mac oder Linux:

```sh
STAMMBAUM_PASSWORT=waehle-ein-passwort python3 server.py
```

Dann `http://localhost:8080` öffnen.

## Einstellungen (`.env`)

| Name | Bedeutung | Vorgabe |
|---|---|---|
| `STAMMBAUM_PASSWORT` | Passwort für die Anmeldung (Pflicht) | keine |
| `PORT` | Port auf dem Server | `5200` |
| `BACKUP_ZIEL` | zweiter Ordner für Sicherungen, z. B. auf dem NAS | `./backup` |
| `BACKUP_STUNDE` | Uhrzeit der nächtlichen Sicherung | `3` |
| `TZ` | Zeitzone | `Europe/Berlin` |

## Daten, Sicherheit, Datenschutz

- Deine Daten liegen in `./data`, Sicherungen in `data/sicherungen` und im `BACKUP_ZIEL`.
- Der Server spricht nur HTTP. Aus dem Internet darf er nur über einen Reverse Proxy mit HTTPS erreichbar sein.
- Hinter nginx: `client_max_body_size 200m;` setzen, damit große Stammbäume mit Fotos durchgehen.
- Ein Stammbaum enthält Daten lebender Personen. Kläre vor dem Teilen, ob sie einverstanden sind.
- Lade niemals `.env`, `data/` oder Sicherungen in ein Repository.

## Aktualisieren

Sicherung herunterladen, dann:

```sh
git pull
docker compose restart
```

## Passwort vergessen

Neues Passwort in `.env` eintragen und `docker compose up -d` ausführen.

## Lizenz: nur nicht kommerziell

Privates Hobbyprojekt, mit keinem anderen Dienst oder Anbieter verbunden. Nutzung auf eigene Verantwortung.

[PolyForm Noncommercial 1.0.0](LICENSE) © 2026 Hergenstadt. Private und andere nicht kommerzielle Nutzung ist erlaubt (laut Lizenz auch durch gemeinnützige, Bildungs- und staatliche Einrichtungen). **Kommerzielle Nutzung nur mit vorheriger schriftlicher Zustimmung.** Anfragen bitte als Issue. Maßgeblich ist der englische Lizenztext.

Siehe auch [Haftung](HAFTUNG.md) und [NOTICE](NOTICE). Sicherheitsprobleme bitte wie in [SECURITY.md](SECURITY.md) melden.
