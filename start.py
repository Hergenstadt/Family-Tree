#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Hergenstadt
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Start ohne Docker auf dem eigenen Rechner (Windows, macOS, Linux). / Run without Docker on your own computer.
Liest .env, fragt beim ersten Start nach einem Passwort und öffnet den Browser.
Reads .env, asks for a password on first start and opens the browser."""
import getpass, os, sys, threading, webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ENV = ROOT / '.env'

cfg = {}
if ENV.is_file():
    for line in ENV.read_text(encoding='utf-8-sig').splitlines():
        key, sep, value = line.strip().partition('=')
        if sep and not key.startswith('#'):
            cfg[key.strip()] = value.strip().strip('"\'')
for key, value in cfg.items():
    os.environ.setdefault(key, value)

if not os.environ.get('STAMMBAUM_PASSWORT'):
    pw = ''
    while not pw:
        pw = getpass.getpass('Neues Passwort / new password: ').strip()
    old = ENV.read_text(encoding='utf-8-sig').splitlines() if ENV.is_file() else []
    old = [l for l in old if not l.strip().startswith('STAMMBAUM_PASSWORT=')]
    ENV.write_text('\n'.join(old + [f'STAMMBAUM_PASSWORT={pw}']) + '\n', encoding='utf-8')
    if os.name == 'posix':
        ENV.chmod(0o600)
    os.environ['STAMMBAUM_PASSWORT'] = pw

# Nur dieser Rechner; für das Heimnetz BIND=0.0.0.0 in die .env / this computer only; BIND=0.0.0.0 for your LAN
os.environ.setdefault('BIND', '127.0.0.1')
os.environ['PORT'] = os.environ.get('PORT') or '5200'
target = os.environ.get('BACKUP_ZIEL', '')
if target and target != './backup':
    os.environ.setdefault('BACKUP_DIR', str((ROOT / Path(target).expanduser()).resolve()))

url = f"http://localhost:{os.environ['PORT']}"
print(f'\n  {url}\n  Beenden / stop: Ctrl+C\n')
if '--no-browser' not in sys.argv:
    threading.Timer(1.0, webbrowser.open, [url]).start()
sys.path.insert(0, str(ROOT))
import server  # noqa: E402

try:
    server.main()
except KeyboardInterrupt:
    pass
