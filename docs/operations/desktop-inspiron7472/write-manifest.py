#!/usr/bin/env python3
"""Writes the source manifest of a deployed release. Never prints secrets.

Runs on the target, after the source has been synchronised there:

    python3 write-manifest.py --commit <sha40> --version <x.y.z> \\
        --image <tag> --files <lista> [--note <texto>]

The manifest is what `provision.py` verifies: it holds the commit, the version
and the SHA-256 of every file that belongs to the deployed tree. A file that is
missing on the target stops the operation instead of being ignored.
"""

import argparse
import hashlib
import json
import pathlib

APP = pathlib.Path('/home/abilidebob/.local/share/dentalmedic')
CFG = pathlib.Path('/home/abilidebob/.config/dentalmedic')
ORIGIN = 'https://github.com/B0yZ4kr14/DentalMedic.git'


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit', required=True, help='the full commit SHA of the release')
    parser.add_argument('--version', required=True, help='the version of the release')
    parser.add_argument('--image', required=True, help='the image tag the release runs on')
    parser.add_argument('--files', required=True, help='the list of files that belong to the tree')
    parser.add_argument('--note', default=None, help='a sentence about the release, for the manifest')
    return parser.parse_args()


def main():
    args = parse_args()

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
        path = APP / rel
        if not path.is_file():
            missing.append(rel)
            continue
        sha[rel] = hashlib.sha256(path.read_bytes()).hexdigest()
    if missing:
        for rel in missing[:20]:
            print(f'Falta no destino: {rel}')
        raise SystemExit(f'{len(missing)} ficheiros da lista não estão no destino.')

    manifest_path = CFG / 'source-manifest.json'
    manifest = json.loads(manifest_path.read_text())
    manifest['origin'] = ORIGIN
    manifest['commit'] = args.commit
    manifest['version'] = args.version
    manifest['sha256'] = sha
    manifest['deployment_image'] = args.image
    manifest['local_untracked_included'] = []
    if args.note:
        manifest['release_note'] = args.note

    tmp = manifest_path.with_suffix('.json.new')
    tmp.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')
    tmp.replace(manifest_path)
    print(f'manifesto escrito: {len(sha)} ficheiros, {args.version} ({args.commit[:12]})')


if __name__ == '__main__':
    main()
