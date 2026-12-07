#!/usr/bin/env bash
# Implanta uma release no alvo. Corre no host, depois de a fonte ter sido
# sincronizada para lá. Nunca imprime segredos.
#
#   release.sh --commit <sha40> --version <x.y.z> --image <tag> --files <lista>
#
# O snapshot do banco é um comando à parte (`dentalmedic backup`): o snapshot e
# esta operação partilham o operation.lock e um bloqueia o outro.
set -euo pipefail

APP=/home/abilidebob/.local/share/dentalmedic
CFG=/home/abilidebob/.config/dentalmedic
BASE=http://127.0.0.1:3100

COMMIT=""
VERSION=""
IMAGE=""
FILES=""

while [ $# -gt 0 ]; do
  case "$1" in
    --commit) COMMIT="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --image) IMAGE="$2"; shift 2 ;;
    --files) FILES="$2"; shift 2 ;;
    *) echo "argumento desconhecido: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$COMMIT" ] || [ -z "$VERSION" ] || [ -z "$IMAGE" ] || [ -z "$FILES" ]; then
  echo "uso: release.sh --commit <sha40> --version <x.y.z> --image <tag> --files <lista>" >&2
  exit 2
fi
if [ ! -f "$FILES" ]; then
  echo "a lista de ficheiros não existe: $FILES" >&2
  exit 2
fi

stamp=$(date +%Y%m%d-%H%M%S)
backup="$CFG/release-backup.bak.$stamp"
mkdir -p "$backup"
cp -p "$CFG/compose.yaml" "$CFG/source-manifest.json" "$CFG/provision.py" "$backup/"
echo "reversão da release: $backup"

cd "$APP"

echo "--- build da imagem ---"
# A rede do host é o que torna os índices de pacotes alcançáveis: a rede bridge
# usa o resolvedor da LAN, que esta máquina não consegue responder.
docker build --network=host -t "$IMAGE" .

echo "--- manifesto da fonte ---"
python3 "$(dirname "$0")/write-manifest.py" \
  --commit "$COMMIT" --version "$VERSION" --image "$IMAGE" --files "$FILES"

echo "--- provisionamento (verifica o manifesto e preserva as credenciais) ---"
python3 "$CFG/provision.py"

echo "--- subida da stack ---"
docker compose --project-name dentalmedic -f "$CFG/compose.yaml" up -d --no-build

echo "--- prontidão ---"
for ((i = 0; i < 120; i++)); do
  if curl -fsS --max-time 3 "$BASE/api/ready" > /dev/null 2>&1; then
    echo "pronto"
    exit 0
  fi
  sleep 1
done
echo "a instalação não ficou pronta" >&2
docker compose --project-name dentalmedic -f "$CFG/compose.yaml" ps -a >&2
exit 1
