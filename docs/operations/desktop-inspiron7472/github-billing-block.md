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

Ele devolve o uso item a item. O resumo por mês:

| Mês             | bruto                                                 | **líquido a pagar** |
| --------------- | ----------------------------------------------------- | ------------------- |
| Jan–Jun 2026    | $45,43 · $14,53 · $278,43 · $51,03 · $127,47 · $71,40 | **$0,00**           |
| **Julho 2026**  | $241,41                                               | **$40,00**          |
| **Agosto 2026** | $240,47                                               | **$40,00**          |
| Set–Dez 2026    | ~$0,11                                                | $0,00               |

**Total por pagar: $80,00**, e é tudo do mesmo produto — **Copilot AI Credits**.
Em Agosto, uma só dia (2026-08-11) consumiu $183,26 brutos, dos quais $40,00
passaram da franquia. Todo o resto — minutos de Actions, armazenamento,
Codespaces, pedidos de Copilot — está a **$0,00 líquido**, coberto pelo que a
conta inclui.

Duas conclusões que decorrem disto:

- **O bloqueio é de pagamento, não de consumo.** A GitHub aplica-o à
  computação de Actions mesmo em repositórios públicos e gratuitos. Por isso
  desabilitar as Actions não levanta o bloqueio: só impede que o GitHub volte
  a recusar os jobs.
- **A cobrança recorrente do Copilot já parou.** Desde Setembro de 2026 não
  há uma única linha de Copilot — o plano deixou de ser usado e de ser
  cobrado. O que ficou são duas facturas de $40 por liquidar.

## O que já está feito

- **As Actions do repositório estão desabilitadas**, por decisão do dono
  (2026-12-07), para que o GitHub pare de recusar jobs:

  ```
  PUT /repos/B0yZ4kr14/DentalMedic/actions/permissions
  {"enabled": false}
  ```

  Antes: `{"enabled": true, "allowed_actions": "all"}`.

- **A verificação continua a correr localmente.** Na release 3.7.12:
  `ci-local.sh` passou todos os passos do workflow remoto (npm ci, cliente
  Prisma, typecheck, lint, formato, vitest com cobertura, build de produção) e
  a suite E2E do Playwright deu **477 aprovados, 3 ignorados, 0 falhados**, com
  a base migrada e semeada e o build de produção servido.

## O que falta, e porque precisa do navegador

Cancelar a subscrição do Copilot e remover o método de pagamento só existem na
interface web. A API não os expõe a tokens de utilizador — todos devolvem 404:

```
GET /users/{username}/settings/billing/payment-methods   -> 404
GET /users/{username}/settings/billing/invoices          -> 404
GET /users/{username}/settings/billing/subscriptions     -> 404
GET /users/{username}/copilot/billing                    -> 404
GET /copilot/billing/copilot_ai_credits                 -> 404
```

A única excepção é `GET /users/{username}/settings/billing/usage`, que é o que
serviu para o diagnóstico acima.

### Passos na interface (dois minutos)

1. <https://github.com/settings/copilot> — confirmar se a subscrição aparece
   como activa. Se aparecer, cancelar (**Cancel Copilot**).
2. <https://github.com/settings/billing/summary> — **Payment information**:
   confirmar se há método de pagamento em ficheiro. Se houver, removê-lo.
   Se a secção **Invoices** mostrar a factura de $80 em estado não pago, é
   essa que trava a conta.
3. <https://github.com/settings/billing> — se o saldo chegar a zero, a conta
   pode ser reposta para **GitHub Free**, que é o que ela já é na prática.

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
