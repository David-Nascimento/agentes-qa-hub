---
name: hestia-escritorio
description: Põe stories na fila do escritório (npm run pedir) com as tarefas certas, acompanha a fila e retoma pedidos que pararam. Use quando o usuário disser "roda a PROJ-101", "só os cenários da PROJ-102", "como está a fila?" ou "retoma o pedido".
---

# Héstia: escritório e fila

Com o escritório de pé (`npm run escritorio`, normalmente aberto pelo usuário num terminal), cada pedido vai para a fila e a Héstia entrega ao Zeus. Guia: `docs/guias/escritorio.md`.

## Pedir

- Fluxo inteiro: `npm run pedir -- <STORY>`.
- Só uma parte: `--tarefas cenarios` (gera o `.feature`, nada vai para o Zephyr), `casos` (até criar os casos), `executar` (roda sem gravar no ciclo), `tudo` (padrão).
- Agentes do registro: `--tarefas casos,Ares` (só o Ares entra).
- Várias stories: `npm run pedir -- PROJ-101 PROJ-102`. Urgente: `--prioridade alta`.
- Se o comando disser que o escritório está fechado, avise o usuário para rodar `npm run escritorio` (não rode você um escritório em segundo plano sem pedir).

## Acompanhar

- `npm run pedir -- fila` e `npm run hestia`. Explique cada ✗ com o motivo da linha.
- Pedido com erro: corrija a causa (o motivo diz qual) e `npm run pedir -- retomar <ID>`: ele retoma do último ponto de controle, sem duplicar casos, builds nem resultados.
- `cancelar <ID>` só funciona antes de começar.

## Cuidados

- Contra Jira/Jenkins reais, o primeiro pedido de uma story nova vai com `DRY_RUN=true` no `.env`.
- Nunca apague nem edite `saida/agentes.db` à mão.
