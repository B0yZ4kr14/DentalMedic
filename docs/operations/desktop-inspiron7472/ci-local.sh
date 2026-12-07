#!/usr/bin/env bash
# Reproduz, passo a passo, o workflow de CI remota (.github/workflows/ci.yml)
# na estação de suporte: os mesmos comandos, o mesmo ambiente, a mesma ordem.
#
# Para que serve: quando o GitHub recusa os jobs antes de atribuir um runner
# — o bloqueio de facturação da conta é um caso — a CI continua a correr
# aqui, e o resultado é o mesmo que o GitHub daria.
#
# Uso:
#   mise exec node@24 -- bash docs/operations/desktop-inspiron7472/ci-local.sh
#
# Sai com 0 quando todos os passos passam, com 1 e a lista dos que falharam
# caso contrário. Não imprime segredos.
set -uo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO="${1:-$(cd -- "$SCRIPT_DIR/../../.." && pwd)}"

cd "$REPO" || {
  echo "não consegui entrar em $REPO" >&2
  exit 1
}

# O mesmo ambiente que o workflow define. São valores de teste, do CI
# público, e não o segredo de nenhuma instalação.
export DATABASE_URL='mysql://test:test@localhost:3306/dental_test'
export NEXTAUTH_SECRET='ci-test-secret-at-least-32-chars-long'
export NEXTAUTH_URL='http://localhost:3000'
export CRON_SECRET='ci-cron-secret'
export ENCRYPTION_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

FAILED=()

step() {
  local name="$1"
  shift
  echo ""
  echo "=========== $name ==========="
  echo "\$ $*"
  "$@"
  local rc=$?
  echo "--- exit=$rc : $name"
  if [ "$rc" -ne 0 ]; then
    FAILED+=("$name")
  fi
  return 0
}

echo "repo: $REPO"
echo "commit: $(git rev-parse --short HEAD 2>/dev/null || echo '-')"
echo "node: $(node --version) | npm: $(npm --version)"

# O workflow corre em Node 24. Se a máquina estiver noutro, o resultado ainda
# vale, mas a diferença fica escrita no log em vez de passar despercebida.
case "$(node --version)" in
v24.*) ;;
*)
  echo "AVISO: o workflow corre em Node 24 e aqui está o $(node --version)." >&2
  echo "AVISO: use 'mise exec node@24 --' à frente do script para igualar." >&2
  ;;
esac

step "Install dependencies (npm ci)" npm ci
step "Generate Prisma client" npx prisma generate
step "Type check" npx tsc --noEmit
step "Lint" npx eslint .
step "Format check" npx prettier --check .
step "Unit & Integration Tests (vitest --coverage)" npx vitest run --coverage
step "Production Build" npm run build

echo ""
echo "=========== RESUMO ==========="
if [ ${#FAILED[@]} -eq 0 ]; then
  echo "TODOS OS PASSOS PASSARAM"
  exit 0
fi
echo "FALHARAM (${#FAILED[@]}): ${FAILED[*]}"
exit 1
