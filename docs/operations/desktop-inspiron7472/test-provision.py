#!/usr/bin/env python3
"""Rehearses a clean installation of DentalMedic on a disposable home.

Run it anywhere - the workstation that holds the repository, or the target:

    python3 test-provision.py [--keep]

It copies the deployed source tree into a throw-away home directory, writes
the source manifest the way a release does, and runs the provisioner against
it. The live installation is never touched: everything happens under a
temporary directory, with HOME pointing at it.

What it proves:

1. a clean installation creates the credentials, the compose file, the
   wrapper, the desktop entry and the icon - the icon is rasterised from
   `app/icon.svg` into the six themed sizes, and each PNG has the size it
   claims to have;
2. running it again changes nothing: the credentials are the same, the files
   are the same bytes, and no backup is written;
3. a file that arrives truncated is refused: the manifest does not bless the
   damaged content, and the installer refuses to install a half-written
   provisioner, leaving the previous one untouched;
4. the real home directory is exactly as it was before the test.

Exit code 0 means every check passed. Nothing secret is printed: the values
are compared, never shown.
"""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import struct
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OPS = HERE
# Where the provisioner lives inside the deployed tree.
RELATIVE = pathlib.Path('docs/operations/desktop-inspiron7472')

results = []


def step(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f'  ({detail})' if detail else ''))
    return bool(ok)


def digest(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def png_size(path):
    """Returns (width, height) of a PNG, read from its header."""
    data = pathlib.Path(path).read_bytes()
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        return None
    width, height = struct.unpack('>II', data[16:24])
    return width, height


def tracked_files():
    """The files that make up the deployed tree.

    In the repository it is the list of tracked files. On the target the tree
    is not a git checkout - it is a copy - so the tree itself is walked, with
    the runtime directories left out.
    """
    try:
        out = subprocess.run(
            ['git', '-C', str(ROOT), 'ls-files', '--cached', '--others', '--exclude-standard'],
            capture_output=True,
            text=True,
            check=True,
        )
        files = [line for line in out.stdout.splitlines() if line.strip()]
        if files:
            return files
    except (OSError, subprocess.CalledProcessError):
        pass
    return deployed_tree_files()


def deployed_tree_files():
    """The files of a deployed tree that is not a git checkout."""
    skip_dirs = {'.git', 'node_modules', '.next', 'coverage', 'data', 'browser', 'backups'}
    files = []
    for base, directories, names in os.walk(ROOT):
        directories[:] = [name for name in directories if name not in skip_dirs]
        for name in names:
            path = pathlib.Path(base) / name
            relative = path.relative_to(ROOT)
            if str(relative).startswith('lib/generated'):
                continue
            if path.is_symlink() or not path.is_file():
                continue
            # Backups and half-written files are not part of the tree.
            if '.bak.' in name or name.endswith('.new'):
                continue
            files.append(str(relative))
    return sorted(files)


def run(command, env=None, cwd=None):
    return subprocess.run(command, capture_output=True, text=True, env=env, cwd=cwd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keep', action='store_true', help='keeps the temporary directory')
    args = parser.parse_args()

    real_home = pathlib.Path.home()
    real_cfg = real_home / '.config/dentalmedic'
    before = (real_cfg.exists(), real_cfg.stat().st_mtime if real_cfg.exists() else 0)

    work = pathlib.Path(tempfile.mkdtemp(prefix='dentalmedic-clean-install-'))
    home = work / 'home'
    app = home / '.local/share/dentalmedic'
    cfg = home / '.config/dentalmedic'
    stub = work / 'bin'
    app.mkdir(parents=True)
    cfg.mkdir(parents=True)
    stub.mkdir()

    # A stub for docker: the provisioning asks it to set the ownership of the
    # uploads directory, which is the container's business. Here it only has
    # to be recorded.
    docker_log = work / 'docker.log'
    docker = stub / 'docker'
    docker.write_text('#!/bin/sh\necho "$@" >> "' + str(docker_log) + '"\nexit 0\n')
    docker.chmod(0o755)
    env = dict(os.environ)
    env['HOME'] = str(home)
    env['PATH'] = str(stub) + os.pathsep + env.get('PATH', '')

    # The tree, copied file by file, and the digests of what was copied.
    files = tracked_files()
    digests = {}
    for rel in files:
        source = ROOT / rel
        if not source.is_file():
            continue
        destination = app / rel
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
        digests[rel] = digest(destination)
    digest_file = work / 'digests.txt'
    digest_file.write_text(''.join(f'{digests[rel]}  {rel}\n' for rel in sorted(digests)))
    file_list = work / 'files.txt'
    file_list.write_text(''.join(f'{rel}\n' for rel in sorted(digests)))

    commit = '0' * 39 + '1'
    image = 'dentalmedic-local:source-test'

    # The manifest, written the way the release writes it - with the digests
    # computed on this machine, so a truncated file cannot be blessed.
    wrote = run([
        sys.executable, str(OPS / 'write-manifest.py'),
        '--commit', commit, '--version', '0.0.0-test', '--image', image,
        '--files', str(file_list), '--digests', str(digest_file),
        '--app', str(app), '--cfg', str(cfg),
    ])
    if not step('o manifesto da fonte é escrito', wrote.returncode == 0, wrote.stderr.strip()[:200]):
        print(wrote.stdout)
        return 1

    # The provisioner, installed from the verified tree, exactly as a release
    # installs it.
    installed = run([
        sys.executable, str(OPS / 'install-provision.py'),
        '--app', str(app), '--cfg', str(cfg),
    ], env=env)
    if not step('o provisionador é instalado a partir da árvore verificada',
                installed.returncode == 0, installed.stderr.strip()[:200]):
        print(installed.stdout)
        return 1
    target = cfg / 'provision.py'
    step('o provisionador instalado é o da árvore, byte a byte',
         target.is_file() and target.read_bytes() == (app / RELATIVE / 'provision.py').read_bytes())
    step('o provisionador instalado só o dono o lê', target.is_file() and target.stat().st_mode & 0o777 == 0o700)

    # The clean installation itself.
    first = run([sys.executable, str(target)], env=env)
    if not step('o provisionamento termina sem erro', first.returncode == 0, first.stderr.strip()[:300]):
        print(first.stdout)
        return 1
    step('a árvore é verificada antes do provisionamento',
         f'Source verified: {len(digests)} files' in first.stdout)
    step('a propriedade dos uploads é tratada pelo docker',
         docker_log.exists() and 'chown 1001' in docker_log.read_text())

    app_env = cfg / 'app.env'
    db_env = cfg / 'db.env'
    step('as credenciais são geradas', app_env.is_file() and db_env.is_file())
    step('as credenciais são só do dono',
         app_env.is_file() and app_env.stat().st_mode & 0o777 == 0o600
         and db_env.is_file() and db_env.stat().st_mode & 0o777 == 0o600)
    if app_env.is_file():
        values = dict(
            line.split('=', 1) for line in app_env.read_text().splitlines() if '=' in line
        )
        step('as credenciais têm as chaves esperadas',
             all(values.get(key) for key in ['DATABASE_URL', 'NEXTAUTH_SECRET', 'ENCRYPTION_KEY', 'CRON_SECRET']))
        # Nothing secret reaches the output. Only the keys that carry a secret
        # are looked at: a flag with the value "1" is not a leak.
        secrets = ['DATABASE_URL', 'NEXTAUTH_SECRET', 'ENCRYPTION_KEY', 'CRON_SECRET']
        leaked = [key for key in secrets if values.get(key) and values[key] in first.stdout]
        step('nenhum segredo é impresso', not leaked, ', '.join(leaked))

    compose = cfg / 'compose.yaml'
    step('o compose é escrito', compose.is_file() and 'name: dentalmedic' in compose.read_text())
    step('o compose só o dono o lê', compose.is_file() and compose.stat().st_mode & 0o777 == 0o600)

    wrapper = home / '.local/bin/dentalmedic'
    step('o comando dentalmedic é instalado', wrapper.is_file() and wrapper.stat().st_mode & 0o777 == 0o755)
    syntax = run(['bash', '-n', str(wrapper)])
    step('o comando dentalmedic é bash válido', syntax.returncode == 0, syntax.stderr.strip()[:200])

    desktop = home / '.local/share/applications/dentalmedic.desktop'
    step('a entrada do menu é instalada', desktop.is_file() and 'Icon=dentalmedic' in desktop.read_text())

    # The icon: the point of the exercise.
    svg = home / '.local/share/icons/hicolor/scalable/apps/dentalmedic.svg'
    step('o SVG escalável é instalado',
         svg.is_file() and svg.read_bytes() == (app / 'app/icon.svg').read_bytes())
    rendered = {}
    for size in (16, 32, 48, 64, 128, 256):
        png = home / f'.local/share/icons/hicolor/{size}x{size}/apps/dentalmedic.png'
        if not png.is_file():
            step(f'o PNG de {size} px é gerado', False)
            continue
        dimensions = png_size(png)
        rendered[size] = png.read_bytes()
        step(f'o PNG de {size} px é gerado com o tamanho certo',
             dimensions == (size, size) and len(png.read_bytes()) > 100,
             f'{dimensions[0]}x{dimensions[1]}, {len(png.read_bytes())} bytes' if dimensions else 'não é um PNG')
    step('os seis tamanhos são distintos uns dos outros',
         len(set(rendered.values())) == len(rendered), f'{len(set(rendered.values()))} de {len(rendered)}')

    # The tree is not written to, apart from the file the provisioner owns.
    current = set()
    for path in app.rglob('*'):
        if path.is_file():
            current.add(str(path.relative_to(app)))
    extra = current - set(digests)
    step('a provisionação só acrescenta o Dockerfile.dockerignore',
         extra <= {'Dockerfile.dockerignore'} and (app / 'Dockerfile.dockerignore').is_file(),
         ', '.join(sorted(extra)))

    # Nothing half-written is left behind.
    leftovers = [str(p) for p in cfg.iterdir() if p.name.endswith('.new')]
    step('nenhum ficheiro temporário fica por limpar', not leftovers, ', '.join(leftovers))

    # The second run: the same installation, provisioned again.
    credentials = digest(app_env)
    second = run([sys.executable, str(target)], env=env)
    if not step('a segunda provisionamento termina sem erro', second.returncode == 0, second.stderr.strip()[:300]):
        print(second.stdout)
        return 1
    step('as credenciais são as mesmas', digest(app_env) == credentials)
    step('a segunda passagem não reescreve nada',
         'Backups: none (new installation or unchanged files)' in second.stdout,
         second.stdout.strip().splitlines()[-1][:120] if second.stdout.strip() else '')
    backups = [p.name for p in cfg.iterdir() if '.bak.' in p.name]
    step('nenhuma cópia de segurança nova', not backups, ', '.join(backups))
    step('os PNG do ícone são os mesmos bytes',
         all((home / f'.local/share/icons/hicolor/{size}x{size}/apps/dentalmedic.png').read_bytes() == png
             for size, png in rendered.items()))

    # A truncated file must not be blessed.
    victim = app / 'app/icon.svg'
    original = victim.read_bytes()
    victim.write_bytes(original[: len(original) // 2])
    truncated = run([
        sys.executable, str(OPS / 'write-manifest.py'),
        '--commit', commit, '--version', '0.0.0-test', '--image', image,
        '--files', str(file_list), '--digests', str(digest_file),
        '--app', str(app), '--cfg', str(cfg),
    ])
    step('um ficheiro truncado é recusado pelo manifesto',
         truncated.returncode != 0 and 'truncamento' in (truncated.stdout + truncated.stderr),
         (truncated.stdout + truncated.stderr).strip().splitlines()[-1][:160]
         if (truncated.stdout + truncated.stderr).strip() else '')
    victim.write_bytes(original)

    # A truncated provisioner must not be installed, and the one in place
    # must survive the attempt untouched.
    provisioner = app / RELATIVE / 'provision.py'
    good = provisioner.read_bytes()
    provisioner.write_bytes(good[: len(good) // 3])
    refused = run([
        sys.executable, str(OPS / 'install-provision.py'),
        '--app', str(app), '--cfg', str(cfg),
    ], env=env)
    step('um provisionador truncado não é instalado',
         refused.returncode != 0 and 'does not match' in (refused.stdout + refused.stderr),
         (refused.stdout + refused.stderr).strip().splitlines()[-1][:160]
         if (refused.stdout + refused.stderr).strip() else '')
    step('o provisionador em vigor não é tocado pela recusa',
         target.read_bytes() == good)
    provisioner.write_bytes(good)

    # And the real home directory is exactly as it was.
    after = (real_cfg.exists(), real_cfg.stat().st_mtime if real_cfg.exists() else 0)
    step('a instalação real não é tocada', before == after,
         f'{real_cfg} antes {before} depois {after}')

    if not args.keep:
        shutil.rmtree(work, ignore_errors=True)
    else:
        print(f'\nDirectório temporário conservado: {work}')

    failed = [name for name, ok, _ in results if not ok]
    print()
    print('RESULTADO:', 'todos os passos passaram' if not failed else f'falharam: {failed}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
