# 0003 · Mock local como base dos testes

- **Status:** Aceito
- **Data:** 2026-12-08

## Contexto

Testar contra o Jira e o Jenkins reais é lento, depende de credenciais e pode sujar ciclos de teste da empresa.

## Decisão

`mock/servidor.js` imita as rotas usadas de Jira, Zephyr, Jenkins (incluindo crumb CSRF e fila) e IA (Claude, Gemini e o formato OpenAI Chat Completions, ADR 0022). Toda rota nova usada por um agente entra também no mock, com teste.

## Consequências

- `npm test` roda em segundos, sem rede e sem segredo, no CI e em qualquer máquina.
- O mock pode divergir da API real: a validação final é sempre com `DRY_RUN=true` no sistema real.
- O mock também serve para demonstração (`PROJ-101` a `PROJ-104` em `mock/dados/stories.json`).
