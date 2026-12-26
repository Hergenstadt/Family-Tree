<div align="center">

<img src="app/icon.svg" width="88" alt="">

# Stammbaum · Family Tree

**Dein Familienstammbaum auf deinem eigenen Server. Ohne Cloud, ohne Konto, ohne Tracker.**

[![Lizenz](https://img.shields.io/badge/Lizenz-PolyForm%20Noncommercial-2f6b5a)](LICENSE)
![Python](https://img.shields.io/badge/Python-nur%20Standardbibliothek-2f6b5a)
![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64%20%7C%20armv7-2f6b5a)

[English](README.md) · **Deutsch**

![Gesamtansicht](docs/screenshot.png)

</div>

> Alle Personen in den Bildern sind erfunden.

## Ansichten

| Stammbaum einer Person | Ahnenfächer |
|---|---|
| ![Stammbaum einer Person](docs/person.png) | ![Ahnenfächer](docs/faecher.png) |
| **Liste** | **Dunkles Design** |
| ![Liste](docs/liste.png) | ![Dunkles Design](docs/dunkel.png) |

## Funktionen

- **Deutsch und Englisch:** umschalten mit der Taste **DE / EN**
- **Sechs Ansichten:** Gesamt, Person, Vorfahren, Nachkommen, Fächer, Liste
- **Automatische Anordnung** und Vorschläge für fehlende Verbindungen
- **Verwandtschaft bestimmen** und Angaben auf Widersprüche prüfen
- **Drucken:** Familienbuch in A4, Grafik auf A4 oder A3
- **CSV** herunterladen und einlesen
- **Sicherungen:** jede Nacht, wahlweise zusätzlich auf ein NAS

## Installation

Such dir den passenden Weg aus:

| Du hast | Nimm |
|---|---|
| Einen Server mit Docker | [Docker Compose](#docker-compose) |
| Dockge | [Dockge](#dockge) |
| Portainer, Unraid, TrueNAS, Synology | [Fertiges Image](#fertiges-image-portainer-unraid-truenas-synology) |
| Lust auf nur einen Befehl | [docker run](#docker-run) |
| Raspberry Pi, Debian, Ubuntu, Proxmox-LXC ohne Docker | [Linux-Dienst](#linux-dienst-ohne-docker) |
| Einen Windows-PC oder Mac | [Auf dem eigenen Rechner](#auf-dem-eigenen-rechner-windows-macos) |
| Eine Domain und willst HTTPS | [HTTPS](#https-mit-eigener-domain) |

Danach `http://SERVER-IP:5200` öffnen und anmelden. Mit **Beispiel ansehen** kannst du alles ausprobieren.

### Docker Compose

```sh
git clone https://github.com/Hergenstadt/Family-Tree.git
cd Family-Tree
cp .env.example .env      # .env öffnen und bei STAMMBAUM_PASSWORT ein Passwort eintragen
docker compose up -d
```

### Dockge

1. Den Projektordner in den Stacks-Ordner von Dockge kopieren, meist `/opt/stacks/`.
2. In Dockge oben rechts **Scan Stacks Folder** wählen.
3. Den Stack öffnen, **Bearbeiten**, und im Feld `.env` den Inhalt von `.env.example` mit eigenem Passwort eintragen.
4. **Deploy** klicken.

### Fertiges Image (Portainer, Unraid, TrueNAS, Synology)

Den Inhalt von [`compose.image.yaml`](compose.image.yaml) als neuen Stack oder eigene App einfügen und die Variable `STAMMBAUM_PASSWORT` setzen. Mehr Dateien braucht es nicht. Falls dein System feste Pfade verlangt, ersetze relative Ordner wie `./data`.

### docker run

```sh
docker run -d --name stammbaum --restart unless-stopped \
  -p 5200:8080 \
  -e STAMMBAUM_PASSWORT=waehle-ein-passwort \
  -v stammbaum-data:/data \
  ghcr.io/hergenstadt/family-tree:latest
```

Image selbst bauen: `docker build -t family-tree .`

### Linux-Dienst ohne Docker

Braucht Python 3 und systemd.

```sh
git clone https://github.com/Hergenstadt/Family-Tree.git
cd Family-Tree
sudo ./install.sh
```

Das Skript fragt nach einem Passwort und startet den Dienst `family-tree`. Einstellungen stehen in `/etc/family-tree.env`, die Daten in `/var/lib/family-tree`.

### Auf dem eigenen Rechner (Windows, macOS)

1. [Python 3](https://www.python.org/downloads/) installieren.
2. Auf dieser Seite **Code → Download ZIP** wählen und entpacken.
3. Doppelklick auf `start.bat` (Windows) oder `start.command` (macOS). Unter Linux `python3 start.py`.

Beim ersten Start wählst du ein Passwort, dann öffnet sich der Browser. Das Programm läuft, solange das Fenster offen ist, und ist **nur von diesem Rechner** erreichbar. Fürs Heimnetz `BIND=0.0.0.0` in die `.env` schreiben.

macOS blockiert den Doppelklick bei heruntergeladenen Dateien eventuell: unter **Systemeinstellungen → Datenschutz & Sicherheit** erlauben oder im Terminal `python3 start.py` ausführen.

### HTTPS mit eigener Domain

Domain auf den Server zeigen lassen, Ports 80 und 443 freigeben, `DOMAIN=stammbaum.example.com` in die `.env` schreiben, dann:

```sh
docker compose -f compose.yaml -f compose.https.yaml up -d
```

[Caddy](https://caddyserver.com) holt das Zertifikat selbst. Hast du schon einen Reverse Proxy, leite einfach auf Port 5200 weiter (bei nginx zusätzlich `client_max_body_size 200m;`).

## Sprache

Die Taste **DE / EN** (oben rechts und bei der Anmeldung) merkt sich dein Browser. Ohne Auswahl gilt die Sprache des Browsers. Eine Vorgabe für alle setzt du mit `APP_LANG=de` oder `APP_LANG=en`. Umgeschaltet wird nur die Oberfläche, deine Daten bleiben unverändert. Der CSV-Export nutzt die Spaltennamen der aktuellen Sprache, der Import versteht beide.

## Einstellungen

| Name | Bedeutung | Vorgabe |
|---|---|---|
| `STAMMBAUM_PASSWORT` | Passwort für die Anmeldung (Pflicht) | keine |
| `APP_LANG` | Sprachvorgabe: `de`, `en` oder leer | Sprache des Browsers |
| `PORT` | Port auf dem Server | `5200` |
| `BACKUP_ZIEL` | zweiter Ordner für Sicherungen, z. B. auf dem NAS | `./backup` |
| `BACKUP_STUNDE` | Uhrzeit der nächtlichen Sicherung | `3` |
| `TZ` | Zeitzone | `Europe/Berlin` |

Ohne Docker Compose zusätzlich `BACKUP_DIR` auf den zweiten Sicherungsordner setzen (`start.py` macht das selbst).

## Daten, Sicherheit, Datenschutz

- Deine Daten liegen in `./data` (Linux-Dienst: `/var/lib/family-tree`), Sicherungen im Unterordner `sicherungen` und im zweiten Sicherungsordner.
- Der Server spricht nur HTTP. Nie ohne HTTPS aus dem Internet erreichbar machen.
- Ein Stammbaum enthält Daten lebender Personen. Kläre vor dem Teilen, ob sie einverstanden sind.
- Lade niemals `.env`, `data/` oder Sicherungen in ein Repository.

## Aktualisieren

Vorher eine Sicherung herunterladen.

| Installiert mit | Aktualisieren mit |
|---|---|
| Docker Compose, Dockge | `git pull && docker compose up -d && docker compose restart` |
| Fertiges Image | `docker compose pull && docker compose up -d` oder „Stack aktualisieren“ in deiner Oberfläche |
| `docker run` | `docker pull ghcr.io/hergenstadt/family-tree:latest`, Container entfernen und neu starten |
| Linux-Dienst | `git pull && sudo ./install.sh` |
| Eigener Rechner | neues ZIP laden, `.env` und `data/` hinüberkopieren |

## Passwort vergessen

In den Einstellungen ändern und neu starten (`docker compose up -d` bzw. `sudo systemctl restart family-tree`).

## Lizenz: nur nicht kommerziell

Privates Hobbyprojekt, mit keinem anderen Dienst oder Anbieter verbunden. Nutzung auf eigene Verantwortung.

[PolyForm Noncommercial 1.0.0](LICENSE) © 2026 Hergenstadt. Private und andere nicht kommerzielle Nutzung ist erlaubt (laut Lizenz auch durch gemeinnützige, Bildungs- und staatliche Einrichtungen). **Kommerzielle Nutzung nur mit vorheriger schriftlicher Zustimmung.** Anfragen bitte als Issue. Maßgeblich ist der englische Lizenztext.

Siehe auch [Haftung](HAFTUNG.md), [NOTICE](NOTICE), [Mitmachen](CONTRIBUTING.md) und [Sicherheit](SECURITY.md).
