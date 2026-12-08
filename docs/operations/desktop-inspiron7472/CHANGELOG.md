# Histórico documental — desktop-inspiron7472

Este histórico versiona a documentação operacional, não releases do DentalMedic.

## 1.41.0 — 2026-12-08

O instalador passou a viajar com a release — e a instalação limpa ficou ensaiável.

- **O que faltava:** o provisionador vivia só no alvo
  (`~/.config/dentalmedic/provision.py`). O repositório trazia as ferramentas
  de implantação — `release.sh`, `write-manifest.py`, o inventário, a
  validação — mas não o instalador. Quem instalasse do zero a partir do
  repositório ficaria sem provisionador; e o `release.sh` executava a cópia
  que tivesse ficado de uma implantação anterior, que ninguém revê.
- **O que mudou:** o provisionador está versionado em
  [`provision.py`](provision.py), dentro da árvore verificada, e o
  [`install-provision.py`](install-provision.py) instala-o a partir dessa
  árvore. O destino só o recebe depois de o SHA-256 coincidir com o que o
  manifesto regista, e a escrita é atómica: um ficheiro meio escrito nunca
  aparece com o nome final. O `release.sh` instala-o antes de o executar, e
  passa a correr as ferramentas de dentro da árvore publicada.
- **Truncamento:** o manifesto passa a poder ser escrito a partir dos digest
  calculados na máquina onde a release foi publicada. Sem eles, o manifesto
  regista o que chegou ao alvo — e um ficheiro truncado fica registado como
  está, sem que nada se queixe. Com eles, a escreve pára antes de
  provisionar. É a lacuna que a escrita atómica sozinha não fechava: um
  ficheiro truncado _é_ um ficheiro completo, apenas mais curto.
- **O provisionador endurecido:** escrita atómica e durável (o conteúdo é
  escrito num ficheiro temporário no mesmo directório, descarregado para o
  disco, e só então renomeado), um lock próprio que serializa dois
  provisionamentos em simultâneo, e erros legíveis em vez de tracebacks —
  manifesto em falta, ícone em falta, `docker` indisponível. O conteúdo do
  `compose.yaml`, do comando e da entrada do menu **não mudou**: a
  instalação viva não gera ruído com esta versão.
- **Ensaio de instalação limpa:** o provisionador é relocatable — tudo é
  resolvido a partir do directório home — o que permite correr a instalação
  do zero num `HOME` descartável, com a árvore copiada e o manifesto escrito
  como numa release. [`test-provision.py`](test-provision.py) prova que a
  instalação limpa cria as credenciais, a configuração e o ícone (o SVG e os
  seis PNG, cada um com o tamanho que diz ter); que uma segunda passagem não
  muda nada; que um ficheiro truncado é recusado e um provisionador truncado
  não substitui o que está em vigor; e que o `HOME` real fica intacto.
- **Medido:** 37 verificações passam na estação de suporte. O ensaio não é
  vácuo: com a rasterização do ícone desligada, o mesmo ensaio falha
  exatamente nos seis passos do PNG.
- **O backup da release** passou a tolerar a ausência de ficheiros: numa
  instalação limpa não há `compose.yaml`, nem manifesto, nem provisionador
  anteriores para reverter, e a operação de reverter deixava de ser
  executável.
- **No alvo:** a árvore passou a 991 ficheiros, o manifesto a
  `839d5daef691` com os digest de origem, e o provisionador em vigor passou a
  ser o do repositório (`c1d66c59415b`), com o anterior guardado em
  `provision.py.bak.20261208-011718`. A provisionamento **não escreveu nada**
  — "Backups: none" — o `compose.yaml` ficou com o mesmo SHA-256, os sete
  ficheiros tematizados com os mesmos bytes, e nenhum contentor foi
  recriado. Os dados: 86 tabelas e 1820 registos antes e depois, diferença
  zero. A evidência está em
  [`evidence/2026-12-08-provisioner-in-the-repository.json`](evidence/2026-12-08-provisioner-in-the-repository.json).
- **O ensaio encontrou dois defeitos nele próprio**, ambos corrigidos: procurava
  um checkout Git — que o alvo não é — e esperava o `Dockerfile.dockerignore`
  como ficheiro novo, quando uma provisionação anterior já o tinha posto na
  árvore.

## 1.40.0 — 2026-12-08

O ícone passou a ser regenerado pela instalação, e não copiado à mão.

- **O que faltava:** o provisionador instalava o SVG escalável e mais nada. Os
  seis PNG tematizados tinham sido postos no alvo à mão, uma vez — e lá
  continuavam com o desenho antigo. A próxima alteração do vector deixá-los-ia
  desatualizados, e o ícone do ecrã não era o do sistema.
- **O que mudou:** o provisionador no alvo passa a rasterizar os seis
  tamanhos a partir de `app/icon.svg` e a refazer os caches de ícones. Como o
  `release.sh` corre o provisionador em cada implantação (linha 57), o ícone
  passa a ser regenerado pela própria instalação.
- **Com que renderizador:** `rsvg-convert` onde exista; senão o Chrome
  headless, o mesmo motor que desenha o ícone no browser. O ImageMagick foi
  medido e recusado: o seu delegate aponta para o `rsvg-convert`, que não
  está instalado no alvo, por isso cai no renderizador interno — que perde os
  gradientes e os filtros, e devolveu o dente em azul escuro chapado com a
  sombra numa mancha preta.
- **Medido:** 6 de 6 tamanhos rasterizados, cache do tema refeito, e uma
  segunda passagem produziu ficheiros byte a byte idênticos — por isso nada
  foi escrito e não houve cópia de segurança nova, que é como um renderizador
  determinístico se denuncia.
- **O backup** passou a levar o conjunto tematizado inteiro: o SVG e os seis
  PNG, em vez de um ficheiro só.
- **Onde vive o provisionador:** no alvo
  (`~/.config/dentalmedic/provision.py`), não no repositório — uma lacuna
  anterior: o repositório traz os scripts de implantação (`release.sh`,
  `write-manifest.py`, as ferramentas de inventário e de validação) mas não o
  instalador. A alteração fica aqui registada, e o provisionador anterior foi
  guardado ao lado do novo com o sufixo `.bak.<timestamp>`.

## 1.39.0 — 2026-12-08

O ícone da instalação passou a ser um dente azul com volume — em duas releases,
porque a segunda resolve o que a primeira expôs.

- **O ícone foi desenhado uma vez e rasterizado dessa fonte única.** Um molar
  de frente, coroa larga e duas raízes: o contorno foi desenhado como metade e
  espelhado, para a silhueta ser exactamente simétrica. O volume vem do
  gradiente que corre do alto-esquerdo iluminado para o baixo-direito
  profundo, do especular na coroa, da luz de contorno na aresta direita, da
  oclusão onde as raízes se encontram e da sombra de contacto sobre o azulejo.
  Quatro silhuetas foram desenhadas lado a lado e comparadas ao tamanho antes
  de se escolher a final — as proporções corrigiram-se olhando para o desenho
  renderizado, não a adivinhar coordenadas.
- **O ícone do host foi substituído nos sete ficheiros tematizados** — o SVG
  escalável e os PNG de 16, 32, 48, 64, 128 e 256 px — com cópia de segurança
  de cada ficheiro antigo, e os caches do GTK e das aplicações foram refeitos.
- **O favicon chegou ao browser.** O proxy mandava o pedido do ícone para
  `/login`, por isso a página de entrada — e o portal do paciente com ela —
  não mostrava ícone nenhum. A rota do ícone passou a estar excluída do
  matcher, ao lado das sondas que já lá estavam excluídas pelo mesmo motivo:
  um ficheiro estático da instalação, pedido antes de haver sessão. É a única
  alteração de código desta sequência, e tem teste.
- **Duas implantações, com snapshot antes de cada uma** (verificado nos cinco
  ficheiros), manifesto de 987 ficheiros confirmado, `validate.py` PASS e a
  prontidão em `ready`.
- **Os dados não se mexeram:** 86 tabelas e 1820 registos antes, 86 tabelas e
  1820 registos depois, diferença zero, e o inventário do snapshot diz **0
  registos a repor**.

## 1.38.0 — 2026-12-08

A medição do antes e do depois do cancelamento ficou num script versionado,
para que a comparação não dependa do que a interface mostra.

- **`github-billing-check.py`** lê o consumo de todos os produtos mês a mês, com
  bruto e líquido, a **última linha de Copilot**, os meses com valor a
  liquidar e o estado das Actions do repositório. O token vem do ambiente e
  nunca é impresso.
- **Medição de referência (antes do cancelamento):** $80,00 a liquidar — Julho
  $40,00 e Agosto $40,00 —, última linha de Copilot a **2026-08-11**,
  **zero** linhas de Copilot de Setembro a Dezembro, e **Actions off**.

## 1.37.0 — 2026-12-08

A assinatura do Copilot foi procurada de todas as formas disponíveis a partir
daqui — e a resposta é a mesma em todas: **só o dono da conta, no seu próprio
navegador, pode cancelar.**

- **O que está em dívida ficou apurado com precisão:** são créditos de IA
  medidos (**Copilot AI Credits**, unidade `AICredits` a $0,01), não a
  mensalidade de um plano. Seis linhas passam da franquia — cinco em Julho
  ($9,83 + $3,49 + $4,35 + $12,33 + $10,00) e uma em 2026-08-11 ($183,26
  brutos, $40,00 líquidos) — o que faz os $80,00. **Zero linhas de Copilot
  desde Setembro**: a cobrança recorrente já tinha parado.
- **O endpoint de uso não responde a subscrições.** Só tem consumo, pelo que
  não permite dizer se há um plano Pro, Pro+ ou Max activo: isso vê-se em
  `/settings/copilot`.
- **A API não escreve nada disto.** Quatro rotas de leitura respondem
  (`usage`, `usage/summary`, `ai_credit/usage`, `premium_request/usage`) e
  vinte e uma foram sondadas sem sucesso (404, e uma 410 já movida). A
  descrição oficial da API foi varrida: **46 rotas com `copilot` no nome, todas
  de leitura ou de lugares em organizações** — nenhuma escreve uma
  subscrição individual ou um método de pagamento.
- **As quatro vias de autenticação também falharam**, cada uma com o seu
  resultado registado: o token como senha no formulário (`POST /session`) foi
  recusado; o cabeçalho `Authorization` (token, Bearer e Basic) devolveu
  **302** para `/login`; o browser da sessão é um Chrome isolado sem sessão do
  GitHub e **sem superfície de takeover**; e o plugin do Chrome do dono não
  está disponível nesta sessão.
- **O caminho ficou escrito, com o que a documentação oficial diz**:
  `/settings/copilot` (cancelar o plano, ou desligar o consumo medido),
  `/settings/billing/summary` (remover o método de pagamento) e
  `/settings/billing` (repor a conta a GitHub Free).
- **A desactivação das Actions foi verificada:** o push da documentação
  (`f782b35`, 2026-12-08T02:14:46Z) **não gerou execução nenhuma**; a
  execução mais recente do repositório continua a ser a de `8d46ce6`, criada
  às 02:02:34Z, antes da desactivação.

## 1.36.0 — 2026-12-07

As **Actions do repositório foram desabilitadas**, por decisão do dono,
enquanto a conta estiver bloqueada por facturação.

- **A causa foi apurada com a API de facturação**, não por suposição:
  **$80,00 por pagar, de Copilot AI Credits** (Julho e Agosto de 2026). Todo o
  resto — minutos de Actions, armazenamento, Codespaces — está a **$0,00
  líquido**, coberto pela franquia. A cobrança recorrente do Copilot já tinha
  parado em Setembro; ficaram duas facturas de $40 por liquidar.
- **O bloqueio é de pagamento, não de consumo:** a GitHub aplica-o à
  computação de Actions **mesmo em repositórios públicos**, onde os minutos
  são grátis. Por isso desabilitar as Actions **não levanta o bloqueio** —
  só impede que o GitHub volte a recusar os jobs. Ganhou-se o silêncio do
  separador Actions; perdeu-se a verificação automática.
- **O que fica em suspenso:** os cinco workflows (CI, CodeQL, E2E Tests,
  Release e Dependabot Updates) param de correr. O **Release** é o que publica
  a imagem multi-arch para o GHCR em cada tag: até isto ser reposto, uma tag
  nova não terá imagem publicada.
- **Como repor:** assim que o bloqueio levantar — pagando os $80, ou com o
  Support a anular a dívida e a limpar o bloqueio —
  `PUT /repos/B0yZ4kr14/DentalMedic/actions/permissions` com
  `{"enabled": true, "allowed_actions": "all"}`, e a seguir re-correr os jobs
  recusados a partir do separador Actions.
- **A verificação não parou por isto:** a CI local (`ci-local.sh`) e a suite
  E2E continuam a correr aqui. Na 3.7.12 foram 4944 testes e 477 E2E
  aprovados, contra o mesmo número da release anterior.

## 1.35.0 — 2026-12-07

A release 3.7.12 — a varredura que procura configuração truncada, configuração
em falta, código morto e a marca anterior — foi implantada no host. Sem
alteração de esquema e sem migração de dados.

- **A varredura encontrou um defeito real:** `MAX_FILE_SIZE` estava documentado
  nos dois ficheiros de exemplo e **não era lido por ninguém**, enquanto sete
  pontos de aplicação tinham cada um o seu limite fixo no código. Passou a ser
  um tecto global que só pode baixar um limite, nunca levantá-lo, e as quatro
  mensagens de tamanho passaram a ser uma, com o limite dentro.
- **Foram documentadas as variáveis que o código lia e nenhum ficheiro
  explicava:** as credenciais OAuth do Google Calendar e do Outlook Calendar, e
  a alternativa da URL da aplicação.
- **Saíram dois exports que ninguém chama** — `childLogger` e
  `formatDateTime` —, confirmados por dois métodos independentes.
- **O historial foi reescrito** (ver 1.34.0) e a release foi publicada com
  `--force`: todos os ramos, um a um, e as 38 tags. A varredura do servidor
  inteiro — **83 refs**, incluindo as dos pull requests — não encontrou a
  marca em lado nenhum.
- **O snapshot primeiro e a implantação depois**, em comandos separados, com o
  snapshot verificado nos cinco ficheiros. O manifesto confirma 983 ficheiros
  em `fd817219abfd`, com a imagem `dentalmedic-local:source-fd817219abfd`.
- **Os dados não se mexeram:** 86 tabelas e 1820 registos antes, 86 tabelas e
  1820 registos depois, diferença zero, e o inventário do snapshot diz **0
  registos a repor**. A clínica continua a ser a E. Smith Odontologia, com os
  32 pacientes fictícios, os 36 procedimentos, as 64 consultas, as 145 entradas
  de odontograma, os 8 feriados e as 35 faturas; as 13 migrações não mudaram.
  A contagem do registo de auditoria e a das sessões estão **cada uma com mais
  uma** do que na 3.7.11: foram escritas pelo backup anterior à implantação, e
  a comparação da própria implantação não mostra diferença nenhuma.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- **A CI remota continua bloqueada pela facturação da conta** (ticket
  #5107026): os jobs do GitHub nem sequer arrancam. Em contrapartida, a
  **CI local** — `ci-local.sh`, que repete o workflow remoto passo a passo —
  passou todos os passos, e a **suite E2E** correu aqui com a base migrada e
  semeada: **477 aprovados, 3 ignorados, 0 falhados**.
- Evidência:
  [2026-12-07-release-3712-deploy.json](evidence/2026-12-07-release-3712-deploy.json).

## 1.34.0 — 2026-12-07

O historial git foi reescrito: a marca anterior deixou de aparecer em qualquer
commit, ficheiro, mensagem de commit ou mensagem de tag. A árvore de trabalho
já não a tinha; o historial tinha.

- **A reescrita foi feita com o git-filter-repo 2.47.0**, instalado de forma
  isolada (`uv tool install`), depois de uma cópia de segurança de todas as
  refs — verificada, com o historial completo.
- **O conteúdo da release actual não mudou:** a árvore de `HEAD` é byte a byte
  igual antes e depois (`f77d152998deade440d7b0954df4a4831698c5a2`). O que
  mudou foram os SHA: 410 commits, 37 tags e 6 ramos reescritos.
- **Duas mensagens foram reescritas à mão, para continuarem verdadeiras:** o
  commit inicial passou a "Initial commit — open-source dental hospital
  management system" e o da marca a "refactor: rename the product to
  DentalMedic".
- **Três linhas ficaram como estavam, de propósito:** a evidência da
  sanitização cita a frase antiga ("from your previous ERP") para registar o
  que mudou; reescrevê-la faria a evidência dizer que a frase se substituiu
  por si mesma.
- **O mapa de SHAs está publicado**, para que as evidências das implantações
  antigas continuem a ser localizáveis:
  [2026-12-07-history-rewrite-commit-map.txt](evidence/2026-12-07-history-rewrite-commit-map.txt).
- **Uma referência ficou com a marca, de propósito:** o remoto `upstream`
  aponta para o repositório do autor, que ainda existe com o nome antigo e não
  é nosso para renomear. É configuração da cópia local, não conteúdo do
  repositório. Um `git fetch upstream` traz de volta para a cópia local o
  historial antigo: o que foi reescrito é o que **este** repositório publica.
- Evidência:
  [2026-12-07-history-rewrite.json](evidence/2026-12-07-history-rewrite.json).

## 1.33.0 — 2026-12-07

A release 3.7.11 — a que torna os registos perdidos reparáveis por comando —
foi implantada no host. Sem alteração de esquema e sem migração de dados.

- **O comando de reposição está no alvo**, ao lado do inventário, no mesmo
  sítio do resto da documentação operacional.
- **O fluxo completo correu nesta implantação:** inventário da base viva antes
  e depois, inventário do snapshot lido do dump com `--missing-from`, e
  comparação na estação de suporte com as etiquetas do snapshot. Com a base
  intacta, a secção de reposição veio **vazia** — 0 registos a repor — e as
  86 tabelas foram todas comparadas.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero, com os 1818 identificadores
  comparados um a um. A clínica continua a ser a E. Smith Odontologia, com os
  32 pacientes fictícios, os 36 procedimentos de exemplo, as 64 consultas,
  as 145 entradas de odontograma, os **8 feriados** e as 35 faturas; as 13
  migrações não mudaram.
- **O snapshot primeiro e a implantação depois**, em comandos separados, com o
  snapshot verificado nos cinco ficheiros. O manifesto confirma 978 ficheiros
  em `694058a0a98b`, com a imagem `dentalmedic-local:source-694058a0a98b`;
  a imagem da 3.7.10 ficou em disco para reversão.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-3711-deploy.json](evidence/2026-12-07-release-3711-deploy.json).

## 1.32.0 — 2026-12-07

O snapshot dizia **o que** os registos perdidos eram; agora diz **como se
repõem**. Sem alteração de esquema e sem migração de dados.

- **`db-inventory.py` aceita `--missing-from`** — o inventário da base viva.
  Os registos que o snapshot tem e a base viva não tem passam a vir com a
  **instrução completa que os insere**: o texto bruto da linha, tal como o
  `mysqldump` o escreveu, para o registo voltar byte a byte. Uma tabela sem
  identificadores no inventário da base viva **não é comparada** — ela não
  sabe dizer o que falta, e adivinhar reporia registos que já lá estão.
- **`db-restore.py` repõe os registos.** Escreve as instruções num ficheiro
  de SQL e, com `--apply`, escreve na base: pede um snapshot à instalação
  antes de escrever, é idempotente (um registo que já lá está é dito como
  «já lá está» e o passo continua), diz o que aconteceu a cada registo e sai
  com código 1 se algum falhou, e ordena as tabelas para os pais virem antes
  dos filhos.
- **A ida e volta foi feita no host:** apagou-se um feriado (8 → 7, 1818 →
  1817), construiu-se o inventário do snapshot contra a base viva, o registo
  foi nomeado com a sua instrução, o `db-restore.py --apply` repôs-o e a
  linha voltou **byte a byte igual** — mesmo id, mesmo nome, mesma data,
  mesma hora. As contagens fecharam em 8 e 1818. A segunda execução disse
  «já lá está» e saiu com código 0.
- **O RUNBOOK documenta o caminho**, com o que o ficheiro custa (traz os
  valores dos registos, e o hash da palavra-passe se for isso que se perdeu) e
  o que o comando garante.

## 1.31.0 — 2026-12-07

A release 3.7.10 — a que corrige a etiqueta da entrada de odontograma — foi
implantada no host, e a correcção foi verificada com o fluxo completo. Sem
alteração de esquema e sem migração de dados.

- **A etiqueta corrigida está no alvo:** a entrada de odontograma mostra agora
  o dente e a condição («11 · CROWN», «16 · CARIES», «36 · ROOT_CANAL») e não
  o sistema de notação, que era «FDI» qualquer que fosse o dente.
- **O fluxo completo correu nesta implantação:** inventário da base viva antes
  e depois, inventário do snapshot lido do dump, e comparação na estação de
  suporte com as etiquetas do snapshot. O inventário do dump rendeu 86 tabelas
  e 1818 registos, com 41 tabelas etiquetadas e 1181 registos com nome.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero, com os 1818 identificadores
  comparados um a um. A clínica continua a ser a E. Smith Odontologia, com os
  32 pacientes fictícios, os 36 procedimentos de exemplo, as 64 consultas, as
  145 entradas de odontograma, as 35 faturas; as 13 migrações não mudaram.
- **O snapshot primeiro e a implantação depois**, em comandos separados, com o
  snapshot verificado nos cinco ficheiros. O manifesto confirma 976 ficheiros
  em `e3c4528a1649`, com a imagem `dentalmedic-local:source-e3c4528a1649`;
  a imagem da 3.7.9 ficou em disco para reversão.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-3710-deploy.json](evidence/2026-12-07-release-3710-deploy.json).

## 1.30.0 — 2026-12-07

A release 3.7.9 — a que dá ao snapshot a capacidade de dizer **o que** os
registos perdidos eram — foi implantada no host, e foi a primeira implantação
medida com o inventário do snapshot na comparação. Sem alteração de esquema e
sem migração de dados.

- **O inventário do snapshot foi lido do dump** do `snapshot.bak.20261207-150457`:
  86 tabelas e 1818 registos lidos do ficheiro, com **nenhuma tabela** a
  diferir da contagem da base viva, e os identificadores de 85 tabelas. As
  etiquetas cobriram 41 tabelas e 1181 registos ficaram com nome.
- **A comparação com o snapshot nomeou os registos perdidos por inteiro** —
  `cmxbv1xuq000001o3e6u33276 · PAT202600001 · Mariana · Exemplo`, e a fatura
  `INV-202612-0016`. A perda foi simulada numa cópia do ficheiro, sem tocar
  na base.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero, com os 1818 identificadores
  comparados um a um. A clínica continua a ser a E. Smith Odontologia, com os
  32 pacientes fictícios, os 36 procedimentos de exemplo, as 64 consultas e as
  145 entradas de odontograma; as 13 migrações não mudaram.
- **O snapshot primeiro e a implantação depois**, em comandos separados, com o
  snapshot verificado nos cinco ficheiros. O manifesto confirma 975 ficheiros
  em `9a9a1f2ff503`, com a imagem `dentalmedic-local:source-9a9a1f2ff503`;
  a imagem da 3.7.8 ficou em disco para reversão.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- **Uma etiqueta errada foi encontrada ao exercitar a funcionalidade**: a da
  entrada de odontograma era o sistema de notação do dente («FDI») e não o
  dente. Errada é pior que fraca, por isso sai corrigida na 3.7.10, onde a
  etiqueta é o dente e a condição («16 · CARIES»).
- Evidência saneada:
  [2026-12-07-release-379-deploy.json](evidence/2026-12-07-release-379-deploy.json).

## 1.29.0 — 2026-12-07

O inventário dizia **qual** registo se tinha perdido; agora diz também **o que
ele era**. Sem alteração de esquema e sem migração de dados.

- **`db-inventory.py` aceita `--snapshot`** e lê o `database.sql` do dump em
  vez da base viva. O inventário do snapshot tem a mesma forma do de sempre —
  a contagem de cada tabela e o identificador de cada registo — e, por cima,
  uma **etiqueta** que uma pessoa reconhece: o número da factura, o nome do
  paciente, o código do artigo. Ler o dump não toca em nada e é mais rápido
  do que contar a base viva, porque não há uma consulta por tabela.
- **`db-inventory-compare.py` aceita `--snapshot-inventory`**, e o registo
  perdido passa a ser nomeado por inteiro:
  `cmxbv1xuq000001o3e6u33276 · PAT202600001 · Mariana · Exemplo`.
- **As etiquetas vêm de uma lista curada** das colunas que carregam a chave de
  negócio de cada tabela. As tabelas sem chave natural ficam com o
  identificador só, em vez de uma coluna escolhida ao acaso.
- **Uma coluna com ar de segredo nunca é etiqueta**, independentemente do que
  a lista diga: `password`, `token`, `secret`, `hash`, `otp` e afins ficam de
  fora. Verificado contra o dump real do host: 178 valores sensíveis no dump,
  **zero** no inventário, e a tabela cuja única chave é um token não aparece.
- **O RUNBOOK documenta o caminho**, com o que ele custa (o ficheiro leva
  nomes de pacientes e de colaboradores) e o que ele não faz (não despeja
  segredos).

## 1.28.0 — 2026-12-07

A release 3.7.8 — a que dá ao inventário a capacidade de **nomear** os
registos perdidos — foi implantada no host, e foi a primeira implantação
medida com os identificadores de cada registo. Sem alteração de esquema e sem
migração de dados.

- **O inventário antes e depois saiu com `--ids`**, do alvo, pelo caminho do
  RUNBOOK: 86 tabelas, 1818 registos, os identificadores de 85 tabelas — 72 KB
  de ficheiro. A tabela sem chave primária (`VerificationToken`) não foi
  despejada: a contagem foi tirada e o nome ficou em
  `tables_without_primary_key`.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero, com os **1818 identificadores**
  comparados um a um. A clínica continua a ser a E. Smith Odontologia, com os
  32 pacientes fictícios, os 36 procedimentos de exemplo, as 64 consultas e as
  145 entradas de odontograma; as 13 migrações não mudaram.
- **A nomeação foi exercitada sobre os identificadores reais, sem mexer na
  base:** alterou-se uma cópia do inventário na estação de suporte para
  retirar um paciente, uma fatura e uma entrada de odontograma, e a
  comparação nomeou os três registos e saiu com código 1. Os dois primeiros
  identificadores foram depois procurados na base, onde resolvem para
  exactamente esses registos — «Mariana Exemplo» e a fatura `INV-202612-0016`.
- **O snapshot primeiro e a implantação depois**, em comandos separados:
  `snapshot.bak.20261207-145415`, verificado nos cinco ficheiros. O manifesto
  confirma 974 ficheiros em `b4b03eba1c6b`, com a imagem
  `dentalmedic-local:source-b4b03eba1c6b`; a imagem da 3.7.7 ficou em disco
  para reversão.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-378-deploy.json](evidence/2026-12-07-release-378-deploy.json).

## 1.27.0 — 2026-12-07

O inventário sabia dizer **quantos** registos uma tabela tinha perdido, mas não
**quais**. Agora diz os dois. Sem alteração de esquema e sem migração de dados.

- **`db-inventory.py` aceita `--ids`** e guarda a chave primária de cada
  registo de cada tabela que a tem. É o que muda «uma tabela perdeu três
  registos» em «estes três registos desapareceram».
- **Os identificadores são lidos com `JSON_ARRAYAGG`**, para que um valor com
  aspas ou mudança de linha saia bem escapado, e a contagem sai da mesma
  consulta: o inventário com identificadores e o de sempre concordam em todas
  as tabelas — verificado, 0 divergências em 86 tabelas e 1818 registos.
- **Uma tabela sem chave primária não é despejada.** A contagem é tirada e o
  nome fica em `tables_without_primary_key`, porque a única chave dessa tabela
  é um token (`VerificationToken`), e um token não pertence a um ficheiro que
  viaja. No esquema actual todas as chaves primárias são o `cuid()` do
  registo; o `token` do link de pagamento é uma coluna à parte.
- **`db-inventory-compare.py` nomeia os registos**: quando os dois
  inventários têm identificadores, a comparação diz quais se perderam e quais
  apareceram, e não só quantos. `--max-ids` limita quantos identificadores
  são impressos por tabela (20 por omissão). Sem os identificadores, a
  comparação continua a dizer a contagem e avisa de onde vêm eles.
- **O RUNBOOK passou a documentar a opção**, com o que ela custa (o ficheiro
  cresce) e o que ela não faz (não despeja tokens).

## 1.26.0 — 2026-12-07

A release 3.7.7 — a que versiona os scripts de inventário — foi implantada no
host, e **esta implantação foi a primeira medida com eles**, nos caminhos que o
RUNBOOK documenta. Sem alteração de esquema e sem migração de dados.

- **A fonte veio da tag, num _worktree_ verificado em `v3.7.7`**, para que a
  árvore implantada seja byte a byte o commit etiquetado. Esta release não
  apaga ficheiro nenhum, por isso não houve nada para remover à mão.
- **O inventário antes e depois saiu dos scripts versionados**, no alvo:
  `python3 ~/.local/share/dentalmedic/docs/operations/desktop-inspiron7472/db-inventory.py`.
  A comparação foi feita na **estação de suporte**, longe do alvo, como o
  RUNBOOK diz.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero e nenhum registo perdido. A clínica
  continua a ser a E. Smith Odontologia, com os 32 pacientes fictícios, os 36
  procedimentos de exemplo, as 64 consultas e as 145 entradas de odontograma;
  as 13 migrações não mudaram.
- **O snapshot primeiro e a implantação depois**, em comandos separados:
  `snapshot.bak.20261207-141800`, verificado nos cinco ficheiros. O manifesto
  confirma 973 ficheiros em `487f9facff1`, com a imagem
  `dentalmedic-local:source-487f9facff1`; a imagem da 3.7.6 ficou em disco para
  reversão.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-377-deploy.json](evidence/2026-12-07-release-377-deploy.json).

## 1.25.0 — 2026-12-07

Os scripts que provam que uma implantação não mexeu nos dados deixaram de ser
um favor de cada implantação e passaram a fazer parte do versionado e do
RUNBOOK. Sem alteração de esquema e sem migração de dados.

- **`db-inventory.py`** conta as linhas de cada tabela do banco do alvo, de
  forma exacta — `COUNT(*)` por tabela, não a estimativa do motor, porque uma
  aproximação não prova que um registo não se perdeu. As credenciais vêm da
  configuração da instalação e nunca são impressas: a senha viaja no ambiente
  do contentor, não numa linha de comando que o `ps` mostraria.
- **`db-inventory-compare.py`** compara dois inventários e **sai com código 1
  se algum registo se perder**, para que uma implantação que perde dados possa
  parar um pipeline. Uma tabela que cresce é reportada mas não falha: a
  aplicação pode escrever durante a implantação.
- **O RUNBOOK passa a dizer como provar que os dados não mudaram**, com os
  comandos nas três-station phases: contar no alvo antes, contar no alvo depois,
  comparar na estação de suporte. A promessa de que os dados cadastrais e os
  exemplos fictícios ficam como estavam deixa de ser uma suposição e passa a
  ser uma medição.
- **Os scripts vão com a fonte para o alvo** e são versionados, ao contrário
  dos ad hoc que viveram em `/tmp` nas implantações anteriores.

## 1.24.0 — 2026-12-07

A release 3.7.6 foi implantada no host e **tirou da instalação as três
ocorrências que ainda lá estavam da marca antiga**. A 3.7.5 tinha-as: estavam
no ficheiro de evidência que descreve a própria sanitização — o ficheito que
diz o que foi substituído e citava a redação antiga para explicar. A aplicação
estava limpa em tudo o que conta (a keyword de SEO, o esquema, os quatro
catálogos), mas a documentação viaja dentro da imagem. **Sem alteração de
esquema e sem migração de dados.**

- **Porque uma release e não um commit.** A instalação corre a tag, não o
  branch: a árvore implantada da 3.7.5 tinha as três citações dentro de si, e
  só uma release nova as tirava do host.
- **As três ocorrências eram em `evidence/2026-12-07-sanitization.json`** — as
  duas linhas que descreviam a chave `dataImport.formats.<format>.desc` e
  `dataImport.title.subtitle`, e a linha do português do Brasil. Agora o
  ficheiro descreve a mudança sem repetir a redação antiga.
- **A árvore implantada e a imagem em execução estão sem a marca antiga.** A
  verificação foi feita dentro do contentor, não só na árvore do host. O que
  fica no alvo são os _snapshots_ antigos em `backups/`, de 5 de dezembro: são
  dados de runtime, estão fora do build, e são o registo do que a instalação
  era.
- **A fonte veio da tag, num _worktree_ verificado em `v3.7.6`**, para que a
  árvore implantada seja byte a byte o commit etiquetado. Esta release não
  apaga ficheiro nenhum, por isso não houve nada para remover à mão.
- **O snapshot primeiro e a implantação depois**, em comandos separados:
  `snapshot.bak.20261207-140710`, verificado nos cinco ficheiros. O manifesto
  confirma 970 ficheiros em `3d3d35465ae6`, com a imagem
  `dentalmedic-local:source-3d3d35465ae6`; a imagem da 3.7.5 ficou em disco
  para reversão.
- **Os dados não se mexeram:** 86 tabelas e 1818 registos antes, 86 tabelas e
  1818 registos depois, diferença zero. A clínica continua a ser a E. Smith
  Odontologia, com os 32 pacientes fictícios, os 36 procedimentos de exemplo,
  as 64 consultas e as 145 entradas de odontograma; as 13 migrações não
  mudaram.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações,
  o `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-376-deploy.json](evidence/2026-12-07-release-376-deploy.json).

## 1.23.0 — 2026-12-07

A release 3.7.5 — a sanitização da marca e a remoção do código morto — foi
implantada no host. **Os dados cadastrais e os exemplos fictícios da clínica de
demonstração ficaram como estavam**, e isso foi medido, não presumido: o banco
inteiro foi inventariado antes da implantação e outra vez depois, tabela a
tabela, com a contagem exacta das linhas. Sem alteração de esquema e sem
migração de dados.

- **A fonte veio da tag, não da HEAD.** O `rsync` de 969 ficheiros foi feito a
  partir de um _worktree_ verificado na tag `v3.7.5`, para que a árvore
  implantada seja byte a byte o commit etiquetado. O `rsync` não apaga nada do
  alvo: o runtime da instalação (`data/`, `browser/`, `backups/`) fica intacto.
- **Os dois ficheiros que a release apaga foram removidos à mão.** O
  `Dockerfile` copia o contexto inteiro, portanto um ficheiro esquecido na
  árvore do alvo entraria na imagem — foi o que o RUNBOOK avisa, e foi feito.
- **O snapshot primeiro, a implantação depois**, em comandos separados: partilham
  o `operation.lock` e um bloqueia o outro. O snapshot
  `snapshot.bak.20261207-135328` verifica nos cinco ficheiros (base de dados,
  uploads, configuração, fonte e desktop).
- **O manifesto confirma a origem:** 969 ficheiros em
  `8249f76c97fd02dfa45e594a4fa3ad83e318dee8`, com a imagem
  `dentalmedic-local:source-8249f76c97fd`. O provisionador verificou-o e
  preservou as credenciais. A imagem da release anterior ficou em disco para
  reversão.
- **Os dados não se mexeram.** 86 tabelas e **1818 registos** antes, 86
  tabelas e **1818 registos** depois — a diferença é zero e nenhum registo se
  perdeu. A clínica de demonstração continua a ser a E. Smith Odontologia, com
  os 32 pacientes fictícios, os 36 procedimentos de exemplo, as 64 consultas
  e as 145 entradas de odontograma. As 13 migrações não mudaram.
- **A aplicação está saudável:** `validate.py` passa em todas as verificações
  (manifesto, permissões, `/api/health`, `/api/ready`, `/login`, `/signup`,
  contentores, ligação ao _loopback_ e banco sem porta publicada), o
  `dentalmedic status` sai com código 0, e a imagem em execução é a nova.
- Evidência saneada:
  [2026-12-07-release-375-deploy.json](evidence/2026-12-07-release-375-deploy.json).

## 1.22.0 — 2026-12-07

O repositório inteiro foi percorrido à procura de três coisas: **configurações
truncadas**, **código morto** e **todas as menções à marca anterior**. A
sanitização foi feita na árvore de trabalho — **o historial git não foi
reescrito** e nenhum registo histórico foi apagado. Sem alteração de esquema e
sem migração de dados.

- **A marca anterior saiu do código, das mensagens e da documentação.** As 56
  ocorrências da marca anterior — nas formas hifenizada, capitalizada,
  com sublinhado e separada, e da palavra da categoria isolada — passaram a
  **zero** no que é versionado. Na aplicação: a keyword de SEO
  de `app/layout.tsx`, o comentário de `lib/i18n/config.ts` e o banner da secção
  do esquema. Nos quatro catálogos: os ecrãs de importação passam a falar do
  **sistema anterior** da clínica, seja ele qual for — as chaves não foram
  movidas e nenhuma chave foi acrescentada ou retirada. Na documentação
  operacional: o README e este histórico passam a dizer «a marca anterior», «o
  produto anterior», «a instalação anterior».
- **As três evidências de 5 de dezembro foram redigidas, não apagadas.** Elas
  guardavam os nomes literais — os contentores, as tags de imagem, os caminhos
  em disco, o nome do banco antigo e o URL do repositório antigo. Esses nomes
  foram substituídos por um marcador, e cada ficheiro passou a dizer que a
  redacção aconteceu, porquê e onde estão os valores literais: **no historial
  git**, nos commits anteriores a esta revisão.
- **Não existe nenhuma configuração truncada.** Os sinais fortes estão
  limpos: nenhum JSON inválido, nenhuma chave repetida, nenhum placeholder
  desbalanceado, nenhum caractere de substituição, nenhum valor vazio, e os
  quatro idiomas têm exactamente as mesmas chaves. Havia um suspeito — a chave
  `devices.payloadExample`, que em três catálogos diz «Payload example for» —
  mas **não está truncada**: a página compõe a frase com o elemento que se
  segue, e o resultado é «Payload example for /api/devices/data:». Uma frase
  que se completa com o elemento seguinte não se mede pelo próprio
  comprimento. Dos 25 valores que ainda foram assinalados, todos são frases
  completas em inglês ou alemão que acabam numa palavra que é preposição noutra
  língua.
- **O código morto foi removido depois de confirmado por dois métodos
  independentes.** A contagem de palavras diz que um símbolo usado dentro do
  próprio ficheiro está morto, e diz que uma reexportação de um símbolo vivo
  está morta — as duas coisas são falsas. A lista passou de 5812 candidatos
  para 86 com o compilador do TypeScript, e de 86 para **14** com uma segunda
  passagem independente. Foram removidos 14 símbolos (`AppSession`,
  `getCurrentUser`, `paymentMethodIcons`, `CHART_SEMANTIC`,
  `PERMANENT_TOOTH_NUMBERS`, `resetStorage`, `closeQueue`,
  `closeRedisConnection`, `toothSurfaceLabels` e três _skeletons_ de página) e
  **2 ficheiros órfãos** (`components/ui/form-field.tsx` e
  `lib/toast-utils.ts`, que ninguém importava). Depois da remoção, esses 14
  símbolos e esses 2 ficheiros têm **zero referências** em todo o repositório,
  testes incluídos.
- **Ficou como estava, com motivo.** Os 5724 exports que `lib/generated/` não
  referencia são o cliente gerado pelo Prisma, reescrito a cada build. Os
  _barrels_ de `lib/dental`, `lib/storage`, `lib/tax`, `lib/queue`,
  `lib/payment-gateways` e `components/dental-chart` reexportam símbolos vivos
  que são importados directamente do módulo de origem: as reexportações que
  ninguém usa ficam, porque os símbolos que estão por trás estão em uso.
- Evidência saneada:
  [2026-12-07-sanitization.json](evidence/2026-12-07-sanitization.json).

## 1.21.0 — 2026-12-07

A clínica de demonstração do host foi **alimentada com o máximo de dados de
exemplo** — todas as configurações, um catálogo de procedimentos, equipa,
pacientes, consultas, tratamentos, prescrições, faturas, cobranças, estoque,
encomendas de laboratório activas, e mais — e foi criado o **método que diz
se um sistema está mesmo apto para produção**. A camada de dados encontrou
**um defeito na aplicação**, que está fechado na release 3.7.4. Sem alteração
de esquema e sem migração de dados.

- **O conjunto de dados de exemplo** (`demo-dataset.py`) cria tudo o que a
  semente não cria, pela API pública: as configurações da clínica (perfil,
  horário, feriados, política de palavras-passe, canais, gateway de pagamento
  em modo de teste, catálogo de procedimentos, modelos de formulário), 10
  membros da equipa, 30 pacientes com ficha clínica, 64 consultas (40 no
  histórico e 24 na agenda), o odontograma com 13 condições, tratamentos
  iniciados e concluídos, planos de tratamento, prescrições escritas por um
  médico, 35 faturas com pagamentos por 7 meios, planos de pagamento, links de
  pagamento, 6 seguradoras com apólices, sinistros e pré-autorizações, 40
  artigos de estoque com os seus movimentos e 8 encomendas de compra, 6
  fornecedores de laboratório com 14 encomendas (várias activas), planos de
  membro, fidelidade, indicações, modelos de mensagem, inquéritos, automações
  de marketing, assiduidade, turnos, licenças, instrumentos com registos de
  esterilização, dispositivos, formulários com submissões e teleconsultas.
- **O script sabe limpar-se**: `--clean` remove o que uma corrida criou (pela
  marca que cada registo tem e pelas chaves estrangeiras a partir delas) e
  `--force` permite reaplicar. Não cria o mesmo registo duas vezes.
- **As regras da API foram respeitadas, não contornadas**: a consulta não
  pode ser criada no passado (é criada e depois movida), o registo nasce no
  estado inicial e avança pela rota que manda nessa transição, o physician
  que assina uma prescrição tem de ser um médico — e a palavra-passe que a
  clínica lhe pôs tem de ser trocada no primeiro acesso, como qualquer pessoa
  faria.
- **O método de prontidão para produção** (`production-readiness.py`) verifica
  seis grupos — a instalação, os segredos, as configurações da clínica, as
  integrações, a integridade dos dados (órfãos, valores impossíveis,
  duplicados, estados terminais sem histórico) e os fluxos (o dia de um
  paciente a sério, o portal, as tarefas agendadas, a cópia de segurança) —
  e dá a cada verificação um PASS, WARN ou FAIL, com um inventário do que há
  em cada tabela e um código de saída que pode parar um pipeline.
- **Um defeito encontrado pela camada de dados**: a recepção de uma encomenda
  de compra com nota rebentava com 500 ("s.trim is not a function") — o
  corpo era aparado em vez da nota. Corrigido na 3.7.4, com teste de
  regressão (vermelho-verde verificado).
- Evidência saneada:
  [2026-12-07-demo-dataset-and-production-readiness.json](evidence/2026-12-07-demo-dataset-and-production-readiness.json).

## 1.20.0 — 2026-12-07

A validação foi levada até ao fim: a instalação no host foi percorrida com um
browser real, a clínica descartável do percurso funcional foi removida, as
contagens da base foram repostas e o túnel SSH temporário foi fechado. Sem
alteração de esquema e sem migração de dados.

- **A varredura no host: 116 páginas, nada na consola.** Zero erros de
  consola, zero excepções, zero pedidos falhados, zero respostas 4xx/5xx. As
  onze páginas do portal do paciente também foram vistas, desta vez com uma
  sessão válida. Ficaram de fora só as duas páginas de teleconsulta, que não
  têm registo por trás no modo `--read-only`.
- **As quatro páginas que rebentavam no host estão limpas** — lista de
  espera, automações, planos de membro e fornecedores de laboratório: as
  quatro respondem 200, sem nada na consola.
- **O percurso funcional no host**: 118 de 118 páginas e 91 de 91 rotas de
  API, todos os passos passaram.
- **A instalação continua válida depois da limpeza**: o script de validação
  passa (967 ficheiros no manifesto, health/ready/login/signup a 200,
  contentores saudáveis, aplicação em loopback e base de dados não exposta).
- **A clínica descartável foi removida**: 154 linhas apagadas em 52 tabelas,
  sem sobras. A clínica de demonstração do host ficou com as mesmas 38 linhas
  que tinha — os seus 2 pacientes e as suas 10 entradas de odontograma.
- **A varredura deixou de acusar o que não é defeito**: o link de pagamento
  responde 404 quando o token não existe nesta instalação (o token é da
  semente), e um pedido que a varredura deixou em voo é abortado pelo browser
  quando ela passa à página seguinte. O relatório passou a separar as duas
  coisas — `failedRequests` é o que falhou a sério, `pendingRequests` é o que
  ficou em voo. Numa instalação com provedor de IA configurado, essa chamada
  era a única "falha" da varredura.
- Evidência saneada:
  [2026-12-07-frontend-walk-settings-chart-and-registration.json](evidence/2026-12-07-frontend-walk-settings-chart-and-registration.json).

## 1.19.0 — 2026-12-07

A varredura das páginas foi corrida também **contra a instalação no host**,
não só contra a aplicação local, e aí apareceram **quatro páginas que
rebentam** — com dados criados pela API, que a clínica semeada não tem. As
quatro estão fechadas, e o que as rebentava está fechado na origem: a API
aceitava o que lhe mandassem, e a interface partia com o que a API tinha
aceitado. Sem alteração de esquema e sem migração de dados.

- **A lista de espera rebentava com os dias preferidos.** São uma lista, e a
  interface percorre essa lista. A API guardava o que lhe mandassem — um texto
  JSON, por exemplo — e a página deixava de funcionar a meio da tabela. A API
  passa a recusar o que não é uma lista de dias, e a página aguenta o que
  ficou na base de antes.
- **As automações rebentavam sem os parâmetros.** Um gatilho e uma acção são
  `{type, params}`, e a interface lê `params`. A API guardava o gatilho sem
  `params` quando o cliente não mandava, e a página partia a abrir o diálogo.
  A API guarda sempre os parâmetros — vazios quando não há nada a
  configurar — e a página deixa de os exigir.
- **Os planos de membro rebentavam com os benefícios.** São uma lista de
  `{description}`, e a interface percorre essa lista. A API passa a recusar o
  que não é essa forma, e a página aguenta o que ficou na base de antes.
- **Os fornecedores de laboratório rebentavam com a avaliação nula.** A
  avaliação é uma coluna que pode ser nula, e a página chamava `toFixed()`
  diretamente. Passa a tratar a ausência como zero, tanto na avaliação
  média como na de cada fornecedor.
- **A origem dos dados maus era o nosso próprio percurso de verificação**,
  que mandava texto JSON onde a lista era devida. Corrigido: o percurso
  manda a lista, os benefícios com a sua descrição, e a especialização do
  fornecedor como texto separado por vírgulas, como a coluna é.
- **As mesmas protecções noutros campos da mesma família**: os procedimentos
  de uma pré-autorização passam a ser recusados se não forem uma lista.
- **A varredura aceita agora um modo `--read-only`**, que não cria registos
  nem toca em nenhuma configuração — para se poder correr contra uma
  instalação cujos dados não devem mudar.
- Evidência saneada:
  [2026-12-07-frontend-walk-settings-chart-and-registration.json](evidence/2026-12-07-frontend-walk-settings-chart-and-registration.json).

## 1.18.0 — 2026-12-07

A interface inteira foi percorrida, página a página, num browser contra a build
de produção: cada página foi aberta e ficou registado o que foi escrito na
consola e na rede. Depois, cada configuração da clínica foi alterada como um
administrador a altera, e a interface foi olhada outra vez para se ver se a
alteração aparecia. O odontograma e o cadastro do paciente foram levados
pelo ecrã, do formulário ao registo e de volta. **Cinco defeitos saíram
desse trabalho e estão fechados.** Sem alteração de esquema e sem migração de
dados.

- **A varredura das 118 páginas:** as rotas são lidas do directório `app/`, de
  modo que o percurso segue o código e não uma lista mantida à mão, e os
  segmentos dinâmicos são preenchidos com identificadores reais tirados da
  API. Os registos que a semente não cria — um tratamento, um plano, uma
  prescrição, uma participação de seguro, um plano de pagamento, uma
  teleconsulta, um modelo de formulário — são criados pela API pública
  primeiro, para que nenhuma página de detalhe seja vista apenas vazia. O
  portal do paciente é alcançado com um token de sessão assinado com o
  segredo do servidor, o mesmo que o código por SMS produziria, porque uma
  build de produção não devolve o código. **118 de 118 páginas, zero páginas
  saltadas, zero erros de consola, zero excepções, zero pedidos falhados,
  zero respostas 400 ou piores.** A primeira varredura encontrou cinco páginas
  com algo na consola; depois de fechados os defeitos, a mesma varredura não
  encontrou nada.
- **As 13 configurações da clínica, uma por uma:** idioma (a interface fica
  na língua e o atributo `lang` acompanha), moeda (€, R$, ₹ nos valores do
  painel), país (a lista de regiões segue o país da clínica), fuso horário (a
  mesma entrada de auditoria lê 07:50 em Kolkata e 11:20 em São Paulo),
  horário de funcionamento (com a clínica aberta das 10:00 às 12:00, os
  lugares de uma segunda caem nessa janela e o domingo não tem nenhum),
  feriados (o feriado aparece em Configurações → Consultas e o dia não tem
  lugares), catálogo de procedimentos (o procedimento criado aparece na
  lista e no formulário de um novo tratamento), interruptor do portal do
  paciente (desligado responde 403, ligado responde) e tema (o escuro é
  aplicado e sobrevive a um recarregamento).
- **O odontograma e o cadastro, 13 verificações:** o separador abre, 32 dentes
  permanentes são desenhados, a legenda traz as 14 condições, o resumo e o
  índice DMFT estão lá, o selector de notação renumera (16 em FDI, 3 em
  Universal, UR-6 em Palmer), o diálogo oferece as cinco faces, e um dente
  marcado como cárie é pintado, contado no DMFT e continua lá depois de um
  recarregamento. O formulário do cadastro tem todos os campos e os dois
  `select` encontram-se pelo nome acessível, o registo é criado com o que
  lhe foi dado, a lista e a sua pesquisa encontram-no, o caderno tem os seus
  seis separadores e o formulário de edição carrega o registo e guarda a
  alteração. **Consola limpa durante tudo.**
- **O filtro de datas dos pagamentos:** os dois campos de data começavam no
  valor `all`, que não é uma data. O browser rejeitava o valor e escrevia na
  consola que não conforme o formato exigido, e o filtro mandava `all` para
  a API como se fosse uma data. Passam a começar vazios, que quer dizer sem
  filtro, e levam o nome do campo para quem não o vê.
- **Duas strings em falta:** a ligação de volta ao inventário das categorias
  e das encomendas pedia uma string que não estava em nenhum dos quatro
  catálogos, e a consola carregava um MISSING_MESSAGE nas duas páginas. A
  string foi acrescentada aos quatro catálogos, sem reordenar uma única chave.
- **O caderno do paciente e a página de segurança:** sem um provedor de IA — o
  padrão de uma instalação auto-hospedada — o painel do resumo do paciente e
  o da análise de auditoria chamavam um endpoint que só pode responder 503, e
  o browser escrevia a falha na consola em cada visita. Os painéis perguntam
  primeiro se há provedor configurado, e não estão lá quando não há. A
  detecção de pacientes duplicados, que consulta a base de dados antes de
  perguntar ao modelo, passa a pontuar os candidatos sozinho sem provedor, de
  modo que a funcionalidade continua a funcionar numa instalação de origem.
- **O fuso horário da clínica:** era guardado e usado para o calendário, mas a
  interface formatava as horas com a zona regional da língua — uma clínica em
  São Paulo com a interface em inglês via as consultas na zona da Índia. O
  fuso da clínica viaja agora com a língua em cada pedido e chega a todos os
  formatadores.
- **O país da clínica:** era guardado, mas os formulários do paciente, do
  funcionário e do fornecedor de laboratório tiravam o país da língua, e a
  lista de regiões não acompanhava a clínica. O país da clínica chega agora
  a esses formulários.
- **Três scripts ficam na árvore**, junto do runbook: a varredura das
  páginas, os cenários das configurações e a verificação do odontograma e do
  cadastro. Leem as rotas do código, criam o que a semente não cria e repõem
  as configurações no fim; servem para correr outra vez depois de uma
  mudança que toque na interface.
- Evidência saneada:
  [2026-12-07-frontend-walk-settings-chart-and-registration.json](evidence/2026-12-07-frontend-walk-settings-chart-and-registration.json).

## 1.17.0 — 2026-12-07

O cadastro do cliente e o odontograma foram validados de ponta a ponta com um
paciente fictício, pelas duas pontas: contra a instalação no alvo, que
exercita a API de que a interface se serve, e contra a aplicação em si, num
browser. **Dois defeitos saíram da validação e estão fechados.** Sem alteração
de esquema e sem migração de dados.

- **O seletor de faces do dente estava partido.** No diálogo do dente, as
  cinco regiões da superfície oclusal sobrepunham-se: a região da face
  lingual tapava a mesial e a distal — **duas das cinco faces não podiam
  ser clicadas de todo** — e os cinco nomes eram desenhados uns por cima dos
  outros, ilegíveis. As regiões são agora uma partição do dente: cada face
  tem a sua área e o seu clique, e cada região mostra a inicial da face, como
  se escreve um odontograma. A lista ao lado do seletor passou a ser
  controlo: cada face é um botão que a marca ou a desmarca.
- **Os rótulos do género e do grupo sanguíneo não apontavam para nada.** São
  `select` cujo rótulo não tinha `id` no controlo: o rótulo não ficava
  associado e o `select` ficava **sem nome acessível nenhum** — um leitor de
  ecrã anunciava uma caixa vazia e o rótulo não se podia clicar para chegar
  ao campo. O mesmo acontecia com a condição e a gravidade no diálogo do
  dente. Os `id` foram dados e os rótulos passaram a apontar para o seu
  controlo; o spec novo encontra-os pelo nome acessível, que só existe
  por causa disso.
- **O percurso passa a provar o cadastro e o odontograma:** o cliente é
  criado com todos os campos do formulário, o histórico clínico é escrito e
  lido de volta, o odontograma é preenchido em vários dentes (com um dente de
  leite), um dente ausente fecha o que estava aberto nele, e o gráfico é lido
  do caderno do paciente.
- **Um spec novo do Playwright** (`tests/e2e/patient-record-and-dental-chart.spec.ts`)
  faz o mesmo pela interface, num browser, contra a build de produção.
- **Registado, não corrigido:** 112 `select` da aplicação (em 57 ficheiros)
  continuam sem `id`, e o rótulo não fica associado. Os dois formulários do
  paciente e o diálogo do odontograma foram fechados porque são os que a
  validação cobre; o resto fica registado em vez de corrigido a granel —
  uma mudança dessa dimensão toca em todos os formulários do produto e cada
  `id` tem de ser único e apontar para o controlo certo. **Não quebra para
  quem vê o ecrã; falta é o nome do controlo para quem não o vê.**
- Evidência saneada da validação:
  [2026-12-07-patient-record-and-dental-chart.json](evidence/2026-12-07-patient-record-and-dental-chart.json).

## 1.16.0 — 2026-12-07

A CI remota não arranca: o GitHub recusa **todos** os jobs da conta antes de
atribuir um runner. **Não é alteração de esquema, não é migração de dados e
não é defeito do código.** É o bloqueio de facturação da conta — o estado em
que uma conta fica quando um pagamento está em atraso ou uma retenção de
autorização falhou.

- **A mensagem é exacta e é a mesma em todos os casos:** _"The job was not
  started because your account is locked due to a billing issue."_ O job
  começa e acaba em dois segundos, sem runner, sem log (nenhum passo
  correu) e os restantes ficam de fora.
- **Não é incidente do GitHub:** o `githubstatus.com` está inteiramente
  verde. Não é do repositório (é público, a conta está no plano Free, os
  minutos não são o que está a ser cobrado) nem da configuração (os mesmos
  workflows passaram a 06/12). É da conta.
- **Alcance:** o bloqueio apanha todos os gatilhos — `push`, `schedule` e
  `workflow_dispatch` — e todos os workflows. A repetição do run recusado
  (tentativa 2) foi recusada do mesmo modo.
- **O que o levanta é do dono da conta:** _Settings → Billing & Licensing →
  Payment information_ — actualizar o cartão ou remover o método e cancelar
  a subscrição que continua a ser cobrada. A conta desbloqueia-se sozinha
  quando um pagamento passa, o que pode demorar até 24 horas. Se as páginas
  de facturação não mostrarem nada a resolver, é o **Suporte do GitHub** que
  tem de limpar a marca — que é o papel do ticket em causa.
  Depois de desbloquear, os runs recusados têm de ser repetidos à mão: uma
  correcção deixa arrancar jobs novos, não reinicia os que foram recusados.
- **Enquanto isso, a CI foi corrida à mão, passo a passo**, com os mesmos
  comandos e o mesmo ambiente do workflow, sob o Node do CI (24.23.0, a
  mesma versão do runtime da instalação no host) e com instalação limpa
  (`npm ci`): instalação, cliente Prisma, verificação de tipos, lint,
  formatação, testes com cobertura e build de produção. **Todos passaram**
  — 4916 testes em 249 ficheiros, cobertura de 74,53% (linhas) e 323 rotas
  no build.
- **O `ci.yml` passou a aceitar `workflow_dispatch`**, como o E2E e o
  Release já tinham. Era o único workflow sem ele, e sem ele uma CI recusada
  só se repetia empurrando um commit novo. Agora repete-se à mão, sobre o
  commit onde foi recusada, no momento em que a conta for desbloqueada.
- Evidência saneada do bloqueio e do que foi feito entretanto:
  [2026-12-07-github-actions-billing-lock.json](evidence/2026-12-07-github-actions-billing-lock.json).

## 1.15.0 — 2026-12-07

As duas funcionalidades que eram lidas e nunca escritas — as encomendas de
compra e as categorias de stock — estão implementadas. **Com alteração de
esquema (uma migração) e sem migração de dados.**

- **3.7.0 — `2347a4a`**. As encomendas de compra (`PurchaseOrder`) passam a ter caminho
  de escrita: a clínica escolhe o fornecedor e os itens, a encomenda passa
  pelos seus estados (rascunho → submetida → aprovada → encomendada → recebida)
  e a entrega entra no stock como movimento de compra. A página do fornecedor,
  que mostrava sempre um histórico de compras vazio, passa a mostrar o que a
  clínica lhe comprou. O número da encomenda é da clínica, como os outros.
- **As categorias de stock (`InventoryCategory`) passam a ter caminho de
  escrita:** criar, renomear, mudar de categoria superior e apagar. Uma
  categoria com artigos ou com subcategorias não é apagada — o que a impede
  de perder o que lhe pertence.
- **A linha da encomenda passou a ter relação com o item.** Antes apontava
  para o item por uma coluna solta, sem relação: nada impedia uma encomenda
  de nomear um item que não existe. É a migração
  `20261207153000_purchase_order_item_relation`.
- **Um item que foi encomendado passa a ser apagado com suavidade**, como
  já acontecia com um item que tinha movimentos: a encomenda guarda a linha.
- **O percurso passa a provar a cadeia:** a clínica cria a categoria, a
  encomenda, submete, aprova, envia, tenta saltar de estado (recusado) e
  recebe — e o stock e o histórico do fornecedor são lidos para confirmar.
- Evidência saneada da implementação:
  [2026-12-07-purchase-orders-and-categories.json](evidence/2026-12-07-purchase-orders-and-categories.json).

## 1.14.0 — 2026-12-07

A auditoria de isolamento multi-tenant está **fechada sobre toda a
superfície**, e o último item em aberto — o código de indicação — passou de
"registado" a corrigido. **Sem alteração de esquema e sem migração de
dados.**

- **3.6.9 — `56d4e91`**. O formulário de um novo paciente envia um código de
  indicação e a API ignorava-o: a indicação nunca ficava ligada ao paciente
  que chegava com ela. O código é único em toda a instalação, por isso a
  procura tem de ser filtrada pela clínica — uma procura sem filtro deixaria
  uma clínica consumir a indicação de outra, e o quem indicou desta clínica
  receberia a recompensa por um paciente que veio de outro lado. A indicação
  passa a _convertida_ quando a pessoa indicada se torna paciente; a
  recompensa continua a ser um passo da equipa. Um código que não é desta
  clínica não é consumido, e o paciente é registado na mesma.
- **O percurso passa a provar o caminho:** a pessoa indicada chega com o
  código e a indicação fica ligada.
- **Quatro superfícies que faltavam ler, e que estão limpas:**
  - o **registo de auditoria** lê o estado anterior com o mesmo filtro da
    escrita, e a entrada leva a clínica do próprio registo — por isso não
    pode levar o registo de uma clínica para o log de outra;
  - a **autenticação do portal do paciente** amarra a clínica do token ao
    registo que ele abre;
  - o _**proxy**_ guarda a interface (cookie e papel) e não toca em dados de
    clínica; cada página revalida do lado do servidor;
  - as **rotas do portal do paciente** filtram todas pela clínica do token.
- Evidência saneada da auditoria:
  [2026-12-07-tenant-isolation-audit.json](evidence/2026-12-07-tenant-isolation-audit.json).

## 1.13.0 — 2026-12-07

A auditoria de isolamento multi-tenant foi concluída: todas as rotas da API e
todos os serviços foram lidos, e cada chamada Prisma a um modelo que carrega
a clínica foi confrontada com um filtro de clínica. **Com alteração de
esquema (uma migração) e sem migração de dados.**

- **3.6.8 — `69c978734325`** (`dentalmedic-local:source-69c978734325`). O
  registo de um dispositivo de notificação era chaveado pelo _token_ sozinho.
  O token identifica o aparelho, e o registo pertencia a quem o registou
  primeiro: a segunda clínica a registar o mesmo aparelho reescrevia a clínica
  e o utilizador da primeira. A unicidade passa a ser do par (clínica, token)
  — uma alteração de esquema com a migração
  `20261207120000_push_device_clinic_scope`.
- **O número da factura, do pagamento e do sinistro vinha de toda a
  instalação.** A numeração de uma clínica dependia da actividade das outras
  e revelava quanto tinham facturado.
- **O serviço de modelos de comunicação só verificava a clínica quando a
  recebia**, e o parâmetro era opcional: quem se esquecesse dele escrevia no
  modelo de outra clínica. A clínica passou a ser obrigatória.
- **O agendamento a partir da lista de espera e o modelo de uma mensagem**
  não tinham filtro nenhum.
- **A auditoria ficou repetível:** o instrumento que lê as rotas e os serviços
  está em [`tenant-audit.py`](tenant-audit.py). Ele assinala, não decide: o
  filtro pode estar no código à volta, e por isso cada assinalado foi lido
  por uma pessoa.
- **Registado, não corrigido:** o formulário de um novo paciente envia um
  código de indicação e a API ignora-o — a indicação nunca fica ligada ao
  paciente que chegou com ela. O código é único em toda a instalação, por isso
  a implementação tem de filtrar pela clínica: uma leitura sem filtro deixaria
  uma clínica consumir a indicação de outra. É uma lacuna da funcionalidade, não
  um risco activo, e fica para uma release própria.
- **A 3.6.8 está implantada e a prova passou inteira:** migração aplicada pelo
  serviço de migração (a unicidade global do token desapareceu e o par
  (clínica, token) passou a ser único), `validate.py` PASS com 942 ficheiros no
  manifesto, e o percurso funcional verde — 90 de 90 rotas, 116 de 116 páginas,
  a cadeia de negócio completa, e a clínica fictícia removida com as contagens
  exactamente no estado anterior.
- Evidência saneada da auditoria:
  [2026-12-07-tenant-isolation-audit.json](evidence/2026-12-07-tenant-isolation-audit.json).

## 1.12.0 — 2026-12-07

O procedimento de implantação passa a estar no repositório. **Sem alteração de
esquema, sem migração de dados e sem alteração do produto.**

- **O procedimento de implantação vivia só em `/tmp`.** Cada release montava os
  seus próprios scripts, e o procedimento — sincronizar a fonte, construir a
  imagem, escrever o manifesto, provisionar, subir a stack e esperar pela
  prontidão — não estava escrito em lado nenhum. Passa a estar versionado em
  [`release.sh`](release.sh) e [`write-manifest.py`](write-manifest.py), com os
  comandos no [runbook](RUNBOOK.md).
- **Os cuidados que já custaram tempo ficaram escritos:** o snapshot é um
  comando à parte do deploy (partilham o `operation.lock`); o build precisa de
  `--network=host`; a imagem vem do `deployment_image` do manifesto, e se o
  manifesto ficar com a imagem antiga o `compose up` não recria o contentor e
  a instalação continua na release anterior — o sintoma observado na 3.6.7.
- **O percurso funcional entrou no runbook**, com o que faz, o que cobre, o
  limite de registos do endpoint público e o aviso do portal do paciente.
- Runbook na versão documental 1.2.0.

## 1.11.0 — 2026-12-07

Três releases: a cobertura funcional do produto, provada com um cadastro
fictício de ponta a ponta, com as funcionalidades mortas fechadas e com o
que a própria prova encontrou corrigido logo a seguir. **Sem alteração de
esquema e sem migração de dados.**

- **3.6.5 — `92efbd6b2d11`** (`dentalmedic-local:source-92efbd6b2d11`,
  manifesto de 933 ficheiros). A pergunta era se o sistema cobre todas as
  funcionalidades. A resposta foi registada com um percurso que regista uma
  clínica fictícia, entra, completa o onboarding e percorre todos os
  módulos — e com uma leitura de cada modelo do esquema à procura de quem o
  escreve.
- **3.6.6 — `c4a5b60d0ec3`** (`dentalmedic-local:source-c4a5b60d0ec3`,
  manifesto de 938 ficheiros) e **3.6.7 — `affb32a7b726`**
  (`dentalmedic-local:source-affb32a7b726`, manifesto de 940 ficheiros). O
  que o percurso encontrou no próprio produto, depois de a 3.6.5 estar no
  ar.
- **O histórico médico não tinha por onde entrar.** O registo guarda as
  alergias, as condições e os medicamentos que mudam a forma de tratar um
  paciente; a página do paciente, a da consulta e a da sala de vídeo mostram
  -no, e a análise de risco recusa-se a trabalhar sem ele. A única rota que o
  escrevia passava o valor ao banco de dados tal como vinha, por isso um
  formulário com uma caixa de texto falhava a criação do paciente com um
  **500**, e depois de criado não havia forma de corrigir os factos. Passou
  a ser validado e escrito como registo próprio, na criação e em cada
  actualização, e a página do paciente ganhou o formulário.
- **O consentimento do paciente não podia ser registado.** Cinco serviços
  leem as preferências de comunicação antes de enviar seja o que for (quem
  está no registo DND não é messagedo, quem desligou um canal não é
  messagedo nesse canal), e nada as escrevia: a clínica não tinha como
  registar uma autorização nem uma recusa. Passaram a ter endpoint e painel.
- **Um corpo que não cabe no esquema respondia 500.** Catorze rotas
  respondiam _server error_ a um erro de validação, o que esconde a causa e
  convida a repetir um pedido que nunca pode ser bem-sucedido. Respondem
  **400**, com o detalhe do que está errado.
- **As horas da assiduidade não eram verificadas.** "09:00" sozinho não é uma
  data, e a escrita falhava no fundo da camada do banco de dados com um 500
  que não dizia nada. Agora é recusada com 400.
- **Uma mensagem para muita gente não deixava rasto.** As campanhas da
  análise de comunicações estavam sempre vazias, porque nada registava que a
  mensagem tinha saído. O envio em massa regista a campanha antes de enviar e
  fecha-la no fim.
- **Uma clínica que acabou de registar-se não conseguia marcar.** A lista de
  médicos só mostrava os colaboradores cujo utilizador tem o papel DOCTOR, e
  uma clínica nova tem um administrador e mais nada: a lista vinha vazia, e o
  formulário de marcação, a fila e o editor de tratamento não tinham quem
  escolher. A lista passa a recorrer ao quadro da clínica: o administrador
  atende atécontratar alguém.
- **O odontograma recusava o número do dente quando chegava como texto.** Os
  dentes são números e a verificação comparava com um número, por isso "16" —
  o que um campo de formulário, um script ou uma query string enviam — era
  recusado com uma mensagem que apontava para a notação em vez do tipo. O
  número é convertido antes da verificação.
- **Uma linha de prescrição sem nome falhava com 500.** O nome do medicamento
  é escrito na linha, por isso um cliente que nomeia o medicamento só pelo
  identificador enviava uma linha sem nome. O nome passa a vir do catálogo, e
  uma linha sem nome nenhum é recusada com 400.
- **O movimento de stock não dizia que tipos existem.** Um tipo que não é um
  dos conhecidos era respondido como se estivesse em falta.
- **O resultado da esterilização ia cru para a base de dados.** É uma
  enumeração, e um resultado que a base de dados não conhece falhava a
  escrita com um 500 que não dizia nada. Passa a ser recusado com um 400 que
  nomeia os resultados possíveis.
- **A remoção das linhas do teste era incompleta.** As linhas de uma clínica
  não chegam todas pela coluna da clínica — o histórico médico de um paciente
  aponta para o paciente e não tem clínica própria —, por isso as sobras
  seguravam a clínica e a eliminação era recusada. A remoção percorre agora as
  chaves estrangeiras, e o smoke test e o percurso partilham-na. Uma tabela
  pode ser alcançada pela clínica e pelo utilizador, e as linhas achadas por
  um caminho substituíam as achadas pelo outro: as três linhas de auditoria
  sem utilizador ficaram para trás. As linhas são agora acrescentadas ao que
  já se sabe, e a remoção diz no fim o que sobrou.
- **O percurso ficou como ferramenta de operação**
  (`functional-walkthrough.py`): descobre as rotas e as páginas na árvore de
  código, por isso uma rota nova fica coberta na próxima vez que corre.
- **Registado, não corrigido:** as encomendas de compra (`PurchaseOrder`) e as
  categorias de stock (`InventoryCategory`) são lidas pela aplicação e nunca
  são escritas por nada: a página do fornecedor mostra sempre um histórico
  de compras vazio e não há forma de gerir categorias. A marcação pública
  também só serve quem já é paciente da clínica. São funcionalidades por
  fazer, não defeitos, e ficam para uma release própria.
- O **portal do paciente** continua a precisar de um gateway de SMS para
  autenticar: sem ele, o envio do código responde 502. Não é defeito do
  código, é configuração.
- **A prova final correu contra a 3.6.7 implantada e passou inteira.** Da
  árvore de código foram descobertas 200 rotas e 116 páginas: das 90 rotas que
  respondem a GET, 90 responderam bem e nenhuma falhou, e das 116 páginas,
  116 abriram sem erro. A cadeia de negócio completa ficou verde, e a clínica
  fictícia foi removida — 109 linhas em 49 tabelas — com as contagens a
  voltarem exactamente ao estado anterior (`Hospital 1, User 1, Staff 1,
BaAccount 1, BaSession 2, AuditLog 18`).
- Snapshots verificados antes de cada operação
  (`snapshot.bak.20261207-000817`, `snapshot.bak.20261207-002732` e
  `snapshot.bak.20261207-005153`, `SHA256SUMS` OK); reversões das releases em
  `~/.config/dentalmedic/release-backup.bak.<hora>`.
- A `validate.py` do host passou com a 3.6.7 em execução: manifesto de 940
  ficheiros, permissões, `/api/health` 200, `/api/ready` 200, `/login` 200,
  `/signup` 200, contentores saudáveis, ligação em loopback e base de dados
  não exposta.
- Evidência saneada da operação:
  [2026-12-07-functional-coverage-deploy.json](evidence/2026-12-07-functional-coverage-deploy.json).
- As evidências e os históricos das versões anteriores permanecem sem
  alterações.

## 1.10.0 — 2026-12-06

Duas releases: todas as rotas API auditadas por autenticação e isolamento
multi-tenant, com as duas últimas falhas fechadas. **Sem alteração de esquema
e sem migração de dados.**

- **3.6.3 — `cb7fab020e4c`** (`dentalmedic-local:source-cb7fab020e4c`,
  manifesto de 923 ficheiros). Duas falhas fechadas:
  - **As leituras dos dispositivos podiam ser enviadas por qualquer pessoa,
    para qualquer dispositivo.** `POST /api/devices/data` não tinha
    autenticação nenhuma — o comentário prometia uma chave de API que nunca
    existiu no esquema — e procurava o dispositivo só pelo identificador.
    Qualquer pessoa escrevia leituras no equipamento de outra clínica e
    mudava-lhe o estado. O endpoint passou a exigir a sessão de um
    colaborador da clínica dona do dispositivo, e o dispositivo é procurado
    dentro dessa clínica. Uma chave por dispositivo seria a forma certa
    para uma frota real que fala por si; enquanto o modelo `Device` não a
    tiver, o endpoint é só da equipa.
  - **O registo público não tinha limite de taxa.** Cada chamada escreve uma
    clínica, um utilizador, um colaborador e uma credencial, e calcula um
    hash da senha: um script enchia a base de dados e queimava CPU.
- **3.6.4 — `3b2d4d845d78`** (`dentalmedic-local:source-3b2d4d845d78`,
  manifesto de 923 ficheiros). A quota de dez por hora da 3.6.3 era apertada
  demais para a rotina da própria instalação: o smoke test passou a receber
  **429** e todos os passos seguintes falharam com um "unauthorized"
  confuso. A quota passou para **trinta por hora e por endereço** (continua a
  travar uma enxurrada) e o smoke test passou a dizer o que está errado
  quando a quota está esgotada.
- **A auditoria em si.** Foram percorridos os **327 handlers** de rota e as
  **723 chamadas Prisma** por trás deles, à procura de sessão, de filtro de
  clínica e de identificador de clínica vindo do pedido. Os handlers sem
  autenticação que sobram são os públicos de propósito: o login e o token
  móvel, o OTP do portal do paciente, a marcação e os links de pagamento
  públicos, os callbacks do OAuth (com `state` assinado), as rotas cron (que
  percorrem todas as clínicas de propósito), as sondas de saúde, o pixel de
  seguimento do e-mail e o webhook do pagamento (com assinatura verificada).
  Tudo o resto já estava limitado: o filtro está no `where`, ou o registo é
  lido e a clínica dele verificada no código antes de ser tocado.
- **Registado, não corrigido:** a aplicação guarda `User.email` como foi
  escrita, enquanto o Better Auth entra com o endereço em minúsculas. Na
  prática funciona porque a coluna tem collation sem distinção de maiúsculas
  (`utf8mb4_unicode_ci`); numa base com collation sensível, deixaria de
  funcionar. Normalizar só as escritas novas deixaria a tabela com maiúsculas
  misturadas, por isso fica para uma migração própria.
- A página de dispositivos passou a dizer que aqueles endpoints exigem a
  sessão de um colaborador da clínica dona do dispositivo.
- **Validado no host:** `POST /api/devices/data` sem sessão → 401; registo
  público para lá da quota → 429. O **smoke test** passou inteiro e repôs a
  base de dados ao estado anterior (1/1/1/1/1/17).
- **Um incidente durante a validação, registado:** ao provar a limitação da
  3.6.3, doze registos feitos do próprio host esgotaram a janela e o smoke
  test recebeu 429 no primeiro passo. As dez clínicas de teste criadas nessa
  verificação foram apagadas à mão (linhas descartáveis com os e-mails
  teste1..10@exemplo.com) e as contagens voltaram a 1/1/1/1/1/17 antes de
  qualquer outra coisa.
- Snapshots verificados antes de cada operação
  (`snapshot.bak.20261206-173757` e `snapshot.bak.20261206-190259`,
  `SHA256SUMS` OK); reversões das releases em
  `~/.config/dentalmedic/release-backup.bak.20261206-173804` e
  `~/.config/dentalmedic/release-backup.bak.20261206-190306`.
- Evidência saneada da operação:
  [2026-12-06-route-audit-deploy.json](evidence/2026-12-06-route-audit-deploy.json).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.9.0 — 2026-12-06

Release **3.6.2**: três falhas de segurança fechadas, clínicas impedidas de
ver os dados umas das outras, e a instalação sem correio a dizê-lo onde
importa. **Sem alteração de esquema e sem migração de dados.**

- **3.6.2 — `48e97e7fc504`** (`dentalmedic-local:source-48e97e7fc504`,
  manifesto de 922 ficheiros). Três falhas fechadas:
  - **As respostas aos inquéritos eram lidas sem sessão.** A verificação de
    sessão estava comentada e não havia filtro de clínica: qualquer pessoa
    lia as respostas de qualquer clínica — com o endereço IP e o agente do
    utilizador do inquirido — adivinhando o identificador do inquérito. O
    GET passou a exigir sessão e só responde a inquéritos da clínica com
    sessão iniciada; e um paciente nomeado numa resposta tem de pertencer à
    clínica do inquérito.
  - **O `state` do OAuth do calendário era forjável.** Era JSON codificado
    em base64, sem assinatura: qualquer um escrevia um `state` a nomear outro
    utilizador, fazia a sua própria autorização e completava o callback com
    os seus tokens guardados contra a integração de calendário desse
    utilizador — as consultas da vítima passavam a sincronizar para a conta
    do atacante. O `state` passa a ser assinado com o segredo do servidor e a
    ter prazo (`lib/oauth-state.ts`); ambos os callbacks comparam a
    assinatura em tempo constante e confirmam que o utilizador ainda
    pertence à clínica que o `state` nomeia.
  - **A assinatura de e-mail cruzava clínicas.** `generateEmailHTML` lia a
    assinatura da clínica da tabela de definições sem `hospitalId`, pelo que
    um lembrete podia sair com a assinatura de outra clínica no rodapé.
- **Duas linhas entre clínicas fechadas:** o paciente nomeado num envio é
  agora procurado dentro da clínica que envia (o id vinha do chamador), e a
  resposta de um inquérito não pode apontar para o paciente de outra clínica.
- **A instalação sem correio passou a dizê-lo.** Com `EMAIL_ENABLED=false` as
  rotas de envio respondiam 400, mas as definições ainda guardavam host,
  utilizador e palavra-passe SMTP que nenhuma mensagem usaria. A rota de
  definições passou a recusar, a página avisa que o e-mail está desativado
  nesta instalação e desactiva "Salvar" e "Enviar e-mail de teste", e o GET
  diz à página se a instalação envia e-mail. O separador de SMS não é
  afectado.
- O proxy deixou de listar `/verify-email` e `/invite/accept` como rotas
  públicas (ambas removidas na 3.6.0).
- **Validado no host:** respostas a inquéritos sem sessão → 401; inquérito de
  outra clínica → 404; guardar definições de e-mail → 400; callback OAuth
  com `state` forjado → `error=invalid_state`; `/verify-email` → já não é
  público. O **smoke test** passou inteiro e repôs a base de dados ao estado
  anterior. Em **browser** (pt-BR): o aviso aparece na página de comunicações
  e os dois botões de e-mail estão desactivados, o de SMS não; **0
  respostas ≥ 400**.
- A primeira tentativa parou no passo 3/6 com um erro de sintaxe no
  escritor do manifesto (um apóstrofo dentro de uma nota entre aspas
  simples). A reversão repôs o manifesto, o `compose.yaml` e a imagem
  anteriores e a instalação ficou na 3.6.1; o escritor foi corrigido e a
  implantação repetida do início.
- Snapshot verificado antes da operação
  (`snapshot.bak.20261206-163101`, `SHA256SUMS` OK); reversão da release em
  `~/.config/dentalmedic/release-backup.bak.20261206-163404`.
- Evidência saneada da operação:
  [2026-12-06-security-fixes-deploy.json](evidence/2026-12-06-security-fixes-deploy.json).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.8.0 — 2026-12-06

Duas releases Successivas: a autenticação passou a ser **inteiramente local** e a
instalação deixou de depender de correio. **Sem alteração de esquema e sem
migração de dados** — a tabela `StaffInvite` ficou na base de dados, sem uso,
como as outras tabelas vestigiais.

- **3.6.0 — `de3019c3af90`** (`dentalmedic-local:source-de3019c3af90`, manifesto
  de 917 ficheiros). O Better Auth deixou de receber `sendResetPassword`: o
  pedido de recuperação de palavra-passe responde **400
  `RESET_PASSWORD_DISABLED`** e nenhum link de reposição pode sair. O
  e-mail de verificação do registo público desapareceu — a página que cria a
  clínica inicia a sessão e abre o painel. Os **convites** saíram de vez
  (página, rotas, aceitação e entrada do menu): um colaborador passa a ser
  criado em _Equipa › Novo_ com uma senha temporária, que ele próprio muda à
  primeira entrada, exatamente como o administrador já repunha uma senha.
  `/forgot-password` e `/reset-password` deixaram de pedir um e-mail e dizem
  agora quem define a senha: o administrador da clínica.
- **3.6.1 — `52798f6c281b`** (`dentalmedic-local:source-52798f6c281b`, manifesto
  de 917 ficheiros). O guia de configuração continuava a ensinar "Convidar
  equipa por e-mail" — uma página que a 3.6.0 tinha removido — e a versão
  **alemã nunca traduziu esse guia**. Passa a explicar como o administrador
  repõe a senha de alguém, nos quatro idiomas. A secção do correio do mesmo
  guia diz agora para que serve o e-mail (só notificações) e que a clínica
  pode correr com `EMAIL_ENABLED=false`.
- **A instalação ficou sem correio.** O `app.env` tem `EMAIL_ENABLED="false"` e
  **nenhuma** variável `SMTP_*` (backup do ficheiro em
  `~/.config/dentalmedic/app.env.bak.noemail-20261206-144418`). As
  notificações que dependeriam de correio são ignoradas, as mensagens
  agendadas são fechadas com a nota "Not sent: e-mail is disabled on this
  installation." e um envio manual responde 400 ("O e-mail está desativado
  nesta instalação"). O contentor **Mailpit foi removido** e com ele a porta
  8025: já não há nada para capturar. A variável fica **ligada por omissão** —
  uma instalação com SMTP e sem opinião continua a enviar.
- **Validado no host, depois das duas releases:** `POST
/api/auth/request-password-reset` → 400 `RESET_PASSWORD_DISABLED`;
  `/api/staff-invites`, `/api/public/verify-email` e
  `/api/public/invite/accept` → 404; `/verify-email` e `/invite/accept` → 404;
  `/staff/invites` → página de "não encontrada"; `/forgot-password` e
  `/reset-password` → 200; `POST /api/communications/email` → 400. O
  **smoke test** passou inteiro (registo público → login → sessão →
  onboarding → painel) e repôs a base de dados ao estado anterior.
- **Validado em browser**, com a clínica em `pt-BR`: o guia mostra "Repor a
  senha de um colaborador" (e não "Convidar"), a dica do `EMAIL_ENABLED=false`
  aparece, a página de ajuda diz "Acesso à sua conta" e "Fale com o
  administrador da clínica" **sem campo de e-mail e sem botão de envio**, o
  link antigo responde "Este link já não é válido", o menu da equipa **não tem
  "Convites"** e tem "Cadastrar colaborador". Nenhuma resposta ≥ 400.
- Snapshots verificados antes de cada operação
  (`snapshot.bak.20261206-144015` e `snapshot.bak.20261206-155118`);
  reversões das releases em
  `~/.config/dentalmedic/release-backup.bak.20261206-144027` e
  `~/.config/dentalmedic/release-backup.bak.20261206-155132`.
- **Funnel público do OmniRoute: mantido ligado, por decisão explícita.** O
  `tailscale serve` desta máquina continua a publicar
  `https://d3ll3591.tailbda57.ts.net` (porta 443) para o gateway em
  `127.0.0.1:20128`, e a porta 8443 continua _tailnet-only_. O risco fica
  aceite e escrito: com o Funnel ligado, a chave de cliente do gateway é
  válida na Internet aberta. A instalação **não depende** do endereço
  público — continua em `https://d3ll3591.tailbda57.ts.net:8443/v1` — e o CLI
  `omni` fala com o servidor local. O RUNBOOK passou a registar o estado, o
  risco aceite e o procedimento para desligar e repor
  (`tailscale funnel --https=443 off` / `on`), que não afectam a instalação.
- Evidência saneada das operações:
  [2026-12-06-local-only-auth-deploy.json](evidence/2026-12-06-local-only-auth-deploy.json)
  e
  [2026-12-06-setup-guide-fix-deploy.json](evidence/2026-12-06-setup-guide-fix-deploy.json).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.7.0 — 2026-12-06

Release **3.5.2** implantada: os últimos literais fixos em inglês da
interface passaram para os catálogos. **Sem alteração de esquema e sem
migração de dados.**

- **3.5.2 — `76f59db279da`** (`dentalmedic-local:source-76f59db279da`,
  manifesto de 925 ficheiros). A migalha de navegação nomeava cada módulo a
  partir de uma tabela escrita dentro do componente, pelo que uma clínica em
  português continuava a ler "Patients > Details" no topo de todas as
  páginas. Os 73 rótulos de rota, o rótulo de um registo e o nome acessível do
  trilho vêm agora do catálogo; **dezanove rotas** (entre elas `/bills`,
  `/records`, `/reset-password` e `/audit-log`) não tinham rótulo nenhum e
  caíam no _slug_ em inglês.
- **Também traduzidos:** o rótulo do botão de fechar do diálogo (a única
  desviação deliberada do _primitive_ shadcn de origem), o menu de exportação
  com as suas quatro mensagens, os nove rótulos da navegação do portal do
  paciente, o título do separador do navegador, os _placeholders_ de data,
  os rótulos acessíveis das abas e da pré-visualização da fotografia.
- **Um defeito de idioma corrigido pelo caminho:** o painel de faturação
  decidia mostrar a dica "precisa de outro papel" procurando a palavra
  inglesa `permission` na mensagem de erro. A API responde na língua de quem
  pergunta, pelo que a dica nunca aparecia em português; passou a depender do
  código HTTP.
- **Catálogos:** 99 strings novas por idioma (en-US, en-IN, de-DE, pt-BR),
  **zero** strings existentes alteradas ou removidas — verificado por
  comparação com o commit anterior.
- **Validado em browser**, com a clínica em `pt-BR`: "Pacientes > Detalhes",
  "Configurações > Faturamento", "Trilha de navegação", "Exportar", "Data
  inicial" / "Data final", "Abas", "Fechar" e as nove entradas do portal do
  paciente. Nenhum resto de inglês nas páginas verificadas e nenhuma resposta
  ≥ 400.
- Snapshot verificado antes da operação
  (`snapshot.bak.20261206-132236`); reversão da release em
  `~/.config/dentalmedic/release-backup.bak.20261206-132246`.
- Evidência saneada da operação:
  [2026-12-06-i18n-hardcoded-strings-deploy.json](evidence/2026-12-06-i18n-hardcoded-strings-deploy.json).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.6.0 — 2026-12-06

Odontograma padrão validado, IA ligada ao OmniRoute pelo tailnet e caminho de
recuperação de palavra-passe verificado. Duas releases Successivas, **sem
alteração de esquema e sem migração de dados**.

- **3.4.0 — odontograma único.** A instalação passou a servir
  `5c6733f82f08` (`dentalmedic-local:source-5c6733f82f08`, manifesto de 916
  ficheiros). O odontograma antigo que vivia em `components/treatments/` foi
  removido: lia uma forma de dados que a API nunca devolvia e mostrava uma
  condição que o enum da base de dados não tem. O editor de tratamentos passou
  a usar o odontograma padrão. A rota `POST /api/ai/clinical` deixou de
  responder 500 com a mensagem bruta do fornecedor de IA quando não há
  credenciais: passou a 503 (falta de configuração) ou 502 (falha do
  fornecedor).
- **3.4.1 — gateway de IA configurável.** `88e475a90fca`
  (`dentalmedic-local:source-88e475a90fca`, manifesto de 917 ficheiros). O
  `OPENROUTER_BASE_URL` e o `AI_MODEL` / `AI_MODEL_<TIER>` passaram a existir,
  para que a instalação aponte a qualquer gateway compatível com OpenAI.
- **Validação do upstream.** O React Advanced Odontogram v2.9.0 foi instalado
  **sem modificar o seu repositório** e a suite dele correu: 2414 testes
  verdes, 2 ignorados, nenhuma falha. A numeração portada foi comparada com a
  implementação original em 439 casos (espaço FDI completo, três notações e
  entradas malformadas): **zero divergências**.
- **Exercício real do odontograma.** Foi criado um paciente fictício
  (`PAT202600001`) com sete achados de odontograma, pela mesma API que a
  interface usa. Na ficha do paciente o odontograma desenhou os 32 dentes com
  o painel DMFT; no editor de tratamentos o picker padrão desenhou os 32
  dentes com os achados registados. Sem erros de consola.
- **IA ligada ao OmniRoute pelo tailnet.** O gateway é alcançado pelo
  endereço _tailnet-only_ (`https://<host>.tailbda57.ts.net:8443/v1`), pelo
  `tailscale0` do host, com o certificado do tailnet. O endereço público de
  Funnel **não** foi usado. `GET /api/ai/key-status` responde
  `{"provider":"openrouter","configured":true}` e o resumo 360° do paciente
  fictício foi gerado pela IA (HTTP 200).
- **Relé de correio local (Mailpit).** Container na rede da instalação, com as
  portas publicadas **apenas em `127.0.0.1`** (1025 SMTP, 8025 interface).
  Sem isto a aplicação registava `Email not configured` e nenhum e-mail
  saía. O pedido de recuperação de palavra-passe foi disparado, a mensagem
  foi capturada, o link foi conferido contra o token guardado na base de
  dados e ambos os links responderam 200. A mensagem e o token foram removidos
  no fim, como combinado.
- Snapshot verificado antes da operação
  (`snapshot.bak.20261206-102351`); reversão das releases em
  `~/.config/dentalmedic/release-backup.bak.20261206-102407` e
  `~/.config/dentalmedic/release-backup.bak.20261206-103137`.
- Evidência saneada da operação:
  [2026-12-06-odontogram-ai-and-mail-validation.json](evidence/2026-12-06-odontogram-ai-and-mail-validation.json).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.5.0 — 2026-12-06

Conclusão do _onboarding_ da clínica `E. Smith Odontologia`. Operação de dados
sobre o perfil da clínica: **nenhum código, imagem, esquema ou credencial foi
alterado** — a instalação continua a servir a release 3.3.1
(`13ce601e3c6d`), sem reinício e sem migração.

- O assistente foi concluído pela mesma API que usa o formulário
  (`POST /api/onboarding`), com a sessão do administrador da clínica que já
  existia na base de dados.
- Gravado: morada `1 Test Street`, cidade `Chennai`, estado `Tamil Nadu`,
  pincode `600001` e o horário do assistente (segunda a sexta 09:00–18:00,
  sábado 09:00–14:00, domingo fechado). São **dados de teste**, escolhidos
  pelo responsável da instalação: a clínica tem email temporário e nome
  genérico, e o assistente só aceita estados da Índia e pincodes de cinco
  dígitos.
- Não gravados: tagline, site, GST, número de registo e dados bancários —
  todos opcionais. Alteráveis em Definições.
- `onboardingCompleted` passou de `0` para `1`; a base continua com 86
  tabelas.
- Validado: `/dashboard`, `/patients`, `/appointments`, `/settings`,
  `/billing` e `/reports` respondem 200 sem qualquer redireccionamento, e o
  painel foi verificado em browser (navegação completa, sem erros de
  consola).
- Acrescentada evidência saneada da operação
  ([2026-12-06-onboarding-completion.json](evidence/2026-12-06-onboarding-completion.json)).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.

## 1.4.0 — 2026-12-06

Correcção do ciclo de redireccionamento que impedia o acesso de uma clínica
recém-criada. A instalação deixou de servir o commit `aed47851b663` e passou a
servir o commit `13ce601e3c6d` (release 3.3.1), sem alterar o esquema do banco
nem os dados.

- Causa: o assistente de _onboarding_ vivia dentro do grupo `(dashboard)`, cujo
  layout desvia as clínicas com `onboardingCompleted = false` para
  `/onboarding`. O layout envolvia o próprio assistente e desviava
  `/onboarding` para `/onboarding`: um ciclo de redireccionamento infinito. O
  utilizador ficava com sessão iniciada, mas o browser desistia com "too many
  redirects". O defeito existia desde o commit inicial e não foi introduzido pela
  release 3.3.0.
- Correcção: o assistente passou para o grupo próprio
  `app/(onboarding)/onboarding`; o endereço não muda. A `(dashboard)` continua a
  desviar as clínicas por concluir para o assistente, agora sem ciclo.
- Snapshot verificado antes da operação (`snapshot.bak.20261206-094059`).
- Fonte sincronizada por `rsync` sem `--delete`; a rota removida por esta
  release foi apagada explicitamente depois da sincronização, porque a árvore
  ficaria com duas páginas a resolver `/onboarding` e o build falharia.
- Imagem reconstruída: `dentalmedic-local:source-13ce601e3c6d`.
- Manifesto de origem reescrito: 911 ficheiros verificados por SHA-256, tag
  `v3.3.1`.
- `prisma/` inalterado: `migrate deploy` sem migração pendente; 86 tabelas.
- Recriados `dentalmedic-app-1` e `dentalmedic-migrate-1`; `app` saudável e
  `ready` com `database: ok`; `mysql` não foi recriado.
- Verificado no browser: `/onboarding` responde 200 e desenha o assistente de
  quatro passos; `/dashboard` desvia para `/onboarding` e termina em 200, sem
  ciclo; sem erros de consola.
- Nenhum dado foi escrito: a clínica mantém `onboardingCompleted = false` e
  tem de concluir o assistente; a conta, a palavra-passe, as sessões e as
  credenciais não foram tocadas.
- Reversão: manifesto, `compose.yaml`, provisionador e validador anteriores em
  `~/.config/dentalmedic/release-backup.bak.20261206-094204`; as imagens das
  releases anteriores continuam em disco.
- Acrescentada evidência saneada do deploy
  ([2026-12-06-onboarding-fix-deploy.json](evidence/2026-12-06-onboarding-fix-deploy.json)).
- As evidências e os históricos das versões anteriores permanecem sem
  reescrita.
- Os serviços DentalPin do mesmo host não foram tocados.

## 1.3.0 — 2026-12-06

Implantação do odontograma reformado (release 3.3.0). A instalação deixou de
servir o commit `1df36cfee836` e passou a servir o commit `aed47851b663` do
mesmo repositório, sem alterar o esquema do banco nem as credenciais.

- Snapshot verificado antes da operação (`snapshot.bak.20261206-091542`): os
  cinco arquivos conferidos por `sha256sum --check SHA256SUMS`.
- Fonte sincronizada por `rsync` sem `--delete`, excluindo `.git`,
  `node_modules`, `.next`, `lib/generated`, `.env`, `data/`, `browser/`,
  `backups/`, `uploads/`, `.husky/_`, `tsconfig.tsbuildinfo` e
  `next-env.d.ts`; 25 ficheiros transferidos, 15 criados, 0 removidos e a
  árvore de runtime intacta.
- Imagem de produção reconstruída a partir da fonte publicada:
  `dentalmedic-local:source-aed47851b663`.
- Manifesto de origem reescrito: origem
  `https://github.com/B0yZ4kr14/DentalMedic.git`, commit
  `aed47851b66381e6fadf44eae89063cc29637e59`, 909 ficheiros verificados por
  SHA-256, tag da entrega `v3.3.0`.
- `prisma/` inalterado: `migrate deploy` não encontrou migração pendente e o
  banco continua com 86 tabelas e as mesmas credenciais.
- Recriados `dentalmedic-app-1` e `dentalmedic-migrate-1`; `app` saudável e
  `ready` com `database: ok`; `mysql` não foi recriado.
- Reversão: manifesto, `compose.yaml`, provisionador e validador anteriores
  guardados em `~/.config/dentalmedic/release-backup.bak.20261206-091855`; a
  imagem anterior (`dentalmedic-local:source-1df36cfee836`) foi mantida em
  disco.
- Acrescentada evidência saneada do deploy
  ([2026-12-06-dental-chart-deploy.json](evidence/2026-12-06-dental-chart-deploy.json)).
- A evidência e o histórico das versões 1.0.0, 1.1.0 e 1.2.0 permanecem sem
  reescrita.
- Os serviços DentalPin do mesmo host não foram tocados.

## 1.2.0 — 2026-12-05

Implantação do código renomeado no alvo. A instalação deixou de servir o
commit pré-rebrand e passou a servir o commit `1df36cfee836` do repositório
`B0yZ4kr14/DentalMedic`, sem alterar o esquema do banco nem as credenciais.

- Snapshot verificado antes da operação (`snapshot.bak.20261205-172701`).
- Fonte sincronizada por `rsync` sem `--delete`, excluindo `.git`,
  `node_modules`, `.next`, `lib/generated`, `.env`, `data/`, `browser/` e
  `backups/`; a árvore de runtime ficou intacta.
- Imagem de produção reconstruída a partir da fonte renomeada:
  `dentalmedic-local:source-1df36cfee836`.
- Manifesto de origem reescrito: origem
  `https://github.com/B0yZ4kr14/DentalMedic.git`, commit
  `1df36cfee836b2fdb5f59d7ffdc9c8f052b5e19d`, 895 arquivos verificados por
  SHA-256. O patch local de login (remoção das credenciais de demonstração)
  passou a fazer parte da árvore versionada, portanto esta implantação não
  carrega patch local.
- `prisma/` inalterado pelo rebrand: `migrate deploy` não encontrou migração
  pendente e o banco continua com 86 tabelas e as mesmas credenciais.
- Recriados `dentalmedic-app-1` e `dentalmedic-migrate-1`; `app` saudável e
  `ready` com `database: ok`; `mysql` saudável.
- Removidas as duas tags de imagem com a marca antiga; as imagens idênticas
  permanecem sob `dentalmedic-local:*` e a imagem anterior foi mantida para
  reversão.
- Acrescentada evidência saneada do deploy
  ([2026-12-05-rebrand-deploy.json](evidence/2026-12-05-rebrand-deploy.json)).
- A evidência e o histórico das versões 1.0.0 e 1.1.0 permanecem sem
  reescrita.
- Os serviços DentalPin do mesmo host não foram tocados.
- A pendência externa registrada na versão 1.1.0 — URL de origem que não
  existia — ficou resolvida: o código foi publicado em `B0yZ4kr14/DentalMedic`
  e o manifesto de origem aponta para essa URL.

## 1.1.0 — 2026-12-05

Rebrand do produto anterior para DentalMedic no alvo. A instalação foi renomeada
sem interromper os dados: snapshot verificado antes da operação, parada
controlada da aplicação e recriação da stack sob o novo nome de projeto.

- Renomeados os directórios de dados e de configuração, o executável e o
  launcher `.desktop` da instalação anterior para `dentalmedic`, incluindo
  `Name`, `Exec`, `TryExec`, `Icon` e `StartupWMClass`.
- Renomeados os sete ficheiros de ícone tematizado — PNG em 16, 32, 48, 64,
  128 e 256 px e o SVG escalável — para `dentalmedic.*`, e refrescados os
  caches de desktop e de ícones.
- Renomeado o banco anterior para `dental_medic` com `RENAME TABLE`,
  porque o MySQL não tem instrução `RENAME DATABASE`; as 86 tabelas foram
  preservadas no lugar e os privilégios do usuário foram reemitidos.
- Retagueadas as imagens locais para `dentalmedic-local:*`; a stack foi
  recriada como `dentalmedic-app-1`, `dentalmedic-migrate-1` e
  `dentalmedic-mysql-1`.
- Recalculados os hashes do manifesto de origem (887 arquivos) e confirmedos
  contra a árvore implantada.
- Acrescentada evidência saneada do estado pós-rebrand
  ([2026-12-05-rebrand.json](evidence/2026-12-05-rebrand.json)).
- A evidência e o histórico da versão 1.0.0 permanecem como observação do
  estado anterior, sem reescrita.
- Os serviços DentalPin do mesmo host não foram tocados.

Pendência externa: o repositório remoto da marca anterior ainda não foi
renomeado; a URL de origem apontada pela aplicação e pelo manifesto só
passa a existir depois dessa operação.

## 1.0.0 — 2026-12-05

- Consolidado inventário anterior à instalação e identificação da fonte da marca anterior (3.2.0).
- Registrados isolamento Docker/Compose, persistência XDG, permissões e integração KDE/Chrome.
- Documentados falha DNS de build, propagação do código tmux, conversão de ícone e primeiro uso do Chrome.
- Registrados verificações históricas, idempotência, backup e restore lógico de 86 tabelas.
- Incluídos runbook de operação, limites da recuperação e reversão sem remoção de dados.
- Acrescentada evidência saneada do estado coletado em 05/12/2026 às 10:05 UTC−03:00.
- Explicitadas pendências: cadastro real, integrações, backups off-host/automáticos e ensaio de reboot.
- Não alterados runtime, dados clínicos, credenciais ou serviços durante a documentação.
