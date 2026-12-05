# Histórico documental — desktop-inspiron7472

Este histórico versiona a documentação operacional, não releases do DentalMedic.

## 1.1.0 — 2026-12-05

Rebrand do DentalMedic para DentalMedic no alvo. A instalação foi renomeada
sem interromper os dados: snapshot verificado antes da operação, parada
controlada da aplicação e recriação da stack sob o novo nome de projeto.

- Renomeados `~/.local/share/dentalmedic`, `~/.config/dentalmedic`,
  `~/.local/bin/dentalmedic` e o launcher `dentalmedic.desktop` para
  `dentalmedic`, incluindo `Name`, `Exec`, `TryExec`, `Icon` e
  `StartupWMClass`.
- Renomeados os sete ficheiros de ícone tematizado — PNG em 16, 32, 48, 64,
  128 e 256 px e o SVG escalável — de `dentalmedic.*` para `dentalmedic.*`, e
  refrescados os caches de desktop e de ícones.
- Renomeado o banco de `dental_medic` para `dental_medic` com `RENAME TABLE`,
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

Pendência externa: o repositório remoto `abinauv/dentalmedic` ainda não foi
renomeado; a URL de origem apontada pela aplicação e pelo manifesto só
passa a existir depois dessa operação.

## 1.0.0 — 2026-12-05

- Consolidado inventário anterior à instalação e identificação da fonte DentalMedic 3.2.0.
- Registrados isolamento Docker/Compose, persistência XDG, permissões e integração KDE/Chrome.
- Documentados falha DNS de build, propagação do código tmux, conversão de ícone e primeiro uso do Chrome.
- Registrados verificações históricas, idempotência, backup e restore lógico de 86 tabelas.
- Incluídos runbook de operação, limites da recuperação e reversão sem remoção de dados.
- Acrescentada evidência saneada do estado coletado em 05/12/2026 às 10:05 UTC−03:00.
- Explicitadas pendências: cadastro real, integrações, backups off-host/automáticos e ensaio de reboot.
- Não alterados runtime, dados clínicos, credenciais ou serviços durante a documentação.
