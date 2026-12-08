# DentalMedic — implantação no desktop-inspiron7472

**Versão documental:** 1.6.0 · **Data:** 08/12/2026 · **Fuso dos registros:** UTC−03:00.

Registro da instalação do DentalMedic no desktop Linux `desktop-inspiron7472`,
com aplicação e banco em containers, persistência nos caminhos XDG do usuário e
abertura pelo menu gráfico. A instalação foi concluída sem instalar pacotes do
sistema, sem `sudo` e sem alterar os serviços DentalPin existentes.

## Navegação e rastreabilidade

- [Runbook: operação, backup e recuperação](RUNBOOK.md).
- [Histórico de versões da documentação](CHANGELOG.md).
- [Evidência saneada de 05/12/2026](evidence/2026-12-05.json).
- [Evidência do rebrand da instalação](evidence/2026-12-05-rebrand.json).
- [Evidência do deploy do código renomeado](evidence/2026-12-05-rebrand-deploy.json).
- [Evidência do deploy do odontograma (3.3.0)](evidence/2026-12-06-dental-chart-deploy.json).
- [Evidência da correcção do ciclo de _onboarding_ (3.3.1)](evidence/2026-12-06-onboarding-fix-deploy.json).
- [Evidência da cobertura funcional (3.6.5 a 3.6.7)](evidence/2026-12-07-functional-coverage-deploy.json).
- [Evidência da auditoria de isolamento entre clínicas (3.6.8)](evidence/2026-12-07-tenant-isolation-audit.json).
- [Evidência das encomendas de compra e das categorias de stock (3.7.0)](evidence/2026-12-07-purchase-orders-and-categories.json).
- [Evidência do bloqueio de facturação que impede a CI remota de arrancar](evidence/2026-12-07-github-actions-billing-lock.json).
- [Evidência da validação do cadastro do cliente e do odontograma](evidence/2026-12-07-patient-record-and-dental-chart.json).
- [Evidência da sanitização: a marca antiga fora e o código morto removido](evidence/2026-12-07-sanitization.json).
- [Evidência do deploy da 3.7.5, com os dados antes e depois](evidence/2026-12-07-release-375-deploy.json).
- [Evidência do deploy da 3.7.6, com a marca antiga fora da árvore e da imagem](evidence/2026-12-07-release-376-deploy.json).
- [Evidência do deploy da 3.7.7, medido com os scripts de inventário versionados](evidence/2026-12-07-release-377-deploy.json).
- [Evidência do deploy da 3.7.8, medido com os identificadores de cada registo](evidence/2026-12-07-release-378-deploy.json).
- [Evidência do deploy da 3.7.9, medido com o inventário do snapshot](evidence/2026-12-07-release-379-deploy.json).
- [Evidência do deploy da 3.7.10, com a etiqueta da entrada de odontograma corrigida](evidence/2026-12-07-release-3710-deploy.json).
- [Evidência do deploy da 3.7.11, com os registos perdidos reparáveis por comando](evidence/2026-12-07-release-3711-deploy.json).
- [Evidência da reescrita do historial, que removes a marca anterior do repositório](evidence/2026-12-07-history-rewrite.json), com o [mapa de SHAs](evidence/2026-12-07-history-rewrite-commit-map.txt).
- [Evidência do deploy da 3.7.12, com a varredura de configuração e código morto](evidence/2026-12-07-release-3712-deploy.json).
- [Evidência do ícone: o dente azul com volume, do browser ao launcher do host (3.7.13 e 3.7.14)](evidence/2026-12-08-icon-3713-3714-deploy.json).
- [Evidência da auditoria da assinatura do Copilot e da confirmação de que as Actions desligadas geram zero execuções](evidence/2026-12-08-copilot-subscription-audit.json).
- [Evidência do provisionador versionado e do ensaio de instalação limpa](evidence/2026-12-08-provisioner-in-the-repository.json).
- [Medidor da facturação da conta, para comparar o antes e o depois do cancelamento](github-billing-check.py).
- [O bloqueio de facturação que impede a CI remota de correr, com o diagnóstico e o caminho para o levantar](github-billing-block.md).
- Relatório operacional original no alvo: `~/.config/dentalmedic/DEPLOYMENT.md` (0600).
- A evidência separa verificações históricas da implantação da coleta somente de
  leitura realizada em `2026-12-05T10:05:18-03:00` para esta documentação.
- Esta versão documenta uma instalação específica; não é um instalador genérico.
  Os scripts efetivamente instalados permanecem no diretório privado do alvo.

## Identificação da entrega

| Item                          | Valor                                                 |
| ----------------------------- | ----------------------------------------------------- |
| Acesso administrativo         | `ssh desktop-inspiron7472`                            |
| Usuário e home remotos        | `abilidebob`, `/home/abilidebob`                      |
| Aplicativo e versão           | DentalMedic 3.4.1                                     |
| Origem                        | <https://github.com/B0yZ4kr14/DentalMedic.git>        |
| Fonte local usada             | `/home/b0yz4kr14/Projects/DentalMedic`, branch `main` |
| Commit-base da fonte          | `88e475a90fca05f0da2f11b4d276e61e55beadbd`            |
| Tag da entrega                | `v3.4.1`                                              |
| Imagem construída             | `dentalmedic-local:source-88e475a90fca`               |
| Runtime medido na implantação | Node `v24.23.0`; MySQL `8.4.13`, imagem `mysql:8.4`   |
| URL no desktop                | <http://localhost:3100>                               |
| Projeto Compose               | `dentalmedic`                                         |

A cópia da fonte não contém `.git`; o manifesto privado registra o commit-base
e os hashes SHA-256 de 917 arquivos. Desde o deploy do código renomeado não há
acréscimos locais: o patch que removeva as credenciais de demonstração da
página de login passou a fazer parte da árvore versionada, portanto a
instalação corresponde agora ao commit publicado, sem adições.

## Implantação do código renomeado (2026-12-05)

A instalação original servia o commit pré-rebrand `b3fb958a277a`, com um patch
local de login. Esta implantação serve o código renomeado, publicado em
`B0yZ4kr14/DentalMedic`:

| Passo                      | Resultado                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Snapshot antes da operação | `snapshot.bak.20261205-172701`, verificado                                                                                   |
| Sincronização da fonte     | `rsync` sem `--delete`; runtime (`data/`, `browser/`, `backups/`) intacto                                                    |
| Build de produção          | `dentalmedic-local:source-1df36cfee836`, Node `v24.23.0`                                                                     |
| Manifesto de origem        | 895/895 hashes conferidos contra a árvore implantada                                                                         |
| Migração                   | `migrate deploy` sem migração pendente; 86 tabelas; sem rotação de credenciais                                               |
| Containers                 | `dentalmedic-app-1` e `dentalmedic-migrate-1` recriados; `app` saudável                                                      |
| Readiness                  | `{"status":"ready","checks":{"database":"ok"}}`                                                                              |
| Reversão                   | Manifesto, `compose.yaml` e provisionador anteriores guardados em `~/.config/dentalmedic/rebrand-deploy.bak.20261205-172818` |
| Tags de imagem antigas     | tags com a marca anterior removidas; imagens idênticas mantidas sob `dentalmedic-local:*`                                    |

O `prisma/` não foi alterado pelo rebrand, portanto o esquema do banco é o
mesmo; o serviço `migrate` executou e encerrou com código zero sem alterar
tabelas. A aplicação servida responde com a marca `DentalMedic`, e nenhuma
menção à marca anterior ficou no HTML servido.

## Implantação do odontograma (2026-12-06)

O odontograma do DentalMedic foi reformado para a release 3.3.0: anatomia real
do dente, registo por superfície, comutação de notação e índice de cariès DMFT.
A alteração foi feita por adaptação do **React Advanced Odontogram** (MIT), não
por substituição — a decisão, os cálculos e o que ficou fora do âmbito estão
documentados em [`docs/DENTAL-CHART.md`](../../DENTAL-CHART.md).

| Passo                      | Resultado                                                                                                                               |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Snapshot antes da operação | `snapshot.bak.20261206-091542`, `SHA256SUMS` conferido nos cinco arquivos                                                               |
| Sincronização da fonte     | `rsync` sem `--delete`; 25 ficheiros transferidos, 15 criados, 0 removidos; runtime (`data/`, `browser/`, `backups/`) intacto           |
| Build de produção          | `dentalmedic-local:source-aed47851b663`, Node `v24.23.0`                                                                                |
| Manifesto de origem        | 909/909 hashes conferidos contra a árvore implantada                                                                                    |
| Migração                   | `migrate deploy` sem migração pendente (`prisma/` idêntico à implantação anterior); 86 tabelas; sem rotação de credenciais              |
| Containers                 | `dentalmedic-app-1` e `dentalmedic-migrate-1` recriados; `app` saudável; `mysql` não foi recriado                                       |
| Readiness                  | `{"status":"ready","checks":{"database":"ok"}}`                                                                                         |
| Reversão                   | Manifesto, `compose.yaml`, provisionador e validador anteriores guardados em `~/.config/dentalmedic/release-backup.bak.20261206-091855` |

Nenhuma migração de base de dados foi executada: o odontograma continua a usar o
modelo `DentalChartEntry` e nenhum modelo Prisma foi alterado. A imagem anterior
(`dentalmedic-local:source-1df36cfee836`) foi mantida em disco para reversão, e
o snapshot anterior a esta operação permanece disponível em
`~/.local/share/dentalmedic/backups/`.

O banco de produção não tem fichas de paciente, portanto o odontograma não pôde
ser exercitado com dados reais no alvo; o desenho foi verificado pelos testes de
componente (36 casos) e pela conferência do pacote servido, que contém o novo
seletor de superfícies e o painel DMFT em português, inglês e alemão.

## Odontograma padrão, IA e correio (2026-12-06)

Duas releases implantadas em sequência, sem alteração de esquema e sem
migração de dados. A evidência está em
[`evidence/2026-12-06-odontogram-ai-and-mail-validation.json`](evidence/2026-12-06-odontogram-ai-and-mail-validation.json).

| Release | Commit     | Imagem                                  | Manifesto     |
| ------- | ---------- | --------------------------------------- | ------------- |
| `3.4.0` | `5c6733f8` | `dentalmedic-local:source-5c6733f82f08` | 916 ficheiros |
| `3.4.1` | `88e475a9` | `dentalmedic-local:source-88e475a90fca` | 917 ficheiros |

**Odontograma.** Havia dois odontogramas na aplicação. O segundo — uma
grelha de botões em `components/treatments/` — lia uma forma de dados que a
API do odontograma nunca devolvia e mostrava `EXTRACTION_NEEDED`, uma
condição que o enum da base de dados não tem; nunca exibia os achados
registados. Foi removido: o editor de tratamentos usa agora o odontograma
padrão (`components/dental-chart/tooth-picker.tsx`), com a mesma anatomia, a
mesma origem de dados e as mesmas cores de condição.

**Validação do upstream.** O React Advanced Odontogram v2.9.0 foi instalado
**sem modificar o seu repositório** e a suite dele correu: **2414 testes
verdes, 2 ignorados, nenhuma falha**. A numeração portada foi comparada com
a implementação original em **439 casos** (espaço FDI completo, as três
notações e entradas malformadas): **zero divergências**.

**Exercício com dados reais.** Criou-se um paciente fictício (`PAT202600001`,
sete achados de odontograma) pela mesma API que a interface usa. Na ficha do
paciente o odontograma desenhou os 32 dentes com o painel DMFT; no editor de
tratamentos o picker desenhou os 32 dentes com os achados highlighted. Sem
erros de consola. O paciente é fictício e apaga-se a partir da ficha.

**IA.** A instalação aponta para o OmniRoute pelo endereço _tailnet-only_
(`https://<host>.tailbda57.ts.net:8443/v1`), alcançado pelo `tailscale0` do
host com o certificado do tailnet. O endereço público de Funnel não foi
usado. `GET /api/ai/key-status` responde
`{"provider":"openrouter","configured":true}` e o resumo 360° do paciente
fictício foi gerado pela IA.

**Correio.** Sem servidor SMTP a aplicação registava `Email not
configured` e nenhum e-mail saía. Instalou-se um relé **Mailpit** na rede da
própria instalação, com as portas publicadas apenas em `127.0.0.1` (1025
SMTP, 8025 interface) — nada exposto na LAN. O pedido de recuperação de
palavra-passe foi disparado, a mensagem capturada, o link conferido contra o
token na base de dados e ambos os links responderam 200. A mensagem e o
token foram removidos no fim.

> **Limite conhecido:** o Mailpit **captura** a mensagem, não a entrega a
> uma caixa real. Para produção são necessárias credenciais SMTP reais e um
> remetente com domínio próprio.

O ensaio é repetível: `docs/operations/desktop-inspiron7472/mail-check.py` (no
host, `~/.config/dentalmedic/mail-check.py`) dispara o pedido, lê a mensagem
capturada, confere o link contra o token na base de dados e deixa a instalação
como a encontrou — sem mensagens capturadas e sem tokens pendentes.

## Correcção do ciclo de _onboarding_ (2026-12-06)

Uma clínica criada na página de registo não conseguia abrir página nenhuma: o
browser desistia com _too many redirects_. O diagnóstico está em
[`evidence/2026-12-06-onboarding-fix-deploy.json`](evidence/2026-12-06-onboarding-fix-deploy.json);
a causa e a correcção, resumidas:

- O assistente de _onboarding_ vivia dentro do grupo `(dashboard)`, e o layout
  desse grupo desvia as clínicas com `onboardingCompleted = false` para
  `/onboarding` — incluindo o próprio assistente. Resultado: um ciclo de
  redireccionamento infinito. O defeito era anterior à release 3.3.0.
- O login funcionava: a sessão existia no banco e `/api/auth/get-session`
  respondia 200 com a conta. O que faltava era a página.
- O assistente passou para o grupo próprio `app/(onboarding)/onboarding`; o
  endereço não muda e a `(dashboard)` continua a desviar as clínicas por
  concluir, agora sem ciclo.

| Passo                      | Resultado                                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Snapshot antes da operação | `snapshot.bak.20261206-094059`, `SHA256SUMS` conferido nos cinco arquivos                                                        |
| Sincronização da fonte     | `rsync` sem `--delete`, seguido da remoção explícita da rota que a release apaga                                                 |
| Build de produção          | `dentalmedic-local:source-13ce601e3c6d`, Node `v24.23.0`                                                                         |
| Manifesto de origem        | 911/911 hashes conferidos contra a árvore implantada                                                                             |
| Migração                   | `migrate deploy` sem migração pendente; 86 tabelas; sem rotação de credenciais                                                   |
| Verificação no browser     | `/onboarding` responde 200 e desenha o assistente; `/dashboard` desvia para `/onboarding` e termina em 200, sem erros de consola |
| Dados                      | Nenhum dado escrito: a clínica mantém `onboardingCompleted = false` e tem de concluir o assistente                               |
| Reversão                   | Manifesto, `compose.yaml`, provisionador e validador em `~/.config/dentalmedic/release-backup.bak.20261206-094204`               |

A release 3.3.1 inclui um teste de regressão
(`tests/unit/onboarding-route.test.ts`) que falha se o assistente voltar ao
grupo `(dashboard)`.

## Clínica installda e estado do _onboarding_

A instalação tem uma clínica: `E. Smith Odontologia`
(`anarcoxd@tuta.io`, plano `SELF_HOSTED`, sem limite de utentes), com um
administrador de clínica. O _onboarding_ foi concluído em 06/12/2026 com dados
de teste — morada `1 Test Street`, cidade `Chennai`, estado `Tamil Nadu`,
pincode `600001` e o horário por omissão do assistente. São valores de
ensaio, escolhidos pelo responsável da instalação, e **alteráveis em
Definições**; as facturas passam a incluir esta morada.

Sem SMTP configurado, nenhum e-mail sai desta instalação: a validação de
conta e a recuperação de palavra-passe não chegam a ninguém.

## Inventário inicial e serviços preservados

O inventário foi realizado antes de instalar, copiar ou escrever configurações:

| Recurso                         | Observado em 05/12/2026                                   |
| ------------------------------- | --------------------------------------------------------- |
| Sistema                         | Winux `11.26.11`, derivado de Ubuntu `24.04/noble`        |
| Kernel e arquitetura            | `7.0.0-44-generic`, `x86_64`                              |
| CPU                             | Intel i7-8550U, 8 processadores lógicos                   |
| Memória e swap                  | 7,6 GiB de RAM; 4,3 GiB de swap                           |
| Espaço livre inicial            | Aproximadamente 202 GiB em `/` e `/home`                  |
| Sessão gráfica                  | KDE/X11, `DISPLAY=:0`                                     |
| Containers                      | Docker `29.10.1`, Compose `5.8.1`, disponíveis ao usuário |
| Instalação DentalMedic anterior | Não encontrada                                            |

As portas 3000 e 8080 já estavam ocupadas. A instalação adotou 3100 somente em
loopback. O Docker já estava habilitado no boot; não foi necessário instalar
Node, MySQL, Docker ou dependências gráficas globalmente.

Foram preservados os containers `dentalpin-backend-1`, `dentalpin-frontend-1`,
`dentalpin-caddy-1` e `dentalpin-db-1`, seus volumes e listeners. O DentalPin usava
imagens de aplicação `source-c84c3c086528`, Caddy e PostgreSQL 15. Não houve troca
do navegador padrão nem alteração de serviços alheios ao DentalMedic.

## Arquitetura e isolamento

- `mysql`: banco com persistência em bind mount, healthcheck e nenhuma porta
  publicada no host. As portas internas 3306/33060 não representam exposição LAN.
- `migrate`: usa a imagem da aplicação e executa `prisma migrate deploy` após o
  banco ficar saudável; a aplicação depende da conclusão com código zero.
- `app`: executa como usuário não root da imagem, persiste uploads e publica
  exclusivamente `127.0.0.1:3100` para a porta 3000 do container.
- `app` e `mysql`: política `restart: unless-stopped` e logs Docker limitados a
  três arquivos de 10 MB por serviço. Uma parada explícita é respeitada.
- Runtime em rede Compose; `build.network: host` foi aplicado **somente ao build**
  para contornar falha DNS. Não foi configurado runtime com rede host.
- Sem publicação LAN, proxy/TLS público, Redis, worker, credenciais externas de IA
  ou configuração de SMTP/SMS nesta entrega.

O HTTP em loopback é uma decisão desta instalação local, não uma configuração
aprovada para exposição pública. Acesso ao Docker permite privilégios elevados
sobre o host; arquivos 0600 não isolam segredos de administradores do sistema.

## Arquivos e permissões

Todos os caminhos abaixo são relativos ao home de `abilidebob`:

| Caminho                                           | Finalidade / controle                                     |
| ------------------------------------------------- | --------------------------------------------------------- |
| `~/.local/share/dentalmedic/`                     | Fonte copiada, Dockerfile e arquivos de execução          |
| `~/.local/share/dentalmedic/data/mysql/`          | Banco persistente; gerenciado pelo container MySQL        |
| `~/.local/share/dentalmedic/data/uploads/`        | Anexos; UID 1001, GID 1000, modo 2770                     |
| `~/.local/share/dentalmedic/browser/`             | Perfil exclusivo do Chrome; diretório 0700                |
| `~/.local/share/dentalmedic/backups/`             | Snapshots privados; diretório 0700                        |
| `~/.config/dentalmedic/`                          | Configuração, manifesto, scripts e logs; diretório 0700   |
| `~/.config/dentalmedic/compose.yaml`              | Compose específico da instalação; 0600                    |
| `~/.config/dentalmedic/app.env`, `db.env`         | Segredos gerados no alvo; 0600; não versionar             |
| `~/.config/dentalmedic/provision.py`              | Instalador, instalado a partir da árvore verificada; 0700 |
| `~/.local/bin/dentalmedic`                        | Wrapper operacional; 0755; encontrado no PATH             |
| `~/.local/share/applications/dentalmedic.desktop` | Launcher; 0644                                            |
| `~/.local/share/icons/hicolor/`                   | SVG e PNG de 16, 32, 48, 64, 128 e 256 px                 |

O GID de uploads permite ao usuário do host executar backup. O ajuste foi limitado
à raiz dedicada de uploads, sem `chown` recursivo em arquivos de pacientes ou no
banco. O diretório pai `data/` permanece 0700.

### O instalador e o ensaio de instalação limpa

O provisionador é versionado em
[`provision.py`](provision.py) e viaja com a release, dentro da árvore
verificada. O [`install-provision.py`](install-provision.py) copia-o para
`~/.config/dentalmedic/provision.py` — o destino só o recebe se o SHA-256
coincidir com o que o manifesto regista, e a escrita é atómica. O
[`test-provision.py`](test-provision.py) ensaia a instalação **do zero** num
`HOME` descartável, sem tocar nesta instalação: prova que uma instalação
limpa cria a configuração e regenera o ícone (o SVG e os seis PNG
tematizados), que uma segunda passagem não muda nada, e que um ficheiro
truncado é recusado em vez de ser registado como está.

## Execução realizada

1. Auditados origem, branch, commit e estado local; identificados stack, build,
   variáveis necessárias e recursos gráficos. Criada a sessão tmux local
   `dentalmedic-deploy`, com janelas `local`, `inventory`, `install`, `validate`.
2. Inventariado o alvo, comprovada a ausência de instalação DentalMedic anterior e
   identificados serviços/portas que deveriam permanecer intocados.
3. Criados os diretórios XDG e copiada a fonte via `rsync`, sem `--delete`, excluindo
   `.git`, dependências, builds/caches locais, `.env*`, uploads, dados e backups.
4. Gerado manifesto SHA-256 e verificados 887 arquivos. O provisionador gerou
   credenciais exclusivamente no alvo; recusou instalação parcial de arquivos de
   credenciais e preservou seus valores nas reexecuções.
5. Instalados Compose privado, wrapper, launcher e ícone. Adicionado no alvo
   `Dockerfile.dockerignore`, derivado do ignore original, para excluir `data/`,
   `browser/` e `backups/` do contexto de builds futuros.
6. Corrigido o DNS da etapa de build, construída a imagem de produção e iniciado
   MySQL → migração → aplicação. Nenhum seed de demonstração foi executado.
7. Convertido o ícone com ferramenta já existente; atualizados os caches de
   aplicações/ícones do KDE/GIO/GTK. Corrigido o diálogo de primeiro uso do Chrome.
8. Verificados estado HTTP, isolamento de portas, permissões e idempotência.
   Testado o launcher com stack previamente parada e janela X11 real observada.
9. Criados snapshots, conferidos checksums/integridade e ensaiada a restauração
   lógica em MySQL efêmero isolado. Redigido relatório privado no alvo.
10. Nesta revisão documental, coletados somente metadados atuais e readiness.
    Não foram reexecutados provisionamento, build, migrações, backup ou restore.

Nenhum arquivo de aplicação rastreado ou lockfile upstream foi alterado durante a
implantação. Os acréscimos operacionais ficaram no alvo. O suporte também registrou
lições no skill `remote-linux-user-deploy`; esse skill não é dependência do aplicativo.

## Incidentes, diagnóstico e correções

| Ocorrência                          | Evidência / causa                                                                | Tratamento e resultado                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Primeiro build falhou               | `EAI_AGAIN` / DNS ao baixar índices Alpine; `apk` reportou pacotes indisponíveis | Host resolvia DNS, bridge não; build com rede host passou                               |
| Supervisor indicou sucesso enganoso | Processo tmux externo saiu 0, mas `@build_exit` era 1                            | Retry propagou o código real; `build_exit=0` confirmado                                 |
| Conversão de ícone indisponível     | Rsvg e módulo QtSvg ausentes                                                     | Usado `convert` já instalado; ícone resolvido pelo GTK                                  |
| Launcher aceito sem janela útil     | GIO retornava sucesso, mas Chrome exibia termos de primeiro uso                  | Acrescentadas flags `--no-first-run --no-default-browser-check`; janela real confirmada |
| Avisos de shell/Chrome              | Shell sem job control; mensagens de reuso e broken pipe no diagnóstico           | Não usados como prova de sucesso; resultado validado por códigos, readiness e X11       |
| Aviso do desktop validator          | Hint de categoria `MedicalSoftware` junto a `Office`                             | Validação retornou 0; hint informativo permaneceu registrado                            |
| Avisos do cache KDE                 | Entradas de sistema preexistentes inválidas                                      | Sem alterações nessas entradas; DentalMedic registrado visível                          |

O navegador usa perfil próprio e `--class=DentalMedic`, com fallback para `xdg-open`.
Não foi desativada sua sandbox nem encerrado indiscriminadamente o navegador
pessoal. Diagnósticos encerraram apenas processo identificado pelo perfil dedicado.

## Verificações e limites da evidência

| Verificação            | Resultado observado                                                       |
| ---------------------- | ------------------------------------------------------------------------- |
| Manifesto da fonte     | 895/895 hashes conferidos no deploy do código renomeado                   |
| Build de produção      | Concluído após correção DNS                                               |
| Migrações              | Serviço encerrado com código 0                                            |
| Aplicação e banco      | `healthy`; reconfirmados na coleta documental                             |
| HTTP                   | `/api/health`, `/api/ready`, `/login`, `/signup`: 200 na implantação      |
| Readiness atual        | 200, `database: ok` na coleta documental                                  |
| Exposição              | Somente `127.0.0.1:3100`; banco sem publicação no host                    |
| Configuração e wrapper | Sintaxe Compose/Bash e permissões conferidas                              |
| Idempotência           | Duas execuções sem rotação de credenciais nem novos backups na segunda    |
| Launcher               | Reiniciou stack parada; janela X11 `localhost` / `DentalMedic` observada  |
| Registro gráfico       | GIO `should_show=True`, cache KDE e lookup GTK do ícone confirmados       |
| Backup e restore       | Cinco checksums e arquivos tar válidos; 86 tabelas restauradas em sandbox |
| Deploy do código novo  | Snapshot, build, manifesto e readiness conferidos; reversão preservada    |

Registro/lançamento gráfico não significam inspeção manual de clique no menu.
Restore lógico de 86 tabelas não comprova fluxos clínicos ou restauração completa
do desktop. Não foram executados Vitest, Playwright, cadastro real, workflows
clínicos autenticados, integrações ou reboot completo do host.

## Backups e pendências operacionais

- Bootstrap: `snapshot.bak.20261205-064127`, anterior à inclusão dos arquivos de
  fonte e integração desktop no conjunto de backup.
- Snapshot completo verificado: `snapshot.bak.20261205-065137`, em
  `~/.local/share/dentalmedic/backups/`; conteúdo e recuperação no [runbook](RUNBOOK.md).
- Snapshot verificado antes do deploy do código renomeado:
  `snapshot.bak.20261205-172701`.
- Manifesto, `compose.yaml` e provisionador anteriores ao deploy do código
  renomeado: `~/.config/dentalmedic/rebrand-deploy.bak.20261205-172818/`.
  A imagem anterior foi mantida no host para reversão.
- Configurações/scripts alterados tiveram cópias `*.bak.YYYYMMDD-HHMMSS` antes da
  substituição. A lista de nomes preservados está na evidência saneada.
- Os backups ficam no mesmo disco e contêm segredos em texto/arquivos não cifrados.
  Não há evidência de cópia off-host, retenção automática ou agendamento de backup.
- Não foram criados clínica, administrador ou pacientes fictícios. O cadastro
  real em `/signup`, SMTP/SMS e integrações dependem de configuração real.
- Persistência e abertura após stop/start foram verificadas; retorno após reboot
  completo permanece não ensaiado.

## Política desta documentação

A versão 1.0.0 é o registro inicial. Mudanças de implantação devem atualizar o
relatório e o changelog; novos estados devem ganhar arquivos de evidência datados,
sem reescrever observações históricas como se fossem atuais. O Git versiona apenas
esta documentação saneada: não incluir `.env`, SQL, uploads, backups, logs privados
ou perfil Chrome. Não publicar automaticamente estes metadados do ambiente.
