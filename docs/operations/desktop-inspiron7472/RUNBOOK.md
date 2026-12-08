# Runbook — DentalMedic no desktop-inspiron7472

**Versão documental:** 1.2.0 · **Referência:** [relatório da implantação](README.md).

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

## Auditoria de isolamento entre clínicas

A instalação serve mais do que uma clínica: cada clínica é um registo
`Hospital`, e os registos clinical têm a coluna `hospitalId`. Uma rota que
toca uma tabela com `hospitalId` sem filtro de clínica é uma fuga entre
clínicas.

O instrumento está versionado em [`tenant-audit.py`](tenant-audit.py):

```sh
python3 tenant-audit.py /caminho/do/repositório --report auditoria.json
```

Ele lê o esquema para saber que modelos carregam a clínica e varre `app/` e
`lib/` à procura de chamadas Prisma a esses modelos, assinalando as que não
filtram pela clínica — na própria chamada ou na variável de filtro que ela
usa.

**O instrumento assinala, não decide.** O filtro pode estar no código à volta:
uma rota pode ler o registo e comparar a clínica em código, que é o que o
`AGENTS.md` permite. Por isso a saída tem de ser lida por uma pessoa, e o
que não pode é uma **escrita por `id`** que ninguém chegou a ver. O
instrumento marca essas com `← sem leitura filtrada antes`.

O que é seguro por desenho, e não precisa de ser corrigido:

- As rotas clínicas que recebem um `id` leem o registo com a clínica no
  filtro e respondem 404 quando ele não é delas.
- O portal do paciente autentica com um token que carrega o paciente e a
  clínica.
- As rotas públicas têm a guarda delas: o limitador de taxa, o `state`
  assinado dos callbacks OAuth, a assinatura do webhook de pagamento, o token
  do link de pagamento.
- Os _crons_ trabalham para toda a instalação de propósito, e são guardados
  pelo segredo de cron.

A última auditoria (2026-12-07, release 3.6.8) assinalou 81 leituras e 122
escritas; depois das correcções, 76 e 120. As que sobram foram lidas uma a
uma e são as do parágrafo acima. A evidência está em
[`evidence/2026-12-07-tenant-isolation-audit.json`](evidence/2026-12-07-tenant-isolation-audit.json).

## Implantar uma release

Uma release é a fonte publicada, a imagem construída a partir dela e o manifesto
que liga as duas. O procedimento é o mesmo em todas as releases e os scripts
estão versionados em [`release.sh`](release.sh),
[`write-manifest.py`](write-manifest.py),
[`provision.py`](provision.py) e
[`install-provision.py`](install-provision.py).

Na **estação de suporte**, a partir do repositório:

```sh
git ls-files > /tmp/dm-source-files.txt
# Os digest são calculados aqui, na máquina onde a release é publicada. O
# alvo compara os seus ficheiros com eles: um ficheiro truncado durante a
# cópia para a release, em vez de ser registado como está.
xargs -a /tmp/dm-source-files.txt -d '\n' sha256sum -- \
    > /tmp/dm-source-digests.txt
scp -q /tmp/dm-source-files.txt /tmp/dm-source-digests.txt \
    docs/operations/desktop-inspiron7472/release.sh \
    inspiron7472:/tmp/
rsync -az --files-from=/tmp/dm-source-files.txt -e ssh ./ \
    inspiron7472:/home/abilidebob/.local/share/dentalmedic/
```

O `rsync` **não** usa `--delete`: o runtime (`data/`, `browser/`, `backups/`) e
os ficheiros que a release apaga ficam no alvo. A remoção de um ficheiro
apagado pela release faz-se à mão, com o ficheiro identificado.

No **alvo**, o snapshot primeiro e a implantação depois — são operações
diferentes e partilham o `operation.lock`:

```sh
dentalmedic backup
bash /tmp/release.sh --commit <sha40> --version <x.y.z> \
    --image dentalmedic-local:source-<sha12> --files /tmp/dm-source-files.txt \
    --digests /tmp/dm-source-digests.txt
python3 ~/.config/dentalmedic/validate.py
```

O `release.sh` guarda o `compose.yaml`, o manifesto, o `provision.py` e o
`validate.py` anteriores em `~/.config/dentalmedic/release-backup.bak.<hora>`,
constrói a imagem, escreve o manifesto com o SHA-256 de cada ficheiro da
árvore, **instala o provisionador a partir dessa árvore**, provisiona, sobe a
stack e espera pela prontidão.

O provisionador **viaja com a release**: está versionado em
[`provision.py`](provision.py), dentro da árvore verificada, e o
`install-provision.py` copia-o para `~/.config/dentalmedic/provision.py` — o
destino só o recebe depois de o SHA-256 do ficheiro coincidir com o que o
manifesto regista, e a escrita é atómica. O release passa assim a correr
sempre a versão que foi publicada, e não a que ficou de uma implantação
anterior. Sem os digest, um ficheiro truncado seria registado no manifesto
tal como chegou; com eles, a implantação pára.

### Ensaiar uma instalação limpa

O provisionador é relocatable: tudo é resolvido a partir do directório
home. Isso permite ensaiar a instalação **do zero** sem tocar na instalação
viva — num `HOME` descartável, com a árvore copiada e o manifesto escrito
como numa release:

```sh
python3 docs/operations/desktop-inspiron7472/test-provision.py
```

O ensaio prova que uma instalação limpa cria as credenciais, o `compose.yaml`,
o comando, a entrada do menu e o ícone (o SVG e os seis PNG tematizados,
cada um com o tamanho que diz ter); que uma segunda passagem não muda nada e
não escreve cópias de segurança; que um ficheiro truncado é recusado pelo
manifesto e um provisionador truncado não é instalado; e que o `HOME` real
fica como estava. Corre na estação de suporte e no alvo.

### Provar que os dados não mudaram

Uma implantação pode correr sem erro e levar os registos consigo. A única
maneira de provar que não levou é **contar antes e contar depois** e comparar —
não supor, não confiar no "migrate deploy não tinha nada pendente".

Os dois scripts estão versionados e vão com a fonte para o alvo:
[`db-inventory.py`](db-inventory.py) e
[`db-inventory-compare.py`](db-inventory-compare.py).

No **alvo**, antes de mexer em seja o que for:

```sh
python3 ~/.local/share/dentalmedic/docs/operations/desktop-inspiron7472/db-inventory.py \
    --output /tmp/db-inventory-before.json --label before-<versão> --ids
```

E depois da implantação, com o snapshot verificado:

```sh
python3 ~/.local/share/dentalmedic/docs/operations/desktop-inspiron7472/db-inventory.py \
    --output /tmp/db-inventory-after.json --label after-<versão> --ids
```

A comparação pode ser feita na **estação de suporte**, longe do alvo:

```sh
python3 docs/operations/desktop-inspiron7472/db-inventory-compare.py \
    --before /tmp/db-inventory-before.json --after /tmp/db-inventory-after.json
```

O `db-inventory-compare.py` **sai com código 1 se algum registo se perder** —
é esse código que pode parar um pipeline. Uma tabela que cresce é reportada
mas não falha: a aplicação pode escrever durante a implantação.

A contagem é exacta (`COUNT(*)` em cada tabela), não a estimativa do motor:
`information_schema` informa `table_rows` como aproximação, e uma aproximação
não prova que um registo não se perdeu.

### Nomear os registos que se perderam

Com `--ids` o inventário guarda também a chave primária de cada registo. É o
que muda «uma tabela perdeu três registos» em «estes três registos desapareceram»:
a comparação passa a dizer o identificador de cada um, e o de cada um que
apareceu.

```sh
python3 docs/operations/desktop-inspiron7472/db-inventory-compare.py \
    --before /tmp/db-inventory-before.json --after /tmp/db-inventory-after.json \
    --max-ids 20
```

`--max-ids` limita quantos identificadores são impressos por tabela (20 por
omissão); o resto é contado. Sem `--ids` nos dois inventários, a comparação
continua a dizer a contagem e avisa que as identidades são desconhecidas.

Duas coisas a saber antes de usar:

- **O ficheiro cresce.** Passa a ter um identificador por registo: uma clínica
  com cem mil registos escreve alguns megabytes. Por isso é uma opção e não o
  comportamento de sempre.
- **Uma tabela sem chave primária não é despejada.** A contagem é tirada e o
  nome fica em `tables_without_primary_key`, porque a única chave que essa
  tabela tem é um token (`VerificationToken`), e um token não pertence a um
  ficheiro que viaja.

No esquema actual todas as chaves primárias são o `cuid()` do registo; o
`token` do link de pagamento, por exemplo, é uma coluna à parte e nunca entra
no inventário.

### Dizer o que os registos perdidos eram

O identificador diz **qual** o registo que se perdeu, mas não diz o que ele
era. O snapshot diz: guarda a base de dados como estava antes da implantação,
e por isso sabe o que era cada registo.

O inventário do snapshot lê-se do `database.sql` do dump, sem tocar na base:

```sh
python3 ~/.local/share/dentalmedic/docs/operations/desktop-inspiron7472/db-inventory.py \
    --snapshot ~/.local/share/dentalmedic/backups/snapshot.bak.<hora> \
    --output /tmp/snapshot.json --label snapshot-<versão>
```

E a comparação aponta-se a esse inventário:

```sh
python3 docs/operations/desktop-inspiron7472/db-inventory-compare.py \
    --before /tmp/db-inventory-before.json --after /tmp/db-inventory-after.json \
    --snapshot-inventory /tmp/snapshot.json
```

O que muda no relatório:

```
LOST — this is a loss of data:
  Patient                            32 -> 31
      the record that is gone:
      cmxbv1xuq000001o3e6u33276  ·  PAT202600001 · Mariana · Exemplo
```

As etiquetas vêm de uma lista curada das colunas que carregam a chave de
negócio de cada tabela (o número da factura, o nome do paciente, o código do
artigo). As tabelas que não têm chave natural ficam com o identificador
sozinho.

Três coisas a saber:

- **O ficheiro leva nomes de pacientes e de colaboradores.** É o que faz a
  etiqueta valer a pena — mas o ficheiro merece o mesmo cuidado que a base
  de onde saiu.
- **Uma coluna com ar de segredo nunca é etiqueta**, mesmo que a lista a
  mencione: `password`, `token`, `secret`, `hash`, `otp` e afins estão de
  fora. Verificado contra o dump real: 178 valores sensíveis no dump, **zero**
  no inventário, e a tabela `VerificationToken` não aparece.
- **A leitura do dump não toca na base.** Só lê o ficheiro — e é mais rápida
  do que contar a base viva, porque não há uma consulta por tabela.

### Repor os registos por comando

Dizer o que o registo era ainda não o repõe. Para isso o inventário do
snapshot guarda, de cada registo que a base viva **não** tem, a instrução
completa que o insere — o texto bruto da linha, tal como o `mysqldump` o
escreveu, para o registo voltar byte a byte:

```sh
python3 ~/.local/share/dentalmedic/docs/operations/desktop-inspiron7472/db-inventory.py \
    --snapshot ~/.local/share/dentalmedic/backups/snapshot.bak.<hora> \
    --output /tmp/snapshot.json --missing-from /tmp/db-inventory-after.json
```

O inventário ganha uma secção `restore`, com a etiqueta e a instrução de cada
registo perdido:

```json
"restore": {
  "Holiday": {
    "cmxdhav1e04ap01ozfh83bx43": {
      "label": "Natal",
      "statement": "INSERT INTO `Holiday` (`id`,`hospitalId`,…) VALUES ('cmx…','hosp…',…);"
    }
  }
}
```

A reposição é o comando [`db-restore.py`](db-restore.py). Sem `--apply` só
escreve o ficheiro de SQL, sem tocar na base:

```sh
python3 docs/operations/desktop-inspiron7472/db-restore.py \
    --inventory /tmp/snapshot.json --output /tmp/restore.sql
```

Com `--apply` escreve na base — e antes pergunta um snapshot à instalação:

```sh
python3 docs/operations/desktop-inspiron7472/db-restore.py \
    --inventory /tmp/snapshot.json --output /tmp/restore.sql --apply
```

O que o comando garante:

- **pede um snapshot antes de escrever**, pela instalação;
- **é idempotente**: um registo que já lá está é dito como «já lá está» e o
  passo continua — correr duas vezes não faz mal;
- **diz o que aconteceu a cada registo**, e sai com código 1 se algum falhou;
- **ordena as tabelas** para que os pais venham antes dos filhos (a clínica
  antes dos pacientes, o paciente antes das consultas);
- `--no-foreign-key-checks` desliga a verificação das chaves estrangeiras
  durante a inserção, para o caso da ordem não chegar.

Duas coisas a saber:

- **O ficheiro com as instruções traz os valores dos registos** — o hash da
  palavra-passe de uma conta de staff, se for isso que se perdeu. É escrito
  só para o dono (0600) e não é um ficheiro para mandar por aí.
- **Uma tabela sem identificadores no inventário da base viva não é
  comparada**: ela não sabe dizer o que falta, e adivinhar repor registos
  que já lá estão. Essas tabelas ficam em `tables_not_compared`.

Cuidados que já custaram tempo:

- **O snapshot é um comando à parte.** Snapshot e implantação partilham o
  `flock`: dentro do mesmo `operation.lock` um bloqueia o outro.
- **O build precisa de `--network=host`.** A rede bridge usa o resolvedor da
  LAN, que esta máquina não responde, e o `apk add` falha com `EAI_AGAIN`.
  É só o build: o runtime continua na rede Compose.
- **A imagem vem do manifesto.** O `compose.yaml` é reescrito pelo
  `provision.py` a partir do `deployment_image`; se o manifesto ficar com a
  imagem antiga, o `compose up` não recria o contentor e a instalação continua
  na release anterior — com o manifesto a dizer outra coisa. Depois de cada
  implantação, confirmar a imagem em execução:
  ```sh
  docker ps --format '{{.Names}} {{.Image}}' | grep dentalmedic-app-1
  ```
- **Os dados provam-se, não se supõem.** Uma implantação pode correr sem erro
  e levar registos consigo. O `db-inventory.py` conta as linhas de cada
  tabela antes e depois, e o `db-inventory-compare.py` diz se alguma se
  perdeu — com código de saída 1. Com `--ids` nos dois inventários, a
  comparação diz **quais** registos se perderam, não só quantos.
- **O `provision.py` preserva as credenciais** e reescreve a configuração; não o
  execute como diagnóstico de rotina.
- **O manifesto só vale se os digest forem de origem.** Sem a lista de digest
  calculada na máquina onde a release foi publicada, o manifesto regista o que
  chegou ao alvo — e um ficheiro truncado fica registado como está, sem que
  nada se queixe. Com a lista, a implantação pára antes de provisionar.
- O `Origin` que o Better Auth aceita é o da instalação (`http://localhost:3100`);
  `http://127.0.0.1:3100` responde 403.

## Correr a CI localmente

A CI remota é o GitHub Actions. Quando o GitHub recusa os jobs — o caso do
bloqueio de facturação, em que nenhum job arranca — a mesma CI corre-se na
estação de suporte, com os mesmos comandos e o mesmo ambiente do workflow.
O script está versionado em [`ci-local.sh`](ci-local.sh).

```sh
mise exec node@24 -- bash docs/operations/desktop-inspiron7472/ci-local.sh
```

Corre, por ordem: instalação limpa (`npm ci`), geração do cliente Prisma,
verificação de tipos, lint, verificação de formatação, testes com cobertura
e build de produção. Cada passo imprime o seu código de saída e o script
termina com `TODOS OS PASSOS PASSARAM` e código 0, ou com a lista dos
passos que falharam e código 1.

O `mise` entra por uma razão: o workflow corre em Node 24 e a máquina pode
estar noutro. `mise ls node` mostra o que há instalado; o script avisa se o
Node em uso não for o 24 e continua na mesma — o aviso fica no log, não
esconde nada.

Depois do bloqueio lifting, a CI remota repete-se sem empurrar nada:

```sh
gh workflow run ci.yml --repo B0yZ4kr14/DentalMedic --ref main
```

Uma correcção de facturação deixa arrancar jobs novos; **não** reinicia os
que o GitHub recusou, por isso a repetição é explícita.

## Correr o E2E localmente

O workflow de E2E é o outro que o bloqueio de facturação impede de arrancar.
Corre-se na estação de suporte, contra um MySQL descartável e a build de
produção — o mesmo que o workflow faz.

O MySQL de teste corre em **podman**, por isso não precisa do utilizador
`docker` nem de privileges:

```sh
podman run -d --name dm-e2e-mysql \
  -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=dental_test \
  -e MYSQL_USER=test -e MYSQL_PASSWORD=test -p 3306:3306 \
  docker.io/library/mysql:8.0
```

Depois, com o Node do workflow (24) e o ambiente que o `ci.yml` define:

```sh
export DATABASE_URL='mysql://test:test@localhost:3306/dental_test'
export NEXTAUTH_SECRET='ci-test-secret-at-least-32-chars-long'
export NEXTAUTH_URL='http://localhost:3000'
export CRON_SECRET='ci-cron-secret'
export ENCRYPTION_KEY='0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

mise exec node@24 -- npx prisma migrate deploy
mise exec node@24 -- npx prisma db seed
mise exec node@24 -- npm run build
CI=1 mise exec node@24 -- npx playwright test --project=chromium tests/e2e
```

O `CI=1` faz o `playwright.config.ts` servir a build (`npm run start`) em vez
do servidor de desenvolvimento, e ficar só no Chromium, como no workflow.

Cuidados:

- **O `seed` é o do `prisma/seed.ts`** e as contas de teste têm de coincidir
  com as de `tests/e2e/fixtures/auth.ts`. Sem o seed, todos os specs
  autenticados falham à entrada.
- **A base é descartável.** O MySQL do contentor não é a base de ninguém.
- O contentor sai quando o teste acaba:
  `podman rm -f dm-e2e-mysql`.

## Percorrer a interface

Três scripts verificam a interface com um browser real, contra a build de
produção. Correm contra uma base descartável (a do E2E acima) e contra o
servidor a servir em `http://localhost:3000`:

```sh
# 1. Todas as páginas: erros de consola, pedidos falhados, respostas 4xx/5xx
mise exec node@24 -- node docs/operations/desktop-inspiron7472/frontend-sweep.mjs \
  --out /tmp/frontend-sweep.json

# 2. As configurações da clínica: cada uma mudada, e a interface vista outra vez
mise exec node@24 -- node docs/operations/desktop-inspiron7472/frontend-settings.mjs \
  --out /tmp/frontend-settings.json

# 3. O odontograma e o cadastro do paciente, levados pelo ecrã
mise exec node@24 -- node \
  docs/operations/desktop-inspiron7472/frontend-dental-and-patients.mjs \
  --out /tmp/frontend-dental-patients.json
```

O que cada um faz, e o que esperar:

- **A varredura** lê as rotas do directório `app/`, por isso acompanha o
  código, e preenche os segmentos dinâmicos com identificadores reais da API.
  Cria os registos que a semente não cria (tratamento, plano, prescrição,
  participação de seguro, plano de pagamento, teleconsulta, modelo de
  formulário), para que nenhuma página de detalhe seja vista vazia, e entra
  no portal do paciente com um token assinado com o segredo do servidor. O
  relatório diz quantas páginas foram vistas e quantas deixaram algo na
  consola.

  Com `--read-only` não cria registo nem toca em nenhuma configuração — é o
  modo para uma instalação cujos dados não devem mudar. As páginas de
  detalhe sem registo por trás ficam de fora, e o portal do paciente só é
  coberto se o segredo do servidor estiver no ambiente (`NEXTAUTH_SECRET`).

  O que fica a meio de caminho quando a varredura passa à página seguinte é
  abortado pelo browser, e o relatório separa essas duas coisas:
  `failedRequests` é o que falhou a sério, `pendingRequests` é o que a
  varredura deixou em voo porque ainda não tinha resposta. Um link de
  pagamento cujo token não existe nesta instalação responde 404 e é
  reportado como tal, não como defeito.

- **As configurações** mudam uma configuração de cada vez pela API, carregam
  a página que a mostra e procuram a consequência no ecrã. No fim repõem as
  configurações originais. Sai com código de erro 1 se algum cenário falhar.
- **O odontograma e o cadastro** conduzem o gráfico e o formulário pelo ecrã e
  verificam o que fica guardado, lido de volta pela API.

Os três scripts **alteram a base** (criam registos) e as configurações; por
isso só correm contra uma base descartável.

## Alimentar a clínica com dados de exemplo

A semente que vem com a aplicação cria uma fatia fina: uma clínica, um
paciente, dois procedimentos. O script `demo-dataset.py` preenche o resto
para que os ecrãs tenham conteúdo real por trás — e para que uma demonstração
possa ser dada sem escrever à mão.

O que ele cria, tudo pela API pública (logo, a validação da API também é
exercitada):

| Módulo                   | O que fica                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configurações da clínica | perfil completo, horário, feriados, política de palavras-passe, canais de comunicação, gateway de pagamento em modo de teste, catálogo de procedimentos, modelos de formulário |
| Equipa                   | 10 membros com os papéis que o sistema conhece (médicos, recepção, contabilidade, laboratório)                                                                                 |
| Pacientes                | 30 pacientes com ficha clínica, seguro, plano de membro e preferências de comunicação                                                                                          |
| Consultas                | 40 no histórico (criadas para hoje e movidas para trás, porque a API recusa uma consulta criada no passado) e 24 na agenda, com confirmações                                   |
| Clínico                  | odontograma com 13 condições, tratamentos iniciados e concluídos, planos de tratamento, prescrições escritas por um médico                                                     |
| Financeiro               | 35 faturas com itens, descontos e impostos, pagamentos por 7 meios, planos de pagamento e links de pagamento                                                                   |
| Seguros                  | 6 seguradoras, 12 apólices, sinistros com todos os estados possíveis e 6 pré-autorizações                                                                                      |
| Estoque                  | 10 categorias, 40 artigos de todos os tipos, movimentos, 6 fornecedores, 8 encomendas de compra em todos os estados                                                            |
| Laboratório              | 6 fornecedores e 14 encomendas, várias ainda activas                                                                                                                           |
| Relação com o paciente   | planos de membro, inscrições, pontos de fidelidade, indicações                                                                                                                 |
| Comunicação              | 12 modelos de mensagem, 3 inquéritos, campanhas em massa, automações de marketing                                                                                              |
| Pessoas da clínica       | assiduidade de 20 dias, turnos da semana, licenças                                                                                                                             |
| Equipamento              | 10 instrumentos com os seus registos de esterilização, 5 dispositivos                                                                                                          |
| Formulários e vídeo      | 5 modelos de formulário com submissões, 6 teleconsultas                                                                                                                        |

No alvo, com o serviço a correr:

```sh
python3 "$HOME/.config/dentalmedic/demo-dataset.py" \
  --base http://localhost:3100 \
  --hospital <hospitalId> \
  --report /tmp/demo-dataset.json
```

Para usar as credenciais de um administrador em vez de um administrador
temporário, acrescente `--email` e `--password`.

Pontos a respeitar:

- O script **não cria o mesmo registo duas vezes**: procura a sua marca (um
  procedimento com o código `DEMO-CATALOG-0001`) e recusa-se a correr sem
  `--force`.
- `--clean` remove tudo o que uma corrida anterior criou, e nada mais: as
  linhas são recolhidas pela marca que têm e as chaves estrangeiras são
  percorridas a partir delas.
- Se correr com `--credential`, o administrador temporário que o script cria é
  removido no fim, com as suas sessões e o seu registo de auditoria.
- O relatório diz quantos registos foram criados por módulo e o que a API
  recusou. Sai com código de erro 1 se alguma coisa foi recusada.

## Validar a prontidão para produção

Dizer que um sistema está pronto para produção não é uma opinião: é um
conjunto de verificações, cada uma com o que olhou, o que encontrou e se isso
é suficiente para servir pacientes a sério. O script
`production-readiness.py` faz essas verificações em seis grupos:

1. **A instalação** — contentores saudáveis, `health`/`ready`/`login`/`signup`,
   aplicação presa ao loopback, base de dados não exposta.
2. **Os segredos** — `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`,
   endereço da aplicação, e-mail ligado ou desligado.
3. **As configurações da clínica** — perfil completo, idioma, país, moeda,
   fuso horário, horário de funcionamento, feriados, política de
   palavras-passe, catálogo de procedimentos, portal do paciente, gateway de
   pagamento.
4. **As integrações** — IA, SMS, e-mail, armazenamento, gateway de pagamento:
   o que está configurado e o que deixa de funcionar por não estar.
5. **A integridade dos dados** — órfãos (consultas sem paciente, pagamentos
   sem fatura, odontograma sem paciente…), valores impossíveis (faturas a
   zero, saldo negativo, stock negativo), duplicados (telefone, e-mail) e
   estados terminais sem histórico.
6. **Os fluxos e as cópias** — o dia de um paciente a sério (criar paciente,
   consulta, tratamento, fatura e pagamento, e remover o que criou), o portal
   do paciente, as tarefas agendadas e a última cópia de segurança.

Cada verificação é **PASS**, **WARN** (funciona, mas alguém tem de decidir
alguma coisa), **FAIL** (não está pronto) ou **INFO** (o facto, sem juízo). O
script sai com código 1 se houver um FAIL, para poder ser um passo de um
pipeline.

No alvo, com o serviço a correr:

```sh
python3 "$HOME/.config/dentalmedic/production-readiness.py" \
  --base http://localhost:3100 \
  --hospital <hospitalId> \
  --report /tmp/production-readiness.json
```

O relatório também traz o inventário: quantos registos há em cada tabela do
sistema, que é a resposta curta a "quanto é que esta clínica tem?".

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

## Percurso funcional

O smoke test prova que o registo, o login, o _onboarding_ e o painel abrem. O
percurso funcional prova o produto: regista uma clínica fictícia, percorre
todos os módulos e varre todas as rotas e páginas da árvore de código. Está
versionado em [`functional-walkthrough.py`](functional-walkthrough.py).

No alvo, com o serviço a correr:

```sh
python3 /tmp/functional-walkthrough.py --report /tmp/walkthrough.json
```

O que ele faz:

1. Regista a clínica fictícia pelo endpoint público, entra e conclui o
   _onboarding_.
2. Constrói a cadeia de negócio inteira: procedimento, paciente, consulta,
   fila, odontograma, plano e tratamento, fatura, pagamento, plano de
   pagamento, seguradora, apólice, pré-autorização, sinistro, fornecedor,
   artigo e movimento de stock, encomenda de laboratório, medicamento,
   prescrição, instrumentos e registos de esterilização, colaborador,
   assiduidade, licença, plano de membro e inscrição, fidelidade, indicação,
   formulário, modelo de mensagem, inquérito, automação, dispositivo, feriado e
   definições da clínica.
3. Varre **todas** as rotas API que respondem a GET e **todas** as páginas. As
   rotas e as páginas são lidas da árvore de código, por isso uma rota nova
   fica coberta na vez seguinte que o percurso corre.
4. Remove tudo o que criou e confirma que as contagens voltaram ao estado
   anterior.

As rotas e as páginas são descobertas na fonte, o que quer dizer que uma rota
nova precisa de ser coberta por um passo do percurso se o seu comportamento
importar; a varredura automática cobre o resto. Termina com
`RESULTADO: todos os passos passaram`.

Cuidados:

- **O limite de 30 registos por hora e por endereço** (`POST /api/public/signup`)
  conta para o percurso. Uma execução por hora é o máximo seguro.
- **A remoção percorre as chaves estrangeiras** e é partilhada com o smoke
  test (`cleanup.py`). As linhas de uma clínica nem todas têm `hospitalId` — o
  histórico médico aponta para o paciente —, e uma tabela pode ser alcançada
  pela clínica e pelo utilizador: as linhas são acrescentadas ao que já se
  sabe, não substituídas.
- **O portal do paciente responde 502 no envio do código**: não há gateway de
  SMS nesta instalação. É configuração, não defeito, e o percurso reporta-o
  como aviso.
- O percurso escreve e apaga dados. Correr contra a base de produção só é
  aceitável se as contagens antes e depois coincidir, como o próprio script
  verifica.

## Conferir a interface em português

A clínica deste alvo está em `pt-BR`, por isso a forma de confirmar uma
release não é só o smoke test: é ver a interface. O que se olha, e onde:

| Onde                    | O que tem de aparecer                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Ficha de um paciente    | migalha `Pacientes > Detalhes`                                                                                                         |
| Definições › Facturação | migalha `Configurações > Faturamento`                                                                                                  |
| Qualquer página         | nome acessível da migalha `Trilha de navegação`                                                                                        |
| Lista de pacientes      | botão `Exportar`, e não `Export`                                                                                                       |
| Faturas e tratamentos   | `Data inicial` / `Data final`                                                                                                          |
| Relatórios de estoque   | abas com o nome acessível `Abas`                                                                                                       |
| Portal do paciente      | `Painel`, `Consultas`, `Prontuário`, `Faturas`, `Prescrições`, `Formulários`, `Agendar consulta`, `Enviar foto`, `Minhas preferências` |

Para aceder ao portal do paciente sem tocar nos dados, o _cookie_
`patient-portal-token` pode ser forjado com o `NEXTAUTH_SECRET` da
instância (é um JWT HS256 com `patientId`, `hospitalId` e `phone`); é o que
o ensaio de validação usa. **Nunca imprima o segredo**, e apague o ficheiro
do _cookie_ depois do ensaio.

Um literal em inglês que reapareça é um defeito, não um detalhe: a release
tem de trazer os catálogos actualizados (`messages/pt-BR.json`), e o
`tests/unit/i18n-hardcoded-literals.test.ts` falha se um literal fixo
voltar a um componente.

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
  diagnóstico de rotina nem como atualizador genérico. É versionado e é
  instalado a partir da árvore da release, verificado contra o manifesto; a
  cópia em `~/.config/dentalmedic/provision.py` é a que o release executa, e
  o ensaio de instalação limpa está em
  [`test-provision.py`](test-provision.py).
- **Logs:** inspecionar localmente e sanear antes de compartilhar. Não imprimir
  `docker compose config` expandido, `.env`, dump SQL ou anexos em suporte externo.
- **Sem correio:** a instalação **não envia e-mails**. A autenticação é local
  (endereço + palavra-passe) e o administrador da clínica define a senha de
  cada colaborador; o `app.env` tem `EMAIL_ENABLED="false"` e **nenhuma**
  variável `SMTP_*`. As notificações que dependeriam de correio são ignoradas
  e as mensagens agendadas são fechadas com a nota "Not sent: e-mail is
  disabled on this installation.". O contentor **Mailpit foi removido** (e com
  ele a porta 8025): já não há nada para capturar.
  - Se alguma vez for preciso voltar a enviar: pôr `EMAIL_ENABLED="true"` e as
    variáveis `SMTP_*` em `~/.config/dentalmedic/app.env`, recriar o contentor
    `app` e apontar o `SMTP_HOST` para um servidor SMTP real.

    ```sh
    docker compose --project-name dentalmedic -f ~/.config/dentalmedic/compose.yaml up -d --no-build app
    ```

    O Mailpit pode ser recriado como relé de captura:

    ```sh
    docker run -d --name dentalmedic-mailpit --network dentalmedic_default --network-alias mailpit -p 127.0.0.1:1025:1025 -p 127.0.0.1:8025:8025 axllent/mailpit:latest
    ```

  - O pedido de recuperação de palavra-passe **não existe**: o Better Auth
    recusa-o com **400 `RESET_PASSWORD_DISABLED`**. Para repor a senha de
    alguém, o administrador usa _Equipa › o colaborador › nova palavra-passe_
    (a API `PATCH /api/staff/<id>`), e a pessoa é pedida para escolher a sua
    na entrada seguinte.
- **IA através do OmniRoute:** a instalação usa o gateway OmniRoute pelo
  endereço _tailnet-only_ do tailnet, alcançado pelo `tailscale0` do host. As
  variáveis vivem em `~/.config/dentalmedic/app.env` (`AI_PROVIDER`,
  `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL`, `AI_MODEL`, `AI_MODEL_CHAT`,
  `AI_MODEL_FAST`, `AI_MODEL_COMMAND`) — **não imprimir os valores**. Para
  verificar o estado: `GET /api/ai/key-status` (a sessão tem de estar
  autenticada). Sem credenciais, as rotas de IA respondem 503 (falta de
  configuração) ou 502 (falha do gateway) — nunca 500.
  - **Funnel público do OmniRoute: ligado, por decisão explícita** (2026-12-06).
    O `tailscale serve` desta máquina publica
    `https://d3ll3591.tailbda57.ts.net` (porta 443) e encaminha para o gateway
    em `127.0.0.1:20128`; a porta 8443 continua _tailnet-only_. **Risco
    aceite:** com o Funnel ligado, a chave de cliente do gateway passa a ser
    válida na Internet aberta, e a chave que a instalação usa é a mesma.
    - A instalação **tem de continuar a usar o endereço _tailnet-only_**:
      `OPENROUTER_BASE_URL="https://d3ll3591.tailbda57.ts.net:8443/v1"`. Não
      apontar para o endereço público.
    - Para desligar o Funnel, se um dia for preciso:
      `tailscale funnel --https=443 off`. Para o repor:
      `tailscale funnel --https=443 on`. Nenhuma das duas acções afecta a
      instalação, que não depende do endereço público.
    - Se a chave do gateway for exposta ou rodada, actualizar
      `OPENROUTER_API_KEY` no `app.env` e recriar o contentor `app`.
- **Paciente fictício de demonstração:** `PAT202600001` existe para exercitar
  o odontograma e a ficha do paciente. Apagá-lo pela ficha apaga também os
  achados de odontograma associados. Não confundir com dados reais.
- **Atualizações:** nenhuma rotina de upgrade/rollback de schema foi homologada.
  Fazer backup e ensaio separado antes de trocar fonte, imagem ou versão MySQL;
  atualizar o manifesto apenas após auditoria. A tag `mysql:8.4` é mutável.
