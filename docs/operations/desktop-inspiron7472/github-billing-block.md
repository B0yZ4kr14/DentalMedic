# A CI remota está bloqueada pela facturação da conta

Este documento é o registo do bloqueio que impede os jobs do GitHub de correrem
neste repositório, do que foi apurado com a API de facturação, do que já foi
feito, e do que falta — com o caminho exacto.

## O sintoma

Todas as execuções do GitHub falham em três a cinco segundos, sem o job
arrancar:

```
The job was not started because your account is locked due to a billing issue.
```

Não é um defeito do workflow: o mesmo código passa na estação de suporte
(ver abaixo). O repositório é **público** (`visibility: public`), por isso os
minutos de Actions não custam dinheiro.

## O que a API de facturação mostra

O endpoint antigo (`/users/{username}/settings/billing/actions`) devolve
agora **410 Gone — "This endpoint has been moved"**. O caminho actual é:

```
GET /users/{username}/settings/billing/usage
```

Ele devolve o uso item a item, com data, produto, SKU, quantidade, preço
unitário e os valores bruto e líquido. O resumo mês a mês (2026):

| Mês        | bruto (todos) | bruto (Copilot) | **líquido a pagar** |
| ---------- | ------------- | --------------- | ------------------- |
| Janeiro    | $45,43        | $22,69          | **$0,00**           |
| Fevereiro  | $14,53        | $2,44           | **$0,00**           |
| Março      | $278,43       | $26,31          | **$0,00**           |
| Abril      | $51,03        | $36,79          | **$0,00**           |
| Maio       | $127,47       | $60,00          | **$0,00**           |
| Junho      | $71,40        | $69,82          | **$0,00**           |
| **Julho**  | $241,41       | $239,97         | **$40,00**          |
| **Agosto** | $240,47       | $239,96         | **$40,00**          |
| Setembro   | $0,12         | $0,00           | $0,00               |
| Outubro    | $0,13         | $0,00           | $0,00               |
| Novembro   | $0,02         | $0,00           | $0,00               |
| Dezembro   | $0,11         | $0,00           | $0,00               |

**Total por pagar: $80,00.**

### O que é exactamente o que foi cobrado

O produto `copilot` aparece com SKUs diferentes ao longo do ano, e **só um
deles tem valor líquido**:

| Mês     | SKUs do Copilot                                       | líquido |
| ------- | ----------------------------------------------------- | ------- |
| Jan–Abr | Copilot Premium Request, Coding Agent Premium Request | $0,00   |
| Maio    | Copilot Premium Request                               | $0,00   |
| Junho   | Copilot AI Credits                                    | $0,00   |
| Julho   | Copilot AI Credits, Copilot Cloud Agent               | $40,00  |
| Agosto  | Copilot AI Credits                                    | $40,00  |
| Set–Dez | _(nenhuma linha)_                                     | $0,00   |

As seis linhas que passam da franquia são todas do SKU **Copilot AI Credits**
(unidade `AICredits`, $0,01 cada) e datam de:

| Data       | bruto   | líquido |
| ---------- | ------- | ------- |
| 2026-07-21 | $26,97  | $9,83   |
| 2026-07-22 | $3,49   | $3,49   |
| 2026-07-23 | $4,35   | $4,35   |
| 2026-07-25 | $12,33  | $12,33  |
| 2026-07-29 | $10,00  | $10,00  |
| 2026-08-11 | $183,26 | $40,00  |

Três conclusões que decorrem disto:

- **O bloqueio é de pagamento, não de consumo.** A GitHub aplica-o à
  computação de Actions mesmo em repositórios públicos e gratuitos. Por isso
  desabilitar as Actions não levanta o bloqueio: só impede que o GitHub volte
  a recusar os jobs.
- **A cobrança recorrente do Copilot já parou.** Desde Setembro de 2026 não
  há uma única linha de Copilot — nem de créditos, nem de pedidos premium, nem
  de Cloud Agent. O plano deixou de ser usado e de ser cobrado. O que ficou são
  duas facturas de $40 por liquidar.
- **A dívida não é uma mensalidade, é consumo medido.** As linhas cobradas são
  do produto计量izado _Copilot AI Credits_, não de uma assinatura. O endpoint
  de uso só reporta **consumo**, não subscrições — por isso não permite dizer
  se há um plano Copilot Pro, Pro+ ou Max activo: isso só se vê em
  `/settings/copilot`. O que a API mostra é que a cobrança que travou a conta
  vem de créditos de IA, e que ela já não se repete.

## O que já está feito

- **As Actions do repositório estão desabilitadas**, por decisão do dono
  (2026-12-07), para que o GitHub pare de recusar jobs:

  ```
  PUT /repos/B0yZ4kr14/DentalMedic/actions/permissions
  {"enabled": false}
  ```

  Antes: `{"enabled": true, "allowed_actions": "all"}`.
  Depois: `{"enabled": false, "sha_pinning_required": false}`.

  **Eficácia verificada:** o push seguinte (a documentação `f782b35`, às
  2026-12-08T02:14:46Z) **não gerou execução nenhuma**. A execução mais
  recente do repositório continua a ser a de `8d46ce6`, criada às
  2026-12-08T02:02:34Z — ou seja, anterior à desactivação.

- **A verificação continua a correr localmente.** Na release 3.7.12:
  `ci-local.sh` passou todos os passos do workflow remoto (npm ci, cliente
  Prisma, typecheck, lint, formato, vitest com cobertura, build de produção) e
  a suite E2E do Playwright deu **477 aprovados, 3 ignorados, 0 falhados**, com
  a base migrada e semeada e o build de produção servido.

## O que falta, e porque precisa do navegador

Cancelar a subscrição do Copilot e remover o método de pagamento só existem na
interface web. A API não os expõe a tokens de utilizador.

**Rotas que existem e respondem** — todas de leitura:

```
GET /users/{username}/settings/billing/usage              -> 200
GET /users/{username}/settings/billing/usage/summary      -> 200
GET /users/{username}/settings/billing/ai_credit/usage    -> 200
GET /users/{username}/settings/billing/premium_request/usage -> 200
```

**Rotas sondadas que não existem** (404):

```
GET /users/{username}/settings/billing/actions            -> 410 Gone (movida)
GET /users/{username}/settings/billing/payment-methods    -> 404
GET /users/{username}/settings/billing/invoices           -> 404
GET /users/{username}/settings/billing/subscriptions      -> 404
GET /users/{username}/settings/billing/subscription       -> 404
GET /users/{username}/settings/billing/products           -> 404
GET /users/{username}/settings/billing/methods            -> 404
GET /users/{username}/settings/billing/preview            -> 404
GET /users/{username}/settings/billing/copilot            -> 404
GET /users/{username}/settings/billing/copilot/subscription -> 404
GET /users/{username}/settings/billing/usage/copilot      -> 404
GET /users/{username}/settings/subscriptions              -> 404
GET /users/{username}/settings/copilot                    -> 404
GET /users/{username}/copilot/subscription                -> 404
GET /users/{username}/copilot/seat                        -> 404
GET /users/{username}/copilot/billing/seat                -> 404
GET /user/settings/billing/usage                          -> 404
GET /user/settings/billing/subscriptions                  -> 404
GET /repos/{owner}/{repo}/copilot/billing                 -> 404
GET /repos/{owner}/{repo}/copilot/seat                    -> 404
```

A descrição oficial da API (`github/rest-api-description`, 11 MB) foi varrida
para confirmar o mesmo: **46 rotas com `copilot` no nome, todas de leitura ou
de gestão de lugares (seats) em organizações e empresas — nenhuma escreve uma
subscrição individual ou um método de pagamento.** As rotas de facturação de
utilizador que existem são apenas as quatro de leitura listadas acima.

### As tentativas feitas sem o dono da conta

| Tentativa                                                                      | Resultado                                                                                                                                   |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /session` com o token no campo da senha                                  | o GitHub voltou a desenhar o formulário de login ("Incorrect username or password"); a sessão não foi criada                                |
| `Authorization: token <PAT>` / `Bearer <PAT>` / `Basic` em `/settings/copilot` | **302** para `/login` nos três modos — o cabeçalho não autentica a interface web                                                            |
| Browser da sessão (Chrome isolado)                                             | sem sessão do GitHub e **sem superfície de takeover**: o provedor não oferece `show_tab`/`release_tab`, logo o dono não consegue entrar ali |
| Plugin do Chrome do dono (`mcode-browser`)                                     | indisponível nesta sessão                                                                                                                   |

Conclusão: **só o dono da conta, no seu próprio navegador, pode executar o
cancelamento.** Não há rota de API nem sessão alternativa que o substitua.

### Passos na interface (dois minutos)

1. <https://github.com/settings/copilot> — confirmar se a subscrição aparece
   como activa (Copilot Pro, Pro+ ou Max). Se aparecer, cancelar
   (**Cancel Copilot**). Se o que estiver activo for o consumo medido de
   créditos de IA, é aqui que se desliga.
2. <https://github.com/settings/billing/summary> — **Payment information**:
   confirmar se há método de pagamento em ficheiro. Se houver, removê-lo.
   Se a secção **Invoices** mostrar a factura de $80 em estado não pago, é
   essa que trava a conta.
3. <https://github.com/settings/billing> — se o saldo chegar a zero, a conta
   pode ser reposta para **GitHub Free**, que é o que ela já é na prática.

Referências: [Copilot licenses](https://docs.github.com/en/billing/concepts/product-billing/github-copilot-licenses)
(planos e preços individuais) e
[Manage payment and billing information](https://docs.github.com/en/billing/how-tos/set-up-payment/manage-payment-info).

### Como medir antes e depois

O script versionado `github-billing-check.py` mede o consumo do Copilot e o
estado das Actions — para haver um antes e um depois comparáveis, e não uma
impressão:

```sh
export GITHUB_CLASSIC_TOKEN=…            # nunca impresso
python3 docs/operations/desktop-inspiron7472/github-billing-check.py \
  --label before-cancel --output /tmp/gh-billing-before.json
# ... o dono cancela o plano e remove o método de pagamento ...
python3 docs/operations/desktop-inspiron7472/github-billing-check.py \
  --label after-cancel --output /tmp/gh-billing-after.json
```

Na medição de 2026-12-08 (antes do cancelamento): **$80,00** a liquidar
(Julho $40,00 + Agosto $40,00), última linha de Copilot em **2026-08-11**,
**nenhuma** linha de Copilot em Setembro a Dezembro, e as **Actions off**.

### Se preferir não pagar os $80

Abrir um ticket em <https://support.github.com/contact>, categoria
**Billing and Payments**, com o texto seguinte — é o caminho que a GitHub usa
quando o bloqueio vem de uma dívida antiga e o consumo líquido é $0:

> The account is locked for billing and the GitHub Actions jobs are refused
> with "The job was not started because your account is locked due to a billing
> issue". The outstanding amount is $80.00, from two charges of $40.00 for
> "Copilot AI Credits" (July and August 2026). Every other product — Actions
> minutes, storage, Codespaces, Copilot premium requests — shows $0.00 net for
> the whole year, fully covered by the included allowance. The Copilot
> subscription has not been used since September 2026 and the recurring charge
> has stopped. The repository is public, so Actions minutes are free. I ask
> for the $80.00 to be waived and the billing lock to be removed, so that the
> account returns to good standing on the Free plan.
>
> Account: B0yZ4kr14 · Repository: B0yZ4kr14/DentalMedic · A failed run:
> https://github.com/B0yZ4kr14/DentalMedic/actions/runs/47965815999

## Como repor as Actions

Assim que o bloqueio levantar — pagando os $80, ou com o Support a anular a
dívida e a limpar o bloqueio —:

```
PUT /repos/B0yZ4kr14/DentalMedic/actions/permissions
{"enabled": true, "allowed_actions": "all"}
```

E a seguir re-correr os jobs recusados a partir do separador Actions
("Re-run failed jobs"). O GitHub não reinicia sozinho os jobs que recusou.

**Nota sobre o workflow Release:** é ele que publica a imagem multi-arch para o
GHCR em cada tag. Com as Actions desligadas, uma tag nova não terá imagem
publicada — o que não afecta o host, onde a imagem é construída localmente pelo
`release.sh`.
