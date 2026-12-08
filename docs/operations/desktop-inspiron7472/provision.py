#!/usr/bin/env python3
"""Install target-local config; never print credentials.

This file is versioned in the repository and installed on the target by
`install-provision.py`, which checks its SHA-256 against the source manifest
before copying it into `~/.config/dentalmedic/provision.py`. The copy in the
target's config directory is the one the release runs; the one in the
repository is the one that is reviewed.

The provisioner is relocatable: everything is resolved from the home
directory, so a clean installation can be rehearsed with HOME pointing at a
disposable directory without touching a live installation.

What it does, in order:

1. verifies the deployed source tree against the manifest (SHA-256);
2. generates the credentials on the target, once, and reuses them;
3. creates the runtime directories;
4. writes `compose.yaml`, the wrapper, the desktop entry;
5. installs the icon: the scalable SVG and the six themed PNG sizes,
   rasterised from `app/icon.svg`, then the desktop caches are rebuilt.

Every file it writes is written atomically: a partial file is never visible
under the final name, and a file that did not change is not rewritten.
"""
from pathlib import Path
import datetime
import fcntl
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import tempfile
import time

os.umask(0o077)
home = Path.home()
app = home / '.local/share/dentalmedic'
cfg = home / '.config/dentalmedic'
stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
backups = []

# The provisioning is serialised: two releases running at once would write
# the configuration of two different trees into the same directory. The lock
# is separate from `operation.lock` (the one the wrapper uses) so that a
# provisioning never waits behind a backup, and never deadlocks with one.
LOCK_WAIT_SECONDS = 300


def acquire_lock():
    """Takes the provisioning lock, waiting for a concurrent run to finish."""
    cfg.mkdir(parents=True, exist_ok=True)
    fd = os.open(str(cfg / 'provision.lock'), os.O_RDWR | os.O_CREAT, 0o600)
    deadline = time.monotonic() + LOCK_WAIT_SECONDS
    while True:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return fd
        except OSError:
            if time.monotonic() >= deadline:
                os.close(fd)
                raise SystemExit(
                    f'Another provisioning run has held the lock for more than '
                    f'{LOCK_WAIT_SECONDS} seconds.'
                )
            time.sleep(2)


def put(path, content, mode=0o600):
    """Writes `content` to `path` atomically and durably.

    The content is written to a temporary file in the same directory, flushed
    to the disk, and only then renamed over the target: a reader never sees a
    half-written file, and a crash cannot leave one behind. A file whose
    content is already what it should be is left alone - it is not rewritten,
    and it gets no backup.
    """
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        raise SystemExit(f'Refusing symlink: {path}')
    data = content.encode() if isinstance(content, str) else content
    if path.exists() and path.read_bytes() == data:
        path.chmod(mode)
        return
    if path.exists():
        backup = Path(str(path) + '.bak.' + stamp)
        if backup.exists():
            raise SystemExit(f'Backup already exists: {backup}')
        shutil.copy2(path, backup)
        backups.append(str(backup))
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=path.name + '.', suffix='.new')
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        tmp.chmod(mode)
        os.replace(tmp, path)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    dir_fd = os.open(str(path.parent), os.O_RDONLY)
    try:
        os.fsync(dir_fd)
    finally:
        os.close(dir_fd)


# The themed icon: one vector source, rasterised into the sizes the desktop
# expects. rsvg-convert is the right tool; where it is absent the ImageMagick
# delegate points at it too, so ImageMagick falls back to its own renderer,
# which drops the gradients and the filters. Chrome is the next best: it is
# the same engine that draws the icon in the browser.
ICON_SIZES = (16, 32, 48, 64, 128, 256)
theme = home / '.local/share/icons/hicolor'


def rasterise(svg: bytes, size: int):
    """Renders the icon at `size` px. Returns the PNG bytes, or None."""
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / 'icon.svg'
        src.write_bytes(svg)
        out = Path(tmp) / f'icon-{size}.png'
        rsvg = shutil.which('rsvg-convert')
        if rsvg:
            done = subprocess.run(
                [rsvg, '-w', str(size), '-h', str(size), str(src), '-o', str(out)],
                capture_output=True,
                timeout=120,
            )
            if done.returncode == 0 and out.exists():
                return out.read_bytes()
        chrome = shutil.which('google-chrome') or shutil.which('chromium')
        if chrome:
            page = Path(tmp) / 'page.html'
            page.write_text(
                '<html><body style="margin:0">'
                f'<img src="{src.as_uri()}" width="{size}" height="{size}">'
                '</body></html>'
            )
            try:
                subprocess.run(
                    [
                        chrome,
                        '--headless=new',
                        '--disable-gpu',
                        '--no-sandbox',
                        '--hide-scrollbars',
                        '--default-background-color=00000000',
                        f'--window-size={size},{size}',
                        f'--user-data-dir={tmp}/profile',
                        f'--screenshot={out}',
                        page.as_uri(),
                    ],
                    capture_output=True,
                    timeout=180,
                )
            except subprocess.TimeoutExpired:
                return None
            if out.exists():
                return out.read_bytes()
        return None


def refresh_icon_caches():
    """Rebuilds the caches that hold the icon: the GTK theme and the KDE one."""
    for tool, args in (
        ('gtk-update-icon-cache', ['-f', '-t', str(theme)]),
        # --noincremental, because an incremental run leaves the icon cache
        # alone when the theme index did not change - and the icons did.
        ('kbuildsycoca5', ['--noincremental']),
    ):
        found = shutil.which(tool)
        if not found:
            continue
        try:
            subprocess.run([found] + args, capture_output=True, timeout=180)
        except subprocess.TimeoutExpired:
            print(f'{tool} timed out; the cache will be rebuilt on the next run.')


lock_fd = acquire_lock()

manifest_path = cfg / 'source-manifest.json'
if not manifest_path.is_file():
    raise SystemExit(
        f'No source manifest at {manifest_path}: the deployed tree was never '
        f'verified, so it will not be provisioned.'
    )
try:
    manifest = json.loads(manifest_path.read_text())
except json.JSONDecodeError as error:
    raise SystemExit(f'The source manifest is not readable JSON: {error}')
for rel, digest in manifest['sha256'].items():
    path = app / rel
    if not path.is_file():
        raise SystemExit(f'Source missing on the target: {rel}')
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise SystemExit(f'Source mismatch: {rel}')
print(f"Source verified: {len(manifest['sha256'])} files at {manifest['commit']}")

# Credentials are generated ON THE TARGET and reused unchanged on repeated runs.
app_env, db_env = cfg / 'app.env', cfg / 'db.env'
if app_env.exists() != db_env.exists():
    raise SystemExit('Partial credential installation: refusing to rotate DB credentials')
if not app_env.exists():
    password = secrets.token_hex(32)
    root_password = secrets.token_hex(32)
    app_values = {
        'DATABASE_URL': 'mysql' + '://' + 'dental:' + password + '@mysql:3306/dental_medic?connection_limit=10&pool_timeout=20',
        'NEXTAUTH_SECRET': secrets.token_hex(32),
        'NEXTAUTH_URL': 'http://localhost:3100',
        'NEXT_PUBLIC_APP_URL': 'http://localhost:3100',
        'ENCRYPTION_KEY': secrets.token_hex(32),
        'CRON_SECRET': secrets.token_hex(32),
        'NODE_ENV': 'production',
        'NEXT_TELEMETRY_DISABLED': '1',
        'STORAGE_DRIVER': 'local',
        'MAX_FILE_SIZE': '10485760',
        'LOG_LEVEL': 'info',
    }
    db_values = {'MYSQL_ROOT_PASSWORD': root_password, 'MYSQL_DATABASE': 'dental_medic', 'MYSQL_USER': 'dental', 'MYSQL_PASSWORD': password}
    put(app_env, ''.join(f'{k}={v}\n' for k, v in app_values.items()))
    put(db_env, ''.join(f'{k}={v}\n' for k, v in db_values.items()))
for path in (app_env, db_env):
    path.chmod(0o600)

for directory in ('data', 'browser', 'backups'):
    (app / directory).mkdir(parents=True, exist_ok=True)
    (app / directory).chmod(0o700)
# The image owns uploads; the host user's group must retain backup access.
# Change ONLY this dedicated directory, never recursively rewrite patient files.
uploads = app / 'data/uploads'
uploads.mkdir(exist_ok=True)
meta = uploads.stat()
if meta.st_uid != 1001 or meta.st_gid != os.getgid() or meta.st_mode & 0o7777 != 0o2770:
    try:
        subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--mount', f'type=bind,src={uploads},dst=/uploads', 'alpine:3.23', 'sh', '-c', f'chown 1001:{os.getgid()} /uploads && chmod 2770 /uploads'], check=True)
    except FileNotFoundError:
        raise SystemExit('docker is not installed: the ownership of the uploads cannot be set.')
    except subprocess.CalledProcessError as error:
        raise SystemExit(
            f'The ownership of {uploads} could not be set: docker exited with '
            f'{error.returncode}.'
        )

image = manifest.get('deployment_image') or ('dentalmedic-local:source-' + manifest['commit'][:12])
compose = f'''name: dentalmedic
services:
  mysql:
    image: mysql:8.4
    restart: unless-stopped
    env_file: {cfg}/db.env
    command: ['--max-connections=151']
    volumes:
      - {app}/data/mysql:/var/lib/mysql
    healthcheck:
      test: ['CMD-SHELL', 'mysqladmin ping -h 127.0.0.1 --silent']
      interval: 10s
      timeout: 5s
      retries: 12
      start_period: 60s
    logging:
      driver: json-file
      options: {{max-size: '10m', max-file: '3'}}
  migrate:
    image: {image}
    pull_policy: never
    restart: 'no'
    command: ['node', 'node_modules/prisma/build/index.js', 'migrate', 'deploy']
    env_file: {cfg}/app.env
    depends_on:
      mysql: {{condition: service_healthy}}
  app:
    image: {image}
    pull_policy: never
    build:
      context: {app}
      dockerfile: Dockerfile
      network: host
    restart: unless-stopped
    env_file: {cfg}/app.env
    ports: ['127.0.0.1:3100:3000']
    volumes:
      - {app}/data/uploads:/app/uploads
    depends_on:
      mysql: {{condition: service_healthy}}
      migrate: {{condition: service_completed_successfully}}
    logging:
      driver: json-file
      options: {{max-size: '10m', max-file: '3'}}
'''
put(cfg / 'compose.yaml', compose)
# Keep runtime data and browser sessions OUT of future Docker build contexts.
dockerignore = app / '.dockerignore'
base_ignore = dockerignore.read_text() if dockerignore.is_file() else ''
put(app / 'Dockerfile.dockerignore', base_ignore + '\n/data\n/browser\n/backups\n/Dockerfile.dockerignore.bak.*\n', 0o644)

wrapper = r'''#!/bin/bash
set -euo pipefail
umask 077
APP="$HOME/.local/share/dentalmedic"
CFG="$HOME/.config/dentalmedic"
URL=http://localhost:3100
compose() { docker compose --project-name dentalmedic -f "$CFG/compose.yaml" "$@"; }
ready() { curl -fsS --max-time 3 http://127.0.0.1:3100/api/ready >/dev/null 2>&1; }
start() {
  if ! ready; then
    compose up -d --no-build
    for ((i=0; i<120; i++)); do
      if ready; then return 0; fi
      sleep 1
    done
    printf 'DentalMedic did not become ready. Inspect docker compose logs locally.\n' >&2
    return 1
  fi
}
case "${1:-open}" in
  version) python3 -c 'import json,pathlib; x=json.loads((pathlib.Path.home()/".config/dentalmedic/source-manifest.json").read_text()); print("DentalMedic",x["version"],x["commit"])' ;;
  status) compose ps -a; ready ;;
  start) exec 9>"$CFG/operation.lock"; flock -w 180 9; start ;;
  stop) exec 9>"$CFG/operation.lock"; flock -w 180 9; compose stop app mysql ;;
  open)
    exec 9>"$CFG/operation.lock"; flock -w 180 9; start; flock -u 9; exec 9>&-
    if command -v google-chrome >/dev/null; then
      exec google-chrome --user-data-dir="$APP/browser" --class=DentalMedic --no-first-run --no-default-browser-check --app="$URL"
    else
      exec xdg-open "$URL"
    fi
    ;;
  backup)
    exec 9>"$CFG/operation.lock"; flock -w 180 9
    stamp=$(date +%Y%m%d-%H%M%S)
    target="$APP/backups/snapshot.bak.$stamp"
    mkdir -m 700 "$target"
    was_running=$(compose ps --status running -q app)
    resume() { if [[ -n "$was_running" ]]; then compose start app >/dev/null; fi; }
    trap resume EXIT
    compose stop app
    compose exec -T mysql sh -c 'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysqldump --user="$MYSQL_USER" --single-transaction --no-tablespaces --routines --triggers "$MYSQL_DATABASE"' > "$target/database.sql"
    test -s "$target/database.sql"
    tar -czf "$target/uploads.tar.gz" -C "$APP/data" uploads
    tar -czf "$target/config.tar.gz" -C "$HOME/.config" dentalmedic
    tar --exclude='./data' --exclude='./browser' --exclude='./backups' -czf "$target/source.tar.gz" -C "$APP" .
    icons=".local/share/icons/hicolor/scalable/apps/dentalmedic.svg"
    for s in 16 32 48 64 128 256; do
      f=".local/share/icons/hicolor/${s}x${s}/apps/dentalmedic.png"
      [ -f "$HOME/$f" ] && icons="$icons $f"
    done
    tar -czf "$target/desktop.tar.gz" -C "$HOME" .local/bin/dentalmedic .local/share/applications/dentalmedic.desktop $icons
    (cd "$target"; sha256sum database.sql uploads.tar.gz config.tar.gz source.tar.gz desktop.tar.gz > SHA256SUMS)
    printf '%s\n' "$target"
    ;;
  *) printf 'Usage: dentalmedic [open|start|stop|status|version|backup]\n' >&2; exit 2 ;;
esac
'''
put(home / '.local/bin/dentalmedic', wrapper, 0o755)
put(home / '.local/share/applications/dentalmedic.desktop', f'''[Desktop Entry]
Type=Application
Name=DentalMedic
Comment=Local dental clinic management
Exec={home}/.local/bin/dentalmedic open
TryExec={home}/.local/bin/dentalmedic
Icon=dentalmedic
Terminal=false
Categories=Office;MedicalSoftware;
Keywords=dental;clinic;patients;
StartupWMClass=DentalMedic
StartupNotify=true
''', 0o644)
icon_source = app / 'app/icon.svg'
if not icon_source.is_file():
    raise SystemExit(f'The icon source is missing: {icon_source}')
svg_bytes = icon_source.read_bytes()
put(home / '.local/share/icons/hicolor/scalable/apps/dentalmedic.svg', svg_bytes, 0o644)
rendered = 0
for size in ICON_SIZES:
    png = rasterise(svg_bytes, size)
    if png is None:
        print(f'No renderer for the {size} px icon; the previous file is kept.')
        break
    put(theme / f'{size}x{size}/apps/dentalmedic.png', png, 0o644)
    rendered += 1
if rendered:
    refresh_icon_caches()
print(f'Installed config, wrapper, desktop entry and icon ({rendered} of {len(ICON_SIZES)} sizes rasterised); no secrets printed.')
print('Backups: ' + (', '.join(backups) if backups else 'none (new installation or unchanged files)'))
os.close(lock_fd)
