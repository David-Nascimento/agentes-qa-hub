---
name: cairos-quadro
description: Configura e confere o Cairós, que põe na fila as stories que caem em "Pronto para teste" ou "Em teste" no Jira (também Ready for QA, In Test, Testing). Use quando o usuário disser "quero que a esteira pegue as stories da coluna de teste" ou "por que a PROJ-101 não entrou na fila?".
---

# Cairós: colunas de teste do Jira → fila

Guia: `docs/guias/cairos.md`.

## Conferir

- `npm run cairos`: colunas reconhecidas no projeto e as tarefas de cada uma. Se a coluna do time não aparece, peça o nome exato e sugira `QUADRO_COLUNAS_PRONTO` ou `QUADRO_COLUNAS_EM_TESTE` no `.env`.
- `npm run cairos -- agora`: uma olhada, põe na fila o que caiu. Só lê o Jira.
- `npm run pedir -- fila`: o que entrou.

## Story que não entrou

- Estava na coluna antes da primeira olhada? Por padrão o Cairós só registra (`QUADRO_PRIMEIRA=enfileirar` muda). Para essa story, peça à mão: `npm run pedir -- <STORY>`.
- O tipo da issue não é story (`QUADRO_TIPOS`) ou o `QUADRO_JQL` filtra.
- Já havia um pedido igual aguardando ou rodando.

## Cuidados

- O escritório olha o quadro só com `QUADRO_VIGIAR=true` ou `npm run escritorio -- --quadro`. Quem abre o escritório é o usuário.
- O "em teste" roda o fluxo inteiro: com Jira real, mantenha `DRY_RUN=true` na primeira vez; a Têmis ainda pede aprovação antes de gravar.
