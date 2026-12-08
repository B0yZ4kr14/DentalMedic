#!/usr/bin/env bash
# Implanta uma release no alvo. Corre no host, depois de a fonte ter sido
# sincronizada para lá. Nunca imprime segredos.
#
#   release.sh --commit <sha40> --version <x.y.z> --image <tag> --files <lista>
#              [--digests <lista de digest>]
#
# O snapshot do banco é um comando à parte (`dentalmedic backup`): o snapshot e
# esta operação partilham o operation.lock e um bloqueia o outro.
set -euo pipefail

APP=/home/abilidebob/.local/share/dentalmedic
CFG=/home/abilidebob/.config/dentalmedic
BASE=http://127.0.0.1:3100
OPS="$APP/docs/operations/desktop-inspiron7472"

COMMIT=""
VERSION=""
IMAGE=""
FILES=""
DIGESTS=""

while [ $# -gt 0 ]; do
  case "$1" in
    --commit) COMMIT="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --image) IMAGE="$2"; shift 2 ;;
    --files) FILES="$2"; shift 2 ;;
    --digests) DIGESTS="$2"; shift 2 ;;
    *) echo "argumento desconhecido: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$COMMIT" ] || [ -z "$VERSION" ] || [ -z "$IMAGE" ] || [ -z "$FILES" ]; then
  echo "uso: release.sh --commit <sha40> --version <x.y.z> --image <tag> --files <lista> [--digests <lista>]" >&2
  exit 2
fi
if [ ! -f "$FILES" ]; then
  echo "a lista de ficheiros não existe: $FILES" >&2
  exit 2
fi

stamp=$(date +%Y%m%d-%H%M%S)
backup="$CFG/release-backup.bak.$stamp"
mkdir -p "$backup"
# Numa instalação limpa não há ainda nada para reverter: o que existe é
# guardado, o que não existe não trava a operação.
for previous in compose.yaml source-manifest.json provision.py validate.py; do
  if [ -f "$CFG/$previous" ]; then
    cp -p "$CFG/$previous" "$backup/"
  fi
done
echo "reversão da release: $backup"

cd "$APP"

echo "--- build da imagem ---"
# A rede do host é o que torna os índices de pacotes alcançáveis: a rede bridge
# usa o resolvedor da LAN, que esta máquina não consegue responder.
docker build --network=host -t "$IMAGE" .

echo "--- manifesto da fonte ---"
# As ferramentas correm de dentro da árvore publicada: o release usa o que
# foi publicado, e não uma cópia parada no /tmp.
manifest_args=(--commit "$COMMIT" --version "$VERSION" --image "$IMAGE" --files "$FILES")
if [ -n "$DIGESTS" ]; then
  manifest_args+=(--digests "$DIGESTS")
fi
python3 "$OPS/write-manifest.py" "${manifest_args[@]}"

echo "--- instalador do provisionador (verificado pelo manifesto) ---"
# O provisionador viaja com a release, dentro da árvore verificada. É
# instalado aqui, a partir dessa árvore, antes de correr: o release passa a
# executar sempre a versão que foi publicada, e não a que ficou de uma
# implantação anterior.
python3 "$OPS/install-provision.py" --app "$APP" --cfg "$CFG"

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
