# Runbook — DentalMedic no desktop-inspiron7472

**Versão documental:** 1.1.0 · **Referência:** [relatório da implantação](README.md).

Os comandos abaixo usam o wrapper e os scripts instalados nesta máquina. Execute
com o usuário `abilidebob`; `~` designa `/home/abilidebob`. Não use os comandos de
seed/setup de desenvolvimento sobre este banco.

## Acesso e diagnóstico somente de leitura

Na estação de suporte:

```sh
ssh desktop-inspiron7472
```

No alvo:

```sh
command -v dentalmedic
dentalmedic version
dentalmedic status
curl --fail --silent --show-error --max-time 10 http://127.0.0.1:3100/api/ready
```

O estado esperado é `app`/`mysql` saudáveis, `migrate` encerrado com código 0 e
readiness HTTP 200 com banco `ok`. `dentalmedic status` retorna falha se readiness
não passar. Banco sem porta publicada e app em `127.0.0.1:3100` são invariantes.

A sessão de acompanhamento fica na estação de suporte, não no alvo:

```sh
tmux attach -t dentalmedic-deploy
```

## Iniciar, abrir e parar

No alvo:

```sh
dentalmedic start
```

Na sessão gráfica do desktop, abra **DentalMedic** pelo menu ou execute:

```sh
dentalmedic open
```

O wrapper espera readiness e abre <http://localhost:3100> em perfil Chrome
exclusivo. Abrir por SSH sem o ambiente gráfico não equivale ao teste do menu.
A URL `localhost` do alvo não é o `localhost` da estação de suporte.

Para parar apenas os serviços DentalMedic, em janela de manutenção:

```sh
dentalmedic stop
```

O wrapper usa `operation.lock` e `flock -w 180` para serializar suas operações de
start/stop/backup. O lock não bloqueia comandos Docker manuais nem outros clientes.
Não executar operações concorrentes por fora dele. Start pode aplicar migrações
pendentes da imagem configurada; não trocar imagem antes de avaliar o schema.

## Backup sob demanda

**Impacto:** o comando pausa temporariamente a aplicação. Se ela estava rodando,
um trap tenta reiniciá-la ao terminar, inclusive em caso de erro; confirme a
readiness depois. O banco precisa estar disponível. Planeje a pausa com a clínica.

```sh
dentalmedic backup
dentalmedic status
```

O wrapper cria um diretório novo `snapshot.bak.YYYYMMDD-HHMMSS`, 0700, sob
`~/.local/share/dentalmedic/backups/`. Usa dump lógico transacional, inclui routines
e triggers, copia uploads/configuração/fonte/launcher e grava `SHA256SUMS`.
O sucesso do comando não substitui a conferência de checksums e recuperação.

| Arquivo          | Conteúdo / observação                                            |
| ---------------- | ---------------------------------------------------------------- |
| `database.sql`   | Dump lógico MySQL; privado                                       |
| `uploads.tar.gz` | Diretório de anexos                                              |
| `config.tar.gz`  | Configuração e scripts; **inclui credenciais**                   |
| `source.tar.gz`  | Fonte; exclui `data/`, `browser/`, `backups/`                    |
| `desktop.tar.gz` | Wrapper, launcher e ícone SVG; não inclui PNGs nem perfil Chrome |
| `SHA256SUMS`     | Hashes dos cinco arquivos acima                                  |

Exemplo somente de leitura para o snapshot completo já verificado:

```sh
cd "$HOME/.local/share/dentalmedic/backups/snapshot.bak.20261205-065137"
sha256sum --check SHA256SUMS
```

Não anexar o snapshot, SQL, arquivos `.env` ou logs clínicos ao Git/chat.
Backups do mesmo disco não cobrem falha física, roubo ou perda do host. Não há
agendamento, retenção ou destino off-host configurado nesta entrega.

## Smoke test de acesso

Verifica, de ponta a ponta, o registo, o login, o assistente de _onboarding_ e
a abertura do painel. Cria uma clínica descartável, percorre os fluxos reais e
remove no fim tudo o que criou, confirmando que a base de dados fica com as
contagens que tinha.

No alvo, com o serviço a correr:

```sh
python3 "$HOME/.config/dentalmedic/smoke-test.py"
```

O script está versionado em
[`smoke-test.py`](smoke-test.py); copie-o para o alvo antes de correr. Termina
com `RESULTADO: todos os passos passaram` e código de saída 0 quando tudo
está bem.

Pontos a respeitar:

- O endereço tem de ser o que a aplicação reconhece como o seu
  (`NEXTAUTH_URL`, normalmente `http://localhost:3100`): o Better Auth
  valida o `Origin` e responde 403 a um endereço diferente.
- O script não toca na clínica do utilizador: trabalha numa clínica própria e
  apaga-a a seguir.
- Não imprime segredos.

## Ensaio de recuperação existente

O seguinte comando é um **teste com criação de container**, não um diagnóstico
somente de leitura. Consome memória/disco temporários; coordenar sua execução:

```sh
python3 "$HOME/.config/dentalmedic/restore-check.py"
```

O script seleciona o snapshot de nome mais recente, verifica seus checksums,
inicia MySQL 8.4 com `--network none`, `--skip-networking` e tmpfs de 1 GiB,
importa o SQL e conta tabelas. Também verifica a legibilidade dos quatro tar.
Usa o `db.env` atual privadamente e remove o sandbox ao final; não restaura sobre
o banco ativo. O teste registrado em 05/12/2026 recuperou 86 tabelas.

Limitações: o teste não fixa um snapshot por argumento, depende das credenciais
atuais e de espaço/capacidade suficientes; tar legível não comprova recuperação
funcional dos anexos. Não confundir esse ensaio com teste completo de desastre.

## Recuperação real — procedimento controlado

A restauração em produção **não foi executada**. Não há comando de restore
in-place homologado; estes são critérios para preparar uma recuperação separada:

1. Identificar snapshot, versão de fonte/imagem e objetivo da recuperação;
   preservar o estado atual com backup antes de qualquer mudança.
2. Verificar `SHA256SUMS` sem expor conteúdos. Copiar o conjunto para destino
   privado separado; manter originais intactos.
3. Preparar outro projeto Compose, outros diretórios de dados e porta livre em
   loopback. Não reutilizar o bind mount MySQL ativo nem sobrescrever o home.
4. Restaurar primeiro em isolamento, com credenciais/configuração compatíveis,
   banco e uploads do mesmo snapshot. Conservar a chave de criptografia original.
5. Validar tabelas, anexos, autenticação e rotinas clínicas com autorização do
   responsável; só então planejar janela de corte e reversão.
6. Alterar o launcher/endpoint somente após aprovação. Preservar a instalação
   anterior até aceite; registrar resultado, evidência e versão documental.

Não usar `docker compose down -v`, não apagar `data/mysql`, não aplicar schema
antigo sobre banco ativo e não executar `chown -R` nos dados para resolver acesso.

## Reversão da primeira instalação sem remoção de dados

Em janela aprovada, no alvo:

```sh
dentalmedic backup
dentalmedic stop
stamp=$(date +%Y%m%d-%H%M%S)
launcher="$HOME/.local/share/applications/dentalmedic.desktop"
test -f "$launcher" && test ! -e "$launcher.bak.$stamp" && mv -- "$launcher" "$launcher.bak.$stamp"
update-desktop-database "$HOME/.local/share/applications"
```

Na sessão gráfica KDE, atualizar também:

```sh
kbuildsycoca5 --noincremental
```

Isso retira o atalho e para o app/banco, mas preserva fonte, configurações, dados,
perfil do navegador, imagem e snapshots. Para retomar, escolher explicitamente o
launcher salvo, recolocá-lo no nome original, atualizar os caches e executar
`dentalmedic start`. Não escolher arquivo de backup por glob indiscriminado.

## Troubleshooting e manutenção

- **DNS no build:** falha Alpine `EAI_AGAIN` foi corrigida somente com
  `build.network: host`. Não trocar a rede do runtime nem o Docker daemon como
  atalho. Logs privados: `~/.config/dentalmedic/build.log` e seu backup.
- **Janela não abre:** confirmar sessão KDE/X11 e perfil exclusivo. O wrapper já
  inclui `--no-first-run --no-default-browser-check`; não desabilitar sandbox ou
  encerrar o Chrome pessoal indiscriminadamente.
- **Ícone/atalho:** `desktop-file-validate` retornou 0 com hint de categoria; GIO,
  KDE e GTK confirmaram registro. Um hint não equivale a falha de lançamento.
- **Provisionamento:** `provision.py` verifica o manifesto e preserva credenciais,
  mas escreve configuração e pode ajustar a raiz de uploads. Não executá-lo como
  diagnóstico de rotina nem como atualizador genérico.
- **Logs:** inspecionar localmente e sanear antes de compartilhar. Não imprimir
  `docker compose config` expandido, `.env`, dump SQL ou anexos em suporte externo.
- **Correio não configurado:** esta instalação não tem SMTP configurado. O
  registo e a palavra-passe forgotten work, but no email is delivered: the app
  logs `Email not configured` and the verification email never leaves. The
  login is not blocked by this (`requireEmailVerification` is off), but the
  "forgot password" link cannot reach anyone. The reset token is still written
  to `BaVerification` (`identifier` = the account email), so the reset link can
  be rebuilt by hand; otherwise configure SMTP in `~/.config/dentalmedic/app.env`
  before relying on the flow.
- **Atualizações:** nenhuma rotina de upgrade/rollback de schema foi homologada.
  Fazer backup e ensaio separado antes de trocar fonte, imagem ou versão MySQL;
  atualizar o manifesto apenas após auditoria. A tag `mysql:8.4` é mutável.
