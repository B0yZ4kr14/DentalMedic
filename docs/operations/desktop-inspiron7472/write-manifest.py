#!/usr/bin/env python3
"""Writes the source manifest of a deployed release. Never prints secrets.

Runs on the target, after the source has been synchronised there:

    python3 write-manifest.py --commit <sha40> --version <x.y.z> \\
        --image <tag> --files <lista> [--digests <lista de digest>] [--note <texto>]

The manifest is what `provision.py` verifies: it holds the commit, the version
and the SHA-256 of every file that belongs to the deployed tree. A file that is
missing on the target stops the operation instead of being ignored.

The digests are optional, and they are what makes the manifest worth having.
Without them the digests are computed from whatever arrived on the target, so
a file that was truncated in transit is recorded as it is - and the manifest
then agrees with the damage. With them the digests come from the machine the
release was built on, and a file whose bytes differ from the ones that were
released stops the operation instead of being blessed.
"""
import argparse
import hashlib
import json
import os
import pathlib
import sys
import tempfile

APP = pathlib.Path('/home/abilidebob/.local/share/dentalmedic')
CFG = pathlib.Path('/home/abilidebob/.config/dentalmedic')
ORIGIN = 'https://github.com/B0yZ4kr14/DentalMedic.git'


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True, help='the full commit SHA of the release')
    parser.add_argument('--version', required=True, help='the version of the release')
    parser.add_argument('--image', required=True, help='the image tag the release runs on')
    parser.add_argument('--files', required=True, help='the list of files that belong to the tree')
    parser.add_argument('--digests', default=None,
                        help='the SHA-256 of every file, computed on the source machine')
    parser.add_argument('--app', default=None, help='the deployed source tree')
    parser.add_argument('--cfg', default=None, help='the configuration directory of the target')
    parser.add_argument('--note', default=None, help='a sentence about the release, for the manifest')
    return parser.parse_args()


def read_digests(path):
    """Reads a `sha256sum` style file: <digest>  <relative path>."""
    digests = {}
    for number, line in enumerate(pathlib.Path(path).read_text().splitlines(), start=1):
        if not line.strip():
            continue
        digest, _, relative = line.partition('  ')
        if not digest or not relative:
            raise SystemExit(f'{path}:{number}: not a "digest  path" line.')
        if relative in digests:
            raise SystemExit(f'{path}:{number}: {relative} appears twice.')
        digests[relative] = digest
    return digests


def main():
    args = parse_args()
    app = pathlib.Path(args.app).resolve() if args.app else APP
    cfg = pathlib.Path(args.cfg).resolve() if args.cfg else CFG

    files = [
        line.strip()
        for line in pathlib.Path(args.files).read_text().splitlines()
        if line.strip()
    ]
    if not files:
        raise SystemExit('A lista de ficheiros está vazia.')

    sha = {}
    missing = []
    for rel in files:
        path = app / rel
        if not path.is_file():
            missing.append(rel)
            continue
        sha[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    if missing:
        for rel in missing[:20]:
            print(f'Falta no destino: {rel}')
        raise SystemExit(f'{len(missing)} ficheiros da lista não estão no destino.')

    if args.digests:
        expected = read_digests(args.digests)
        if set(expected) != set(files):
            only_expected = sorted(set(expected) - set(files))
            only_files = sorted(set(files) - set(expected))
            for rel in only_expected[:10]:
                print(f'Nos digest e não na lista: {rel}')
            for rel in only_files[:10]:
                print(f'Na lista e não nos digest: {rel}')
            raise SystemExit('A lista de ficheiros e a lista de digest não são a mesma.')
        altered = [rel for rel, digest in expected.items() if sha[rel] != digest]
        if altered:
            for rel in altered[:20]:
                print(f'Conteúdo diferente do publicado: {rel}')
            raise SystemExit(
                f'{len(altered)} ficheiros não são os que foram publicados '
                f'(verificação de truncamento).'
            )
        # The manifest records the digests of the release, not the ones read
        # back from the target: they are the same, and now they are proven.
        sha = expected

    manifest_path = cfg / 'source-manifest.json'
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text())
    else:
        manifest = {'origin': ORIGIN, 'local_untracked_included': []}
    manifest['origin'] = ORIGIN
    manifest['commit'] = args.commit
    manifest['version'] = args.version
    manifest['sha256'] = sha
    manifest['deployment_image'] = args.image
    manifest['local_untracked_included'] = []
    if args.note:
        manifest['release_note'] = args.note

    cfg.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(manifest, indent=2, ensure_ascii=False) + '\n'
    fd, tmp_name = tempfile.mkstemp(dir=str(cfg), prefix=manifest_path.name + '.', suffix='.new')
    tmp = pathlib.Path(tmp_name)
    try:
        with os.fdopen(fd, 'w') as out:
            out.write(payload)
            out.flush()
            os.fsync(out.fileno())
        tmp.chmod(0o600)
        os.replace(tmp, manifest_path)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    print(f'manifesto escrito: {len(sha)} ficheiros, {args.version} ({args.commit[:12]})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
