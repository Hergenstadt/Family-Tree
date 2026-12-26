<div align="center">

<img src="app/icon.svg" width="88" alt="">

# Family Tree · Stammbaum

**Your family tree on your own server. No cloud, no account, no tracking.**

[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-2f6b5a)](LICENSE)
![Python](https://img.shields.io/badge/Python-standard%20library%20only-2f6b5a)
![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64%20%7C%20armv7-2f6b5a)

**English** · [Deutsch](README.de.md)

![Overview](docs/en/screenshot.png)

</div>

> All people in the pictures are invented.

## Views

| Tree of one person | Ancestor fan |
|---|---|
| ![Tree of one person](docs/en/person.png) | ![Ancestor fan](docs/en/fan.png) |
| **List** | **Dark theme** |
| ![List](docs/en/list.png) | ![Dark theme](docs/en/dark.png) |

## Features

- **German and English:** switch with the **DE / EN** button
- **Six views:** all, person, ancestors, descendants, fan chart, list
- **Automatic layout** and suggestions for missing connections
- **Work out how two people are related** and check the data for contradictions
- **Print:** family book in A4, chart on A4 or A3
- **CSV** export and import
- **Backups:** every night, optionally also to a NAS

## Installation

Pick the way that fits you:

| You have | Use |
|---|---|
| A server with Docker | [Docker Compose](#docker-compose) |
| Dockge | [Dockge](#dockge) |
| Portainer, Unraid, TrueNAS, Synology | [Prebuilt image](#prebuilt-image-portainer-unraid-truenas-synology) |
| Just one command | [docker run](#docker-run) |
| Raspberry Pi, Debian, Ubuntu, Proxmox LXC without Docker | [Linux service](#linux-service-without-docker) |
| A Windows PC or a Mac | [On your own computer](#on-your-own-computer-windows-macos) |
| A domain and want HTTPS | [HTTPS](#https-with-your-own-domain) |

Afterwards open `http://SERVER-IP:5200` and sign in. **View example** lets you try everything.

### Docker Compose

```sh
git clone https://github.com/Hergenstadt/Family-Tree.git
cd Family-Tree
cp .env.example .env      # open .env and set STAMMBAUM_PASSWORT (the login password)
docker compose up -d
```

### Dockge

1. Copy the project folder into Dockge's stacks folder, usually `/opt/stacks/`.
2. In Dockge choose **Scan Stacks Folder** from the top right menu.
3. Open the stack, click **Edit**, and paste the content of `.env.example` with your own password into the `.env` field.
4. Click **Deploy**.

### Prebuilt image (Portainer, Unraid, TrueNAS, Synology)

Paste the content of [`compose.image.yaml`](compose.image.yaml) as a new stack or custom app and set the variable `STAMMBAUM_PASSWORT`. No other files are needed. Relative folders such as `./data` should be replaced by real paths if your system asks for them.

### docker run

```sh
docker run -d --name stammbaum --restart unless-stopped \
  -p 5200:8080 \
  -e STAMMBAUM_PASSWORT=choose-a-password \
  -v stammbaum-data:/data \
  ghcr.io/hergenstadt/family-tree:latest
```

To build the image yourself: `docker build -t family-tree .`

### Linux service without Docker

Needs Python 3 and systemd.

```sh
git clone https://github.com/Hergenstadt/Family-Tree.git
cd Family-Tree
sudo ./install.sh
```

The script asks for a password and starts the service `family-tree`. Settings are in `/etc/family-tree.env`, data in `/var/lib/family-tree`.

### On your own computer (Windows, macOS)

1. Install [Python 3](https://www.python.org/downloads/).
2. On this page click **Code → Download ZIP** and unpack it.
3. Double-click `start.bat` (Windows) or `start.command` (macOS). On Linux run `python3 start.py`.

On first start you choose a password, then the browser opens. The program runs while the window is open and is reachable **only from this computer**. For your home network add `BIND=0.0.0.0` to `.env`.

macOS may block the double-click for downloaded files: allow it under **System Settings → Privacy & Security**, or run `python3 start.py` in Terminal.

### HTTPS with your own domain

Point the domain to your server, open ports 80 and 443, add `DOMAIN=tree.example.com` to `.env`, then:

```sh
docker compose -f compose.yaml -f compose.https.yaml up -d
```

[Caddy](https://caddyserver.com) fetches the certificate automatically. If you already run a reverse proxy, simply forward to port 5200 (with nginx also set `client_max_body_size 200m;`).

## Language

The **DE / EN** button (top right, also on the sign-in screen) is remembered in your browser. Without a choice the app follows the browser language. To set a default for everyone, put `APP_LANG=en` or `APP_LANG=de` into the settings. Switching only changes the interface, never your data. The CSV export uses the column names of the current language, and import accepts both.

## Settings

| Name | Meaning | Default |
|---|---|---|
| `STAMMBAUM_PASSWORT` | login password (required) | none |
| `APP_LANG` | default language: `en`, `de` or empty | browser language |
| `PORT` | port on the server | `5200` |
| `BACKUP_ZIEL` | second folder for backups, e.g. on a NAS | `./backup` |
| `BACKUP_STUNDE` | hour of the nightly backup | `3` |
| `TZ` | time zone | `Europe/Berlin` |

Without Docker Compose also set `BACKUP_DIR` to the second backup folder (`start.py` does this for you).

## Data, security, privacy

- Your data is in `./data` (Linux service: `/var/lib/family-tree`), backups in its subfolder `sicherungen` and in the second backup folder.
- The server only speaks HTTP. Never expose it to the internet without HTTPS.
- A family tree contains data about living people. Ask before sharing it.
- Never upload `.env`, `data/` or backups to a repository.

## Updating

Download a backup first.

| Installed with | Update with |
|---|---|
| Docker Compose, Dockge | `git pull && docker compose up -d && docker compose restart` |
| Prebuilt image | `docker compose pull && docker compose up -d`, or "update stack" in your interface |
| `docker run` | `docker pull ghcr.io/hergenstadt/family-tree:latest`, then remove the container and run it again |
| Linux service | `git pull && sudo ./install.sh` |
| Own computer | download the new ZIP and copy `.env` and `data/` over |

## Forgot the password?

Change it in the settings and restart (`docker compose up -d`, or `sudo systemctl restart family-tree`).

## License: non-commercial only

A private hobby project, not affiliated with any other service or provider. Use at your own risk.

[PolyForm Noncommercial 1.0.0](LICENSE) © 2026 Hergenstadt. Private and other non-commercial use is allowed (under the license this includes charities, educational and government institutions). **Commercial use only with prior written permission.** Please ask via an issue.

See also [Liability](HAFTUNG.md), [NOTICE](NOTICE), [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md).
