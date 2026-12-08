#!/usr/bin/env python3
"""Installs the provisioner from the deployed source tree, verified.

The provisioner is versioned in the repository and travels with the release,
inside the verified tree. This script copies it into the configuration
directory of the target, where the release runs it from.

The copy is checked twice before it lands:

- the source must be listed in the source manifest, and its SHA-256 must be
  the one the manifest records. A file that arrived truncated, or a tree that
  was tampered with, is refused - the install stops instead of installing a
  half-written installer;
- the bytes are written to a temporary file in the same directory, flushed to
  the disk, and renamed over the target, so the file under the final name is
  never partial.

The previous provisioner is kept next to the new one with the `.bak.<stamp>`
suffix, and nothing is printed but paths, counts and digests - never the
content of the file.

    python3 install-provision.py [--app <dir>] [--cfg <dir>] [--source <file>]
                                 [--target <file>] [--manifest <file>]
"""
import argparse
import datetime
import hashlib
import json
import os
import pathlib
import shutil
import sys
import tempfile

DEFAULT_RELATIVE = 'docs/operations/desktop-inspiron7472/provision.py'


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', default='/home/abilidebob/.local/share/dentalmedic',
                        help='the deployed source tree')
    parser.add_argument('--cfg', default='/home/abilidebob/.config/dentalmedic',
                        help='the configuration directory of the target')
    parser.add_argument('--source', default=None,
                        help=f'the provisioner to install (default: <app>/{DEFAULT_RELATIVE})')
    parser.add_argument('--target', default=None,
                        help='where to install it (default: <cfg>/provision.py)')
    parser.add_argument('--manifest', default=None,
                        help='the source manifest (default: <cfg>/source-manifest.json)')
    return parser.parse_args()


def main():
    args = parse_args()
    app = pathlib.Path(args.app).resolve()
    cfg = pathlib.Path(args.cfg).resolve()
    source = pathlib.Path(args.source).resolve() if args.source else app / DEFAULT_RELATIVE
    target = pathlib.Path(args.target).resolve() if args.target else cfg / 'provision.py'
    manifest_path = pathlib.Path(args.manifest).resolve() if args.manifest else cfg / 'source-manifest.json'

    if not manifest_path.is_file():
        raise SystemExit(f'No source manifest at {manifest_path}: nothing was verified.')
    try:
        manifest = json.loads(manifest_path.read_text())
    except json.JSONDecodeError as error:
        raise SystemExit(f'The source manifest is not readable JSON: {error}')

    try:
        relative = source.relative_to(app)
    except ValueError:
        raise SystemExit(f'The provisioner is not inside the deployed tree: {source}')

    expected = manifest.get('sha256', {}).get(str(relative))
    if expected is None:
        raise SystemExit(
            f'{relative} is not listed in the source manifest: the provisioner '
            f'would be installed unverified.'
        )
    if not source.is_file():
        raise SystemExit(f'The provisioner is missing from the tree: {source}')

    data = source.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if digest != expected:
        raise SystemExit(
            f'The provisioner does not match the manifest: {relative} '
            f'(expected {expected[:12]}, found {digest[:12]}). It is refused.'
        )

    if target.exists() and not target.is_symlink() and target.read_bytes() == data:
        target.chmod(0o700)
        print(f'Provisioner already installed and identical: {target}')
        return 0

    cfg.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    if target.exists():
        if target.is_symlink():
            raise SystemExit(f'Refusing symlink: {target}')
        backup = pathlib.Path(str(target) + '.bak.' + stamp)
        if backup.exists():
            raise SystemExit(f'Backup already exists: {backup}')
        shutil.copy2(target, backup)
        print(f'Previous provisioner kept at {backup}')

    fd, tmp_name = tempfile.mkstemp(dir=str(target.parent), prefix=target.name + '.', suffix='.new')
    tmp = pathlib.Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        tmp.chmod(0o700)
        os.replace(tmp, target)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    dir_fd = os.open(str(target.parent), os.O_RDONLY)
    try:
        os.fsync(dir_fd)
    finally:
        os.close(dir_fd)

    print(f'Provisioner installed: {target} (sha256 {digest[:12]}, {len(data)} bytes)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
