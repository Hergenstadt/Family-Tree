#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Hergenstadt
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Stammbaum-Server: liefert die Oberfläche aus, speichert in SQLite und legt Sicherungen an. Nur Python-Standardbibliothek.
Family tree server: serves the UI, stores data in SQLite and creates backups. Python standard library only."""
import hashlib, hmac, json, os, re, secrets, sqlite3, sys, threading, time
from datetime import datetime
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP = ROOT / 'app'
DATA = Path(os.environ.get('DATA_DIR', ROOT / 'data'))
LOCAL = DATA / 'sicherungen'
EXTERN = Path(os.environ['BACKUP_DIR']) if os.environ.get('BACKUP_DIR') else None
EXTERN_LABEL = os.environ.get('BACKUP_ZIEL', '')
PASSWORD = os.environ.get('STAMMBAUM_PASSWORT', '')
PORT = int(os.environ.get('PORT', '8080'))
HOUR = int(os.environ.get('BACKUP_STUNDE', '3') or 3)
BIND = os.environ.get('BIND') or '0.0.0.0'
LANG = os.environ.get('APP_LANG', '').strip().lower()
if LANG not in ('de', 'en'):
    LANG = ''  # leer: Sprache des Browsers / empty: browser language
ENGLISH = {
    'Nicht erlaubt': 'Not allowed',
    'Nicht gefunden': 'Not found',
    'Interner Fehler': 'Internal error',
    'Bitte anmelden': 'Please sign in',
    'Das Passwort stimmt nicht': 'Wrong password',
    'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.': 'Too many attempts. Please try again in a few minutes.',
    'Ordner nicht gefunden': 'Folder not found',
}
MAX_BODY = 200 * 1024 * 1024
NAME_RE = re.compile(r'^stammbaum_(\d{4}-\d{2}-\d{2})_(\d{6})_([a-z0-9-]{1,40})\.json$')
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json'}
CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'"

lock = threading.RLock()
db = None
extern_state = {'ok': None, 'error': '', 'last': None}
fails = []


def say(de, en):
    """Meldungen im Protokoll / log messages."""
    return en if LANG == 'en' else de


def log(*a):
    print(datetime.now().strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


def open_db():
    global db
    DATA.mkdir(parents=True, exist_ok=True)
    LOCAL.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / 'stammbaum.db', check_same_thread=False, isolation_level=None)
    db.execute('PRAGMA journal_mode=WAL')
    db.execute('PRAGMA synchronous=FULL')
    db.execute('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
    db.execute('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
    if get('secret') is None:
        put('secret', secrets.token_hex(32))


def get(k, default=None):
    with lock:
        r = db.execute('SELECT v FROM kv WHERE k=?', (k,)).fetchone()
    return r[0] if r else default


def put(k, v):
    with lock:
        db.execute('INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', (k, str(v)))


def state():
    with lock:
        return int(get('rev', '0')), json.loads(get('doc', '{"persons":{},"unions":{},"meta":{}}'))


# ---------------------------------------------------------------- Sicherungen

def slug(s):
    s = s.lower().translate(str.maketrans({'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss'}))
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:40] or 'manuell'


def write_atomic(path, data):
    tmp = path.with_name(path.name + '.tmp')
    with open(tmp, 'wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def make_backup(label):
    """Vollständige Sicherung (Personen, Verbindungen, Fotos) als eine JSON-Datei, die sich direkt in der App öffnen lässt."""
    with lock:
        rev, doc = state()
        if not doc.get('persons'):
            return None
        used = {p.get('photo') for p in doc['persons'].values() if p.get('photo')}
        photos = {i: d for i, d in db.execute('SELECT id, data FROM photos') if i in used}
        name = f"stammbaum_{datetime.now():%Y-%m-%d_%H%M%S}_{slug(label)}.json"
        out = {'format': 'stammbaum', 'version': 2, 'created': datetime.now().isoformat(timespec='seconds'), 'label': label, 'count': len(doc['persons']), **doc, 'photos': photos}
        write_atomic(LOCAL / name, json.dumps(out, ensure_ascii=False).encode())
        put('backup_rev', rev)
        prune(LOCAL)
    log(say('Sicherung angelegt:', 'Backup created:'), name)
    threading.Thread(target=sync_extern, daemon=True).start()
    return name


def files(folder):
    return sorted((f for f in folder.iterdir() if NAME_RE.match(f.name)), key=lambda f: f.name, reverse=True)


def keepers(names):
    """Automatische: die letzten 14, danach eine pro Monat (24 Monate). Alle anderen: die letzten 30."""
    auto = [n for n in names if NAME_RE.match(n)[3] == 'automatisch']
    rest = [n for n in names if NAME_RE.match(n)[3] != 'automatisch']
    keep = set(auto[:14]) | set(rest[:30])
    months = {}
    for n in auto:
        months.setdefault(NAME_RE.match(n)[1][:7], n)
    return keep | set(list(months.values())[:24])


def prune(folder):
    fs = files(folder)
    keep = keepers([f.name for f in fs])
    for f in fs:
        if f.name not in keep:
            f.unlink(missing_ok=True)


sync_lock = threading.Lock()


def sync_extern():
    """Kopiert fehlende Sicherungen ans zweite Ziel. Schlägt das fehl, wird es alle fünf Minuten erneut versucht."""
    if not EXTERN:
        return
    with sync_lock:
        try:
            if not EXTERN.is_dir():
                raise OSError('Ordner nicht gefunden')
            have = {f.name for f in files(EXTERN)}
            for f in reversed(files(LOCAL)):
                if f.name not in have:
                    write_atomic(EXTERN / f.name, f.read_bytes())
            probe = EXTERN / '.stammbaum-schreibtest'
            probe.write_text('ok')
            probe.unlink()
            prune(EXTERN)
            extern_state.update(ok=True, error='', last=datetime.now().isoformat(timespec='seconds'))
        except OSError as e:
            if extern_state['ok'] is not False:
                log(say('Zweites Sicherungsziel nicht beschreibbar:', 'Second backup target not writable:'), e)
            extern_state.update(ok=False, error=e.strerror or str(e))


def scheduler():
    while True:
        try:
            now = datetime.now()
            rev = int(get('rev', '0'))
            if now.hour >= HOUR and get('auto_day') != f'{now:%Y-%m-%d}':
                if rev != int(get('backup_rev', '-1')):
                    make_backup('automatisch')
                put('auto_day', f'{now:%Y-%m-%d}')
            sync_extern()
        except Exception as e:
            log(say('Fehler bei der automatischen Sicherung:', 'Automatic backup failed:'), repr(e))
        time.sleep(300)


def backup_info():
    out = []
    for f in files(LOCAL):
        d, t, label = NAME_RE.match(f.name).groups()
        out.append({'name': f.name, 'time': f'{d}T{t[:2]}:{t[2:4]}:{t[4:]}', 'label': label, 'size': f.stat().st_size})
    return {'items': out, 'extern': {'configured': bool(EXTERN), 'target': EXTERN_LABEL, **extern_state}, 'hour': HOUR}


# ---------------------------------------------------------------- Anmeldung

def token(issued):
    key = (get('secret') + PASSWORD).encode()
    return f'{issued}.' + hmac.new(key, str(issued).encode(), hashlib.sha256).hexdigest()


def token_ok(t):
    try:
        issued = int(t.split('.')[0])
    except ValueError:
        return False
    return time.time() - issued < 90 * 86400 and hmac.compare_digest(t, token(issued))


# ---------------------------------------------------------------- HTTP

class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version = 'Stammbaum'
    sys_version = ''
    timeout = 60

    def log_message(self, fmt, *args):
        pass

    def english(self):
        return (self.headers.get('X-Lang') or LANG) == 'en'

    def reply(self, code, body=b'', ctype='application/json; charset=utf-8', headers=()):
        if isinstance(body, dict) and self.english():
            body = dict(body)
            if 'error' in body:
                body['error'] = ENGLISH.get(body['error'], body['error'])
            if body.get('extern', {}).get('error'):
                body['extern'] = {**body['extern'], 'error': ENGLISH.get(body['extern']['error'], body['extern']['error'])}
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', CSP)
        hs = dict(headers)
        hs.setdefault('Cache-Control', 'no-store')
        for k, v in hs.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def authed(self):
        c = SimpleCookie()
        try:
            c.load(self.headers.get('Cookie', ''))
        except Exception:
            return False
        return 'stammbaum' in c and token_ok(c['stammbaum'].value)

    def body(self, limit=MAX_BODY):
        n = int(self.headers.get('Content-Length') or 0)
        if n < 0 or n > limit:
            self.close_connection = True
            raise ValueError('Zu groß')
        return json.loads(self.rfile.read(n) or b'{}')

    def cookie(self, value, age):
        s = f'stammbaum={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}'
        return s + ('; Secure' if self.headers.get('X-Forwarded-Proto', '').startswith('https') else '')

    def handle_any(self):
        path = self.path.split('?')[0]
        try:
            if path.startswith('/api/'):
                return self.api(path[5:])
            if self.command not in ('GET', 'HEAD'):
                return self.reply(405, {'error': 'Nicht erlaubt'})
            return self.static(path)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except (ValueError, KeyError, TypeError) as e:
            self.close_connection = True
            self.reply(400, {'error': f'{"Invalid request" if self.english() else "Ungültige Anfrage"}: {e}'})
        except Exception as e:
            log(say('Fehler:', 'Error:'), self.command, path, repr(e))
            self.close_connection = True
            self.reply(500, {'error': 'Interner Fehler'})

    do_GET = do_HEAD = do_POST = do_PUT = handle_any

    def static(self, path):
        name = path.lstrip('/') or 'index.html'
        if name == 'config.js':
            return self.reply(200, f'self.APP_LANG={json.dumps(LANG)};'.encode(), TYPES['.js'])
        f = APP / name
        if not re.fullmatch(r'[\w-]+(\.[\w-]+)+', name) or not f.is_file():
            return self.reply(404, {'error': 'Nicht gefunden'})
        data = f.read_bytes()
        tag = '"' + hashlib.sha256(data).hexdigest()[:20] + '"'
        if self.headers.get('If-None-Match') == tag:
            return self.reply(304, b'', headers={'ETag': tag, 'Cache-Control': 'no-cache'})
        self.reply(200, data, TYPES.get(f.suffix, 'application/octet-stream'), {'ETag': tag, 'Cache-Control': 'no-cache'})

    def api(self, p):
        m = self.command
        if p == 'health':
            get('rev')
            return self.reply(200, {'ok': True})
        if m != 'GET':
            # Schutz vor fremden Seiten: dieser Kopf lässt sich nur von der eigenen Oberfläche setzen
            if self.headers.get('X-Stammbaum') != '1':
                self.close_connection = True
                return self.reply(403, {'error': 'Nicht erlaubt'})
        if p == 'login' and m == 'POST':
            now = time.time()
            data = self.body(4096)  # ohne Anmeldung nur sehr kleine Anfragen annehmen
            with lock:
                fails[:] = [t for t in fails if now - t < 300]
                if len(fails) >= 10:
                    return self.reply(429, {'error': 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.'})
                if not hmac.compare_digest(str(data.get('password', '')).encode(), PASSWORD.encode()):
                    fails.append(now)
                    return self.reply(401, {'error': 'Das Passwort stimmt nicht'})
                fails.clear()
            return self.reply(200, {'ok': True}, headers={'Set-Cookie': self.cookie(token(int(now)), 90 * 86400)})
        if not self.authed():
            self.close_connection = True
            return self.reply(401, {'error': 'Bitte anmelden'})
        if p == 'logout' and m == 'POST':
            return self.reply(200, {'ok': True}, headers={'Set-Cookie': self.cookie('', 0)})
        if p == 'rev' and m == 'GET':
            return self.reply(200, {'rev': int(get('rev', '0'))})
        if p == 'state' and m == 'GET':
            rev, doc = state()
            return self.reply(200, {'rev': rev, 'doc': doc})
        if p == 'state' and m == 'PUT':
            data = self.body()
            new = data['doc']
            if not isinstance(new.get('persons'), dict) or not isinstance(new.get('unions'), dict):
                raise ValueError('Kein Stammbaum')
            new = {'persons': new['persons'], 'unions': new['unions'], 'meta': new.get('meta') or {}}
            with lock:
                rev, old = state()
                if data['rev'] != rev:
                    return self.reply(409, {'rev': rev, 'doc': old})
                if len(old['persons']) >= 5 and len(new['persons']) < len(old['persons']) / 2 and rev != int(get('backup_rev', '-1')):
                    make_backup('vor grosser Löschung')
                db.execute('BEGIN')
                try:
                    put('doc', json.dumps(new, ensure_ascii=False))
                    put('rev', rev + 1)
                    db.execute('COMMIT')
                except Exception:
                    db.execute('ROLLBACK')
                    raise
            return self.reply(200, {'rev': rev + 1})
        if p == 'photos' and m == 'GET':
            with lock:
                return self.reply(200, dict(db.execute('SELECT id, data FROM photos')))
        if p.startswith('photos/'):
            pid = p[7:]
            if not re.fullmatch(r'[\w-]{1,60}', pid):
                raise ValueError('Foto')
            if m == 'PUT':
                d = self.body()['data']
                if not re.fullmatch(r'data:image/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+', d):
                    raise ValueError('Kein Bild')
                with lock:
                    db.execute('INSERT OR REPLACE INTO photos (id,data) VALUES (?,?)', (pid, d))
                return self.reply(200, {'ok': True})
            if m == 'GET':
                with lock:
                    r = db.execute('SELECT data FROM photos WHERE id=?', (pid,)).fetchone()
                return self.reply(200, {'data': r[0]}) if r else self.reply(404, {'error': 'Nicht gefunden'})
        if p == 'backups' and m == 'GET':
            return self.reply(200, backup_info())
        if p == 'backups' and m == 'POST':
            return self.reply(200, {'name': make_backup(str(self.body().get('label') or 'manuell'))})
        if p.startswith('backups/') and m == 'GET':
            name = p[8:]
            if not NAME_RE.match(name) or not (LOCAL / name).is_file():
                return self.reply(404, {'error': 'Nicht gefunden'})
            return self.reply(200, (LOCAL / name).read_bytes(), headers={'Content-Disposition': f'attachment; filename="{name}"'})
        self.close_connection = True
        self.reply(404, {'error': 'Nicht gefunden'})


def main():
    if not PASSWORD:
        log(say('FEHLER: STAMMBAUM_PASSWORT ist nicht gesetzt. Bitte in der .env eintragen.', 'ERROR: STAMMBAUM_PASSWORT (the login password) is not set. Please add it to .env.'))
        sys.exit(1)
    open_db()
    threading.Thread(target=scheduler, daemon=True).start()
    target = EXTERN_LABEL or EXTERN or say('keins', 'none')
    log(say(f'Stammbaum läuft auf Port {PORT}, Daten in {DATA}, zweites Sicherungsziel: {target}', f'Family tree running on port {PORT}, data in {DATA}, second backup target: {target}'))
    srv = ThreadingHTTPServer((BIND, PORT), Handler)
    srv.daemon_threads = True
    import signal
    signal.signal(signal.SIGTERM, lambda *_: threading.Thread(target=srv.shutdown).start())
    srv.serve_forever()
    with lock:
        db.close()


if __name__ == '__main__':
    main()
