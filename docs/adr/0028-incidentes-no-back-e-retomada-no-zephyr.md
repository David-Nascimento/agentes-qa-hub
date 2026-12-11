# ADR 0028: incidentes decididos no back e retomada sem duplicar casos no Zephyr

- Status: aceito
- Data: 2026-12-11
- Fecha as duas pontas deixadas pelos ADRs 0026 e 0027.

## Contexto

1. **Incidente:** a regra de quando a sala de incidente fecha (ADR 0024) era calculada no painel. O painel decidia, e cada navegador podia chegar a uma conclusão diferente conforme a janela de eventos que recebeu. O registro oficial (Têmis) não sabia quais incidentes estavam abertos.
2. **Zephyr:** o ponto de controle `casos` só era gravado depois de criar **todos** os casos. Uma queda no meio da criação fazia a retomada criar de novo os que já tinham ido.

## Decisão

**Incidente**

- A regra mora na Têmis (`decidirIncidentes`, função pura em `src/agentes/temis.js`): erro abre; escalada reclassifica (ambiente ou da story) e dá a orientação; passar da etapa, o Argos ver o job voltar e `npm run temis -- resolver` fecham.
- A Têmis é registrada pelo CLI como destino dos eventos (`criarVigiaDeIncidentes`), logo depois do banco. Ela guarda os incidentes na tabela `incidentes` (migração 2) e publica a decisão como eventos: `incidente_aberto`, `incidente_orientado` e `incidente_resolvido` (com o id). As próprias decisões, que levam `incidente`, não viram outra decisão.
- Fechar é idempotente: o `UPDATE … WHERE resolvido_em IS NULL` garante que dois processos não fecham o mesmo incidente duas vezes.
- O painel só mostra: abre a sala no `incidente_aberto` e fecha no `incidente_resolvido`. Ao conectar, o servidor manda o retrato dos abertos no banco (`event: incidentes`), para os incidentes antigos fora da janela de eventos.
- Novo `npm run temis -- incidentes`: os abertos, de onde vieram e como cada um fecha.

**Zephyr**

- O Hermes avisa cada caso criado e o Zeus grava na hora o ponto `casos_parcial`. Na retomada, o que já está nele não é criado de novo.
- Para o instante entre a criação no Zephyr e a gravação do ponto, numa retomada (pedido com mais de uma tentativa), o Hermes **procura antes de criar** (`GET testcase/search`, só leitura): mesmo nome e o rótulo do cenário ou a story ligada. Se a busca falhar, cria e avisa no log.

## Consequências

- O que o painel mostra é o que está no banco, igual para todos os navegadores e para o terminal.
- Sem banco (`BANCO=off`), a Têmis lembra dos incidentes só dentro de cada processo: um `temis resolver` em outro terminal fecha a sala no painel (o pedido dele vai junto), mas não tem o que fechar no processo da Têmis.
- Logs gravados antes da 0.26.1 não têm `incidente_aberto`: no replay deles, a sala não acende.
- A busca no Zephyr usa TQL por nome; se a sua versão do Zephyr Scale não aceitar `name = "…"`, a busca falha, o Hermes cria e o log avisa (a criação normal, sem retomada, não busca nada).
